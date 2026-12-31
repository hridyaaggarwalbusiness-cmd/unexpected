import { cameraClearance } from '../city/Network.js'
import { place, heading } from '../world/Path.js'
import * as T from 'three'
import { disaster as D, bridge, chase as K } from '../config.js'
const { damp, clamp, lerp } = T.MathUtils
export class Rig {
  mode = 0
  yaw = 0
  lag = 0
  clearance = 0
  side = 0
  lift = 0
  fov = K.baseFOV
  target = new T.Vector3()
  constructor(camera, road, fleet) {
    this.fleet = fleet
    this.cam = camera
    this.road = road
  }
  switch() {
    this.mode = (this.mode + 1) % 3
  }
  intro(car) {
    const cam = this.cam
    const narrow = cam.aspect < 1.2
    const a = narrow ? 0.74 : 0.54
    const radius = narrow ? Math.max(6.9, 3.5 / cam.aspect) : 7.2
    cam.position.set(car.x - Math.sin(a) * radius, car.y + 1.36, -car.s + Math.cos(a) * radius)
    const pan = narrow ? a : 0.344
    this.target.set(
      cam.position.x + Math.sin(pan) * 10,
      car.y + (narrow ? 1.7 : 1.26),
      cam.position.z - Math.cos(pan) * 10,
    )
    cam.lookAt(this.target)
    const horizontalFit = 2 * Math.atan((Math.tan(T.MathUtils.degToRad(21.5)) * 1.7778) / cam.aspect)
    cam.fov = narrow
      ? Math.min(89, 67 / cam.aspect)
      : T.MathUtils.clamp(T.MathUtils.radToDeg(horizontalFit), 38, 61)
    cam.updateProjectionMatrix()
  }
  update(c, dt) {
    const cam = this.cam
    const speed = clamp(Math.abs(c.speed) / 86, 0, 1)
    const acc = clamp(c.ax / 10, -1.25, 1)
    this.yaw = damp(this.yaw, clamp(c.yaw * 0.65 - c.slip * 0.32, -0.32, 0.32), K.rotationDamping, dt)
    this.lag = damp(this.lag, acc * K.accelerationLag, K.positionDamping, dt)
    this.side = damp(this.side, c.steer * K.steeringOffset + c.slip * 0.85, 8, dt)
    // Bring the chase camera over a trailing roof as traffic closes in.
    // The short rear view still sees that vehicle.
    let obstruction = 0
    if (c.city && this.mode !== 2) {
      const sin = Math.sin(c.yaw),
        cos = Math.cos(c.yaw)
      for (const v of this.fleet?.cars ?? []) {
        if (!v.active) continue
        const dx = c.x - v.x,
          ds = c.s - v.s
        const rear = dx * sin + ds * cos
        const wide = v.model === 'bus' || v.model === 'truck'
        if (rear < 1 || rear > 14 || Math.abs(dx * cos - ds * sin) > 2.4) continue
        const amount = (1 - T.MathUtils.smoothstep(rear, wide ? 9 : 7, 14)) * (wide ? 1.7 : 1)
        obstruction = Math.max(obstruction, amount)
      }
    }
    this.clearance = damp(this.clearance, obstruction, obstruction > this.clearance ? 19 : 5, dt)
    const road = this.road.elevation(c.s)
    this.lift = damp(this.lift, c.y - road, 11, dt)
    this.fov = damp(this.fov, lerp(K.baseFOV, K.maximumFOV, speed ** 1.32), 3.9, dt)
    const vibration = c.settle ? 0 : c.impact * Math.sin(c.s * 1.14)
    const feedback = speed ** 3 * (0.005 * Math.sin(c.s * 1.19) + 0.003 * Math.sin(c.s * 2.39))
    const low = this.mode === 1,
      hood = this.mode === 2
    const pitch = this.road.elevation(c.s + 4) - road
    const distance = hood
      ? -0.49
      : (low ? 5.36 : K.followDistance) + this.lag - 0.52 * speed + Math.max(0, this.lag) * 0.28
    const height = hood ? 1.09 : low ? 1.24 : K.followHeight
    const a = hood ? c.yaw : this.yaw
    const x = c.x - Math.sin(a) * distance - (hood ? 0 : this.side * 1.19)
    const z = -c.s + Math.cos(a) * distance
    const center = this.road.centerX(-z)
    cam.position.set(
      clamp(x, center - bridge.edge + 0.35, center + bridge.edge - 0.35),
      Math.max(
        this.road.elevation(-z) + 0.57,
        road + height + this.lift + feedback + vibration * 0.045 - distance * pitch * 0.25,
      ),
      z,
    )
    const ahead = K.lookAhead
    this.target.set(
      c.x + Math.sin(a) * ahead + (hood ? 0 : this.side * 1.16),
      road +
        (hood ? 0.63 : low ? 0.72 : 0.88) +
        pitch * ahead * 0.25 +
        this.lift * 0.56 +
        vibration * 0.026 +
        Math.min(0, acc) * 0.071,
      -c.s - ahead * Math.cos(a),
    )
    cam.lookAt(this.target)
    const fit = T.MathUtils.clamp(1.7778 / cam.aspect, 0.87, 1.53)
    cam.fov =
      T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(this.fov / 2)) * fit)) +
      (hood ? 12 : low ? 6 : 0)
    cam.updateProjectionMatrix()
  }
  world = new T.Vector3()
  up = new T.Vector3(0, 1, 0)
  rotation = new T.Quaternion()
  disaster(c, d, reduced) {
    this.direct(c, d, reduced)
    if (d.pursuit.active && d.cinema.real - d.cinema.notice > 0.05) this.street(c, d, reduced)
    const turn = heading(c.s)
    if (turn > 0) {
      const cam = this.cam
      place(this.world, c.x, c.y, c.s)
      cam.position.x -= c.x
      cam.position.y -= c.y
      cam.position.z += c.s
      this.rotation.setFromAxisAngle(this.up, turn)
      cam.position.applyQuaternion(this.rotation).add(this.world)
      cam.quaternion.premultiply(this.rotation)
    }
  }
  street(c, d, reduced) {
    const event = d.pursuit.events,
      cam = this.cam
    const age = d.cinema.notice < 0 ? 4 : d.cinema.real - d.cinema.notice
    const weight = T.MathUtils.smoothstep(age, 0.05, 0.85)
    const hood = this.mode === 2,
      low = this.mode === 1
    const a = c.yaw - (hood ? 0 : 0.57 * c.slip + 0.044 * c.steer)
    const sin = Math.sin(a),
      cos = Math.cos(a)
    const jolt = (reduced ? 0.1 : 1) * event.crash * Math.sin(58 * d.clock)
    const side = hood ? 0 : 0.25 * c.steer + event.pulse * 0.93 + jolt * 0.12
    const back = hood
      ? -0.49
      : (low ? 5.1 : 5.85) + this.lag + 0.63 * event.pulse ** 2 - 0.56 * this.clearance
    const lift = hood ? 1.08 : (low ? 1.36 : 2.09) + this.clearance * 1.37
    const pitch = (this.road.elevation(c.s + 4 * cos) - this.road.elevation(c.s)) * 0.25
    this.focus.set(
      c.x - sin * back - cos * side,
      c.y + lift - pitch * back + jolt * 0.074,
      -c.s + cos * back - sin * side,
    )
    if (!hood) {
      const over = cameraClearance(this.focus.x, -this.focus.z)
      if (over > 0) {
        const shift = clamp(over / Math.max(back, 1), 0, 0.6)
        this.focus.x += shift * (c.x - this.focus.x)
        this.focus.z += shift * (-c.s - this.focus.z)
        this.focus.y += shift * 1.45
      }
    }
    cam.position.lerp(this.focus, weight)
    this.target.lerp(
      this.focus.set(
        c.x + sin * 12,
        c.y + (hood ? 0.61 : (low ? 0.84 : 1.06) - this.clearance * 2.45) + 12 * pitch,
        -c.s - 12 * cos,
      ),
      weight,
    )
    cam.lookAt(this.target)
    const shot = event.camera.shot
    if (shot && !reduced) this.patrolShot(c, d.pursuit, shot)
  }
  patrolShot(c, p, shot) {
    const { kind, age, beat, target: v } = shot,
      cam = this.cam
    const toward = c.x > 0 ? -1 : 1
    const side = (v?.x ?? c.x) > 0 ? -1 : 1
    const compose = (x, s, y, subject, raise, mm, bias = 0, lead = 0) => {
      const ground = this.road.elevation(s)
      const height = this.road.elevation(subject.s) + (subject.lift || 0)
      // Keep the lens inside the rails. Lift over intervening traffic.
      x = clamp(x, -9.08, 9.08)
      for (const car of p.rig.bodies) {
        if (
          (car === p.d.game.car && subject === c) ||
          car === subject ||
          car.fixed ||
          Math.abs(s - subject.s) < 0.01
        )
          continue
        const u = (car.s - subject.s) / (s - subject.s)
        if (u < 0.2 || u > 1.35 || Math.abs(car.x - lerp(subject.x, x, u)) > 1.45) continue
        y = Math.max(y, (car.model === 'bus' || car.model === 'truck' ? 3.6 : 2.2) + (car.lift || 0))
      }
      this.orientation.copy(cam.quaternion)
      cam.position.set(x, ground + y, -s)
      cam.lookAt(subject.x + bias, height + raise, -subject.s - lead)
      const blend = T.MathUtils.smoothstep(age, shot.seconds - (shot.seconds > 1 ? 0.24 : 0.09), shot.seconds)
      if (blend > 0) {
        cam.position.lerp(this.focus.set(c.x, c.y + 2.7, -c.s + 6), blend)
        cam.position.y += Math.sin(Math.PI * blend) * 3.4
        cam.quaternion.slerp(this.orientation, blend)
      }
      cam.fov = lerp(
        T.MathUtils.radToDeg(2 * Math.atan(18 / (mm * Math.max(1.12, cam.aspect)))),
        cam.fov,
        blend,
      )
      cam.updateProjectionMatrix()
    }
    if (kind === 'wheel')
      return compose(c.x + toward * 1.74, c.s + 2.75, 0.45, c, 0.69, 27, toward * 1.46, -2)
    if (kind === 'lateral') return compose(c.x - toward * 7.9, c.s + 1.5 - 4 * age, 0.94, c, 0.69, 39)
    if (kind === 'aerial') return compose(c.x + toward * 12, c.s - 34, 28, c, 0.4, 25, 0, -12)
    if (kind === 'reveal') return compose(v.x + side * 4.55, v.s + 5.35 + age, 0.79, v, 0.8, 38)
    if (beat === 0) {
      const lead = clamp((v.vs || 0) * 0.085, 0, 6)
      return compose(v.x + side * 8.5, v.s + 9 + lead, 1.16, v, 1, 26, 0, lead * 0.62)
    }
    if (kind === 'blockade' && beat === 1)
      return compose(v.x + side * 8.8, v.s + 5.8, 0.73, v, 0.92, 28, 0, -0.24)
    if (beat === 4) {
      return compose(c.x + toward * 2.38, c.s + 10.08, 1.42, c, 1.16, 43, toward * 0.82, -2.8)
    }
    if (beat === 3)
      return compose(
        kind === 'jackknife' ? -side * 7.1 : v.x + side * 7.3,
        v.s - 6 + 2 * T.MathUtils.smoothstep(age, 3.1, 4),
        0.48,
        v,
        0.82,
        30,
      )
    if (beat === 2 && kind === 'jackknife')
      return compose(-side * 7.8, v.s - 9 + T.MathUtils.smoothstep(age, 1.65, 3.12), 0.35, v, 0.95, 29)
    if (beat === 2 && kind !== 'rockfall' && kind !== 'tunnel')
      return compose(
        v.x + side * 6.7,
        v.s + 7.7 - 3 * T.MathUtils.smoothstep(age, 1.65, 3.12),
        0.38,
        v,
        0.86,
        kind === 'pileup' ? 25 : 30,
      )
    if (kind === 'jackknife') return compose(-side * 8.15, v.s - 8.5, 0.71, v, 1.22, 30, side * 0.59, 1)
    if (kind === 'tunnel') return compose(v.x + side * 4.3, v.s - 7.4, 0.68, v, 0.79, 34)
    if (kind === 'pileup') return compose(v.x + side * 6, v.s - 8, 0.53, v, 1.16, 29)
    if (kind === 'rockfall') {
      const lateral = Math.sign(v.wz || 1)
      return compose(v.x + 6.3 * lateral, v.s - 6.8, 0.39, v, 0.78, 32)
    }
    if (beat === 1) return compose(v.x + side * 6.1, v.s + 7.4, 0.4, v, 0.91, 31)
    compose(v.x + side * 7.9, v.s - 4.7, 0.39, v, 0.91, 33)
  }
  direct(c, d, reduced) {
    const cam = this.cam
    const { smoothstep } = T.MathUtils
    if (this.mode === 2 && d.final) {
      // Retract the bonnet camera over the roof before the orbit. Blend
      // it back after the recovery without crossing through the cabin.
      const f =
        smoothstep(c.s, D.jumpStart - 390, D.jumpStart - 239) *
        (1 - smoothstep(d.cinema.notice < 0 ? 0 : d.cinema.real - d.cinema.notice, 0, 1.05))
      cam.position.z = lerp(cam.position.z, -c.s + K.followDistance - 0.5, f)
      cam.position.y = lerp(cam.position.y, c.y + K.followHeight, f) + 0.57 * Math.sin(Math.PI * f)
      this.target.y = lerp(this.target.y, c.y + 0.91, f)
      cam.lookAt(this.target)
      cam.fov -= 12 * f
      cam.updateProjectionMatrix()
    }
    // Crane out over the shipping channel while keeping the car and lane
    // vanishing point in the same field of view. No input is intercepted.
    const anticipation = d.horns ? smoothstep(d.clock - d.firstHorn, 0, 2.25) : 0
    const distance = D.supports[1] - c.s
    const pan =
      anticipation *
      smoothstep(c.s, 620, 846) *
      (1 - smoothstep(d.time, 1, 3.5)) *
      smoothstep(distance, 14, 85)
    if (pan > 0 && this.mode !== 2) {
      cam.position.x = lerp(cam.position.x, 18.6 + c.x * 0.25, pan)
      cam.position.y = lerp(cam.position.y, c.y + 16.7, pan)
      cam.position.z = lerp(cam.position.z, -c.s + 25.6, pan)
      this.target.set(c.x + 12.4, c.y + 2, -c.s - 15)
      this.target.x = lerp(c.x, this.target.x, pan)
      this.target.y = lerp(c.y + 0.9, this.target.y, pan)
      this.target.z = lerp(-c.s - 8.5, this.target.z, pan)
      cam.lookAt(this.target)
      cam.fov = lerp(cam.fov, cam.aspect > 1.4 ? 51 : 68, pan)
      cam.updateProjectionMatrix()
    }
    if (!d.active) return
    const t = d.time
    if (d.reason) {
      const elapsed = d.crossing.fallAge
      const f = smoothstep(elapsed, 0, 0.78)
      const side = d.crossing.direction
      cam.position.x = lerp(cam.position.x, c.x + side * 11.8, f)
      cam.position.y = lerp(cam.position.y, Math.max(5.1, c.y + 4.8 + 2.4 * smoothstep(c.y, 3, 44)), f)
      cam.position.z = lerp(cam.position.z, -c.s + 9.6, f)
      this.target.lerp(this.focus.set(c.x, Math.max(0.65, c.y + 0.42), -c.s), f)
      cam.lookAt(this.target)
      cam.fov = lerp(cam.fov, cam.aspect > 1 ? 51 : 72, f)
      cam.updateProjectionMatrix()
      return
    }
    const film = d.cinema
    const u = film.phase(d.game.clock.remainder)
    if (d.flight) {
      const k = smoothstep(u, 0, 1)
      const side = d.flight.side
      if (film.shot === 'JUMP_TAKEOFF') {
        this.track(c, side, 1.02 * k, 0.56, 11.85, k, 49)
        cam.position.y += 0.064 * Math.sin(u * 18) * Math.exp(-4 * u) * (reduced ? 0.2 : 1)
      } else if (film.shot === 'JUMP_SIDE_TRACK') {
        this.track(c, side, 1.02 + 0.29 * k, 0.56 - 0.085 * Math.sin(u * Math.PI), 11.85 + 1.18 * k, 1, 49)
      } else if (film.shot === 'JUMP_REVERSE_REVEAL') {
        // Look just past the nose on the same side of the action axis.
        this.track(
          c,
          side,
          2.71 + 0.068 * k,
          2.36 + 0.79 * k,
          10.8 + 1.18 * k,
          1,
          43,
          side * 1.61,
          0.57 + 0.25 * k,
        )
        cam.rotateZ((reduced ? 0.002 : 0.012) * Math.cos(u * 24) * Math.exp(-5 * u))
      } else {
        this.track(c, side, 0.25 * (1 - k), 1.19, 7.7, 1 - k, 40)
      }
      return
    }
    if (d.won) {
      const t = d.coast
      const bounce = d.crossing.landingForce * Math.sin(Math.min(Math.PI, t * 12)) * Math.exp(-6 * t)
      cam.position.y -= bounce * (reduced ? 0.012 : 0.078)
      if (film.shot === 'DRIFT_TRACKING') {
        const f = film.progress
        const angle = 2.82 - 0.47 * smoothstep(f, 0, 1)
        // The camera follows the outer curb, inside the barrier.
        const radius = Math.min(11.1, (8.7 - c.x) / Math.sin(angle))
        this.track(c, 1, angle, 0.68 + 0.43 * Math.sin(f * Math.PI), radius, 1, 43, -0.31)
      } else if (film.shot === 'CHASE_RETURN') {
        const k = 1 - smoothstep(u, 0, 1)
        this.track(c, 1, 0.126 * k, 1.6, 7.1, k, 37)
      }
      return
    }
    const shock = d.structure.shockTime < 0 ? -1 : t - d.structure.shockTime
    const intensity = reduced ? 0.14 : 1
    const hit = t < 0.17 ? (1 - t / 0.17) ** 2 : 0
    const rumble = 1 - smoothstep(d.distanceToCollapse, 0, 170)
    const shake = (age) =>
      age >= 0 && age < 2.2
        ? Math.exp(-age * 4.7) * Math.sin(age * 38) + 0.28 * Math.exp(-age * 1.9) * Math.sin(age * 14)
        : 0
    const pulse = intensity * (1.24 * shake(t) + 0.92 * shake(shock) + 0.21 * rumble * Math.sin(18 * t))
    const distanceGain = clamp((D.supports[1] + cam.position.z) / 162, 0.55, 1.14)
    cam.position.x += clamp(-0.18 * intensity * hit + 0.092 * pulse, -0.18, 0.18) * distanceGain
    cam.position.y += D.maximumVerticalOffset * clamp(pulse, -1, 1)
    cam.rotateX((hit * 0.014 * intensity + 0.009 * pulse) * distanceGain)
    cam.rotateZ(
      T.MathUtils.degToRad(D.maximumCameraRoll) * clamp(-0.7 * hit * intensity + pulse * 0.68, -1, 1),
    )
    if ((this.mode !== 2 || d.final) && !d.won && c.y > this.road.elevation(c.s) - 1.25) {
      let view = 0
      for (const gap of d.structure.partial) {
        const offset = c.s - gap.s
        view = Math.max(view, smoothstep(offset, -140, -18) * (1 - smoothstep(offset, 24, gap.length + 48)))
      }
      view = Math.max(view, smoothstep(c.s, 2820, 2990) * (1 - smoothstep(c.s, 3018, 3079)) * 2.35)
      if (view > 0) {
        cam.position.y += (d.final ? 3.25 : 2.25) * view
        cam.position.z += (d.final ? 3.27 : 3.32) * view
        if (d.final) this.target.z -= 3.4 * view
        cam.lookAt(this.target)
      }
    }
  }
  focus = new T.Vector3()
  orientation = new T.Quaternion()
  track(c, side, a, height, radius, f, mm, bias = 0, raise = 0) {
    const cam = this.cam
    this.orientation.copy(cam.quaternion)
    const distance = radius
    // Blend the radius before orbiting so the lens never cuts through
    // the bodywork on a large change of bearing.
    const r = lerp(
      Math.hypot(cam.position.x - c.x, cam.position.z + c.s),
      distance,
      cam.aspect < 1 ? 1 - (1 - f) ** 4 : f,
    )
    const start = Math.atan2(cam.position.x - c.x, cam.position.z + c.s)
    const angle = start * (1 - f) + a * side
    cam.position.x = c.x + r * Math.sin(angle)
    cam.position.z = -c.s + r * Math.cos(angle)
    cam.position.y = lerp(cam.position.y, c.y + height, f)
    cam.lookAt(c.x + bias, c.y + 0.66 + raise, -c.s)
    cam.quaternion.slerp(this.orientation, (1 - f) ** (cam.aspect < 1 ? 12 : 5))
    // Full-frame horizontal gate (36 mm) converted to Three's vertical FOV.
    const lens = T.MathUtils.radToDeg(2 * Math.atan(18 / (mm * cam.aspect)))
    cam.fov = lerp(cam.fov, lens, f)
    cam.updateProjectionMatrix()
  }
  reset() {
    this.yaw = this.lag = this.side = this.lift = this.clearance = 0
    this.fov = K.baseFOV
  }
}
