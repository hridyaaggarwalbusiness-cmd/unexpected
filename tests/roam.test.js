import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Road } from '../src/world/Road.js'
import { Game } from '../src/gameplay/Game.js'
import { Input } from '../src/core/Input.js'
import { Roam } from '../src/roam/Roam.js'
import { Profile, decode } from '../src/roam/Save.js'
import { Activities } from '../src/roam/Activities.js'
import { advanceOfficer } from '../src/roam/Officers.js'
import { trace, playerShot, boxEntry } from '../src/roam/Trace.js'
import { Wake } from '../src/city/Wake.js'
import { Wanted } from '../src/roam/Wanted.js'
import { Population } from '../src/city/Crowd.js'
import { waterHeight, getWaterNormal, getWaterVelocity } from '../src/city/Marina.js'
import { distance, move, ramps } from '../src/roam/Terrain.js'
import { heading, place } from '../src/world/Path.js'
import { scenery } from '../src/city/Scenery.js'
import { doorPoint } from '../src/roam/Access.js'
function world() {
  const road = new Road(),
    game = new Game(road, new Input(), 2)
  const kit = { benches: [], parked: [], locations: [], boats: [], obstacles: [] }
  kit.population = new Population(kit)
  const w = new Roam(game, kit)
  w.view = { group: new T.Group(), reset() {} }
  new Activities(w)
  new Wanted(w)
  w.resume()
  w.p.fleet.cars.forEach((v) => (v.active = false))
  w.run = (n) => {
    for (let j = 0; j < n; j++) game.advance(1 / 120)
  }
  w.at = (x, s, yaw = 0) => {
    Object.assign(w.aurex, { x, s, yaw })
    w.take(w.aurex)
    game.sync()
  }
  return w
}
test('released steering retains a Cartesian heading on mountain bends', () => {
  const v = { x: 95, s: 13360, yaw: 0.23, travelYaw: 0.23 }
  const start = place(new T.Vector3(), v.x, 0, v.s),
    angle = v.yaw - heading(v.s)
  for (let i = 0; i < 2000; i++) move(v, 0.06 * Math.sin(v.yaw), 0.06 * Math.cos(v.yaw))
  const end = place(new T.Vector3(), v.x, 0, v.s)
  assert.ok(end.distanceTo(start.add(new T.Vector3(Math.sin(angle) * 120, 0, -Math.cos(angle) * 120))) < 0.06)
})
test('wheels drive over the kerb onto grass and return without centering', () => {
  const w = world()
  w.at(3, 12569, 1.57)
  w.input.held.add('KeyW')
  const seen = new Set()
  for (let i = 0; i < 240; i++) {
    w.run(1)
    for (const b of w.c.suspension.wheels) {
      seen.add(b.kind)
      assert.ok(Number.isFinite(b.ny))
    }
  }
  assert.ok(w.c.x > 15)
  assert.ok(['grass', 'pavement', 'asphalt'].every((x) => seen.has(x)))
  w.input.held.clear()
  w.input.held.add('KeyS')
  w.run(960)
  assert.ok(w.c.x < 9 && w.c.x > -9)
  w.at(60, 13590)
  w.input.held.clear()
  w.input.held.add('KeyW')
  const y = w.c.y
  w.run(200)
  assert.ok(w.c.y > y && w.c.x > 59)
})
test('F sequences, jump, sprint, alternative exits and pause ownership', () => {
  const w = world()
  const point = doorPoint(w.vehicle, -1)
  w.land.grid.add(point.x, point.s, 0.6, 0.6)
  w.key('KeyF')
  w.key('KeyF')
  w.run(165)
  assert.equal(w.mode, 'ON_FOOT')
  assert.ok(w.c.x > w.aurex.x)
  w.key('KeyF')
  w.run(165)
  assert.equal(w.vehicle, w.aurex)
  w.key('KeyF')
  w.run(165)
  const y = w.c.y
  w.key('Space')
  w.run(35)
  assert.ok(w.c.y > y + 0.5)
  w.input.held.add('ShiftLeft')
  w.input.held.add('KeyW')
  w.run(160)
  assert.ok(w.walker.grounded && w.c.speed > 6)
  w.game.pause()
  const t = w.time
  w.run(100)
  assert.equal(w.time, t)
})
test('save migration, corrupt data, currency constraints and idempotent settlement', () => {
  let saved
  const storage = {
    setItem(k, v) {
      saved = v
    },
    getItem() {
      return saved
    },
  }
  const p = new Profile(storage)
  assert.equal(
    p.buy(800, () => {}),
    false,
  )
  assert.equal(
    p.buy(-1, () => {}),
    false,
  )
  const id = p.issue()
  assert.ok(p.reward(id, 'delivery', 600, { x: 2, s: 12590 }))
  assert.ok(p.buy(850, (a) => (a.owned.hatch = { paint: 0xdb0617 })))
  const q = new Profile(storage)
  assert.equal(q.data.money, 500)
  assert.equal(q.reward(id, 'delivery', 600, { x: 2, s: 12590 }), false)
  assert.equal(q.data.owned.hatch.paint, 0xdb0617)
  for (const raw of [
    'xxx',
    '{}',
    JSON.stringify({ ...q.data, money: -1 }),
    JSON.stringify({ ...q.data, version: 2 }),
  ])
    assert.equal(decode(raw).money, 750)
})
test('director, pickup, boarding, clean fare, delivery, cancellation and retry', () => {
  const w = world(),
    m = w.missions
  w.run(1120)
  assert.ok(m.offer)
  assert.ok(m.start('fare'))
  assert.ok(!m.start('race'))
  w.at(-4, 12946)
  w.run(280)
  assert.equal(m.active.stage, 'riding')
  let { x, s } = m.active.goal
  w.at(x, s)
  w.run(250)
  assert.equal(w.save.data.completed.fare, 1)
  const cash = w.save.data.money
  assert.ok(cash > 950 && cash <= 1250)
  m.start('delivery')
  w.at(491, 12942)
  w.run(10)
  ;({ x, s } = m.active.goal)
  w.at(x, s)
  w.run(10)
  assert.equal(w.save.data.money, cash + 660)
  const count = w.cars.length
  for (let i = 0; i < 5; i++) {
    m.start('luxury')
    m.finish(false)
    assert.equal(w.cars.length, count)
  }
})
test('water normal and velocity match the wave function', () => {
  const x = -290,
    s = 13000,
    t = 1.3
  assert.ok(Math.abs(getWaterNormal(x, s, t).length() - 1) < 1e-6)
  assert.ok(
    Math.abs(
      (waterHeight(x, s, t + 0.001) - waterHeight(x, s, t - 0.001)) / 0.002 - getWaterVelocity(x, s, t).y,
    ) < 1e-5,
  )
})
test('deep water drag, submerged exit and swim', () => {
  const w = world()
  w.at(-245, 13040, -Math.PI / 2)
  w.c.speed = 22
  w.input.held.add('KeyW')
  let shallow = false,
    deep = false
  for (let i = 0; i < 1250; i++) {
    w.run(1)
    const d = w.land.getWaterDepth(w.c.x, w.c.s, w.time)
    shallow ||= d > 0.1 && d < 0.8
    deep ||= d > 1.2
  }
  assert.ok(shallow && deep, `x=${w.c.x} y=${w.c.y}`)
  assert.ok(w.c.y < 60)
  w.input.held.clear()
  w.key('KeyF')
  w.run(250)
  assert.equal(w.mode, 'SWIMMING')
  assert.ok(Math.abs(w.c.y + 1.32 - waterHeight(w.c.x, w.c.s, w.time)) < 0.4)
})
for (const type of ['jet-ski', 'speedboat'])
  test(type + ' boarding, propulsion, rescue and disembark', () => {
    const w = world()
    w.key('KeyF')
    w.run(160)
    const b = {
      type,
      x: -268,
      s: 12723 + (type === 'jet-ski' ? 3.8 : 6.5),
      boarding: { x: -268, s: 12724 },
      mesh: { scale: { x: 0.34 } },
    }
    w.kit.boats.push(b, { ...b, x: -252, boarding: { x: -252, s: 12724 } })
    Object.assign(w.c, { x: -268, s: 12724, y: 61.59 })
    w.missions.start('rescue')
    w.key('KeyF')
    w.run(120)
    assert.equal(w.mode, 'WATERCRAFT')
    w.input.held.add('KeyW')
    w.run(160)
    w.input.held.clear()
    assert.ok(w.c.s > 12733 && w.c.speed > 5)
    assert.ok(Number.isFinite(b.roll) && Math.abs(b.y - 60.8) < 1)
    Object.assign(w.c, w.missions.active.swimmer, { speed: 0 })
    w.run(2)
    assert.equal(w.missions.active.stage, 'rescued')
    Object.assign(w.c, { x: -281, s: 12723, speed: 0 })
    w.run(3)
    assert.equal(w.save.data.completed.rescue, 1)
    w.key('KeyF')
    w.run(140)
    assert.equal(w.mode, 'SWIMMING')
  })
test('free patrols search last sighting and release independently of story', () => {
  const w = world()
  w.wanted.report(4)
  w.run(12)
  assert.ok(w.p.chasing && w.p.heli.active)
  assert.equal(w.p.fleet.cars.filter((v) => v.active && v.police).length, 4)
  w.at(393, 13185)
  w.run(2750)
  assert.equal(w.wanted.level, 0)
  assert.ok(w.p.finished && !w.p.chasing)
})
test('actual scenery supports clear showroom doors, pier walks and stunt run-ups', () => {
  const texture = new T.Texture(),
    kit = {
      model: new Proxy({}, { get: () => new T.BoxGeometry() }),
      sky: texture,
      normal: texture,
      rock: texture,
      rockNormal: texture,
      concrete: texture,
      light: { value: new T.Vector4() },
    }
  const old = globalThis.document,
    road = new Road()
  try {
    globalThis.document = {
      createElement: () => ({
        getContext() {
          return new Proxy({ canvas: this }, { get: (o, n) => o[n] || (() => {}) })
        },
      }),
    }
    scenery(new T.Group(), road, kit)
  } finally {
    if (old) globalThis.document = old
    else delete globalThis.document
  }
  kit.population = new Population(kit)
  const w = new Roam(new Game(road, new Input(), 1), kit)
  w.resume()
  for (const l of kit.locations.filter((l) => l.interior)) {
    const u = l.approach[0],
      v = l.approach[3]
    for (let i = 0; i < 10; i++) {
      const x = T.MathUtils.lerp(u.x, v.x, i / 10),
        s = T.MathUtils.lerp(u.s, v.s, i / 10)
      assert.ok(!w.blocked(x, s, 0.31), l.type)
    }
  }
  for (const ramp of ramps)
    for (let s = ramp.s - 20; s < ramp.s + 40; s += 3) assert.ok(!w.blocked(ramp.x, s, 1.6))
  for (let x = -214; x >= -268; x -= 0.5) assert.ok(!w.blocked(x, 12723, 0.31))
})
test('unpowered airborne suspension clears a marked ramp and lands', () => {
  const w = world(),
    r = ramps[0]
  w.at(r.x, r.s - 11)
  w.c.speed = 19
  let air = 0
  for (let i = 0; i < 350; i++) {
    w.run(1)
    if (!w.c.contacts) air++
  }
  assert.ok(air > 24)
  assert.equal(w.c.contacts, 4)
})
test('swimmers can wade ashore and step up the plaza stairs', () => {
  const w = world()
  w.key('KeyF')
  w.run(160)
  Object.assign(w.c, { x: -290, s: 13040, y: 59.55, yaw: Math.PI / 2 })
  w.orbit = Math.PI / 2
  w.walker.direction = w.orbit
  w.input.held.add('KeyW')
  w.run(120)
  assert.equal(w.mode, 'SWIMMING')
  w.run(2900)
  assert.equal(w.mode, 'ON_FOOT')
  assert.ok(w.walker.grounded && w.c.x > -245)
  Object.assign(w.c, { x: 34.8, s: 12792, y: w.land.getRoadHeight(34.8, -12792) })
  w.stop()
  w.run(90)
  assert.ok(w.c.x > 36 && w.c.y > w.game.road.elevation(w.c.s) + 0.5)
})
test('capsule can clear a bench but not a building facade', () => {
  const w = world(),
    g = w.land.grid
  g.add(18, 12760, 2, 0.6, 'low')
  g.add(18, 12765, 2, 0.6)
  assert.ok(g.hit(18, 12760, 0.31))
  assert.ok(!g.hit(18, 12760, 0.31, false, 0.82))
  assert.ok(g.hit(18, 12765, 0.31, false, 0.82))
})
test('patrol can reach a stationary player beyond the story blockade and detain them', () => {
  const w = world()
  w.wanted.report(2)
  w.run(1200)
  assert.equal(w.wanted.level, 0)
  assert.equal(w.save.data.money, 630)
})
test('challenge routes, speed gates and clean luxury drop-off settle exactly once', () => {
  const w = world(),
    m = w.missions
  for (const name of ['race', 'speed']) {
    const before = w.cars.length
    assert.ok(m.start(name))
    for (const { x, s } of m.active.route) {
      w.at(x, s)
      w.c.speed = 25
      w.run(1)
    }
    assert.equal(w.save.data.completed[name], 1)
    assert.equal(w.cars.length, before)
  }
  assert.ok(m.start('luxury'))
  const v = m.active.car
  w.take(v)
  w.run(2)
  Object.assign(v, m.active.goal)
  w.take(v)
  w.run(2)
  assert.equal(w.save.data.completed.luxury, 1)
  assert.ok(w.cars.includes(v))
  w.key('KeyF')
  w.run(180)
  assert.ok(!w.cars.includes(v))
})
test('a pistol shot escalates patrols, uses ammunition and reloads', () => {
  const w = world()
  w.key('KeyF')
  w.run(170)
  w.key('KeyQ')
  w.wanted.fire()
  w.wanted.fire()
  assert.equal(w.wanted.ammo, 7)
  assert.equal(w.wanted.level, 1)
  w.key('KeyR')
  w.run(170)
  assert.equal(w.wanted.ammo, 8)
})
test('post-blockade story handoff displays the evasion beat and hands over to free roam', () => {
  const w = world()
  w.p.evaded = 0
  w.p.set('CITY_BOUNDARY')
  w.run(72)
  assert.equal(w.p.state, 'PURSUIT_EVADED')
  w.run(542)
  assert.equal(w.p.state, 'SECOND_CITY_FREE_ROAM')
  assert.ok(w.active && w.c.terrain)
})
test('priority parcel and roadside pickup use distinct rewards and recycle the event car', () => {
  const w = world(),
    m = w.missions
  const count = w.cars.length
  m.index = 7
  m.next = 0
  m.director()
  assert.equal(m.offer.kind, 'stranded')
  const p = m.offer.point
  m.start('stranded')
  w.at(p.x - 4, p.s - 4)
  w.run(280)
  assert.equal(m.active.stage, 'riding')
  w.at(m.active.goal.x, m.active.goal.s)
  w.run(250)
  assert.equal(w.save.data.completed.stranded, 1)
  assert.equal(m.ambient, null)
  w.run(2)
  assert.equal(w.cars.length, count)
  m.start('priority')
  const cash = w.save.data.money
  for (let i = 0; i < 2; i++) {
    w.at(m.active.goal.x, m.active.goal.s)
    w.run(4)
  }
  assert.equal(w.save.data.completed.priority, 1)
  assert.ok(w.save.data.money - cash >= 960)
})
test('nearby pedestrians move and stagger their reaction to the horn while the driver idles', () => {
  const w = world(),
    people = w.kit.population.pedestrians
  w.run(220)
  const before = [...people.values()].map((a) => [a, a.x, a.s])
  w.run(140)
  assert.ok(before.filter(([a, x, s]) => distance(a, { x, s }) > 0.4).length > 2)
  w.key('KeyH')
  w.run(41)
  const times = new Set([...people.values()].map((a) => a.delay).filter(Boolean))
  assert.ok(times.size >= 2)
  w.run(124)
  assert.ok([...people.values()].some((a) => a.state === 'react' || a.state === 'flee'))
})
test('depot getaway requires clearing the alarm and awards the vault job only once', () => {
  const w = world()
  w.missions.start('vault')
  assert.equal(w.wanted.level, 3)
  w.at(495, 13080)
  w.run(10)
  assert.ok(w.missions.active)
  w.run(2200)
  assert.equal(w.save.data.completed.vault, 1)
  const money = w.save.data.money
  w.run(60)
  assert.equal(w.save.data.money, money)
})

test('walk, jog, sprint and reverse converge without orbit feedback', () => {
  const w = world()
  w.key('KeyF')
  w.run(160)
  const held = w.input.held
  held.add('KeyW')
  for (const [key, speed] of [
    ['KeyC', 1.82],
    ['', 4.05],
    ['ShiftLeft', 6.85],
  ]) {
    if (key) held.add(key)
    w.run(145)
    assert.ok(Math.abs(w.walker.pace - speed) < 0.04)
    held.delete(key)
  }
  held.clear()
  held.add('KeyS')
  for (let i = 0; i < 225; i++) {
    const a = w.orbit
    w.run(1)
    assert.ok(Math.abs(w.orbit - a) < 0.036)
  }
  assert.ok(Math.cos(w.orbit) < -0.99)
  held.clear()
  held.add('KeyD')
  w.run(210)
  const a = w.orbit
  w.run(210)
  assert.ok(Math.abs(a - w.orbit) < 0.01)
  w.orbit += 0.9
  w.mouse = 1
  w.manual = w.time + 1
  const manual = w.orbit
  w.run(80)
  assert.equal(w.orbit, manual)
  w.run(255)
  assert.ok(Math.cos(w.orbit - w.c.yaw) > 0.995)
})

test('thin wall stops the swept nose once and permits immediate reverse or local recovery', () => {
  const w = world()
  w.at(2, 12559)
  w.land.grid.add(0, 12578, 25, 0.08)
  let hits = 0
  w.addEventListener('impact', () => hits++)
  w.c.speed = 80
  w.input.held.add('KeyW')
  w.run(270)
  assert.ok(w.c.s > 12575 && w.c.s < 12575.7, String(w.c.s))
  assert.equal(hits, 1)
  assert.ok(w.stuck)
  w.input.held.clear()
  w.input.held.add('KeyS')
  w.run(60)
  assert.ok(w.c.speed < -0.5 && w.c.s < 12575.5, [w.c.speed, w.c.s].join(' '))
  w.input.held.clear()
  w.input.held.add('KeyW')
  w.run(650)
  assert.ok(w.stuck)
  const start = { x: w.c.x, s: w.c.s }
  w.key('KeyB')
  assert.ok(distance(start, w.c) > 2 && distance(start, w.c) < 19 && !w.stuck)
  assert.ok(!w.drive.contacts.find(w, w.c, 0, 0).body)
})
test('oblique impacts preserve tangential velocity and separate normally', () => {
  const w = world()
  w.at(2, 12559, 0.56)
  w.land.grid.add(2, 12562, 30, 0.1)
  Object.assign(w.c, { vx: 42, vs: 68, speed: 80 })
  w.drive.contacts.advance(w, w.c, 1 / 120)
  assert.ok(w.c.vx > 41 && Math.abs(w.c.vs) < 0.01 && w.c.speed > 41)
})
test('pedestrian contacts transfer limited momentum, report once and recover', async () => {
  const { fallStep } = await import('../src/city/Impacts.js')
  for (const speed of [2, 9, 25]) {
    const w = world()
    w.run(6)
    const a = w.kit.population.pedestrians.values().next().value
    Object.assign(a, { x: w.c.x, s: w.c.s + 2.43, yaw: 0 })
    w.c.speed = speed
    w.run(2)
    assert.ok(a.fall && w.c.speed > speed * 0.87)
    assert.equal(w.wanted.level, speed > 12 ? 2 : speed > 5 ? 1 : 0)
    assert.equal(!!a.fall.joints, speed > 12)
    for (let n = 0; n < 150 && a.fall; n++) fallStep(w, a, 1 / 30, n / 30)
    assert.ok(!a.fall && Number.isFinite(a.yaw))
  }
})
test('unaccepted jobs stay off the map and a cancelled route cannot reactivate', () => {
  const w = world(),
    m = w.missions
  w.run(1100)
  assert.ok(m.offer)
  assert.ok(!m.target && !m.active && !m.title && !w.until)
  const plan = m.plan('delivery')
  assert.ok(m.start('delivery', null, plan))
  w.at(m.target.x, m.target.s)
  w.run(2)
  assert.equal(m.target, plan.destination)
  w.key('KeyX')
  w.key('KeyG')
  assert.ok(!m.target && !m.active && !m.retry && !w.p.exploreNav)
  m.start('speed')
  m.finish(false)
  w.key('KeyG')
  assert.equal(m.active.kind, 'speed')
  assert.equal(m.active.index, 0)
})
test('continuous mouse turn through a full circle, then automatic corner follow', () => {
  const w = world()
  w.key('KeyF')
  w.run(160)
  Object.assign(w.c, { x: 0, s: 12910 })
  w.input.held.add('KeyW')
  w.input.held.add('ShiftLeft')
  const start = w.orbit
  for (let j = 0; j < 360; j++) {
    w.mouse = j + 1
    w.orbit += Math.PI / 180
    w.manual = w.time + 0.25
    w.run(1)
    assert.ok(Math.cos(w.orbit - w.c.yaw) > 0.96)
  }
  assert.ok(Math.abs(w.orbit - start - 2 * Math.PI) < 0.001)
  w.input.held.clear()
  w.input.held.add('KeyA')
  w.run(230)
  assert.ok(Math.cos(w.c.yaw - w.orbit) > 0.99 && Math.sin(w.orbit - start) < -0.96)
})
test('entry from a side view eases behind the wheel and avoids a one-frame yaw cut', () => {
  const w = world()
  w.key('KeyF')
  w.run(159)
  w.orbit = 2.8
  w.c.speed = 4
  w.key('KeyF')
  assert.ok(w.transition)
  for (let i = 0; i < 160; i++) {
    const yaw = w.orbit
    w.run(1)
    assert.ok(Math.abs(w.orbit - yaw) < 0.04)
  }
  assert.equal(w.vehicle, w.aurex)
  assert.equal(w.orbit, 0)
})
test('sub-centimetre cover blocks a muzzle behind it and a second ray from a moving officer', () => {
  const w = world()
  w.key('KeyF')
  w.run(170)
  const { x, y, s } = w.c
  w.orbit = 0
  w.land.grid.add(x, s + 0.15, 1, 0.007)
  const { hit } = playerShot(w)
  assert.equal(hit.kind, 'stone')
  assert.ok(hit.s < s + 0.15)
  assert.equal(trace(w, { x, s: s + 50, y: y + 1.6 }, { x, s, y: y + 1 }, null, false).kind, 'stone')
  assert.equal(boxEntry({ x: 0, y: 1, s: 0 }, 0, 0, 20, { x: 0, s: 10 }, 1, 3, 0, 2, Math.PI / 2), 0.45)
})

test('an officer cannot arrest through a door or with a moving target', () => {
  const w = world()
  w.key('KeyF')
  w.run(170)
  const l = w.wanted
  l.report(1)
  const o = l.officers[0]
  Object.assign(o, {
    ...w.c,
    active: true,
    state: 'approach',
    s: w.c.s + 1.37,
    visible: true,
    side: 1,
    pace: 0,
    distance: 0,
  })
  w.c.speed = 1.1
  advanceOfficer(w, o, 1 / 30)
  assert.ok(!l.contact)
  w.c.speed = 0
  advanceOfficer(w, o, 1 / 30)
  assert.ok(l.contact)
  l.contact = false
  w.land.grid.add(o.x, o.s - 0.5, 1, 0.1)
  advanceOfficer(w, o, 1 / 30)
  assert.ok(!l.contact)
})

test('eight individual police hits cause one defeat and a delayed checkpoint restore', () => {
  const w = world(),
    l = w.wanted
  const from = { x: 1, s: 12555 }
  w.key('KeyF')
  w.run(170)
  for (let i = 1; i <= 7; i++) {
    l.damage(from)
    assert.equal(l.hp, 100 - 13 * i)
    assert.ok(!l.defeat)
  }
  l.damage(from)
  const recovery = l.defeat
  assert.equal(l.hp, 0)
  w.run(130)
  l.damage(from)
  assert.equal(l.defeat, recovery)
  assert.equal(l.hp, 0)
  w.run(231)
  assert.equal(l.hp, 100)
  assert.equal(w.mode, 'DRIVING')
  assert.equal(l.level, 0)
})

test('patrol dispatch rejects visible or overlapping starts and stops tracking an unseen driver', () => {
  const w = world(),
    law = w.wanted
  const v = { x: w.c.x, s: w.c.s + 61 }
  assert.equal(law.canSpawn(v), false)
  v.s = w.c.s - 54
  assert.equal(law.canSpawn(v), true)
  const parked = { ...v, model: 'sedan' }
  w.cars.push(parked)
  assert.equal(law.canSpawn(v), false)
  law.report(2)
  const last = law.last.x
  w.c.x += 10
  law.lost = 3
  law.tick(1 / 120)
  assert.ok(law.search)
  assert.equal(law.last.x, last)
  assert.equal(law.arrest, 0)
})

test('wake impulses wrap in a fixed pool and clear between checkpoints', () => {
  const wake = new Wake({ value: 0 })
  for (let i = 0; i <= wake.capacity; i++) wake.add(i, 12723, 1, 0.9)
  assert.equal(wake.data.getX(0), wake.capacity)
  assert.equal(wake.data.count, wake.capacity)
  wake.reset()
  assert.ok(!wake.data.array.some(Boolean))
  assert.equal(wake.active.value, 0)
  wake.dispose()
})

test('pre-refinement profiles retain their balance, new purchases and wardrobe after reload', () => {
  const data = world().save.data
  data.money = 872
  data.outfit = 1
  delete data.supplies
  delete data.trousers
  const next = decode(JSON.stringify(data))
  assert.equal(next.money, 872)
  assert.equal(next.outfit, 1)
  assert.deepEqual(next.supplies, {})
  next.supplies.Water = 2
  next.trousers = 3
  assert.deepEqual(decode(JSON.stringify(next)), next)
})
