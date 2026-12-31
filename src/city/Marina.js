import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { place, heading } from '../world/Path.js'
import { BORDER, random, clamp } from './Network.js'
import { transform } from './Places.js'

import { ocean, waterHeight, seaLevel } from './Ocean.js'
export { waterHeight, waterHeight as getWaterHeight, getWaterNormal, getWaterVelocity } from './Ocean.js'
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
        uv.push(x * 0.093 + s * 0.045, s * 0.096 - x * 0.044)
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
    61,
    188,
    (i, j) => {
      const s = BORDER + 550 + i * 393,
        x = -221 - j * 94
      const y = beachHeight(road, x, s) - Math.max(0, -x - 277) * 0.18
      const c = new T.Color(0xe8c994).lerp(new T.Color(0x977653), 1 - T.MathUtils.smoothstep(y, 60.85, 61.48))
      return [x, s, y, c]
    },
    sand,
  )
  const water = ocean(kit, clock)
  // Near-field tiles share edge vertices. The outer strips use progressively
  // longer cells and the distant coast uses the streamed ribbon.
  const tiles = []
  // Keep the boundary vertices on the full-resolution lattice to avoid cracks.
  // A single shared index buffer per level covers all the tiles in both ports.
  const indices = []
  const levels = []
  for (const step of [1, 2, 4]) {
    const offset = indices.length
    for (let i = 0; i < 80; i += step)
      for (let j = 0; j < 144; j += step) {
        const a = i * 145 + j,
          b = a + 145 * step
        if (i === 0 && step > 1) {
          for (let k = 0; k < step; k++) indices.push(a + k, a + k + 1, b + step)
          indices.push(a, b + step, b)
        } else if (i + step === 80 && step > 1) {
          indices.push(a, a + step, b + step)
          for (let k = 0; k < step; k++) indices.push(a, b + k + 1, b + k)
        } else indices.push(a, a + step, b + step, a, b + step, b)
      }
    levels.push([offset, indices.length - offset])
  }
  const indexBuffer = new T.Uint16BufferAttribute(indices, 1)
  for (const [left, right, from, to] of [
    [-219, -530, 12518, 13318],
    [-10, -384, 3504, 4624],
  ]) {
    const nx = 144,
      nz = 80
    for (let start = from; start < to; start += 80) {
      const bed = new Float32Array((nx + 1) * (nz + 1))
      const positions = new Float32Array(bed.length * 3),
        chart = new Float32Array(bed.length * 2)
      for (let i = 0, k = 0; i <= nz; i++)
        for (let j = 0; j <= nx; j++, k++) {
          const x = left - j + (right - left + 144) * (j / nx) ** 4,
            s = start + i
          const beach = s >= 12900 && s <= 13293
          bed[k] = beach ? beachHeight(road, x, s) - Math.max(0, -x - 277) * 0.18 : 54
          place(p, x, seaLevel, s)
          p.toArray(positions, k * 3)
          chart[k * 2] = x
          chart[k * 2 + 1] = s
        }
      const tile = new T.Mesh(new T.BufferGeometry(), water)
      tile.geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
      tile.geometry.setAttribute('chart', new T.BufferAttribute(chart, 2))
      tile.layers.set(1)
      group.add(tile)
      tile.geometry.setIndex(indexBuffer)
      tile.geometry.setAttribute('bottom', new T.BufferAttribute(bed, 1))
      tile.renderOrder = -1
      tiles.push({ tile, start, left })
    }
  }
  const capture = kit.water.capture
  let captured = null
  for (const { tile } of tiles)
    tile.onBeforeRender = (renderer, scene, camera) => {
      if (captured === camera) return
      captured = camera
      capture(renderer, scene, camera)
    }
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
      mesh.layers.enable(3)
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
      mesh.layers.enable(3)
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
    captured = null
    for (const { tile, start, left } of tiles) {
      const dist = Math.hypot(Math.max(0, c.x - left), Math.max(0, Math.abs(c.s - start - 40) - 40))
      tile.visible = dist < 270
      if (tile.visible) tile.geometry.setDrawRange(...levels[dist < 53 ? 0 : dist < 137 ? 1 : 2])
    }
    const hulls = water.uniforms.hulls.value
    for (const h of hulls) h.set(0, 0, 0, 0)
    let index = 0
    for (const b of boats) {
      const { mesh, x, s } = b
      mesh.visible = (x - c.x) ** 2 + (s - c.s) ** 2 < 325 ** 2
      if (!mesh.visible) continue
      if (Math.abs(s - c.s) < 33 && Math.abs(x - c.x) < 44) {
        // Retain the nearest six silhouettes, including a craft out of berth.
        let slot = index++
        if (slot >= hulls.length) {
          let far = (x - c.x) ** 2 + (s - c.s) ** 2
          for (let i = 0; i < hulls.length; i++) {
            const d = (hulls[i].x - c.x) ** 2 + (hulls[i].y - c.s) ** 2
            if (d > far) {
              slot = i
              far = d
            }
          }
        }
        hulls[slot]?.set(x, s, mesh.scale.x, b.yaw || 0)
      }
      if (b.controlled) {
        place(mesh.position, c.x, c.y, c.s)
        mesh.rotation.set(c.pitch, heading(c.s) - c.yaw, c.roll, 'YXZ')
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
