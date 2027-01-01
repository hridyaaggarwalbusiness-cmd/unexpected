import { MathUtils as M } from 'three'
import { models } from '../vehicle/FleetModels.js'

// The vehicle moves less than a metre per physics step. Sweep the previous
// position into the current footprint before the slower crowd update.
export function pedestrianContacts(w, c, previous) {
  const cs = Math.cos(c.yaw),
    sn = Math.sin(c.yaw)
  const [l, r] = models[w.vehicle.model] || models.sport
  const dx = c.x - previous.x,
    ds = c.s - previous.s
  const speed = Math.hypot(c.vx, c.vs)
  for (const list of [w.kit.population.pedestrians.values(), w.wanted?.officers || []])
    for (const a of list) {
      if (a.car && (!a.active || a.down)) continue
      if (a.hidden || (a.floor && !a.visitor) || a.fall) continue
      const x = c.x - a.x,
        s = c.s - a.s
      if (Math.abs(x) > 5 || Math.abs(s) > 5) {
        a.touching = false
        continue
      }
      const u = M.clamp((x * dx + s * ds) / (dx * dx + ds * ds + 1e-9), 0, 1)
      const side = (x - dx * u) * cs - (s - ds * u) * sn
      const along = (x - dx * u) * sn + (s - ds * u) * cs
      if (Math.abs(side) > r + 0.23 || Math.abs(along) > l + 0.23) {
        if (Math.abs(side) > r + 0.5 || Math.abs(along) > l + 0.5) a.touching = false
        continue
      }
      if (
        a.touching ||
        speed < 0.7 ||
        w.time < a.immune ||
        c.vx * x + c.vs * s > 0 ||
        c.y - w.land.getRoadHeight(a.x, -a.s) > 1.75
      )
        continue
      const hard = speed >= 5,
        severe = speed >= 12
      const transfer = Math.min(5.6, speed * 0.76)
      const slip = -(Math.sign(side) || 1) * Math.min(2.2, transfer * 0.55)
      const scale = 1 - (75 * transfer) / (1540 * speed)
      a.fall = {
        age: 0,
        vx: (c.vx * transfer) / speed + slip * cs,
        vs: (c.vs * transfer) / speed - slip * sn,
        yaw: Math.atan2(-c.vx, -c.vs),
        hard,
        end: severe ? 4.4 : hard ? 2.2 : 0.82,
        joints: severe
          ? limits.map(([bone, lo, hi]) => ({ bone, lo, hi, angle: 0, v: (a.rng() - 0.5) * 16 }))
          : null,
      }
      a.touching = true
      a.stimulus = null
      c.speed *= scale
      c.vx *= scale
      c.vs *= scale
      if (hard && !(w.reportAfter > w.time)) {
        w.wanted.report(severe ? 2 : 1)
        w.reportAfter = w.time + 1.5
      }
      w.noise = w.time + 0.83
    }
}

// Joint indices of the crowd skeleton. A short, damped angular simulation
// ends in a supine rest pose. Root motion stays on the ground plane.
const limits = [
  [1, -0.12, 0.34],
  [5, -0.93, 0.04],
  [6, 0, 1.18],
  [8, -0.92, 0.12],
  [9, -1.42, 0],
  [11, -0.78, 0.04],
  [12, 0, 0.94],
  [14, -1.25, 0.12],
  [15, -1.32, 0],
]
export function fallStep(w, a, dt, t) {
  const f = a.fall
  f.age += dt
  a.state = 'react'
  a.blend = 0
  if (f.age < 1.15) {
    const x = a.x + dt * f.vx,
      s = a.s + dt * f.vs
    if (!w.land.grid.hit(x, s, 0.32) && !w.land.outside(x, s)) {
      a.x = x
      a.s = s
    }
    f.vx *= Math.exp(-dt * 2.9)
    f.vs *= Math.exp(-dt * 2.9)
    a.yaw += Math.atan2(Math.sin(f.yaw - a.yaw), Math.cos(f.yaw - a.yaw)) * (1 - Math.exp(-dt * 13))
    if (f.joints)
      for (const j of f.joints) {
        const torque = -24 * j.angle - 6 * j.v
        j.v += torque * dt
        j.angle += j.v * dt
        if (j.angle < j.lo || j.angle > j.hi) {
          j.angle = M.clamp(j.angle, j.lo, j.hi)
          j.v *= -0.31
        }
      }
  }
  if (f.age >= f.end) {
    a.fall = null
    a.immune = t + 1.1
    a.escapeUntil = t + 1.9 + a.rng()
    a.wait = 0
  }
}
export function fallPose(mesh, f) {
  const b = mesh.skeleton.bones
  const weight =
    M.smoothstep(f.age, 0, 0.38) * (1 - M.smoothstep(f.age, f.end - (f.hard ? 0.85 : 0.35), f.end))
  b[0].rotation.x = -(f.hard ? 1.54 : 0.39) * weight
  if (!f.hard) return
  b[0].position.y = M.lerp(b[0].position.y, 0.19, weight)
  for (const j of [5, 11]) {
    b[j].rotation.x = M.lerp(b[j].rotation.x, -0.19, weight)
    b[j + 1].rotation.x = M.lerp(b[j + 1].rotation.x, 0.35, weight)
  }
  if (f.joints) for (const j of f.joints) b[j.bone].rotation.x += j.angle * weight
}
