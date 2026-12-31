import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/gameplay/Game.js'
import { Road } from '../src/world/Road.js'
import {
  BLOCK,
  BORDER,
  PORTAL,
  TUNNEL,
  exit,
  nodes,
  route,
  path,
  roads,
  MOTORWAY,
} from '../src/city/Network.js'
import { swept } from '../src/city/Incidents.js'

function city(seed = 0, s = 3590, x = 1.8, speed = 0) {
  const g = new Game(new Road(), { gas: false, turn: 0, brake: false, handbrake: false }, seed)
  const d = g.director
  Object.assign(g.car, { city: true, x, s, speed, vs: speed })
  g.car.suspension.sample(g.road, g.car, 0, true)
  d.active = d.won = true
  d.time = 46
  d.pursuit.begin()
  g.change('driving')
  return g
}
function step(g, n) {
  for (let i = 0; i < n; i++) g.advance(1 / 120)
}
test('the first ten active seconds are peaceful in each district, including a pause', () => {
  for (const [x, voice] of [
    [1, 'quay'],
    [172, 'market'],
    [395, 'hills'],
  ]) {
    const g = city(0, 4040, x),
      p = g.director.pursuit
    step(g, 600)
    g.pause()
    step(g, 1000)
    g.pause()
    step(g, 599)
    assert.equal(p.ticks, 1199)
    assert.equal(p.radio, 0)
    assert.ok(!p.chasing && p.fleet.cars.every((v) => !v.active || !v.police))
    step(g, 1)
    assert.equal(p.state, 'STOLEN_VEHICLE_ALERT')
    assert.equal(p.voice, voice)
    step(g, 316)
    assert.ok(p.chasing && p.nav.distance > 0)
    assert.equal(p.fleet.cars.filter((v) => v.active && v.police).length, 2)
  }
})
test('all junctions connect to highway, rerouting includes turns and U-turns', () => {
  for (const n of nodes) {
    const result = path(n, exit)
    assert.ok(Number.isFinite(result.distance))
    if (n !== exit) assert.equal(result.lanes.at(-1).to, exit)
  }
  const waterfront = route({ x: 0, s: 4200, yaw: 0 })
  const market = route({ x: 172, s: 4200, yaw: 0 })
  const away = route({ x: 0, s: 4200, yaw: Math.PI })
  assert.equal(waterfront.distance, 650)
  assert.equal(market.distance, 822)
  assert.ok(Math.abs(market.direction) > 1)
  assert.ok(Math.abs(away.direction) > 3)
  assert.equal(
    roads.filter((e) => e.highway).reduce((sum, e) => sum + e.length, 0),
    BORDER - MOTORWAY,
  )
})
test('keyboard steering can leave the boulevard and drive across a block', () => {
  const g = city(0, 3639, 1.8, 12)
  g.input.turn = 1
  for (let i = 0; i < 180 && g.car.yaw < 1.32; i++) step(g, 1)
  g.input.turn = 0
  g.input.gas = true
  step(g, 465)
  assert.ok(g.car.x > 78 && Math.abs(g.car.s - 3650) < 7)
  assert.equal(g.car.contacts, 4)
})
test('a sustained box leads to capture and clean retry, restarting restores the bridge', () => {
  const g = city(3, 3980),
    p = g.director.pursuit
  step(g, 1201)
  for (let i = 0; i < 3600 && g.phase === 'driving'; i++) step(g, 1)
  assert.equal(g.phase, 'failed')
  assert.equal(p.state, 'PURSUIT_FAILED')
  assert.ok(p.fleet.capture >= 4)
  g.restart(true)
  assert.equal(g.phase, 'driving')
  assert.equal(p.state, 'STOLEN_VEHICLE_ALERT')
  assert.equal(p.fleet.capture, 0)
  assert.equal(g.director.scale, 1)
  assert.equal(p.events.breach, -1)
  assert.ok(!p.heli.active && !p.nav)
  g.restart()
  assert.equal(g.car.s, 16)
  assert.ok(!g.car.city && !p.active && !g.director.won)
})
test('all seeded pursuits reach Bellavista, with tunnel occlusion and one fire after clearance', () => {
  const seen = new Set(),
    layouts = new Set()
  for (let i = 0; i < 8; i++) {
    const g = city(i),
      p = g.director.pursuit
    g.retryPursuit()
    g.input.gas = true
    const fx = []
    p.effect = (x, s, kind) => {
      if (kind === 'fire') fx.push(g.car.s)
    }
    layouts.add(p.events.list.map((e) => e.kind).join(' '))
    let covered = false,
      back = false
    for (let j = 0; j < 11600 && !p.finished; j++) {
      step(g, 1)
      if (g.car.s > TUNNEL + 90 && g.car.s < PORTAL - 90) {
        covered = true
        assert.ok(p.heli.active && p.heli.light < 0.01 && p.heli.y > 42)
      }
      if (g.car.s > PORTAL + 130 && p.heli.light > 0.85) back = true
      if (p.events.active) seen.add(p.events.active.kind)
      if (!p.events.list.every((e) => e.age < 0 || e.passed >= 0 || e === p.events.active))
        assert.fail('event overlap')
    }
    assert.ok(covered && back && p.finished)
    assert.equal(fx.length, 1)
    assert.ok(fx[0] > BLOCK + 19)
    assert.equal(p.radio, 2)
    assert.equal(g.director.scale, 1)
    step(g, 650)
    assert.equal(p.state, 'SECOND_CITY_FREE_ROAM')
    assert.equal(p.fade, 0)
    assert.ok(!p.chasing && g.car.s > BORDER + 100 && g.car.contacts === 4)
    assert.ok(p.fleet.cars.filter((v) => v.police && v.active).every((v) => v.speed < 2))
  }
  assert.equal(seen.size, 5)
  assert.ok(layouts.size >= 4)
})
test('blockade contact depends on speed and approach lane, swept checks catch skipped boxes', () => {
  assert.ok(swept(-3, -6, 3, 6, 0.5, 0.5))
  assert.ok(!swept(3, -6, 3, 6, 0.5, 0.5))
  for (const [x, speed, breaks] of [
    [5, 5, false],
    [0, 7, true],
    [6, 62, true],
  ]) {
    const g = city(0, BLOCK - 4, x, speed),
      p = g.director.pursuit
    p.identify(g.car)
    p.alert = 4
    step(g, 30)
    assert.equal(p.events.breach >= 0, breaks)
    assert.equal(p.events.fire, -1)
    if (!breaks) assert.equal(g.car.speed, 0)
    else assert.ok(g.car.speed > speed * 0.5)
  }
})

test('turning into the market during a pursuit recalculates guidance from the new street', () => {
  const g = city(1, 3639, 1.8, 12),
    p = g.director.pursuit
  p.identify(g.car)
  p.alert = 3
  step(g, 1)
  const original = p.nav
  g.input.turn = 1
  for (let i = 0; i < 180 && g.car.yaw < 1.32; i++) step(g, 1)
  g.input.turn = 0
  g.input.gas = true
  step(g, 465)
  assert.ok(g.car.x > 78)
  assert.notEqual(p.nav, original)
  assert.ok(p.nav.distance > original.distance)
  assert.ok(Math.abs(p.nav.direction) > 1)
  assert.equal(p.nav.points.at(-1), exit)
})
test('a patrol recovers after impact and resumes pursuit without changing lanes instantly', () => {
  const g = city(1, 3900, 1.8, 14),
    p = g.director.pursuit
  p.identify(g.car)
  p.alert = 3
  step(g, 1)
  const v = p.fleet.cars[0]
  // Place the trailing unit just inside the contact envelope on the same road.
  v.lane = roads.find((e) => e.a.s === 3870 && e.a.x === 0 && e.ds === 1).a.lanes.find((l) => l.ds === 1)
  Object.assign(v, {
    next: null,
    x: g.car.x,
    offset: g.car.x,
    s: g.car.s - 4,
    u: g.car.s - 4 - 3870,
    speed: 26,
  })
  g.input.gas = true
  step(g, 1)
  assert.ok(v.damage > 0 && v.stun > 0 && g.phase === 'driving')
  assert.ok(Math.abs(v.x - g.car.x) < 0.05)
  const slow = v.speed
  step(g, 75)
  assert.ok(v.speed < slow)
  const s = v.s
  step(g, 360)
  assert.ok(v.active && v.stun === 0 && v.s > s + 28 && v.speed > slow)
})
test('safe city remains driveable without a second alert after stopping and reversing', () => {
  const g = city(4, BORDER - 8, 1.8, 20),
    p = g.director.pursuit
  p.identify(g.car)
  p.alert = 3
  p.events.breach = 3
  p.events.momentum = 1
  step(g, 64)
  assert.ok(p.finished)
  g.input.brake = true
  step(g, 1150)
  assert.ok(g.car.reverse && g.car.s < BORDER)
  assert.equal(p.state, 'SECOND_CITY_FREE_ROAM')
  assert.equal(p.fade, 0)
  assert.equal(p.fleet.capture, 0)
  g.input.brake = false
  g.input.gas = true
  step(g, 850)
  assert.ok(g.car.s > BORDER && g.car.speed > 0 && p.finished && !p.chasing)
})
