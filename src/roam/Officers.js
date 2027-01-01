import { distance, offset } from './Terrain.js'
import { delta } from '../city/Network.js'
import { trace } from './Trace.js'
import { fallStep } from '../city/Impacts.js'

function free(w, p, self) {
  return (
    !w.blocked(p.x, p.s, 0.27, null, false, undefined, self) && w.land.getWaterDepth(p.x, p.s, w.time) < 0.47
  )
}

// Nearby cover has both a sheltered spot and a clear position at its edge.
// Check the shot again after moving. The target may have left the opening.
function cover(w, o, target) {
  let best,
    cost = 10
  for (const v of w.p.fleet.cars) {
    if (!v.active || Math.abs(v.speed) > 1 || distance(v, o) > 9) continue
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const hide = offset(v, side * 1.55, end * 1.82),
          peek = offset(v, side * 1.55, end * 3.15)
        const d = distance(hide, o)
        if (d >= cost || !free(w, hide) || !free(w, peek)) continue
        hide.y = o.y + 1.04
        peek.y = o.y + 1.41
        if (trace(w, hide, target, o, false).body === v && trace(w, peek, target, o, false).kind === 'air') {
          cost = d
          best = { hide, peek }
        }
      }
  }
  // Building corners offer a second option on narrow pavements.
  for (const wall of w.land.grid.near(o.x, o.s) || []) {
    if (wall.kind === 'low') continue
    for (const k of [-1, 1])
      for (const j of [-1, 1]) {
        const x = wall.x + wall.w * k,
          s = wall.s + wall.d * j
        if (Math.hypot(x - o.x, s - o.s) > cost + 1) continue
        for (const axis of [0, 1]) {
          const hide = { x: x + (axis ? 0.52 : -0.64) * k, s: s + (axis ? -0.64 : 0.52) * j, y: o.y + 1.08 }
          const peek = { x: x + 0.61 * k, s: s + 0.61 * j, y: o.y + 1.41 }
          const d = distance(hide, o)
          if (d >= cost || !free(w, hide) || !free(w, peek)) continue
          if (
            trace(w, hide, target, o, false).body === wall &&
            trace(w, peek, target, o, false).kind === 'air'
          ) {
            cost = d
            best = { hide, peek }
          }
        }
      }
  }
  return best
}

function walk(w, o, goal, dt, speed, stop) {
  o.pace = 0
  const d = distance(o, goal)
  if (d <= stop) return
  let yaw = Math.atan2(goal.x - o.x, goal.s - o.s)
  // Route through actual doors when the last sighting is inside a store.
  for (const l of w.land.shops) {
    if (distance(l.entrance, goal) > 28) continue
    const k = Math.sign(l.entrance.x - l.vehicleSpawns[0].x)
    if ((goal.x - l.entrance.x) * k < 0.35 || Math.abs(goal.s - l.entrance.s) > l.interior.width / 2) continue
    if ((o.x - l.entrance.x) * k < 0.35 && Math.abs(o.s - l.entrance.s) > 1) {
      yaw = Math.atan2(l.entrance.x - k - o.x, l.entrance.s - o.s)
      break
    }
  }
  const step = Math.min(speed * dt, d - stop)
  for (const angle of [0, 0.52, -0.52, 1.1, -1.1, 1.61, -1.61]) {
    const a = yaw + angle * o.side
    const x = o.x + Math.sin(a) * step,
      s = o.s + Math.cos(a) * step
    if (
      !free(w, { x, s }, o) ||
      w.wanted.officers.some(
        (b) =>
          b !== o &&
          b.active &&
          !b.down &&
          (x - b.x) ** 2 + (s - b.s) ** 2 < 0.56 ** 2 &&
          (x - b.x) ** 2 + (s - b.s) ** 2 < distance(o, b) ** 2,
      )
    )
      continue
    o.x = x
    o.s = s
    o.y = w.land.getRoadHeight(x, -s)
    o.distance += step
    o.pace = speed
    o.yaw += delta(a - o.yaw) * Math.min(1, dt * 14)
    break
  }
}

export function deploy(w, v, o) {
  for (const side of [-1, 1]) {
    const spot = offset(v, 1.54 * side, 0.13)
    if (!free(w, spot)) continue
    Object.assign(o, spot, {
      side,
      active: true,
      down: false,
      yaw: v.yaw,
      y: w.land.getRoadHeight(spot.x, -spot.s),
      state: 'exit',
      since: w.time,
      distance: 0,
      pace: 0,
      ammo: 6,
      reload: 0,
      next: w.time + 1.8 + v.id * 0.25,
      visible: false,
      cover: null,
      plan: 0,
      flash: 0,
    })
    v.parkedUnit = true
    return
  }
}

export function advanceOfficer(w, o, dt) {
  const law = w.wanted,
    c = w.c,
    t = w.time,
    d = distance(c, o)
  o.pace = 0
  if (o.down) return
  if (o.fall) {
    fallStep(w, o, dt, t)
    o.y = w.land.getRoadHeight(o.x, -o.s)
    o.next = t + 0.72
    o.visible = false
    o.cover = null
    return
  }
  if (o.state === 'exit' && t - o.since < 0.72) return
  if (!law.level || (w.vehicle && Math.abs(c.speed) > 6 && d > 23) || d > 75) {
    o.state = 'disengage'
    const door = offset(o.car, o.side * 1.54, 0.13)
    walk(w, o, door, dt, 3.6, 0.32)
    if (distance(o, door) < 0.55 || d > 98) {
      o.active = false
      o.car.parkedUnit = false
    }
    return
  }
  if (o.reload && t >= o.reload) {
    o.ammo = 6
    o.reload = 0
  }
  if (!o.visible && o.cover && law.danger && t < o.plan && !law.search) {
    o.state = 'cover'
    walk(w, o, o.reload || t < o.plan - 3.4 ? o.cover.hide : o.cover.peek, dt, 3.34, 0.22)
    return
  }
  if (!o.visible) {
    o.state = law.search ? 'search' : 'investigate'
    const last = law.last
    const goal = distance(o, last) > 2 ? last : offset(last, o.side * 4, Math.cos(t * 0.7 + o.id) * 6)
    walk(w, o, goal, dt, 2.86, 1)
    return
  }
  const threat = law.danger && !w.vehicle && !w.boat && !law.surrender
  const face = Math.atan2(c.x - o.x, c.s - o.s)
  o.yaw += delta(face - o.yaw) * Math.min(1, dt * 16)
  if (!threat || (!w.equipped && t - law.lastShot > 3)) {
    const reach = w.vehicle ? 3.12 : 1.53
    if (
      d <= reach &&
      Math.abs(c.speed) < 0.86 &&
      !w.transition &&
      !w.equipped &&
      !w.boat &&
      w.mode !== 'SWIMMING' &&
      w.land.grid.clear(o, c, 0.08)
    ) {
      o.state = 'arrest'
      law.contact = true
    } else {
      o.state = 'approach'
      const goal = w.vehicle
        ? offset(c, (o.x - c.x) * Math.cos(c.yaw) - (o.s - c.s) * Math.sin(c.yaw) > 0 ? 1.6 : -1.6, 0)
        : c
      walk(w, o, goal, dt, 4.18, w.vehicle ? 0.32 : 1.14)
    }
    return
  }
  const target = { x: c.x, s: c.s, y: c.y + 1.19 }
  if (t >= o.plan) {
    o.plan = t + 4.5
    o.cover = d > 8 ? cover(w, o, target) : null
  }
  if (d > 31) {
    o.state = 'approach'
    walk(w, o, law.last, dt, 3.8, 21)
    return
  }
  if (o.cover && d > 7) {
    const hiding = o.reload || t < o.plan - 3.4
    const spot = hiding ? o.cover.hide : o.cover.peek
    if (hiding || distance(o, spot) > 0.29) {
      o.state = 'cover'
      walk(w, o, spot, dt, 3.34, 0.22)
      return
    }
  }
  o.state = 'engage'
  if (t < o.next || t < law.nextShot || o.reload || Math.abs(delta(face - o.yaw)) > 0.22) return
  const eye = { x: o.x, s: o.s, y: o.y + 1.43 }
  const muzzle = { ...offset(o, 0, 0.53), y: o.y + 1.38 }
  if (trace(w, eye, muzzle, o).kind !== 'air' || trace(w, muzzle, target, o, false).kind !== 'air') {
    o.state = 'approach'
    walk(w, o, c, dt, 2.8, 1.45)
    return
  }
  const spread = 0.26 + d * 0.024 + Math.abs(c.speed) * 0.078
  const rng = law.rng
  const aim = {
    x: target.x + (rng() - 0.5) * spread * 2,
    s: target.s + (rng() - 0.5) * spread * 2,
    y: target.y + (rng() - 0.5) * spread * 1.4,
  }
  const hit = trace(w, muzzle, aim, o)
  if (hit.kind === 'officer' || hit.kind === 'person') return
  o.next = t + 0.79 + rng() * 0.51
  law.nextShot = t + 0.42
  o.flash = t + 0.09
  w.p.sound?.('shot', 0.75, o.x, o.s)
  if (hit.kind === 'player') law.damage(o)
  else law.impact(hit)
  if (!--o.ammo) o.reload = t + 1.86
}
