import { MathUtils } from 'three'
import { disaster as D, bridge as B } from '../config.js'
const { clamp } = MathUtils
export const TrafficState = ['normal', 'alerted', 'braking', 'evasive', 'panicked', 'disabled', 'falling']
export const laneX = (i) => (i - 1.5) * B.laneWidth
export function randomSeed(seed) {
  let n = seed | 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) | 0
    return (n >>> 0) / 4294967296
  }
}
// Reaction time plus a bounded lateral manoeuvre at the handling model's grip limit.
export function sightDistance(speed, delta) {
  return Math.max(170, Math.abs(speed) * (D.minimumReactionTime + 2 * Math.sqrt(Math.abs(delta) / 10)))
}

export class Traffic {
  reset(seed, road, retry) {
    const random = randomSeed(seed)
    this.advice = null
    this.list = []
    for (let i = 0; i < 13; i++) {
      const lane = i % 2 === 0 ? 3 : 0
      const speed = 16 + random() * 8
      const s = 127 + i * 149 + random() * 57 + (retry ? speed * 14 : 0)
      const truck = i % 6 === 3
      this.list.push({
        i,
        lane,
        x: laneX(lane),
        s,
        speed,
        cruise: speed,
        truck,
        kind: truck ? 'truck' : 'car',
        y: road.elevation(s),
        length: truck ? 10 : 4.6,
        width: truck ? 2.52 : 1.89,
        brake: 0,
        roll: 0,
        yaw: 0,
        vy: 0,
        state: 'normal',
        delay: random() * 1.5,
        style: (i + seed) % 5,
        colour: Math.floor(random() * 6),
      })
    }
    // A passing sedan and an occasional second driver use the inner lane. The left passing
    // lane stays clear on approach, including when restarting at the checkpoint.
    for (const i of [2, ...(seed % 2 ? [] : [5])]) {
      const a = this.list[i]
      a.lane = 2
      a.x = laneX(2)
      a.speed = a.cruise = 23 + i
    }
    // The faster right-lane convoy would otherwise leave a long empty
    // stretch just beyond the pier. Stagger two local drivers on those runs.
    if (seed % 2 === 0) {
      for (const [lane, station, style, speed] of [
        [0, 825, 3, 20],
        [3, 879, 2, 18],
      ]) {
        const s = station + random() * 9 + (retry ? speed * 14 : 0)
        this.list.push({
          ...this.list[0],
          i: this.list.length,
          lane,
          x: laneX(lane),
          s,
          speed,
          cruise: speed,
          y: road.elevation(s),
          delay: 0.53 + random() * 0.57,
          style,
          colour: lane === 0 ? 1 : 4,
        })
      }
    }
    const side = seed % 2 ? 1 : -1
    const offset = Math.floor(random() * 40)
    this.blockages = [
      { s: 1435 + (seed % 3) * 35, side: -side, kind: 'pole', length: 4, width: 4.5, x: -side * 6.28 },
      { s: 1650 + offset, side: -side, kind: 'container', length: 12, width: 2.8, x: -side * 1.98 },
      { s: 1654 + offset, side: -side, kind: 'trailer', length: 13, width: 2.68, x: -side * 5.65 },
      { s: 1890 + offset, side: side, kind: 'wire', length: 3, width: 3.5, x: side * 6 },
      { s: 2150, side, kind: 'steel', length: 6, width: 3.4, x: side * 6.1 },
      { s: 2485 + ((seed >> 1) % 2) * 35, side: -side, kind: 'pole', length: 5, width: 4, x: -side * 6.34 },
    ]
    for (const o of this.blockages)
      Object.assign(o, { y: road.elevation(o.s), age: -1, hit: false, sideSign: o.side })
  }
  tick(d, c, road, dt) {
    this.advice = null
    let nearest = Infinity

    const warn = (s, x, kind, side) => {
      const distance = s - c.s
      const blocked = kind === 'gap' || kind === 'container'
      // A small obstacle on the shoulder must never mask a missing lane.
      const rank = distance + (blocked ? 0 : 345)
      const range = blocked
        ? sightDistance(c.speed, Math.max(4, Math.abs(c.x) + 2))
        : Math.max(95, Math.abs(c.speed) * 2.75)
      if (rank < nearest && distance >= 0 && distance < range && (blocked || Math.abs(c.x - x) < 4.6)) {
        this.advice = { distance, kind, side, x }
        nearest = rank
      }
    }
    if (d.active) {
      for (const gap of d.structure.partial)
        if (c.s < gap.s + gap.length) warn(Math.max(gap.s, c.s), 0, 'gap', gap.side)

      for (const o of this.blockages) {
        const heavy = o.kind === 'container' || o.kind === 'trailer'
        const lead = Math.max(heavy ? 235 : 96, c.speed * (heavy ? 3.7 : 1.58) + 16)
        if (o.kind !== 'trailer') warn(o.s, o.x, o.kind, o.side)
        if (o.age < 0 && d.furthest >= o.s - lead) o.age = 0
        if (o.age < 0) continue
        const before = o.age
        o.age += dt
        const ground = road.getRoadHeight(o.x, -o.s)
        if (isFinite(ground)) o.y = ground
        else {
          o.vy = (o.vy || 0) - 9.81 * dt
          o.y += o.vy * dt
        }
        if (before < 1.28 && o.age >= 1.28 && o.kind !== 'trailer') d.emit('strike', o.x, o.y, o.s, 0.7)
        if (o.kind === 'steel' && before < 0.72 && o.age >= 0.72) d.emit('snap', o.x, o.y + 6, o.s, 1)
        if (o.age > 1.08 && o.y > 45) this.contact(c, o, d, dt)
      }
    }
    for (const a of this.list) {
      if (a.s > 3300 || a.y < -14) continue
      const distance = a.s - c.s,
        t = d.time - a.delay
      let target = a.cruise
      const old = a.state
      if (a.state !== 'falling') {
        if (a.disabled) {
          a.state = 'disabled'
          target = 0
        } else if (d.active && t > 0) {
          if (a.style === 0 || a.style === 4) {
            a.state = 'panicked'
            target = 34
          } else if (a.style === 2) {
            // Move onto the shoulder. Never sweep a faster driver's front bumper.
            a.state = 'evasive'
            target = 12
            const side = Math.sign(a.x)
            const goal = a.lane === 2 ? laneX(3) : 7.45 * side
            const free = !this.list.some(
              (b) => a !== b && Math.abs(b.s - a.s) < 16 && Math.abs(b.x - goal) < 2.6,
            )
            if (free && (distance > Math.max(44, c.speed * 1.8) || distance < -12)) {
              const move = clamp(goal - a.x, -2.15 * dt, 2.15 * dt)
              a.x += move
              a.yaw = MathUtils.damp(a.yaw, move / (dt * 20), 5, dt)
            }
          } else {
            a.state = 'braking'
            target = a.truck ? 0 : 5
            a.yaw = 0.21 * Math.sin(Math.PI * clamp(t / 2, 0, 1)) * (a.lane === 0 ? -1 : 1)
            if (t > 2.8 && a.truck) a.disabled = true
          }
          if (old === 'normal' || old === 'alerted') d.emit('traffic', a.x, a.y, a.s, 0.65)
        } else if (d.horns && a.s > c.s && distance < 540 && (a.style !== 0 || a.truck)) {
          a.state = 'alerted'
          target = d.horns === 2 ? 10 : 16
        }
        // Keep spacing and stop before blockages; vehicles already on a
        // rupturing slab fall with it.
        for (const b of this.list)
          if (b !== a && b.state !== 'falling' && b.s > a.s && b.s - a.s < 35 && Math.abs(a.x - b.x) < 2.4)
            target = Math.min(target, Math.max(0, b.speed + (b.s - a.s - 18) * 0.75))
        if (d.active)
          for (const o of this.blockages)
            if (o.age > 0 && o.s > a.s && o.s - a.s < 72 && Math.abs(o.x - a.x) < 3)
              target = Math.min(target, Math.max(0, (o.s - a.s - 14) * 0.45))
        if (c.s > a.s && c.s - a.s < 52 && Math.abs(c.x - a.x) < 2.4)
          target = Math.min(target, Math.max(0, c.speed + (c.s - a.s - 13) * 0.52))
        if (a.state === 'alerted' && a.style === 3) target = 6
        // Keep the run-up clear even for a driver who waits before impact.
        if (a.s > 2350) target = Math.min(target, Math.max(0, (2500 - a.s) * 0.42))
        a.brake = MathUtils.damp(a.brake, target < a.speed - 1 || a.disabled ? 1 : 0, 8, dt)
        a.speed += clamp(target - a.speed, -8.8 * dt, 3.2 * dt)
        a.s += a.speed * dt
        const ground = road.getRoadHeight(a.x, -a.s)
        if (!isFinite(ground) || ground < a.y - 0.5) {
          a.state = 'falling'
          a.vy = -3
        } else a.y = ground
      }
      if (a.state === 'falling') {
        a.vy -= 9.81 * dt
        a.y += a.vy * dt
        a.s += a.speed * dt
        a.roll += dt * 0.71
        if (a.y < 0 && !a.wet) {
          a.wet = true
          d.emit('water', a.x, 0, a.s, 0.35)
        }
      } else {
        if (a.disabled && d.active && Math.abs(c.x - a.x) < 2.8) warn(a.s, a.x, 'truck', Math.sign(a.x))
        this.contact(c, a, d, dt)
      }
    }
  }
  contact(c, a, d, dt) {
    if (d.reason || d.won || d.flight) return
    if (
      a.truck !== undefined &&
      !a.heard &&
      a.s - c.s < 8 &&
      a.s >= c.s &&
      c.vs - a.speed > 15 &&
      Math.abs(a.x - c.x) < 10
    ) {
      a.heard = true
      d.emit('pass', a.x, a.y, a.s, Math.min(1, (c.vs - a.speed) / 60))
    }
    const dz = a.s - c.s,
      dx = a.x - c.x
    const end = a.length * 0.5 + 2.27,
      edge = a.width * 0.5 + 0.98
    if (Math.abs(dz) > end + 2 || c.y < a.y - 1.8 || c.y > a.y + 3.5) return
    if (Math.abs(dx) > edge) {
      if (!a.passed && dz <= 0 && Math.abs(dx) < edge + 0.82 && c.speed > 20) {
        a.passed = true
        d.nearMisses++
      }
      return
    }
    if (Math.abs(dz) > end) return
    if (!a.hit) {
      c.impact = Math.max(0.36, Math.min(1, Math.abs(c.speed - (a.speed || 0)) / 42))
      d.emit('strike', a.x, a.y + 1, a.s, c.impact)
      a.hit = true
      a.passed = true
      if (a.truck !== undefined) a.disabled = true
    }
    const side = dx < 0 ? -1 : 1
    if (end - Math.abs(dz) > edge - Math.abs(dx) && Math.abs(dx) > 1.1) {
      c.x = a.x - side * edge
      c.vx = 0
      c.collide()
    } else {
      c.s = a.s - Math.sign(dz || 1) * (end + 0.005)
      c.speed = c.vs = dz > 0 ? Math.min(c.speed, a.speed || 0) : Math.max(0, c.speed)
      // Allow steering off a bumper from a standstill.
      c.x += c.steer * dt * 2.3
      c.collide()
    }
  }
}
