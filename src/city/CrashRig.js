import { clamp, MOTORWAY, BORDER } from './Network.js'

export const AI = 'AI_DRIVING'
export const driving = (v) => !v.authority || v.authority === AI || v.authority === 'LOSS_OF_CONTROL'
export function resetBody(v) {
  Object.assign(v, {
    detached: null,
    lastBounce: 0,
    playerContact: 0,
    touchingPlayer: false,
    overlapsPlayer: false,
    authority: AI,
    vy: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    lift: 0,
    agePhysical: 0,
    groundHits: 0,
    hit: 0,
    damage: 0,
    compression: 0,
    spin: 0,
    roll: 0,
    pitch: 0,
    crush: '',
    vx: 0,
    vs: 0,
    scrape: 0,
    steer: 0,
    stun: 0,
  })
}
// Half width, half length, centre of mass, mass. A row of overlapping
// spheres follows yaw, including on the kingpin and the overhanging tail.
const sizes = {
  bus: [1.18, 4.6, 1.19, 10300],
  truck: [1.19, 2.48, 1.05, 7600],
  trailer: [1.34, 6, 1.55, 16800],
  van: [1.04, 2.56, 0.84, 2480],
  suv: [1, 2.45, 0.76, 2130],
  hatch: [0.91, 1.99, 0.56, 1290],
  patrolSUV: [1, 2.48, 0.76, 2280],
  interceptor: [0.99, 2.42, 0.55, 1740],
  police: [0.99, 2.41, 0.61, 1860],
  sport: [0.96, 2.32, 0.6, 1580],
  sedan: [0.96, 2.32, 0.6, 1580],
  player: [1, 2.32, 0.5, 1540],
}
function shape(v) {
  const [r, l, h, m] = sizes[v.model ?? v.kind] ?? sizes.player
  v.r = v.kind === 'rock' ? v.w : r
  v.l = v.kind === 'rock' ? v.w : l
  v.com = h
  v.mass = m
  v.inertia = (m * (v.l * v.l + v.r * v.r)) / 3
  v.steps = Math.ceil((2 * (v.l - v.r)) / v.r)
}
export function launch(v, nx, ns, speed, arm, stunt = false) {
  if (v.fixed) return
  if (driving(v)) {
    v.authority = 'PHYSICAL_IMPACT'
    v.agePhysical = 0
    v.compression = 0.085
    v.wy = clamp(((arm * speed * v.mass) / v.inertia) * 0.14, -2.5, 2.5)
    v.wx = clamp(ns * speed * 0.009, -0.45, 0.45)
    const sign = Math.sign(nx || arm || v.x) || 1
    const lift = stunt ? clamp(speed * 0.072, 3.85, 4.55) : clamp((speed - 14) * 0.08, 0, 3.7)
    v.vy = lift
    v.wz = sign * (stunt ? 3.65 + Math.min(1.12, speed * 0.017) + Math.abs(arm) * 0.23 : lift * 0.79)
    v.airborne = lift > 0
  }
}
function advance(v, dt, p) {
  if (v.authority === 'WRECKED' || v.authority === 'DISABLED') return
  v.agePhysical += dt
  v.compression *= Math.exp(-13 * dt)
  v.x += v.vx * dt
  v.s += v.vs * dt
  v.yaw += v.wy * dt
  v.roll += v.wz * dt
  v.pitch += v.wx * dt
  v.spin += (v.speed * dt) / 0.35
  v.vy -= 9.81 * dt
  v.lift += v.vy * dt
  // Support distance below the centre of mass. Rotate about the COM,
  // never about a corner or the tyre contact plane.
  const floor =
    Math.abs(Math.sin(v.roll)) * v.r +
    Math.abs(Math.cos(v.roll)) * v.com +
    Math.abs(Math.sin(v.pitch)) * v.l * 0.72 -
    v.com
  if (v.lift > floor + 0.004 || v.vy > 0) {
    v.authority = Math.abs(v.roll) > 0.52 ? 'ROLLOVER' : 'AIRBORNE'
    v.wy *= 1 - 0.46 * dt
    v.wx *= 1 - 2 * dt
  } else {
    v.lift = floor
    if (v.vy < -1.15 && v.agePhysical - (v.lastBounce || 0) > 0.16) {
      v.groundHits++
      v.lastBounce = v.agePhysical
      v.compression = 0.09
      p.events.burst(p, v.x, v.s, 'ground', clamp(-v.vy * 0.18, 0.2, 1), v.vx, v.vs)
      v.vy *= -0.24
      v.wz *= 0.74
    } else v.vy = 0
    v.authority = 'SLIDING'
    v.wx += (-34 * v.pitch - 9 * v.wx) * dt
    v.wz += (-6 * Math.sin(2 * v.roll) - 3 * v.wz) * dt
    v.wy *= 1 - 2 * dt
    const drag = Math.max(0, 1 - (10 * dt) / Math.max(0.01, v.speed))
    v.vx *= drag
    v.vs *= drag
    if (v.speed > 3 && (v.scrape -= dt) <= 0) {
      p.effect?.(v.x, v.s, 'scrape', Math.min(1, v.speed * 0.04), v.vx, v.vs)
      v.scrape = 0.065
    }
    if (v.speed < 0.45 && Math.abs(v.wz) < 0.15) {
      v.authority = v.damage > 0.65 ? 'WRECKED' : 'DISABLED'
      v.speed = v.vx = v.vs = 0
    }
  }
  v.speed = Math.hypot(v.vx, v.vs)
}
function rail(v, p) {
  if (v.fixed || v.s < MOTORWAY + 10 || v.s > BORDER || v.ramp) return
  const side = Math.sign(v.x),
    extent = v.r + (v.l - v.r) * Math.abs(Math.sin(v.yaw))
  const edge = (p.tunnel > 0.5 ? 9.6 : 9.7) - extent
  if (Math.abs(v.x) <= edge) return
  v.x = side * edge
  const normal = v.vx * side
  if (normal <= 0) return
  v.vx = -side * normal * 0.21
  if (driving(v)) {
    const severe = v.event || normal > 5
    if (severe) {
      launch(v, -side, 0, normal, side * v.l * 0.7)
      v.damage = 0.73
      v.detached = { x: v.x, s: v.s, vx: v.vx, vs: v.vs, yaw: v.yaw, side }
      v.crush = 'front'
      v.vs *= 0.74
      v.wy = side * 0.44
      v.wz = -side * 0.36
      p.events.contact(v, null, normal, p)
    } else {
      v.offset = v.x
      v.target = side * 5
    }
  }
  if (normal > 1) p.events.burst(p, side * 9.5, v.s, 'sparks', Math.min(1, normal * 0.15), v.vx, v.vs)
}
// Earliest time of impact between compound lobes in relative space.
function sweep(a, b, out) {
  const dx = a.x - b.x,
    ds = a.s - b.s
  const ux = dx - (a.ox - b.ox),
    us = ds - (a.os - b.os)
  const vv = ux * ux + us * us,
    r = a.r + b.r
  if (!swept(dx - ux, ds - us, dx, ds, a.l + b.l, a.l + b.l)) return false
  if ((a.kind === 'rock' && a.y > a.r + 1.42) || (b.kind === 'rock' && b.y > b.r + 1.42)) return false
  if (Math.abs((a.lift || 0) - (b.lift || 0)) > 1.48 && !a.fixed && !b.fixed) return false
  let first = 2,
    best = Infinity
  for (let i = 0; i <= a.steps; i++) {
    const av = (a.l - a.r) * ((2 * i) / (a.steps || 1) - 1)
    for (let j = 0; j <= b.steps; j++) {
      const bv = (b.l - b.r) * ((2 * j) / (b.steps || 1) - 1)
      const x = dx + av * a.sin - bv * b.sin - ux,
        s = ds + av * a.cos - bv * b.cos - us
      const d = x * x + s * s - r * r,
        dot = x * ux + s * us
      const det = dot * dot - vv * d
      if (d > 0 && (dot >= 0 || det < 0 || !vv)) continue
      const t = d <= 0 ? 0 : (-dot - Math.sqrt(det)) / vv
      if (t > 1 || t > first || (t === first && d >= best)) continue
      first = t
      best = d
      const len = Math.hypot(x + t * ux, s + t * us) || 1
      out.x = (x + t * ux) / len
      out.s = (s + t * us) / len
      out.a = av * (a.cos * out.x - a.sin * out.s)
      out.b = bv * (b.cos * out.x - b.sin * out.s)
      out.depth = Math.max(0, r - len - (1 - t) * (ux * out.x + us * out.s))
    }
  }
  return first <= 1
}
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
const order = (a, b) => a.s - b.s
export class CrashRig {
  bodies = []
  contact = {}
  begin(p, c) {
    const list = this.bodies
    list.length = 0
    for (const v of p.fleet.cars)
      if (v.active) {
        v.ox = v.x
        v.os = v.s
      }
    for (const v of p.events.bodies) {
      v.ox = v.x
      v.os = v.s
    }
    c.ox = p.x
    c.os = p.s
  }
  solve(dt, p, c) {
    const list = this.bodies
    list.push(c)
    for (const v of p.fleet.cars) if (v.active && Math.abs(v.s - c.s) < 320) list.push(v)
    for (const v of p.events.bodies) if (Math.abs(v.s - c.s) < 350) list.push(v)
    for (const v of list) {
      if (!v.mass) shape(v)
      if (v !== c && (!driving(v) || v.event)) v.hit = Math.max(0, v.hit - dt)
      if (v !== c) {
        v.overlapsPlayer = false
        if (!driving(v)) advance(v, dt, p)
        else if (!v.parked) {
          v.vx = clamp((v.x - v.ox) / dt, -100, 100)
          v.vs = clamp((v.s - v.os) / dt, -100, 100)
        }
        rail(v, p)
      }
      v.sin = Math.sin(v.yaw)
      v.cos = Math.cos(v.yaw)
    }
    if (c.s > MOTORWAY && c.s < BORDER && c.crash > 0.13)
      p.events.burst(p, c.x, c.s, 'sparks', c.crash, c.vx, c.vs)
    list.sort(order)
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        let a = list[i],
          b = list[j]
        if (b.s - a.s > 15) break
        if ((a.fixed && b.fixed) || (a.parked && b.parked)) continue
        if (a.fixed || (b === c && a !== c)) [a, b] = [b, a]
        if (!sweep(a, b, this.contact)) continue
        this.resolve(a, b, p, c, this.contact)
      }
    for (const v of list) if (v !== c) v.touchingPlayer = v.overlapsPlayer

  }
  resolve(a, b, p, c, n) {
    const player = a === c
    const repeat = player && (b.touchingPlayer || b.playerContact > p.time)
    if (player) b.overlapsPlayer = true
    const dx = a.vx - b.vx,
      ds = a.vs - b.vs
    const closing = -(dx * n.x + ds * n.s)
    const stop = player && b.parked && !b.weak && c.vs < 13
    if (stop && c.vs >= 0) {
      c.s = Math.min(c.s, c.os)
      c.speed = c.vx = c.vs = 0
      if (!p.events.slow) p.events.burst(p, c.x, c.s, 'sparks', 0.27)
      p.events.slow = true
      return
    }
    const invA = 1 / a.mass,
      invB = b.fixed ? 0 : 1 / b.mass
    const share = invA / (invA + invB)
    if (n.depth > 0.001) {
      const push = Math.min(player && b.fixed ? 0.14 : 0.55, n.depth)
      if (!player || b.fixed) {
        a.x += n.x * push * share
        a.s += n.s * push * share
      }
      if (!b.fixed) {
        const mx = -n.x * push * (player ? 1 : 1 - share),
          ms = -n.s * push * (player ? 1 : 1 - share)
        b.x += mx
        b.s += ms
        if (driving(b) && b.lane) {
          b.offset += mx * b.lane.ds - ms * b.lane.dx
          b.u += ms * b.lane.ds + mx * b.lane.dx
        }
      }
    }
    if (closing < 0.25 || (repeat && !b.fixed)) return
    // A rock wedged against the outer wall must not pin the car forever.
    if (player && b.kind === 'rock' && !b.loose) {
      b.loose = { x: b.x, s: b.s, t: 0, vs: clamp(c.vs * 0.32, 4, 23) }
    }
    const j =
      (closing * 1.13) / (invA + invB + (n.a * n.a) / a.inertia + (b.fixed ? 0 : (n.b * n.b) / b.inertia))
    const friction = clamp((ds * n.x - dx * n.s) / (invA + invB), -0.3 * j, 0.3 * j)
    const fx = j * n.x + friction * n.s,
      fs = j * n.s - friction * n.x
    const force = clamp(closing / 37, 0.06, 1)
    const impact = (v, k, arm, other) => {
      if (v.fixed) return
      const parked = v.parked
      const stunt =
        (parked && player && c.vs > 33) ||
        !!(v.event && v.police && other.event === v.event && !other.retired && !v.retired)
      if (v === c) {
        if (!repeat) b.playerContact = p.time + 0.68
        const yaw = c.travelYaw
        const normal = c.vx * n.x + c.vs * n.s
        if (b.fixed) {
          c.vx -= Math.min(0, normal) * n.x
          c.vs -= Math.min(0, normal) * n.s
          c.speed = Math.sign(c.speed) * Math.hypot(c.vx, c.vs)
          if (Math.abs(c.speed) > 1)
            c.travelYaw = clamp(Math.atan2(c.vx * Math.sign(c.speed), c.vs * Math.sign(c.speed)), -0.52, 0.52)
          if (repeat) return
        } else {
          if (fs * c.vs + fx * c.vx < 0)
            c.speed *= 1 - clamp((j * invA) / Math.max(1, Math.abs(c.speed)), 0.008, b.weak ? 0.19 : 0.28)
          c.travelYaw += clamp((fx * Math.cos(yaw) - fs * Math.sin(yaw)) * invA * 0.003, -0.054, 0.054)
        }
        if (b.tactic && !repeat) {
          p.fleet.contacts++
          p.fleet.attack = null
          b.state = 'RECOVER'
          c.slip += clamp(fx * invA * 0.023, -0.065, 0.065)
          if (b.tactic === 'QUARTER') c.yawRate += Math.sign(fx) * clamp(14 / c.speed, 0.13, 0.36)
          if (fs > 0) c.speed = Math.min(86.1, c.speed + Math.min(1.6, fs * invA))
          p.events.burst(p, c.x - n.x, c.s - n.s * 1.8, 'scrape', 0.72, c.vx, c.vs)
        }
        c.impact = c.crash = force
        return
      }
      if (v.hit > 0 && driving(v) && !stunt && !parked) return
      v.damage = Math.max(v.damage, stunt ? 0.95 : force)
      v.crush = k * (n.s * v.cos + n.x * v.sin) < 0 ? 'front' : 'rear'
      const hard = stunt || parked || closing > 17
      if (hard) {
        if (driving(v) && v.damage > 0.55) {
          v.detached = { x: v.x, s: v.s, vx: v.vx, vs: v.vs, yaw: v.yaw, side: Math.sign(n.x) || 1 }
        }
        launch(v, k * n.x, k * n.s, closing, arm, stunt)
        v.parked = false
        v.vx += (k * fx) / v.mass
        v.vs += (k * fs) / v.mass
        if (stunt && other.fixed) {
          v.vs = clamp(v.vs, -6, 14)
          v.vx = -v.event.side * 5.2
        }
        v.wy = clamp(v.wy + (k * arm * j) / v.inertia, -2.7, 2.7)
        if (parked && stunt) {
          const sign = Math.sign(v.x - c.x) || 1
          v.vx = sign * clamp(Math.abs(v.vx) + 5, 6, 12)
          v.wz = sign * (4.15 + force * 0.42)
          v.wy = sign * 1.68
        }
        v.speed = Math.hypot(v.vx, v.vs)
      } else if (driving(v)) {
        v.authority = 'LOSS_OF_CONTROL'
        v.stun = 0.42
        v.speed *= 1 - force * 0.64
        v.target = v.offset + k * Math.sign(n.x * v.cos - n.s * v.sin) * 1.9
      }
      v.hit = 0.75
    }
    const fresh = !repeat && !(a.hit > 0 || b.hit > 0)
    impact(b, -1, n.b, a)
    impact(a, 1, n.a, b)
    if (fresh || a.event || b.event) p.events.contact(a, b, closing, p)
    if (
      p.fleet.age - p.fleet.evasion < 1.8 &&
      fresh &&
      closing > 24 &&
      !player &&
      !a.event &&
      !b.event &&
      !p.events.active &&
      !p.events.camera.shot &&
      p.events.camera.elapsed - p.events.camera.last > 10 &&
      p.events.list.some((e) => e.s - c.s > 550) &&
      !p.events.list.some((e) => Math.abs(e.s - c.s) < 520)
    ) {
      const wreck = a.police ? a : b.police ? b : null
      if (wreck && !driving(wreck) && Math.abs(wreck.s - c.s) < 45 && c.s > MOTORWAY)
        p.events.camera.play(p, c, 'collision', wreck, 4.72)
    }
    if (fresh && closing > 3)
      p.events.burst(p, a.x, a.s, closing > 15 ? 'glass' : 'sparks', force, a.vx, a.vs)
  }
}
