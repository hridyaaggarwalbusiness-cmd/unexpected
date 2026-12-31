import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Road } from '../src/world/Road.js'
import { Structure } from '../src/disaster/Structure.js'
import { buildSlabs } from '../src/world/Slabs.js'

test('marking coordinates stay registered to the centreline, including after repair', () => {
  const road = new Road(),
    structure = new Structure(road)
  structure.reset(0)
  const slabs = buildSlabs(new Scene(), road)
  const { position, uv } = slabs.surface.attributes
  const check = () => {
    for (let i = 0; i < position.count; i++) {
      assert.ok(Math.abs(position.getX(i) - uv.getX(i)) < 1e-6)
      assert.ok(Math.abs(position.getZ(i) + uv.getY(i)) < 1e-6)
    }
  }
  check()
  structure.time = 5
  Object.assign(structure.panels[8][0], { state: 3, crack: 1, bank: 0.4 })
  slabs.update()
  structure.reset(1)
  slabs.update()
  check()
})
