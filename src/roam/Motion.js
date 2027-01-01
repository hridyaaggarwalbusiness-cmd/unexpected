import { car as C } from '../config.js'
import { pedestrianContacts } from '../city/Impacts.js'
import { models } from '../vehicle/FleetModels.js'
import { Contacts } from './Contact.js'
import { Quaternion, Vector3, MathUtils as M } from 'three'
import { clamp, delta } from '../city/Network.js'
import { curvature } from '../world/Path.js'
import { waterHeight, getWaterVelocity } from '../city/Marina.js'
import { move, offset, distance, surfaces, pier } from './Terrain.js'

export const specs = {
  aurex: ['Aurex V12', 0, 1, 1, 1],
  hatch: ['Pico · Hatch', 850, 0.69, 0.94, 0.91],
  sedan: ['Ligure · Luxury', 1650, 0.84, 0.91, 1.02],
  suv: ['Alto · SUV', 2050, 0.78, 0.81, 0.86],
  sport: ['Veloce · Sport', 2650, 1.08, 1.06, 1.09],
  performance: ['Veloce R', 3900, 1.22, 1.12, 1.15],
}
export function overlaps(v, x, s, r) {
  const dx = x - v.x,
    ds = s - v.s,
    a = Math.cos(v.yaw),
    b = Math.sin(v.yaw)
  const [l, width] = models[v.model] || models.sport
  return Math.abs(dx * a - ds * b) < r + width && Math.abs(dx * b + ds * a) < r + l
}
export class Drive {
  contacts = new Contacts()
  constructor(world) {
    this.world = world
  }
  prepare(c, dt) {
    const w = this.world,
      v = w.vehicle
    const [, , power, grip, brakes] = specs[v.key || v.model]
    let engine = 0,
      traction = 0,
      resistance = 0,
      slope = 0
    for (const wheel of c.suspension.wheels) {
      const [e, g, l] = surfaces[wheel.kind || 'asphalt']
      engine += e / 4
      traction += g / 4
      resistance += l / 4
      if (wheel.ny > 0.78) slope -= (wheel.nx * Math.sin(c.yaw) + wheel.ns * Math.cos(c.yaw)) * 2.45
    }
    const deep = w.land.getWaterDepth(c.x, c.s, w.time)
    this.power =
      engine * power * (v.mods?.tune ? 1.08 : 1) * (1 - clamp(deep, 0, 1)) * (1 - 0.32 * (v.damage || 0))
    this.slope = Math.abs(c.speed) > 0.1 || c.throttle > 0.1 ? slope : 0
    this.grip = Math.max(0.08, traction * grip * (1 - M.smoothstep(deep, 0, 1.4)))
    this.brake = traction * brakes
    this.skid = Math.max(0, 1 - this.grip) * 0.27
    this.loss = resistance + Math.min(1.8, deep) * (1 + Math.abs(c.speed) * 0.53)
    if (deep > 1) c.speed *= Math.exp(-dt * 1.08)
    c.terrain = this
  }
  advance(c, dt) {
    const w = this.world
    this.contacts.advance(w, c, dt)
    // Roll at the projected post-contact travel speed, including reverse.
    c.spin +=
      (dt * (c.vx * Math.sin(c.yaw) + c.vs * Math.cos(c.yaw))) /
      (models[w.vehicle.model]?.[4] ?? C.wheelRadius)
    pedestrianContacts(w, c, w.vehicle)
    c.suspension.sample(w.land, c, dt)
    const v = w.vehicle
    const depth = w.land.getWaterDepth(c.x, c.s, w.time)
    // Apply buoyancy to the sprung corners, preserving relative velocity.
    // Do not snap the chassis onto a moving height constraint.
    if (depth > 0.38) {
      const wet = M.smoothstep(depth, 0.38, 1.52)
      if (!v.wet && depth > 0.65) {
        w.splash(Math.min(2.5, 0.5 + Math.abs(c.speed) * 0.085))
        v.wet = true
      }
      if (depth > 1) v.flood = Math.min(1, (v.flood || 0) + dt * 0.18)
      const sea = waterHeight(c.x, c.s, w.time)
      const target = sea - 0.38 - (v.flood || 0) * 4.2
      const buoyancy = clamp((target - c.y) * 23 + 9.81, 0, 32) * wet
      for (const wheel of c.suspension.wheels) {
        if (wheel.contact) continue
        const lift = clamp(buoyancy - wheel.vy * 5.8 * wet, -20, 42) * dt
        wheel.vy += lift
        wheel.body += lift * dt
        wheel.y += lift * dt
        c.y += lift * dt * 0.25
      }
      c.pitch = M.lerp(c.pitch, -0.24, wet * (v.flood || 0))
      c.roll = M.lerp(c.roll, 0.11, wet * (v.flood || 0))
    } else v.wet = false
    Object.assign(v, {
      x: c.x,
      s: c.s,
      y: c.y,
      yaw: c.yaw,
      roll: c.roll,
      pitch: c.pitch,
      spin: c.spin,
      steer: c.wheelAngle,
      braking: c.brake > 0.15,
      indicator: Math.abs(c.steer) > 0.5 ? Math.sign(c.steer) : 0,
    })
  }
}
const up = new Vector3(0, 1, 0)
export class Walker {
  orbit = new Quaternion()
  facing = new Quaternion()
  follow(w, dt) {
    if (w.aim || w.time < w.manual || this.pace < 0.32) return
    // Yaw only. Neither animated joints nor surface normals affect the horizon.
    const error = delta(w.c.yaw - w.orbit)
    this.orbit.setFromAxisAngle(up, w.orbit)
    this.facing.setFromAxisAngle(up, w.orbit + error)
    this.orbit.slerp(
      this.facing,
      Math.min(1 - Math.exp(-4.9 * dt), (4.1 * dt) / Math.max(0.001, Math.abs(error))),
    )
    w.orbit += delta(2 * Math.atan2(this.orbit.y, this.orbit.w) - w.orbit)
    w.tilt = M.damp(w.tilt ?? 0.17, 0.17, 3, dt)
  }
  stamina = 100
  distance = 0
  blend = 0
  vy = 0
  grounded = true
  wet = 0
  step(w, dt) {
    const { c, input, land } = w
    const forward = +input.gas - +input.brake,
      right = input.turn
    if (this.stamina <= 1) this.tired = true
    if (this.stamina > 16) this.tired = false
    const fast =
      (input.held.has('ShiftLeft') || input.held.has('ShiftRight')) &&
      !this.tired &&
      !input.held.has('KeyC') &&
      !w.aim
    const moving = !!(forward || right),
      swimming = w.mode === 'SWIMMING'
    // Latch the movement frame until the input changes. Auto-follow must
    // never feed a held strafe or reverse back into its own desired heading.
    const bearing = Math.atan2(right, forward)
    if (!moving || !this.moving || this.frame === undefined || this.mouse !== w.mouse || w.aim)
      this.frame = w.orbit
    else if (bearing !== this.bearing && Math.abs(delta(bearing - this.bearing)) < Math.PI - 0.01)
      this.frame = w.orbit
    this.moving = moving
    this.bearing = bearing
    this.mouse = w.mouse
    const angle = this.frame + bearing
    const error = delta((w.aim ? w.orbit : angle) - c.yaw)
    this.turn = moving || w.aim ? clamp(13 * error, -9, 9) : 0
    c.yaw += dt * this.turn
    const pace = swimming ? (fast ? 4 : 2.1) : w.aim || input.held.has('KeyC') ? 1.82 : fast ? 6.85 : 4.05
    const turning = w.aim ? 1 : 1 - 0.69 * M.smoothstep(Math.abs(error), 0.8, 2.6)
    const target = moving ? pace * turning * (this.wading ? 0.69 : 1) : 0
    const accel = this.grounded || swimming ? (moving ? 10 : 14) : 3
    c.speed = M.damp(c.speed, target, accel, dt)
    this.stamina = clamp(this.stamina + dt * (moving && fast ? -6 : 3), 0, 100)
    this.direction ??= c.yaw
    if (moving)
      this.direction += clamp(
        delta(angle - this.direction) * (1 - Math.exp(-(this.grounded ? 17 : 8) * dt)),
        -11 * dt,
        11 * dt,
      )
    const dir = this.direction,
      heading = c.yaw
    const x = c.x,
      s = c.s
    for (const axis of [0, 1]) {
      const test = { x: c.x, s: c.s, yaw: c.yaw }
      move(test, axis ? 0 : Math.sin(dir) * c.speed * dt, axis ? Math.cos(dir) * c.speed * dt : 0)
      if (w.blocked(test.x, test.s, 0.31, null, false, c.y)) continue
      const y = land.getRoadHeight(test.x, -test.s)
      if (
        y > c.y + 0.37 &&
        !(swimming && (pier(test.x, test.s) || y <= waterHeight(test.x, test.s, w.time) + 0.15))
      )
        continue
      Object.assign(c, test)
    }
    this.frame += c.yaw - heading
    this.direction += c.yaw - heading
    w.orbit += c.yaw - heading
    c.vx = (c.x - x) / dt
    c.vs = ((c.s - s) * (1 + curvature(s) * x)) / dt
    const step = Math.hypot(c.vx, c.vs) * dt
    this.distance += step
    this.pace = M.damp(this.pace || 0, step / dt, 13, dt)
    this.follow(w, dt)
    const jog = M.smoothstep(this.pace, 1.9, 3.8),
      sprint = M.smoothstep(this.pace, 4.1, 6.85)
    this.stride = 1.46 + 1.09 * jog + 1.05 * sprint
    this.stance = 0.54 - 0.2 * jog - 0.104 * sprint
    this.phase = ((this.phase || 0) + step / this.stride) % 1
    this.blend = M.damp(this.blend, Math.min(1, step / dt), 12, dt)
    const ground = land.sample(c.x, c.s)
    const sea = waterHeight(c.x, c.s, w.time)
    const depth = sea - ground.height
    this.wading = depth > (this.wading ? 0.075 : 0.17) && depth < (swimming ? 0.87 : 1.28)
    if (depth > (swimming ? 0.87 : 1.28) && c.y < sea + 0.32) {
      if (!swimming) w.splash(clamp(-this.vy * 0.25, 0.7, 2.6))
      w.aim = w.equipped = false
      w.mode = 'SWIMMING'
      this.vy = 0
      this.grounded = false
      this.wet = 12
      c.y = M.damp(c.y, sea - 1.32, 6, dt)
    } else {
      w.mode = 'ON_FOOT'
      this.wet = Math.max(0, this.wet - dt)
      this.vy -= 15 * dt
      c.y += this.vy * dt
      this.grounded = c.y <= ground.height
      if (this.grounded) {
        if (this.vy < -3) this.landed = w.time
        c.y = ground.height
        this.vy = 0
      }
      if (this.distance > (this.nextFoot || 0) && this.grounded) {
        this.nextFoot = this.distance + this.stride * 0.5
        w.p.sound?.(
          ground.kind === 'grass' ? 'scrape' : 'ground',
          ground.kind === 'pavement' ? 0.085 : 0.052,
          c.x,
          c.s,
        )
        if (depth > 0.03) this.wet = 6
      }
    }
  }
}
export class Watercraft {
  flow = new Vector3()
  clear(w, b, c, t, L, B, ski) {
    const sin = Math.sin(c.yaw),
      cos = Math.cos(c.yaw)
    for (const j of [-1, 0, 1])
      for (const k of [-1, 1]) {
        const x = c.x + k * B * cos + j * L * sin,
          s = c.s + j * L * cos - k * B * sin
        if (w.land.outside(x, s) || w.land.getWaterDepth(x, s, t) < (ski ? 0.39 : 0.69)) return false
        for (const other of w.kit.boats) {
          if (other === b || Math.abs(other.x - x) > 9 || Math.abs(other.s - s) > 9) continue
          const a = other.yaw || 0,
            dx = x - other.x,
            ds = s - other.s
          const width = other.mesh.scale.x
          if (
            Math.abs(dx * Math.cos(a) - ds * Math.sin(a)) < width * 1.68 &&
            Math.abs(dx * Math.sin(a) + ds * Math.cos(a)) < width * 4.95
          )
            return false
        }
      }
    return true
  }
  step(w, dt) {
    const { c, input, boat: b, time: t, land } = w
    const ski = b.type === 'jet-ski',
      L = ski ? 1.37 : 3.92,
      B = ski ? 0.48 : 1.25
    const thrust = +input.gas - 0.64 * input.brake
    const v = c.speed
    c.speed += ((ski ? 10 : 6.4) * thrust - v * (0.24 + 0.012 * Math.abs(v) + (input.handbrake ? 1 : 0))) * dt
    const turn = input.turn * (ski ? 1.94 : 0.89) * clamp(v / 3, -1, 1)
    c.yawRate = M.damp(c.yawRate, turn, 5, dt)
    const old = { x: c.x, s: c.s, yaw: c.yaw }
    c.yaw += dt * c.yawRate
    c.vx = Math.sin(c.yaw) * c.speed
    c.vs = Math.cos(c.yaw) * c.speed
    move(c, c.vx * dt, c.vs * dt)
    if (!this.clear(w, b, c, t, L, B, ski)) {
      Object.assign(c, old)
      c.speed = c.vx = c.vs = 0
      // Allow a pinned stern to pivot without moving deeper into the dock.
      c.yaw += input.turn * dt * (ski ? 1.25 : 0.52)
      if (!this.clear(w, b, c, t, L, B, ski)) c.yaw = old.yaw
      b.stuck = (b.stuck || 0) + dt
    } else b.stuck = 0
    let heave = 0,
      pitch = 0,
      roll = 0
    for (const k of [-1, 1])
      for (const j of [-1, 1]) {
        const pt = offset(c, k * B, j * L)
        const y = waterHeight(pt.x, pt.s, t),
          flow = getWaterVelocity(pt.x, pt.s, t, this.flow)
        const immersion = y - c.y + 0.29 + Math.abs(v) * 0.009 - c.pitch * j * L - c.roll * k * B
        const relative = b.vy + b.dp * j * L + b.dr * k * B - flow.y
        const force = immersion < 0 ? 0 : clamp(immersion * 34 - relative * 5.4, 0, 32)
        heave += force / 4
        pitch += (force * j) / 4
        roll += (force * k) / 4
      }
    if (ski && v > 13 && b.vy > 0.27 && c.pitch > 0.045 && heave < 9 && t > (b.jumpUntil || 0)) {
      b.vy += Math.min(1.45, v * 0.072)
      b.jumpUntil = t + 1.35
    }
    if (heave > 1 && b.air && b.vy < -1.2) w.splash(Math.min(2, -b.vy * 0.55))
    b.air = heave < 1
    b.vy += (heave - 9.81) * dt
    c.y += b.vy * dt
    b.dp += (pitch / L - 4 * b.dp + 0.043 * Math.abs(v)) * dt
    b.dr += (roll / B - 3 * b.dr - (ski ? 6 : 3) * turn) * dt
    c.pitch = clamp(c.pitch + b.dp * dt, -0.38, 0.38)
    c.roll = clamp(c.roll + b.dr * dt, -0.49, 0.49)
    c.rpm = 950 + Math.abs(v) * 265
    c.throttle = +input.gas
    Object.assign(b, { x: c.x, s: c.s, y: c.y, yaw: c.yaw, roll: c.roll, pitch: c.pitch, controlled: true })
  }
}
