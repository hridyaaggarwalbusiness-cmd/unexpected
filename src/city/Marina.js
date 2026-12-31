import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { place, heading } from '../world/Path.js'
import { BORDER, random, clamp } from './Network.js'
import { transform } from './Places.js'

const seaLevel = 60.8
const waves = [
  [0.19, 0.093, 0.051, 0.79],
  [0.122, 0.36, 0.23, 1.75],
  [0.063, -0.21, 0.59, 2.18],
  [0.038, 0.77, -0.46, 2.93],
]
export function waterHeight(x, s, time) {
  let y = seaLevel
  for (const [a, k, l, w] of waves) y += a * Math.sin(x * k + s * l - time * w)
  return seaLevel + (y - seaLevel) * attenuation(x, s)
}
const attenuation = (x, s) => 0.34 + 0.66 * T.MathUtils.smoothstep(-x, 238, 294)
export const getWaterHeight = waterHeight
export function getWaterNormal(x, s, t) {
  return new T.Vector3(
    waterHeight(x - 0.1, s, t) - waterHeight(x + 0.1, s, t),
    0.2,
    waterHeight(x, s - 0.1, t) - waterHeight(x, s + 0.1, t),
  ).normalize()
}
export function getWaterVelocity(x, s, t) {
  let y = 0,
    dx = 0,
    ds = 0
  for (const [a, k, l, w] of waves) {
    const phase = x * k + s * l - t * w,
      f = (0.48 * a * w * Math.sin(phase)) / Math.hypot(k, l)
    y -= a * w * Math.cos(phase)
    dx += k * f
    ds += l * f
  }
  return new T.Vector3(dx, y, ds).multiplyScalar(attenuation(x, s))
}
export const coastline = (s) => -261 + 2.4 * Math.sin(s * 0.061) + 1.5 * Math.sin(s * 0.127)
export function beachHeight(road, x, s) {
  const t = clamp((-x - 222) / (-coastline(s) - 222), 0, 1.42)
  return (
    T.MathUtils.lerp(road.elevation(s) + 0.145, seaLevel, t) +
    0.11 * Math.sin(s * 0.71 + x * 0.18) * Math.sin(t * Math.PI)
  )
}

// Float the hull on four longitudinal/lateral samples, independent of render rate.
function craft(type) {
  const parts = [],
    white = 0xf0eada,
    navy = 0x143346,
    teak = 0x9d6540,
    chrome = 0xadbab9
  const yacht = type === 'yacht',
    ski = type === 'jet-ski'
  function add(g, color, x = 0, y = 0, z = 0) {
    g.translate(x, y, z)
    const c = new T.Color(color)
    const n = g.attributes.position.count,
      arr = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) c.toArray(arr, 3 * i)
    g.setAttribute('color', new T.BufferAttribute(arr, 3))
    g.deleteAttribute('uv')
    parts.push(g.index ? g.toNonIndexed() : g)
  }
  const beam = (x, y, z, u, v, w, r, c) => {
    const dir = new T.Vector3(u - x, v - y, w - z)
    const g = new T.CylinderGeometry(r, r, dir.length(), 6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()))
    add(g, c, (x + u) / 2, (y + v) / 2, (z + w) / 2)
  }
  function shell(rows, color) {
    const points = [],
      idx = []
    for (const [z, w, h, b] of rows) {
      for (const [u, v] of [
        [-1, 0.88],
        [-0.81, 0.22],
        [0, 0],
        [0.81, 0.22],
        [1, 0.88],
        [0.87, 1],
        [-0.87, 1],
      ]) {
        const i = points.length / 3
        points.push(u * w, b + v * (h - b), z)
        if (i >= 7) {
          const j = i % 7 === 6 ? i - 6 : i + 1
          idx.push(i, j, j - 7, i, j - 7, i - 7)
        }
      }
    }
    for (let i = 1; i < 6; i++) idx.push(0, i, i + 1)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g, color)
  }
  const hull = [
    [5, 1.36, 0.71, -0.53],
    [4, 1.58, 0.8, -0.65],
    [1, 1.69, 0.85, -0.83],
    [-1, 1.6, 0.94, -0.75],
    [-3.5, 1.06, 1.18, -0.32],
    [-5, 0.04, 1.31, 0.86],
  ]
  shell(hull, ski ? 0xb54221 : white)
  shell(
    hull.map(([z, w, h, b]) => [z, w * 1.025, h - 0.16, h - 0.42]),
    navy,
  )
  const deck = (x, y, z, w, h, d, c) => add(new T.BoxGeometry(w, h, d), c, x, y, z)
  deck(0, 0.83, 3, 2.58, 0.07, 3.89, teak)
  if (ski) {
    shell(
      [
        [3, 0.57, 1.42, 0.78],
        [1, 0.78, 1.68, 0.82],
        [-1, 0.66, 1.49, 0.85],
        [-2, 0, 1.26, 0.87],
      ],
      navy,
    )
    beam(0, 1, -2, 0, 2.4, -1, 0.23, navy)
    beam(-1, 2.4, -1, 1, 2.4, -1, 0.13, navy)
  } else {
    for (const k of [-1, 1]) {
      deck(k, 1.12, 2, 0.54, 0.49, 2.21, white)
      deck(k, 1.42, 2, 0.48, 0.12, 2.14, 0xcead85)
      let prev
      for (const [z, w, h] of hull) {
        const p = [k * w * 0.92, h + 0.48, z]
        beam(k * w * 0.92, h - 0.1, z, ...p, 0.023, chrome)
        if (prev) beam(...prev, ...p, 0.031, chrome)
        prev = p
      }
      for (let i = 0; i < 4; i++) deck(k * 1.621, 0.44, i * 0.78 - 0.86, 0.06, 0.18, 0.44, navy)
    }
    shell(
      [
        [1.7, 1.25, 1.37, 0.72],
        [-1.5, 1.35, 1.53, 0.79],
        [-3.41, 0.92, 1.21, 0.78],
      ],
      white,
    )
    shell(
      [
        [1.36, 1.22, 2.31, 1.32],
        [-0.96, 1.26, 2.25, 1.35],
        [-2.39, 1.03, 1.48, 1.36],
      ],
      navy,
    )
    if (yacht) {
      shell(
        [
          [2.6, 1.32, 2.49, 2.29],
          [-1.18, 1.36, 2.59, 2.24],
          [-1.84, 0.83, 2.42, 2.29],
        ],
        white,
      )
      for (const k of [-1, 1]) beam(k * 1.13, 0.84, 3.2, k * 1.13, 2.36, 2.4, 0.071, white)
      beam(0, 2.43, 0.4, 0, 4.46, 1.1, 0.047, chrome)
      add(new T.SphereGeometry(0.28, 10, 6), white, 0, 3.13, 0.64)
      deck(0, 3.54, 0.88, 1.21, 0.096, 0.18, white)
    }
  }
  return mergeGeometries(parts)
}

export function marina(group, road, kit, clock, { put, batch, structure, detail, trunk, metal, tree }) {
  const rng = random(246)
  const sand = new T.MeshStandardMaterial({
    map: kit.concrete,
    vertexColors: true,
    roughness: 0.87,
    side: T.DoubleSide,
  })
  const p = new T.Vector3()
  function grid(nx, nz, at, material) {
    const pos = [],
      uv = [],
      tint = [],
      idx = [],
      chart = []
    for (let i = 0; i <= nz; i++)
      for (let j = 0; j <= nx; j++) {
        const [x, s, y, c] = at(i / nz, j / nx)
        place(p, x, y, s)
        pos.push(...p.toArray())
        chart.push(x, s)
        uv.push(x * 0.27, s * 0.29)
        tint.push(...new T.Color(c).toArray())
        const k = pos.length / 3 - 1
        if (i && j) idx.push(k - nx - 2, k - nx - 1, k, k, k - 1, k - nx - 2)
      }
    const geo = new T.BufferGeometry()
    for (const [name, a, n] of [
      ['position', pos, 3],
      ['color', tint, 3],
      ['uv', uv, 2],
      ['chart', chart, 2],
    ])
      geo.setAttribute(name, new T.Float32BufferAttribute(a, n))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, material)
    mesh.layers.set(1)
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const strand = grid(
    32,
    164,
    (i, j) => {
      const s = BORDER + 550 + i * 393,
        x = -221 - j * 61
      const y = beachHeight(road, x, s)
      const c = new T.Color(0xe8c994).lerp(new T.Color(0x977653), 1 - T.MathUtils.smoothstep(y, 60.85, 61.48))
      return [x, s, y, c]
    },
    sand,
  )
  const water = new T.ShaderMaterial({
    uniforms: {
      clock,
      normalMap: { value: kit.normal },
      clouds: { value: kit.sky },
      sun: { value: new T.Vector3(-0.96, 0.44, -0.07).normalize() },
    },
    transparent: true,
    forceSinglePass: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `
    uniform float clock;
    varying vec3 P,N; varying vec2 st;
    attribute vec2 chart;
    void wave(inout vec3 offset,inout vec2 slope,float a,vec2 k,float speed){
      float phase=dot(chart,k)-clock*speed;
      offset.y+=a*sin(phase);
      offset.xz+=.48*a*normalize(k)*cos(phase);
      slope+=a*k*cos(phase);
    }
    void main(){
      st=chart;
      vec3 delta=vec3(0.);
      vec2 slope=vec2(0.);
      ${waves.map(([a, k, l, w]) => 'wave(delta,slope,' + a + ',vec2(' + k + ',' + l + '),' + w + ');').join('\n')}
      float damping=.34+.66*smoothstep(238.,294.,-chart.x);
      delta*=damping;slope*=damping;
      mat2 toWorld=mat2(.809017,-.587785,-.587785,-.809017);
      N=normalize(vec3(0.,1.,0.)+vec3(toWorld*(-slope),0.).xzy);
      P=position+vec3(toWorld*delta.xz,delta.y).xzy;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
    fragmentShader: `
    uniform float clock;uniform sampler2D normalMap, clouds;uniform vec3 sun;
    varying vec2 st;varying vec3 P,N;
    void main(){
      vec3 v=normalize(cameraPosition-P);
      vec2 ripple=texture2D(normalMap,st*.051+clock*.016).xy+texture2D(normalMap,st.yx*.11-clock*.023).xy-1.;
      // Short wind chop rides over long gravity waves. Break up the
      // highlight at different scales without a planar reflection camera.
      vec2 chop=texture2D(normalMap,.018*st.yx+vec2(clock*.009,0.)).gr-.5;
      float a=dot(st,vec2(2.7,.91))+clock*1.4+6.*chop.x;
      float b=dot(st,vec2(-1.9,4.2))-clock*2.1+8.*chop.y;
      vec2 facets=.032*vec2(sin(a)+.71*cos(b),cos(a*.43+b)+.6*cos(a));
      vec3 n=normalize(N+vec3(.7*ripple+facets+.53*chop,0.).xzy);
      float shore=-261.+2.4*sin(st.y*.061)+1.5*sin(st.y*.127);
      float depth=mix(9.,(shore-st.x)*.103+P.y-60.8,smoothstep(12899.,12912.,st.y)*(1.-smoothstep(13280.,13293.,st.y)));
      float f=.045+.79*pow(1.-clamp(dot(v,n),0.,1.),4.);
      vec3 r=reflect(-v,n);
      vec3 sea=mix(vec3(.064,.362,.32),vec3(.015,.084,.128),smoothstep(.2,6.,depth));
      float h=clamp(r.y,0.,1.);
      vec2 skyUV=vec2(fract(.44+atan(r.x,-r.z)/6.2831853),.5+asin(h)/3.14159265);
      vec3 sky=mix(vec3(.48,.61,.71),vec3(.105,.244,.45),smoothstep(.02,.75,h));
      sky*=.69+.78*sqrt(clamp(texture2D(clouds,skyUV).rgb,vec3(0.),vec3(2.)));
      vec3 c=mix(sea,sky,f*.79)*(.93+.84*chop.y+.56*ripple.x+.12*sin(a)*cos(b));
      c+=.046*pow(abs(sin(.47*a)+cos(.42*b))*.5,6.)*exp(-abs(depth)*.48);
      c+=vec3(1.,.8,.52)*pow(max(dot(r,sun),0.),308.)*3.;
      // Nearest berth on the regular four-pier grid, in road metres.
      float pier=12723.+51.*clamp(floor((st.y-12723.)/51.+.5),0.,3.);
      float lane=clamp(floor((-st.x-246.)/11.+.5),0.,2.);
      float scale=lane<.5?1.33:lane<1.5?.86:.34;
      float berth=lane<.5?9.:lane<1.5?6.5:3.8;
      vec2 local=vec2(st.x+246.+lane*11.,abs(st.y-pier)-berth)+ripple;
      float hull=length(local/(scale*vec2(2.35,5.95)));
      float dock=length(max(vec2(0.),abs(st-vec2(-251.,pier))-vec2(25.,1.57)));
      c*=1.-.58*max(1.-smoothstep(.56,1.46,hull),1.-smoothstep(.0,1.46,dock));
      float foam=(1.-smoothstep(.02,.27,abs(depth+.23*ripple.x-.07)))*(.76+1.6*ripple.y);
      c=mix(c,vec3(.94,.94,.87),clamp(foam,0.,1.));
      gl_FragColor=vec4(mix(c,vec3(.39,.48,.56),smoothstep(150.,620.,distance(P,cameraPosition))),.36+.62*smoothstep(-.1,1.3,depth)+.25*foam);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const bay = grid(98, 301, (i, j) => [-201 - 184 * j, BORDER + 170 + i * 784, seaLevel, 0xffffff], water)
  const boats = [],
    mat = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.29,
      metalness: 0.23,
    })
  const types = ['yacht', 'speedboat', 'jet-ski'],
    geos = types.map(craft)
  const parasol = batch(
    new T.ConeGeometry(1, 0.46, 12),
    new T.MeshStandardMaterial({ side: T.DoubleSide }),
    55,
  )
  const timber = 0xa88564
  for (let s = BORDER + 560; s < BORDER + 930; s += 4) {
    const y = road.elevation(s)
    put(structure, -223, s, -0.11, 3.42, 0.55, 4.08, timber, 301)
    for (let j = 0; j < 8; j++)
      put(detail, -223, s + j * 0.45 - 1.62, 0.175, 3.36, 0.029, 0.423, 0xc49a70, 77)
    if (s % 20 === 2) tree(-226, s, beachHeight(road, -226, s) - y, 1.15, true)
    if (rng() > 0.35) continue
    const x = -232 - rng() * 14
    const dy = beachHeight(road, x, s) - y
    put(trunk, x, s, dy + 1.14, 0.039, 2.43, 0.039, 0xe7e1c3, 177)
    put(parasol, x, s, dy + 2.29, 1.64, 1.51, 1.64, rng() > 0.5 ? 0xd5804a : 0xf5e6c1, 229)
    for (const side of [-1, 1]) {
      put(detail, x, s + side * 0.87, dy + 0.31, 1.93, 0.18, 0.68, 0xf4e6bf, 141, 0, 0, 0.07)
      put(detail, x + 0.64, s + side * 0.87, dy + 0.58, 0.88, 0.14, 0.68, 0x367c84, 144, 0, 0, 0.65)
      for (const u of [-0.73, 0.73])
        put(metal, x + u, s + side * 0.87, dy + 0.15, 0.13, 0.37, 0.58, 0x4c5855, 94)
    }
  }
  for (let s = BORDER + 373; s < BORDER + 543; s += 51) {
    const y = road.elevation(s)
    const land = (x, h, w, d, z, c = timber) => put(structure, x, s, h - y, w, d, z, c, 312)
    for (let j = 0; j < 35; j++)
      put(detail, -241 - j, s, 61.58 - y, 0.97, 0.058, 3.17, j % 2 ? 0x947256 : timber, 103)
    const rise = y + 0.16 - 61.56
    put(structure, -233, s, 61.45 + 0.5 * rise - y, 13.5, 0.24, 3, timber, 259, 0, 0, Math.atan(rise / 13))
    land(-258, 61.42, 37, 0.28, 3.3)
    for (let j = 0; j < 8; j++) {
      const x = -241 - 5 * j
      for (const k of [-1, 1]) put(trunk, x, s + k * 1.57, 60.41 - y, 0.13, 3.44, 0.13, 0x5c5046, 249)
    }
    for (let j = 0; j < 6; j++) {
      const type = j % 3,
        x = -246 - 11 * type,
        z = s + (j < 3 ? 1 : -1) * (type === 0 ? 9 : type === 1 ? 6.5 : 3.8)
      const mesh = new T.Mesh(geos[type], mat)
      mesh.scale.setScalar([1.33, 0.86, 0.34][type])
      mesh.layers.set(1)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      boats.push({ mesh, x, s: z, type: types[type], boarding: transform(x, s + (j < 3 ? 1 : -1), 61.56) })
    }
  }
  // Short floating fingers below Port Azure's quay.
  for (const s of [3577, 3712, 3820, 3960, 4052]) {
    const y = road.elevation(s)
    put(structure, -39, s, 61.45 - y, 27, 0.24, 2.95, timber, 270)
    put(
      structure,
      -21,
      s,
      61.47 - y + (y - 61.43) * 0.5,
      10,
      0.23,
      2.86,
      timber,
      274,
      0,
      0,
      Math.atan((y - 61.43) / 10),
    )
    for (const k of [-1, 1]) {
      const mesh = new T.Mesh(geos[k > 0 ? 0 : 1], mat)
      mesh.layers.set(1)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      boats.push({
        mesh,
        x: -35,
        s: s + 7.1 * k,
        type: k > 0 ? 'yacht' : 'speedboat',
        boarding: transform(-35, s + k, 61.57),
      })
    }
  }
  kit.boats = boats
  return (c) => {
    strand.visible = c.s > BORDER + 246 && c.x < 103
    bay.visible = c.s > BORDER && c.x < 152
    for (const b of boats) {
      const { mesh, x, s } = b
      mesh.visible = (x - c.x) ** 2 + (s - c.s) ** 2 < 325 ** 2
      if (!mesh.visible) continue
      if (b.controlled) {
        place(mesh.position, x, b.y, s)
        mesh.rotation.set(b.pitch, heading(s) - b.yaw, b.roll, 'YXZ')
        continue
      }
      const t = clock.value,
        l = mesh.scale.x * 3.5,
        w = mesh.scale.x
      const f = waterHeight(x, s + l, t),
        r = waterHeight(x, s - l, t),
        a = waterHeight(x - w, s, t),
        d = waterHeight(x + w, s, t)
      place(mesh.position, x, (f + r + a + d) * 0.25, s)
      mesh.rotation.set(
        Math.atan((f - r) / (2 * l)),
        heading(s) - (b.yaw || 0),
        Math.atan((d - a) / (2 * w)),
        'YXZ',
      )
    }
  }
}
