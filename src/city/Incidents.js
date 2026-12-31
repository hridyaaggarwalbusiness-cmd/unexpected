import { resetBody, driving } from './CrashRig.js'
import { Direction } from './Direction.js'
import { MathUtils as M } from 'three'
import { BLOCK, clamp, random } from './Network.js'

const smooth = M.smoothstep
const stations = [
  ['jackknife', 6280],
  ['rockfall', 7520],
  ['tunnel', 8680],
  ['pileup', 11080],
  ['blockade', BLOCK],
]
function phase(e, state) {
  e.state = state
  e.history.push(state)
}
function actor(e, kind, x, s, props = {}) {
  const a = { event: e, kind, x, s, ox: x, os: s, yaw: 0, speed: 0, braking: true, ...props }
  resetBody(a)
  e.parts.push(a)
  return a
}
export class Incidents {
  reset(seed) {
    this.camera = new Direction()
    this.bodies = []
    const rng = random(7351 * seed + 137)
    this.list = stations.map(([kind, s]) => ({
      kind,
      s: s === BLOCK ? s : s + Math.floor(60 * rng()),
      side: kind === 'rockfall' ? 1 : rng() < 0.5 ? -1 : 1,
      age: -1,
      passed: -1,
      parts: [],
      state: 'PRELOAD',
      history: ['PRELOAD'],
      struck: false,
      fired: false,
      police: [],
      impactAge: -1,
      variant: rng(),
      attempts: 0,
    }))
    this.gap = 0
    this.side = 0
    this.momentum = this.crash = this.pulse = 0
    this.fire = this.breach = -1
    this.blocked = this.secondary = this.slow = false
    this.active = null
  }
  burst(p, x, s, type, power, vx = 0, vs = 0) {
    this.crash = Math.max(this.crash, power)
    p.effect?.(x, s, type, power, vx, vs)
  }
  reserve(e, c) {
    // Launch from the rear of the formation. Steering takes over before
    // contact. A replacement enters from behind if the lead unit is lost.
    for (const v of e.police) {
      v.retired = true
      if (driving(v)) {
        v.authority = 'SLIDING'
        v.vx = 0
        v.vs = v.speed
      }
    }
    const pair = e.kind === 'pileup'
    e.police.length = 0
    e.attempts++
    for (let i = 0; i < (pair ? 2 : 1); i++) {
      const x = e.side * (i ? 7.6 : e.kind === 'tunnel' ? 3.2 : pair ? 2.5 : 5.4)
      const v = actor(
        e,
        'police',
        x,
        Math.min(e.s - 73, c.s - 20 - i * 5 - (e.attempts > 1 ? 35 : 0)) - i * 2,
        {
          police: true,
          id: 11 + i,
          model: i ? 'patrolSUV' : e.kind === 'tunnel' ? 'interceptor' : 'police',
          speed: Math.max(20, c.vs),
        },
      )
      e.police.push(v)
    }
  }
  arm(e, c) {
    phase(e, 'ARMED')
    if (e.kind === 'blockade') {
      for (const i of [0, -1, 1]) {
        const v = actor(e, 'police', i * 5.65, BLOCK, {
          model: i ? 'patrolSUV' : 'police',
          id: i + 6,
          police: true,
          parked: true,
          weak: !i,
        })
        v.yaw = i ? i * 1.28 : 1.38
      }
      return
    }
    if (e.kind !== 'rockfall' && Math.abs(c.x) > 1.1) e.side = -Math.sign(c.x)
    if (e.kind === 'jackknife') {
      actor(e, 'truck', e.side * 6.5, e.s - 55, { fixed: true })
      actor(e, 'trailer', e.side * 6.5, e.s - 63, { fixed: true })
    }
    if (e.kind === 'rockfall') {
      e.clearance = clamp(c.x + 2.95, 3.15, 7)
      for (let i = 0; i < 9; i++) {
        const w = i < 4 ? 0.23 + 0.08 * i : 1.05 + 0.17 * (i % 3)
        actor(e, 'rock', 14 + i, e.s + 3 * i - 12, { fixed: true, w, y: w + 16 })
      }
    }
  }
  start(e, c) {
    phase(e, 'ACTIVE')
    e.age = 0
    e.duration = clamp((e.s - c.s) / Math.max(1, c.vs), 1.1, 6)
    if (e.kind !== 'blockade') this.reserve(e, c)
    this.active = e
  }
  drive(e, p, c, dt) {
    const side = e.side
    if (e.kind === 'blockade') return
    const lost = !e.police.length || e.police.some((v) => !driving(v) || v.s > e.s + 27)
    if (!e.struck && lost && e.age > (e.replaceAfter || 0)) {
      e.replaceAfter = e.age + 0.65
      this.reserve(e, c)
      if (this.camera.shot?.kind === e.kind) this.camera.shot.target = e.police[0]
    }
    for (let i = 0; i < e.police.length; i++) {
      const v = e.police[i]
      if (!driving(v)) continue
      const left = e.s - v.s
      const closing = e.passed >= 0 || (left < 40 && c.vs > 32)
      const desired = closing
        ? Math.max(44, c.vs + (i ? 12 : 0))
        : clamp(c.vs + (c.s - v.s - 19 - i * 4) * 0.85, 0, 93)
      v.speed += clamp(desired - v.speed, -21 * dt, 14 * dt)
      const k = smooth(left, 0, 78)
      let target = 5.25
      if (e.kind === 'rockfall') target = e.clearance + 0.52
      if (e.kind === 'tunnel') target = 3.2 + 7.7 * (1 - smooth(left, -21, 52))
      if (e.kind === 'pileup') {
        const cross = smooth(left, -35, 55)
        target = i ? 3.5 + 4.1 * cross : 7 - 4.5 * cross
      }
      const dx = clamp((target * side - v.x) * 16, -13, 13)
      v.x += dx * dt
      v.s += v.speed * dt
      v.yaw = Math.atan2(dx, Math.max(4, v.speed))
      v.roll = M.damp(v.roll, dx * 0.009, 8, dt)
      v.steer = v.yaw
      v.spin += (v.speed * dt) / 0.35
      v.braking = left < 25
    }
  }
  animate(e, c, p, dt) {
    e.age += dt
    const k = smooth(e.age / e.duration, 0, 1),
      side = e.side
    if (e.passed < 0 && c.s > e.s + 2) {
      e.passed = 0
      if (!e.struck) phase(e, 'PLAYER_CLEARED')
    }
    if (e.passed >= 0) e.passed += dt
    if (e.kind === 'jackknife') {
      const [cab, tail] = e.parts
      const angle = (0.56 + 0.055 * e.variant) * k
      cab.x = side * (6.5 + 1.85 * k)
      cab.s = e.s - 55 + 61 * (1 - (1 - k) ** 2)
      cab.yaw = side * 0.22 * k
      tail.x = cab.x - side * (0.42 * k + 6 * Math.sin(angle))
      tail.s = cab.s - 2 - 6 * Math.cos(angle)
      tail.yaw = side * angle
      tail.spin = cab.spin += (cab.s - cab.os) / 0.43
      tail.shift = Math.sin(k * Math.PI) * 0.38
      if (k > 0.28 && k < 0.91 && Math.floor(e.age * 10) !== Math.floor((e.age - dt) * 10))
        p.effect?.(tail.x, tail.s, 'spray', 0.34, 0, 20)
      if (k > 0.82 && !e.fired) {
        e.fired = true
        this.burst(p, cab.x + side, cab.s, 'sparks', 0.56)
      }
    }
    if (e.kind === 'rockfall') {
      for (let i = 0; i < 9; i++) {
        const a = e.parts[i]
        if (a.loose) {
          const rock = a.loose
          rock.t += dt
          a.x = M.lerp(rock.x, 13, smooth(rock.t, 0, 1.32))
          a.s = rock.s + rock.vs * (1 - Math.exp(-rock.t))
          a.roll += (dt * rock.vs) / a.w
          a.y = a.w + Math.abs(Math.sin(rock.t * 5)) * 0.72
          continue
        }
        const u = clamp((e.age / e.duration - i * 0.043) / 0.74, 0, 1)
        const t = Math.max(0, e.age - e.duration * (0.74 + i * 0.043))
        const end =
          i === 4 ? e.clearance : Math.max(e.clearance + 0.32, i < 4 ? 7.7 + 0.31 * i : 4.6 + (i % 4))
        a.x = M.lerp(14 + i, end, u)
        a.y = a.w + 16 * (1 - u * u) + Math.abs(Math.sin(7 * t)) * 1.95 * Math.exp(-2 * t)
        a.roll += (dt * 4) / (1 + t)
        a.yaw = i + a.roll * 0.23
        if (u === 1 && !a.landed) {
          a.landed = true
          p.effect?.(a.x, a.s, 'dust', 0.6)
        }
      }
      if (!e.fired) {
        e.fired = true
        p.effect?.(11, e.s, 'dust', 0.83)
      }
    }
    // At low speed a spun-out pursuer can reach the formation first.
    // Credit the physical breach as the player crosses the cleared opening.
    if (e.kind === 'blockade' && !e.struck && e.passed >= 0) {
      const displaced = e.parts.find((v) => !v.parked)
      if (displaced) this.contact(c, displaced, 0, p)
    }
    this.drive(e, p, c, dt)
    if (Math.abs(e.s - c.s) < 26) this.pulse = side * (1 - smooth(Math.abs(e.s - c.s), 4, 26))
  }
  contact(a, b, speed, p) {
    const e = this.active
    if (!e || e.struck) return
    const c = p.d.game.car
    let v
    if (e.kind === 'blockade') {
      if (a !== c || b?.event !== e) return
      v = b
      this.breach = 0
      this.blocked = false
      this.side = Math.sign(v.x - c.x) || 1
      this.momentum = clamp(speed / 50, 0, 1)
    } else {
      if (a.event !== e || (b && b.event !== e)) return
      v = a.police ? a : b
      if (!v?.police || !e.police.includes(v) || a.retired || b?.retired) return
      if ((e.kind === 'jackknife' && b?.kind !== 'trailer') || (e.kind === 'rockfall' && b?.kind !== 'rock'))
        return
      if (e.kind === 'pileup' && !b && e.passed < 0) return
    }
    if (e.passed < 0) phase(e, 'PLAYER_CLEARED')
    e.struck = true
    e.wreck = v
    e.impactAge = 0
    phase(e, 'POLICE_IMPACT')
    this.burst(p, v.x, v.s, 'panels', clamp(speed / 35, 0.25, 1), v.vx, v.vs)
    if (e.kind !== 'blockade' || this.momentum > 0.66) {
      if (this.camera.shot?.kind === e.kind) this.camera.shot.target = v
      else if (!e.preview) this.camera.play(p, c, e.kind, v, 4.72)
    }
    phase(e, 'CINEMATIC')
  }
  update(c, p, dt) {
    this.pulse = 0
    this.crash *= Math.exp(-dt * 6)
    if (c.s < BLOCK - 8) this.slow = false
    for (const e of this.list) {
      const left = e.s - c.s
      if (e.kind === 'blockade' && this.breach >= 0) continue
      if (left < -520 && p.s > e.s && e.state === 'PRELOAD') continue
      if (left <= 480 && e.state === 'PRELOAD') this.arm(e, c)
      if (
        !this.active &&
        e.state === 'ARMED' &&
        left <= (e.kind === 'blockade' ? 430 : clamp(c.vs * 3.55, 155, 325))
      )
        this.start(e, c)
    }
    const e = this.active
    this.blocked = e?.kind === 'blockade' && this.breach < 0
    if (e) {
      this.animate(e, c, p, dt)
      // Establish the hazard just before predicted contact. Keep the physical
      // contact callback authoritative for the actual wreck and damage.
      if (!e.preview && !e.struck && c.vs > 36) {
        const block = e.kind === 'blockade'
        const v = block ? e.parts.find((a) => Math.abs(a.x - c.x) < 2.55) : e.police[0]
        const gap = e.s - (block ? c.s : v?.s)
        if (
          v &&
          gap > 0 &&
          gap < c.vs * 0.32 + (block ? 3 : e.kind === 'jackknife' ? 8 : 0) &&
          (block || e.s - c.s < 16)
        )
          e.preview = this.camera.play(p, c, e.kind, v, 4.72)
      }
      if (e.struck) {
        e.impactAge += dt
        if (e.kind === 'blockade') {
          this.breach += dt
          const w = e.wreck
          this.secondary = w.groundHits > 0 && this.momentum > 0.66
          if (this.secondary && this.breach > 0.954 && this.fire < 0 && c.s > Math.max(BLOCK + 19, w.s + 5)) {
            this.fire = 0
            e.ignition = { x: w.x, s: w.s }
            this.burst(p, w.x, w.s, 'fire', 1)
          }
          if (this.fire >= 0) this.fire += dt
        }
        if (!this.camera.shot && e.state === 'CINEMATIC') phase(e, 'RECOVERY')
        const pendingFire = e.kind === 'blockade' && this.momentum > 0.66 && this.fire < 0
        if (e.state === 'RECOVERY' && e.impactAge > 1.65 && !pendingFire) {
          phase(e, 'COMPLETE')
          this.active = null
        }
      }
    }
    this.bodies.length = 0
    for (const e of this.list)
      if (e.age >= 0 && (this.active === e || Math.abs(e.s - c.s) < 450)) {
        for (const v of e.parts) if (!v.loose || v.loose.t < 1.3) this.bodies.push(v)
      }
  }
}
