import { MathUtils } from 'three'
const { smoothstep } = MathUtils
import { MOTORWAY, BLOCK } from './Network.js'

// Presentation time advances independently of the dilated simulation.
const accents = [
  [410, 'wheel'],
  [2200, 'reveal'],
  [4630, 'lateral'],
  [5740, 'aerial'],
]
export class Direction {
  shot = null
  elapsed = 0
  last = -20
  index = 0
  cut = 0
  safe(p, c) {
    const input = p.d.game.input
    if (p.reduced || input.turn || input.brake || input.handbrake || c.vs < 14 || Math.abs(c.vx) > 5)
      return false
    const horizon = Math.max(34, c.vs * 0.93)
    for (const v of p.fleet.cars)
      if (v.active && v.s > c.s && v.s - c.s < horizon && Math.abs(c.x - v.x) < 2.7 && v.speed < c.vs - 3)
        return false
    return true
  }
  play(p, c, kind, target, seconds) {
    if (!this.safe(p, c)) return false
    this.shot = { kind, target, seconds, age: 0, beat: 0 }
    this.cut++
    this.last = this.elapsed
    return true
  }
  update(dt, p, c) {
    const real = dt / p.d.scale
    this.elapsed += real
    const shot = this.shot
    if (shot) {
      shot.age += real
      if (shot.age >= shot.seconds || !this.safe(p, c)) {
        this.shot = null
        this.cut++
      } else {
        shot.progress = shot.age / shot.seconds
        const beat =
          shot.seconds < 1
            ? 0
            : shot.age < 0.68
              ? 0
              : shot.age < 1.66
                ? 1
                : shot.age < 3.12
                  ? 2
                  : shot.age < 4
                    ? 3
                    : 4
        if (beat !== shot.beat) {
          shot.beat = beat
          this.cut++
        }
      }
    }
    const t = this.shot?.age || 0
    p.d.scale =
      this.shot?.seconds > 1
        ? 0.22 + 0.13 * (1 - smoothstep(t, 0, 0.86)) + 0.78 * smoothstep(t, 2.94, 4.68)
        : 1
    const next = accents[this.index]
    if (!next || c.s < MOTORWAY + next[0] || !p.chasing || this.shot || p.events.active || c.s > BLOCK - 450)
      return
    if (c.s > MOTORWAY + next[0] + 260) {
      this.index++
      return
    }
    if (this.elapsed - this.last < 10) return
    const v = p.fleet.cars.find(
      (v) => v.active && v.police && v.authority === 'AI_DRIVING' && Math.abs(v.s - c.s) < 38,
    )
    if (next[1] === 'reveal' && !v) return
    if (this.play(p, c, next[1], v, 0.61)) this.index++
  }
}
