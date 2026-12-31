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
import { swept } from '../src/city/CrashRig.js'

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
  const hits = new Set()
  let boxed = false,
    roadblock = false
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
    layouts.add(p.events.list.map((e) => e.s).join(' '))
    const shots = new Set()
    const durations = new Map()
    let elapsed = 0,
      cutaway = 0,
      lift = 0
    let covered = false,
      back = false
    for (let j = 0; j < 19000 && !p.finished; j++) {
      const attack = p.fleet.attack,
        contacts = p.fleet.contacts
      step(g, 1)
      if (attack) {
        const { mode, units } = attack
        if (p.fleet.contacts > contacts) hits.add(mode)
        if (mode === 'BOX_IN' && units.length === 3) {
          const [leader, left, right] = units
          boxed ||=
            leader.s > g.car.s &&
            Math.abs(left.s - g.car.s) < 8 &&
            Math.abs(right.s - g.car.s) < 8 &&
            (left.x - g.car.x) * (right.x - g.car.x) < 0
        }
        if (mode === 'ROLLING')
          roadblock ||= units.filter((v) => v.s - g.car.s > 4 && v.s - g.car.s < 40).length >= 2
      }
      if (g.car.s > MOTORWAY) {
        elapsed++
        if (p.events.camera.shot) {
          cutaway++
          shots.add(p.events.camera.shot.kind)
          const kind = p.events.camera.shot.kind
          durations.set(kind, (durations.get(kind) ?? 0) + 1 / 120)
        }
        lift = Math.max(lift, p.events.list.at(-1).wreck?.lift || 0)
      }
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
    assert.ok(elapsed / 120 >= 80 && elapsed / 120 <= 105)
    assert.ok(cutaway / elapsed > 0.21 && cutaway / elapsed < 0.27)
    assert.ok(lift > 0.6 && lift < 1.52)
    assert.ok(p.fleet.contacts > 0)
    for (const e of p.events.list) assert.ok(durations.get(e.kind) >= 4 && durations.get(e.kind) <= 5, e.kind)
    for (const e of p.events.list) {
      assert.deepEqual(e.history, [
        'PRELOAD',
        'ARMED',
        'ACTIVE',
        'PLAYER_CLEARED',
        'POLICE_IMPACT',
        'CINEMATIC',
        'RECOVERY',
        'COMPLETE',
      ])
      assert.ok(e.struck && e.wreck.damage > 0.55)
      assert.notEqual(e.wreck.authority, 'AI_DRIVING')
      if (e.kind !== 'tunnel') {
        assert.ok(e.wreck.groundHits >= 1, e.kind)
        assert.ok(Math.abs(e.wreck.roll) > 1.5, e.kind)
      }
    }
    if (i === 0)
      for (const name of [
        'jackknife',
        'rockfall',
        'tunnel',
        'pileup',
        'blockade',
      ])
        assert.ok(shots.has(name), name)
    assert.equal(shots.size, 5)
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
  for (const mode of ['REAR', 'SIDE', 'QUARTER']) assert.ok(hits.has(mode), mode)
  assert.ok(boxed && roadblock)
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

test('integrated road centreline, gallery and graph agree to centimetres', async () => {
  const { place } = await import('../src/world/Path.js')
  const { Vector3 } = await import('three')
  const a = new Vector3(),
    b = new Vector3()
  let metres = 0
  for (let s = MOTORWAY; s < BORDER; s++) metres += place(a, 0, 0, s).distanceTo(place(b, 0, 0, s + 1))
  assert.ok(Math.abs(metres - 7500) < 0.01)
  assert.equal(PORTAL - TUNNEL, 1125)
  assert.equal(BORDER - BLOCK, 285)
})

test('driver interruption, pause, reduced motion and reset release the pursuit camera', () => {
  const g = city(0, BLOCK - 15, 0, 82),
    p = g.director.pursuit
  p.identify(g.car)
  p.alert = 4
  g.input.gas = true
  step(g, 28)
  assert.equal(p.events.camera.shot.kind, 'blockade')
  assert.ok(g.director.scale < 0.41)
  const age = p.events.camera.shot.age
  g.pause()
  step(g, 30)
  assert.equal(p.events.camera.shot.age, age)
  g.pause()
  g.input.turn = -1
  step(g, 4)
  assert.ok(p.events.camera.shot)
  step(g, 12)
  assert.equal(p.events.camera.shot, null)
  assert.equal(g.director.scale, 1)
  g.retryPursuit()
  g.input.turn = 0
  p.reduced = true
  for (let t = 0; t < 19000 && !p.finished; t++) {
    step(g, 1)
    assert.equal(p.events.camera.shot, null)
    assert.equal(g.director.scale, 1)
  }
  assert.ok(p.finished && p.events.secondary)
})

test('opposing traffic exchanges momentum and stays under physical authority', () => {
  const g = city(0, 5330, 0, 86),
    p = g.director.pursuit
  const a = p.fleet.cars[6],
    b = p.fleet.cars[7]
  for (const v of p.fleet.cars) v.active = false
  for (const [v, s, dir] of [
    [a, 5340, 1],
    [b, 5345, -1],
  ]) {
    Object.assign(v, {
      model: 'sedan',
      active: true,
      x: 5 + dir * 0.25,
      s,
      yaw: dir > 0 ? 0 : Math.PI,
      speed: 86,
    })
  }
  p.rig.begin(p, g.car)
  a.s += 86 / 120
  b.s -= 86 / 120
  p.rig.solve(1 / 120, p, g.car)
  assert.ok(a.damage > 0.9 && b.damage > 0.9)
  assert.ok(a.vs < 86 && b.vs > -86)
  const lane = a.u
  step(g, 32)
  assert.equal(a.u, lane)
  assert.ok(a.lift > 0 && Math.abs(a.roll) > 0.1)
})

test('replacing a disabled reservation still delivers the truck and one contact sequence', () => {
  const g = city(0, 6010, -2, 83),
    p = g.director.pursuit
  p.identify(g.car)
  p.alert = 4
  g.input.gas = true
  step(g, 10)
  const e = p.events.active
  assert.equal(e.kind, 'jackknife')
  e.police[0].authority = 'DISABLED'
  step(g, 1050)
  assert.ok(e.attempts > 1 && e.struck)
  assert.equal(e.history.filter((s) => s === 'POLICE_IMPACT').length, 1)
  assert.equal(e.state, 'COMPLETE')
})

test('highway steering, countersteer, handbrake and grip recovery at 310 km/h', () => {
  const g = city(1, 5600, 0, 86)
  const c = g.car
  g.input.gas = true
  g.input.turn = 1
  step(g, 52)
  assert.ok(c.roll > 0.02 && c.speed < 85)
  g.input.turn = -1
  step(g, 41)
  assert.ok(c.steer < -0.7)
  g.input.turn = 0
  step(g, 128)
  assert.ok(c.x > 1 && Math.abs(c.vx) < 0.1)
  g.input.handbrake = true
  g.input.turn = 1
  step(g, 60)
  assert.ok(c.slip > 0.2)
  g.input.handbrake = false
  g.input.turn = -1
  step(g, 48)
  g.input.turn = 0
  step(g, 200)
  assert.ok(c.x < 8 && Math.abs(c.slip) < 0.01 && c.contacts === 4)
})

test('the same telegraphed rear attack connects or misses after a lane change', () => {
  for (const turn of [0, 1, -1]) {
    const g = city(),
      p = g.director.pursuit
    p.seed = 0
    g.retryPursuit()
    g.input.gas = true
    for (let i = 0; i < 5000 && p.fleet.attack?.mode !== 'REAR'; i++) step(g, 1)
    assert.equal(p.fleet.attack.mode, 'REAR')
    step(g, 124)
    g.input.turn = turn
    step(g, 91)
    g.input.turn = 0
    step(g, 205)
    assert.equal(p.fleet.contacts, turn ? 0 : 1)
    assert.ok(g.car.speed > 75)
    g.retryPursuit()
    assert.equal(p.fleet.attack, null)
    assert.equal(p.fleet.contacts, 0)
  }
})

test('pursuit framing holds a steady horizon alongside police and contains the wreck on tracking shots', async () => {
  const { PerspectiveCamera, Vector3 } = await import('three')
  const { Rig } = await import('../src/rendering/Camera.js')
  const { place } = await import('../src/world/Path.js')
  const g = city(1)
  g.retryPursuit()
  g.input.gas = true
  const p = g.director.pursuit, cam = new PerspectiveCamera(56, 16/9, 0.12, 5000)
  const rig = new Rig(cam, g.road, p.fleet), point = new Vector3(), dir = new Vector3()
  let last, count = 0
  const framed = new Set()
  for (let i = 0; i < 9000 && !p.finished; i++) {
    g.advance(1/60)
    rig.update(g.view, 1/60)
    rig.disaster(g.view, g.director, false)
    cam.updateMatrixWorld()
    const shot = p.events.camera.shot
    if (shot && shot.beat >= 1 && shot.beat <= 3) {
      const v = shot.target
      place(point, v.x, g.road.elevation(v.s) + v.lift + 0.9, v.s).project(cam)
      assert.ok(Math.abs(point.x) < 0.8 && Math.abs(point.y) < 0.8 && Math.abs(point.z) < 1)
      framed.add(shot.kind)
    }
    const pitch = cam.getWorldDirection(dir).y
    if (!shot && last !== undefined) {
      assert.ok(Math.abs(pitch - last) < 0.006)
      count++
    }
    last = shot ? undefined : pitch
  }
  assert.equal(framed.size, 5)
  assert.ok(count > 4000)
})
