import { distance, offset } from './Terrain.js'
import { quarter } from '../city/Network.js'

export class Wanted {
  constructor(w) {
    this.w = w
    w.wanted = this
    this.clear()
    for (const name of ['arrival', 'resume']) w.addEventListener(name, () => this.clear())
  }
  clear() {
    Object.assign(this, { level: 0, arrest: 0, lost: 0, kick: 0, reload: 0, ammo: 8, next: 0, robbable: 0 })
    const p = this.w.p
    p.fleet.age = 0
    p.fleet.memory = null
    p.chasing = false
    for (const v of p.fleet.cars) if (v.police) v.active = false
  }
  report(level) {
    const w = this.w
    this.level = Math.min(5, this.level + level)
    this.last = { x: w.c.x, s: w.c.s, vx: w.c.vx, vs: w.c.vs, yaw: w.c.yaw, speed: w.c.speed }
    this.lost = 0
    this.search = false
    this.check = 0
    w.noise = w.time + 1.2
    const zone = quarter(w.c.x, w.c.s)
    const a = w.save.data
    a.rep[zone] = Math.max(-10, (a.rep[zone] || 0) - 1)
    w.save.write()
    w.notify(this.level === 1 ? 'Patrol investigating' : 'Police alerted · break line of sight')
  }
  fire() {
    const w = this.w
    if (this.reload || this.next > w.time || !w.equipped || w.mode !== 'ON_FOOT') return
    if (!this.ammo) {
      this.reload = 1.38
      return
    }
    this.next = w.time + 0.32
    this.ammo--
    this.kick = 0.11
    let point
    for (let r = 0.5; r < 35; r += 0.25) {
      point = offset({ ...w.c, yaw: w.orbit }, 0.39, r)
      point.y = w.c.y + 1.35 - r * Math.tan(w.tilt)
      if (w.land.grid.hit(point.x, point.s, 0.14) || point.y <= w.land.getRoadHeight(point.x, -point.s)) break
    }
    w.view.effects?.burst(point, 0xffbd4b)
    w.p.sound?.('pulse', 0.51, w.c.x, w.c.s)
    this.report(1)
  }
  demand(a) {
    const w = this.w
    if (!a || distance(w.c, a) > 2.8 || this.robbable > w.time || !w.equipped) return
    a.scared = true
    a.heldUntil = w.p.time + 4
    this.robbable = w.time + 55
    w.save.data.money += 85
    this.report(2)
    w.notify('Surrender   +$85  ·  Witness called patrol')
  }
  tick(dt) {
    this.kick *= Math.exp(-dt * 12)
    if (this.reload > 0 && (this.reload = Math.max(0, this.reload - dt)) === 0) this.ammo = 8
    if (!this.level) return
    const w = this.w,
      { p, c } = w
    p.chasing = true
    p.fade = Math.min(1, p.fade + dt * 1.7)
    if (w.time >= this.check) {
      this.check = w.time + 0.16
      this.near = false
      let seen = false
      for (const v of p.fleet.cars) {
        if (!v.active || !v.police) continue
        const d = distance(c, v)
        if (d < 88 && w.land.grid.clear(c, v)) {
          seen = true
          if (d < (w.vehicle ? 7 : 5)) this.near = true
        }
      }
      if (seen) {
        Object.assign(this.last, { x: c.x, s: c.s, vx: c.vx, vs: c.vs, speed: c.speed, yaw: c.yaw })
        this.lost = 0
      }
    }
    this.lost += dt
    this.search = this.lost > 2.4
    if (this.level >= 4) {
      const h = p.heli
      if (!h.active) Object.assign(h, { x: c.x - 82, s: c.s + 85, y: 53, active: true })
      h.rotor += 37 * dt
      h.x += (this.last.x + 16 - h.x) * dt
      h.s += (this.last.s + 12 - h.s) * dt
      h.y += (32 - h.y) * dt
      h.light = this.search ? 0.12 : 0.72
    }
    this.arrest = Math.max(0, this.arrest + dt * (this.near && Math.abs(c.speed) < 1.9 ? 1 : -1.6))
    if (this.arrest > 4) {
      w.missions.finish(false, 'Detained')
      w.save.data.money = Math.max(0, w.save.data.money - 120)
      w.save.write()
      w.notify('Released · fine up to $120')
      this.clear()
    } else if (this.lost > 8 + this.level * 3) {
      this.clear()
      w.notify('All clear')
    }
  }
}
