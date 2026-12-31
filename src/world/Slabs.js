import { place } from '../world/Path.js'
import * as T from 'three'
import { bridge as B, disaster as D } from '../config.js'
import { Pool } from '../disaster/Pool.js'

// Separate vertex rings share rest positions. Their non-straight cut lines are
// hidden while the panels agree, and become real silhouettes after separation.
const hash = (x, z) => Math.sin(137.171 * x + z * 93.209) * 0.17
export function buildSlabs(scene, road) {
  const surface = new T.BufferGeometry(),
    shell = new T.BufferGeometry()
  const indices = [],
    walls = [],
    uv = [],
    points = [],
    ranges = [],
    wallSource = [],
    color = []
  const structure = road.structure
  const width = B.deckWidth / 2
  const cols = 7
  const colors = [0x353133, 0x786f65, 0x544f50, 0x373439]
  const tint = new T.Color()
  function wall(a, b) {
    let prev
    for (const [j, dy] of [0, 0.19, 1.38, 1.81].entries()) {
      const v = wallSource.length
      for (const index of [a, b]) {
        const h = hash(points[index].x, points[index].s)
        wallSource.push({ index, depth: dy + (j > 1 ? h : 0) })
        tint.set(colors[j]).multiplyScalar(1 + h * 1.6)
        color.push(tint.r, tint.g, tint.b)
      }
      if (j) walls.push(prev, prev + 1, v, prev + 1, v + 1, v)
      prev = v
    }
  }
  function slab(seg, side, start, end) {
    const rows = [start, start + 0.13]
    for (let s = start + 2; s < end - 0.2; s += seg.city && start > 3550 ? 10 : 2) rows.push(s)
    rows.push(end - 0.13, end)
    const begin = points.length,
      startIndex = indices.length,
      edgeIndex = walls.length,
      edgeStart = wallSource.length
    const p = seg.panels[side]
    for (let j = 0; j < rows.length; j++) {
      const s = rows[j]
      for (let k = 0; k < cols; k++) {
        const x = width * (k / (cols - 1) + side - 1)
        const n = points.length
        const joint = Math.min(s - start, end - s)
        const dx = Math.abs(x) < 0.1 ? hash(0, s) * 1.75 : 0
        const dz = joint < 0.18 ? hash(x, Math.round(s)) * 0.62 : 0
        points.push({ x, s, dx, dz, seg, p })
        uv.push(x, s)
        if (j && k) indices.push(n - cols - 1, n - cols, n - 1, n - 1, n - cols, n)
        if (j && (k === 0 || k === cols - 1)) wall(n - cols, n)
        if (k && (j === 0 || j === rows.length - 1)) wall(n - 1, n)
      }
    }
    const last = points.length
    const bottom = wallSource.length
    for (const id of [begin, begin + cols - 1, last - 1, last - cols]) {
      wallSource.push({ index: id, depth: 1.68 })
      tint.set(0x28262a)
      color.push(tint.r, tint.g, tint.b)
    }
    walls.push(bottom, bottom + 1, bottom + 2, bottom, bottom + 2, bottom + 3)
    ranges.push({ seg, p, begin, last, side, startIndex, edgeIndex, edgeStart, edgeEnd: wallSource.length })
  }
  for (const seg of road.segments) for (let side = 0; side < 2; side++) slab(seg, side, seg.start, seg.end)
  for (let s = B.length; s < B.cityEnd; s += 100) {
    const seg = { ...road.segments.at(-1), start: s, end: Math.min(s + 100, B.cityEnd), city: true }
    for (let side = 0; side < 2; side++) slab(seg, side, s, seg.end)
  }
  const attr = (n, d) => new T.BufferAttribute(new Float32Array(n * d), d).setUsage(T.DynamicDrawUsage)
  const pos = attr(points.length, 3),
    edges = attr(wallSource.length, 3),
    damage = attr(points.length, 1)
  surface.setIndex(indices)
  surface.setAttribute('position', pos)
  surface.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  surface.setAttribute('failure', damage)
  shell.setIndex(walls)
  shell.setAttribute('position', edges)
  shell.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  const wallsMesh = new T.Mesh(shell, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
  wallsMesh.frustumCulled = false
  wallsMesh.layers.set(1)
  scene.add(wallsMesh)
  const steel = new Pool(
    scene,
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ metalness: 0.38, roughness: 0.71 }),
    1250,
  )
  const pt3 = new T.Vector3()
  function sync(seg) {
    for (const r of ranges) {
      if (seg && r.seg !== seg) continue
      for (let i = r.begin; i < r.last; i++) {
        const pt = points[i]
        pt.y = road.surface(pt.x, pt.s, pt.seg)
        place(pt3, pt.x, pt.y, pt.s)
        pos.setXYZ(i, pt3.x, pt3.y, pt3.z)
      }
    }
    pos.needsUpdate = true
  }
  sync()
  // Only update nearby breaking cuts. Intact, submerged and out-of-view
  // portions can stay in their existing vertex buffer.
  function update(carS = 16, reset = true, economy = false) {
    wallsMesh.visible = structure.time >= 0 || (carS > 600 && carS < 1070)
    const behind = carS > 2930 && carS < 3750 ? 430 : economy ? 100 : 405
    const min = carS - behind,
      max = carS + 880
    const first = ranges.find((r) => r.seg.end >= min) ?? ranges.at(-1)
    const far = ranges.find((r) => r.seg.start > max)
    const shellEnd = ranges.find((r) => r.seg.start > carS + 360)
    surface.setDrawRange(first.startIndex, (far?.startIndex ?? indices.length) - first.startIndex)
    shell.setDrawRange(first.edgeIndex, (shellEnd?.edgeIndex ?? walls.length) - first.edgeIndex)
    if (!reset && structure.time < 0) return
    let dirtyStart, dirtyEnd
    steel.count = 0
    for (const r of ranges) {
      const { seg, p, side } = r
      if (seg.city) {
        if (!r.initialized)
          for (let j = r.edgeStart; j < r.edgeEnd; j++) {
            const { index, depth } = wallSource[j]
            edges.setXYZ(j, pos.getX(index), pos.getY(index) - depth, pos.getZ(index))
          }
        r.initialized = true
        continue
      }
      const broken = p.crack
      if (structure.time < 0 && !r.active && r.initialized) continue
      if (structure.time >= 0 && (seg.end < min || seg.start > max)) continue
      r.initialized = true
      if (p.state === 6 && r.submerged) continue
      r.active = structure.time >= 0
      r.submerged = p.state === 6
      if (
        p.state === 0 &&
        !p.shock &&
        !r.moved &&
        r.active &&
        r.bent &&
        structure.time > 3.5 &&
        seg.start !== D.farEdge &&
        seg.end !== D.jumpStart &&
        r.ramp === structure.ramp
      )
        continue
      r.ramp = structure.ramp
      r.bent = structure.time > 3.5
      r.moved = p.shock || p.state > 0
      dirtyStart ??= r
      dirtyEnd = r
      // Both exposed lips share the rising fracture with the roadway.
      const lip = seg.start === D.farEdge || seg.end === D.jumpStart
      const scissor = p.side * broken * 0.47
      for (let i = r.begin; i < r.last; i++) {
        const { x, s, dx, dz, y } = points[i]
        const lean = seg.city ? 0 : structure.height(x, s, seg, p)
        const dzFall = 1 - Math.cos(p.slope)
        const dxFall = 1 - Math.cos(p.bank)
        const shift = (x - p.side * 5.5) * dxFall
        pos.setXYZ(
          i,
          x + dx * broken + scissor - shift,
          y + lean,
          dz * (lip ? Math.max(broken, structure.ramp) : broken) -
            s +
            dzFall * (s - seg.start - 10) +
            broken * 0.17 * Math.sign(s - seg.start - 10),
        )
        damage.setX(
          i,
          Math.max(
            broken,
            structure.ramp *
              T.MathUtils.smoothstep(s, D.jumpStart - 32, D.jumpStart) *
              (1 - T.MathUtils.smoothstep(s, D.farEdge, D.farEdge + 6)),
            structure.time > 1 && Math.abs(seg.start - D.supports[1]) < 85 ? 0.65 : 0,
          ),
        )
      }
      for (let i = r.edgeStart; i < r.edgeEnd; i++) {
        const { index, depth } = wallSource[i]
        edges.setXYZ(i, pos.getX(index), pos.getY(index) - depth, pos.getZ(index))
      }
      if (
        lip &&
        structure.ramp > 0.05 &&
        p.drop < 55 &&
        Math.abs(seg.start - carS) < 240 &&
        steel.count < 1080
      ) {
        const sign = seg.end === D.jumpStart ? 1 : -1
        const at = sign === 1 ? seg.end : seg.start
        for (let j = 0; j < 22; j++) {
          const x = p.side * (j + 0.5) * 0.496
          const h = road.elevation(at) + structure.height(x, at, seg, p)
          const a = hash(x, at)
          const len = (1.06 + a * 4) * structure.ramp
          steel.box(
            x,
            h - 0.96 + a,
            -at,
            0.57,
            0.96 + a * 1.9,
            0.52 + a,
            j % 2 ? 0x72665d : 0x585053,
            a * 1.6,
            a,
            a,
          )
          steel.beam(x, h - 0.33, -at, x + a, h - 0.43 + a * 1.7, -at - sign * len, 0.046, 0x4e3027)
          if (j % 4 === 0) {
            steel.box(x, h - 1.72, -at, 0.28, 0.97, 3.5, 0x693625, 0.16 * sign, a)
            steel.box(x, h - 2.18, -at, 0.56, 0.1, 3.5, 0x3c3031, 0.16 * sign, a)
          }
        }
        steel.beam(
          p.side * 9.46,
          road.elevation(at) + structure.height(9.46 * p.side, at, seg, p) + 0.85,
          -at,
          p.side * 10.1,
          road.elevation(at) - 0.6,
          -at - sign * 2.3,
          0.15,
          0x89746a,
          0.21,
        )
      }
      if (broken > 0 && p.drop < 76 && Math.abs(seg.start - carS) < 360 && steel.count < 1225) {
        const dir = side ? 1 : -1
        const z = -seg.start - 10
        const sample = (x, s) => road.elevation(s) + structure.height(x, s, seg, p)
        const mid = sample(dir * 5, -z)
        for (let j = 0; j < 3; j++) {
          const x = dir * (1.5 + j * 3.7)
          steel.box(x, sample(x, -z) - 1.67, z, 0.38, 0.84, 19.9, 0x743922, p.slope, 0, p.bank)
          steel.box(x, sample(x, -z) - 2.08, z, 0.77, 0.15, 19.9, 0x312625, p.slope, 0, p.bank)
        }
        for (let j = 0; j < 9; j++) {
          const x = dir * (j + 1),
            s = -z - 9.9
          steel.beam(
            x,
            sample(x, s) - 0.65,
            -s,
            x + 0.26,
            sample(x, s) - 0.98 + hash(x, s),
            -s + 1.35,
            0.058,
            0x623924,
          )
        }
        steel.beam(dir * 0.36, mid - 0.48, z, dir * 0.33, mid - 4 - p.drop * 0.06, z + 3, 0.11, 0x29262c)
        steel.beam(dir * 9, mid - 1.6, z - 7, dir * 9.7, mid - 3.5, z + 8, 0.28, 0x504034)
        for (let k = 0; k < 6; k++) {
          const s = -z - 7 + k * 2.7
          steel.beam(
            dir * 0.83,
            sample(dir * 0.83, s) - 0.45,
            -s,
            -dir * 0.66,
            sample(dir * 0.83, s) - 0.55 - 0.42 * Math.sin(k * 12.1),
            -s + 0.33,
            0.065,
            0x453326,
          )
        }
      }
    }
    if (dirtyStart) {
      for (const a of [pos, damage, edges]) {
        const edge = a === edges
        const start = edge ? dirtyStart.edgeStart : dirtyStart.begin
        const last = edge ? dirtyEnd.edgeEnd : dirtyEnd.last
        a.clearUpdateRanges()
        if (structure.time >= 0) a.addUpdateRange(start * a.itemSize, (last - start) * a.itemSize)
        a.needsUpdate = true
      }
    }
    steel.flush()
  }
  surface.computeVertexNormals()
  update()
  return { surface, update, sync }
}
