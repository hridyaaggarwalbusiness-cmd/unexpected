import * as T from 'three'
import { nodes, roads, START } from './Network.js'
import { place } from '../world/Path.js'

// Shared shader and projector with the deck. Only intersections use a
// different paint mask. Split ribbons at junction edges to avoid overdraw.
export function asphalt(scene, road, material) {
  const position = [],
    uv = [],
    data = [],
    indices = []
  const v = new T.Vector3()
  function strip(x, s, dx, ds, length, width, kind) {
    const count = Math.ceil(length / 4)
    for (let i = 0; i <= count; i++) {
      const u = (i * length) / count,
        base = position.length / 3
      for (const side of [-1, 1]) {
        const a = x + dx * u + ds * side * width,
          b = s + ds * u - dx * side * width
        place(v, a, road.elevation(b), b)
        position.push(v.x, v.y, v.z)
        uv.push(side * width, dx ? a : b)
        data.push(a, b, width, kind)
      }
      if (i) indices.push(base - 2, base - 1, base, base, base - 1, base + 1)
    }
  }
  for (const { a, b, dx, ds, length, width, highway } of roads) {
    const start = a.s === START ? 0 : a.radius
    strip(a.x + dx * start, a.s + ds * start, dx, ds, length - start - b.radius, width, highway ? 2 : 1)
  }
  for (const n of nodes) {
    if (n.s === START) continue
    const straight = n.lanes.length === 2 && n.lanes[0].ds * n.lanes[1].ds === -1
    strip(n.x, n.s - n.radius, 0, 1, 2 * n.radius, n.radius, straight ? 2 : 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('street', new T.Float32BufferAttribute(data, 4))
  g.setAttribute('failure', new T.Float32BufferAttribute(new Float32Array(position.length / 3), 1))
  g.setIndex(indices)
  const mesh = new T.Mesh(g, material)
  mesh.receiveShadow = true
  mesh.layers.set(1)
  scene.add(mesh)
  return mesh
}
