import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function group(name, parent) {
  const g = new T.Group()
  g.name = name
  parent.add(g)
  return g
}
// A patch may be front or back facing. The materials are two-sided so mirrored
// surfaces share profiles. Bake all static pieces of a finish into one draw.
export class Shapes {
  parts = new Map()
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (!this.parts.has(mat)) this.parts.set(mat, [])
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    this.parts.get(mat).push(geo)
  }
  bake(parent) {
    for (const [material, parts] of this.parts) {
      const meshes = parts.map((g) =>
        g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)),
      )
      const combined = mergeGeometries(meshes)
      const m = new T.Mesh(combined, material)
      m.receiveShadow = true
      parent.add(m)
      for (const geom of parts) geom.dispose()
    }
    this.parts.clear()
  }
  patch(mat, nx, ny, fn) {
    const positions = [],
      uv = [],
      indices = []
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const k = positions.length / 3
        positions.push(...fn(i / nx, j / ny))
        uv.push(i / nx, j / ny)
        if (i && j) indices.push(k - nx - 2, k - nx - 1, k, k - nx - 2, k, k - 1)
      }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    this.add(mat, geo)
  }
  sweep(mat, points, r, segments = 24, sides = 6) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    this.add(mat, new T.TubeGeometry(path, segments, r, sides))
  }
  ellipsoid(mat, x, y, z, w, h, d, ry = 0) {
    this.add(mat, new T.SphereGeometry(1, 24, 12).scale(w, h, d), x, y, z, 0, ry)
  }
}
export function profile(points, z) {
  let i = 1
  while (i < points.length - 1 && points[i][0] < z) i++
  const a = points[Math.max(0, i - 2)],
    b = points[i - 1],
    c = points[i],
    d = points[Math.min(i + 1, points.length - 1)]
  const length = c[0] - b[0],
    t = T.MathUtils.clamp((z - b[0]) / length, 0, 1)
  const vb = (c[1] - a[1]) / (c[0] - a[0]),
    vc = (d[1] - b[1]) / (d[0] - b[0])
  return b[1] + t * t * (3 - 2 * t) * (c[1] - b[1]) + length * t * (t - 1) * ((t - 1) * vb + t * vc)
}
