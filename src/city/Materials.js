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

export function masonry(map, light) {
  const m = new T.MeshLambertMaterial()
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
    diffuseColor.rgb*=clamp(.46+.72*grit,.43,1.1)*(.86+.14*smoothstep(.0,.32,tile.y));
    vec3 offset=site-patrol.xyz;
    if(patrol.w>2.)totalEmissiveRadiance+=vec3(4.,1.1,.15)*(patrol.w-2.)/(1.+dot(offset,offset)*.035);
    else totalEmissiveRadiance+=mix(vec3(.06,.13,1.),vec3(1.,.02,.03),step(0.,patrol.w))*abs(patrol.w)*.38/(1.+dot(offset,offset)*.11);
    `,
      )
  }
  return m
}
export function facade() {
  const m = new T.MeshStandardMaterial({ roughness: 0.81 })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 facePoint; varying float variation;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      facePoint=(position+vec3(.5))*size;
      variation=fract(instanceMatrix[3].x*.0797+instanceMatrix[3].z*.31);
    `,
      )
    shader.fragmentShader =
      'varying vec3 facePoint; varying float variation;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 grid=vec2((facePoint.x+facePoint.z)/mix(2.28,3.9,variation),facePoint.y/3.43);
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
      glass*=.56+.44*smoothstep(.015,.45,.5-flank)*smoothstep(.05,.27,1.-uv.y);
      glass=mix(glass,vec3(.47,.42,.33),.53*max(curtain,shade));
      diffuseColor.rgb=mix(wall,mix(vec3(.065),glass,inner*(1.-frame)),pane);
      diffuseColor.rgb*=.88+.12*smoothstep(0.,4.,facePoint.y);
      totalEmissiveRadiance+=vec3(.51,.31,.16)*step(.961,light)*inner;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(.79,.19,inner);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=.49*inner;',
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
    transformed.x+=sin(instanceMatrix[3].z+position.y*.37+breeze*1.36)*.013*max(0.,position.y);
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
    for (let j = 0; j < 100; j++) {
      const a = rng() * 6.28,
        r = 192 * Math.sqrt(rng()),
        x = 256 + r * Math.cos(a),
        y = 253 + r * Math.sin(a)
      g.strokeStyle = '#544e36'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(256, 360)
      g.lineTo(x, y)
      g.stroke()
      for (let i = 0; i < 103; i++) {
        const t = rng() * 6.28,
          d = 49 * Math.sqrt(rng())
        const l = 18 + 38 * rng() + 19 * (1 - y / 512)
        g.fillStyle = 'hsl(' + (68 + 31 * rng()) + ',32%,' + l + '%)'
        g.beginPath()
        g.ellipse(x + d * Math.cos(t), y + d * Math.sin(t), 4 + rng() * 9, 2 + rng() * 4, t + 0.4, 0, 6.29)
        g.fill()
      }
    }
  })
  return wind(new T.MeshLambertMaterial({ map, alphaTest: 0.41, side: T.DoubleSide }), clock)
}
