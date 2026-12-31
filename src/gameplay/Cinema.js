import { MathUtils as M } from 'three'
import { entry, shots, car, disaster } from '../config.js'

const side = shots.launch,
  reveal = side + shots.side,
  back = reveal + shots.reveal,
  total = back + shots.return
// Only fixed updates advance the shot clock. The lens can interpolate
// between updates using the real seconds left in the accumulator.
export class Cinema {
  constructor(d) {
    this.d = d
    this.reset()
  }
  reset() {
    this.cut = 0
    this.shot = 'NORMAL_CHASE'
    this.real = 0
    this.progress = 0
    this.notice = -1
    this.start = 0
    this.length = 1
    this.finished = false
    this.d.scale = 1
  }
  select(shot, start, length, cut = false) {
    if (this.shot !== shot && cut) this.cut++
    this.shot = shot
    this.start = start
    this.length = length
    this.progress = this.phase(0)
  }
  phase(rest) {
    return M.clamp((this.real + rest - this.start) / this.length, 0, 1)
  }
  launch(c, vy) {
    this.real = 0
    const height = c.y - c.road.elevation(disaster.farEdge) - car.travel - 0.064
    // Descending root for front tyre contact. A short jump will meet the
    // fracture face first, so it never enters recovery on a timer.
    const t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * car.gravity * height))) / car.gravity
    this.flightTime = Math.max(t, (disaster.farEdge - c.s - car.wheelBase * 0.5) / Math.max(c.vs, 1))
    // The two smoothstep shoulders each integrate to half their width.
    const shoulders = (0.095 + 0.19) * 0.5
    this.rate = M.clamp((this.flightTime - shoulders) / (total - shoulders), 0.19, 0.35)
    this.select('JUMP_TAKEOFF', 0, side)
  }
  fly(dt) {
    const d = this.d
    const t = (this.real += dt / d.scale)
    const weight = M.smoothstep(t, 0, 0.095) * (1 - M.smoothstep(t, total - 0.19, total))
    d.scale = M.lerp(1, this.rate, weight)
    if (t < side) this.select('JUMP_TAKEOFF', 0, side)
    else if (t < reveal) this.select('JUMP_SIDE_TRACK', side, shots.side)
    else if (t < back) {
      if (this.shot !== 'JUMP_REVERSE_REVEAL') {
        d.structure.release(d)
        d.emit('rupture', 0, 62, disaster.jumpStart, 1)
      }
      this.select('JUMP_REVERSE_REVEAL', reveal, shots.reveal, true)
    } else this.select('LANDING_APPROACH', back, shots.return, true)
  }
  land() {
    this.real = 0
    this.select('LANDING_RECOVERY', 0, 0.6)
    this.d.scale = 1
  }
  recovery(dt, c, abort) {
    const d = this.d
    this.real += dt / d.scale
    const u = (c.s - entry.start) / entry.length
    if (!this.finished && (abort || u >= 0.81)) {
      this.finished = true
      this.select('CHASE_RETURN', this.real, abort ? 0.32 : 0.73, this.shot === 'DRIFT_TRACKING')
    }
    if (this.finished) {
      this.progress = this.phase(0)
      d.scale = M.damp(d.scale, 1, 17, dt)
      if (this.progress >= 1 || this.shot === 'NORMAL_CHASE') {
        d.scale = 1
        if (this.shot !== 'NORMAL_CHASE') this.select('NORMAL_CHASE', this.real, 1)
        if (
          this.notice < 0 &&
          u >= 1 &&
          Math.abs(c.slip) < 0.06 &&
          Math.abs(c.vx) < 3 &&
          c.contacts === 4 &&
          c.vs > 3
        )
          this.notice = this.real
      }
    } else if (u > 0.19) {
      this.select('DRIFT_TRACKING', 0, 1, true)
      this.progress = M.clamp((u - 0.19) / 0.62, 0, 1)
      d.scale = 1 - 0.43 * M.smoothstep(u, 0.1, 0.37) * (1 - M.smoothstep(u, 0.54, 0.87))
    } else this.progress = this.phase(0)
  }
}
