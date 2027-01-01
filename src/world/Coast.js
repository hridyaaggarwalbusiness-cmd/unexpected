import { place } from '../world/Path.js'
import * as T from 'three'
import { bridge as B } from '../config.js'

const skyVertex = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
  gl_Position.z=gl_Position.w;
}`

const skyFragment = `
uniform sampler2D pano,lateSky; uniform float coast;
uniform vec3 sun;
varying vec3 ray;
void main(){
  vec3 d=normalize(ray);
  float h=max(0., d.y);
  vec2 uv=vec2(fract(0.5996+(atan(d.x,-d.z)-atan(sun.x,-sun.z))/6.2831853),
               0.5+asin(clamp(h,0.,1.))/3.14159265-0.029*smoothstep(0.,.12,h));
  vec3 hdr=texture2D(pano,uv).rgb;
  float glow=max(0., dot(d,sun));
  float horizon=exp(-h*5.4);
  vec3 color=pow(hdr,vec3(1.23))*mix(vec3(0.084,0.14,0.224), vec3(0.91,0.34,0.141),horizon);
  color+=vec3(1.0,0.42,0.127)*(0.42+pow(glow,9.)*0.12)*horizon;
  color+=vec3(1.,0.44,0.1)*(2.5*pow(glow,240.)+6.*pow(glow,1450.));
  color+=vec3(8.,6.,3.)*(1.-smoothstep(.019,.0205,distance(d,sun)));
  vec3 clouds=texture2D(lateSky,vec2(fract(.44+atan(d.x,-d.z)/6.2831853),.5+asin(clamp(h,0.,1.))/3.14159265)).rgb;
  vec3 air=mix(vec3(.59,.69,.75),vec3(.105,.244,.45),smoothstep(.02,.75,h));
  vec3 natural=air*(.69+.78*pow(min(vec3(2.),clouds),vec3(.52)))+vec3(1.,.79,.45)*(.65*pow(glow,24.)+2.2*pow(glow,850.));
  natural+=vec3(6.,5.,3.)*(1.-smoothstep(.012,.014,distance(d,sun)));
  float scatter=pow(glow,47.)*(.21+.12*clouds.r);
  natural+=vec3(1.,.79,.53)*scatter;
  gl_FragColor=vec4(mix(color,natural,coast),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function skyline(scene) {
  const rand = T.MathUtils.seededRandom
  rand(370)
  // The window grid is generated in building space so floors stay the same
  // height on the low waterfront blocks and the taller glass towers.
  const facade = new T.MeshStandardMaterial({ metalness: 0.38, roughness: 0.29 })
  facade.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 facade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      facade=position.xyz*vec3(instanceMatrix[0][0],instanceMatrix[1][1],instanceMatrix[2][2])+instanceMatrix[3].xyz;
    `,
      )
    shader.fragmentShader =
      'varying vec3 facade;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 wall=vec2((facade.x+facade.z)/3.,facade.y/3.9);
      vec2 id=floor(wall);
      id.x=mod(id.x,440.);
      float lit=fract(sin(dot(id,vec2(21.7,53.5)))*412.72);
      float glass=step(.085,fract(wall.x))*step(.22,fract(wall.y));
      float fade=1.-smoothstep(450.,1350.,distance(cameraPosition, facade));
      diffuseColor.rgb*=.39+glass*(.28+.28*lit);
      diffuseColor.rgb*=.76+smoothstep(0.,260.,facade.y)*.52;
      totalEmissiveRadiance+=vec3(.87,.46,.21)*step(.944,lit)*glass*fade;
    `,
      )
  }
  // The same window grid and fog survive the quality change. At low
  // detail a diffuse lighting model avoids per-window environment probes.
  const diffuse = new T.MeshLambertMaterial()
  diffuse.onBeforeCompile = facade.onBeforeCompile
  const blocks = []
  const cube = new T.BoxGeometry()
  const mesh = new T.InstancedMesh(cube, facade, 3600)
  const dummy = new T.Object3D()
  const color = new T.Color()
  let cell = -Infinity
  function block(x, z, h, w, depth, c) {
    dummy.position.set(x, h / 2, z)
    dummy.scale.set(w, h, depth)
    dummy.updateMatrix()
    blocks.push({ s: -z, mat: dummy.matrix.clone(), color: c.clone() })
  }
  function tower(x, z, h, w) {
    const depth = w * (0.55 + rand() * 0.61)
    color.setHSL(0.59 + rand() * 0.05, 0.13 + rand() * 0.19, 0.18 + rand() * 0.38)
    block(x, z, h, w, depth, color)
    if (rand() < 0.64) block(x, z, h + 3 + rand() * h * 0.14, w * 0.72, depth * 0.63, color)
    if (h > 166) {
      block(x, z, h * 1.18, w * 0.45, depth * 0.5, color)
      block(x, z, h * 1.35, 1.68, 1.68, color)
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 375; i++) {
      const x = side * ((side > 0 ? 535 : 415) + rand() * 420)
      const s = rand() * (B.length + 950) - 475
      const downtown = Math.exp(-(((s - 625) / 168) ** 2)) + Math.exp(-(((s - 3110) / 330) ** 2))
      const h = 30 + rand() ** 2 * (64 + 150 * downtown)
      tower(x, -s, h, 19 + rand() * 39)
    }
  }
  for (const end of [0, -B.length]) {
    for (let i = 0; i < 245; i++) {
      const x = (rand() - 0.5) * 1380
      const station = 125 + rand() * 615
      const setback = end && Math.abs(x) < 64 ? x + (x < 0 ? -64 : 64) : x
      const harbor = end && station < 326 && x > 0
      tower(setback, end + (end ? -1 : 1) * station, 39 + rand() ** 2 * (harbor ? 46 : 240), 19 + rand() * 39)
    }
  }
  for (let i = blocks.length - 1; i >= 0; i--) {
    const m = blocks[i].mat.elements
    if (blocks[i].s > 3350 || (blocks[i].s > 3190 && m[12] < 0)) blocks.splice(i, 1)
  }
  blocks.sort((a, b) => a.s - b.s)
  const streamCity = (s, low) => {
    mesh.visible = s < 4300
    if (!mesh.visible) return
    mesh.material = low ? diffuse : facade
    const next = Math.floor(s / 80)
    if (next === cell) return
    cell = next
    let count = 0
    for (const item of blocks) {
      if (item.s < s - (s > 3110 ? 1650 : 320)) continue
      if (item.s > s + 1430) break
      const scale = item.mat.elements[0]
      if (Math.abs(item.s - s) > 820 && scale < 16) continue
      mesh.setMatrixAt(count, item.mat)
      mesh.setColorAt(count++, item.color)
    }
    mesh.count = count
    mesh.instanceMatrix.clearUpdateRanges()
    mesh.instanceMatrix.addUpdateRange(0, count * 16)
    mesh.instanceColor.clearUpdateRanges()
    mesh.instanceColor.addUpdateRange(0, count * 3)
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }
  scene.add(mesh)
  // Continuous quays form the two shores, below the building clusters.
  const banks = new T.InstancedMesh(cube, new T.MeshStandardMaterial({ color: 0x41464a, roughness: 1 }), 4)
  function quay(i, x, z, w, d) {
    dummy.position.set(x, 0, z)
    dummy.scale.set(w, 19, d)
    dummy.updateMatrix()
    banks.setMatrixAt(i, dummy.matrix)
  }
  quay(0, 806, -1600, 605, 4500)
  quay(1, -710, -1600, 690, 4500)
  quay(2, 0, 473, 900, 800)
  quay(3, 0, -B.length - 2473, 1350, 4800)
  scene.add(banks)
  const vertices = [],
    indices = []
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 360; i++) {
      const z = 2400 - i * 16
      const x = side * (1150 + 78 * Math.sin(i * 0.09))
      const h = 137 + 59 * Math.sin(0.088 * i) + 35 * Math.sin(i * 0.188) + rand() * 13
      const k = vertices.length / 3
      vertices.push(x, -1, z, x, h, z)
      if (i) indices.push(k - 2, k - 1, k, k - 1, k + 1, k)
    }
  }
  const hills = new T.BufferGeometry()
  hills.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  hills.setIndex(indices)
  scene.add(new T.Mesh(hills, new T.MeshBasicMaterial({ color: 0x404760, side: T.DoubleSide })))
  streamCity.preload = (renderer) => {
    const current = mesh.material
    mesh.material = diffuse
    renderer.gl.compile(mesh, renderer.camera, scene)
    mesh.material = current
  }
  streamCity.dispose = () => {
    facade.dispose()
    diffuse.dispose()
  }
  return streamCity
}
export function makeCoast(scene, pano, lateSky) {
  const sun = new T.Vector3(0.679, 0.162, -1).normalize()
  pano.mapping = T.EquirectangularReflectionMapping
  scene.environment = pano
  scene.environmentIntensity = 0.53
  scene.environmentRotation.y = -1.25
  scene.fog = new T.FogExp2(0xf4b592, 0.00115)
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        coast: { value: 0 },
        lateSky: { value: lateSky },
        pano: { value: pano },
        sun: { value: sun },
      },
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 10
  scene.add(sky)
  const key = new T.DirectionalLight(0xffc088, 3.35)
  key.castShadow = true
  key.shadow.normalBias = 0.023
  key.shadow.bias = -0.00026
  key.shadow.radius = 2.5
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 175 })
  key.shadow.camera.updateProjectionMatrix()
  const fill = new T.HemisphereLight(0xffede8, 0x988494, 0.59)
  scene.add(key, key.target, fill)
  const dusk = sun.clone(),
    gold = new T.Vector3(-0.96, 0.44, -0.07).normalize()
  const fogA = scene.fog.color.clone(),
    fogB = new T.Color(0xa5b7c2)
  const keyA = key.color.clone(),
    keyB = new T.Color(0xffe5bd)
  const bounceA = fill.color.clone(),
    bounceB = new T.Color(0xd4e7ff)
  const lighting = (s, tunnel) => {
    const k = T.MathUtils.smoothstep(s, 3130, 3660)
    sky.material.uniforms.coast.value = k
    sun.lerpVectors(dusk, gold, k).normalize()
    scene.fog.color.lerpColors(fogA, fogB, k)
    scene.fog.density = 0.00115 + 0.00087 * k
    fill.color.lerpColors(bounceA, bounceB, k)
    fill.intensity = (0.59 + 0.15 * k) * (1 - 0.56 * tunnel)
    key.color.lerpColors(keyA, keyB, k)
    key.intensity = (3.35 - 0.53 * k) * (1 - 0.92 * tunnel)
    scene.environmentIntensity = (0.53 + 0.06 * k) * (1 - 0.83 * tunnel)
    key.position.copy(key.target.position).addScaledVector(sun, 84)
  }
  const streamCity = skyline(scene)
  const water = new T.Mesh(
    new T.PlaneGeometry(8800, 8800),
    new T.ShaderMaterial({
      uniforms: {
        sun: { value: sun },
        t: { value: 0 },
        boat: { value: new T.Vector4() },
        wind: { value: null },
        horizonMap: { value: pano },
        impacts: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
      },
      vertexShader: `varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform sampler2D wind,horizonMap;uniform vec3 sun; uniform float t; uniform vec4 impacts[6],boat; varying vec3 p;
    float rand(vec2 q){
      vec3 t3=fract(vec3(q.xyx)*.1031);
      t3+=dot(t3,t3.yzx+33.33);
      return fract((t3.x+t3.y)*t3.z);
    }
    float ripple(vec2 q) {
      vec2 i=floor(q),f=fract(q);
      f=f*f*(3.-2.*f);
      return mix(mix(rand(i),rand(i+vec2(1.,0.)),f.x),
                 mix(rand(i+vec2(0.,1.)),rand(i+1.),f.x),f.y);
    }
    void main(){
      vec3 d=normalize(p-cameraPosition);
      vec2 q=vec2(p.x*.29+p.z*.12,p.z*.61-p.x*.36);
      float wave=1.4*ripple(q+vec2(.1,t*.45))+.72*ripple(q*2.-t*.3)-1.06;
      vec2 bp=p.xz-boat.xy;
      float foam=0.;
      float bow=120.;
      if(abs(bp.y)<105. && bp.x>-36. && bp.x<500.){
      float beam=23.*sqrt(smoothstep(0.,53.,bp.x));
      bow=abs(bp.y)-beam;
      float wake=smoothstep(.0,4.,bp.x)*(1.-smoothstep(275.,446.,bp.x));
      float crest=exp(-abs(bow-.5-wave*3.-.24*max(0.,bp.x-256.))*.3);
      foam=wake*crest*(.5+.064*boat.z);
      float churn=smoothstep(264.,304.,bp.x)*(1.-smoothstep(309.,489.,bp.x));
      foam+=churn*max(0.,.6+wave)*exp(-abs(bp.y)*.064);
      foam+=smoothstep(4.,9.,boat.z)*exp(-abs(bow-.15*bp.x)*.26)*wake;
      foam+=.62*exp(-abs(bp.x-abs(bp.y)*.68)*.19)*(1.-smoothstep(20.,69.,abs(bp.y)));
      }
      for(int i=0;i<6;i++){
        vec4 splash=impacts[i];
        float age=t-splash.z;
        if(age>0. && age<9. && abs(p.z-splash.y)<135.){
          float r=length(p.xz-splash.xy);
          float radius=age*9.*sqrt(splash.w);
          float q=r-radius+wave*2.4;
          float energy=exp(-age*.32)*splash.w;
          foam+=energy*(exp(-abs(q+wave*3.)*.28)+.44*exp(-r*.069));
          foam+=smoothstep(1.6,2.5,splash.w)*exp(-age*.63)*exp(-abs(r-radius-6.*wave)*.066);
          wave+=sin(q*.85)*exp(-abs(q)*.088)*energy*.51;
        }
      }
      float pier=min(min(abs(p.z+430.),abs(p.z+1050.)),min(abs(p.z+1960.),abs(p.z+2770.)));
      float footing=length(max(abs(vec2(p.x,pier))-vec2(16.,8.),vec2(0.)));
      foam+=.66*exp(-abs(footing-1.3+wave*2.3)*.83);
      // Wide swell and fine glints at bridge scale. Keep the impact fronts
      // and ship wake in the same world positions throughout the cut.
      vec2 slope=texture2D(wind,p.xz*.008+vec2(-.009,.004)*t).rg-.5;
      slope+=.63*(texture2D(wind,p.zx*.036+.013*t).gr-.5);
      slope+=.35*vec2(cos(dot(p.xz,vec2(.133,.048))-1.26*t),cos(dot(p.xz,vec2(.071,-.18))-1.51*t));
      vec3 n=normalize(vec3(.17*slope.x,1.,.15*slope.y+.036*wave));
      vec3 r=reflect(d,n);
      float fresnel=.024+.93*pow(1.-clamp(dot(-d,n),0.,1.),5.);
      float h=clamp(r.y,0.,1.);
      vec2 uv=vec2(fract(.5996+(atan(r.x,-r.z)-atan(sun.x,-sun.z))/6.2831853),
                  .5+asin(h)/3.141593-.029*smoothstep(0.,.12,h));
      vec3 env=texture2D(horizonMap,uv).rgb;
      vec3 sky=mix(vec3(.14,.24,.37),vec3(.8,.36,.19),exp(-6.*h))*(.58+.56*env);
      vec3 c=mix(vec3(.012,.065,.104)*(1.+wave*.29),sky,fresnel);
      float f=max(0.,dot(r,sun));
      c+=vec3(1.,.49,.2)*(.19*pow(f,26.)+.66*pow(f,165.)+4.5*pow(f,870.));
      c*=1.-.63*smoothstep(-5.,6.,bp.x)*(1.-smoothstep(275.,308.,bp.x))*(1.-smoothstep(0.,12.,bow));
      c=mix(c,vec3(1.31,1.5,1.57),clamp(foam*(.68+wave*.53),0.,1.));
      gl_FragColor=vec4(mix(c,vec3(.92,.52,.32),smoothstep(600.,2200.,length(cameraPosition-p))),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  )
  // Let opaque road and city depth reject covered water pixels before
  // evaluating the ripple and impact shaders.
  water.renderOrder = 9
  water.layers.set(1)
  water.rotation.x = -Math.PI / 2
  water.position.z = -B.length / 2
  scene.add(water)
  return { key, water, streamCity, lighting }
}
