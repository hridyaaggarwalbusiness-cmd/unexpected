import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { place, heading } from '../src/world/Path.js'
import { Rig } from '../src/rendering/Camera.js'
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
  const goal = (c.s < 1290 ? -1 : c.s < 1850 ? side : c.s < 2310 ? -side : side) * 1.85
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
        () => d.state === 'SAFE_DRIVE' && d.coast > 7.5,
        70,
        () => {
          if (!d.won) steer(g)
          else g.input.turn = 0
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
  assert.ok(d.remainingTime === 0)
  assert.match(d.reason, /expired/)
})
function approach(kmh, rate = 120, laneX) {
  const g = drive(),
    d = g.director,
    c = g.car
  g.input.gas = false
  d.active = true
  d.time = d.structure.time = 22
  d.structure.shockTime = 1
  d.horns = 2
  if (laneX !== undefined) c.x = laneX
  c.s = d.furthest = 2620
  c.gear = 6
  c.speed = c.vs = kmh / 3.6
  c.suspension.sample(g.road, c, 0, true)
  for (let i = 0; i < 20 * rate && !d.flight; i++) {
    // Speed hold on the run-up only. No position or flight override.
    c.speed = c.vs = kmh / 3.6
    g.advance(1 / rate)
  }
  assert.equal(d.state, 'AIRBORNE')
  assert.ok(d.traffic.list.every((a) => a.s < 2600))
  for (let s = D.jumpStart; s < D.farEdge; s += 0.5)
    for (const x of [-8, -2, 0, 3, 8]) assert.equal(g.road.getRoadHeight(x, -s), -Infinity)
  return g
}
test('40 m rupture, ballistic launch and tyre-supported landing at five approach speeds', () => {
  assert.ok(minimumJumpSpeed * 3.6 > 190 && minimumJumpSpeed * 3.6 < 201)
  for (const v of [150, 180, 210, 250, 310]) {
    const g = approach(v),
      d = g.director,
      c = g.car,
      states = new Set()
    const start = c.s,
      speed = c.vs,
      clock = d.clock,
      y = c.y,
      vy = d.crossing.vy
    const timer = d.remainingTime
    let minRate = 1
    for (let i = 0; i < 1800 && g.phase === 'driving'; i++) {
      if (d.flight) {
        const dt = d.clock - clock
        assert.ok(Math.abs(c.s - start - speed * dt) < 1e-7)
        assert.ok(Math.abs(c.y - y - vy * dt + 4.905 * dt * dt) < 1e-7)
        assert.ok(Math.abs(timer - d.remainingTime - dt) < 1e-7)
        minRate = Math.min(minRate, d.scale)
      }
      g.advance(1 / 120)
      states.add(d.state)
      if (d.won && !states.has('RECOVERY_DRIFT')) assert.ok(c.contacts > 0)
      if (d.state === 'SAFE_DRIVE') break
    }
    assert.ok(minRate <= 0.42)
    assert.equal(d.scale, 1)
    if (v < 210) {
      assert.ok(!d.won && states.has('FALLING') && states.has('WATER_IMPACT') && states.has('MISSION_FAILED'))
    } else {
      assert.ok(d.won && states.has('LANDING') && states.has('RECOVERY_DRIFT') && states.has('SAFE_DRIVE'))
      assert.ok(c.contacts === 4 && Math.abs(c.x) < 3)
    }
  }
})
test('airborne reset, cancellation of recovery, and playback across display cadences', () => {
  const results = []
  for (const hz of [30, 60, 144]) {
    const g = approach(250, hz),
      d = g.director
    for (let i = 0; i < 4 * hz && !d.won; i++) g.advance(1 / hz)
    assert.ok(d.won && g.car.contacts > 0)
    results.push(g.car.s)
    g.input.turn = 1
    g.advance(1 / 30)
    assert.ok(d.crossing.cancelled)
  }
  assert.ok(Math.max(...results) - Math.min(...results) < 4)
  const g = approach(310)
  for (let i = 0; i < 57; i++) g.advance(dt)
  assert.ok(g.director.scale < 0.5)
  g.restart(true)
  assert.equal(g.director.scale, 1)
  assert.ok(!g.director.flight && !g.director.won && g.director.state === 'NORMAL_DRIVE')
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

test('camera keeps the car framed at launch and recovery across modes and aspect ratios', () => {
  for (const aspect of [16 / 9, 9 / 16])
    for (const mode of [0, 1, 2])
      for (const v of [210, 310]) {
        const g = drive(),
          d = g.director,
          c = g.car
        const cam = new PerspectiveCamera(56, aspect, 0.12, 5000),
          rig = new Rig(cam, g.road)
        rig.mode = mode
        d.active = true
        d.time = d.structure.time = 25
        d.structure.shockTime = 1
        d.horns = 2
        c.s = d.furthest = 2640
        c.vs = c.speed = v / 3.6
        c.gear = 5
        c.suspension.sample(g.road, c, 0, true)
        g.sync()
        const orientation = new Quaternion(),
          probe = new Vector3(),
          origin = new Vector3(),
          up = new Vector3(0, 1, 0)
        for (let i = 0; i < 1500 && d.state !== 'SAFE_DRIVE'; i++) {
          const cut = d.cinema.cut
          if (c.s < 3080) c.speed = c.vs = v / 3.6
          g.advance(1 / 60)
          const p = g.view
          rig.update(p, 1 / 60)
          rig.disaster(p, d, false)
          cam.updateMatrixWorld()
          if (c.s > 2900) {
            if (cut === d.cinema.cut)
              assert.ok(orientation.angleTo(cam.quaternion) < 0.095, [
                mode,
                v,
                c.s,
                d.cinema.shot,
                orientation.angleTo(cam.quaternion),
              ])
            for (const dx of [-1, 1])
              for (const dz of [-2.32, 2.32]) {
                probe
                  .set(dx, 0, dz)
                  .applyAxisAngle(up, heading(p.s) - p.yaw)
                  .add(place(origin, p.x, p.y, p.s))
                  .project(cam)
                assert.ok(Math.abs(probe.x) < 1 && Math.abs(probe.y) < 1 && Math.abs(probe.z) < 1, [
                  aspect,
                  mode,
                  v,
                  c.s,
                  probe.x,
                  probe.y,
                ])
              }
          }
          orientation.copy(cam.quaternion)
        }
        assert.equal(d.state, 'SAFE_DRIVE')
      }
})

test('a stationary driver on the last intact section can accelerate and clear the crossing', () => {
  const g = drive(),
    d = g.director,
    c = g.car
  c.s = d.furthest = D.jumpStart - D.runUp + 4
  d.active = true
  d.time = d.structure.time = 27
  d.horns = 2
  d.structure.shockTime = 1
  c.suspension.sample(g.road, c, 0, true)
  until(g, () => d.flight, 20)
  assert.ok(c.speed * 3.6 >= D.recommended)
  until(g, () => d.won)
  const time = d.remainingTime
  until(g, () => c.s > 6700, 65)
  assert.ok(d.won && d.remainingTime === time && g.phase === 'driving')
  assert.ok(c.contacts === 4 && Math.abs(g.view.s - c.s) < 1)
})

test('four shots follow the ballistic arc and the assisted slide follows the bend', () => {
  for (const kmh of [210, 250, 310]) {
    const g = approach(kmh),
      { car: c, director: d } = g
    const shots = new Map()
    let peak = 0,
      counter = 0,
      clock = 0,
      impact = 0
    while (d.state !== 'SAFE_DRIVE' && clock < 17) {
      const shot = d.cinema.shot
      if (!shots.has(shot)) shots.set(shot, clock)
      if (d.flight) impact = clock
      if (shot === 'DRIFT_TRACKING') {
        peak = Math.max(peak, -c.slip)
        counter = Math.max(counter, c.wheelAngle)
        assert.ok(c.contacts === 4 && Math.abs(c.x) < 4 && c.speed < 49)
        assert.ok(d.cinema.notice < 0)
      }
      g.advance(dt)
      clock += dt
    }
    assert.deepEqual(
      [...shots.keys()],
      [
        'JUMP_TAKEOFF',
        'JUMP_SIDE_TRACK',
        'JUMP_REVERSE_REVEAL',
        'LANDING_APPROACH',
        'LANDING_RECOVERY',
        'DRIFT_TRACKING',
        'CHASE_RETURN',
      ],
    )
    assert.ok(impact > 3.3 && impact < 3.75)
    assert.ok(shots.get('JUMP_REVERSE_REVEAL') - shots.get('JUMP_SIDE_TRACK') > 1.1)
    assert.ok(shots.get('LANDING_APPROACH') - shots.get('JUMP_REVERSE_REVEAL') > 1)
    assert.ok(peak > 0.33 && peak < 0.52 && counter > 0.26)
    assert.ok(heading(c.s) > 0.6 && c.vs > 35 && !c.crash)
    assert.ok(d.cinema.notice >= 0 && d.scale === 1 && d.cinema.shot === 'NORMAL_CHASE')
    assert.ok(d.structure.panels[153].every((p) => p.wet))
    g.restart(true)
    assert.equal(d.cinema.notice, -1)
    assert.ok(!d.structure.unloaded && d.structure.panels[153].every((p) => !p.wet && p.drop === 0))
  }
})
test('intentional steering at peak assisted drift hands control back and clears time dilation', () => {
  const g = approach(310),
    d = g.director
  until(g, () => g.car.slip < -0.36, 15)
  assert.ok(d.scale < 0.72)
  g.input.turn = 1
  g.advance(1 / 30)
  g.input.turn = 0
  for (let i = 0; i < 120; i++) g.advance(dt)
  assert.ok(d.crossing.cancelled && d.scale === 1 && d.cinema.shot === 'NORMAL_CHASE')
  assert.ok(Math.abs(g.car.slip) < 0.02 && !g.car.crash && g.car.contacts === 4)
})

test('recovery corridor clears the rails from each lane and from both shoulders', () => {
  for (const kmh of [210, 250, 310]) {
    for (const x of [-7.6, -5.55, -1.85, 1.85, 5.55, 7.6]) {
      const g = approach(kmh, 120, x)
      const d = g.director
      g.input.gas = true
      let collisions = 0
      g.addEventListener('collision', () => collisions++)
      until(g, () => d.state === 'SAFE_DRIVE', 18)
      assert.ok(d.won && d.scale === 1 && g.car.contacts === 4)
      assert.equal(collisions, 0)
    }
  }
})

test('landing settles once without a second launch or a lingering camera impulse', () => {
  for (const speed of [210, 250, 310]) {
    for (const hz of [30, 60, 144]) {
      const g = approach(speed, hz),
        c = g.car
      let escapes = 0
      g.addEventListener('escape', () => escapes++)
      until(g, () => g.director.won)
      let min = 1,
        max = -1
      for (let j = 0; j < hz; j++) {
        g.advance(1 / hz)
        const offset = c.y - g.road.elevation(c.s)
        min = Math.min(min, offset)
        if (j / hz > 0.18) max = Math.max(max, offset)
        if (j / hz > 0.48) {
          assert.equal(c.contacts, 4)
          assert.ok(Math.abs(offset) < 0.012, [speed, hz, offset].join(' '))
          assert.ok(c.impact < 0.02)
        }
      }
      assert.ok(min < -0.008 && min >= -0.106 && max < 0.025, [speed, hz, min, max].join(' '))
      assert.equal(escapes, 1)
      assert.equal(c.settle, 0)
      g.restart(true)
      assert.equal(c.settle, 0)
      assert.equal(g.director.scale, 1)
    }
  }
})
