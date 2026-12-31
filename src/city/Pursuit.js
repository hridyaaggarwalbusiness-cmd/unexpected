import { MathUtils as M } from 'three'
import { CrashRig } from './CrashRig.js'
import { Fleet } from './Fleet.js'
import { Incidents } from './Incidents.js'
import { BORDER, MOTORWAY, TUNNEL, PORTAL, route, boundary, clamp, district, onHighway } from './Network.js'

export class Pursuit {
  rig = new CrashRig()
  fleet = new Fleet()
  events = new Incidents()
  heli = {}
  constructor(d) {
    this.d = d
    this.seed = d.seed
  }
  reset() {
    this.clear?.()
    this.state = ''
    this.time = this.ticks = this.evaded = this.alert = this.radio = this.fade = this.tunnel = 0
    this.active = this.failed = this.chasing = this.finished = false
    this.nav = null
    this.fleet.reset(this.seed)
    this.events.reset(this.seed)
    Object.assign(this.heli, { active: false, x: 0, s: 0, y: 0, v: 0, bank: 0, light: 0, rotor: 0 })
  }
  set(state) {
    this.state = state
    this.d.state = state === 'CITY_FREE_ROAM' ? 'SAFE_DRIVE' : state
  }
  begin(retry = false) {
    if (retry) {
      this.seed = (this.seed + 1) % 8
      this.reset()
    }
    const c = this.d.game.car
    this.active = true
    this.x = c.x
    this.s = c.s
    this.set('CITY_FREE_ROAM')
    if (retry) this.identify(c)
  }
  identify(c) {
    this.set('STOLEN_VEHICLE_ALERT')
    this.location = district(c.x, c.s)
    this.voice =
      this.location === 'Market District' ? 'market' : this.location === 'Cypress Hills' ? 'hills' : 'quay'
    this.radio = 1
  }
  flight(c, dt) {
    const h = this.heli
    const dir = this.seed % 2 ? 1 : -1
    if (this.finished && this.evaded >= 9) {
      h.active = false
      return
    }
    if (!h.active) {
      if (!this.chasing || !onHighway(c)) return
      Object.assign(h, { active: true, x: -72, s: c.s - 55, y: 49, v: 40 })
    }
    const cover =
      M.smoothstep(c.s, TUNNEL - 230, TUNNEL - 55) * (1 - M.smoothstep(c.s, PORTAL - 70, PORTAL + 80))
    const side = -19 + dir * 12 * Math.sin(this.time * 0.37)
    const x = this.finished ? -240 : M.lerp(side, -110, cover)
    h.bank = M.damp(h.bank, clamp((h.x - x) * 0.021, -0.53, 0.53), 3, dt)
    h.x = M.damp(h.x, x, 0.92, dt)
    h.y = M.damp(h.y, 29 + cover * 60 + 4 * Math.sin(this.time * 0.63) + (this.finished ? 64 : 0), 1.5, dt)
    h.v = M.damp(h.v, clamp(c.vs + (c.s + 69 - h.s) * 0.96, -32, 93), 2.2, dt)
    h.s += dt * (this.finished ? -12 : h.v)
    h.rotor += dt * 38
    h.light = (1 - cover) * this.fade * clamp((h.s - c.s + 25) / 45, 0, 1)
  }
  update(dt, c) {
    this.rig.begin(this, c)
    this.time += dt
    this.tunnel =
      M.smoothstep(c.s, TUNNEL - 12, TUNNEL + 9) * (1 - M.smoothstep(c.s, PORTAL - 8, PORTAL + 12))
    if (this.state === 'CITY_FREE_ROAM') {
      if (++this.ticks === 1200) this.identify(c)
    } else if (!this.finished) {
      this.alert += dt
      if (this.alert >= 2.6) {
        this.chasing = true
        if (!this.nav || this.ticks++ % 12 === 0) this.nav = route(c, onHighway(c) ? boundary : undefined)
        this.events.update(c, this, dt)
        if (c.s >= BORDER && !this.events.active && this.events.breach >= 0 && !this.events.camera.shot) {
          this.chasing = false
          this.finished = true
          this.radio = 2
          this.d.scale = 1
          this.set('CITY_BOUNDARY')
        } else
          this.set(
            !onHighway(c)
              ? 'CITY_PURSUIT'
              : c.s < MOTORWAY + 145
                ? 'HIGHWAY_ENTRY'
                : this.events.blocked
                  ? 'FINAL_BLOCKADE'
                  : this.events.active
                    ? 'CINEMATIC_HAZARD'
                    : 'HIGHWAY_PURSUIT',
          )
      }
    } else {
      this.events.crash = 0
      this.evaded += dt
      this.set(
        this.evaded < 0.55 ? 'CITY_BOUNDARY' : this.evaded < 5 ? 'PURSUIT_EVADED' : 'SECOND_CITY_FREE_ROAM',
      )
    }
    this.fade = clamp(this.fade + dt * (this.chasing ? 0.65 : -0.29), 0, 1)
    this.fleet.update(dt, c, this)
    this.rig.solve(dt, this, c)
    if (onHighway(c)) c.x = clamp(c.x, -8.7, 8.7)
    this.events.camera.update(dt, this, c)
    this.flight(c, dt)
    if (this.fleet.capture >= 4 && this.chasing) {
      this.failed = true
      this.chasing = false
      this.set('PURSUIT_FAILED')
      this.d.game.change('failed')
    }
    this.x = c.x
    this.s = c.s
  }
}
