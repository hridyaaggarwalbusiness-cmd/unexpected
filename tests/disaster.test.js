import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/gameplay/Game.js'
import { Road } from '../src/world/Road.js'
import { disaster as D, bridge, simulation } from '../src/config.js'
import { minimumJumpSpeed, State } from '../src/disaster/Structure.js'
import { sightDistance } from '../src/disaster/Traffic.js'
const dt = simulation.step
function drive(seed = 2, retry = false) {
  const input = { gas: true, turn: 0, brake: false, handbrake: false }
  const g = new Game(new Road(), input, seed)
  if (retry) g.restart(true)
  else g.change('driving')
  return g
}
function until(g, condition, seconds = 90, control = null) {
  for (let i = 0; i < seconds / dt && !condition() && g.phase === 'driving'; i++) {
    control?.(g)
    g.advance(dt)
  }
  assert.ok(condition(), [g.phase, g.director.reason, g.car.s, g.car.x].join(' '))
}
// Only digital key inputs. Follow the free inner lane, with a small
// allowance for the car's lateral momentum as the steering unwinds.
function steer(g) {
  const c = g.car,
    side = g.director.seed % 2 ? 1 : -1
  const goal = (c.s < 1290 ? -1 : c.s < 1850 ? side : c.s < 2310 ? -side : c.s < 2640 ? side : -side) * 1.85
  const error = goal - c.x - 0.367 * c.vx - 0.57 * c.steer
  g.input.turn = Math.abs(error) > 0.18 ? Math.sign(error) : 0
}
test('fixed-tick approach, two horns and single impact under different presentation rates', () => {
  const events = []
  for (const rate of [30, 60, 144]) {
    const g = drive(),
      d = g.director,
      log = []
    d.onEffect = (type) => {
      if (['horn', 'impact', 'shock', 'alarm'].includes(type)) log.push([type, d.clock, g.car.s])
    }
    for (let i = 0; i < rate * 24; i++) g.advance(1 / rate)
    assert.deepEqual(
      log.map((e) => e[0]),
      ['horn', 'horn', 'impact', 'shock', 'alarm'],
    )
    const s = log[2][2]
    assert.ok(s >= D.shipImpactProgress * bridge.length && s < 897)
    assert.ok(log[2][1] - log[0][1] > 4.4 && log[2][1] - log[1][1] > 2.7)
    events.push(log)
  }
  assert.deepEqual(events[0], events[1])
  assert.deepEqual(events[0], events[2])
})
test('stop, reverse and reaccelerate without rewinding ship or starting countdown early', () => {
  const g = drive(),
    d = g.director
  until(g, () => g.car.s > 578)
  g.input.gas = false
  g.input.brake = true
  until(g, () => g.car.speed < 0.1)
  g.input.brake = false
  const x = d.shipX
  for (let i = 0; i < 900; i++) g.advance(dt)
  assert.ok(g.car.s < 896 && !d.active && d.time < 0)
  g.input.brake = true
  until(g, () => g.car.speed < -7)
  assert.ok(d.shipX <= x && d.shipX > D.bowContact)
  g.input.gas = true
  g.input.brake = false
  until(g, () => d.active)
  assert.equal(d.shipX, D.bowContact)
  g.advance(1 / 30)
  assert.ok(d.shipSpeed > 0 && d.shipX < D.bowContact)
})
test('slow approach triggers on distance, then a stationary car is caught by the moving front', () => {
  const g = drive(),
    d = g.director
  until(
    g,
    () => d.active,
    85,
    () => {
      g.input.gas = g.car.speed < 16
    },
  )
  assert.ok(Math.abs(g.car.s - 896) < 0.15)
  g.input.brake = true
  g.input.gas = false
  until(g, () => g.car.speed < 0.1)
  g.input.brake = false
  until(g, () => g.phase === 'failed')
  assert.match(d.reason, /Collapse/)
  assert.ok(d.distanceToCollapse < 1 && d.remainingTime > 40)
})
test('all eight layouts can be escaped with actual steering from both start points', () => {
  for (let seed = 0; seed < 8; seed++)
    for (const retry of [false, true]) {
      const g = drive(seed, retry),
        d = g.director
      let air = 0,
        shock = false,
        touched = false
      until(
        g,
        () => g.phase === 'complete',
        70,
        () => {
          steer(g)
          if (d.active && d.time < 2 && !g.car.contacts) shock = true
          if (g.car.s > D.jumpStart && !g.car.contacts) air++
          if (d.traffic.list.some((a) => a.hit) || d.traffic.blockages.some((o) => o.hit)) touched = true
        },
      )
      assert.ok(shock && air > 10 && !touched)
      assert.ok(d.remainingTime > 0 && d.maxSpeed > 300 && d.won)
    }
})
test('wrong side of a broken span leads to the ocean, retry clears damage and preserves layout', () => {
  const g = drive(),
    d = g.director
  until(g, () => g.phase === 'failed')
  assert.match(d.reason, /ocean/)
  const start = d.seed
  assert.ok(d.structure.panels.flat().some((p) => p.state >= State.DETACHED))
  for (let i = 0; i < 12; i++) {
    g.restart(true)
    assert.equal(d.seed, start)
    assert.equal(g.car.s, 710)
    assert.ok(d.structure.panels.flat().every((p) => p.state === State.INTACT && p.age === -1 && !p.wet))
    assert.ok(!d.active && d.horns === 0 && !d.reason && g.car.contacts === 4)
    until(g, () => d.time > 4)
  }
  g.restart()
  assert.equal(g.car.s, simulation.spawn)
  assert.notEqual(d.seed, start)
  assert.equal(d.time, -1)
})
test('clock expires ahead of the collapse front, time does not advance while paused', () => {
  const g = drive(),
    d = g.director
  until(g, () => g.car.s > 2750, 70, steer)
  g.pause()
  const time = d.remainingTime
  for (let i = 0; i < 120; i++) g.advance(dt)
  assert.equal(d.remainingTime, time)
  g.pause()
  g.input.gas = false
  g.input.brake = true
  until(g, () => g.car.speed < 0.1, 15, steer)
  g.input.brake = false
  until(g, () => g.phase === 'failed')
  assert.ok(d.distanceToCollapse > 0)
  assert.match(d.reason, /expired/)
})
test('ramp trajectory at several speeds including a failed crawl', () => {
  assert.ok(minimumJumpSpeed * 3.6 > 48 && minimumJumpSpeed * 3.6 < 50)
  for (const v of [30, 60, 80, 100, 180, 250, 310]) {
    const g = drive(),
      c = g.car,
      d = g.director
    g.input.gas = false
    d.active = true
    d.time = d.structure.time = 18
    d.structure.ramp = 1
    d.structure.shockTime = 1
    d.structure.plug.age = 7
    d.traffic.list = []
    c.s = d.furthest = 2800
    c.speed = c.vs = v / 3.6
    c.suspension.sample(g.road, c, 0, true)
    until(g, () => c.contacts === 0)
    until(g, () => c.contacts === 4 || g.phase === 'failed', 8)
    if (v === 30) assert.match(d.reason, /ocean/)
    else assert.ok(c.contacts === 4 && c.s > 2826)
  }
})
test('steering advice becomes readable before a motorway lane change', () => {
  assert.ok(sightDistance(250 / 3.6, 3.7) > 215)
  const g = drive(),
    d = g.director
  until(g, () => d.traffic.advice?.kind === 'gap')
  assert.ok(d.traffic.advice.distance > 260)
})

test('a supported axle cannot split apart when its opposite wheel runs over a torn edge', () => {
  const g = drive(),
    { car: c, director: d } = g
  d.active = true
  d.time = 24
  d.structure.time = 24
  d.structure.shockTime = 1
  d.traffic.list = []
  c.s = d.furthest = 2175
  c.x = 0.64
  c.speed = c.vs = 65
  for (const seg of g.road.segments.slice(109, 113)) {
    const p = seg.panels[0]
    p.started = true
    p.state = State.SUBMERGED
    p.drop = 105
  }
  c.suspension.sample(g.road, c, 0, true)
  until(
    g,
    () => c.s > 2300,
    4,
    () => {
      assert.ok(Math.abs(c.roll) < 0.24)
      assert.ok(c.y > g.road.elevation(c.s) - 0.7)
    },
  )
  assert.equal(c.contacts, 4)
})
