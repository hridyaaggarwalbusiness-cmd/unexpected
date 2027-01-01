import { waterHeight } from '../city/Marina.js'
import { delta, TUNNEL, PORTAL } from '../city/Network.js'
import { CameraArm } from './CameraArm.js'
import { place, heading } from '../world/Path.js'
import * as T from 'three'
import { disaster as D, bridge, chase as K } from '../config.js'
const { damp, clamp, lerp } = T.MathUtils
export class Rig {
  mode = 0
  yaw = 0
  anchor = new CameraArm()
  grade = 0
  side = 0
  lift = K.followHeight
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
    this.dt = dt
    const cam = this.cam
    const speed = clamp(Math.abs(c.speed) / 86, 0, 1)
    const hood = this.mode === 2,
      low = this.mode === 1
    const road = this.road.elevation(c.s)
    const anchor = this.anchor
    anchor.follow(c, dt * (this.roam?.d.scale ?? 1), c.city ? 0 : c.y - road)
    const a = c.city ? c.yaw - 0.7 * c.slip : clamp(c.yaw * 0.65 - c.slip * 0.32, -0.32, 0.32)
    this.yaw += delta(a - this.yaw) * (1 - Math.exp(-K.rotationDamping * dt))
    const sin = Math.sin(hood ? c.yaw : this.yaw),
      cos = Math.cos(hood ? c.yaw : this.yaw)
    this.side = damp(this.side, hood ? 0 : c.steer * K.steeringOffset, 7, dt)
    this.fov = damp(this.fov, lerp(K.baseFOV, K.maximumFOV, speed ** 1.32), 3.9, dt)
    const slope = (this.road.elevation(c.s + 6) - this.road.elevation(c.s - 6)) / 12
    this.grade = damp(this.grade, slope * cos, 7, dt)
    const distance = hood ? -0.49 : low ? 5.36 : K.followDistance
    // A steady, roof-clearing line of sight. No distance or pitch response
    // to the presence of a follower in the adjacent lane.
    const height = hood ? 1.09 : low ? 1.38 : c.city ? 2.52 : K.followHeight
    this.lift = damp(this.lift, height, 9, dt)
    const base = road + anchor.height
    const x = anchor.x - sin * distance - cos * this.side
    const z = -anchor.s + cos * distance - sin * this.side
    cam.position.set(
      c.city ? x : clamp(x, -bridge.edge + 0.35, bridge.edge - 0.35),
      Math.max(this.road.elevation(-z) + 0.57, base + this.lift - distance * this.grade),
      z,
    )
    const ahead = K.lookAhead
    this.target.set(
      anchor.x + sin * ahead,
      base + (hood ? 0.63 : low ? 0.72 : 0.88) + this.grade * ahead,
      -anchor.s - ahead * cos,
    )
    if (c.city && !hood && this.roam) {
      const y = base + (low ? 1.36 : 2.14)
      const dx = x - anchor.x,
        ds = -z - anchor.s,
        dy = cam.position.y - y
      const u = anchor.cast(this.roam, anchor.x, anchor.s, y, dx, ds, dy, dt)
      cam.position.set(anchor.x + dx * u, y + dy * u, -anchor.s - ds * u)
    }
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
    const shot = d.pursuit.events.camera.shot
    if (shot && !reduced) this.patrolShot(c, d.pursuit, shot)
  }
  patrolShot(c, p, shot) {
    const { age, beat, target: v, side } = shot,
      cam = this.cam
    // Entry and exit stay on the playable side of the car. Matched cuts
    // across the action axis avoid interpolating through the wreck.
    const shoulder = beat === 0 || beat === 4
    const reveal = beat === 3
    const weight =
      beat === 0
        ? T.MathUtils.smoothstep(age, 0, 0.42)
        : beat === 4
          ? 1 - T.MathUtils.smoothstep(age, 4.12, shot.seconds)
          : 1
    const subject = shoulder ? c : v
    const tunnel = subject.s >= TUNNEL && subject.s < PORTAL
    const lift = subject.lift || 0
    const h = this.road.elevation(subject.s)
    // Keep the lens on the exposed side of the folded trailer. A long
    // reverse angle from in front looks straight into the cargo box.
    const truck = shot.kind === 'jackknife' && !shoulder
    const x = clamp(
      subject.x + side * (shoulder ? 3.25 : truck ? (reveal ? 10.5 : 5.6) : reveal ? 5.7 : 8.6),
      -8.35,
      8.35,
    )
    const s =
      subject.s +
      (shoulder ? -8 : reveal ? (truck ? 0.55 : 11) : -9 + 2 * T.MathUtils.smoothstep(age, 0.52, 2.8))
    const aim = h + (shoulder ? 1 : 0.95 + lift)
    let y =
      this.road.elevation(s) +
      (shoulder ? 3.75 : reveal ? 3.9 : shot.kind === 'blockade' ? 4.65 : 2.6 + lift * 0.36)
    // Sweep the full sightline, including the lens, against crash actors.
    for (const body of p.rig.bodies) {
      if (body === subject || (shoulder && body === p.d.game.car)) continue
      const dx = x - subject.x,
        ds = s - subject.s
      const u = clamp(((body.x - subject.x) * dx + (body.s - subject.s) * ds) / (dx * dx + ds * ds), 0.2, 1)
      const gap = Math.hypot(body.x - subject.x - dx * u, body.s - subject.s - ds * u)
      if (gap > (body.l || 2.5) + 0.32) continue
      const top =
        body.kind === 'rock'
          ? body.y + body.w
          : (body.lift || 0) +
            (body.kind === 'trailer' || body.kind === 'truck' || body.model === 'bus' ? 4.1 : 2.2)
      if (top < 7) y = Math.max(y, h + top + 0.45)
    }
    shot.eyeHeight = Math.max(y - h, damp(shot.eyeHeight ?? 0, y - h, 4, this.dt))
    y = h + Math.min(tunnel ? 4.7 : 6.6, shot.eyeHeight)
    this.orientation.copy(cam.quaternion)
    this.focus.copy(cam.position)
    place(cam.position, x, y, s)
    cam.lookAt(place(this.world, subject.x, aim, subject.s + (shoulder ? 3.5 : 0)))
    cam.position.lerp(this.focus, 1 - weight)
    cam.quaternion.slerp(this.orientation, 1 - weight)
    cam.fov = lerp(cam.fov, clamp(52 / Math.min(1.23, cam.aspect), 42, 82), weight)
    cam.updateProjectionMatrix()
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
    const intensity = reduced ? 0 : 0.4
    const hit = t < 0.17 ? (1 - t / 0.17) ** 2 : 0
    const shake = (age) =>
      age >= 0 && age < 0.62
        ? Math.exp(-age * 4.7) * Math.sin(age * 38) + 0.28 * Math.exp(-age * 1.9) * Math.sin(age * 14)
        : 0
    const pulse = intensity * (1.24 * shake(t) + 0.92 * shake(shock))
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
  explore(view, pos, dt, sit) {
    const w = this.roam,
      cam = this.cam,
      anchor = this.anchor
    const fitting = !!w.panel?.fitting && !w.vehicle && !w.boat
    const preview = w.panel?.preview
    const vehicle = !!w.vehicle || !!w.boat
    const scenic = w.scenic > w.time || !!w.wanted?.defeat
    if (preview) pos = preview
    const yaw = fitting
      ? pos.yaw + Math.PI + 0.28
      : preview
        ? preview.yaw + 2.45 + 0.18 * Math.sin(w.time)
        : w.wanted?.defeat
          ? w.orbit + 0.35 * (2.8 - w.wanted.defeat + w.time)
          : scenic
            ? w.time * 0.34
            : w.orbit
    const tilt = fitting
      ? 0.05
      : preview
        ? 0.22
        : scenic
          ? 0.28
          : w.tilt - 0.16 * view.driver.aim - (w.wanted?.kick || 0)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const boat = w.boat ?? w.transition?.boat
    const roof = boat?.type === 'speedboat' ? 2.36 : boat ? 1.48 : 1.34
    const height = preview
      ? 0.76
      : scenic
        ? 2.6
        : lerp(1.17 + 0.29 * view.driver.aim + 0.49 * view.driver.swim, roof, sit)
    const base = pos.y + height
    const ride = (w.boat ?? w.transition?.boat)?.type === 'speedboat' ? 11 : 7.45
    const range = fitting
      ? 2.65
      : preview
        ? 5.4
        : w.wanted?.defeat
          ? 4.8
          : scenic
            ? 13
            : lerp(3.5 - view.driver.aim * 1.75, ride, sit)
    let side = fitting ? 0.79 : preview ? 1.2 : (0.38 + 0.21 * view.driver.aim) * (1 - sit)
    const foot = !vehicle && !w.transition && !preview
    const mount = preview || w.vehicle || w.boat || w.transition?.v || w.transition?.boat
    const skipped = this.lastModeTime === undefined || Math.abs(w.time - this.lastModeTime) > 0.24
    this.lastModeTime = w.time
    if (skipped || preview !== this.preview) {
      anchor.reset()
      this.preview = preview
    }
    anchor.follow(pos, w.panel.open && !fitting ? 0 : dt, base)
    const x = anchor.x,
      s = anchor.s,
      y = Math.max(anchor.height, waterHeight(x, s, w.time) + 0.29)
    if (foot && !scenic && !fitting) {
      const slope = Math.tan(tilt) * range + 0.12 * (1 - view.driver.aim)
      const clearance = (k) =>
        anchor.probe(w, x, s, y, -range * sin + cos * side * k, -range * cos - sin * side * k, slope, null)
      const right = clearance(1)
      if (right < range - 0.24 || anchor.preferred < 0) {
        const left = clearance(-1)
        if (right + 0.32 < left) anchor.preferred = -1
        if (left + 0.32 < right || (right > range - 0.08 && !w.aim)) anchor.preferred = 1
      }
      anchor.side = damp(anchor.side, anchor.preferred, 14, dt)
      side *= anchor.side
    } else if (w.transition?.v) side = w.transition.side * 0.83 * (1 - sit)
    const dx = -range * sin + cos * side,
      ds = -range * cos - sin * side
    const dy = Math.max(
      w.land.getRoadHeight(x + dx, -s - ds) + 0.32 - y,
      waterHeight(x + dx, s + ds, w.time) + 0.26 - y,
      Math.tan(tilt) * range + lerp(0.12 * (1 - view.driver.aim), 0.56, sit),
    )
    let rise = Math.min(dy, w.inside ? 1.45 : s > TUNNEL && s < PORTAL ? 4.2 : 12)
    if (!preview && !w.inside && !w.aim) {
      const safe = anchor.probe(w, x, s, y, dx, ds, rise, mount)
      const high = rise + 1.65
      const canLift = safe < range * 0.72 && anchor.probe(w, x, s, y, dx, ds, high, mount) > safe + 1
      this.clearance = damp(this.clearance || 0, canLift ? 1.65 : 0, canLift ? 18 : 5, dt)
      rise += this.clearance
    } else this.clearance = 0
    const u = anchor.cast(w, x, s, y, dx, ds, rise, dt, mount)
    view.person.visible = !foot || anchor.arm > 0.19
    view.driver.visibility.value = foot ? T.MathUtils.smoothstep(anchor.arm, 0.19, 0.87) : 1
    place(cam.position, x + dx * u, y + rise * u, s + ds * u)
    const ahead = 2.15 * sit + (1 - sit) * Math.min(0.82, (w.walker.pace || 0) * 0.14) * (1 - view.driver.aim)
    place(this.target, x + sin * ahead + cos * side * u, y, s + cos * ahead - sin * side * u)
    cam.lookAt(this.target)
    cam.fov = damp(
      cam.fov,
      w.aim ? 44 : preview ? 50 : lerp(56, 59 + Math.min(9, Math.abs(pos.speed || 0) * 0.135), sit),
      10,
      dt,
    )
    cam.updateProjectionMatrix()
  }
  reset() {
    this.yaw = this.grade = this.side = 0
    this.lastModeTime = undefined
    this.anchor.reset()
    this.lift = K.followHeight
    this.fov = K.baseFOV
  }
}
