import { entry } from '../config.js'
import { MathUtils } from 'three'
import { car as C, bridge as B, disaster as D } from '../config.js'

const { smoothstep, clamp, damp, lerp } = MathUtils
const angle = Math.atan(D.rampSlope)
const gravity = C.gravity

// The suspension owns grounded motion. In free flight the four corners
// belong to a single rigid chassis until the first supported tyre returns.
export class Crossing {
  constructor(d) {
    this.d = d
    this.assist = { gas: false, turn: 0, brake: 0, handbrake: false }
  }
  reset() {
    this.vy = 0
    this.elapsed = 0
    this.real = 0
    this.drift = 0
    this.cancelled = false
    this.cancelTime = Infinity
    this.release = 0
    this.fallAge = 0
    this.landingForce = 0
    this.wheelSpeed = 0
    Object.assign(this.d, { state: 'NORMAL_DRIVE', scale: 1, flight: null, final: false })
  }
  step(dt, input) {
    const d = this.d,
      c = d.game.car
    c.crash = 0
    if (d.pursuit.active) return c.step(dt, input)
    if (d.reason) return this.fall(c, dt, input)
    if (d.flight) return this.fly(c, dt, input)
    if (d.won) {
      this.recover(c, dt, input)
      return
    }
    c.step(dt, input)
    if (!d.active) return
    if (c.s >= D.jumpStart + C.wheelBase * 0.5 && c.s < D.farEdge && c.vs > 0 && c.y > 60 && !c.contacts) {
      this.takeoff(c)
    } else if (!c.contacts && c.y < d.game.road.elevation(c.s) - 1.35) {
      // Individual support loss can precede the centre of the front by
      // a few metres. Preserve the cause attached to this actual slab.
      const panels = c.road.getSegmentAtDistance(c.s).panels
      this.fail(panels[c.x < 0 ? 0 : 1].front ? 'Collapse overtook you' : 'Vehicle lost in the ocean', false)
    }
  }
  takeoff(c) {
    const d = this.d
    const speed = c.vs
    this.wheelSpeed = c.speed
    this.vy = speed * Math.sin(angle)
    c.vs = speed * Math.cos(angle)
    const predicted = Math.max(0.48, (2 * this.vy) / gravity)
    this.elapsed = this.real = 0
    d.state = 'AIRBORNE'
    d.flight = { duration: predicted, progress: 0, side: c.x > 4 ? 1 : -1, real: 0 }
    c.pitch = angle
    d.cinema.launch(c, this.vy)
    d.structure.unload(d)
    this.unload(c, 0)
    d.emit('takeoff', c.x, c.y, c.s, 1)
  }
  unload(c, droop) {
    c.contacts = 0
    for (const w of c.suspension.wheels) {
      w.body = c.y + Math.sin(c.pitch) * w.s + Math.sin(c.roll) * w.x
      w.contact = false
      w.compression = -C.travel * droop
      w.y = w.body + w.compression
      w.vy = this.vy
      w.ground = -Infinity
    }
  }
  free(c, dt, input) {
    c.throttle = damp(c.throttle, +input.gas, 10, dt)
    c.brake = damp(c.brake, +input.brake, 12, dt)
    c.rpm = damp(c.rpm, C.idle + c.throttle * (C.redline - C.idle), 4, dt)
    this.wheelSpeed *= Math.exp(-(0.12 + c.brake * 3) * dt)
    c.spin += (this.wheelSpeed * dt) / C.wheelRadius
    c.ax *= Math.exp(-6 * dt)
    c.ay *= Math.exp(-6 * dt)
    c.impact *= Math.exp(-7 * dt)
    c.shift = Math.max(0, c.shift - dt)
    c.x += c.vx * dt
    c.s += c.vs * dt
    c.y += dt * (this.vy - 0.5 * gravity * dt)
    this.vy -= gravity * dt
  }
  fly(c, dt, input) {
    const d = this.d,
      f = d.flight
    this.elapsed += dt
    this.real += dt / d.scale
    const progress = clamp(this.elapsed / f.duration, 0, 1)
    f.real = this.real
    f.progress = progress
    d.cinema.fly(dt)
    this.free(c, dt, input)
    c.wheelAngle = damp(c.wheelAngle, 0.065 * input.turn, 5, dt)
    c.yaw += dt * input.turn * 0.061
    c.roll = damp(c.roll, -input.turn * 0.038, 3, dt)
    c.pitch = lerp(angle, -0.047, smoothstep(progress, 0.19, 1))
    this.unload(c, smoothstep(this.elapsed, 0, 0.12))
    // Sample all contact patches at 120 Hz. Even at Vmax each step
    // advances less than 0.72 metres past the continuous landing edge.
    const sin = Math.sin(c.yaw),
      cos = Math.cos(c.yaw)
    for (const w of c.suspension.wheels) {
      const x = c.x + cos * w.x + sin * w.s
      const s = c.s + cos * w.s - sin * w.x
      if (s < D.farEdge || Math.abs(x) > B.edge) continue
      const ground = c.road.getRoadHeight(x, -s)
      if (w.body < ground - 0.16) {
        // A short jump meets the vertical fracture face, losing most
        // of its longitudinal energy before the chassis rotates down.
        c.vs *= -0.043
        c.speed = Math.hypot(c.vs, c.vx)
        c.impact = 1
        d.emit('strike', x, ground, s, 1)
        this.fail('Short of the far side', false)
        return
      }
      if (this.vy < 0 && w.y <= ground) {
        c.suspension.sample(c.road, c, dt)
        if (c.contacts > 0) {
          this.land(c)
          return
        }
      }
    }
    if (c.y < 56 || Math.abs(c.x) > B.deckWidth / 2) this.fail('Missed the landing', false)
  }
  land(c) {
    const d = this.d
    d.won = true
    d.flight = null
    d.scale = 1
    d.state = 'LANDING'
    c.speed = Math.hypot(c.vs, c.vx)
    c.impact = clamp(-this.vy / 6, 0.25, 1)
    this.landingForce = c.impact
    c.settle = 0.55
    c.yawRate = 0
    c.travelYaw = Math.atan2(c.vx, c.vs)
    c.slip = c.yaw - c.travelYaw
    d.cinema.land()
    this.entrySpeed = c.speed
    this.drift = (entry.slip * Math.PI) / 180
    d.emit('landing', c.x, c.y, c.s, c.impact)
    d.game.dispatchEvent(new Event('escape'))
  }
  recover(c, dt, input) {
    const d = this.d
    const t = (d.coast += dt)
    if (!this.cancelled && (input.turn || input.handbrake || input.brake)) {
      this.cancelled = true
      this.cancelTime = t
    }
    const u = (c.s - entry.start) / entry.length
    const assist = this.assist
    const slide = smoothstep(u, -0.025, 0.32) * (1 - smoothstep(u, 0.49, 0.82))
    if (!this.cancelled && u < 1 && t > 0.16) {
      // Speed planning by remaining braking distance. In road coordinates
      // a positive lateral velocity moves toward the outside of this bend.
      const remaining = Math.max(10, entry.start - c.s)
      const desired = (c.speed ** 2 - entry.target ** 2) / (2 * remaining)
      assist.brake = clamp((desired - 1.35) / C.brakeDeceleration, 0, 1)
      assist.gas = assist.brake === 0 && c.speed < entry.target - 0.5
      const offset = -1.55 + 2.1 * slide
      const lateral = clamp((offset - c.x) * 1.75, -3, 3)
      const headingTarget = Math.asin(lateral / Math.max(10, c.speed))
      const gripLoss = slide * clamp((B.edge - Math.abs(c.x) - 1.3) / 2, 0, 1)
      c.step(dt, assist, -this.drift * gripLoss, headingTarget)
      // Entry lock transitions to opposite lock as the tail steps out.
      c.wheelAngle = -0.085 * smoothstep(u, -0.11, 0.035) * (1 - smoothstep(u, 0.035, 0.2)) - c.slip * 0.94
      c.rpm = Math.min(C.redline, c.rpm + 115 * gripLoss)
    } else c.step(dt, input)
    d.cinema.recovery(dt, c, this.cancelled)
    d.state = d.cinema.shot === 'NORMAL_CHASE' ? 'SAFE_DRIVE' : u < -0.025 ? 'LANDING' : 'RECOVERY_DRIFT'
    // Automatic braking at the damaged quay prevents reversing off the
    // landing after a successful escape.
    if (c.vs < 0 && c.s < D.farEdge + 8) {
      c.speed = c.vs = Math.max(c.vs, -Math.max(0, c.s - D.farEdge - 3) * 2)
    }
  }
  fail(reason, collapse = true) {
    const d = this.d,
      c = d.game.car
    if (d.won || d.reason) return
    d.reason = reason
    d.cinema.reset()
    d.state = 'FALLING'
    d.scale = 1
    this.fallAge = 0
    this.landingForce = 0
    this.direction = c.x < 0 ? -1 : 1
    if (!d.flight) {
      this.vy = 0
      for (const w of c.suspension.wheels) this.vy += w.vy * 0.25
      this.wheelSpeed = c.speed
    }
    d.flight = null
    this.release = collapse && c.contacts ? 0.8 : 0
    if (!collapse) return
    // Delayed hinge release, including the slabs that a moving car will
    // reach before it drops below the road. No secondary invisible floor.
    for (const seg of c.road.segments) {
      if (seg.end < c.s - 32 || seg.start > c.s + Math.max(50, c.vs * 1.8)) continue
      for (const p of seg.panels) {
        if (p.state >= 4) continue
        p.started = true
        p.age = Math.max(p.age, 1.29 - 0.19 * p.delay)
      }
    }
    d.emit('fracture', c.x, c.y, c.s, 1)
  }
  fall(c, dt, input) {
    const d = this.d
    this.fallAge += dt
    if (d.sinking) {
      const t = (d.sinking += dt)
      const drag = Math.exp(-dt * 6.3)
      c.vx *= drag
      c.vs *= drag
      c.speed *= drag
      c.x += c.vx * dt
      c.s += c.vs * dt
      c.y = -0.42 + 0.42 * Math.cos(7 * t) * Math.exp(-2.8 * t) - 1.32 * smoothstep(t, 0.53, 1.98)
      c.pitch = damp(c.pitch, -0.34, 2.1, dt)
      c.roll = damp(c.roll, 0, 2.3, dt)
      c.rpm *= drag
      this.unload(c, 1)
      if (t > 1.66) {
        d.state = 'MISSION_FAILED'
        d.game.change('failed')
      }
      return
    }
    if (this.fallAge < this.release) {
      c.step(dt, input)
      this.vy = 0
      for (const w of c.suspension.wheels) this.vy += w.vy * 0.25
      return
    }
    this.free(c, dt, input)
    c.pitch = damp(c.pitch, -1.07, 0.53, dt)
    c.roll = damp(c.roll, this.direction * 0.83, 0.62, dt)
    c.yaw += dt * this.direction * 0.17
    this.unload(c, 1)
    if (c.y <= 0) {
      d.state = 'WATER_IMPACT'
      d.sinking = dt
      d.emit('water', c.x, 0, c.s, clamp(Math.hypot(this.vy, 0.24 * c.vs) / 31, 0.54, 1.32))
    }
  }
}
