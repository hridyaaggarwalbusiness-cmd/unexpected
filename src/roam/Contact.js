import { models } from '../vehicle/FleetModels.js'
import { delta } from '../city/Network.js'
import { move } from './Terrain.js'

const coupe = [2.32, 1]
// Swept separating axes of two oriented rectangles. Times are fractions
// of the remaining fixed step. A negative entry denotes existing overlap.
function sweep(hit, a, dx, ds, b, width, length, yaw) {
  const x = a.x - b.x,
    s = a.s - b.s
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  let enter = -Infinity,
    leave = 1,
    penetration = Infinity
  let nx, ns, px, ps
  for (let i = 0; i < 4; i++) {
    const u = i === 0 ? a.cos : i === 1 ? a.sin : i === 2 ? cos : sin
    const v = i === 0 ? -a.sin : i === 1 ? a.cos : i === 2 ? -sin : cos
    const radius =
      a.w * Math.abs(u * a.cos - v * a.sin) +
      a.l * Math.abs(u * a.sin + v * a.cos) +
      width * Math.abs(u * cos - v * sin) +
      length * Math.abs(u * sin + v * cos)
    const separation = x * u + s * v,
      speed = dx * u + ds * v
    const depth = radius - Math.abs(separation)
    if (depth < penetration) {
      penetration = depth
      const sign = Math.sign(separation) || 1
      px = sign * u
      ps = sign * v
    }
    if (Math.abs(speed) < 1e-10) {
      if (depth <= 0) return
      continue
    }
    const center = -separation / speed,
      extent = radius / Math.abs(speed)
    if (center - extent > enter) {
      enter = center - extent
      nx = -Math.sign(speed) * u
      ns = -Math.sign(speed) * v
    }
    leave = Math.min(leave, center + extent)
    if (enter > leave) return
  }
  if (leave < 0 || enter > hit.t) return
  if (enter < 0) {
    if (penetration <= 0 || (hit.t === 0 && penetration <= hit.depth)) return
    nx = px
    ns = ps
  }
  hit.t = Math.max(0, enter)
  hit.nx = nx
  hit.ns = ns
  hit.depth = Math.max(0, penetration)
  hit.body = b
}

export class Contacts {
  box = {}
  hit = {}
  reset() {
    this.contacts = new WeakMap()
    this.slide = 0
    this.stuck = 0
    this.last = null
    this.lost = 0
  }
  constructor() {
    this.reset()
  }
  find(w, c, dx, ds) {
    const a = this.box,
      hit = this.hit
    const size = models[w.vehicle.model] || coupe
    a.w = size[1]
    a.l = size[0]
    a.x = c.x
    a.s = c.s
    a.cos = Math.cos(c.yaw)
    a.sin = Math.sin(c.yaw)
    hit.t = 1
    hit.body = null
    hit.depth = 0
    const list = w.land.grid.near(c.x, c.s)
    if (list) for (const b of list) sweep(hit, a, dx, ds, b, b.w, b.d, 0)
    for (let i = 0; i < 2; i++)
      for (const b of i ? w.p.fleet.cars : w.cars) {
        if (b === w.vehicle || b.active === false || Math.abs(c.x - b.x) > 9 || Math.abs(c.s - b.s) > 9)
          continue
        const [l, width] = models[b.model] || coupe
        sweep(hit, a, dx, ds, b, width, l, b.yaw || 0)
      }
    return hit
  }
  advance(w, c, dt) {
    const reverse = c.speed < 0 ? -1 : 1
    this.slide *= Math.exp(-6 * dt)
    if (this.slide) {
      c.vx = c.speed * Math.sin(c.travelYaw + this.slide)
      c.vs = c.speed * Math.cos(c.travelYaw + this.slide)
    }
    let remaining = dt,
      recovery = 0.095,
      touched = false
    for (let i = 0; i < 3 && remaining > 0; i++) {
      const dx = c.vx * remaining,
        ds = c.vs * remaining
      const { body, nx, ns, t, depth } = this.find(w, c, dx, ds)
      if (!body) {
        if (w.land.outside(c.x + dx, c.s)) c.vx = 0
        if (w.land.outside(c.x, c.s + ds)) c.vs = 0
        move(c, c.vx * remaining, c.vs * remaining)
        break
      }
      const push = Math.min(recovery, depth + 0.0005)
      recovery -= push
      move(c, t * dx + nx * push, t * ds + ns * push)
      remaining *= 1 - t
      const incoming = Math.max(0, -(c.vx * nx + c.vs * ns))
      // Keep an independent separation interval for each surface. A
      // corner can produce alternating wall contacts within one tick.
      const began = !(this.contacts.get(body) > w.time)
      this.contacts.set(body, w.time + 0.12)
      if (incoming > 2 && began) {
        c.crash = Math.min(1, incoming / 19)
        c.impact = Math.max(c.crash, c.impact)
        w.collision(c.crash)
      }
      touched = true
      this.last = body
      this.lost = 0
      c.vx += incoming * nx
      c.vs += incoming * ns
      if (depth > push && !incoming) {
        if (dx * nx + ds * ns > 0) move(c, dx, ds)
        break
      }
    }
    if (!touched && (this.lost += dt) > 0.12) this.last = null
    c.speed = reverse * Math.hypot(c.vx, c.vs)
    if (Math.abs(c.speed) < 0.12) this.slide = 0
    else if (touched) this.slide = delta(Math.atan2(c.vx * reverse, c.vs * reverse) - c.travelYaw)
    const pinned = this.last && Math.abs(c.speed) < 0.36
    if (pinned && (w.input.gas || w.input.brake)) this.stuck += dt
    else if (Math.abs(c.speed) > 0.36 || this.stuck <= 1.5) this.stuck = 0
    if (pinned && w.input.brake && !w.input.gas && !c.reverse) {
      c.reverse = true
      c.throttle = c.brake = 0
    }
    if (pinned && w.input.turn) {
      const turn = dt * w.input.turn * reverse * 0.43
      c.travelYaw += turn
      c.yaw += turn
    }
  }
}
