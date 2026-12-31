import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { FleetModels, models } from '../src/vehicle/FleetModels.js'

test('the shipped Meshopt kit drives every fleet LOD, including wheels and damage variants', async () => {
  const bytes = await readFile(new URL('../public/models/coast.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  )
  assert.ok(gltf.parser.json.extensionsRequired.includes('EXT_meshopt_compression'))
  const model = {}
  gltf.scene.traverse((o) => {
    if (o.isMesh) model[o.name] = o.geometry
  })
  // The shield painter is the only dependency on the DOM. No pixel
  // assertions here. The Playwright shots exercise the real canvas.
  const original = globalThis.document
  let fleet
  try {
    globalThis.document = {
      createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }),
    }
    fleet = new FleetModels(new T.Group(), { model })
  } finally {
    if (original) globalThis.document = original
    else delete globalThis.document
  }
  const pose = new T.Object3D()
  const cam = new T.PerspectiveCamera(56, 16 / 9, 0.1, 1000)
  for (const [key, [length, width, , axle, radius]] of Object.entries(models)) {
    const v = { spin: 1, steer: 0.2 }
    const draw = (size) => {
      cam.position.z = (length * cam.projectionMatrix.elements[5]) / size
      fleet.begin()
      fleet.draw(pose, v, key, 0xa85930, cam)
      fleet.end()
    }
    const pools = fleet.pools
    draw(0.19)
    for (const suffix of ['', 'Trim', 'Glass', 'Bumpers', 'Mirrors', 'Detail']) {
      const batch = pools[key + suffix]
      assert.equal(batch.count, 1, key + suffix)
      assert.ok(batch.geometry.attributes.position.count > 10)
      assert.ok(batch.geometry.attributes.normal)
      assert.ok(batch.geometry.attributes.color)
    }
    assert.equal(pools.rubber.count, 4)
    assert.equal(pools.alloy.count, 4)
    const m = new T.Matrix4()
    pools.rubber.getMatrixAt(0, m)
    const wheel = new T.Vector3().setFromMatrixPosition(m)
    assert.ok(wheel.distanceTo(new T.Vector3(0.106 - width, radius, -axle)) < 0.0001)
    draw(0.12)
    assert.equal(v.lod, 2)
    draw(0.06)
    assert.equal(v.lod, 1)
    assert.equal(pools.wheel.count, 4)
    assert.equal(pools[key + 'Detail'].count, 0)
    draw(0.02)
    assert.equal(v.lod, 0)
    assert.equal(pools[key + 'Far'].count, 1)
    assert.equal(pools[key].count, 0)
    for (const end of ['front', 'rear']) {
      Object.assign(v, { damage: 0.8, crush: end })
      draw(0.17)
      assert.equal(pools[key + end].count, 1)
      assert.equal(pools[key + end + 'Trim'].count, 1)
      assert.equal(pools[key + 'Mirrors'].count, 0)
      assert.equal(pools[key + 'Bumpers'].count, 0)
    }
  }
})
