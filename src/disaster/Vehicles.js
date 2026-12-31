import * as T from 'three'
import { Pool } from './Pool.js'

function vehicleShell(rows) {
  const pts = [],
    indices = []
  for (const [z, low, high, w] of rows) {
    const n = pts.length / 3
    for (const [x, y] of [
      [-w * 0.88, low],
      [-w, low + 0.12],
      [-w, high - 0.13],
      [-w * 0.85, high],
      [w * 0.85, high],
      [w, high - 0.13],
      [w, low + 0.12],
      [w * 0.88, low],
    ])
      pts.push(x, y, z)
    if (n)
      for (let i = 0; i < 8; i++) {
        const a = n - 8 + i,
          b = n - 8 + ((i + 1) % 8)
        indices.push(a, b, a + 8, a + 8, b, b + 8)
      }
  }
  const last = pts.length / 3 - 8
  for (let i = 1; i < 7; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i)
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  g.computeVertexNormals()
  return g
}
const paints = [0xd5dbe1, 0xf6e5c8, 0x324357, 0x21496c, 0x746467, 0xb2afad]
export function makeVehicles(scene, cargo) {
  const box = new T.BoxGeometry()
  const paint = new T.MeshStandardMaterial({ metalness: 0.41, roughness: 0.32, side: T.DoubleSide })
  const body = new Pool(
    scene,
    vehicleShell([
      [-2.3, 0.21, 0.71, 0.83],
      [-1.97, 0.15, 0.86, 0.937],
      [-1.1, 0.15, 0.92, 0.96],
      [1.34, 0.15, 0.98, 0.97],
      [2.22, 0.19, 0.91, 0.93],
      [2.32, 0.32, 0.86, 0.82],
    ]),
    paint,
    22,
  )
  const glass = new Pool(
    scene,
    vehicleShell([
      [-1.4, 0.78, 0.96, 0.82],
      [-0.48, 0.79, 1.45, 0.77],
      [0.8, 0.8, 1.47, 0.78],
      [1.91, 0.82, 0.986, 0.857],
    ]),
    paint,
    22,
  )
  const detail = new Pool(scene, box, new T.MeshStandardMaterial({ roughness: 0.61 }), 470)
  const wheels = new Pool(
    scene,
    new T.CylinderGeometry(1, 1, 1, 12),
    new T.MeshStandardMaterial({ roughness: 0.79 }),
    165,
  )
  const lights = new Pool(scene, box, new T.MeshBasicMaterial({ toneMapped: false }), 165)
  const containers = new Pool(scene, box, cargo, 18)
  const all = [body, glass, detail, wheels, lights, containers]
  const dummy = new T.Object3D()
  function piece(pool, x, y, z, w, h, l, c, axis = false) {
    const temp = pool.temp
    temp.position.set(x, y, z).applyMatrix4(dummy.matrix)
    temp.quaternion.copy(dummy.quaternion)
    if (axis) temp.rotateZ(Math.PI * 0.5)
    temp.scale.set(w, h, l)
    pool.put(c)
  }
  const amber = new T.Color(4, 1.1, 0.042),
    stop = new T.Color(4, 0.031, 0.018)
  return (d) => {
    for (const p of all) p.count = 0
    const s = d.game.car.s
    for (const a of d.traffic.list) {
      if (a.s < s - 125 || a.s > s + 610 || a.y < -8) continue
      const truck = a.truck,
        x = a.width * 0.5,
        c = paints[a.colour]
      const near = Math.abs(a.s - s) < 175
      dummy.position.set(a.x, a.y, -a.s)
      dummy.rotation.set(-0.024 * a.brake, -a.yaw, a.roll, 'YXZ')
      dummy.updateMatrix()
      if (truck) {
        piece(detail, 0, 1.75, -3.69, 2.45, 2.8, 2.48, c)
        piece(detail, 0, 2.39, -3.77, 2.48, 0.95, 2.44, 0x243040)
        piece(detail, 0, 0.72, 0, 2.4, 0.49, 9.82, 0x1c2126)
        piece(containers, 0, 2.21, 1.21, 2.53, 2.64, 7.39, 0xb65a2a)
        if (near) for (let i = 0; i < 2; i++) piece(detail, i - 0.5, 2.17, 4.94, 0.045, 2.44, 0.035, 0xc6beac)
      } else {
        piece(body, 0, 0, 0, 1, 1, 1, c)
        piece(glass, 0, 0, 0, 1, 1, 1, 0x151f30)
        piece(detail, 0, 1.455, 0.18, 1.38, 0.082, 1.33, c)
        piece(detail, 0, 0.314, 2.27, 1.71, 0.22, 0.086, 0x222329)
        if (near) {
          piece(detail, 0, 0.598, 2.322, 0.68, 0.264, 0.018, 0x2a2630)
          piece(detail, 0, 0.78, 2.336, 0.124, 0.065, 0.045, 0xabb8bc)
          piece(lights, 0, 1.16, 1.521, 0.45, 0.048, 0.07, a.brake > 0.25 ? stop : 0x642024)
          piece(detail, 0, 0.93, 2.19, 1.71, 0.044, 0.12, c)
          for (const side of [-1, 1]) piece(detail, side * 0.665, 0.275, 2.33, 0.177, 0.082, 0.13, 0x979095)
        }
      }
      const rear = truck ? 4.99 : 2.331
      if (near) piece(detail, 0, truck ? 0.65 : 0.59, rear + 0.012, 0.46, 0.142, 0.029, 0xebe5d0)
      for (const side of [-1, 1]) {
        const signal = a.state !== 'normal' && a.state !== 'alerted' && (d.clock + a.delay) % 1 < 0.45
        piece(
          lights,
          side * (x - 0.29),
          truck ? 0.7 : 0.746,
          rear,
          0.48,
          0.106,
          0.053,
          a.brake > 0.25 ? stop : 0xc91819,
        )
        if (signal)
          piece(lights, side * (x - 0.096), truck ? 0.92 : 0.756, rear + 0.04, 0.19, 0.125, 0.05, amber)
        if (near) {
          const r = truck ? 0.49 : 0.344
          for (let j = 0; j < (truck ? 3 : 2); j++) {
            const z = truck ? [-3.76, 2.94, 4.04][j] : j ? 1.43 : -1.39
            piece(wheels, side * (x - 0.135), r, z, r, 0.29, r, 0x10121b, true)
            piece(wheels, side * (x + 0.014), r, z, r * 0.6, 0.017, r * 0.6, 0x8791a1, true)
          }
          if (!truck) {
            piece(detail, side * 0.779, 1.13, 0.287, 0.06, 0.551, 0.132, c)
            piece(detail, side * 1.011, 1.05, -0.59, 0.183, 0.107, 0.18, c)
          }
        }
      }
    }
    for (const o of d.traffic.blockages) {
      if (o.kind === 'trailer' || o.age < 0 || o.s < s - 110 || o.s > s + 480 || o.y < 0) continue
      const u = Math.min(1, o.age / 1.28)
      const h = o.y,
        x = o.x,
        z = -o.s,
        sig = o.side
      if (o.kind === 'container') {
        // A lost freight load skids out of alignment on its chassis.
        const angle = sig * Math.min(1, u * 1.5)
        dummy.position.set(x + sig * (1 - u) * 3.45, h + 1.34 + (1 - u * u) * 1.6, z - 5 * (1 - u) ** 2)
        dummy.rotation.set(0.017 * angle, Math.PI / 2 + 0.071 * angle, (1 - u) * 0.52)
        dummy.updateMatrix()
        piece(containers, 0, 0, 0, 12, 2.64, 2.55, 0xca4a21)
        for (let i = 0; i < 3; i++) piece(detail, 6.055, 0, -0.8 + i * 0.8, 0.06, 2.54, 0.052, 0xe0d5aa)
        detail.box(5.65 * sig, h + 0.56, z - 3, 2.43, 0.65, 11, 0x434247, 0, -sig * 0.05)
        detail.box(6.1 * sig, h + 1.65, z - 9, 2.46, 3.2, 2.64, 0xfcdb96)
        for (let j = 0; j < 3; j++) detail.box(5.65 * sig, h + 0.32, z + 1 - j * 3, 2.5, 0.64, 0.86, 0x101217)
      } else if (o.kind === 'pole') {
        const a = u * u * 1.47
        const tipX = sig * (9.79 - 5.32 * Math.sin(a)),
          tipY = h + 0.16 + 8.2 * Math.cos(a)
        detail.beam(9.79 * sig, h + 0.15, z, tipX, tipY, z + 5.93 * u, 0.21, 0x61616a)
        detail.beam(
          tipX,
          tipY,
          z + 5.93 * u,
          tipX - (1 - u) * 2.48 * sig,
          tipY + 0.92 - u * 1.17,
          z + 8.1 * u,
          0.21,
          0x3a424a,
          0.49,
        )
        lights.box(
          tipX - (1 - u) * 2.35 * sig,
          tipY + 0.87 - u,
          z + 7.81 * u,
          0.31,
          0.23,
          1.15,
          u < 0.6 ? 0xffffaa : 0xff6622,
        )
      } else if (o.kind === 'wire') {
        let px = 10.69 * sig,
          py = h + 26
        for (let i = 1; i <= 12; i++) {
          const k = i / 12
          const tx = sig * (10.69 - 5.85 * u * k + Math.sin(5 * k + o.age * 2) * k * 0.72)
          const ty = h + 26 * (1 - k) + 0.32
          detail.beam(px, py, z, tx, ty, z, 0.13, 0x411f1c)
          px = tx
          py = ty
        }
      } else {
        const rot = 0.64 * sig * u
        const y =
          h +
          0.89 +
          8 * (1 - u * u) +
          0.1 * Math.sin(Math.max(0, o.age - 1.28) * 32) * Math.exp(-10 * Math.max(0, o.age - 1.28))
        detail.box(x, y, z, 1.2, 1.54, 7.3, 0x983320, 0, rot)
        for (let j of [-1, 1]) detail.box(x, y + j * 0.77, z, 1.62, 0.19, 7.36, 0x601e0e, 0, rot)
      }
    }
    for (const p of all) p.flush()
  }
}
