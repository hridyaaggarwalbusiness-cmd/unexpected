import test from 'node:test'
import assert from 'node:assert/strict'
import { bridge, car, simulation } from '../src/config.js'
import { Game } from '../src/gameplay/Game.js'
import { Road } from '../src/world/Road.js'
import { FixedStep } from '../src/core/FixedStep.js'
const dt = simulation.step
function setup(kmh = 0) {
  const input = { gas: false, brake: false, turn: 0, handbrake: false }
  const game = new Game(new Road(), input)
  game.restart()
  game.car.speed = kmh / 3.6
  return game
}
function run(game, seconds, rate = 120) {
  for (let i = 0; i < Math.round(seconds * rate); i++) game.advance(1 / rate)
}
function near(a, b, tolerance) {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} expected within ${tolerance} of ${b}`)
}

test('full throttle, all gears, launch targets and maximum speed', () => {
  const game = setup(),
    c = game.car
  game.input.gas = true
  let hundred,
    two,
    top,
    shifts = 0
  for (let i = 1; i < 120 * 35; i++) {
    const gear = c.gear
    game.advance(dt)
    if (c.gear > gear) shifts++
    if (c.speed * 3.6 >= 100) hundred ??= i * dt
    if (c.speed * 3.6 >= 200) two ??= i * dt
    if (c.speed * 3.6 >= 310) top ??= i * dt
    assert.equal(c.contacts, 4)
  }
  near(hundred, car.acceleration0To100, 0.05)
  near(two, car.acceleration0To200, 0.08)
  near(c.speed * 3.6, car.maxSpeedKmh, 0.01)
  assert.ok(top < 30)
  assert.equal(shifts, 6)
  console.log('Seconds to 100, 200, 310 km/h', hundred, two, top)
})

test('fixed simulation agrees at 30/60/90/144 FPS, even across impacts', () => {
  function drive(rate) {
    const g = setup()
    g.input.gas = true
    run(g, 10, rate)
    g.input.turn = 1
    run(g, 2, rate)
    g.input.turn = 0
    g.input.gas = false
    g.input.brake = true
    run(g, 1, rate)
    const c = g.car
    return [c.s, c.speed, c.x, c.y, c.pitch, c.rpm, c.yaw]
  }
  for (const fps of [30, 90, 144]) assert.deepEqual(drive(fps), drive(60))
  let count = 0
  new FixedStep().advance(20, () => count++)
  assert.equal(count, simulation.maxSubsteps)
})

test('high speed braking, pitch, dwell, reverse limit and forward recovery', () => {
  const game = setup(250),
    c = game.car
  game.input.brake = true
  run(game, 0.25)
  assert.ok(c.ax < -9 && c.pitch < 0)
  let time = 0.25
  while (c.speed > 0 && time < 8) {
    game.advance(dt)
    time += dt
  }
  console.log('250 km/h to rest', time, 's', c.s - simulation.spawn, 'm')
  assert.ok(time > 4 && time < 6)
  assert.equal(c.speed, 0)
  run(game, 0.21)
  assert.equal(c.reverse, false)
  run(game, 3)
  assert.equal(c.reverse, true)
  near(c.speed * 3.6, -30, 0.01)
  game.input.gas = true
  game.input.brake = false
  run(game, 2.5)
  assert.ok(c.speed > 3 && c.gear > 0)
})

test('steering response, lateral control, passive centring and countersteer', () => {
  for (const kmh of [25, 120, 250, 310]) {
    const game = setup(kmh),
      c = game.car,
      x = c.x
    game.input.turn = 1
    run(game, 0.5)
    assert.ok(c.x > x && c.roll > 0)
    assert.ok(c.wheelAngle < (kmh > 100 ? 0.15 : 0.6))
    game.input.turn = 0
    run(game, 2.5)
    assert.ok(c.x - x > 1 && c.x - x < 3.8)
    near(c.yaw, 0, 0.022)
    game.input.turn = -1
    run(game, 0.6)
    assert.ok(c.vx < 0)
  }
})

test('handbrake oversteer stays in direction of input and recovers', () => {
  for (const kmh of [65, 125, 250]) {
    const g = setup(kmh),
      c = g.car,
      x = c.x
    g.input.handbrake = true
    g.input.turn = 1
    run(g, 0.5)
    assert.ok(c.x > x && c.slip > 0.2 && c.yaw > c.travelYaw)
    g.input.turn = -1
    g.input.handbrake = false
    run(g, 0.16)
    g.input.turn = 0
    run(g, 1.8)
    near(c.slip, 0, 0.002)
    near(c.yaw, 0, 0.014)
  }
})
test('both barriers contain a full-speed impact and permit steering out', () => {
  for (const sign of [-1, 1]) {
    const g = setup(310),
      c = g.car
    let hit = 0
    g.addEventListener('collision', () => hit++)
    g.input.turn = sign
    for (let i = 0; i < 360; i++) {
      g.advance(dt)
      assert.ok(Math.abs(c.x) <= bridge.edge - car.width * 0.5 + 0.001)
    }
    assert.ok(hit >= 1 && c.speed < 310 / 3.6 && c.speed > 15)
    g.input.turn = -sign
    run(g, 1)
    assert.ok(c.vx * sign < 0)
  }
})
test('road queries, segment continuity and independent wheel loads', () => {
  const g = setup(),
    r = g.road
  assert.equal(new Set(r.segments.map((s) => s.id)).size, 160)
  for (const seg of r.segments) {
    near(r.surface(-3, seg.end, seg), r.surface(-3, seg.end), 1e-7)
  }
  near(r.getRoadTangent(12).dot(r.getRoadNormal(12)), 0, 1e-8)
  near(r.getLanePosition(18, 3).x, 5.55, 1e-6)
  r.segments[0].surface = (x, s) => (x > -2 && s > 16 ? 0.062 : 0)
  run(g, 0.18)
  const w = g.car.suspension.wheels
  assert.ok(w[1].y > w[0].y + 0.05)
  assert.ok(w[1].body > w[0].body + 0.03)
  assert.equal(g.car.contacts, 4)
})

test('a 20 m gap produces ballistic flight and a damped landing', () => {
  const g = setup(300),
    c = g.car
  g.road.setSegmentState(1, { intact: false })
  let airborne = false,
    landing = false,
    velocity
  for (let i = 0; i < 145; i++) {
    g.advance(dt)
    if (!c.contacts) {
      airborne = true
      velocity ??= c.speed
      near(c.speed, velocity, 1e-8)
    }
    if (airborne && c.contacts === 4 && c.impact > 0) landing = true
  }
  assert.ok(airborne && landing)
  assert.equal(c.contacts, 4)
  near(c.y, g.road.elevation(c.s), 0.025)
})

test('pause, one-shot marker, finish, reset and recovery from a missing section', () => {
  const g = setup()
  let count = 0
  g.addEventListener('emergency-marker', () => {
    near(g.progress, 0.28, 0.0003)
    count++
  })
  g.input.gas = true
  run(g, 1)
  g.pause()
  const s = g.car.s
  run(g, 1)
  assert.equal(s, g.car.s)
  g.pause()
  run(g, 60)
  assert.equal(g.phase, 'complete')
  assert.equal(count, 1)
  g.restart()
  assert.equal(g.car.speed, 0)
  assert.equal(g.car.s, simulation.spawn)
  g.input.gas = false
  g.road.setSegmentState(0, { intact: false })
  run(g, 6)
  assert.ok(g.car.y > 59 && g.car.contacts === 4 && !g.reached)
})

test('damage and restart update the same render section without changing its identity', () => {
  const road = new Road()
  const changes = []
  road.onSegmentChange = (seg) => changes.push([seg.id, seg.start, seg.drop])
  const before = road.getRoadHeight(0, -70)
  road.setSegmentState(3, { id: 20, start: -5, drop: 2 })
  near(road.getRoadHeight(0, -70), before - 2, 1e-8)
  road.reset()
  near(road.getRoadHeight(0, -70), before, 1e-8)
  assert.deepEqual(changes, [
    [3, 60, 2],
    [3, 60, 0],
  ])
})
