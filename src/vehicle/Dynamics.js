import { contain, MOTORWAY, BORDER } from '../city/Network.js'
import { curvature } from '../world/Path.js'
import { MathUtils } from 'three'
import { car as C, bridge as B, simulation } from '../config.js'
import { Suspension } from './Suspension.js'
const { clamp, damp, lerp, degToRad } = MathUtils

function traction(kmh) {
  const curve = C.torqueMap
  let i = 1
  while (i < curve.length - 1 && kmh > curve[i][0]) i++
  const [a, f] = curve[i - 1],
    [b, g] = curve[i]
  return lerp(f, g, (kmh - a) / (b - a))
}
export class Dynamics {
  suspension = new Suspension()
  constructor(road) {
    this.road = road
    this.reset()
  }
  reset() {
    const start = this.road.getLanePosition(simulation.spawn, simulation.lane)
    Object.assign(this, {
      city: false,
      terrain: null,
      settle: 0,
      x: start.x,
      s: -start.z,
      yaw: 0,
      travelYaw: 0,
      yawRate: 0,
      speed: 0,
      vx: 0,
      vs: 0,
      wheelAngle: 0,
      spin: 0,
      steer: 0,
      throttle: 0,
      brake: 0,
      eBrake: 0,
      slip: 0,
      ax: 0,
      ay: 0,
      reverse: false,
      stopTime: 0,
      gear: 1,
      rpm: C.idle,
      shift: 0,
      impact: 0,
      crash: 0,
      contacts: 4,
    })
    this.suspension.sample(this.road, this, 0, true)
  }
  transmission(dt) {
    const kmh = Math.abs(this.speed) * 3.6
    this.shift = Math.max(0, this.shift - dt)
    if (this.reverse) this.gear = -1
    else if (this.gear < 0) this.gear = 1
    else if (!this.shift) {
      if (kmh > C.gearLimits[this.gear - 1] * 0.967 && this.gear < C.gearLimits.length) {
        this.gear++
        this.shift = 0.155
      } else if (this.gear > 1 && kmh < C.gearLimits[this.gear - 2] * 0.75) {
        this.gear--
        this.shift = 0.11
      }
    }
    const limit = this.reverse ? 46 : C.gearLimits[this.gear - 1]
    const rev = Math.max(C.idle + this.throttle * 1950, (kmh / limit) * C.redline)
    this.rpm = damp(this.rpm, Math.min(C.redline, rev) - 210 * Math.sin(this.shift * 20), 20, dt)
  }
  step(dt, input, recoverySlip = 0, headingTarget = null) {
    this.settle = Math.max(0, this.settle - dt)
    const gripBlend = 1 - 0.62 * MathUtils.smoothstep(this.settle, 0.22, 0.55)
    this.impact *= Math.exp(-9 * dt)
    this.crash = 0
    const forward = input.gas,
      back = input.brake
    if (back && !forward && Math.abs(this.speed) < 0.05) {
      this.stopTime += dt
      if (this.stopTime > 0.32) this.reverse = true
    } else this.stopTime = 0
    if (forward && this.speed >= -0.05) this.reverse = false
    const braking = this.reverse ? forward : back
    const driving = (this.reverse ? back : forward) && !braking
    this.throttle = damp(this.throttle, +driving, driving ? 12 : 20, dt)
    this.brake = damp(this.brake, +braking, braking ? 13 : 22, dt)
    this.eBrake = damp(this.eBrake, +input.handbrake, input.handbrake ? 13 : 5, dt)
    this.transmission(dt)
    const v = Math.abs(this.speed),
      kmh = v * 3.6
    const contact = this.contacts / 4
    const ground = this.terrain
    const power = (this.reverse ? 6900 : traction(kmh) * 0.976) * (ground?.power ?? 1)
    const clutch = this.shift > 0 ? 1 - 0.55 * Math.sin(this.shift * 20) : 1
    const drive =
      power * this.throttle * clutch * (this.reverse ? -1 : 1) * (1 - this.brake) * (1 - this.eBrake * 0.8)
    const drag = (0.5 * 1.225 * C.dragArea * v * v) / C.mass
    const coast = C.gravity * C.rolling + (1 - this.throttle) * (0.46 + 0.006 * v)
    const countersteer = this.city && this.steer * input.turn < 0
    // Predict lateral load at the next steering sample, before full lock.
    const demand =
      this.city && input.turn && !countersteer && !input.handbrake
        ? Math.abs(this.steer + 0.18 * input.turn) * v
        : 0
    const assistBrake = C.turnAssist * clamp((demand - 19) / 29, 0, 1)
    const resist =
      coast +
      (ground?.loss ?? 0) +
      (ground?.brake ?? 1) * C.brakeDeceleration * Math.min(1, this.brake + this.eBrake * 0.62 + assistBrake)
    const prev = this.speed
    if (contact) {
      const free = this.speed + (drive / C.mass - (ground?.slope ?? 0)) * contact * dt
      this.speed = clamp(
        Math.sign(free) * Math.max(0, Math.abs(free) - (resist * contact + drag) * dt),
        -C.maxReverseKmh / 3.6,
        C.maxSpeedKmh / 3.6,
      )
      if (braking && prev * this.speed < 0) this.speed = 0
    }
    this.ax = damp(this.ax, (this.speed - prev) / dt, 12, dt)
    if (!ground) this.spin += (this.speed * dt) / C.wheelRadius

    // Kinematic bicycle at parking speed, blending into a tyre-force limited
    // turn at speed. The body can yaw past the direction of travel under slip.
    const angle =
      C.highSpeedSteeringAngle + (C.lowSpeedSteeringAngle - C.highSpeedSteeringAngle) / (1 + (v / 10) ** 2)
    this.steer = damp(
      this.steer,
      input.turn,
      countersteer ? C.counterResponse : input.turn ? C.steeringResponse : C.steeringReturn,
      dt,
    )
    this.wheelAngle = degToRad(angle) * this.steer
    const grip = C.gravity * C.grip * (1 - 0.24 * this.brake) * (1 - 0.36 * this.eBrake)
    const wanted = (this.speed * Math.tan(degToRad(angle))) / C.wheelBase
    const yawLimit = grip / Math.max(v, 1)
    const turn = this.steer * yawLimit * Math.tanh(wanted / yawLimit) * (1 + 0.7 * this.eBrake)
    if (this.city) {
      // Free heading in town. Release the wheel near a street axis for
      // gentle alignment, with less lock at highway speeds.
      const axis = (Math.round(this.travelYaw / (Math.PI / 2)) * Math.PI) / 2
      const err = axis - this.travelYaw
      const lock = !ground && Math.abs(err) < 0.67 && !input.turn && v > 2 ? clamp(err * 4, -1.7, 1.7) : 0
      const urban = this.s < MOTORWAY || this.s > BORDER
      const rate = urban
        ? Math.min(v * 0.22, 1.8, C.urbanGrip / Math.max(1, v))
        : Math.min(v * 0.19, 1.4, C.highwayGrip / Math.max(1, v))
      this.yawRate = damp(
        this.yawRate,
        this.steer * rate * (ground?.grip ?? 1) * Math.sign(this.speed) * (1 + 0.45 * this.eBrake) + lock,
        14,
        dt,
      )
      this.travelYaw += this.yawRate * dt
      this.slip = damp(
        this.slip,
        this.steer *
          (0.02 + (ground?.skid ?? 0) + C.driftAngle * this.eBrake) *
          clamp(this.speed / 11, -1, 1),
        countersteer ? 11 : C.recoveryRate,
        dt,
      )
      this.yaw = this.travelYaw + this.slip
      this.vx = this.speed * Math.sin(this.travelYaw)
      this.vs = this.speed * Math.cos(this.travelYaw)
      const k = curvature(this.s)
      this.ay = damp(this.ay, this.speed * this.yawRate - this.vs * this.vs * k, 10, dt)
      if (ground) return ground.advance(this, dt)
      this.s += (this.vs * dt) / (1 + k * this.x)
      this.x += this.vx * dt
      contain(this)
      this.suspension.sample(this.road, this, dt)
      return
    }
    const counter = this.yaw * input.turn < 0
    this.yawRate = damp(this.yawRate, turn, (counter ? 19 : 14) * contact, dt)
    const assist = (1.3 + Math.min(2.55, v * 0.055)) * (1 - 0.5 * this.eBrake)
    const recovery = (1 - Math.abs(this.steer) * 0.68) * Math.min(1, v / 3)
    this.travelYaw =
      headingTarget !== null
        ? damp(this.travelYaw, headingTarget, 12, dt)
        : clamp(
            this.travelYaw + (this.yawRate - assist * recovery * this.travelYaw) * dt * contact,
            -0.69,
            0.69,
          )
    const drift = Math.max(this.eBrake * C.handbrakeStrength, Math.abs(recoverySlip) * 1.45)
    const slipTarget = recoverySlip + this.steer * (0.009 + 0.48 * drift) * clamp(this.speed / 13, -1, 1)
    this.slip = damp(this.slip, slipTarget, (counter ? 10 : 5.4) * contact, dt)
    this.yaw = clamp(this.travelYaw + this.slip, -0.83, 0.83)
    const oldVx = this.vx
    if (contact) {
      const lateral = this.speed * Math.sin(this.travelYaw)
      const maxDelta = dt * grip * gripBlend * (1 - drift * 0.55) * (counter ? 1.2 : 1)
      this.vx = clamp(this.vx + clamp(lateral - this.vx, -maxDelta, maxDelta), -v, v)
      this.vs = Math.sign(this.speed) * Math.sqrt(Math.max(0, this.speed ** 2 - this.vx ** 2))
    }
    this.ay = damp(this.ay, (this.vx - oldVx) / dt, 9, dt)
    const k = curvature(this.s)
    this.s += (this.vs * dt) / (1 + k * this.x)
    this.ay -= this.vs * this.vs * k * (1 - Math.exp(-9 * dt))
    this.x += this.vx * dt
    this.collide()
    this.suspension.sample(this.road, this, dt)
  }
  collide() {
    // Sweep against continuous rail half-spaces using the projected footprint.
    // The boundary can't be skipped even when a step travels past a narrow rail.
    const center = this.road.centerX(this.s)
    const limit = B.edge - C.width * 0.5 * Math.cos(this.yaw) - 0.5 * C.length * Math.abs(Math.sin(this.yaw))
    const side = Math.sign(this.x - center)
    if (Math.abs(this.x - center) > limit && this.y > this.road.elevation(this.s) - 0.9) {
      this.x = center + side * limit
      if (this.vx * side > 0) {
        this.crash = Math.min(1, Math.abs(this.vx) * 0.15)
        this.impact = Math.max(this.impact, this.crash)
        this.speed *= 1 - 0.19 * this.crash
        this.vs = this.speed
        this.vx *= -0.12
        this.yaw = this.travelYaw *= -0.14
        this.yawRate = this.slip = 0
      }
    }
    if (this.s < 3) {
      this.s = 3
      this.speed = this.vs = this.vx = 0
    }
  }
}
