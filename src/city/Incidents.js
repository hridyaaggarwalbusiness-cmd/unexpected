import { MathUtils as M } from 'three'
import { BLOCK, clamp, random } from './Network.js'

const smooth = M.smoothstep
// Intersect the swept centre against a box expanded by the car footprint.
// The stationary dimension must overlap for the entire step.
export function swept(x0, s0, x1, s1, w, h) {
  let lo = 0,
    hi = 1
  for (let i = 0; i < 2; i++) {
    const a = i ? s0 : x0,
      v = (i ? s1 : x1) - a,
      r = i ? h : w
    if (Math.abs(v) < 1e-8) {
      if (Math.abs(a) > r) return false
      continue
    }
    const p = (-r - a) / v,
      q = (r - a) / v
    lo = Math.max(lo, Math.min(p, q))
    hi = Math.min(hi, Math.max(p, q))
  }
  return hi >= lo
}
export class Incidents {
  reset(seed) {
    const roll = random(7351 * seed + 137)
    const kinds = [
      seed % 2 ? 'jackknife' : 'intercept',
      seed % 3 ? 'rockfall' : 'tunnel',
      seed % 4 < 2 ? 'rollover' : 'intercept',
    ]
    if (seed % 4 === 3) kinds.shift()
    this.list = kinds.map((kind, i) => ({
      kind,
      s:
        { jackknife: 5360, intercept: i === 0 ? 5350 : 7110, rockfall: 5810, tunnel: 6290, rollover: 7050 }[
          kind
        ] + Math.floor(roll() * 72),
      side: roll() < 0.5 ? 1 : -1,
      age: -1,
      passed: -1,
      hit: false,
      struck: false,
      parts: [],
      fired: false,
    }))
    this.gap = ((seed % 3) - 1) * 1.45
    this.side = 0
    this.momentum = 0
    this.breach = -1
    this.fire = -1
    this.secondary = false
    this.slow = false
    this.active = null
    this.blocked = false
    this.pulse = 0
    this.crash = 0
  }
  burst(p, x, s, type, power) {
    this.crash = Math.max(this.crash, power)
    p.effect?.(x, s, type, power)
  }
  start(e, c, p) {
    // Reserve a corridor around the projected lane. Prefer the shoulder
    // with fewer approaching vehicles if either side would be safe.
    const x = clamp(c.x + c.vx * 0.88, -7, 7)
    let bias = 0
    for (const v of p.fleet.cars)
      if (v.active && Math.abs(v.s + v.speed * 1.8 - e.s) < 38) bias += Math.sign(v.x)
    e.side = Math.abs(x) > 1.25 ? -Math.sign(x) : Math.sign(bias) || e.side
    if (e.kind === 'rockfall') e.side = 1
    // Leave room for the projected track on a straight run. Once the
    // sequence starts the trajectory is fixed even if the player steers.
    e.clearance = clamp(2.93 + x, 2.95, 7.8)
    e.age = 0
    e.duration = clamp((e.s - c.s) / Math.max(1, c.vs), 1.1, 4)
    const part = (kind, x, s, w, h) =>
      e.parts.push({
        kind,
        x: x * e.side,
        s: e.s + s,
        w,
        h,
        y: 0,
        yaw: 0,
        roll: 0,
        pitch: 0,
        damage: 0,
        spin: 0,
      })
    if (e.kind === 'jackknife') {
      part('truck', 7, 7, 1.45, 2.6)
      part('trailer', 6, -2, 1.5, 6)
    } else if (e.kind === 'rockfall') {
      for (let i = 0; i < 8; i++) part('rock', 14 + i, 3 * i - 6, i < 4 ? 0.52 : 1.46, i < 4 ? 0.52 : 1.46)
    } else part(e.kind === 'tunnel' ? 'van' : 'police', 6, 0, 1.16, 2.35)
    this.active = e
  }
  animate(e, c, p, dt) {
    e.age += dt
    const t = e.age,
      k = smooth(t, 0, e.duration),
      side = e.side
    if (e.passed < 0 && c.s > e.s + 2) e.passed = 0
    if (e.passed >= 0) e.passed += dt
    const post = Math.max(0, e.passed)
    for (let i = 0; i < e.parts.length; i++) {
      const a = e.parts[i],
        ox = a.x,
        os = a.s
      a.spin += dt * 28 * (1 - k)
      if (e.kind === 'jackknife') {
        const angle = k * 0.5
        a.yaw = side * (i ? angle : -0.18 * k)
        a.s = e.s + 5 - (1 - k) * 24 - (i ? 2.3 + 6 * Math.cos(angle) : 0)
        a.x = side * (6.35 + 1.87 * k - (i ? 6 * Math.sin(angle) : 0))
        if (i) {
          a.w = 1.25 + 4.9 * Math.sin(angle)
          a.h = 6 * Math.cos(angle) + 0.8
        }
      } else if (e.kind === 'rockfall') {
        const r = clamp((t - 0.07 * i) / (e.duration * 0.82), 0, 1)
        const bounce = Math.max(0, t - 0.07 * i - e.duration * 0.82)
        a.x = 14 - (i === 4 ? 14 - e.clearance : Math.min(14 - e.clearance, 6.5 + (i % 4))) * r
        a.y = a.w + 16 * (1 - r * r) + Math.abs(Math.sin(bounce * 7)) * 2.5 * Math.exp(-bounce * 2)
        a.roll = (t * 3.8) / (1 + bounce)
        a.yaw = i + t * 0.46
      } else if (e.kind === 'tunnel') {
        a.x = side * 5.4
        a.yaw = side * 0.35
      } else {
        const roll = e.kind === 'rollover'
        const impact = smooth(post, 0, 0.59)
        a.x = side * ((roll ? 7.6 : 16) - (roll ? 4.2 : 12.8) * k + 5 * impact)
        a.s = e.s - (1 - k) * (roll ? 49 : 22) + Math.min(12, post * 22)
        a.yaw = side * (-0.38 * (1 - k) + impact * (roll ? 1.25 : 2.96))
        a.pitch = -0.12 * Math.sin(impact * Math.PI)
        a.y = roll ? Math.sin(impact * Math.PI) * 1.4 + impact * 0.93 : 0
        a.roll = side * impact * (roll ? 3.5 : 0.18)
        a.damage = impact * 0.9
      }
      if (
        !e.hit &&
        a.y < 1.55 + a.w * 0.5 &&
        swept(p.x - ox, p.s - os, c.x - a.x, c.s - a.s, a.w + 0.85, a.h + 1.82)
      ) {
        e.hit = true
        c.speed *= 0.67
        c.impact = c.crash = 0.86
        a.damage = 0.9
        this.burst(p, a.x, a.s, 'sparks', 0.87)
      }
      for (const v of p.fleet.cars) {
        if (!v.active || Math.abs(v.s - a.s) > 58 || v.s > a.s + 4) continue
        if (
          v.police &&
          post > 0 &&
          !e.struck &&
          Math.abs(v.s - a.s) < a.h + 3 &&
          Math.abs(v.x - a.x) < a.w + 1.4
        ) {
          e.struck = true
          v.damage = 0.95
          v.speed *= 0.13
          v.stun = 3.5
          this.burst(p, v.x, v.s, 'sparks', 0.75)
        } else if (!v.police || e.struck || (v.role !== 'interceptor' && e.passed < 0)) {
          // Reserve the escape lane while the interceptor commits to the gap.
          v.avoid = -side * 4.5
        }
      }
    }
    if (
      !e.fired &&
      (e.kind === 'rockfall' || e.kind === 'jackknife' || e.kind === 'tunnel' ? k > 0.64 : post > 0.29)
    ) {
      e.fired = true
      this.burst(
        p,
        e.parts[0].x,
        e.parts[0].s,
        e.kind === 'rockfall'
          ? 'dust'
          : e.kind === 'jackknife'
            ? 'spray'
            : e.kind === 'rollover'
              ? 'glass'
              : 'sparks',
        0.68,
      )
    }
    if (Math.abs(e.s - c.s) < 26) this.pulse = side * (1 - smooth(Math.abs(e.s - c.s), 4, 26))
    if (post > 1.6 || c.s < e.s - 440) this.active = null
  }
  update(c, p, dt) {
    this.pulse = 0
    this.crash *= Math.exp(-dt * 6)
    if (c.s < BLOCK - 8) this.slow = false
    if (!this.active)
      for (const e of this.list) {
        const left = e.s - c.s
        if (e.age < 0 && left >= 0 && left < clamp(c.vs * 3.25, 95, 300)) {
          this.start(e, c, p)
          break
        }
      }
    if (this.active) this.animate(this.active, c, p, dt)
    const left = BLOCK - c.s
    this.blocked = left < 400 && this.breach < 0
    if (this.blocked && p.s < BLOCK && left < 3.3) {
      const light = Math.abs(c.x - this.gap) < 2.35 || Math.abs(c.x) > 7.6
      if (c.vs < 13 && !light) {
        c.s = BLOCK - 3.31
        c.speed = c.vs = 0
        if (!this.slow) this.burst(p, c.x, BLOCK, 'sparks', 0.32)
        this.slow = true
      } else {
        this.breach = 0
        this.blocked = false
        this.side = Math.sign(c.x - this.gap) || 1
        this.momentum = clamp(c.vs / 50, 0.12, 1)
        c.speed *= light ? 0.88 : 0.64
        c.impact = 0.68 * this.momentum
        this.burst(p, c.x, BLOCK, 'glass', this.momentum)
      }
    }
    if (this.breach >= 0) {
      this.breach += dt
      // The displaced unit hits the end of the rail. Only a severe
      // secondary impact can ignite it, and only once the coupe is clear.
      if (!this.secondary && this.breach > 0.51 && this.momentum > 0.66) {
        this.secondary = true
        this.burst(p, this.side * 8.3, BLOCK + 6, 'sparks', 0.78)
      }
      if (this.secondary && this.fire < 0 && this.breach > 0.61 && c.s > BLOCK + 19) {
        this.fire = 0
        this.burst(p, this.side * 8.3, BLOCK + 6, 'fire', 1)
      }
      if (this.fire >= 0) this.fire += dt
    }
    p.d.scale = this.breach >= 0 && this.breach < 0.87 && this.momentum > 0.48 ? 0.56 : 1
  }
}
