import { car as C } from '../config.js'

const omega = 2 * Math.PI * C.suspensionFrequency
const spring = omega ** 2
const damping = 2 * omega * C.suspensionDamping

// Corner heights are sprung-mass reference points measured from the rest tyre
// contact plane. A hanging wheel can extend to the droop stop before leaving ground.
export class Suspension {
  wheels = [-1, 1, -1, 1].map((side, i) => ({
    side,
    front: i < 2 ? 1 : -1,
    x: (side * C.track) / 2,
    s: ((i < 2 ? 1 : -1) * C.wheelBase) / 2,
    y: 0,
    body: 0,
    vy: 0,
    contact: true,
    compression: 0,
    ground: 0,
  }))
  sample(road, car, dt, initial = false) {
    const sin = Math.sin(car.yaw),
      cos = Math.cos(car.yaw)
    let height = 0,
      pitch = 0,
      roll = 0,
      contacts = 0,
      landing = 0
    for (let i = 0; i < 4; ++i) {
      const w = this.wheels[i]
      const ground = road.getRoadHeight(car.x + cos * w.x + sin * w.s, -(car.s + cos * w.s - sin * w.x), w)
      const load = Math.max(-0.084, Math.min(0.084, 0.0033 * car.ax * w.front + 0.003 * car.ay * w.side))
      if (initial) {
        w.body = ground
        w.vy = 0
        w.contact = true
        w.ground = ground
      }
      if (car.terrain && ground > w.body + 0.65) {
        w.body = ground - 0.1
        w.vy = Math.max(0, w.vy)
      }
      const compression = ground - w.body
      const supported = compression >= -C.travel && compression < 0.68
      if (supported) {
        if (!w.contact && !car.settle) landing = Math.max(landing, -w.vy)
        // Damping acts across the spring. Damping absolute vertical velocity
        // would bottom out the suspension on a long climb at high speed.
        const roadVy = dt && w.contact ? Math.max(-4, Math.min(4, (ground - w.ground) / dt)) : 0
        const force =
          spring * (compression + load) -
          (car.settle ? 1.19 : car.city ? 1.18 : 1) * damping * (w.vy - roadVy)
        w.vy += Math.max(-C.gravity, Math.min(75, force)) * dt
        contacts++
      } else w.vy -= C.gravity * dt
      w.body += w.vy * dt
      if (supported && w.body < ground - 0.105) {
        w.body = ground - 0.105
        w.vy = Math.max(w.vy, car.settle ? 0 : -w.vy * 0.1)
      }
      w.ground = ground
      w.contact = supported
      w.y = supported ? ground : w.body - C.travel
      w.compression = w.y - w.body
      height += w.body
      pitch += w.front * w.body
      roll += w.side * w.body
    }
    // Across a torn longitudinal seam an unsupported corner cannot fall
    // independently through a rigid chassis. Bound its droop relative to
    // the other end of the axle, leaving fully airborne motion untouched.
    if (road.structure?.time >= 0 && contacts > 0 && contacts < 4) {
      for (let i = 0; i < 4; i++) {
        const w = this.wheels[i],
          other = this.wheels[i ^ 1]
        if (w.contact || !other.contact || w.body >= other.body - 0.32) continue
        const lift = other.body - 0.32 - w.body
        w.body += lift
        w.y += lift
        w.vy = Math.max(other.vy, w.vy)
        height += lift
        pitch += w.front * lift
        roll += w.side * lift
      }
    }
    car.contacts = contacts
    car.impact = Math.max(car.impact, Math.min(1, landing * 0.09))
    car.y = height / 4
    car.pitch = Math.atan2(pitch, 2 * C.wheelBase)
    car.roll = Math.atan2(roll, 2 * C.track)
  }
}
