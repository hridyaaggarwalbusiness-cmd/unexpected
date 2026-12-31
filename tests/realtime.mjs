// Run directly with Node. Fast forward ordinary driving and pace major shots against the monotonic clock.
import { Game } from '../src/gameplay/Game.js'
import { Road } from '../src/world/Road.js'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const g = new Game(new Road(), { gas: true, turn: 0, handbrake: false, brake: false }, 0)
g.retryPursuit()
const p = g.director.pursuit
let count = 0
for (let j = 0; j < 20000 && !p.finished; j++) {
  g.advance(1 / 120)
  const shot = p.events.camera.shot
  if (!shot || shot.seconds < 1) continue
  let start = performance.now(),
    last = start
  const beats = new Set()
  while (p.events.camera.shot === shot && last - start < 5500) {
    beats.add(shot.beat)
    await sleep(12)
    const now = performance.now()
    g.advance((now - last) / 1000)
    last = now
  }
  console.log(shot.kind, (last - start).toFixed(0), 'ms', beats.size, 'beats')
  assert.ok(last - start >= 4000 && last - start <= 5000)
  assert.equal(beats.size, 5)
  count++
}
assert.equal(count, 5)
assert.ok(p.finished)
