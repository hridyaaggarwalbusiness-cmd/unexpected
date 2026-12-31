import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { body, character, pose } from '../src/city/Humanoid.js'
import { Population, pavements, perceived } from '../src/city/Crowd.js'
import { waterHeight, beachHeight, coastline } from '../src/city/Marina.js'
import { vehicleAnchors, models } from '../src/vehicle/FleetModels.js'
import { roads, quarter, BORDER, path, exit, green } from '../src/city/Network.js'
import { reservation, storefront, interiorContains } from '../src/city/Places.js'
import { Road } from '../src/world/Road.js'

test('Bellavista connects six districts and a graded return loop', () => {
  const road = new Road(),
    zones = new Set()
  for (const edge of roads.filter((e) => e.a.s >= BORDER)) {
    assert.ok(Number.isFinite(path(edge.b, exit).distance))
    zones.add(quarter(edge.a.x, edge.a.s + 1))
  }
  assert.equal(zones.size, 6)
  assert.ok(road.elevation(BORDER + 1440) - road.elevation(BORDER + 930) > 30)
})
test('entrances, counters and recovery pads follow the parcel frame', () => {
  const road = new Road(),
    ids = new Set()
  for (const e of roads)
    for (const side of [-1, 1]) {
      const lot = reservation(e, side)
      if (!lot) continue
      const point = (z, u) => [e.a.x + side * (e.width + 3.2 + z), e.a.s + 40 + u * side]
      const loc = storefront(road, lot, point, 18, 17, side)
      assert.ok(!ids.has(loc.id))
      ids.add(loc.id)
      for (const [d, offset, allowed] of [
        [4, 0, true],
        [4, 3, false],
        [7, 1, true],
        [8.2, -0.29 * 18, false],
        [22, 0, false],
      ]) {
        assert.equal(interiorContains(loc, ...point(d, offset)), allowed)
      }
      assert.ok(interiorContains(loc, loc.shopkeeper.x, loc.shopkeeper.s))
      assert.ok(loc.recovery.position.every(Number.isFinite))
    }
  assert.equal(ids.size, 11)
})
test('two independent connected pavement graphs and phase-controlled crossings', () => {
  const { nodes, edges } = pavements(),
    seen = new Set()
  let components = 0
  for (const start of nodes) {
    if (seen.has(start)) continue
    const stack = [start]
    components++
    while (stack.length) {
      const point = stack.pop()
      if (seen.has(point)) continue
      seen.add(point)
      for (const edge of point.links) stack.push(edge.a, edge.b)
    }
  }
  assert.equal(components, 2)
  for (const { cross } of edges.filter((e) => e.cross))
    assert.notEqual(green(cross.node, cross.ds, 0), green(cross.node, cross.ds, 8))
})
test('visual cone, sound, reaction latency and resumption', () => {
  const a = { x: 0, s: 0, yaw: 0 }
  const car = { x: 0, s: -6, speed: 10, yaw: 0 }
  assert.equal(perceived(a, car), undefined)
  assert.equal(perceived(a, { ...car, horn: true }), 'horn')
  assert.equal(perceived(a, { ...car, s: 8, crash: 0.7 }), 'accident')
  assert.equal(perceived(a, { ...car, s: 76, police: true }, true), undefined)
  const pop = new Population({ benches: [], locations: [] })
  const c = { x: 1, s: 4220, speed: 0, yaw: 0 },
    p = { fleet: { cars: [] } }
  pop.step(c, p, 1, 0.02, 25)
  const walker = [...pop.pedestrians.values()].find((a) => !a.activity)
  p.fleet.cars.push({ ...walker, active: true, police: true })
  p.chasing = true
  pop.step(c, p, 1.3, 0.02, 25)
  assert.equal(walker.stimulus, 'siren')
  assert.equal(walker.state, 'walk')
  p.chasing = false
  p.fleet.cars = []
  pop.step(c, p, 2, 0.02, 25)
  assert.equal(walker.state, 'react')
  pop.step(c, p, 6, 0.02, 25)
  assert.equal(walker.state, 'walk')
})
test('shared rig, normalized weights and finite bone transforms through all poses', () => {
  let names
  for (let i = 0; i < 6; i++) {
    const geo = body(i),
      model = character(geo)
    const labels = model.skeleton.bones.map((b) => b.name)
    names ??= labels
    assert.deepEqual(labels, names)
    const w = geo.attributes.skinWeight
    for (let j = 0; j < w.count; j++) assert.ok(Math.abs(w.getX(j) + w.getY(j) - 1) < 1e-6)
    for (const state of ['walk', 'run', 'jump', 'turn', 'sit', 'entry', 'react', 'talk']) {
      pose(model, { state, time: 1, distance: 1.2, progress: 0.61 })
      model.updateMatrixWorld(true)
      for (const bone of model.skeleton.bones) assert.ok(bone.matrixWorld.elements.every(Number.isFinite))
    }
  }
})
test('stance foot stays in world space and door entry clears the body', () => {
  const model = character()
  const positions = []
  for (let i = 0; i < 12; i++) {
    const distance = 0.18 + i * 0.02
    pose(model, { state: 'walk', distance })
    model.position.z = distance
    model.updateMatrixWorld(true)
    positions.push(model.skeleton.bones[7].getWorldPosition(new T.Vector3()))
  }
  assert.ok(positions.every((p) => Math.abs(p.z - positions[0].z) < 0.018 && Math.abs(p.y - 0.07) < 0.013))
  for (const name of Object.keys(models)) {
    const anchors = vehicleAnchors(name)
    for (const d of anchors.doors)
      assert.ok(Math.abs(d.entry[0]) > models[name][1] && Math.abs(d.seat[0]) < models[name][1])
  }
})
test('shallow water intersects the graded foreshore and floats within the wave envelope', () => {
  const road = new Road()
  for (let s = BORDER + 560; s < BORDER + 930; s += 7) {
    assert.equal(beachHeight(road, coastline(s), s), 60.8)
    assert.ok(beachHeight(road, -223, s) > 61.3)
    for (const t of [0, 1, 19]) assert.ok(Math.abs(waterHeight(-237, s, t) - 60.8) < 0.224)
  }
})
test('a startled walker retreats from danger and avoids choosing a new crossing', () => {
  const pop = new Population({ benches: [], locations: [] })
  const c = { x: 1, s: 4220, speed: 0, yaw: 0 },
    p = { fleet: { cars: [] } }
  pop.step(c, p, 1, 0.02, 25)
  const a = [...pop.pedestrians.values()].find((a) => !a.activity)
  const cross = pop.graph.edges.find((l) => l.cross)
  const footway = cross.a.links.find((l) => !l.cross && l.length > 40)
  const corner = cross.a
  const other = footway.a === corner ? footway.b : footway.a
  const x = (corner.x + other.x) / 2,
    s = (corner.s + other.s) / 2
  Object.assign(a, {
    x,
    s,
    to: other,
    edge: footway,
    stimulus: 'accident',
    source: other,
    delay: 1,
    next: 20,
  })
  pop.step(c, p, 1.01, 0.01, 25)
  assert.equal(a.state, 'react')
  assert.equal(a.to, corner)
  a.x = corner.x
  a.s = corner.s
  a.rng = () => 0
  pop.step(c, p, 1.87, 0.02, 25)
  assert.ok(!a.edge.cross)
  pop.step(c, p, 1.89, 0.02, 25)
  assert.equal(a.state, 'flee')
})
