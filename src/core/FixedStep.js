import { simulation } from '../config.js'
export class FixedStep {
  remainder = 0
  advance(seconds, tick, timeline) {
    const { step, maxSubsteps } = simulation
    this.remainder += Math.min(Math.max(0, seconds), step * maxSubsteps)
    // Consume wall time at the current playback rate. Re-evaluate it
    // between substeps, so transitions are independent of display cadence.
    let interval = step / (timeline?.scale ?? 1)
    while (this.remainder + 1e-12 >= interval) {
      this.remainder -= interval
      tick(step)
      interval = step / (timeline?.scale ?? 1)
    }
    return Math.max(0, this.remainder / interval)
  }
  reset() {
    this.remainder = 0
  }
}
