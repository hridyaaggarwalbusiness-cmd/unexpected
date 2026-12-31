// Wall seconds per physics tick depend on the rate used to schedule that tick.
// Minor steering corrections are allowed. A sustained turn, brake or imminent
// collision returns control immediately. Never restart an interrupted preview.
export class Direction {
  shot = null
  elapsed = 0
  cut = 0
  safe(p, c) {
    const input = p.d.game.input
    if (p.reduced || input.brake || input.handbrake || c.vs < 14 || Math.abs(c.vx) > 7) return false
    for (const v of p.fleet.cars) {
      const closing = c.vs - v.vs
      if (!v.active || closing < 4 || v.s <= c.s || v.s - c.s > 5 + closing * 0.68) continue
      const t = (v.s - c.s) / closing
      if (Math.abs(v.x - c.x + (v.vx - c.vx) * t) < 2.2) return false
    }
    return true
  }
  play(p, c, kind, target, seconds) {
    if (this.shot || !target || !this.safe(p, c)) return false
    this.shot = { kind, target, seconds, age: 0, beat: 0, turn: 0, side: target.x > 0 ? -1 : 1 }
    this.cut++
    return true
  }
  update(dt, p, c) {
    const real = dt / p.d.scale
    this.elapsed += real
    const shot = this.shot
    if (!shot) {
      p.d.scale = 1
      return
    }
    const t = (shot.age += real)
    shot.turn = Math.abs(p.d.game.input.turn) > 0.6 ? shot.turn + real : 0
    if (t >= shot.seconds || shot.turn >= 0.085 || !this.safe(p, c)) {
      this.shot = null
      this.cut++
      p.d.scale = 1
      return
    }
    shot.progress = t / shot.seconds
    const beat = t < 0.52 ? 0 : t < 1.1 ? 1 : t < 2.8 ? 2 : t < 4.12 ? 3 : 4
    if (beat !== shot.beat) {
      shot.beat = beat
      if (beat !== 2) this.cut++
    }
    const smooth = (x) => x * x * (3 - 2 * x)
    p.d.scale =
      0.22 +
      0.13 * (1 - smooth(Math.min(1, t / 0.86))) +
      0.78 * smooth(Math.max(0, Math.min(1, (t - (shot.kind === 'blockade' ? 2.42 : 2.94)) / 1.74)))
  }
}
