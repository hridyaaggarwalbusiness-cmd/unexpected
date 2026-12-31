import { MathUtils as M } from 'three'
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
  return Math.abs(dx * a - ds * b) < r + 1 && Math.abs(dx * b + ds * a) < r + (v.model === 'bus' ? 4.6 : 2.27)
}
export class Drive {
  constructor(world) {
    this.world = world
  }
  prepare(c, dt) {
    this.yaw = c.yaw
    this.travelYaw = c.travelYaw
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
    const { x, s } = c
    move(c, c.vx * dt, c.vs * dt)
    let hit
    for (const k of [-1.35, 0, 1.35]) {
      const p = offset(c, 0, k)
      hit = w.blocked(p.x, p.s, 0.94, w.vehicle, true)
      if (hit) break
    }
    if (hit) {
      c.crash = Math.min(1, Math.abs(c.speed) / 19)
      c.impact = Math.max(c.impact, c.crash)
      Object.assign(c, {
        x,
        s,
        yaw: this.yaw,
        travelYaw: this.travelYaw,
        slip: 0,
        speed: -c.speed * 0.12,
        vx: 0,
        vs: 0,
        yawRate: 0,
      })
      if (c.crash > 0.1) w.collision(c.crash)
    }
    c.suspension.sample(w.land, c, dt)
    const v = w.vehicle
    const depth = w.land.getWaterDepth(c.x, c.s, w.time)
    if (depth > 1) {
      v.flood = Math.min(1, (v.flood || 0) + dt * 0.17)
      const target = waterHeight(c.x, c.s, w.time) - 0.35 - v.flood * 4.4
      if (c.y < target) {
        const lift = target - c.y
        for (const wheel of c.suspension.wheels) {
          wheel.body += lift
          wheel.y += lift
          wheel.vy = Math.max(-0.68, wheel.vy)
        }
        c.y += lift
      }
      c.pitch = M.damp(c.pitch, -0.27, 4, dt)
      c.roll = M.damp(c.roll, 0.14, 4, dt)
    }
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
export class Walker {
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
    const fast = (input.held.has('ShiftLeft') || input.held.has('ShiftRight')) && this.stamina > 1
    const moving = !!(forward || right),
      swimming = w.mode === 'SWIMMING'
    const angle = w.orbit + Math.atan2(right, forward)
    this.moveAge = moving ? (this.moveAge || 0) + dt : 0
    this.turn = moving || w.aim ? clamp(10 * delta((w.aim ? w.orbit : angle) - c.yaw), -8, 8) : 0
    c.yaw += dt * this.turn
    const target = !moving
      ? 0
      : swimming
        ? fast
          ? 4
          : 2.1
        : w.aim
          ? 1.65
          : fast
            ? 6.25
            : 1.67 + 1.64 * M.smoothstep(this.moveAge, 1.4, 2.1)
    const accel = this.grounded || swimming ? (moving ? 9 : 13) : 3
    c.speed = M.damp(c.speed, target, accel, dt)
    this.stamina = clamp(this.stamina + dt * (moving && fast ? -6 : 3), 0, 100)
    this.direction ??= c.yaw
    if (moving) this.direction += delta(angle - this.direction) * Math.min(1, dt * (this.grounded ? 16 : 6))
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
    this.direction += c.yaw - heading
    w.orbit += c.yaw - heading
    c.vx = (c.x - x) / dt
    c.vs = ((c.s - s) * (1 + curvature(s) * x)) / dt
    const step = Math.hypot(c.vx, c.vs) * dt
    this.distance += step
    this.pace = M.damp(this.pace || 0, step / dt, 13, dt)
    const jog = M.smoothstep(this.pace, 1.9, 3.4),
      sprint = M.smoothstep(this.pace, 3.6, 6.2)
    this.stride = 1.38 + 0.94 * jog + 1.15 * sprint
    this.stance = 0.54 - 0.17 * jog - 0.1 * sprint
    this.phase = ((this.phase || 0) + step / this.stride) % 1
    this.blend = M.damp(this.blend, Math.min(1, step / dt), 12, dt)
    const ground = land.sample(c.x, c.s)
    const sea = waterHeight(c.x, c.s, w.time)
    const depth = sea - ground.height
    if (depth > (swimming ? 0.87 : 1.28) && c.y < sea + 0.32) {
      if (!swimming) w.splash()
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
        this.nextFoot = this.distance + (c.speed > 3 ? 0.86 : 0.57)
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
    let heave = 0,
      pitch = 0,
      roll = 0
    for (const k of [-1, 1])
      for (const j of [-1, 1]) {
        const pt = offset(c, k * B, j * L)
        if (
          land.outside(pt.x, pt.s) ||
          land.getWaterDepth(pt.x, pt.s, t) < (ski ? 0.45 : 0.82) ||
          w.kit.boats.some((o) => o !== b && distance(o, pt) < o.mesh.scale.x * 1.63)
        ) {
          Object.assign(c, old)
          c.speed *= -0.16
        }
        const y = waterHeight(pt.x, pt.s, t),
          flow = getWaterVelocity(pt.x, pt.s, t)
        const immersion = y - c.y + 0.29 + Math.abs(v) * 0.009 - c.pitch * j * L - c.roll * k * B
        const force = clamp(immersion * 34 - (b.vy - flow.y) * 5, 0, 32)
        heave += force / 4
        pitch += (force * j) / 4
        roll += (force * k) / 4
      }
    b.vy += (heave - 9.81) * dt
    c.y += b.vy * dt
    b.dp += (pitch / L - 4 * b.dp + 0.043 * Math.abs(v)) * dt
    b.dr += (roll / B - 4 * b.dr - 4 * turn) * dt
    c.pitch = clamp(c.pitch + b.dp * dt, -0.38, 0.38)
    c.roll = clamp(c.roll + b.dr * dt, -0.49, 0.49)
    c.rpm = 950 + Math.abs(v) * 265
    c.throttle = +input.gas
    Object.assign(b, { x: c.x, s: c.s, y: c.y, yaw: c.yaw, roll: c.roll, pitch: c.pitch, controlled: true })
  }
}
