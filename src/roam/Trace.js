import { Vector3 } from 'three'
import { heading, place } from '../world/Path.js'
import { models } from '../vehicle/FleetModels.js'
import { waterHeight } from '../city/Ocean.js'

// Gameplay queries use the same metre coordinates as the contact solver.
// Slab entry times are measured along the entire segment, including its ends.
export function boxEntry(a, dx, dy, ds, b, width, length, floor, height, yaw = 0) {
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw)
  const x = (a.x - b.x) * cs - (a.s - b.s) * sn,
    z = (a.s - b.s) * cs + (a.x - b.x) * sn
  const ux = dx * cs - ds * sn,
    uz = ds * cs + dx * sn
  let near = 0,
    far = 1
  for (let i = 0; i < 3; i++) {
    const p = i === 0 ? x : i === 1 ? z : a.y - floor - height * 0.5
    const v = i === 0 ? ux : i === 1 ? uz : dy
    const r = i === 0 ? width : i === 1 ? length : height * 0.5
    if (Math.abs(v) < 1e-8) {
      if (Math.abs(p) > r) return Infinity
      continue
    }
    const t = -p / v,
      span = Math.abs(r / v)
    near = Math.max(near, t - span)
    far = Math.min(far, t + span)
    if (near > far) return Infinity
  }
  return near
}

export function trace(w, a, b, ignore, actors = true) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    ds = b.s - a.s
  const range = Math.hypot(dx, ds)
  let t = 1.00001,
    kind = 'air',
    body = null
  function test(object, layer, width, length, floor, height, yaw) {
    const u = boxEntry(a, dx, dy, ds, object, width, length, floor, height, yaw)
    if (u < t) {
      t = u
      kind = layer
      body = object
    }
  }
  const grid = w.land.grid
  // Solids straddle neighbouring cells with a four metre overlap.
  let last
  const steps = Math.ceil(range / 3) + 1
  for (let i = 0; i <= steps && i / steps <= t; i++) {
    const x = a.x + (dx * i) / steps,
      s = a.s + (ds * i) / steps
    const cell = grid.near(x, s)
    if (cell && cell !== last)
      for (const v of cell) {
        if (v.kind === 'low') test(v, 'stone', v.w, v.d, w.land.getRoadHeight(v.x, -v.s), 0.67)
        else test(v, 'stone', v.w, v.d, 0, 250)
      }
    last = cell
  }
  for (const list of [w.cars, w.p.fleet.cars, w.kit.boats])
    for (const v of list) {
      if (
        v === ignore ||
        v.active === false ||
        Math.abs(v.x - a.x) > range + 10 ||
        Math.abs(v.s - a.s) > range + 10
      )
        continue
      const k = v.mesh?.scale.x
      if (k) test(v, 'metal', 1.45 * k, 4.5 * k, 60.45, 2.68 * k, v.yaw)
      else {
        const [length, width, h] = models[v.model] || models.sport
        test(v, 'metal', width, length, v.y ?? w.land.road.elevation(v.s), h, v.yaw)
      }
    }
  if (actors) {
    if (!w.vehicle && !w.boat && ignore !== w.c) test(w.c, 'player', 0.244, 0.224, w.c.y, 1.79, w.c.yaw)
    for (const o of w.wanted.officers)
      if (o.active && !o.down && !o.fall && o !== ignore) test(o, 'officer', 0.285, 0.236, o.y, 1.79, o.yaw)
    for (const a1 of w.kit.population.pedestrians.values())
      if (!a1.hidden && !a1.fall && Math.abs(a1.x - a.x) < range + 1 && Math.abs(a1.s - a.s) < range + 1)
        test(a1, 'person', 0.25, 0.22, a1.floor ?? w.land.getRoadHeight(a1.x, -a1.s), 1.76, a1.yaw)
    const n = Math.ceil(range / 0.44) + 1
    for (let i = 1; i <= n && i / n < t; i++) {
      const x = a.x + (dx * i) / n,
        s = a.s + (ds * i) / n,
        y = a.y + (dy * i) / n
      const ground = w.land.getRoadHeight(x, -s)
      if (y <= ground || (y < 61.5 && y <= waterHeight(x, s, w.time))) {
        kind = y <= ground ? 'ground' : 'water'
        body = null
        t = i / n
        break
      }
    }
  }
  t = Math.min(t, 1)
  return { x: a.x + t * dx, s: a.s + t * ds, y: a.y + t * dy, kind, body, t }
}

const origin = new Vector3(),
  direction = new Vector3()
export function chartPoint(c, world) {
  const h = heading(c.s),
    cos = Math.cos(h),
    sin = Math.sin(h)
  place(origin, c.x, c.y, c.s)
  const x = world.x - origin.x,
    z = world.z - origin.z
  return { x: c.x + x * cos - z * sin, s: c.s - x * sin - z * cos, y: world.y }
}
export function playerShot(w) {
  const c = w.c,
    cam = w.view?.rig?.cam,
    gun = w.view?.weapon
  const eye = cam ? chartPoint(c, cam.position) : { x: c.x, s: c.s, y: c.y + 1.54 }
  let yaw = w.orbit,
    pitch = w.tilt
  if (cam) {
    cam.getWorldDirection(direction)
    yaw = heading(c.s) + Math.atan2(direction.x, -direction.z)
    pitch = -Math.asin(direction.y)
  }
  const end = {
    x: eye.x + 95 * Math.sin(yaw),
    s: eye.s + 95 * Math.cos(yaw),
    y: eye.y - 95 * Math.tan(pitch),
  }
  const aim = trace(w, eye, end, c)
  const muzzle = gun?.visible
    ? chartPoint(c, gun.localToWorld(direction.set(0, 0.071, 0.174)))
    : { x: c.x + 0.42 * Math.sin(yaw), s: c.s + 0.42 * Math.cos(yaw), y: c.y + 1.36 }
  // A long barrel or a shoulder offset must not put the origin beyond cover.
  const guard = trace(w, { x: c.x, y: c.y + 1.37, s: c.s }, muzzle, c)
  const hit = guard.kind === 'air' ? trace(w, muzzle, aim, c) : guard
  return { muzzle, hit: hit.kind === 'air' ? aim : hit }
}
