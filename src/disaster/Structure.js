import { bridge as B, car, disaster as D } from '../config.js'
import { MathUtils } from 'three'
const { smoothstep, clamp } = MathUtils
export const State = {
  INTACT: 0,
  STRESSED: 1,
  FRACTURED: 2,
  UNSTABLE: 3,
  DETACHED: 4,
  FALLING: 5,
  SUBMERGED: 6,
}
const { INTACT, STRESSED, FRACTURED, UNSTABLE, DETACHED, FALLING, SUBMERGED } = State
export const sideIndex = (x) => (x < 0 ? 0 : 1)
// Centre-of-mass ballistic estimate. The live test uses axle contacts.
export const minimumJumpSpeed = Math.sqrt(
  (car.gravity * D.jumpGap ** 2 * (1 + D.rampSlope ** 2)) / (2 * (D.jumpGap * D.rampSlope - D.landingRise)),
)
const slab = () => ({
  age: -1,
  state: INTACT,
  drop: 0,
  slope: 0,
  bank: 0,
  crack: 0,
  shock: 0,
  pattern: 0,
  side: 0,
})

export class Structure {
  constructor(road) {
    this.road = road
    this.panels = road.segments.map((seg) => (seg.panels = [slab(), slab()]))

    this.hangers = []
    const anchors = [0, ...D.supports, B.length]
    for (let k = 1; k < anchors.length; k++) {
      const a = anchors[k - 1],
        span = anchors[k] - a
      const count = Math.round(span / B.hangerSpacing)
      for (let i = 0; i < count; i++) {
        const s = a + (span * i) / count
        const rec = [
          { side: -1, s },
          { side: 1, s },
        ]
        this.hangers.push(rec)
      }
    }
    road.structure = this
  }
  reset(seed) {
    this.seed = seed
    this.tower = 0
    this.time = -1
    this.shockTime = -1
    this.ramp = 0
    this.rampAge = 0
    this.releaseTime = Infinity
    this.unloaded = false
    for (let i = 0; i < this.panels.length; i++)
      for (let j = 0; j < 2; j++) {
        const p = this.panels[i][j]
        Object.assign(p, slab(), { pattern: (i * 7 + j + seed) % 5, side: j ? 1 : -1 })
        p.delay = ((seed * 17 + i * 31) % 13) / 32 + (j === (i + seed) % 2 ? 0.21 : 0)
        p.front = false
        p.broken = false
        p.started = false
        p.wet = false
      }
    this.weak = []
    for (const pair of this.hangers)
      for (const h of pair) {
        const { s, side } = h
        const dist = Math.abs(s - D.supports[1])
        const last = Math.abs(s - D.supports[3])
        h.snap = Infinity
        h.trigger = Infinity
        h.last = Infinity
        h.sounded = false
        if (s > D.jumpStart - 16 && s < D.farEdge + 16)
          h.trigger = D.jumpStart - 352 + (Math.floor(s + side * 5) % 29)
        else if (dist < 145 && (Math.round(s / 12) + seed + (side > 0 ? 1 : 0)) % 3 !== 0)
          h.snap = 1.46 + dist * 0.012 + ((Math.floor(s) + seed) % 7) * 0.066
        else if (last < 132) h.last = 0.01 + last * 0.006
        else if (s > 1260 && s < 3160 && (Math.round(s / 12) + seed + (side > 0 ? 3 : 0)) % 6 === 2)
          h.trigger = s - 96
        else continue
        this.weak.push(h)
      }
    this.partial = [
      { s: 2180, side: seed % 2 ? 1 : -1, length: 80 },
      { s: 2540, side: seed % 2 ? -1 : 1, length: 60 },
    ]
    for (const gap of this.partial) {
      for (let s = gap.s; s < gap.s + gap.length; s += 20)
        this.panels[s / 20][sideIndex(gap.side)].broken = true
    }
  }
  // State advances only on fixed ticks. Collision and rendering read the same
  // panel transform, including the buckled lip.
  evolve(p, age, s, d) {
    const before = p.state
    p.age = age
    const a = age - D.vibrationDuration,
      b = a - D.fractureDuration,
      t = b - D.detachmentDuration
    const hinge = clamp(b / D.detachmentDuration, 0, 1) ** 2
    const free = Math.max(0, t)
    const fall = free * (1.7 + 0.5 * car.gravity * free)
    const direction = p.pattern % 2 ? 1 : -1
    const twist = p.pattern === 2 ? 0.34 : p.pattern === 1 ? -0.31 : 0.1
    p.crack = smoothstep(a, 0, D.fractureDuration)
    p.bank = p.side * (0.004 * Math.sin(24 * age) - twist * hinge - free * (0.09 + 0.032 * p.pattern))
    p.slope = direction * (hinge * (p.pattern === 3 ? 0.22 : 0.084) + free * (p.pattern === 3 ? 0.33 : 0.148))
    p.drop = 0.035 * Math.sin(age * 29) + 0.06 * p.crack + hinge * 2.6 + fall
    p.state =
      age < D.vibrationDuration
        ? STRESSED
        : b < 0
          ? FRACTURED
          : t < 0
            ? UNSTABLE
            : t < 0.13
              ? DETACHED
              : p.drop < 100
                ? FALLING
                : SUBMERGED
    if (this.unloaded && s > D.jumpStart - 180 && s < D.jumpStart) {
      const dt = Math.max(0, d.time - this.releaseTime)
      const rotation = Math.min(1, dt * dt * 0.94 + dt * 0.16 + Math.max(0, b) ** 2 * 0.43)
      p.bank -= p.side * rotation * (0.31 + 0.073 * p.pattern)
      p.slope -= rotation * 0.34
    }
    const y = this.road.elevation(s),
      x = p.side * 6
    if (before < FRACTURED && p.state >= FRACTURED) d.emit('break', x, y, s, 1)
    if (before < UNSTABLE && p.state >= UNSTABLE) d.emit('snap', p.side * 10.69, y + 2, s, 1)
    if (before < DETACHED && p.state >= DETACHED) {
      d.emit('fall', x, y - 3, s, 1)
      d.emit('tear', p.side * 2, y - 0.7, s - 9, 1)
    }
    if (!p.wet && p.drop + 5.5 * Math.abs(p.bank) + 10 * Math.abs(p.slope) >= y - 2) {
      p.wet = true
      d.emit('water', x, 0, s, Math.min(1.4, (1.7 + car.gravity * free) / 32))
    }
  }
  unload(d) {
    this.unloaded = true
    for (const p of this.panels[D.jumpStart / 20 - 1]) {
      p.started = true
      p.age = 1.4
    }
    d.emit('tear', -4, 62, D.jumpStart - 1, 1)
  }
  release(d) {
    this.releaseTime = d.time
    for (const pair of this.hangers)
      for (const h of pair) {
        if (h.s < 2890 || h.s > D.jumpStart || h.snap < d.time) continue
        h.snap = d.time + (D.jumpStart - h.s) * 0.001 + h.side * 0.026 + 0.03
        h.sounded = false
        if (!this.weak.includes(h)) this.weak.push(h)
      }
    for (const side of [-1, 1]) {
      d.emit('snap', side * 10, 72, D.jumpStart - 14, 1)
      d.emit('tear', side * 7, 62, D.jumpStart - 6, 1)
    }
  }
  tick(d, c, dt) {
    const t = (this.time = d.time)
    this.tower = smoothstep(t, 1.18, 8.8) * 0.124 + smoothstep(t, 8, 19) * 0.08
    for (const h of this.weak) {
      if (h.sounded) continue
      if (d.furthest >= h.trigger || t >= h.snap || t >= d.lastBeam + h.last) {
        h.snap = t
        h.sounded = true
        d.emit('snap', h.side * 10.69, this.road.elevation(h.s) + 1, h.s, 0.96)
      }
    }
    for (const gap of this.partial) {
      const s = gap.s + 19
      if (!gap.chips && c.s >= s - Math.max(19, c.vs * 0.82) && c.s < s) {
        gap.chips = true
        d.emit('graze', gap.side * 9.5, this.road.elevation(s) + 1.6, s, 0.3)
      }
    }
    const shockRadius = Math.max(0, t - 0.56) * 320
    for (let i = 0; i < this.panels.length; i++) {
      const seg = this.road.segments[i],
        s = seg.start + 10
      const wave = (shockRadius - Math.abs(s - D.supports[1])) / 320
      for (let j = 0; j < 2; j++) {
        const p = seg.panels[j]
        if (p.state === SUBMERGED) continue
        p.shock = wave >= 0 && wave < 2 ? 0.185 * Math.sin(18 * wave) * Math.exp(-2.4 * wave) : 0
        if (!p.started) {
          if (s >= D.farEdge) continue
          const sever = s > D.jumpStart && d.furthest >= D.jumpStart - 325
          const partial = p.broken && d.furthest >= s - Math.max(175, c.speed * (3.08 + p.delay) + 22)
          const lead = D.vibrationDuration + D.fractureDuration + D.detachmentDuration
          const rupture =
            t >= D.collapseInitialDelay &&
            s <= d.collapseDistance + d.collapseSpeed * (lead + p.delay) &&
            s > 520
          // The struck span pulls apart as soon as the player clears it.
          // Cap the tear behind a slow player so the reaction window survives.
          const support = t >= 3.1 && Math.abs(s - D.supports[1]) < 122 && s < d.furthest - 56
          const exit = s > 2880 && s < D.jumpStart - 20 && s < d.furthest - 16
          if (!sever && !partial && !rupture && !support && !exit) continue
          p.age = exit ? 1.48 - p.delay * 0.36 : rupture && s < 716 ? -p.delay - (716 - s) * 0.019 : -p.delay
          p.front = rupture && !partial && !sever
          p.started = true
        }
        if (p.started) {
          p.age += dt
          if (p.age >= 0) this.evolve(p, p.age, s, d)
        }
      }
    }
    if (d.furthest >= D.jumpStart - 318) {
      this.rampAge += dt
      this.ramp = smoothstep(this.rampAge, 0.62, 2.44)
      if (this.rampAge >= 1.14 && this.rampAge - dt < 1.14) {
        d.emit('fracture', 0, 61, D.jumpStart, 1)
        for (const side of [-1, 1]) d.emit('tear', side * 5, 62, D.jumpStart, 0.9)
      }
    }
    if (this.shockTime < 0 && shockRadius >= Math.abs(c.s - D.supports[1])) {
      this.shockTime = t
      d.emit('shock', c.x, c.y, c.s, 1)
      for (const w of c.suspension.wheels) w.vy += 1.17
      c.contacts = 0
    }
  }
  rise(s) {
    const distance = clamp(s - D.jumpStart + D.rampLength, 0, D.rampLength)
    const curve = Math.min(distance, D.rampTransition)
    return this.ramp * D.rampSlope * ((0.5 * curve * curve) / D.rampTransition + distance - curve)
  }
  panel(x, s, seg) {
    return seg.panels[sideIndex(x)]
  }
  height(x, s, seg, p) {
    if (this.time < 0) return 0
    const ds = s - seg.start - 10
    const wave = p.shock
    const lip = seg.start < D.jumpStart ? this.rise(s) : 0
    const bend =
      smoothstep(this.time, 1, 3.5) *
      (0.32 * Math.sin((s - 1640) * 0.054) * smoothstep(s, 1490, 1710) * (1 - smoothstep(s, 2640, 2780)) +
        0.053 * x * Math.sin(s * 0.043) * smoothstep(s, 1800, 2130) * (1 - smoothstep(s, 2650, 2780)))
    return lip + bend + wave - p.drop + (x - 5.5 * p.side) * p.bank + ds * p.slope
  }
}
