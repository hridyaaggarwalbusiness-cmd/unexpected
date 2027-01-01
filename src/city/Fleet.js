import { models as dimensions } from '../vehicle/FleetModels.js'
import { AI, resetBody, driving } from './CrashRig.js'
import { MathUtils as M } from 'three'
import {
  ramps,
  roads,
  nearest,
  path,
  station,
  green,
  clamp,
  delta,
  MOTORWAY,
  BORDER,
  BLOCK,
  START,
  random,
} from './Network.js'

const roles = ['pursuer', 'interceptor', 'flanker', 'blocker', 'pursuer', 'flanker']
const models = ['sedan', 'van', 'suv', 'hatch', 'bus', 'sport', 'suv', 'truck', 'hatch']
const lane = (road, forward) => (forward ? road.a : road.b).lanes.find((l) => l.road === road)
function place(v, l, u, speed) {
  Object.assign(v, {
    lane: l,
    next: null,
    u: clamp(u, 1, l.road.length - 1),
    speed,
    active: true,
    braking: false,
    indicator: 0,
    damage: 0,
    spin: 0,
    roll: 0,
    pitch: 0,
    lift: 0,
    stun: 0,
    hit: 0,
    offset: v.target,
    avoid: 0,
  })
  resetBody(v)
  v.ramp = 0
  v.reaction = 0
  v.lateral = 0
  sample(v)
  v.ox = v.x
  v.os = v.s
}
// Blend adjacent offset lane lines with a quadratic turn through the junction.
function sample(v) {
  const { lane: l, u, offset: r, next: n } = v
  const left = l.road.length - u
  v.x = l.from.x + l.dx * u + l.ds * r
  v.s = l.from.s + l.ds * u - l.dx * r
  v.yaw = l.yaw
  if (n && left < 13) {
    const t = 1 - left / 13
    const x = l.to.x + n.dx * 13 + n.ds * r,
      s = l.to.s + n.ds * 13 - n.dx * r
    const ax = l.to.x + l.ds * r - l.dx * 13,
      as = l.to.s - l.dx * r - l.ds * 13
    const bx = l.to.x + (l.ds + n.ds) * r * 0.5,
      bs = l.to.s - (l.dx + n.dx) * r * 0.5
    v.x = ax * (1 - t) ** 2 + 2 * bx * t * (1 - t) + x * t * t
    v.s = as * (1 - t) ** 2 + 2 * bs * t * (1 - t) + s * t * t
    v.yaw = Math.atan2((bx - ax) * (1 - t) + (x - bx) * t, (bs - as) * (1 - t) + (s - bs) * t)
  }
}
export class Fleet {
  cars = Array.from({ length: 58 }, (_, i) => ({
    id: i,
    police: i < 6,
    model: i < 6 ? ['police', 'interceptor', 'patrolSUV'][i % 3] : models[i % models.length],
    role: roles[i],
  }))
  reset(seed) {
    this.rng = random(seed * 731 + 11)
    this.seed = seed
    for (const v of this.cars) v.active = false
    this.age = 0
    this.capture = 0
    this.frame = 0
    this.memory = null
    this.attack = null
    this.nextAttack = 0
    this.sequence = 0
    this.evasion = -10
    this.contacts = 0
    for (const v of this.cars) v.tactic = null
    const city = roads.filter((e) => !e.highway && e.a.s >= 3650 && e.a.s < BORDER)
    const far = roads.filter((e) => e.a.s >= BORDER + 180)
    for (let i = 6; i < 49 + seed; i++) {
      const v = this.cars[i]
      const highway = i >= 35 && i < 43
      const e = highway
        ? roads.filter((e) => e.highway)[(i - 35) * 2]
        : i >= 43
          ? far[((i - 43) * 3) % far.length]
          : city[((i - 6) * 7 + seed) % city.length]
      // Keep the initial recovery lane and the run-up to the blockade clear.
      v.target = highway ? (i % 2 ? 5.4 : -5.4) : e.width > 8 ? 3.6 : 1.76
      v.cruise = highway ? 23 + this.rng() * 8 : 9 + this.rng() * 5
      place(v, lane(e, highway || this.rng() > 0.5), e.length * (0.24 + this.rng() * 0.48), v.cruise)
    }
  }
  spawn(v, c, highway) {
    const side = (this.seed + v.id) % 2 ? 1 : -1
    const ramp = highway && c.vs > 20 && ramps.find((s) => s > c.s + 95 && s < c.s + 280)
    if (ramp && v.id >= 2 && v.id % 3 === 0) {
      const station = ramp - 120 - v.id * 3
      const access = nearest(0, station)
      v.target = 6.7
      place(v, lane(access, true), station - access.a.s, Math.min(68, c.vs * 0.84))
      v.ramp = ramp
      v.offset = v.x = v.ox = 8 + 31 * ((ramp - v.s) / 140) ** 2
      return
    }
    const e = nearest(c.x, c.s)
    const forward = e.dx * Math.sin(c.yaw) + e.ds * Math.cos(c.yaw) >= 0
    const l = lane(e, forward)
    let u = station(e, c.x, c.s)
    u = (forward ? u : e.length - u) - (highway ? 32 + (v.id % 3) * 17 : 49 + v.id * 13)
    let at = l
    // Enter from a connecting street behind the last junction.
    for (let i = 0; u < 0 && i < 4; i++) {
      const choices = at.from.lanes.filter((a) => a.to !== at.to)
      const prev =
        choices.find((a) => a.ds === -at.ds && a.dx === -at.dx) ??
        choices[(v.id + this.seed) % choices.length]
      if (!prev) {
        u = 1
        break
      }
      at = lane(prev.road, prev.from === prev.road.b)
      u += at.road.length
    }
    if (Math.hypot(at.from.x + u * at.dx - c.x, at.from.s + u * at.ds - c.s) < 29) {
      // Near the end of the quay use a distant patrol on the opposite approach.
      at = lane(e, !forward)
      u = 3
    }
    v.target = side * (highway ? 5.3 : 1.8)
    place(v, at, u, clamp(Math.abs(c.speed) + 4, 13, highway ? 86 : 75))
  }
  choose(v, c) {
    const n = v.lane.to
    const choices = n.lanes.filter((a) => a.to !== v.lane.from)
    if (!choices.length) return n.lanes[0]
    if (!v.police) {
      const city = choices.filter((l) => !l.road.highway && l.to.s !== START)
      const options = city.length ? city : choices
      return options[Math.floor(this.rng() * options.length)]
    }
    const straight = choices.find((a) => a.dx === v.lane.dx && a.ds === v.lane.ds)
    const { dx, ds } = v.lane
    if (straight && c.vs * ds + c.vx * dx > 4 && Math.abs((c.x - n.x) * ds - (c.s - n.s) * dx) < 14)
      return straight
    const t = [0.53, 2.25, 1.3, 4.6, 0.53, 1][v.id]
    const x = c.x + c.vx * t,
      s = c.s + c.vs * t
    const goal = nearest(x, s),
      u = station(goal, x, s)
    const a = path(n, goal.a),
      b = path(n, goal.b)
    const target = a.distance + u < b.distance + goal.length - u ? goal.a : goal.b
    const best = path(n, target).lanes[0] ?? n.lanes.find((l) => l.road === goal)
    return best ?? choices[0]
  }
  dispatch(v, w) {
    const law = w.wanted
    if (v.dispatchAt > w.time || law.search) return
    v.dispatchAt = w.time + 2.6
    const c = law.level ? law.last : w.c
    this.spawn(v, c, c.s >= MOTORWAY && c.s < BORDER)
    if (law.canSpawn(v)) return
    v.active = false
    let best = Infinity,
      pick
    for (const road of roads) {
      if (Math.abs(road.a.s - c.s) > 550) continue
      for (const dir of [true, false]) {
        const l = lane(road, dir)
        for (const u of [road.length * 0.24, road.length * 0.59, road.length * 0.83]) {
          v.target = 1.8
          place(v, l, u, 14)
          const dx = c.x - v.x,
            ds = c.s - v.s,
            d = Math.hypot(dx, ds)
          const score = d + Math.max(0, -dx * l.dx - ds * l.ds)
          if (score < best && law.canSpawn(v)) {
            best = score
            pick = { l, u }
          }
        }
      }
    }
    if (pick) place(v, pick.l, pick.u, 14)
    else v.active = false
  }
  update(dt, c, p) {
    const response = p.roam?.wanted
    if (response?.level) c = response.last
    const chasing = p.chasing
    const fast = c.s >= MOTORWAY && c.s < BORDER
    if (chasing) this.age += dt
    const count = response?.level
      ? [0, 1, 2, 3, 4, 6][response.level]
      : fast
        ? p.low
          ? 4
          : 6
        : this.age > 9
          ? p.low
            ? 3
            : 4
          : this.age > 4
            ? 3
            : 2
    let front = false,
      rear = false,
      nearby = 0
    const upcoming = !response && p.events.list.find((e) => e.s - c.s < 475 && e.s - c.s > -125)
    this.frame++
    // Delayed observations with a short dead-reckoning interval behind cover.
    if (!this.memory || this.frame % 23 === 1) {
      const visible = this.cars.some(
        (v) =>
          v.active &&
          v.police &&
          Math.hypot(v.x - c.x, v.s - c.s) < 132 &&
          (Math.abs(v.x - c.x) < 15 || Math.abs(v.s - c.s) < 15),
      )
      if (!this.memory || visible || p.heli.light > 0.36 || this.frame - this.memory.frame > 240)
        this.memory = { x: c.x, s: c.s, vx: c.vx, vs: c.vs, frame: this.frame }
    }
    const intel = this.memory
    if (p.d.game.input.turn || p.d.game.input.handbrake) this.evasion = this.age
    const clear =
      fast &&
      chasing &&
      !upcoming &&
      c.vs > 26 &&
      !p.events.camera.shot &&
      !p.events.active &&
      c.s < BLOCK - 520
    if (!fast || !chasing || upcoming || this.attack?.end < this.age) this.attack = null
    if (clear && !this.attack && this.age >= this.nextAttack) {
      this.nextAttack = this.age + 1
      const mode = ['REAR', 'SIDE', 'QUARTER', 'BOX_IN', 'ROLLING'][this.sequence % 5]
      const units = this.cars.filter(
        (v) =>
          v.active &&
          v.police &&
          driving(v) &&
          !v.stun &&
          !v.ramp &&
          v.speed > c.vs - 10 &&
          v.lane.ds > 0 &&
          Math.abs(v.s - c.s) < 40,
      )
      const rear = mode === 'REAR',
        group = mode === 'BOX_IN' || mode === 'ROLLING'
      const goal = rear ? -10 : group ? 13 : 0
      units.sort((a, b) => Math.abs(a.s - c.s - goal) - Math.abs(b.s - c.s - goal))
      if (units.length >= (group ? 2 : 1)) {
        this.attack = { mode, units: units.slice(0, group ? 3 : 1), end: this.age + 6.3, start: this.age }
        this.nextAttack = this.age + 7.2
        this.sequence++
      }
    }
    for (const v of this.cars) {
      if (!v.active) {
        if (response && v.police) {
          if (!response.level ? v.id !== 0 || p.roam.time < response.patrolAt : v.id >= count) continue
          this.dispatch(v, p.roam)
          if (!v.active) continue
        } else {
          if (!chasing || v.id >= count) continue
          this.spawn(v, c, fast)
        }
      }
      if (response && v.police && v.parkedUnit) {
        v.speed = v.lateral = 0
        continue
      }
      if (!driving(v)) {
        if (!chasing && v.police && c.s - v.s > 300) v.active = false
        if (v.police && chasing && fast && c.s - v.s > 345 && c.s < BLOCK - 500) v.active = false
        continue
      }
      // Retire lost patrols out of sight. Replacement units join behind
      // the camera as the next access road comes into range.
      if (
        !response &&
        v.police &&
        fast &&
        chasing &&
        v.id < count &&
        c.vs > 25 &&
        c.s - v.s > 385 &&
        c.s < BLOCK - 320 &&
        c.s >= 5110 + v.id * 35 &&
        this.frame % 120 === v.id * 17
      ) {
        this.spawn(v, c, true)
        if (!v.ramp) v.x = v.ox = v.offset = v.target = (v.id % 2 ? 1 : -1) * 7.9
      }
      const dx = c.x - v.x,
        ds = c.s - v.s,
        dist2 = dx * dx + ds * ds
      if (!v.police && dist2 > 370 ** 2 && this.frame % 6) continue
      const step = !v.police && dist2 > 370 ** 2 ? dt * 6 : dt
      v.tactic = null
      v.stun = Math.max(0, v.stun - step)
      if (!v.stun) v.authority = AI
      v.hit = Math.max(0, v.hit - step)
      const l = v.lane,
        left = l.road.length - v.u,
        hw = l.road.highway
      const along = dx * l.dx + ds * l.ds,
        side = dx * l.ds - ds * l.dx
      if (!v.next && left < Math.max(85, v.speed * 3.6)) v.next = this.choose(v, intel)
      const angle = v.next ? delta(v.next.yaw - l.yaw) : 0
      const turning = Math.abs(angle) > 0.6
      v.indicator = turning && left < 40 ? Math.sign(angle) : 0
      let target = v.cruise
      if (v.police) {
        const limit = hw ? 91 : Math.abs(side) < 13 ? 85 : 39
        const follow = 5 + Math.min(8, Math.abs(c.speed) * 0.21)
        target = clamp(Math.abs(c.speed) + (along - follow) * 0.58, 14, limit)
        if (dist2 > 90 ** 2) target = limit
        if (v.role === 'interceptor' && along > 0 && Math.abs(c.speed) > 22) target = limit
        if (!v.stun && chasing && Math.abs(side) < 17 && Math.abs(along) < 120) {
          const passing = v.id % 2 === 1
          const offset =
            passing && (Math.abs(along) > 8 || Math.abs(c.speed) > 10) ? (v.id === 1 ? 3.7 : -3.7) : 0
          const w = l.road.width - 1.3
          v.target = clamp(v.offset + side + offset, -w, w)
          const gap = along + (passing ? 5.6 : -5.35)
          if (Math.abs(c.speed) < 4 && Math.abs(along) < 32) target = clamp(gap * 2.1, -5, 13)
          else if (v.role === 'blocker' && along < 0) target = Math.max(14, Math.abs(c.speed) - 5)
          else if (Math.abs(side) < 2.15 && along > 0)
            target = Math.min(target, Math.abs(c.speed) + (along - follow) * 0.7)
        }
        if (hw && chasing && c.vs > 14 && !v.stun) {
          v.reaction -= step
          if (v.reaction <= 0) {
            const lead = clamp(0.28 + v.speed * 0.009, 0.32, 1.1)
            const predicted = intel.x + intel.vx * lead
            const flank = v.id % 2 ? 1 : -1
            const offset = {
              pursuer: v.id === 0 ? 0 : -3.4,
              flanker: flank * 3.6,
              interceptor: 3.8,
              blocker: along < -14 ? 1.7 : -4.3,
            }
            v.command = clamp(predicted + offset[v.role], -8.4, 8.4)
            v.reaction = 0.19 + 0.048 * v.id
          }
          v.target = v.command
          const spacing = [14, -9, 2, -23, 29, 17][v.id]
          target = clamp(Math.abs(intel.vs) + (along - spacing) * 0.42, 22, 96)
          if (along > 0 && Math.abs(side) < 2.1) target = Math.min(target, c.vs + (along - 11) * 0.6)
          const plan = this.attack
          const rank = plan?.units.indexOf(v) ?? -1
          v.state = 'PURSUE'
          if (rank >= 0) {
            const mode = plan.mode
            const rear = mode === 'REAR',
              quarter = mode === 'QUARTER'
            const box = mode === 'BOX_IN',
              rolling = mode === 'ROLLING'
            const leader = rolling || (box && rank === 0)
            const offset = leader ? -18 : box ? 0 : rear ? 2 : quarter ? 1.9 : 0
            const commit = this.age - plan.start > 0.54 && Math.abs(along - offset) < (rear ? 19 : 6.2)
            const flank = box || rolling ? (rank % 2 ? 1 : -1) : Math.sign(v.offset - intel.x) || 1
            if (commit && !box && !rolling && plan.aim === undefined) plan.aim = intel.x + intel.vx * 0.16
            v.tactic = mode
            v.state = leader ? 'INTERCEPT' : box ? 'BOX_IN' : commit ? 'RAM_ATTEMPT' : 'POSITION_FOR_ATTACK'
            v.target = rolling
              ? [-6, -2.6, 5.6][rank]
              : leader
                ? 5
                : clamp(
                    (plan.aim ?? intel.x + intel.vx * 0.16) + flank * (box ? 3.25 : commit ? 0 : 3.1),
                    -8,
                    8,
                  )
            target = clamp(intel.vs + (along - offset) * 1.18 + (rear ? 5 : 0), 18, 99)
            if (leader && along < -10 && this.age - plan.start > 3.5) target = Math.max(22, intel.vs - 7)
          }
          if (upcoming && upcoming.s > c.s) {
            v.target = -upcoming.side * (3.5 + (v.id % 2) * 3.4)
            target = Math.min(target, Math.max(15, c.vs + (along - 30 - v.id * 4) * 0.5))
          }
        }
        if (!response && c.s > BLOCK - 200 && v.s > BLOCK - 360)
          target = Math.min(target, Math.sqrt(24 * Math.max(0, BLOCK - 18 - v.s)))
        // Once the blockade breaks even distant units get the stand-down
        // order, allowing a full braking distance at motorway speed.
        if (v.stun || !chasing || (!response && (p.events.breach >= 0 || v.s >= BORDER - 15))) target = 0
        if (v.touchingPlayer || (p.time < v.playerContact + 0.45 && v.playerContact > 0)) {
          v.target = clamp(v.offset + (v.offset > c.x ? 2.4 : -2.4), -8, 8)
          if (along > -2) target = Math.min(target, Math.max(0, c.vs - 5))
        }
        if (response) {
          if (!response.level) {
            target = 10
            v.target = 1.8
          } else if (Math.abs(c.speed) < 5 && Math.abs(along) < 28 && Math.abs(side) < 42) {
            target = Math.min(target, Math.sqrt(17 * Math.max(0, along - 6 - v.id * 2.5)))
            if (along < 9 + v.id * 2.5) target = 0
          }
          if (response.level === 1) target = Math.min(16, target)
        }
        if (chasing && dist2 < 8.3 ** 2) {
          const ahead = dx * Math.sin(c.yaw) + ds * Math.cos(c.yaw)
          if (ahead > 2) rear = true
          if (ahead < -2) front = true
          nearby++
        }
      } else {
        if (!hw && l.to.lanes.length > 2 && !green(l.to, l.ds, p.time) && left > 14)
          target = Math.min(target, Math.sqrt(Math.max(0, 8 * (left - 15))))
        if (hw) {
          target = Math.min(32, v.cruise)
          for (const event of p.events.list)
            if (event.s - v.s < 230 && event.s - v.s > -105) v.target = -event.side * 7.8
        }
        if (along > 0 && along < 32 && Math.abs(side) < 2.4)
          target = Math.min(target, Math.max(0, (along - 6) * 0.75))
        if (!response && hw && v.s > BLOCK - 260 && p.chasing) {
          v.target = 8
          target = Math.max(0, (BLOCK - 190 - v.s) * 0.4)
        }
      }
      if (response) {
        // Keep ambient traffic and patrols clear of the actual player and
        // parked vehicles even when the pursuit is targeting an old sighting.
        const brakeFor = (obj, gap, width) => {
          const x = obj.x - v.x,
            s = obj.s - v.s
          const ahead = x * l.dx + s * l.ds
          if (ahead < -0.75 || ahead > 40 || Math.abs(x * l.ds - s * l.dx) > width) return
          const free = Math.max(0, ahead - gap)
          target = Math.min(target, Math.sqrt(14 * free))
          if (!free && v.speed > 0) v.speed = 0
        }
        const roam = p.roam
        brakeFor(roam.c, roam.vehicle ? 4.8 : 3.14, roam.vehicle ? 2.1 : 1.42)
        for (const o of roam.cars)
          if (o !== roam.vehicle && Math.abs(o.x - v.x) < 42 && Math.abs(o.s - v.s) < 42)
            brakeFor(o, 4.9, 2.08)
      }
      if (turning) target = Math.min(target, Math.sqrt(8 ** 2 + (v.police ? 22 : 9) * Math.max(0, left - 18)))
      if (dist2 < 250 ** 2) {
        for (const o of this.cars) {
          if (!o.active || o === v || Math.abs(o.s - v.s) > 70 || Math.abs(o.x - v.x) > 70) continue
          const f = (o.x - v.x) * l.dx + (o.s - v.s) * l.ds
          const lateral = (o.x - v.x) * l.ds - (o.s - v.s) * l.dx
          if (!v.police && o.police && chasing && f < 0 && f > -55 && Math.abs(lateral) < 6) {
            v.target = l.road.width - 1.65
            target *= 0.84
          }
          if (
            f > 0 &&
            f < clamp(10 + (v.speed ** 2 - o.speed ** 2) / 27, 25, 68) &&
            Math.abs(lateral) < 2.2 &&
            l.dx * o.lane.dx + l.ds * o.lane.ds > 0
          ) {
            if (v.police && f > 6 && l.road.width > 6 && Math.abs(c.speed) > 5)
              v.target = hw ? (v.offset > 0 ? 7.2 : -7.2) : o.offset > 0 ? -3.7 : 3.7
            else target = Math.min(target, Math.max(0, o.speed + (f - 7) * 0.7))
          }
        }
      }
      if (v.avoid) {
        v.target = v.avoid
        v.avoid = 0
      }
      v.braking = target < v.speed - 1
      const accel = clamp((target - v.speed) * 3, v.police ? -15 : -7, v.police ? 10 : 3)
      v.pitch = M.damp(v.pitch, accel * 0.002, 9, step)
      v.roll = M.damp(v.roll, turning && left < 13 ? 0.065 * Math.sign(angle) : 0, 8, step)
      v.speed += accel * step
      v.spin += (step * v.speed) / (dimensions[v.model]?.[4] ?? 0.34)
      const limit = l.road.width - 1.2
      const desired = clamp((clamp(v.target, -limit, limit) - v.offset) * 3, -5.4, 5.4)
      v.lateral = M.damp(v.lateral, desired, 7, step)
      v.steer = Math.atan2(v.lateral, Math.max(8, v.speed))
      v.offset += v.lateral * step
      if (v.ramp) {
        const k = clamp((v.ramp - v.s - v.speed * step) / 140, 0, 1)
        v.offset = 8 + 31 * k * k
        v.steer = -Math.atan(0.44 * k)
        if (!k) v.ramp = 0
      }
      v.u = clamp(
        v.u + step * v.speed * (v.next && left < 13 ? (turning ? 0.65 : 0.5) : 1),
        0,
        l.road.length + 5,
      )
      if (v.u >= l.road.length) {
        v.u += 13 - l.road.length
        v.lane = v.next ?? this.choose(v, intel)
        v.next = null
        if (!v.police && !v.lane.road.highway) {
          v.target = v.lane.road.width > 8 ? 3.6 : 1.76
          v.cruise = Math.min(v.cruise, 14)
        }
      }
      sample(v)
      if (hw) v.yaw += v.steer
    }
    this.capture =
      chasing && nearby >= 2 && front && rear && Math.abs(c.speed) < 1.45
        ? this.capture + dt
        : Math.max(0, this.capture - dt * 2.8)
  }
}
