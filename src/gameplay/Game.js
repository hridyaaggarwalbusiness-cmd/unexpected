import { Director } from '../disaster/Director.js'
import { MathUtils } from 'three'
import { Dynamics } from '../vehicle/Dynamics.js'
import { FixedStep } from '../core/FixedStep.js'
import { simulation, bridge } from '../config.js'

const keys = [
  'x',
  's',
  'y',
  'speed',
  'vx',
  'vs',
  'yaw',
  'pitch',
  'roll',
  'spin',
  'wheelAngle',
  'brake',
  'eBrake',
  'ax',
  'steer',
  'slip',
  'impact',
  'settle',
]
function pose() {
  return { wheels: new Float64Array(4) }
}
function capture(out, c) {
  out.city = c.city
  for (const k of keys) out[k] = c[k]
  for (let i = 0; i < 4; i++) out.wheels[i] = c.suspension.wheels[i].y
}

export class Game extends EventTarget {
  phase = 'intro'
  clock = new FixedStep()
  previous = pose()
  view = pose()
  reached = false
  constructor(road, controls, seed) {
    super()
    this.road = road
    this.input = controls
    this.car = new Dynamics(road)
    if (seed !== undefined) this.director = new Director(this, seed)
    this.sync()
  }
  get progress() {
    return MathUtils.clamp(this.car.s / bridge.length, 0, 1)
  }
  sync() {
    this.clock.reset()
    capture(this.previous, this.car)
    capture(this.view, this.car)
  }
  change(phase) {
    this.phase = phase
    this.sync()
    this.dispatchEvent(new Event('phase'))
  }
  pause() {
    if (this.phase === 'driving') this.change('paused')
    else if (this.phase === 'paused') this.change('driving')
  }
  retryPursuit() {
    this.road.reset()
    this.car.reset()
    const d = this.director
    d.reset(false)
    Object.assign(this.car, { city: true, s: 3850, x: 1.8, speed: 24, vs: 24, gear: 2 })
    this.car.suspension.sample(this.road, this.car, 0, true)
    Object.assign(d, { active: true, won: true, furthest: 3850, time: 46, coast: 10 })
    d.cinema.finished = true
    d.cinema.real = 12
    d.pursuit.begin(true)
    this.change('driving')
  }
  restart(retry = false) {
    if (retry && this.director?.pursuit.failed) return this.retryPursuit()
    this.road.reset()
    this.car.reset()
    if (retry && this.director) {
      this.car.s = 710
      this.car.speed = this.car.vs = 47
      this.car.gear = 4
      this.car.rpm = 7250
    }
    this.director?.reset(retry, !retry)
    // Re-sample after rebuilding the support at the checkpoint.
    this.car.suspension.sample(this.road, this.car, 0, true)
    this.reached = false
    this.change('driving')
  }
  tick = (dt) => {
    if (this.phase !== 'driving') return
    capture(this.previous, this.car)
    if (this.roam && this.director.pursuit.finished) {
      if (!this.roam.active) this.roam.begin()
      this.roam.tick(dt)
      if (this.car.crash > 0.06) this.dispatchEvent(new Event('collision'))
      return
    }
    if (this.director) this.director.crossing.step(dt, this.input)
    else this.car.step(dt, this.input)
    if (this.director) this.director.tick(dt)
    if (this.car.crash > 0.06) this.dispatchEvent(new Event('collision'))
    if (this.director) return
    if (!this.reached && this.progress >= simulation.emergencyAt) {
      this.reached = true
      this.dispatchEvent(new Event('emergency-marker'))
    }
    if (this.progress >= 1) this.change('complete')
    else if (this.car.y < 1) this.restart()
  }
  advance(dt) {
    if (this.phase !== 'driving') return
    const f = this.clock.advance(dt, this.tick, this.director)
    this.view.city = this.car.city
    for (const k of keys) this.view[k] = MathUtils.lerp(this.previous[k], this.car[k], f)
    for (let i = 0; i < 4; i++)
      this.view.wheels[i] = MathUtils.lerp(this.previous.wheels[i], this.car.suspension.wheels[i].y, f)
  }
}
