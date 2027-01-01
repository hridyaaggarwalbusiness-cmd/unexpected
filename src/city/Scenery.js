import { ramps as jumps } from '../roam/Terrain.js'
import { piazza } from './Plaza.js'
import { marina } from './Marina.js'
import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { place, heading } from '../world/Path.js'
import { interiors } from './Interiors.js'
import { architecture } from './Architecture.js'
import { reservation, transform } from './Places.js'
import { roads, quarter, nodes, random, ramps, START, BORDER, MOTORWAY, PORTAL, TUNNEL } from './Network.js'
import { masonry as concreteFinish, facade, wind, leaves, signage, shopfront } from './Materials.js'

const pi = Math.PI
const sand = 0xd1c8b6,
  ivory = 0xeae5d9,
  slate = 0x42484b,
  zinc = 0x83898a
const green = [0x657633, 0x97a455, 0x445b32, 0x93a772, 0x537341]

const cube = new T.BoxGeometry(),
  panel = new T.PlaneGeometry(),
  rod = new T.CylinderGeometry(1, 1, 1, 7)
const color = new T.Color(),
  obj = new T.Object3D()

// Keep immutable transforms in 128 m cells. Only the visible prefix of
// each instance buffer is refreshed, on crossing a 10 m threshold.
class Stream {
  angles = new T.Euler()
  cells = new Map()
  pools = []
  constructor(parent, road) {
    this.parent = parent
    this.road = road
  }
  batch(shape, material, budget, shadow = true, detail = true) {
    const pool = new Pool(this.parent, shape, material, budget, detail)
    pool.castShadow = pool.receiveShadow = shadow
    pool.streamId = this.pools.length
    this.pools.push(pool)
    return pool
  }
  put(pool, x, s, h, w, y, d, tint, range = 210, angle = 0, rx = 0, rz = 0, absolute = false) {
    const ix = Math.floor(x / 128),
      is = Math.floor(s / 128),
      key = is * 100 + ix
    let cell = this.cells.get(key)
    if (!cell) this.cells.set(key, (cell = []))
    place(obj.position, x, h + (absolute ? 0 : this.road.elevation(s)), s)
    obj.rotation.set(rx, heading(s) + angle, rz, 'YXZ')
    obj.scale.set(w, y, d)
    obj.updateMatrix()
    cell.push(pool.streamId, x, s, range, 0, ...obj.matrix.elements)
    color.set(tint)
    cell.push(color.r, color.g, color.b)
  }
  // Contiguous transforms avoid a typed array, buffer and object per prop.
  seal() {
    for (const [key, cell] of this.cells) this.cells.set(key, new Float32Array(cell))
  }
  update(c, low, camera, rear) {
    const a = heading(c.s) - this.angles.setFromQuaternion(camera.quaternion, 'YXZ').y
    const dir = Math.round(a * 6)
    const sin = Math.sin(a),
      cos = Math.cos(a)
    const key = Math.round(c.s / 10) * 128 + Math.round(c.x / 10)
    const zoom = Math.round(camera.projectionMatrix.elements[5] * 4)
    if (key === this.key && low === this.low && this.dir === dir && zoom === this.zoom && this.rear === rear)
      return
    this.zoom = zoom
    this.rear = rear
    // Presentation samples interpolate speed and yaw. Direct camera sweeps
    // and physics samples may supply velocity components instead.
    const leadX = (c.vx ?? c.speed * Math.sin(c.yaw)) * 0.24,
      leadS = (c.vs ?? c.speed * Math.cos(c.yaw)) * 0.24
    this.dir = dir
    this.key = key
    this.low = low
    for (const p of this.pools) p.count = 0
    const margin = rear ? 140 : low ? 33 : 72
    const slope = Math.max(1.06, (camera.aspect / camera.projectionMatrix.elements[5]) * 1.32)
    const ix = Math.floor(c.x / 128),
      is = Math.floor(c.s / 128)
    for (let i = is - 7; i <= is + 7; i++)
      for (let j = ix - 7; j <= ix + 7; j++) {
        const cell = this.cells.get(i * 100 + j)
        if (!cell) continue
        for (let index = 0; index < cell.length; index += 24) {
          const pool = this.pools[cell[index]],
            x = cell[index + 1],
            s = cell[index + 2],
            range = cell[index + 3]
          const r = low && range < 500 ? 0.74 * range : range
          const ds = s - c.s,
            dx = x - c.x,
            dist = ds * ds + dx * dx
          if (Math.min(dist, (dx - leadX) ** 2 + (ds - leadS) ** 2) > r * r) continue
          const z = ds * cos + dx * sin
          const big = range > 380
          if (
            dist > margin * margin &&
            (z < -margin || Math.abs(dx * cos - ds * sin) > z * (big ? 1.92 : slope) + (big ? 64 : 29))
          )
            continue
          if (low && pool.small && dist > 49 * 49) continue
          const lodRange = (low ? 35 : 69) * Math.min(1.6, zoom / 7) * (cell[index + 4] ? 1.19 : 1)
          cell[index + 4] = dist < lodRange * lodRange
          const p = !cell[index + 4] && pool.far ? pool.far : pool
          if (p.count >= p.instanceMatrix.count) continue
          const a = p.instanceMatrix.array,
            b = p.instanceColor.array,
            n = p.count++
          for (let k = 0; k < 16; k++) a[n * 16 + k] = cell[index + 5 + k]
          b[3 * n] = cell[index + 21]
          b[3 * n + 1] = cell[index + 22]
          b[3 * n + 2] = cell[index + 23]
        }
      }
    for (const p of this.pools) p.flush()
  }
}

export function scenery(scene, road, kit) {
  const group = new T.Group()
  scene.add(group)
  const stream = new Stream(group, road),
    batch = stream.batch.bind(stream),
    put = stream.put.bind(stream)
  const rng = random(690),
    pick = (a) => a[Math.floor(rng() * a.length)]
  const masonry = concreteFinish(kit.concrete, kit.light),
    clock = { value: 0 }
  const structure = batch(cube, masonry, 8300),
    detail = batch(cube, masonry, 8500, false)
  detail.small = true
  const blocks = batch(cube, facade(kit.concrete), 1250, true, false)
  const trunk = batch(rod, masonry, 1460)
  const glow = batch(cube, new T.MeshBasicMaterial(), 1800, false, false)
  const tuft = new T.PlaneGeometry(1, 1, 3, 2)
  const blade = tuft.attributes.position
  for (let i = 0; i < blade.count; i++) {
    const x = blade.getX(i),
      y = blade.getY(i)
    blade.setZ(i, 0.11 - 0.63 * x * x - 0.21 * y * y)
  }
  tuft.computeVertexNormals()
  const leaf = batch(tuft, leaves(clock), 3400)
  const windowBay = batch(cube, shopfront(kit.concrete), 1250, false)
  const stone = batch(
    kit.model.stone,
    new T.MeshStandardMaterial({ map: kit.rock, normalMap: kit.rockNormal, roughness: 0.94 }),
    880,
    true,
    false,
  )
  const palmMat = wind(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), clock)
  const palms = [0, 1].map((i) => batch(kit.model['palm' + i], palmMat, 95, true, false))
  palms.forEach((pool, i) => {
    pool.far = batch(kit.model['far' + i], palmMat, 165, false, false)
  })
  for (const pool of [structure, blocks, trunk, leaf, stone]) {
    pool.far = batch(
      pool === leaf ? panel : pool.geometry,
      pool.material,
      pool.instanceMatrix.count,
      false,
      pool.layers.mask === 2,
    )
  }
  // Use the same metric UVs and light pulses on the diffuse distance tier.
  const distant = concreteFinish(kit.concrete, kit.light, true)
  structure.far.material = trunk.far.material = detail.material = distant
  structure.far.renderOrder = trunk.far.renderOrder = blocks.far.renderOrder = 2
  leaf.renderOrder = leaf.far.renderOrder = 3
  const metal = batch(cube, new T.MeshStandardMaterial({ roughness: 0.36, metalness: 0.7 }), 2300, false)
  const glass = batch(
    cube,
    new T.MeshStandardMaterial({
      roughness: 0.16,
      metalness: 0.41,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
    770,
    false,
  )
  kit.obstacles = []
  kit.parked = []
  kit.locations = []
  kit.benches = []
  // Preserve real rib silhouettes in the foreground. Fold the side of the
  // unit container into 24 broad corrugations, retaining flat end doors.
  const container = new T.BoxGeometry(1, 1, 1, 1, 1, 96)
  const verts = container.attributes.position
  for (let i = 0; i < verts.count; i++) {
    const z = verts.getZ(i)
    if (Math.abs(z) > 0.499) continue
    const flute = Math.round((z + 0.5) * 96) % 4
    if (flute === 1 || flute === 2) verts.setX(i, verts.getX(i) * 0.942)
  }
  container.computeVertexNormals()
  const freight = batch(container, new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.31 }), 96, true)
  freight.far = batch(cube, distant, 512, false)
  const portal = new T.Shape()
  portal.moveTo(-0.5, 0)
  portal.lineTo(-0.5, 1)
  portal.lineTo(0.5, 1)
  portal.lineTo(0.5, 0)
  portal.lineTo(0.404, 0)
  portal.lineTo(0.404, 0.551)
  portal.bezierCurveTo(0.404, 1.039, -0.404, 1.039, -0.404, 0.551)
  portal.lineTo(-0.404, 0)
  portal.closePath()
  const arch = batch(
    new T.ExtrudeGeometry(portal, {
      depth: 0.88,
      curveSegments: 8,
      bevelThickness: 0.04,
      bevelSize: 0.009,
      bevelSegments: 1,
    }),
    new T.MeshStandardMaterial({ roughness: 0.82 }),
    115,
    true,
  )
  // Low-cost contact shade under street trees and planted beds.
  const shade = batch(
    panel,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 coord;
      void main(){coord=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;
      void main(){gl_FragColor=vec4(.042,.026,.017,.32*(1.-smoothstep(.02,.51,length(coord))));}`,
    }),
    350,
    false,
  )
  const house = architecture({
    fit: interiors(batch, kit),
    arch,
    windowBay,
    road,
    kit,
    structure,
    detail,
    blocks,
    glass,
    metal,
    trunk,
    glow,
    sign,
    pick,
    rng,
  })
  const atlas = signage()
  const signs = batch(panel, atlas.material, 230, false, false)
  function sign(text, x, s, h, w, height, angle = 0, bg, ink, square = false) {
    const highway = text.includes('WAY') || text.includes('TUNNEL') || text.includes('Bellavista')
    put(signs, x, s, h, w, height, 1, atlas.tile(text, bg, ink, square), highway ? 410 : 162, angle)
  }
  // A tuft is one cutout-free instance with blades bent away from its root.
  const grassGeo = new T.BufferGeometry(),
    blades = [],
    tints = []
  for (let i = 0; i < 26; i++) {
    const x = rng() - 0.5,
      z = rng() - 0.5,
      y = 0.16 + rng() * 0.38
    blades.push(x - 0.026, 0, z, x + 0.026, 0, z, x * 1.37, y, z * 1.48)
    tints.push(0.16, 0.18, 0.12, 0.17, 0.18, 0.12, 1, 0.97, 0.64)
  }
  grassGeo.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  grassGeo.setAttribute('color', new T.Float32BufferAttribute(tints, 3))
  grassGeo.computeVertexNormals()
  const grass = batch(
    grassGeo,
    wind(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), clock),
    575,
    false,
  )
  const flower = batch(new T.IcosahedronGeometry(1), new T.MeshLambertMaterial(), 480, false)
  function verge(x, s) {
    const scale = 0.51 + rng() * 0.89
    put(grass, x, s, 0.025, scale, scale, scale, 0xa9ac5e, 71, rng() * 6)
    if (rng() < 0.26)
      for (let j = 0; j < 4; j++)
        put(
          flower,
          x + rng() * 0.31,
          s + rng() * 0.34,
          0.32 * scale,
          0.062,
          0.044,
          0.058,
          pick([0xf3ce6e, 0xd88dba, 0xece7d8]),
          49,
        )
  }
  function bush(x, s, h, w, y = w, tint = 0x9fa475, range = 150) {
    const a = rng() * pi
    for (let j = 0; j < 2; j++)
      put(leaf, x, s, h + y * 0.38, w, y, y * 0.7, tint, range, a + (pi / 2) * j, 0.05 + rng() * 0.17)
  }
  function tree(x, s, h, scale, palm = false) {
    put(shade, x, s, h + 0.026, 3.65 * scale, 3 * scale, 1, 0xffffff, 65, 0, -pi / 2)
    kit.obstacles.push([x, s, 0.34 * scale, 0.34 * scale])
    if (palm) {
      put(pick(palms), x, s, h, scale, scale, scale, pick([0xdfdeb0, 0xffffff, 0xfff7cb]), 275, 6 * rng())
      return
    }
    const height = scale * (4.6 + rng() * 2.5)
    const bark = pick([0x594c40, 0x584638, 0x746658])
    const lean = (rng() - 0.5) * 0.18
    put(trunk, x, s, h + height * 0.38, 0.206 * scale, height * 0.8, 0.18 * scale, bark, 255, 0, lean)
    const tip = height * 0.76
    for (let j = 0; j < 8; j++) {
      const a = j * 2.4 + rng() * 0.66,
        r = scale * (j === 0 ? 0.1 : 1.19 + rng() * 1.71)
      const dx = r * Math.cos(a),
        ds = r * Math.sin(a)
      const y = height * (1.08 - j * 0.049 + rng() * 0.17)
      const climb = y - Math.min(tip - 0.14, y * 0.62)
      put(
        trunk,
        x + dx * 0.5,
        s + ds * 0.5,
        h + y - climb * 0.5,
        0.087 * scale,
        Math.hypot(r, climb),
        0.078 * scale,
        bark,
        123,
        a,
        0,
        -Math.atan2(r, climb),
      )
      const w = (3.32 + rng() * 2.26) * scale
      if (j < 4)
        put(
          trunk,
          x + dx * 0.99,
          s + ds * 0.99,
          h + y,
          0.042 * scale,
          w * 0.45,
          0.042 * scale,
          bark,
          69,
          a,
          0,
          -0.63,
        )
      const tint = pick([0xc0c58b, 0xd1c388, 0x919979, 0xa8ae76, 0x929567])
      for (let k = 0; k < 2; k++)
        put(
          leaf,
          x + dx,
          s + ds,
          h + y,
          w,
          w * (0.77 + rng() * 0.45),
          w * 0.51,
          tint,
          j < 4 ? 267 : 115,
          a + k * 1.57,
          0.18 + rng() * 0.76,
          (rng() - 0.5) * 1.48,
        )
    }
  }
  function lamp(x, s, angle) {
    kit.obstacles.push([x, s, 0.21, 0.21])
    put(trunk, x, s, 4, 0.066, 8, 0.066, slate, 285)
    put(trunk, x, s, 0.58, 0.14, 1.16, 0.14, slate, 142)
    put(structure, x, s, 7.98, 2.95, 0.092, 0.095, slate, 275, angle)
    put(glow, x, s, 7.91, 2.72, 0.058, 0.17, 0xffebbd, 250, angle)
    put(detail, x, s, 5.45, 0.39, 0.28, 0.56, 0xaba99e, 130, angle, 0.34)
    put(detail, x, s - 0.24, 5.37, 0.31, 0.19, 0.16, 0x242628, 110, angle)
  }
  function ridge(x, s, scale, height) {
    if (s > BORDER + 940) kit.obstacles.push([x, s, scale * 1.12, scale * 1.24])
    put(
      stone,
      s < MOTORWAY ? x : Math.sign(x) * Math.max(Math.abs(x), 14 + 1.27 * scale),
      s,
      -0.95,
      scale,
      height,
      scale * 1.29,
      pick([0xabafa0, 0xcabeb4, 0xa18e76, 0xc8c4af]),
      560,
      rng() * 0.34,
      0.045,
      0.022,
    )
  }
  function town(e) {
    const { a, b, dx, ds, length, width } = e
    const second = a.s >= BORDER
    for (const side of [-1, 1]) {
      const zone = quarter(a.x + dx * length * 0.5 + side * ds * 14, a.s + ds * length * 0.5 - dx * side * 14)
      const mountain = zone === 'Mountain'
      const coast =
        side < 0 &&
        ds &&
        (a.x < 0 || (a.x === 0 && (a.s < 4110 || (a.s >= 4610 && a.s < BORDER + 340)))) &&
        !mountain
      const beach = coast && second && zone === 'Beach'
      const villa = zone === 'Residential'
      const reserved = reservation(e, side)
      const angle = Math.atan2(-side * ds, -side * dx)
      const origin = a.s === START ? 0 : a.radius
      const end = length - b.radius
      const point = (t, r) => [a.x + dx * t + ds * side * r, a.s + ds * t - dx * side * r]
      for (let j = origin; j < end; j += 5) {
        const span = Math.min(5, end - j),
          t = j + span / 2
        const [x, s] = point(t, width + 1.48)
        const pitch = ds ? Math.atan((road.elevation(s + span / 2) - road.elevation(s - span / 2)) / span) : 0
        put(
          structure,
          x,
          s,
          -0.18,
          2.96,
          0.65,
          span + 0.01,
          second ? 0xa6b6b4 : 0xbab5a9,
          340,
          dx ? -pi / 2 : 0,
          pitch,
        )
        const [cx, cs] = point(t, width + 0.12)
        put(detail, cx, cs, 0.14, 0.24, 0.12, span - 0.032, ivory, 175, dx ? -pi / 2 : 0, pitch)
        for (const end of [-1, 1])
          put(
            detail,
            x + dx * span * 0.499 * end,
            s + ds * span * 0.499 * end,
            0.149,
            2.62,
            0.007,
            0.018,
            0x77746b,
            52,
            dx ? -pi / 2 : 0,
            pitch,
          )
        if ((j - origin) % 20 === 0) {
          for (let k = 0; k < 6; k++)
            put(
              detail,
              cx + dx * k * 0.113,
              cs + ds * k * 0.113,
              0.211,
              0.19,
              0.016,
              0.059,
              slate,
              64,
              dx ? -pi / 2 : 0,
              pitch,
            )
        }
        if (villa || mountain) verge(...point(t, width + 3.46))
        if (beach) continue
        if (coast) {
          if (!second && rng() < 0.82) bush(x - 2.54, s, 0.09, 4.8, 0.78 + rng() * 0.75, 0xa4ad64)
          const [xx, ss] = point(t, width + 5)
          put(structure, xx, ss, -1.81, 4.2, 3.82, span + 0.04, 0xc8bca6, 580, 0, pitch)
          if (!second && a.x === 0 && [3577, 3712, 3820, 3960, 4052].some((d) => Math.abs(ss - d) < 4.2))
            continue
          if (second && Math.abs(((ss - BORDER - 373 + 51) % 51) - 25.5) > 21.2) continue
          kit.obstacles.push([xx - 2, ss, 0.35, span, 'low'])
          put(structure, xx - 2, ss, 0.38, 0.35, 0.81, span + 0.04, 0xc7c1b3, 350)
          put(detail, xx - 2, ss, 0.981, 0.092, 0.08, span + 0.04, slate, 180)
          if (!second && j % 15 === origin % 15) ridge(xx - 6, ss, 4, 1.6)
        } else {
          if (mountain && side < 0 && ds && a.x === 0) continue
          const [xx, ss] = point(t, width + 19.3)
          put(structure, xx, ss, -1.26, 32.8, 2.39, span + 0.18, 0x646348, 400, dx ? -pi / 2 : 0, pitch)
        }
      }
      for (let t = origin + 7; t < end - 3; t += 13 + rng() * 9) {
        const [x, s] = point(t, width + 0.91)
        if (reserved && t > origin + 12 && t < origin + 38) continue
        tree(x, s, 0.16, 0.78 + rng() * 0.62, coast || (!mountain && !villa && rng() < 0.43))
        if (rng() < 0.84) {
          put(structure, x, s, 0.28, 0.96, 0.34, 2.68, 0x8b7969, 98, dx ? -pi / 2 : 0)
          bush(x, s, 0.37, 2.12, 0.74, pick(green))
        }
        if (rng() < 0.35) lamp(...point(t + 4, width + 0.68), dx ? -pi / 2 : 0)
        if (!coast && !mountain && rng() < 0.19) {
          const [px, ps] = point(t + 3, width + 4.5)
          kit.parked.push({
            x: px,
            s: ps,
            model: pick(['sedan', 'hatch', 'sport']),
            yaw: dx ? pi / 2 : 0,
            id: Math.floor(7 * rng()),
          })
          for (const k of [-1, 1]) {
            const [bx, bs] = point(t + 3 + 2.69 * k, width + 4.5)
            put(detail, bx, bs, 0.171, 2.4, 0.021, 0.078, ivory, 107, dx ? -pi / 2 : 0)
          }
        }
      }
      if (!coast && !mountain && !villa && length > 156) {
        const t = origin + 52 + rng() * (length - 113)
        const [sx, ss] = point(t, width + 2.41)
        const angle = dx ? -pi / 2 : 0
        put(structure, sx, ss, 2.89, 2.06, 0.19, 5.48, slate, 171, angle)
        put(detail, sx, ss, 0.64, 0.62, 0.13, 3.63, 0x82654c, 129, angle)
        for (const end of [-2.46, 2.46])
          put(detail, sx + dx * end, ss + ds * end, 1.52, 0.09, 2.77, 0.13, slate, 147, angle)
        put(
          glass,
          sx + side * ds * 0.33,
          ss - side * dx * 0.33,
          1.58,
          0.049,
          2.49,
          4.97,
          0x778f97,
          145,
          angle,
        )
        put(
          detail,
          sx + side * ds * 0.23,
          ss - side * dx * 0.23,
          0.91,
          0.073,
          0.43,
          3.61,
          0x986442,
          118,
          angle,
        )
        for (const k of [-1, 1])
          put(metal, sx + dx * 1.48 * k, ss + ds * 1.48 * k, 0.38, 0.43, 0.42, 0.09, slate, 93, angle)
        kit.benches.push({ x: sx, s: ss, yaw: Math.atan2(-side * ds, side * dx) })
      }
      if (coast) continue
      if (mountain) {
        if (ds && side < 0 && a.x === 0) {
          for (let t = origin + 8; t < end - 3; t += 5) {
            const s = a.s + t
            put(trunk, -8.7, s, 0.47, 0.07, 0.95, 0.07, slate, 247)
            put(structure, -8.7, s, 0.89, 0.13, 0.26, 5.32, zinc, 252, 0, 0.07)
            if (t % 3 === 0) tree(-22, s, -2, 1.32 + rng() * 0.81)
            for (let j = 0; j < 3; j++) bush(-11 - j * 1.1, s + j, -0.41, 4.13, 1.31 + j * 0.48, pick(green))
            if (Math.floor(t) % 2 === 0) ridge(-19, s, 3.81, 3.41)
          }
          continue
        }
        for (let t = origin + 10; t < end - 7; t += 8 + rng() * 6) {
          const [x, s] = point(t, width + 7 + rng() * 6)
          tree(x, s, 0, 1.36 + rng() * 0.6)
          if (ds && side > 0) ridge(x + 17, s, 10 + rng() * 6, 10 + rng() * 28)
          for (let j = 0; j < 4; j++)
            bush(...point(t + j * 1.9, width + 3 + rng() * 3), 0, 2 + rng() * 2, 1 + rng() * 2, pick(green))
        }
        continue
      }
      if (zone === 'Industrial' && side > 0 && ds) {
        // Leave a sightline from the freight street to the gantry.
        if (!reserved) {
          for (let j = 0; j < 9; j++)
            put(metal, a.x + width + 7, a.s + origin + j * 12, 1.46, 0.092, 2.89, 0.092, slate, 221)
        }
        for (let t = origin + 34; t < end - 15; t += 15) {
          const [x, s] = point(t, width + 41)
          for (let j = 0; j < 4; j++) {
            kit.obstacles.push([x + j * 3, s, 2.72, 12.2])
            const tier = (j + Math.floor(t / 15)) % 3
            for (let m = 1; m <= tier; m++) {
              put(
                freight,
                x + j * 3,
                s,
                1.31 + 2.85 * m,
                2.72,
                2.82,
                12.2,
                [0x923829, 0x35637e, 0x438079][(j + m) % 3],
                417,
              )
              for (const z of [-5.94, 5.94])
                put(detail, x + j * 3 - 1.37, s + z, 1.31 + 2.85 * m, 0.14, 2.8, 0.15, zinc, 157)
            }
            put(freight, x + j * 3, s, 1.31, 2.72, 2.82, 12.2, pick([0x963628, 0x345b72, 0xd09a39]), 416)
            for (let k = -5; k <= 5; k++)
              put(detail, x + j * 3 - 1.36, s + k, 1.31, 0.073, 2.76, 0.12, slate, 135)
          }
        }
        const [x, s] = point(length * 0.52, width + 45)
        for (const k of [-1, 1]) {
          const x0 = x + 13 * k
          kit.obstacles.push([x0, s, 3.91, 4.82])
          put(structure, x0, s, 1, 3.91, 2.2, 4.82, slate, 338)
          put(structure, x0, s, 26, 4.24, 3, 3.4, 0xd99542, 410)
          put(windowBay, x0 - 2.13, s, 26, 0.19, 1.71, 3.11, 0x446470, 169)
        }
        for (const k of [-1, 1]) put(structure, x + 13 * k, s, 14, 0.94, 29, 1.37, 0xbe612c, 518)
        for (const y of [27, 30]) put(structure, x, s, y, 54, 0.92, 2.78, 0xbe612c, 537)
        for (let j = -8; j <= 8; j++)
          put(structure, x + 3 * j, s, 28.5, 0.35, 4, 0.49, 0xcd6d33, 425, 0, 0, (j % 2 ? 1 : -1) * 0.78)
        put(metal, x - 19, s, 20, 0.14, 14, 0.14, slate, 360)
        put(structure, x - 19, s, 13, 3, 0.46, 2.2, slate, 330)
      }
      if (zone === 'Industrial' && side > 0 && ds && !reserved) continue
      // Keep perpendicular parcels out of the same corner.
      for (let t = origin + (ds ? 16 : 31); t < end - (ds ? 21 : 47); ) {
        const widthHouse = Math.min(end - t - (ds ? 6 : 30), 16 + rng() * 12)
        const center = t + widthHouse / 2
        if (ds && a.x === 0 && a.s === BORDER + 340 && side === 1 && center > 62 && center < 144) {
          t += widthHouse + 4
          continue
        }
        const at = (pool, z, y, w, h, d, c, range, rx = 0, off = 0) => {
          const [x, s] = point(center + off * side, width + 3.2 + z)
          if (!pool) return [x, s]
          const terrain = road.elevation(a.s + center * ds) - road.elevation(s)
          put(pool, x, s, y + terrain, w, h, d, c, range, angle, rx)
        }
        house(at, angle, widthHouse, zone, t === origin + 16 ? reserved : null, side)
        t += widthHouse + 3 + rng() * 6
      }
    }
  }
  for (const e of roads) if (!e.highway) town(e)
  // Service grates and oxidised utility covers are parallel to the road grade.
  // Street-side kick scooters outside cafés, kept clear of the doorways.
  const tyre = batch(new T.TorusGeometry(0.104, 0.022, 6, 18).rotateY(pi / 2), metal.material, 24, false)
  for (const l of kit.locations) {
    if (!['cafe', 'beach-cafe', 'clothing', 'passenger-pickup', 'marina-rental'].includes(l.type)) continue
    const k = Math.sign(l.entrance.x - l.vehicleSpawns[0].x)
    const x = l.entrance.x - k * 1.48,
      s = l.entrance.s + k * 5.97
    put(shade, x, s, 0.177, 0.93, 1.67, 1, 0xffffff, 49, 0, -pi / 2)
    for (const a of [-1, 1]) {
      put(tyre, x, s + a * 0.455, 0.287, 1, 1, 1, 0x141b21, 49)
      put(metal, x, s + a * 0.455, 0.287, 0.096, 0.041, 0.041, 0xbabebd, 49)
    }
    put(metal, x, s, 0.283, 0.154, 0.058, 0.88, slate, 49)
    put(metal, x, s + 0.39, 0.816, 0.047, 1.08, 0.055, 0x33a298, 49, -0, -0.117)
    put(metal, x, s + 0.326, 1.35, 0.45, 0.037, 0.036, slate, 49)
    put(metal, x + 0.081, s, 0.205, 0.037, 0.19, 0.031, slate, 49, 0, 0, 0.6)
    kit.obstacles.push([x, s, 0.22, 1.1, 'low'])
  }
  const covers = batch(
    new T.CylinderGeometry(0.51, 0.51, 1, 18),
    new T.MeshStandardMaterial({ roughness: 0.73, metalness: 0.64 }),
    180,
    false,
  )
  for (const e of roads)
    if (!e.highway && e.ds && e.length > 85) {
      const x = e.a.x + e.width - 1.14,
        s = e.a.s + e.length * 0.67
      const grade = Math.atan((road.elevation(s + 1) - road.elevation(s - 1)) * 0.5)
      put(covers, x, s, 0.016, 0.73, 0.013, 0.73, 0x4a4746, 62, 0, grade)
      for (let j = -3; j <= 3; j++)
        put(detail, x, s + j * 0.077, 0.029, 0.52 - 0.042 * Math.abs(j), 0.014, 0.024, 0x262a2c, 42, 0, grade)
    }
  piazza({ batch, put, structure, metal, detail, trunk, tree, kit, road })
  // Belvedere terrace over the escarpment.
  for (const s of [BORDER + 1114, BORDER + 1386]) {
    const y = road.elevation(s)
    put(structure, -14, s, -1, 13, 2.3, 15, sand, 365)
    for (const z of [-6, -3, 0, 3, 6]) put(metal, -20, s + z, 0.67, 0.09, 1.13, 0.09, slate, 153)
    for (const h of [0.47, 1.17]) put(metal, -20, s, h, 0.09, 0.09, 14, slate, 205)
    sign('BELVEDERE', -9, s, 2.24, 3.7, 1, pi / 2)
    put(trunk, -9, s, 1, 0.091, 2, 0.091, slate, 167)
    kit.locations.push({
      id: 'vista-' + s,
      type: 'viewpoint',
      position: transform(-15, s, y + 0.15).position,
      entrance: transform(-8, s, y + 0.15, pi / 2),
      interactionRadius: 3,
      npcSpawns: [transform(-18, s, y + 0.15)],
      vehicleSpawns: [transform(-3, s, y)],
      recovery: transform(-7, s, y + 0.15),
      interior: null,
    })
  }
  for (const n of nodes) {
    // Close off missing approaches at the edges of the two street grids.
    if (n.s > START && (n.s <= MOTORWAY || n.s > BORDER)) {
      for (const [dx, ds] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        if (n.lanes.some((l) => l.dx === dx && l.ds === ds)) continue
        const x = n.x + dx * (n.radius + 0.32),
          s = n.s + ds * (n.radius + 0.32)
        kit.obstacles.push([x, s, dx ? 0.58 : 2 * n.radius + 0.66, dx ? 2 * n.radius + 0.66 : 0.58, 'low'])
        put(structure, x, s, 0.39, 2 * n.radius + 0.66, 0.84, 0.58, zinc, 255, dx ? pi / 2 : 0)
        put(detail, x, s, 0.84, 2 * n.radius + 0.69, 0.088, 0.63, sand, 148, dx ? pi / 2 : 0)
      }
    }
    if (n.lanes.length < 3) continue
    // Flared pavement corners. The strips end at the junction square.
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const w = n.lanes.find((l) => l.ds === z)?.road.width ?? n.radius
        const d = n.lanes.find((l) => l.dx === x)?.road.width ?? n.radius
        const a = n.radius + 3 - w,
          b = n.radius + 3 - d
        put(structure, n.x + x * (w + a * 0.5), n.s + z * (d + b * 0.5), -0.181, a, 0.65, b, sand, 249)
      }
    for (const l of n.lanes) {
      const x = n.x + l.dx * (n.radius + 4),
        s = n.s + l.ds * (n.radius + 4)
      for (let j = -l.road.width + 1; j < l.road.width; j += 1.2)
        put(detail, x + l.ds * j, s - l.dx * j, 0.027, 0.56, 0.023, 2.68, 0xded9c6, 165, l.dx ? pi / 2 : 0)
      const px = x - l.ds * (l.road.width + 0.62),
        ps = s + l.dx * (l.road.width + 0.62)
      kit.obstacles.push([px, ps, 0.17, 0.17])
      put(trunk, px, ps, 2.44, 0.083, 4.88, 0.083, slate, 198)
      for (let i = 0; i < 3; i++)
        put(metal, px - l.dx * 0.26, ps - l.ds * 0.26, 4.13 + i * 0.35, 0.38, 0.054, 0.26, slate, 119, l.yaw)
      put(structure, px, ps, 4.32, 0.52, 1.3, 0.42, 0x222725, 190, l.yaw)
    }
  }
  for (const side of [-1, 1])
    for (let s = 3365; s < START; s += 14 + rng() * 6) {
      tree(side * 13.5, s, 0, 1.13, true)
      put(structure, side * 18, s, -1.96, 14, 3.8, 22, sand, 320)
      if (side > 0) put(blocks, 31, s, 10, 16, 30 + rng() * 15, 16, ivory, 480)
    }
  // Sails and hulls sit at sea level, independent of the viaduct grade.
  const sailGeo = new T.BufferGeometry()
  sailGeo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0.12, 0, 1, 0], 3))
  sailGeo.computeVertexNormals()
  const sails = batch(sailGeo, new T.MeshLambertMaterial({ side: T.DoubleSide }), 48, false)
  for (let s = 5020; s < BORDER - 210; s += 138 + rng() * 225) {
    const x = -92 - 125 * rng(),
      a = 2 * rng() - 0.3
    put(sails, x, s, 62.46, 5.7, 13, 1, ivory, 725, a, 0, 0, true)
    put(sails, x, s, 62.43, 4.9, 10, 1, sand, 725, a + pi, 0, 0, true)
    put(trunk, x, s, 67.82, 0.08, 14, 0.08, slate, 688, 0, 0, 0, true)
    put(structure, x, s, 61.03, 10, 1.4, 2.46, ivory, 685, a, 0, 0, true)
  }
  highway()
  const land = landscape(group, road, kit, clock)
  const shore = marina(group, road, kit, clock, { put, batch, structure, detail, trunk, metal, tree })
  function highway() {
    for (let s = MOTORWAY + 10; s < BORDER - 9; s += 5) {
      const merge = ramps.some((end) => s <= end && s >= end - 145)
      const inside = s >= TUNNEL && s < PORTAL
      const pitch = Math.atan((road.elevation(s + 2.5) - road.elevation(s - 2.5)) / 5)
      for (const side of [-1, 1]) {
        put(structure, 10.3 * side, s, -0.52, 2.3, 1.21, 5.32, zinc, 423, 0, pitch)
        put(detail, 9.7 * side, s, 0.135, 0.27, 0.3, 5.12, sand, 220, 0, pitch)
        if (merge && side === 1) continue
        kit.obstacles.push([side * 9.97, s, 0.2, 5.28, inside ? 'wall' : 'low'])
        if (inside) {
          put(structure, side * 10.68, s, 3.88, 1.1, 8.4, 5.2, 0x65656a, 418, 0, pitch)
          put(detail, side * 10.04, s, 2.3, 0.24, 4.81, 4.87, 0x9da5a3, 175, 0, pitch)
          put(structure, side * 9.9, s, 1.11, 0.17, 0.42, 5.15, 0x377574, 273, 0, pitch)
          put(structure, side * 9.09, s, 6.72, 0.71, 4.13, 5.26, 0x525359, 308, 0, pitch, side * 0.75)
          for (const y of [4.37, 4.59, 4.76])
            put(trunk, side * 9.89, s, y, 0.066, 5.13, 0.066, slate, 178, 0, pi / 2 + pitch)
          put(detail, side * 9.87, s, 2.1, 0.069, 0.14, 5.12, 0x156762, 265, 0, pitch)
          put(detail, side * 9.87, s, 2.37, 0.069, 0.061, 5.12, 0x28635c, 246, 0, pitch)
          if (s % 100 === 0) {
            put(structure, side * 9.74, s, 1.72, 0.24, 3.16, 1.6, 0x214541, 191, 0, pitch)
            put(glow, side * 9.55, s, 3.37, 0.19, 0.19, 1.7, 0x54ffaf, 211)
            put(metal, side * 9.58, s, 1.42, 0.079, 0.069, 1.16, ivory, 125)
          }
          put(detail, side * 5.54, s, 7.64, 0.69, 0.24, 3.46, slate, 186, 0, pitch)
          if (s % 40 === 0) {
            put(trunk, side * 1.87, s, 6.91, 0.61, 4.37, 0.61, zinc, 209, 0, pi / 2)
            for (const k of [-1, 1]) {
              put(trunk, side * 1.87, s + k * 2.2, 6.91, 0.53, 0.05, 0.53, 0x151b20, 201, 0, pi / 2)
              for (let j = 0; j < 4; j++)
                put(detail, side * 1.87, s + k * 2.24, 6.91, 0.083, 0.94, 0.047, zinc, 95, 0, 0, (j * pi) / 4)
            }
          }
          put(glow, side * 5.54, s, 7.39, 0.35, 0.15, 2.82, 0xffe4b3, 405, 0, pitch)
          put(glow, side * 9.72, s, 0.66, 0.09, 0.23, 0.18, 0xffba57, 210)
        } else {
          put(structure, side * 9.97, s, 0.74, 0.17, 0.36, 5.28, 0x99a1a4, 335, 0, pitch)
          put(detail, side * 9.97, s, 0.87, 0.22, 0.051, 5.15, 0xdad5bd, 177, 0, pitch)
          put(structure, side * 10.06, s, 0.47, 0.19, 0.96, 0.18, slate, 223)
          put(glow, side * 9.86, s, 0.79, 0.18, 0.12, 0.14, 0xffb554, 199)
        }
      }
      if (inside) {
        put(structure, 0, s, 8.45, 23, 1.51, 5.4, 0x45464b, 442, 0, pitch)
        if (s % 50 === 0) sign('SOS', 9.76, s, 2.48, 1.47, 0.84, -1.42, '#b4541c')
        continue
      }
      if (s < 5750) {
        put(structure, 0, s, -1.05, 22, 1.8, 5.31, 0x817c74, 522, 0, pitch)
        if (s % 30 === 0) put(structure, 0, s, -6, 8, 11, 3, 0x696866, 460)
        if (s % 35 === 0) lamp(-10.3, s, 0)
        if (s % 20 === 0) put(blocks, 52 + rng() * 46, s, 9, 25, 27 + rng() * 38, 22, 0x9aa6ab, 632)
        continue
      }
      if (s < 6950) {
        // Freight yards, corrugated containers and loading cranes.
        put(structure, 32, s, -1, 46, 1.92, 5.6, zinc, 460, 0, pitch)
        if (s % 15 === 0 && !merge)
          for (let j = 0; j < 3; j++) {
            const x = 18 + j * 4
            for (let i = 0; i <= j % 2; i++) {
              put(
                freight,
                x,
                s,
                1.4 + 2.8 * i,
                2.6,
                2.78,
                12.2,
                pick([0x973423, 0x204864, 0xdbc9a4, 0x15555d]),
                400,
              )
              for (let k = -5; k <= 5; k++)
                put(detail, x - 1.32, s + k, 1.4 + 2.8 * i, 0.06, 2.7, 0.14, slate, 95)
            }
          }
        if (s % 120 === 0) {
          for (const x of [15, 46]) put(structure, x, s, 10, 1.2, 20, 1.4, 0xb74727, 490)
          put(structure, 32, s, 23, 46, 0.78, 2, 0xc8643c, 490)
          for (let k = -7; k <= 7; k++)
            put(structure, 32 + k * 3, s, 21.5, 0.31, 4, 0.32, 0xc8643c, 360, 0, 0, k % 2 ? 0.79 : -0.79)
          put(structure, 32, s, 20, 46, 0.89, 2, 0xb74727, 490)
          put(structure, 24, s, 15, 0.2, 9, 0.2, slate, 300)
        }
        continue
      }
      if (s >= 10475 && s < BORDER - 740) {
        if (!merge && s % 15 === 0) {
          tree(14 + rng() * 5, s, 0, 1.46, true)
          put(structure, 17, s, -1.35, 15, 2.65, 15.41, 0x69684a, 360, 0, pitch)
        }
        if (s % 30 === 0) lamp(-10.3, s, 0)
        if (s % 10 === 0) put(structure, -9.52, s, 0.52, 0.58, 1.1, 10.2, 0xb4b0a5, 350, 0, pitch)
        if (!merge && s % 20 === 0) put(blocks, 37 + rng() * 23, s, 5, 20, 12 + 30 * rng(), 18, 0xa5adaf, 420)
        continue
      }
      if (s < BORDER - 740 && !merge) {
        if (s % 15 === 0) ridge(38 + rng() * 12, s, 24 + rng() * 8, 21 + rng() * 47)
        if (s % 10 === 0) ridge(20 + rng() * 5, s, 9 + rng() * 2, 5 + rng() * 15)
        if (s % 10 === 0) tree(13 + rng() * 3.1, s, 0, 1.1 + rng() * 1.12)
        for (let k = 0; k < 5; k++) verge(k === 0 ? -11.4 : 11 + rng(), s + k * 0.99)
        if (s % 10 === 0)
          for (let j = 0; j < 5; j++) ridge(15 + rng() * 4, s + rng() * 9, 1 + rng() * 2, 1 + rng() * 4)
        if (rng() < 0.53) tree(-13.1, s, -1, 1.06 + rng() * 1.16)
        put(structure, 14.4, s, -0.75, 8.3, 1.56, 5.8, 0x636044, 375, 0, pitch)
        put(structure, -12.9, s, -1.25, 4.6, 2.36, 5.8, 0x6c6c43, 325, 0, pitch)
        for (let i = 0; i < 5; i++) {
          const side = i === 0 ? -1 : 1
          bush(
            side * (11.22 + rng() * 2.8),
            s + rng() * 4,
            -0.19,
            2.2 + rng() * 3,
            0.81 + rng() * 2.2,
            pick([0xa3ac57, 0x728941, 0x9d9942, 0x749352]),
            142,
          )
        }
        if (s % 20 === 0) {
          put(detail, 10.57, s, 0.71, 0.21, 1.42, 0.18, ivory, 180)
          put(detail, 10.57, s, 1.16, 0.23, 0.39, 0.21, 0x222625, 180)
          put(glow, 10.57, s - 0.12, 1.16, 0.116, 0.29, 0.029, 0xf34917, 168)
        }
        if (s % 40 === 0) {
          put(trunk, -10.86, s, 1.54, 0.071, 3.08, 0.071, zinc, 260)
          sign(
            heading(s + 50) > heading(s) ? '‹' : '›',
            -10.86,
            s,
            2.54,
            1.2,
            1.51,
            0,
            '#202325',
            '#ffcc38',
            true,
          )
        }
      } else if (!merge && s % 15 === 0) {
        tree(-12, s, 0, 1.2, true)
        tree(12, s, 0, 1.24, true)
        put(blocks, 44 + rng() * 35, s, 10, 23, 34 + rng() * 80, 18, 0x93acb7, 622)
      }
    }
    for (const s of [TUNNEL, PORTAL]) {
      put(structure, 0, s, 10.92, 33, 6.13, 5, 0x99988b, 470)
      for (const side of [-1, 1]) {
        put(structure, side * 13.27, s, 4, 6.18, 8.34, 5, 0x9c9c91, 470)
        for (let j = 0; j < 9; j++)
          ridge(side * (29 + rng() * 14), s + j * (s === TUNNEL ? 7 : -7), 18, 26 + rng() * 23)
      }
      sign('CAPE TUNNEL  |  1,125 m', 0, s - 2.56, 9.72, 8.36, 2.74, 0)
    }
    for (const s of [5070, 5210]) {
      put(structure, 0, s, 8, 155, 1.58, 13, 0xb0a99b, 560, 0.22)
      put(structure, 0, s - 5.76, 9.13, 155, 0.87, 0.84, zinc, 508, 0.22)
      for (const sign of [-1, 1]) put(structure, sign * 15.64, s + sign * 3, 1, 3, 14.76, 6, zinc, 430, 0.22)
    }
    for (const s of [4515, 4820, 5180, BORDER - 550, BORDER]) {
      const welcome = s === BORDER
      for (const side of [-1, 1]) put(structure, side * 9.56, s, 4, 0.33, 8, 0.41, slate, 410)
      put(structure, 0, s, 7.52, 19.4, 0.74, 0.5, zinc, 425)
      sign(
        welcome
          ? 'WELCOME TO|BELLAVISTA'
          : s < 4900
            ? 'M 8    ↑   Bellavista|COAST HIGHWAY'
            : 'Bellavista    ↑|CITY CENTRE',
        0,
        s - 0.4,
        7.45,
        11.65,
        3.12,
        0,
        welcome ? '#324962' : '#12584e',
      )
    }
    for (const s of ramps) {
      for (let i = 0; i < 29; i++) {
        const t = i / 28
        put(structure, 9 + 31 * t * t, s - 5 * i, -0.62, 9, 1.21, 5.91, 0x6b6b65, 340, -0.4 * t)
      }
    }
  }
  for (const r of jumps) {
    const y = road.elevation(r.s) - road.elevation(r.s + 5)
    put(structure, r.x, r.s + 5, y + 1.06, 6.4, 0.19, 10.31, 0x434853, 260, 0, Math.atan(0.245))
    for (const side of [-1, 1])
      put(detail, r.x + side * 2.91, r.s + 5, y + 1.17, 0.27, 0.04, 10.31, 0xffac19, 194, 0, Math.atan(0.245))
    for (let j = 1; j < 10; j += 2)
      put(detail, r.x, r.s + j, j * 0.245 + 0.01, 4.8, 0.04, 0.22, ivory, 154, 0, Math.atan(0.245))
  }
  stream.seal()
  kit.stream = stream
  return (car, low, t, camera, rear) => {
    group.visible = car.s > 2630
    clock.value = t
    if (group.visible) {
      stream.update(car, low, camera, rear)
      shore(car, low, camera)
    }
    land.visible = car.s > 2700
    if (land.visible) land.stream(car.s, low)
  }
}

// Layered coastal ridgelines in the same curved coordinate frame as the
// highway. Fog separates the near forest from the pale summit line.
function landscape(parent, road, kit, clock) {
  const rng = random(3392)
  const chunks = []
  const group = new T.Group(),
    v = new T.Vector3()
  parent.add(group)
  function ribbon(rows, at, material) {
    const vertices = [],
      colors = [],
      uv = [],
      indices = []
    for (let i = 0; 3380 + i * 10 <= BORDER + 1830; i++) {
      const s = 3380 + i * 10
      for (let j = 0; j < rows; j++) {
        const [x, y, tint] = at(i, j, s)
        const n = vertices.length / 3
        place(v, x, y, s)
        vertices.push(v.x, v.y, v.z)
        uv.push(s / 94 + x * 0.003, (y + 0.16 * x) / 131)
        color.set(tint)
        colors.push(color.r, color.g, color.b)
        if (i && j) indices.push(n - rows - 1, n - rows, n, n - rows - 1, n, n - 1)
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    material.side = T.DoubleSide
    const mesh = new T.Mesh(geo, material)
    mesh.layers.set(1)
    if (material === mountain) mesh.layers.enable(3)
    mesh.renderOrder = 5
    group.add(mesh)
    chunks.push({ geo, stride: (rows - 1) * 6 })
  }
  // Sample two scales of the same rock scan along the contour of each
  // ridge. The height tint and low bands of mist keep the layers distinct.
  const mountain = new T.MeshLambertMaterial({ vertexColors: true, map: kit.rock })
  mountain.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      float large=texture2D(map,vMapUv*.37).r;
      vec3 weights=pow(abs(contour),vec3(4.));
      weights/=max(.001,dot(weights,vec3(1.)));
      float detail=dot(weights,vec3(texture2D(map,cliff.zy*.049).r,texture2D(map,cliff.xz*.047).r,texture2D(map,cliff.xy*.051).r));
      float scrub=smoothstep(.49,.89,abs(contour.y)+detail*.52)*(1.-smoothstep(120.,197.,altitude));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.079,.111,.042),scrub*.61);
      float rock=clamp(.27+1.74*large+2.86*detail,.28,2.6);
      diffuseColor.rgb*=rock;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `
      float ridgeCloud=altitude-90.+9.*sin(vMapUv.x*2.28)+18.*(large-detail);
      float seaMist=(1.-smoothstep(2.,39.,abs(ridgeCloud)))*(.42+.38*large+.3*detail);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.68,.74,.77),seaMist*.23);
      float mountainFog=1.-exp(-.57*fogDensity*fogDensity*vFogDepth*vFogDepth);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,mountainFog);`,
    )
    // Lambert only supplies a view position for specific material variants.
    shader.vertexShader =
      'varying float altitude;varying vec3 cliff,contour;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n altitude=position.y;cliff=position;contour=normal;',
      )
    shader.fragmentShader = 'varying float altitude;varying vec3 cliff,contour;\n' + shader.fragmentShader
  }
  for (const side of [-1, 1])
    for (let layer = 0; layer < 2; layer++) {
      const heights = []
      for (let i = 0; 3380 + i * 10 <= BORDER + 1830; i++) {
        const h = i + 51 * layer + side * 67
        heights.push(
          85 +
            layer * 120 +
            53 * Math.sin(h * 0.043) +
            28 * Math.sin(h * 0.14) +
            17 * Math.cos(h * 0.226) +
            rng() * 19,
        )
      }
      ribbon(
        13,
        (i, j, s) => {
          const r = j / 12
          const x =
            side *
            ((side < 0
              ? 344 + 74 * Math.sin(i * 0.032) + layer * 295 + 204 * r
              : 480 + layer * 227 + r * 179) +
              208 * T.MathUtils.smoothstep(s, BORDER - 520, BORDER - 30) +
              11 * Math.sin(i * 0.17 + r * 6) +
              rng() * 8)
          const h =
            heights[i] * r +
            (j === 0
              ? -15
              : rng() * 16 + 11 * Math.sin(i * 0.32 + r * 7) - 21 * Math.abs(Math.sin(i * 0.22 - r * 4)))
          return [x, 58 + h, h > 206 ? 0xc8ccca : h > 159 ? 0x72797a : h > 82 ? 0x465856 : 0x23352c]
        },
        mountain,
      )
    }
  ribbon(
    15,
    (i, j, s) => {
      const active = T.MathUtils.smoothstep(s, BORDER + 904, BORDER + 970)
      const h = road.elevation(s)
      const r = j / 14
      const x = -8 - r * 332
      const y = T.MathUtils.lerp(h - 0.43, 57, Math.min(1, r * 2)) + Math.sin(s * 0.18 + r * 11) * r * 2
      return [x, T.MathUtils.lerp(44, y, active), 0x686c4a]
    },
    mountain,
  )
  // Deep ocean beyond the resolved, interactive near coast.
  const sea = new T.ShaderMaterial({
    uniforms: { clock },
    vertexShader: `varying vec3 P;
      void main(){P=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 P;uniform float clock;
      void main(){
        vec3 v=normalize(cameraPosition-P);
        vec2 q=P.xz;
        vec2 chop=vec2(sin(dot(q,vec2(.31,.23))-clock*1.91),cos(dot(q,vec2(.15,-.48))+clock*2.1));
        vec3 n=normalize(vec3(.07*chop.x,1.,.06*chop.y));
        vec3 c=mix(vec3(.011,.096,.15),vec3(.38,.53,.63),pow(1.-max(dot(v,n),0.),4.));
        c+=vec3(1.,.84,.63)*pow(max(dot(reflect(-v,n),normalize(vec3(-.96,.44,-.07))),0.),160.);
        gl_FragColor=vec4(mix(c,vec3(.42,.56,.64),smoothstep(115.,405.,distance(P,cameraPosition))),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  ribbon(
    5,
    (i, j, s) => [[-1000, -528, -386, -200, 490][j], s < 4630 || s > BORDER + 142 ? 53.9 : 60.8, 0xffffff],
    sea,
  )
  for (const side of [-1, 1])
    ribbon(
      2,
      (i, j, s) => {
        const x =
          side > 0
            ? (s >= MOTORWAY && s < BORDER ? 18 : 0) + j * 626
            : s >= 4100 && s < 4620
              ? -172 * j
              : s >= BORDER + 944
                ? -8 * j
                : s >= BORDER + 170
                  ? -222 * j
                  : -9 * j
        const hill = side > 0 && s > 5220 && s < BORDER - 740
        return [
          x,
          road.elevation(s) - (s >= BORDER || s < 4850 ? 0.085 : 1.55) + (hill ? j * 80 : 0),
          0x5b633d,
        ]
      },
      new T.MeshLambertMaterial({ vertexColors: true }),
    )
  // Cull terrain outside the local fog range in both directions.

  group.stream = (s, low) => {
    const first = Math.max(0, Math.floor((s - 3380 - (low ? 760 : 1250)) / 10))
    for (const { geo, stride } of chunks) geo.setDrawRange(first * stride, (low ? 155 : 252) * stride)
  }
  return group
}
