import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { disaster as D } from '../config.js'
import { randomSeed } from './Traffic.js'
import { Pool } from './Pool.js'

const S = D.supports[1],
  { smoothstep } = T.MathUtils
const colors = [
  0x9e422a, 0x3c647d, 0x167775, 0x893225, 0xbc492c, 0xb78734, 0x59819a, 0x95352c, 0x145665, 0xc4bfb3,
  0x1c3555, 0xcf5938,
]
function finish(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), randomSeed(4734))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function shipMap() {
  return finish(4096, 512, (g, rand) => {
    const paint = g.createLinearGradient(0, 0, 0, 512)
    for (const [a, c] of [
      [0, '#334250'],
      [0.5, '#172a39'],
      [0.8, '#101920'],
      [0.801, '#b14630'],
      [1, '#582a26'],
    ])
      paint.addColorStop(a, c)
    g.fillStyle = paint
    g.fillRect(0, 0, 4096, 512)
    for (let y = 0; y < 512; y += 52) {
      for (let x = -100 * rand(); x < 4096; x += 151) {
        g.strokeStyle = '#03090959'
        g.strokeRect(x, y, 151, 52)
        g.fillStyle = 'rgba(220,228,230,' + rand() * 0.052 + ')'
        g.fillRect(x + 1, y + 1, 150, 51)
      }
    }
    for (let i = 0; i < 1000; i++) {
      const x = rand() * 4096,
        y = 100 + rand() * 362,
        l = rand() ** 2 * 173
      const streak = g.createLinearGradient(0, y, 0, y + l)
      streak.addColorStop(0, '#c1673370')
      streak.addColorStop(1, '#a0351700')
      g.fillStyle = streak
      g.fillRect(x, y, 1 + rand() * 6, l)
    }
    for (let i = 0; i < 160000; i++) {
      g.fillStyle = i % 2 ? '#08071027' : '#e2a57a18'
      g.fillRect(rand() * 4096, rand() * 512, 2, 2)
    }
    g.fillStyle = '#c9c8bd'
    g.font = '900 163px Arial'
    g.fillText('M E R I D I A N', 1150, 350, 1740)
    g.font = 'bold 34px Arial'
    g.fillText('S O L S T I C E', 250, 282)
    for (let j = 0; j < 18; j++) {
      g.fillRect(166, 310 + j * 11, 19, 4)
      g.fillRect(3990, 310 + j * 11, 19, 4)
    }
    g.strokeStyle = '#f6ead2'
    g.lineWidth = 7
    g.beginPath()
    g.arc(975, 282, 64, 0, 6.29)
    g.stroke()
    g.fillRect(886, 281, 175, 7)
    g.fillRect(975, 225, 7, 114)
  })
}
// Baked ribs and locking hardware stay legible even below a pixel per rib.
export function cargoMaterial() {
  const map = finish(1024, 512, (g, r) => {
    g.fillStyle = '#cecece'
    g.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 40; i++) {
      const x = i * 25.6
      g.fillStyle = '#828282'
      g.fillRect(x, 8, 6, 237)
      g.fillStyle = '#eeeeee'
      g.fillRect(x + 6, 8, 5, 237)
    }
    g.fillStyle = '#fff'
    g.font = 'italic 900 66px Arial'
    g.fillText('M / L', 85, 110)
    g.font = 'bold 32px Arial'
    g.fillText('PACIFIC', 785, 205)
    g.fillStyle = '#999'
    g.fillRect(0, 256, 1024, 256)
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#c6c6c6'
      g.fillRect(i * 512 + 14, 264, 485, 236)
      for (let j = 0; j < 4; j++) {
        g.fillStyle = '#aaa'
        g.fillRect(i * 512 + 38, 278 + j * 54, 440, 38)
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = 128 + i * 256
      g.fillStyle = '#666'
      g.fillRect(x, 265, 32, 231)
      g.fillStyle = '#fff'
      g.fillRect(x, 265, 18, 231)
      g.fillRect(x - 48, 406, 80, 8)
    }
    for (let i = 0; i < 10000; i++) {
      g.fillStyle = r() > 0.5 ? '#0002' : '#fff4'
      g.fillRect(r() * 1024, r() * 512, 4, 3)
    }
    for (const y of [0, 256]) {
      g.strokeStyle = '#484848'
      g.lineWidth = 9
      g.strokeRect(0, y, 1024, 256)
      for (const x of [3, 982])
        for (const j of [3, 236]) {
          g.fillStyle = '#ededed'
          g.fillRect(x, y + j, 38, 16)
        }
    }
  })
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.72 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
      #include <uv_vertex>
      vMapUv.y=uv.y*.5+(abs(normal.x)>.9 ? 0. : .5);
    `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
     #include <color_fragment>
     diffuseColor.rgb+=vec3(smoothstep(.91,1.,sampledDiffuseColor.r)*.43);
    `,
    )
  }
  return mat
}
export async function makeShip(scene, cargo) {
  const { scene: ship } = await new GLTFLoader().loadAsync('/models/meridian.glb')
  scene.add(ship)
  const pier = ship.getObjectByName('Pier')
  const rebar = ship.getObjectByName('Rebar')
  scene.add(pier, rebar)
  pier.position.set(13.3, 0, -S)
  rebar.position.copy(pier.position)
  const hull = ship.getObjectByName('Hull')
  hull.material.map = shipMap()
  // The Blender exporter has already converted the UV origin for glTF.
  hull.material.map.flipY = false
  hull.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
      #include <uv_vertex>
      if(position.z<0.)vMapUv.x=1.-vMapUv.x;
    `,
    )
  }
  hull.material.color.set(0xffffff)
  hull.material.side = T.DoubleSide
  hull.material.roughness = 0.75
  ship.traverse((o) => {
    if (o.isMesh) {
      o.material.side = T.DoubleSide
      o.layers.set(2)
    }
  })
  // The superstructure, rails, anchor and deck share the same steel
  // finish. Bake their individual colours into one static draw.
  const fittings = []
  for (const mesh of ship.children.slice()) {
    if (!mesh.isMesh || mesh === hull || mesh.name === 'Lamps') continue
    mesh.updateMatrix()
    const geo = mesh.geometry
    geo.applyMatrix4(mesh.matrix)
    geo.deleteAttribute('uv')
    const count = geo.attributes.position.count
    const colors = new T.BufferAttribute(new Float32Array(count * 3), 3)
    for (let i = 0; i < count; i++)
      colors.setXYZ(i, mesh.material.color.r, mesh.material.color.g, mesh.material.color.b)
    geo.setAttribute('color', colors)
    fittings.push(geo)
    ship.remove(mesh)
    mesh.material.dispose()
  }
  const top = new T.Mesh(
    mergeGeometries(fittings),
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.67 }),
  )
  top.layers.set(2)
  ship.add(top)
  for (const geo of fittings) geo.dispose()
  const lamp = ship.getObjectByName('Lamps')
  lamp.material.emissive.set(0xffbb54)
  lamp.material.emissiveIntensity = 2
  // Salt-darkened foot, board-form seams, and high-visibility corner bands.
  pier.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 pierPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      pierPoint=position;
    `,
      )
    shader.fragmentShader =
      'varying vec3 pierPoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 local=pierPoint;
      float grit=fract(sin(dot(floor(local*22.),vec3(23.12,31.4,89.42)))*712.6);
      float seam=1.-smoothstep(.015,.057,abs(fract(local.y*.38)-.5));
      diffuseColor.rgb*=.47+.43*smoothstep(1.,6.,local.y)+.18*grit-seam*.31;
      if(local.y>12.6 && local.y<15.7 && (abs(local.x)>6.6 || abs(local.z)>9.6)){
        float stripe=step(.5,fract((local.x+local.z+local.y)*.44));
        diffuseColor.rgb=mix(vec3(.017),vec3(.79,.38,.036),stripe)*(.84+.18*grit);
      }
    `,
      )
  }
  pier.layers.set(2)
  rebar.layers.set(2)
  const uv = pier.geometry.attributes.uv
  const positions = pier.geometry.attributes.position
  const base = positions.array.slice()
  // Each fracture island is tagged in the Blender mesh. Rotate it about
  // its own centre of mass, without moving its shared rest boundary.
  const pivots = Array.from({ length: 180 }, () => new T.Vector4(0, 0, 0, 0))
  for (let i = 0; i < positions.count; i++) {
    const p = pivots[Math.floor(uv.getX(i) * 180)]
    p.x += positions.getX(i)
    p.y += positions.getY(i)
    p.z += positions.getZ(i)
    p.w++
  }
  for (const p of pivots) p.divideScalar(p.w || 1)
  const bow = hull.geometry.attributes.position
  const rest = bow.array.slice()
  const rand = randomSeed(893)
  const stacks = []
  for (let bay = 0; bay < 18; bay++) {
    if (bay === 14 || bay === 15 || bay === 17) continue
    const rows = bay === 0 ? 14 : 16
    for (let row = 0; row < rows; row++) {
      const height = bay === 0 ? 4 : 4 + Math.floor(rand() * 4)
      for (let k = 0; k < height; k++) {
        // Only exposed boxes need rendering.
        if (row > 0 && row < rows - 1 && k < 3 && bay !== 0 && bay !== 13 && bay !== 16) continue
        stacks.push({
          x: 48 + bay * 12.65,
          y: 20.12 + k * 2.86,
          z: (row - (rows - 1) * 0.5) * 2.55,
          k,
          bay,
          row,
          loose: k >= 3 && row === rows - 1 && bay < 4,
          delay: 0.54 + rand() * 1.2,
          color: colors[Math.floor(rand() * colors.length)],
        })
      }
    }
  }
  const cargoes = new Pool(ship, new T.BoxGeometry(), cargo, stacks.length)
  cargoes.layers.set(2)
  let lastShift = -1
  function update(d) {
    const t = d.time,
      clock = d.clock
    ship.position.set(d.shipX, Math.sin(clock * 0.67) * 0.17, -S)
    ship.rotation.set(
      0.008 * Math.sin(clock * 0.62) + 0.035 * Math.max(t, 0) * Math.exp(-Math.max(t, 0) * 0.45),
      0,
      0.0013 * Math.cos(clock * 0.7),
    )
    ship.visible = d.game.car.s < S + (d.rear ? 400 : 200)
    pier.visible = rebar.visible = ship.visible && (d.horns > 0 || d.game.car.s > S - 425)
    if (!ship.visible) return
    if ((t < 0 && lastShift === 0) || (t > 7 && lastShift === 7)) return
    lastShift = Math.min(7, Math.max(t, 0))
    const crush = Math.max(0, D.bowContact - d.shipX)
    const push = smoothstep(t, 0.08, 1.9)
    for (let i = 0; i < bow.count; i++) {
      const x = rest[i * 3],
        y = rest[i * 3 + 1],
        z = rest[i * 3 + 2]
      const k = Math.max(0, 1 - x / 22) * Math.max(0, 1 - Math.abs(z) / 13)
      if (k > 0)
        bow.setXYZ(
          i,
          x + k * crush * (0.63 + 0.18 * Math.sin(y * 1.47)),
          y + k * push * 1.6,
          z * (1 + k * push * 0.4),
        )
    }
    bow.needsUpdate = true
    hull.geometry.computeVertexNormals()
    for (let i = 0; i < positions.count; i++) {
      const tag = Math.floor(uv.getX(i) * 180)
      const row = Math.floor((tag % 36) / 6)
      const col = Math.floor(tag / 36)
      const side = (tag % 6) - 2.5
      const brittle = col >= 3 && row >= 1 && Math.abs(side) < 2
      const age = Math.max(0, t - (4 - col) * 0.15 - Math.abs(side) * 0.055)
      const spread = smoothstep(age, 0, 1.4)
      const fly = brittle ? Math.min(age, 4) : 0
      const x = base[3 * i],
        y = base[3 * i + 1],
        z = base[3 * i + 2]
      const pivot = pivots[tag],
        a = fly * (0.65 + Math.sin(tag) * 0.36)
      const q = fly * side * 0.53,
        dx = x - pivot.x,
        dy = y - pivot.y,
        dz = z - pivot.z
      const h = dy * Math.cos(q) - dz * Math.sin(q)
      positions.setXYZ(
        i,
        pivot.x + dx * Math.cos(a) - h * Math.sin(a) - spread * (col * 0.32 + Math.sin(tag) * 0.4) - fly * 2,
        pivot.y +
          h * Math.cos(a) +
          dx * Math.sin(a) -
          spread * 0.8 +
          fly * (3 + Math.sin(tag) * 3 - 4.905 * fly),
        pivot.z + dz * Math.cos(q) + dy * Math.sin(q) + side * (spread * 0.14 + fly * 3.6),
      )
    }
    positions.needsUpdate = true
    pier.geometry.computeVertexNormals()
    cargoes.count = 0
    for (const box of stacks) {
      const age = box.loose ? Math.min(4, Math.max(0, t - box.delay)) : 0
      const shift = push * (0.34 + 0.112 * box.k)
      cargoes.box(
        box.x - shift - 2 * age,
        box.y - 4.905 * age * age,
        box.z + 5.9 * age,
        12.17,
        2.76,
        2.45,
        box.color,
        -age * 0.87,
        0.12 * age,
        0.32 * age,
      )
    }
    cargoes.flush()
  }
  return update
}
