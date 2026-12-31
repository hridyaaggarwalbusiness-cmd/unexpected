import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Driver } from '../src/roam/Driver.js'
import { Walker } from '../src/roam/Motion.js'
import { Input } from '../src/core/Input.js'

test('shipped driver holds a stance, tucks then extends in flight and switches to cockpit geometry', async () => {
  const bytes = await readFile(new URL('../public/models/driver.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  // The browser check covers texture decoding. Keep real geometry, bones, inverse bind matrices and morphs.
  loader.register(() => ({ name: 'test-images', loadTexture: async () => new T.Texture() }))
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  )
  const driver = new Driver(scene),
    m = new Walker()
  const c = { x: 0, s: 12559, y: 65, yaw: 0, speed: 0, vx: 0, vs: 0 }
  const w = {
    c,
    walker: m,
    p: {},
    time: 0,
    orbit: 0,
    input: new Input(),
    mode: 'ON_FOOT',
    save: { data: { outfit: 0 } },
    wanted: {},
    land: { getRoadHeight: () => 65, sample: () => ({ height: 65, kind: 'asphalt' }) },
    blocked: () => false,
  }
  const step = () => {
    for (let i = 0; i < 2; i++) {
      w.time += 1 / 120
      m.step(w, 1 / 120)
    }
    driver.pose(w, c, 0, 1 / 60)
    scene.updateMatrixWorld(true)
    return driver.b.LeftFoot.getWorldPosition(new T.Vector3())
  }
  assert.equal(Object.keys(driver.b).length, 52)
  assert.ok(driver.faces.length > 0)
  w.input.held.add('KeyW')
  let anchor,
    checks = 0
  for (let i = 0; i < 220; i++) {
    const ankle = step(),
      phase = m.phase / m.stance
    if (phase > 0.2 && phase < 0.7 && m.blend > 0.99 && (i < 80 || i > 140)) {
      anchor ??= ankle
      assert.ok(Math.hypot(anchor.x - ankle.x, anchor.z - ankle.z) < 0.003)
      checks++
    } else anchor = null
  }
  assert.ok(checks > 10)
  w.input.held.add('ShiftLeft')
  for (let i = 0; i < 70; i++) step()
  assert.ok(m.pace > 6)
  m.vy = 5.35
  m.grounded = false
  let high, low
  for (let i = 0; i < 60; i++) {
    const ankle = step()
    if (i === 20) high = ankle.y - c.y
    if (i === 40) low = ankle.y - c.y
    for (const b of Object.values(driver.b)) assert.ok(b.matrixWorld.elements.every(Number.isFinite))
  }
  assert.ok(high - low > 0.1)
  assert.ok(m.grounded)
  driver.pose(w, c, 1, 1 / 60)
  assert.ok(driver.details.every((mesh) => !mesh.visible))
  assert.ok(driver.seated.length && driver.seated.every((mesh) => mesh.visible))
})
