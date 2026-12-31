import { bridge as B, disaster as D } from '../config.js'
import { MathUtils } from 'three'
import { Traffic } from './Traffic.js'
import { Structure } from './Structure.js'

const marker = D.shipImpactProgress * B.length
export class Director {
  constructor(game, seed) {
    this.game = game
    this.structure = new Structure(game.road)
    this.traffic = new Traffic()
    this.seed = seed % 8
    this.reset(false)
  }
  reset(retry, newSeed = false) {
    if (newSeed) this.seed = (this.seed + 1) % 8
    Object.assign(this, {
      time: -1,
      sinking: 0,
      rear: false,
      lastBeam: Infinity,
      active: false,
      clock: 0,
      horns: 0,
      firstHorn: 0,
      remainingTime: D.emergencyDuration,
      collapseSpeed: D.initialCollapseSpeed,
      collapseDistance: marker - D.initialCollapseGap,
      furthest: this.game.car.s,
      nearMisses: 0,
      maxSpeed: 0,
      reason: '',
      coast: 0,
      won: false,
      shipSpeed: 6,
      shipX: D.bowContact + (marker - this.game.car.s) * 0.128,
      impactSpeed: 0,
      eta: Infinity,
    })
    this.structure.reset(this.seed)
    this.traffic.reset(this.seed, this.game.road, retry)
    this.onReset?.()
  }
  get distanceToCollapse() {
    return this.game.car.s - this.collapseDistance
  }
  get distanceToSafety() {
    return Math.max(0, B.length - this.game.car.s)
  }
  emit(type, x, y, s, power) {
    if (type !== 'horn' && Math.abs(this.game.car.s - s) > 600) return
    this.onEffect?.(type, x, y, s, power)
  }
  approach(c, dt) {
    const gap = marker - this.furthest
    const eta = (marker - c.s) / Math.max(c.vs, 1)
    this.eta = eta
    // Synchronise by the furthest distance driven. Coasting slack decays
    // continuously if the driver stops, without backing the vessel up.
    const previous = this.shipX
    this.shipX = D.bowContact + Math.max(0, gap) * (0.102 + 0.026 * Math.exp(-this.clock / 16))
    this.shipSpeed = MathUtils.damp(this.shipSpeed, (previous - this.shipX) / dt, 1.8, dt)
    if (!this.horns && (eta <= 5 || c.s >= B.length * D.initialWarningProgress)) {
      this.horns = 1
      this.firstHorn = this.clock
      this.emit('horn', this.shipX + 175, 45, D.supports[1], 0.55)
    }
    if (this.horns === 1 && (eta <= 3 || c.s >= B.length * D.finalWarningProgress)) {
      this.horns = 2
      this.emit('horn', this.shipX + 175, 45, D.supports[1], 1)
    }
    if (c.s >= marker) {
      this.time = 0
      this.active = true
      this.impactSpeed = MathUtils.clamp(this.shipSpeed, 3, 9.5)
      this.emit('impact', D.bowContact, 10, D.supports[1], 1)
      this.game.dispatchEvent(new Event('emergency-marker'))
      this.game.reached = true
    }
  }
  tick(dt) {
    const { car: c, road } = this.game
    this.clock += dt
    this.maxSpeed = Math.max(this.maxSpeed, Math.abs(c.speed) * 3.6)
    this.furthest = Math.max(this.furthest, c.s)
    if (!this.active) this.approach(c, dt)
    else {
      const t = (this.time += dt)
      this.shipSpeed = this.impactSpeed * Math.exp(-t / 1.34)
      this.shipX = D.bowContact - (this.impactSpeed - this.shipSpeed) * 1.34
      if (t >= 1 && t - dt < 1) this.emit('alarm', c.x, c.y, c.s, 1)
      if (t >= 0.27 && t - dt < 0.27) this.emit('water', D.bowContact, 0, D.supports[1] - 10, 1.36)
      if (t >= 1.55 && t - dt < 1.55) this.emit('fracture', 13, 66, D.supports[1], 1)
      if (t >= D.collapseInitialDelay) {
        this.collapseSpeed = MathUtils.lerp(
          D.initialCollapseSpeed,
          D.maximumCollapseSpeed,
          Math.min(1, t / 50),
        )
        this.collapseDistance += this.collapseSpeed * dt
      }
      const last = D.supports[3]
      if (this.lastBeam === Infinity && last - this.furthest < Math.max(72, c.speed * 3.21)) {
        this.lastBeam = t
        this.emit('fracture', -8, road.elevation(last) + 68, last, 0.93)
        this.emit('fall', 4, road.elevation(last) + 68, last, 0.91)
      }
      if (t >= 4.4 && t - dt < 4.4)
        this.emit('fall', 0, road.elevation(D.supports[1]) + 105, D.supports[1], 1)
      if (t >= 8.69 && t - dt < 8.69) this.emit('water', 13, 0, D.supports[1], 1.28)
      if (t >= this.lastBeam + 5.14 && t - dt < this.lastBeam + 5.14) this.emit('water', 22, 0, last, 1.1)
      this.structure.tick(this, c, dt)
      if (!this.won) this.remainingTime = Math.max(0, D.emergencyDuration - Math.max(0, t - 1))
    }
    this.traffic.tick(this, c, road, dt)
    if (this.won) {
      this.coast += dt
      if (this.coast > 2.4) this.game.change('complete')
    } else if (c.y <= 1 || this.sinking) {
      if (!this.sinking) this.emit('water', c.x, 0, c.s, 0.69)
      this.sinking += dt
      // Briefly follow the spray instead of freezing at the waterline.
      c.vs *= Math.exp(-dt * 12)
      c.vx *= Math.exp(-dt * 12)
      c.speed *= Math.exp(-dt * 12)
      if (this.sinking >= 0.39) this.fail('Vehicle lost in the ocean')
    } else if (this.active) {
      if (this.distanceToCollapse < 1) this.fail('Collapse overtook you')
      else if (this.remainingTime <= 0) this.fail('Escape time expired')
      else if (c.s >= B.length && c.contacts > 0) {
        this.won = true
        this.game.dispatchEvent(new Event('escape'))
      }
    }
  }
  fail(reason) {
    this.reason = reason
    this.game.change('failed')
  }
}
