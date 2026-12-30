import { simulation } from '../config.js'
export class FixedStep {
  remainder = 0
  advance(seconds, tick) {
    const { step, maxSubsteps } = simulation
    this.remainder += Math.min(Math.max(0, seconds), step * maxSubsteps)
    while (this.remainder + 1e-12 >= step) {
      this.remainder -= step
      tick(step)
    }
    return Math.max(0, this.remainder / step)
  }
  reset() {
    this.remainder = 0
  }
}
