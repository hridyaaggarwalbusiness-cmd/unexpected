import { waterHeight } from '../city/Marina.js'
import { Profile } from './Save.js'
import { MathUtils as M } from 'three'
import { delta, nearest, station } from '../city/Network.js'
import { Terrain, distance } from './Terrain.js'
import { Drive, Walker, Watercraft, overlaps } from './Motion.js'
import { useAccess, finishAccess } from './Access.js'

export class Roam extends EventTarget {
  active = false
  walker = new Walker()
  water = new Watercraft()
  constructor(game, kit) {
    super()
    Object.assign(this, {
      game,
      kit,
      input: game.input,
      c: game.car,
      d: game.director,
      p: game.director.pursuit,
    })
    this.save = new Profile()
    this.land = new Terrain(game.road, kit)
    this.drive = new Drive(this)
    this.originals = kit.parked.map((v) => ({ ...v }))
    this.berths = kit.boats.map(({ x, s }) => ({ x, s }))
    game.roam = this
  }
  get time() {
    return this.d.clock
  }
  notify(text) {
    this.message = text
    this.until = this.time + 3.3
  }
  reset() {
    if (!this.active) return
    this.panel?.close()
    this.noise = this.hornUntil = this.scenic = 0
    this.c.horn = this.c.noise = this.c.equipped = false
    this.active = false
    this.kit.parked = this.originals.map((v) => ({ ...v }))
    this.kit.boats.forEach((b, i) => Object.assign(b, this.berths[i], { controlled: false, yaw: 0 }))
    this.p.roam = null
    this.p.exploreNav = null
    this.missions?.reset()
    this.view?.reset()
  }
  resume() {
    this.game.retryPursuit()
    Object.assign(this.p, { finished: true, radio: 2, evaded: 12, chasing: false, alert: 12 })
    this.p.set('SECOND_CITY_FREE_ROAM')
    Object.assign(this.c, { x: 2, s: 12559, yaw: 0, speed: 0, vs: 0 })
    this.c.suspension.sample(this.game.road, this.c, 0, true)
    this.begin(true)
    this.game.sync()
  }
  begin(resume = false) {
    const { c, p } = this
    this.drive.contacts.reset()
    this.active = true
    this.kit.water?.reset()
    p.roam = this
    this.alarm = null
    this.collectUntil = 0
    this.nextAI = 0
    this.kit.population.time = 0
    this.kit.population.pedestrians.clear()
    p.exploreNav = p.nav = null
    this.until = this.reportAfter = this.scenic = 0
    Object.assign(this, {
      mode: 'DRIVING',
      orbit: c.yaw,
      tilt: 0.19,
      boat: null,
      transition: null,
      aim: false,
      equipped: false,
      manual: 0,
      waypoint: null,
      walker: new Walker(),
    })
    this.aurex = {
      model: 'aurex',
      key: 'aurex',
      x: c.x,
      s: c.s,
      y: c.y,
      yaw: c.yaw,
      spin: c.spin,
      pitch: c.pitch,
      roll: c.roll,
    }
    this.cars = [this.aurex, ...this.kit.parked]
    this.vehicle = this.aurex
    this.c.terrain = this.drive
    const data = this.save.data
    this.recent = new Map()
    this.aurex.mods = data.owned.aurex
    this.nextSave = this.time + 4
    if (resume) {
      const spot = data.safe
      if (
        spot &&
        !this.blocked(spot.x, spot.s, 1, this.aurex) &&
        !this.drive.contacts.find(this, spot, 0, 0).body &&
        !this.land.getWaterDepth(spot.x, spot.s, this.time)
      )
        Object.assign(this.aurex, spot)
      if (data.active !== 'aurex') {
        const v = this.retrieve(data.active, { ...this.aurex }, true)
        if (v) {
          this.take(v)
          this.waypoint = null
        }
      } else this.take(this.aurex)
    } else data.story = true
    data.started = true
    this.save.write()
    this.dispatchEvent(new Event(resume ? 'resume' : 'arrival'))
  }
  stop() {
    Object.assign(this.c, {
      speed: 0,
      vx: 0,
      vs: 0,
      steer: 0,
      yawRate: 0,
      ax: 0,
      ay: 0,
      slip: 0,
      reverse: false,
      throttle: 0,
      brake: 0,
      eBrake: 0,
      gear: 1,
      impact: 0,
      crash: 0,
      travelYaw: this.c.yaw,
    })
  }
  take(v) {
    this.drive.contacts.reset()
    this.mode = 'DRIVING'
    this.vehicle = v
    if (v.key) this.save.data.active = v.key
    this.boat = null
    Object.assign(this.c, { x: v.x, s: v.s, yaw: v.yaw, spin: v.spin || 0, terrain: this.drive })
    this.stop()
    this.c.suspension.sample(this.land, this.c, 0, true)
    v.y = this.c.y
    this.orbit = v.yaw
  }
  blocked(x, s, r, ignore, vehicle = false, y, self) {
    const feet = y === undefined ? 0 : y - this.land.getRoadHeight(x, -s)
    if (this.land.outside(x, s) || this.land.grid.hit(x, s, r, false, feet)) return true
    for (const v of this.cars)
      if (v !== ignore && Math.abs(v.x - x) < 5 && Math.abs(v.s - s) < 5 && overlaps(v, x, s, r)) return true
    for (const v of this.p.fleet.cars)
      if (v.active && Math.abs(v.x - x) < 8 && Math.abs(v.s - s) < 8 && overlaps(v, x, s, r)) return true
    if (!vehicle)
      for (const b of this.kit.boats) {
        if (b === ignore || b === this.boat || Math.abs(b.x - x) > 8 || Math.abs(b.s - s) > 8) continue
        const cos = Math.cos(b.yaw || 0),
          sin = Math.sin(b.yaw || 0),
          scale = b.mesh?.scale.x
        const u = (b.x - x) * cos - (b.s - s) * sin,
          v = (b.x - x) * sin + (b.s - s) * cos
        if ((u / (1.45 * scale + r)) ** 2 + (v / (4.63 * scale + r)) ** 2 < 1) return true
      }
    if (!vehicle && !self?.car) {
      for (const o of this.wanted?.officers || [])
        if (o.active && !o.down && !o.fall && (o.x - x) ** 2 + (o.s - s) ** 2 < (r + 0.24) ** 2) return true
    }
    for (const a of this.kit.population.pedestrians.values())
      if (
        a !== self &&
        !a.hidden &&
        !a.fall &&
        Math.abs(a.x - x) < 2 &&
        (a.x - x) ** 2 + (a.s - s) ** 2 < (r + 0.25) ** 2
      )
        return true
    return false
  }
  parking(p, ignore) {
    for (const d of [0, 6, -6, 12, -12, 18, -18, 24, -24]) {
      const s = p.s + d
      if (
        [-1.36, 0, 1.36].some(
          (k) =>
            this.blocked(p.x, s + k, 1.04, ignore) || this.land.getWaterDepth(p.x, s + k, this.time) > 0.4,
        )
      )
        continue
      return { x: p.x, s, y: this.land.getRoadHeight(p.x, -s), yaw: 0 }
    }
  }
  retrieve(key, spot, restore = false) {
    const mods = this.save.data.owned[key]
    if (!mods) return
    let v = this.cars.find((o) => o.key === key)
    const p = restore ? spot : this.parking(spot, v)
    if (!p) return
    if (!v) v = this.missions.addCar({ key, model: key === 'performance' ? 'sport' : key, id: 2 })
    if (restore && v !== this.aurex) {
      this.aurex.x = 6.4
      this.aurex.s = 12588
      this.aurex.y = this.land.getRoadHeight(6.4, -12588)
    }
    Object.assign(v, {
      x: p.x,
      s: p.s,
      y: this.land.getRoadHeight(p.x, -p.s),
      yaw: p.yaw || 0,
      roll: 0,
      pitch: 0,
      mods,
      flood: 0,
    })
    this.save.data.active = key
    this.save.write()
    this.waypoint = v
    return v
  }
  recover() {
    if (this.missions.active || this.wanted.level || this.transition)
      return this.notify('Finish the current activity first')
    const c = this.c
    if (this.boat) {
      const b = this.boat,
        spot = this.berths[this.kit.boats.indexOf(b)]
      if (!spot || this.kit.boats.some((o) => o !== b && distance(o, spot) < 3.8))
        return this.notify('Berth occupied')
      Object.assign(b, spot, {
        yaw: 0,
        vy: 0,
        dp: 0,
        dr: 0,
        stuck: 0,
        y: waterHeight(spot.x, spot.s, this.time),
      })
      Object.assign(c, spot, { yaw: 0, roll: 0, pitch: 0, y: b.y })
      this.stop()
      this.game.sync()
      return
    }
    if (this.vehicle && this.drive.contacts.stuck > 1.5) {
      for (let r = 3; r <= 18; r += 3)
        for (let j = 0; j < 12; j++) {
          const x = c.x + r * Math.sin((j * Math.PI) / 6),
            s = c.s + r * Math.cos((j * Math.PI) / 6)
          if (
            [-1.4, 0, 1.4].some(
              (k) =>
                this.blocked(x, s + k, 1.22, this.vehicle) ||
                this.land.getWaterDepth(x, s + k, this.time) > 0.25,
            )
          )
            continue
          const check = { x, s, yaw: 0 }
          if (this.drive.contacts.find(this, check, 0, 0).body) continue
          Object.assign(this.vehicle, check)
          this.take(this.vehicle)
          this.game.sync()
          return
        }
    }
    const e = nearest(c.x, c.s),
      u = station(e, c.x, c.s)
    const spot = { x: e.a.x + e.dx * u, s: e.a.s + e.ds * u }
    const v = this.retrieve(this.save.data.active, spot)
    if (!v) return this.notify('No clear recovery space')
    if (this.boat) this.boat.controlled = false
    this.take(v)
    this.game.sync()
    this.waypoint = null
  }
  remember() {
    const { x, s, yaw } = this.c
    if (
      !this.wanted.level &&
      !this.transition &&
      !this.missions.active &&
      this.vehicle?.key &&
      this.c.contacts === 4 &&
      this.land.sample(x, s).kind === 'asphalt'
    ) {
      this.save.data.safe = { x, s, yaw }
    }
    this.save.write()
  }
  collision(amount) {
    const v = this.vehicle
    v.damage = Math.min(1, (v.damage || 0) + amount * 0.17)
    v.crush = 'front'
    this.dispatchEvent(new Event('impact'))
  }
  splash(power = 1) {
    this.kit.water?.disturb(this.c.x, this.c.s, this.time, power)
    this.view?.effects?.burst({ ...this.c, y: 60.8 }, 0xd5fafa)
    this.p.sound?.('scrape', 0.27, this.c.x, this.c.s)
  }
  get stuck() {
    return (
      !this.missions.active &&
      !this.wanted.level &&
      ((this.vehicle && this.drive.contacts.stuck > 1.5) || this.boat?.stuck > 0.9)
    )
  }
  key(code) {
    if (this.wanted?.defeat) return code !== 'Escape'
    if (code === 'KeyZ' && this.wanted?.level) {
      this.equipped = this.aim = false
      return true
    }
    if (code === 'KeyX' && this.missions.active) {
      if (this.panel?.open) this.panel.close()
      this.missions.finish(false, 'Cancelled')
      return true
    }
    if (this.panel?.open) {
      if (['Escape', 'Tab', 'KeyM'].includes(code)) this.panel.close()
      return true
    }
    if (code === 'Escape' || code === 'F3') return false
    if (this.collectUntil > this.time || this.transition) return true
    if (this.wanted?.level && ['Tab', 'KeyE', 'KeyG'].includes(code)) return true
    if (code === 'KeyB' && this.stuck) this.recover()
    if (code === 'KeyM') this.panel.map()
    if (code === 'Tab') this.panel.inventory()
    if (code === 'KeyE') this.panel.interact()
    if (code === 'KeyQ' && this.mode === 'ON_FOOT') {
      this.equipped = !this.equipped
      this.aim = false
    }
    if (code === 'KeyR' && this.equipped && !this.wanted.reload && this.wanted.ammo < 8)
      this.wanted.reload = 1.38
    if (code === 'KeyG' && this.missions.retry) this.missions.start(this.missions.retry)
    if (code === 'KeyF') useAccess(this)
    if (code === 'Space' && this.mode === 'ON_FOOT' && this.walker.grounded) {
      this.walker.grounded = false
      this.walker.vy = 5.35
    }
    if (code === 'KeyH' && this.vehicle) {
      this.hornUntil = this.time + 0.55
      this.p.sound?.('horn', 0.38, this.c.x, this.c.s)
    }
    return true
  }
  tick(dt) {
    const { p, d, c } = this
    if (this.panel?.open) return
    d.clock += dt
    d.time += dt
    d.cinema.real += dt
    p.time += dt
    if (this.wanted?.defeat) {
      this.wanted.tick(dt)
      return
    }
    p.evaded += dt
    if (p.state !== 'SECOND_CITY_FREE_ROAM') {
      p.events.crash = 0
      if (p.evaded >= 5) p.set('SECOND_CITY_FREE_ROAM')
      else if (p.evaded >= 0.55 && p.state !== 'PURSUIT_EVADED') p.set('PURSUIT_EVADED')
    }
    p.x = c.x
    p.s = c.s
    c.crash = 0
    if (this.transition) {
      const a = this.transition
      a.elapsed += dt
      if (!a.exit) {
        const yaw = (a.v || a.boat).yaw || 0
        this.orbit = a.orbit + delta(yaw - a.orbit) * M.smoothstep(a.elapsed / a.duration, 0, 1)
      }
      if (a.elapsed >= a.duration) finishAccess(this, a)
    } else if (
      this.collectUntil > this.time ||
      ['boarding', 'leaving'].includes(this.missions?.active?.stage)
    ) {
      this.stop()
    } else if (this.vehicle) {
      this.drive.prepare(c, dt)
      c.step(dt, this.input)
    } else if (this.boat) this.water.step(this, dt)
    else this.walker.step(this, dt)
    if ((this.vehicle || this.boat) && this.time > this.manual)
      this.orbit += delta(c.yaw - this.orbit) * (1 - Math.exp(-dt * 7))
    if (p.evaded < 9 && !this.wanted?.level) p.flight(c, dt)
    else if (!this.wanted?.level) p.heli.active = false
    p.fade = Math.max(0, p.fade - dt * 0.29)
    p.fleet.update(dt, c, p)
    if (p.time >= this.nextAI) {
      this.nextAI = p.time + 1 / 30 - 0.0001
      c.equipped = this.equipped
      c.noise = this.noise > this.time
      c.horn = this.hornUntil > this.time
      this.kit.population.step(c, p, p.time, 1 / 30, p.low ? 16 : 32)
    }
    this.missions?.tick(dt)
    this.wanted?.tick(dt)
    if (this.time > this.nextSave) {
      this.nextSave = this.time + 5
      this.remember()
    }
    if (this.waypoint && distance(c, this.waypoint) < 3) {
      const terminal = this.land.shops.some((shop) => shop.terminal === this.waypoint)
      if (!terminal || distance(c, this.waypoint) < 1.78) this.waypoint = null
    }
  }
}
