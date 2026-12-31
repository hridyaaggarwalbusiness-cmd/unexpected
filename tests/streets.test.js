import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { scenery } from '../src/city/Scenery.js'
import { heading } from '../src/world/Path.js'
import { roads } from '../src/city/Network.js'
import { interiorContains } from '../src/city/Places.js'
import { Road } from '../src/world/Road.js'

test('built parcels have clear approaches and street buffers cover both travel directions', () => {
  // Exercise parcel generation and typed transform buffers without GL.
  // Sign pixels and the loaded art are checked in the browser harness.
  const original = globalThis.document
  const texture = new T.Texture()
  const kit = {
    model: new Proxy({}, { get: () => new T.BoxGeometry() }),
    sky: texture,
    normal: texture,
    rock: texture,
    rockNormal: texture,
    concrete: texture,
    light: { value: new T.Vector4() },
  }
  try {
    globalThis.document = {
      createElement: () => ({
        getContext() {
          return new Proxy({ canvas: this }, { get: (o, n) => o[n] || (() => {}) })
        },
      }),
    }
    scenery(new T.Group(), new Road(), kit)
  } finally {
    if (original) globalThis.document = original
    else delete globalThis.document
  }
  assert.equal(kit.locations.length, 13)
  assert.equal(kit.boats.length, 34)
  for (const boat of kit.boats) assert.ok(boat.boarding.position.every(Number.isFinite))
  for (const loc of kit.locations) {
    if (!loc.interior) continue
    assert.ok(interiorContains(loc, loc.shopkeeper.x, loc.shopkeeper.s), loc.id)
    const path = loc.approach.slice(2)
    assert.equal(path[0], loc.entrance)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      for (let j = 0; j <= 40; j++) {
        assert.ok(
          interiorContains(loc, a.x + ((b.x - a.x) * j) / 40, a.s + ((b.s - a.s) * j) / 40),
          loc.id + ' aisle blocked',
        )
      }
    }
  }
  const stream = kit.stream,
    cam = new T.PerspectiveCamera(56, 16 / 9, 0.1, 2300)
  for (const e of roads) {
    for (let u = 5; u < e.length; u += 18) {
      const x = e.a.x + e.dx * u,
        s = e.a.s + e.ds * u
      for (const sign of [1, -1]) {
        const yaw = Math.atan2(e.dx * sign, e.ds * sign)
        cam.rotation.set(0, heading(s) - yaw, 0)
        stream.update({ x, s, speed: 27, yaw }, false, cam, true)
        for (const p of stream.pools) {
          if (p.count >= p.instanceMatrix.count)
            assert.fail('Pool ' + p.streamId + ' saturated at ' + x + ', ' + s)
        }
      }
    }
  }
})
