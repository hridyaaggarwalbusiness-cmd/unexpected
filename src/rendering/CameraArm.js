import { MathUtils as M } from 'three'
import { models } from '../vehicle/FleetModels.js'
import { curvature } from '../world/Path.js'

// Predict translation before filtering residuals. Damping absolute world
// coordinates adds metres of camera lag as speed or frame cadence changes.
export class CameraArm {
  nearby = []
  people = []
  reset() {
    this.x = this.s = this.height = this.arm = undefined
    this.hold = 0
    this.side = this.preferred = 1
  }
  follow(c, dt, height) {
    const reset = this.x === undefined || Math.abs(this.s - c.s) > 14 || Math.abs(this.x - c.x) > 12
    const predict = (old, current, velocity) =>
      reset ? current : current + M.clamp(old + velocity * dt - current, -0.36, 0.36) * Math.exp(-18 * dt)
    this.x = predict(this.x, c.x, c.vx || 0)
    this.s = predict(this.s, c.s, (c.vs || 0) / Math.max(0.25, 1 + curvature(c.s) * c.x))
    this.height = reset ? height : M.damp(this.height, height, 10, dt)
    if (reset) this.arm = undefined
  }
  // Sweep the near-plane envelope through neighbouring spatial cells.
  // Keep a short release delay when skimming jambs and passing traffic.
  probe(w, x, s, y, dx, ds, dy, ignore, radius = 0.27) {
    const len = Math.max(0.01, Math.hypot(dx, ds, dy))
    this.nearby.length = this.people.length = 0
    this.collect(w.active ? w.cars : w.kit.parked, x, s, len, ignore)
    this.collect(w.p.fleet.cars, x, s, len, ignore)
    this.collect(w.kit.boats, x, s, len, ignore)
    if (w.active) {
      for (const a of w.kit.population.pedestrians.values())
        if (!a.hidden && !a.fall && Math.abs(x - a.x) < len + 1 && Math.abs(s - a.s) < len + 1)
          this.people.push(a)
      for (const a of w.wanted?.officers || []) if (a.active && !a.down) this.people.push(a)
    }
    let safe = len
    const steps = Math.ceil(len / (radius * 0.68))
    for (let i = 1; i <= steps; i++) {
      const u = i / steps,
        px = x + u * dx,
        ps = s + u * ds,
        h = y + u * dy
      if (w.land.grid.hit(px, ps, radius, true) || this.blocked(w, px, ps, h, radius)) {
        safe = Math.max(0.04, ((i - 1) * len) / steps)
        break
      }
    }
    return safe
  }
  cast(w, x, s, y, dx, ds, dy, dt, ignore, radius = 0.27) {
    const len = Math.max(0.01, Math.hypot(dx, ds, dy))
    const safe = this.probe(w, x, s, y, dx, ds, dy, ignore, radius)
    if (this.arm === undefined) this.arm = safe
    if (safe < this.arm - 0.015) this.hold = 0.14
    else this.hold = Math.max(0, this.hold - dt)
    this.arm = Math.min(safe, this.hold ? this.arm : M.damp(this.arm, safe, 5, dt))
    return this.arm / len
  }
  collect(list, x, s, len, ignore) {
    for (const v of list)
      if (v !== ignore && v.active !== false && Math.abs(x - v.x) < len + 9 && Math.abs(s - v.s) < len + 9)
        this.nearby.push(v)
  }
  blocked(w, x, s, h, radius) {
    for (const a of this.people) {
      if ((a.x - x) ** 2 + (a.s - s) ** 2 > (radius + 0.25) ** 2) continue
      const base = a.floor ?? w.land.getRoadHeight(a.x, -a.s)
      if (h < base + 1.82 + radius && h > base - radius) return true
    }
    for (const v of this.nearby) {
      if (Math.abs(x - v.x) > 9 || Math.abs(s - v.s) > 9) continue
      const scale = v.mesh?.scale.x || 0
      const height = scale ? (v.type === 'yacht' ? 3.6 : 2.45) * scale : (models[v.model]?.[2] ?? 1.3)
      const base = scale ? 60.8 : (v.y ?? w.land.road.elevation(v.s) + (v.lift || 0))
      if (h > base + height + radius || h < base - 0.9 - radius) continue
      const a = Math.cos(v.yaw || 0),
        b = Math.sin(v.yaw || 0)
      const lateral = (x - v.x) * a - (s - v.s) * b
      const along = (x - v.x) * b + (s - v.s) * a
      if (
        Math.abs(lateral) < radius + (scale ? 1.74 * scale : 1.07) &&
        Math.abs(along) < radius + (scale ? 5.1 * scale : v.l || models[v.model]?.[0] || 2.37)
      )
        return true
    }
    return false
  }
}
