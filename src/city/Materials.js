import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as T from 'three'
import { random } from './Network.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

export async function loadKit(renderer) {
  const loader = new T.TextureLoader()
  const [glb, sky, rock, rockNormal, normal, rough, concrete] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/coast.glb'),
    new HDRLoader().loadAsync('/environment/coast.hdr'),
    ...['rock', 'rock_face_03_nor_gl', 'asphalt_track_nor_gl', 'asphalt_track_rough', 'concrete'].map((n) =>
      loader.loadAsync('/textures/' + n + '.jpg'),
    ),
  ])
  const aniso = Math.min(4, renderer.gl.capabilities.getMaxAnisotropy())
  for (const map of [rock, rockNormal, normal, rough, concrete]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = aniso
  }
  rock.colorSpace = T.SRGBColorSpace
  const model = {}
  glb.scene.traverse((o) => {
    if (o.isMesh) model[o.name] = o.geometry
  })
  const stone = model.stone.toNonIndexed(),
    pos = stone.attributes.position
  const coords = []
  for (let i = 0; i < pos.count; i++) {
    const n = stone.attributes.normal
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i))
    coords.push(
      (x > z ? pos.getZ(i) : pos.getX(i)) * 1.6,
      (y > x && y > z ? pos.getX(i) - pos.getZ(i) : pos.getY(i)) * 1.6,
    )
  }
  stone.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  model.stone.dispose()
  model.stone = stone
  return { model, sky, rock, rockNormal, normal, rough, aniso, concrete }
}

export function masonry(map, light, low = false) {
  const m = low ? new T.MeshLambertMaterial() : new T.MeshStandardMaterial({ roughness: 0.84 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.cement = { value: map }
    shader.uniforms.patrol = light
    shader.vertexShader =
      'varying vec3 site; varying vec2 tile;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    site=(instanceMatrix*vec4(position,1.)).xyz;
    vec3 uvw=(position+.5)*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    tile=abs(normal.y)>.5?uvw.xz:vec2(uvw.x+uvw.z,uvw.y);
    `,
      )
    shader.fragmentShader =
      'uniform sampler2D cement;uniform vec4 patrol;varying vec3 site;varying vec2 tile;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    float grit=texture2D(cement,tile*.38).r;
    float wear=texture2D(cement,site.xz*.021+site.y*.051).r;
    diffuseColor.rgb*=mix(.88,1.11,wear);
    vec2 grout=abs(fract(tile*vec2(1.42,1.17))-.5);
    float slab=1.-smoothstep(.002,.013+fwidth(tile.x)*.25,min(grout.x,grout.y));
    float nearTile=1.-smoothstep(12.,34.,distance(cameraPosition,site));
    diffuseColor.rgb*=1.-.26*slab*nearTile;
    diffuseColor.rgb*=clamp(.46+.72*grit,.43,1.1)*(.86+.14*smoothstep(.0,.32,tile.y));
    vec3 offset=site-patrol.xyz;
    if(patrol.w>2.)totalEmissiveRadiance+=vec3(4.,1.1,.15)*(patrol.w-2.)/(1.+dot(offset,offset)*.035);
    else totalEmissiveRadiance+=mix(vec3(.06,.13,1.),vec3(1.,.02,.03),step(0.,patrol.w))*abs(patrol.w)*.38/(1.+dot(offset,offset)*.11);
    `,
      )
  }
  return m
}
// Bake one repeatable window bay. Occlusion is the solid angle of the
// adjacent soffit and reveals, strongest at their common edge. G and B
// encode finish roughness and metalness. Non-colour data throughout.
function bayFinish() {
  const n = 128,
    pixels = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + 0.5) / n,
      y = (Math.floor(i / n) + 0.5) / n
    const reveal = Math.abs(Math.abs(x - 0.5) - 0.345)
    const pane = Math.abs(x - 0.5) < 0.345 && y > 0.23 && y < 0.912
    const shade = Math.atan2(0.042, 1 - y) + 0.45 * Math.atan2(0.021, reveal)
    pixels.set([255 - 72 * shade, pane ? 50 : 207, pane ? 106 : 0, 255], i * 4)
  }
  const t = new T.DataTexture(pixels, n, n)
  t.generateMipmaps = true
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
export function facade(concrete) {
  const bay = bayFinish()
  const m = new T.MeshStandardMaterial({ roughness: 0.81 })
  m.addEventListener('dispose', () => bay.dispose())
  m.onBeforeCompile = (shader) => {
    shader.uniforms.bay = { value: bay }
    shader.uniforms.plaster = { value: concrete }
    shader.vertexShader =
      'varying vec3 sight; varying vec3 facePoint; varying float variation;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec3 ray=(instanceMatrix*vec4(position,1.)).xyz-cameraPosition;
      vec3 local=ray*mat3(instanceMatrix)/size;
      bool front=abs(normal.z)>.5;
      sight=vec3(front?local.x:local.z,local.y,abs(dot(local,normal)));
      facePoint=vec3((front?position.x:position.z)+.5,position.y+.5,0.);
      facePoint.x*=max(1.,floor((front?size.x:size.z)/3.35+.5));
      facePoint.y*=size.y;
      if(abs(normal.y)>.5) facePoint.y=0.;
      variation=fract(instanceMatrix[3].x*.0797+instanceMatrix[3].z*.31);
    `,
      )
    shader.fragmentShader =
      'uniform sampler2D bay,plaster;varying vec3 sight; varying vec3 facePoint; varying float variation;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 grid=vec2(facePoint.x,facePoint.y/3.43);
      vec3 finish=texture2D(bay,grid).rgb;
      float aging=texture2D(plaster,grid*vec2(.89,.42)).r;
      vec2 uv=fract(grid);
      float light=fract(sin(dot(floor(grid)+variation,vec2(2.93,37.78)))*187.32);
      float width=variation>.68?.029:.155;
      float sill=variation>.68?.08:.23;
      float flank=abs(uv.x-.5);
      float pane=step(flank,.5-width)*step(sill,uv.y)*step(uv.y,.912);
      float inner=step(flank,.48-width)*step(sill+.026,uv.y)*step(uv.y,.88);
      float frame=max(step(flank,.012),step(.82,uv.y)*step(uv.y,.832));
      float shade=step(light,.35)*step(1.-light*1.9,uv.y);
      float curtain=step(.66,light)*step(.25,flank);
      vec3 wall=diffuseColor.rgb*(.84+.16*smoothstep(.03,.39,uv.y));
      vec3 glass=mix(vec3(.031,.057,.081),vec3(.18,.31,.38),.32+.54*light);
      // Intersect the view ray with a three metre deep room in bay space.
      vec3 roomRay=normalize(sight+vec3(.0001));
      vec3 origin=vec3(uv,.0);
      vec3 hit=(step(vec3(0.),roomRay)-origin)/(roomRay+vec3(.00001));
      vec3 room=origin+roomRay*min(hit.z,min(hit.x,hit.y));
      float back=step(.999,room.z);
      float furnishing=back*step(room.y,.47)*step(.22,room.x)*step(room.x,.82);
      glass*=.56+.24*back+.31*room.y-.19*furnishing;
      glass+=vec3(.21,.162,.093)*step(.997,room.y)*step(.79,light);
      glass*=.56+.44*smoothstep(.015,.45,.5-flank)*smoothstep(.05,.27,1.-uv.y);
      glass=mix(glass,vec3(.47,.42,.33),.53*max(curtain,shade));
      diffuseColor.rgb=mix(wall,mix(vec3(.065),glass,inner*(1.-frame)),pane);
      diffuseColor.rgb*=finish.r*(.82+.16*smoothstep(0.,2.,facePoint.y))*(.83+.31*aging);
      totalEmissiveRadiance+=vec3(.51,.31,.16)*step(.961,light)*inner;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(.82,finish.g,inner);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=finish.b*inner;',
        )
  }
  return m
}

function paint(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
export function lettering(text, base = '#174b47', ink = '#fff8ed', square = false) {
  const map = paint(square ? 256 : 768, 256, (ctx) => {
    const w = ctx.canvas.width
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, 256)
    ctx.strokeStyle = ctx.fillStyle = ink
    ctx.lineWidth = 7
    ctx.strokeRect(11, 11, w - 22, 234)
    if (square) {
      ctx.translate(128, 128)
      if (text === '‹') ctx.scale(-1, 1)
      ctx.beginPath()
      ctx.moveTo(-75, -104)
      ctx.lineTo(-2, -104)
      ctx.lineTo(85, 0)
      ctx.lineTo(-2, 104)
      ctx.lineTo(-75, 104)
      ctx.lineTo(8, 0)
      ctx.closePath()
      ctx.fill()
      return
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lines = text.split('|')
    lines.forEach((s, i) => {
      ctx.font = 'bold ' + (lines.length === 1 ? 116 : i ? 63 : 88) + 'px Arial'
      ctx.fillText(s, w / 2, lines.length === 1 ? 137 : i ? 181 : 89, w - 76)
    })
  })
  return new T.MeshLambertMaterial({ map })
}
export function wind(material, clock) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = clock
    shader.vertexShader =
      'uniform float breeze;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    transformed.x+=sin(instanceMatrix[3].z+instanceMatrix[3].x*.3+position.y*.37+breeze*1.36)*.019*max(0.,position.y+.49);
    `,
      )
  }
  return material
}
// Cutout branches use nested clusters of individual leaves with denser,
// cooler tones near the trunk. Opaque depth writes keep overdraw bounded.
export function leaves(clock) {
  const rng = random(991)
  const map = paint(512, 512, (g) => {
    function branch(x, y, a, len, depth) {
      const u = x + Math.sin(a) * len,
        v = y - Math.cos(a) * len
      g.lineWidth = depth * 0.94 + 0.6
      g.strokeStyle = '#62563f'
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(u, v)
      g.stroke()
      if (depth) {
        for (let k = -1; k <= 1; k++)
          branch(
            u,
            v,
            a + k * (0.3 + rng() * 0.74) + rng() * 0.29 - 0.145,
            len * (0.56 + rng() * 0.21),
            depth - 1,
          )
      } else {
        for (let i = 0; i < 16; i++) {
          const t = rng() * 6.28,
            r = rng() * 33
          g.fillStyle = 'hsl(' + (64 + 37 * rng()) + ',30%,' + (21 + 31 * rng() + 20 * (1 - v / 512)) + '%)'
          g.beginPath()
          g.ellipse(u + r * Math.sin(t), v + r * Math.cos(t), 4 + rng() * 8, 2 + rng() * 4, t, 0, 6.29)
          g.fill()
        }
      }
    }
    for (let k = -2; k <= 2; k++) branch(256, 397, k * 0.49, 87 + rng() * 17, 4)
  })
  return wind(new T.MeshLambertMaterial({ map, alphaTest: 0.41, side: T.DoubleSide }), clock)
}

// Parallax display cases behind the unenterable shop windows.
export function shopfront(concrete) {
  const m = new T.MeshStandardMaterial({ roughness: 0.23, metalness: 0.31 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.dirt = { value: concrete }
    shader.vertexShader =
      'varying vec3 localEye;varying vec2 windowUV;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
   #include <begin_vertex>
   vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
   localEye=(cameraPosition-p)*mat3(normalize(instanceMatrix[0].xyz),normalize(instanceMatrix[1].xyz),normalize(instanceMatrix[2].xyz));
   windowUV=position.xy+.5;
   windowUV.x*=length(instanceMatrix[0].xyz)*.5;
   `,
      )
    shader.fragmentShader =
      'varying vec3 localEye;varying vec2 windowUV;uniform sampler2D dirt;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
   #include <color_fragment>
   vec2 back=windowUV-.36*localEye.xy/max(.9,abs(localEye.z));
   float mullion=step(.027,fract(windowUV.x))*step(.014,abs(windowUV.y-.81));
   float blind=smoothstep(.75,.82,windowUV.y)*(.34+.27*step(.37,fract(windowUV.y*28.)));
   float shelves=step(.93,fract(back.y*4.))*step(.03,back.y)*step(back.y,.72);
   float goods=step(.31,fract(back.x*7.))*step(.46,fract(back.y*4.))*step(.06,back.y)*step(back.y,.6);
   vec3 shop=mix(vec3(.025,.048,.061),vec3(.23,.142,.081),.42*goods+.61*shelves+blind);
   diffuseColor.rgb=mix(vec3(.036),shop,mullion)*(.76+.44*texture2D(dirt,windowUV).r);
   totalEmissiveRadiance+=vec3(.51,.36,.17)*mullion*step(.955,fract(back.y))*step(.6,back.y)*step(.32,fract(back.x*.74));
   `,
      )
  }
  return m
}

// Shop and wayfinding artwork shares one mipmapped atlas. The per-instance
// colour slot carries tile origins, so sign lettering costs one draw per pass.
export function signage() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const context = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 4
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshLambertMaterial({ map })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      vMapUv = instanceColor.xy + (vec2(5.,5.) + uv*vec2(502.,182.))/2048.;
    `,
      )
      .replace('#include <color_vertex>', 'vColor=vec4(1.);')
  }
  const tiles = new Map()
  function tile(text, base, ink, square) {
    if (tiles.has(text)) return tiles.get(text)
    const i = tiles.size
    if (i >= 40) throw Error('Sign atlas exhausted')
    const x = (i % 4) * 512,
      y = Math.floor(i / 4) * 192
    const art = lettering(text, base, ink, square)
    context.fillStyle = base ?? '#174b47'
    context.fillRect(x, y, 512, 192)
    context.drawImage(art.map.image, x + 4, y + 4, 504, 184)
    art.map.dispose()
    art.dispose()
    map.needsUpdate = true
    const origin = new T.Color(x / 2048, 1 - (y + 192) / 2048, 1)
    tiles.set(text, origin)
    return origin
  }
  return { material, tile }
}
