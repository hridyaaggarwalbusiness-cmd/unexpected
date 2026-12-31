import * as T from 'three'
import { disaster as D } from '../config.js'
import { Pool } from './Pool.js'
const { smoothstep } = T.MathUtils
const rot = new T.Matrix4(),
  pivot = new T.Matrix4(),
  offset = new T.Matrix4()
function tilt(m, x, y, z, angle, axis = 'z') {
  if (axis === 'z') rot.makeRotationZ(angle)
  else rot.makeRotationX(angle)
  pivot
    .makeTranslation(x, y, z)
    .multiply(rot)
    .multiply(offset.makeTranslation(-x, -y, -z))
  m.premultiply(pivot)
}
export class BridgeMotion {
  constructor(scene, road) {
    this.structure = road.structure
    this.road = road
    this.chains = new Pool(
      scene,
      new T.CylinderGeometry(1, 1, 1, 6),
      new T.MeshStandardMaterial({ roughness: 0.59 }),
      1100,
    )
    this.m = new T.Matrix4()
  }
  begin(d) {
    this.chains.count = 0
    this.d = d
    this.last = smoothstep(d.furthest, 2490, 2800)
  }
  deform(r) {
    const { s, m } = r,
      { structure, d, chains } = this
    const x = m.elements[12],
      y = m.elements[13],
      z = -s
    const t = d.time
    // Taper only lines between the lens and car on the outboard crane move.
    const delta = d.game.car.s - s
    if (
      x > 0 &&
      delta > -1 &&
      delta < 43 &&
      d.game.car.s > 644 &&
      d.game.car.s < 1040 &&
      (r.kind === 'hanger' || r.kind === 'lamp')
    )
      return null
    if (!d.active || s >= D.farEdge) return m
    if (r.kind === 'lamp') {
      for (const o of d.traffic.blockages)
        if (o.kind === 'pole' && o.age >= 0 && Math.abs(o.s - s) < 0.05 && o.side === Math.sign(x))
          return null
    }
    const pier = D.supports[1],
      last = D.supports[3]
    const rupture = Math.max(0, t - structure.releaseTime)
    const dist = Math.abs(s - pier),
      distLast = Math.abs(s - last)
    const joint = this.road.getSegmentAtDistance(s)
    const side = Math.sign(x)
    const p = joint.panels[x < 0 ? 0 : 1]
    const out = this.m.copy(m)
    const loc = out.elements
    if (r.kind === 'portal') {
      const age = Math.max(0, p.age - 1.4 - (side > 0 ? 0.15 : 0))
      const angle = Math.min(1.18, 0.54 * age * age)
      const y0 = this.road.elevation(D.jumpStart - 12)
      // The header folds at its knee while the two posts splay out.
      if (y > y0 + 10 && Math.abs(x) < 10) tilt(out, 10.25 * side, y0 + 13, z, side * angle)
      tilt(out, 10.25 * side, y0, z, -side * 0.23 * angle)
      tilt(out, 0, y0, -(D.jumpStart - 12), -Math.min(1.25, 0.32 * age * age), 'x')
      loc[13] += structure.height(10.25 * side, D.jumpStart - 12, joint, p)
      return out
    }
    if (r.kind === 'tower') {
      const a =
        dist < 20
          ? structure.tower
          : distLast < 20
            ? -0.067 * this.last - 0.145 * smoothstep(rupture, 0, 6.5)
            : 0
      if (!a) return m
      tilt(out, 0, 9, z, a)
      loc[13] -= Math.abs(a) * 9
      if (y > 80 && Math.abs(x) < 11) {
        const bend = Math.abs(a) * 0.44
        tilt(out, 0, y, z, bend * Math.sign(x))
        loc[13] -= Math.abs(a) * Math.max(0, 10 - Math.abs(x))
        if ((dist < 20 && y > 160) || (distLast < 20 && y > 125 && y < 141)) {
          const age = Math.max(0, dist < 20 ? t - 4.4 : t - d.lastBeam)
          loc[13] -= Math.min(230, 4.905 * age * age)
          loc[12] += age * (dist < 20 ? 2.5 : 4.2)
          tilt(out, loc[12], loc[13], z, 0.2 * age, 'x')
        }
      }
      return out
    }
    if (r.kind === 'cable' || r.kind === 'hanger') {
      const flex =
        structure.tower * Math.max(0, 1 - dist / 395) - this.last * 0.067 * Math.max(0, 1 - distLast / 360)
      const stress = Math.max(0, t - 1.1 - dist / 330)
      const broken = p.broken && p.age > 0
      const ringing = Math.sin(stress * 11 + z * 0.026) * Math.exp(-0.45 * stress) * Math.min(1, stress * 3)
      const movement = ringing * 1.34 + (broken ? 0.4 * Math.sin(p.age * 9) : 0)
      if (r.kind === 'cable') {
        loc[12] -= flex * (y - 9) - movement
        const pull = smoothstep(s, 2760, 2970) * (1 - smoothstep(s, 3070, 3200))
        loc[13] -= Math.min(42, 4.905 * rupture * rupture) * pull
        loc[13] += movement * 0.61 - 9 * Math.abs(flex)
        return out
      }
      const top = y + m.elements[5] * 0.5,
        bottom = y - m.elements[5] * 0.5
      const high = x - flex * (top - 9) + movement
      const highY =
        top -
        Math.min(42, 4.905 * rupture * rupture) *
          smoothstep(s, 2760, 2970) *
          (1 - smoothstep(s, 3070, 3200)) +
        movement * 0.61 -
        9 * Math.abs(flex)
      const age = Math.max(p.age - 1.26, t - r.hanger.snap)
      if (age <= 0) {
        if (!flex && !movement && p.age < 0) return m
        const lowY = bottom - p.drop + p.shock
        const length = highY - lowY
        loc[12] = (high + x) * 0.5
        loc[13] = (lowY + highY) * 0.5
        loc[4] = high - x
        loc[5] = length
        return out
      }
      // The freed end recoils first and then swings as a damped pendulum.
      if (chains.count < 1080) {
        const length = top - bottom
        let ax = high,
          ay = highY,
          az = z
        for (let k = 1; k <= 7; k++) {
          const u = k / 7
          const reel = (1 - Math.exp(-age * 8)) * Math.exp(-age * 0.45)
          const dx = side * (Math.sin(3.5 * age - u * 1.3) * 5 * reel + 1.7) * u * u
          const dz = (Math.sin(4.6 * age - u) * 7 * reel + Math.sin(age * 1.14) * 2.4) * u * u
          const by = highY - length * u + u * u * (3.1 + 6.8 * reel - Math.min(8, age * age * 1.4))
          chains.beam(ax, ay, az, high + dx, by, z + dz, 0.105, 0x672c25)
          ax = high + dx
          ay = by
          az = z + dz
        }
      }
      return null
    }
    const shake = t - 1.15 - Math.abs(s - pier) / 290
    if (
      p.age < 0 &&
      !p.shock &&
      (r.kind !== 'lamp' || shake < 0 || shake > 4) &&
      (s < 1490 || s > D.jumpStart)
    )
      return m
    const h = this.road.elevation(s)
    const dy = structure.height(x, s, joint, p)
    loc[13] += dy
    if (s < D.jumpStart && s > D.jumpStart - D.rampLength && r.kind === 'road') {
      const slope = (structure.rise(s + 10) - structure.rise(s - 10)) / 20
      tilt(out, x, h + dy, z, Math.atan(slope), 'x')
    }
    loc[12] += side * p.crack * 0.48
    if (p.age > 0) {
      tilt(out, x, h + dy, z, p.bank)
      tilt(out, x, h + dy, z, p.slope, 'x')
      loc[14] += p.crack * 0.58 * Math.sin(s * 13)
    }
    if (r.kind === 'lamp') {
      const trembling = Math.max(0, (d.game.car.s + 97 - s) * 0.012)
      const tremor =
        trembling < 2 && s > 1330 ? 0.13 * Math.sin(8 * trembling) * Math.sin(1.57 * trembling) : 0
      const sway = shake > 0 && shake < 4 ? Math.sin(shake * 13) * Math.exp(-1.1 * shake) * 0.089 : 0
      tilt(out, side * 9.79, h + dy, z, sway + tremor + side * 0.32 * p.crack)
    }
    return out
  }
}
