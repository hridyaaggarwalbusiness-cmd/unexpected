import { Patrol } from './Patrol.js'
import { DisasterAudio } from '../disaster/DisasterAudio.js'
import { car } from '../config.js'

// The fundamental is one crank revolution. Two banks fire three times per
// revolution each. Harmonics of the combined sixth order carry the V12 whine.
function exhaustBank(ctx, destination) {
  // Resample 80 crank revolutions at 3600 rpm. Varying the pressure,
  // pulse width and delay of each firing avoids a perfectly periodic buzz.
  const samples = Math.round((ctx.sampleRate * 80) / 60)
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const spacing = samples / (80 * 6)
  for (let firing = 0; firing < 480; firing++) {
    const start = Math.round((firing + Math.random() * 0.095) * spacing)
    const strength = (0.62 + Math.random() * 0.55) * (firing % 2 ? 0.64 : 1)
    const period = spacing * (1.25 + Math.random() * 0.27)
    for (let k = 0; k < spacing * 5; k++) {
      const t = k / period
      const ring = Math.sin(2 * Math.PI * t) + 0.46 * Math.sin(5.8 * Math.PI * t)
      const hiss = (Math.random() - 0.5) * 0.63
      data[(start + k) % samples] += strength * (ring + hiss) * Math.exp(-t * 2.1)
    }
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const gain = ctx.createGain()
  gain.gain.value = 0
  source.connect(gain).connect(destination)
  source.start()
  return { rate: source.playbackRate, gain: gain.gain }
}

export class Engine {
  muted = false
  layers = []
  lastGear = 1
  driving = false
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    if (!window.AudioContext) return
    const ctx = (this.ctx = new AudioContext())
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.ratio.value = 10
    limiter.attack.value = 0.004
    limiter.release.value = 0.16
    limiter.connect(ctx.destination)
    const master = (this.master = ctx.createGain())
    master.gain.value = 0
    this.submerge = ctx.createBiquadFilter()
    this.submerge.frequency.value = 19500
    master.connect(this.submerge).connect(limiter)
    this.volume()
    const mix = ctx.createGain()
    mix.connect(master)
    this.mix = mix.gain
    const pipe = (this.pipe = ctx.createBiquadFilter())
    pipe.type = 'lowpass'
    pipe.Q.value = 0.84
    pipe.connect(mix)
    // Unequal branch lengths, exhaust resonance, and intake harmonics.
    for (const partials of [
      [0, 0.24, 0.37, 1, 0.08, 0.13, 0.58, 0.08, 0.07, 0.34, 0.08, 0.03, 0.16],
      [
        0, 0.03, 0.1, 0.23, 0.05, 0.06, 1, 0.04, 0.08, 0.33, 0.03, 0.05, 0.59, 0.04, 0.03, 0.25, 0.03, 0.06,
        0.17,
      ],
      [
        0, 0, 0, 0.04, 0.02, 0, 0.63, 0.04, 0.06, 0.08, 0.02, 0.01, 1, 0.05, 0.03, 0.17, 0.03, 0.04, 0.4,
        0.02, 0, 0.02, 0, 0, 0.28,
      ],
    ]) {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      const sin = Float32Array.from(partials)
      oscillator.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(sin.length), sin))
      gain.gain.value = 0
      oscillator.connect(gain).connect(pipe)
      oscillator.start()
      this.layers.push({ oscillator, gain })
    }
    this.exhaust = exhaustBank(ctx, pipe)
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.fx = new DisasterAudio(ctx, master, buffer, this.director)
    this.patrol = new Patrol(this, buffer, pipe)
    const noise = (type, frequency, q) => {
      const n = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain()
      n.buffer = buffer
      n.loop = true
      filter.type = type
      filter.frequency.value = frequency
      filter.Q.value = q
      gain.gain.value = 0
      n.connect(filter).connect(gain).connect(mix)
      n.start(0, Math.random())
      return { filter, gain: gain.gain }
    }
    this.wind = noise('lowpass', 480, 0.23)
    this.road = noise('bandpass', 860, 0.85)
    this.intake = noise('bandpass', 530, 1.8)
    this.skid = noise('bandpass', 1340, 6.2)
    this.crash = noise('lowpass', 1650, 1.6)
    this.thud = noise('lowpass', 178, 2)
    this.joint = noise('bandpass', 132, 1.36)
    this.hiss = noise('bandpass', 2890, 1.28)
    this.aero = noise('bandpass', 1470, 0.77)
    this.deck = noise('bandpass', 88, 3.4)
  }
  effect(type, x, y, s, power) {
    if (!this.fx || this.muted || !this.driving) return
    if (type === 'joint') {
      this.pulse(this.joint.gain, power * 0.84, 0.124)
      return
    }
    if (type === 'impact') {
      const t = this.ctx.currentTime
      this.mix.cancelScheduledValues(t)
      this.mix.setTargetAtTime(0.32, t, 0.012)
      this.mix.setTargetAtTime(1, t + 0.32, 0.26)
    }
    this.fx.play(type, x, y, s, power)
  }
  reset() {
    this.lastGear = 1
    if (!this.fx) return
    this.fx.reset()
    this.patrol.reset()
    this.mix.cancelScheduledValues(0)
    this.mix.value = 1
    this.submerge.frequency.cancelScheduledValues(0)
    this.submerge.frequency.value = 19500
    for (const layer of [
      this.thud,
      this.crash,
      this.joint,
      this.deck,
      this.hiss,
      this.aero,
      this.skid,
      this.road,
      this.wind,
    ]) {
      layer.gain.cancelScheduledValues(0)
      layer.gain.value = 0
    }
  }
  volume() {
    if (!this.driving) this.patrol?.pause()
    if (this.ctx)
      this.master.gain.setTargetAtTime(!this.muted && this.driving ? 0.72 : 0, this.ctx.currentTime, 0.035)
  }
  toggle() {
    this.muted = !this.muted
    this.volume()
  }
  pulse(param, level, decay) {
    const t = this.ctx.currentTime
    param.cancelScheduledValues(t)
    param.setValueAtTime(level, t)
    param.exponentialRampToValueAtTime(0.0001, t + decay)
  }
  hit(force) {
    if (!this.ctx) return
    this.pulse(this.crash.gain, force * 0.68, 0.36)
    this.pulse(this.thud.gain, force * 3.2, 0.49)
  }
  update(c) {
    if (!this.ctx || !this.driving) return
    const t = this.ctx.currentTime,
      rpm = c.rpm / car.redline,
      v = Math.min(1, Math.abs(c.speed) / 86)
    const d = this.director,
      sub = d.pursuit.roam?.mode === 'SWIMMING' ? 0.31 : Math.min(1, d.sinking * 2),
      air = 1 - c.contacts / 4
    this.submerge.frequency.setTargetAtTime(
      19500 * Math.exp(-4.9 * sub) * (d.flight ? 0.37 + d.scale * 0.63 : 1),
      t,
      0.075,
    )
    this.fx.update(c)
    this.patrol.update(c)
    const speedMix = d.scale ?? 1
    const tyre = v * (1 - air) * (1 - sub)
    this.deck.gain.setTargetAtTime(c.s < 3200 ? tyre * 0.54 : 0, t, 0.15)
    this.hiss.gain.setTargetAtTime((0.121 + 0.23 * Math.abs(c.slip)) * tyre, t, 0.047)
    this.aero.gain.setTargetAtTime((0.26 * v ** 3 + 0.22 * air * v) * (1 - sub), t, 0.123)
    this.aero.filter.frequency.setTargetAtTime(640 + 1590 * v * speedMix, t, 0.081)
    const load = c.throttle * (1 - 0.67 * Math.sin(c.shift * 20))
    const off = (1 - c.throttle) * rpm
    const rev =
      (c.rpm / 60) * (0.68 + 0.32 * speedMix) * (1 - 0.71 * sub) +
      0.18 * Math.sin(41 * t) +
      0.13 * Math.sin(57 * t)
    const base = this.layers[0],
      mid = this.layers[1],
      high = this.layers[2]
    base.oscillator.frequency.setTargetAtTime(rev, t, 0.017)
    mid.oscillator.frequency.setTargetAtTime(rev * 1.003, t, 0.021)
    high.oscillator.frequency.setTargetAtTime(rev * 0.998, t, 0.012)
    base.gain.gain.setTargetAtTime(0.135 + 0.14 * load + 0.105 * off, t, 0.039)
    mid.gain.gain.setTargetAtTime((0.065 + 0.21 * load) * Math.min(1, rpm * 1.54), t, 0.041)
    high.gain.gain.setTargetAtTime((0.045 + 0.09 * load) * rpm * rpm, t, 0.045)
    this.exhaust.rate.setTargetAtTime(rev / 60, t, 0.019)
    this.exhaust.gain.setTargetAtTime(0.27 + 0.55 * load + 0.24 * off, t, 0.04)
    this.pipe.frequency.setTargetAtTime(470 + 2400 * rpm + 1380 * load, t, 0.047)
    this.intake.gain.setTargetAtTime(0.25 * load + 0.135 * off, t, 0.031)
    this.intake.filter.frequency.setTargetAtTime(150 + rpm * 930, t, 0.035)
    this.wind.gain.setTargetAtTime(1.08 * v * v * (1 - sub) * (0.73 + 0.27 * speedMix), t, 0.09)
    this.wind.filter.frequency.setTargetAtTime(205 + v * 710, t, 0.115)
    this.road.gain.setTargetAtTime(c.contacts * 0.052 * v ** 0.68, t, 0.054)
    const scrub = Math.min(
      1,
      Math.abs(c.slip) * 3.5 + c.eBrake * 0.68 + c.brake * 0.36 + Math.abs(c.ay) * 0.016,
    )
    this.skid.gain.setTargetAtTime(c.contacts ? 0.41 * scrub * Math.min(1, v * 5) : 0, t, 0.039)
    this.skid.filter.frequency.setTargetAtTime(925 + 380 * scrub + 70 * Math.sin(t * 31), t, 0.028)
    if (d.pursuit.roam && !d.pursuit.roam.vehicle && !d.pursuit.roam.boat) {
      for (const layer of this.layers) layer.gain.gain.setTargetAtTime(0, t, 0.06)
      for (const sound of [this.hiss, this.road, this.exhaust, this.intake, this.skid])
        sound.gain.setTargetAtTime(0, t, 0.06)
    }
    if (c.gear !== this.lastGear) this.pulse(this.thud.gain, 0.78, 0.18)
    this.lastGear = c.gear
  }
  dispose() {
    this.ctx?.close()
  }
}
