import { distance } from './Terrain.js'
import { quarter, random } from '../city/Network.js'
import { playerShot, trace } from './Trace.js'
import { advanceOfficer, deploy } from './Officers.js'

export class Wanted {
  constructor(w) {
    this.w = w
    w.wanted = this
    this.officers = w.p.fleet.cars.filter((v) => v.police).map((car) => ({ car, id: car.id }))
    this.rng = random(947 + w.d.seed)
    for (const o of this.officers) o.rng = random(721 + o.id)
    this.reset()
    for (const name of ['arrival', 'resume']) w.addEventListener(name, () => this.reset())
  }
  reset() {
    this.clear()
    Object.assign(this, {
      hp: 100,
      ammo: 8,
      kick: 0,
      next: 0,
      robbable: 0,
      defeat: 0,
      damageAt: -10,
      flash: 0,
      patrolAt: this.w.time + 6,
    })
  }
  clear() {
    Object.assign(this, {
      level: 0,
      arrest: 0,
      lost: 0,
      search: false,
      danger: false,
      lastShot: -10,
      reload: 0,
      nextShot: 0,
      warned: false,
      surrender: false,
      alertAt: 0,
      check: 0,
      stepAt: 0,
      near: false,
      contact: false,
    })
    const p = this.w.p
    p.fleet.age = 0
    p.fleet.memory = null
    p.chasing = false
    for (const o of this.officers) {
      o.fall = null
      o.touching = false
      o.immune = 0
      o.state = 'patrol'
      o.active = o.down = o.car.active = o.car.parkedUnit = false
      o.car.dispatchAt = 0
    }
  }
  report(level) {
    const w = this.w
    if (this.defeat) return
    if (!this.level) this.alertAt = w.time
    this.level = Math.min(5, this.level + level)
    this.observe()
    this.check = 0
    w.noise = w.time + 1.2
    const zone = quarter(w.c.x, w.c.s),
      a = w.save.data
    a.rep[zone] = Math.max(-10, (a.rep[zone] || 0) - 1)
    w.save.write()
    if (this.level === level) w.notify('Police alerted · Move out of sight')
  }
  observe() {
    const { x, s, vx, vs, yaw, speed } = this.w.c
    this.last = { x, s, vx, vs, yaw, speed }
    this.lost = 0
    this.search = false
  }
  impact(hit) {
    const w = this.w,
      e = w.view?.effects
    if (hit.kind === 'water') w.kit.water?.disturb(hit.x, hit.s, w.time, 1.5)
    if (['metal', 'ground', 'stone', 'water'].includes(hit.kind)) {
      e?.burst(hit, { metal: 0xffbe61, ground: 0xbca984, stone: 0xb2afa3, water: 0xcaf4ff }[hit.kind])
      w.p.sound?.(hit.kind === 'metal' ? 'sparks' : 'ground', 0.14, hit.x, hit.s)
    }
  }
  fire() {
    const w = this.w
    if (
      this.defeat ||
      this.reload ||
      this.next > w.time ||
      !w.equipped ||
      w.mode !== 'ON_FOOT' ||
      w.transition ||
      w.panel?.open
    )
      return
    if (!this.ammo) {
      this.reload = 1.38
      return
    }
    this.next = w.time + 0.215
    this.ammo--
    this.surrender = false
    this.kick = 0.067
    this.flash = w.time + 0.084
    this.lastShot = w.time
    this.danger = true
    const { muzzle, hit } = playerShot(w)
    w.view?.effects?.emit('case', muzzle, muzzle.y, 0.68, 0xd7ac5d, w.c.yaw)
    w.p.sound?.('shot', 1, w.c.x, w.c.s)
    this.impact(hit)
    if (hit.kind === 'officer') {
      hit.body.down = true
      hit.body.since = w.time
    } else if (hit.kind === 'person') {
      Object.assign(hit.body, { scared: true, heldUntil: w.p.time + 1.5, escapeUntil: w.p.time + 7 })
    }
    this.report(hit.kind === 'officer' ? 3 : 1)
    return hit
  }
  damage(from) {
    if (this.defeat) return
    this.hp = Math.max(0, this.hp - 13)
    const w = this.w
    this.damageAt = w.time
    this.direction = Math.atan2(from.x - w.c.x, from.s - w.c.s) - w.orbit
    if (!this.hp) {
      this.defeat = w.time + 2.8
      w.equipped = w.aim = false
      w.stop()
      w.missions.finish(false, 'Injured')
      w.notify('Injured · Returning to safety')
    }
  }
  demand(a) {
    const w = this.w
    if (!a || distance(w.c, a) > 2.8 || this.robbable > w.time || !w.equipped) return
    a.scared = true
    a.heldUntil = w.p.time + 4
    this.robbable = w.time + 55
    w.save.data.money += 85
    this.report(2)
    w.notify('+$85 · A witness called the police')
  }
  // Accept only distant, unoccupied starts behind the eye or behind a wall.
  canSpawn(v) {
    const w = this.w,
      c = w.c,
      d = distance(c, v)
    if (d < 39 || d > 360) return false
    const front = (v.x - c.x) * Math.sin(w.orbit) + (v.s - c.s) * Math.cos(w.orbit)
    if (front > -0.12 * d && w.land.grid.clear(c, v)) return false
    if (w.land.grid.hit(v.x, v.s, 1.36)) return false
    return (
      !w.p.fleet.cars.some((o) => o !== v && o.active && distance(o, v) < 7) &&
      !w.cars.some((o) => distance(o, v) < 6)
    )
  }
  scan() {
    const w = this.w,
      c = w.c
    const target = { x: c.x, s: c.s, y: c.y + (w.vehicle ? 1.22 : 1.49) }
    let seen = false
    this.near = false
    for (const o of this.officers) {
      const v = o.car
      if (!v.active || o.down || o.fall) continue
      const a = o.active ? o : v,
        d = distance(a, c)
      const eye = { x: a.x, s: a.s, y: (o.active ? o.y : w.land.road.elevation(a.s)) + 1.54 }
      // Trace back from the player, excluding their occupied vehicle.
      const block = d < 87 ? trace(w, target, eye, w.vehicle || w.boat, false) : null
      const visible = block && (block.kind === 'air' || (!o.active && block.body === v))
      if (visible) {
        seen = true
        if (d < 22) this.near = true
      }
      if (!o.active) {
        o.state = this.search ? 'search' : !visible ? 'investigate' : v.id % 2 ? 'intercept' : 'pursue'
        if (
          Math.abs(v.speed) < 0.72 &&
          distance(v, this.last) < 45 &&
          !w.boat &&
          Math.abs(this.last.speed) < 5
        )
          deploy(w, v, o)
      }
      if (visible && !o.visible) o.next = Math.max(o.next || 0, w.time + 0.63)
      o.visible = visible
    }
    if (seen) this.observe()
    if (this.near && !this.warned) {
      w.notify('Police · Stop and holster with Q or escape')
      this.warned = true
    }
    if (this.near && w.equipped && w.time - this.alertAt > 2.2) this.danger = true
  }
  tick(dt) {
    const w = this.w,
      { p, c } = w
    this.kick *= Math.exp(-dt * 12)
    if (!w.equipped) this.reload = 0
    if (this.reload > 0 && (this.reload = Math.max(0, this.reload - dt)) === 0) this.ammo = 8
    if (this.defeat) {
      if (w.time >= this.defeat) {
        w.resume()
        w.notify('Recovered · 100 HP')
      }
      return
    }
    if (!this.level) {
      if (this.hp < 100 && w.time > this.damageAt + 8) this.hp = Math.min(100, this.hp + dt * 5)
      return
    }
    p.chasing = true
    p.fade = Math.min(1, p.fade + dt * 1.7)
    this.lost += dt
    this.search = this.lost > 2.4
    if (this.search) this.last.speed = this.last.vx = this.last.vs = 0
    if (w.time >= this.check) {
      this.check = w.time + 0.11
      this.scan()
    }
    if (this.level >= 4) {
      const h = p.heli
      if (!h.active) Object.assign(h, { x: c.x - 82, s: c.s + 85, y: 53, active: true })
      h.rotor += 37 * dt
      h.x += (this.last.x + 16 - h.x) * dt
      h.s += (this.last.s + 12 - h.s) * dt
      h.y += (32 - h.y) * dt
      h.light = this.search ? 0.12 : 0.72
    } else if (p.evaded >= 9) p.heli.active = false
    if (w.time < this.stepAt) return
    const step = 1 / 30
    this.stepAt = w.time + step - 0.00001
    this.surrender = !w.equipped && Math.abs(c.speed) < 0.5 && w.input.held.has('KeyZ')
    this.contact = false
    for (const o of this.officers) if (o.active) advanceOfficer(w, o, step)
    if (this.defeat) return
    this.arrest = this.contact
      ? this.arrest + step * (this.surrender ? 2.4 : 1)
      : Math.max(0, this.arrest - step * 2)
    if (this.arrest >= 2.6) {
      w.missions.finish(false, 'Arrested')
      const fine = Math.min(120, w.save.data.money)
      w.save.data.money -= fine
      w.save.write()
      w.notify('Released · Fine $' + fine)
      this.clear()
    } else if (this.lost > 6 + this.level * 2) {
      this.level--
      if (this.level) this.lost = 5 + this.level * 2
      else {
        this.clear()
        w.notify('All clear')
      }
    }
  }
}
