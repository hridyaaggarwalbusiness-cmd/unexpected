import { vehicleAnchors } from '../vehicle/FleetModels.js'
import { distance, offset, pier } from './Terrain.js'
import { waterHeight } from '../city/Marina.js'
import { overlaps } from './Motion.js'

const anchor = (v, arr) => offset(v, arr[0], -arr[2])
export function doorPoint(v, side) {
  const door = vehicleAnchors(v.model).doors[+(side > 0)]
  return { ...anchor(v, door.entry), side }
}
export function seatPoint(v, side = -1) {
  const seat = vehicleAnchors(v.model).doors[+(side > 0)].seat
  return { ...anchor(v, seat), y: v.y + seat[1] - (v.model === 'aurex' ? 0.77 : 0.66), yaw: v.yaw }
}
export function nearestAccess(w) {
  const { c, mode, vehicle, boat, land } = w
  if (mode === 'WATERCRAFT') {
    if (
      distance(c, boat.boarding) < 7 &&
      pier(boat.boarding.x, boat.boarding.s) &&
      !w.blocked(boat.boarding.x, boat.boarding.s, 0.32) &&
      land.grid.clear(c, boat.boarding)
    )
      return { boat, point: boat.boarding }
    // A different pier may be closer than the original berth.
    for (const s of [12723, 12774, 12825, 12876]) {
      const point = { x: Math.max(-276, Math.min(-241, c.x)), s }
      if (
        distance(c, point) < (boat.type === 'jet-ski' ? 4.7 : 4.8 + 2.4 * Math.abs(Math.sin(c.yaw))) &&
        !w.blocked(point.x, s, 0.32) &&
        land.grid.clear(c, point)
      )
        return { boat, point }
    }
    for (const side of [1, -1]) {
      const point = offset(c, side * (boat.type === 'jet-ski' ? 1.1 : 2.1), 0)
      if (!w.blocked(point.x, point.s, 0.3)) return { boat, point }
    }
    return
  }
  const driving = mode === 'DRIVING'
  let best = Infinity,
    result
  for (const v of driving ? [vehicle] : w.cars) {
    if ((!driving && v.flood > 0.36) || v.display || v.locked || distance(v, c) > 4.5) continue
    for (const side of [-1, 1]) {
      const point = doorPoint(v, side)
      const d = driving ? (side === -1 ? 0 : 1) : distance(point, c)
      if (d >= best || d > 2.05 || w.blocked(point.x, point.s, 0.35, v) || !land.grid.clear(c, point))
        continue
      // Check the whole path from the approach to the sill. A clear
      // landing point alone misses narrow bollards and passing cars.
      if (
        [0.28, 0.55, 0.8].some((t) =>
          w.blocked(c.x + (point.x - c.x) * t, c.s + (point.s - c.s) * t, 0.245, v),
        )
      )
        continue
      if (!driving && overlaps(v, (c.x + point.x) * 0.5, (c.s + point.s) * 0.5, 0.01)) continue
      if (
        w.p.fleet.cars.some(
          (o) =>
            o.active &&
            overlaps(
              o,
              point.x - 0.38 * o.speed * Math.sin(o.yaw),
              point.s - 0.38 * o.speed * Math.cos(o.yaw),
              0.43,
            ),
        )
      )
        continue
      best = d
      result = { v, point, side }
    }
  }
  if (!driving)
    for (const b of w.kit.boats) {
      if (b.type === 'yacht') continue
      const d = distance(b, c)
      const berth = distance(c, b.boarding) < 2.45 && distance(b, b.boarding) < 6
      if ((berth || d < (b.type === 'jet-ski' ? 2.4 : 4.8)) && d < best) {
        best = d
        result = { boat: b, point: { x: c.x, s: c.s } }
      }
    }
  return result
}
export function useAccess(w) {
  if (w.mode === 'ON_FOOT' && !w.walker.grounded) return
  if (Math.abs(w.c.speed) > (w.vehicle || w.boat ? 2.6 : 4.5)) return w.notify('Slow down to board or leave')
  const a = nearestAccess(w)
  if (!a) return w.notify('Move closer to a clear door or berth')
  if (w.missions?.locksExit()) return w.notify('Finish the trip or cancel with X')
  if (a.v && a.v.y === undefined) a.v.y = w.land.getRoadHeight(a.v.x, -a.v.s)
  const exit = ['DRIVING', 'WATERCRAFT'].includes(w.mode)
  const { c } = w
  w.aim = w.equipped = false
  w.transition = {
    ...a,
    exit,
    elapsed: 0,
    orbit: w.orbit,
    start: { x: c.x, s: c.s, y: c.y, yaw: c.yaw },
    duration: a.boat ? 0.85 : 1.25,
  }
  w.manual = 0
  w.mode = 'INTERACTING'
  w.stop()
}
export function finishAccess(w, a) {
  const { point, v, boat, exit } = a
  if (exit) {
    if (w.blocked(point.x, point.s, 0.32, v)) {
      w.mode = boat ? 'WATERCRAFT' : 'DRIVING'
      w.notify('Exit blocked')
    } else {
      if (boat) boat.controlled = false
      w.boat = w.vehicle = null
      const sea = waterHeight(point.x, point.s, w.time)
      const h = w.land.getRoadHeight(point.x, -point.s)
      const swim = sea - h > 1.25
      Object.assign(w.c, { x: point.x, s: point.s, y: swim ? sea - 1.32 : h, roll: 0, pitch: 0, rpm: 0 })
      Object.assign(w.walker, {
        vy: 0,
        pace: 0,
        blend: 0,
        grounded: !swim,
        frame: undefined,
        direction: w.c.yaw,
      })
      if (v?.temporary) w.missions.remove(v)
      w.mode = swim ? 'SWIMMING' : 'ON_FOOT'
      if (swim) w.splash()
    }
  } else if (boat) {
    w.boat = boat
    Object.assign(boat, {
      yaw: boat.yaw || 0,
      controlled: true,
      vy: 0,
      dp: 0,
      dr: 0,
      y: waterHeight(boat.x, boat.s, w.time),
      roll: 0,
      pitch: 0,
    })
    Object.assign(w.c, { x: boat.x, s: boat.s, y: boat.y, yaw: boat.yaw, roll: 0, pitch: 0 })
    w.mode = 'WATERCRAFT'
  } else w.take(v)
  w.transition = null
  w.manual = 0
  w.game.sync()
}
