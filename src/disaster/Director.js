import { Pursuit } from '../city/Pursuit.js'
import { bridge as B, disaster as D } from '../config.js'
import { MathUtils } from 'three'
import { Cinema } from '../gameplay/Cinema.js'
import { Crossing } from '../gameplay/Crossing.js'
import { Traffic } from './Traffic.js'
import { Structure } from './Structure.js'

const marker = D.shipImpactProgress * B.length
export class Director {
  constructor(game, seed) {
    this.game = game
    this.structure = new Structure(game.road)
    this.traffic = new Traffic()
    this.cinema = new Cinema(this)
    this.crossing = new Crossing(this)
    this.seed = seed % 8
    this.pursuit = new Pursuit(this)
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
      joint: undefined,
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
    if (newSeed) this.pursuit.seed = (this.pursuit.seed + 1) % 8
    this.pursuit.reset()
    this.cinema.reset()
    this.crossing.reset()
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
      this.cinema.shot = 'SHIP_IMPACT'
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
    if (this.pursuit.active) {
      this.coast += dt
      this.time += dt
      this.cinema.real += dt
      this.pursuit.update(dt, c)
      return
    }
    const joint = Math.floor((c.s + 1.39) / B.segmentLength)
    if (this.joint !== undefined && this.joint !== joint && c.contacts >= 2 && Math.abs(c.speed) > 6)
      this.emit('joint', c.x, c.y, joint * B.segmentLength, Math.min(1, Math.abs(c.speed) / 73))
    this.joint = joint
    this.maxSpeed = Math.max(this.maxSpeed, Math.abs(c.speed) * 3.6)
    this.furthest = Math.max(this.furthest, c.s)
    if (!this.active) this.approach(c, dt)
    else {
      const t = (this.time += dt)
      if (t > 3.5 && this.cinema.shot === 'SHIP_IMPACT') this.cinema.shot = 'NORMAL_CHASE'
      this.shipSpeed = this.impactSpeed * Math.exp(-t / 1.34)
      this.shipX = D.bowContact - (this.impactSpeed - this.shipSpeed) * 1.34
      if (t >= 1 && t - dt < 1) this.emit('alarm', c.x, c.y, c.s, 1)
      if (t >= 0.16 && t - dt < 0.16) this.emit('strike', D.bowContact, 12, D.supports[1] - 5, 0.86)
      if (t >= 0.89 && t - dt < 0.89) this.emit('strike', D.bowContact - 2, 14, D.supports[1] - 7, 0.65)
      // The upper pier blocks hit later than the first bow wave.
      if (t >= 2.25 && t - dt < 2.25) this.emit('water', 14, 0, D.supports[1] + 15, 0.56)
      if (t >= 2.73 && t - dt < 2.73) this.emit('water', 11, 0, D.supports[1] - 16, 0.7)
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
      if (!this.won && !this.reason)
        this.remainingTime = Math.max(0, D.emergencyDuration - Math.max(0, t - 1))
    }
    this.traffic.tick(this, c, road, dt)
    if (this.won && this.state === 'SAFE_DRIVE' && c.s >= B.cityEnd) {
      c.city = true
      this.cinema.notice = this.cinema.real
      this.pursuit.begin()
    }
    if (!this.active || this.won || this.reason) return
    if (this.distanceToCollapse < 1) this.crossing.fail('Collapse overtook you')
    else if (this.remainingTime <= 0) this.crossing.fail('Escape time expired')
    else if (!this.flight) {
      this.final = this.furthest >= D.jumpStart - D.runUp
      this.state = this.final ? 'FINAL_APPROACH' : this.time < 1 ? 'SHIP_IMPACT' : 'BRIDGE_ESCAPE'
    }
  }
}
