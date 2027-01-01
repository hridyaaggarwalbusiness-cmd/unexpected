import { clamp, BORDER } from '../city/Network.js'

// Reuse a fixed number of voices. Transient radio samples are scheduled
// against mission time, including resumption in the middle of a call.
export class Patrol {
  clips = {}
  layers = []
  constructor(engine, noise, pipe) {
    this.engine = engine
    const ctx = (this.ctx = engine.ctx),
      p = (this.p = engine.director.pursuit)
    const master = engine.master
    const layer = (type, hz) => {
      const filter = ctx.createBiquadFilter(),
        pan = ctx.createStereoPanner(),
        amp = ctx.createGain()
      let source
      if (type === 'noise') {
        source = ctx.createBufferSource()
        source.buffer = noise
        source.loop = true
        filter.type = 'bandpass'
        filter.Q.value = 1.4
        filter.frequency.value = hz
      } else {
        source = ctx.createOscillator()
        source.type = type
        source.frequency.value = hz
        filter.frequency.value = 3600
      }
      amp.gain.value = 0
      source.connect(filter).connect(amp).connect(pan).connect(master)
      source.start()
      const v = { amp: amp.gain, pan: pan.pan, freq: source.frequency ?? filter.frequency, node: pan, filter }
      this.layers.push(v)
      return v
    }
    this.sirens = [layer('triangle', 870), layer('sine', 1370)]
    this.rotor = layer('sawtooth', 37)
    this.chop = layer('noise', 123)
    const mod = ctx.createOscillator(),
      gain = ctx.createGain()
    mod.frequency.value = 17
    gain.gain.value = 0.56
    const gate = ctx.createGain()
    mod.connect(gain).connect(gate.gain)
    mod.start()
    for (const a of [this.chop, this.rotor]) {
      a.node.disconnect()
      a.node.connect(gate)
    }
    gate.connect(master)
    this.wave = layer('noise', 790)
    this.breeze = layer('noise', 240)
    // Distant indistinct voices. Two staggered formant bands per speaker.
    this.voices = [128, 194, 153].map((f) => {
      const a = layer('sawtooth', f),
        b = layer('sawtooth', f)
      for (const v of [a, b]) {
        v.filter.type = 'bandpass'
        v.filter.Q.value = 3.2
      }
      return [a, b]
    })
    this.gull = layer('sine', 1290)
    this.pass = layer('noise', 580)
    this.horn = layer('triangle', 390)
    this.alarm = layer('sawtooth', 1080)
    this.room = layer('noise', 141)
    this.static = layer('noise', 2210)
    this.ptt = layer('sine', 1640)
    const delay = ctx.createDelay(0.5),
      echo = ctx.createGain(),
      wet = ctx.createGain()
    delay.delayTime.value = 0.147
    echo.gain.value = 0.38
    wet.gain.value = 0
    pipe.connect(delay)
    for (const v of this.sirens) v.node.connect(delay)
    delay.connect(echo).connect(delay)
    delay.connect(wet).connect(master)
    this.wet = wet.gain
    this.radio = ctx.createGain()
    this.radio.gain.value = 1.55
    this.radio.connect(master)
    for (const id of ['alert', 'quay', 'hills', 'market', 'clear'])
      fetch('/audio/' + id + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((clip) => {
          this.clips[id] = clip
        })
        .catch(() => {}) // Subtitle remains available offline.
    const crunch = layer('noise', 582),
      shards = layer('noise', 5450),
      steel = layer('sawtooth', 107),
      spring = layer('sine', 88),
      boom = layer('sine', 48),
      crack = layer('noise', 2800),
      report = layer('noise', 217),
      scrape = layer('noise', 2020)
    crack.node.connect(delay)
    report.node.connect(delay)
    for (const v of [steel, scrape, crunch, boom]) v.node.connect(delay)
    p.sound = (type, force, x, s) => {
      const c = p.d.game.car
      const distance = Math.hypot(c.x - x, c.s - s)
      const gain = force / (1 + distance / 68)
      const pulse = (v, level, decay, hz) => {
        const now = ctx.currentTime
        const yaw = p.roam?.orbit ?? c.yaw
        v.pan.setTargetAtTime(
          clamp(((x - c.x) * Math.cos(yaw) - (s - c.s) * Math.sin(yaw)) / Math.max(5, distance), -1, 1),
          now,
          0.012,
        )
        v.freq.setTargetAtTime(hz * Math.sqrt(p.d.scale), now, 0.013)
        engine.pulse(v.amp, gain * level, decay / Math.max(0.5, p.d.scale))
      }
      if (type === 'scrape' || type === 'sparks') pulse(scrape, 0.43, 0.21, 1700 + force * 730)
      if (type === 'glass') pulse(shards, 0.32, 0.48, 5640)
      if (type === 'ground' || type === 'panels' || type === 'glass') {
        pulse(crunch, 0.65, 0.42, 540)
        pulse(steel, 0.084, 0.28, 129)
        pulse(spring, 0.27, 0.48, 86)
      }
      if (type === 'horn') {
        pulse(spring, 0.47, 0.32, 396)
        pulse(steel, 0.34, 0.31, 481)
      }
      if (type === 'shot') {
        pulse(crack, 0.94, 0.084, 3230)
        pulse(report, 1.35, 0.31, 261)
        pulse(boom, 0.32, 0.175, 83)
      }
      if (type === 'fire') {
        pulse(boom, 0.55, 1.7, 52)
        pulse(crunch, 1.8, 1.36, 137)
        pulse(shards, 0.22, 0.81, 2300)
      }
    }
  }
  pause() {
    this.source?.stop()
    this.source = null
    this.current = ''
  }
  reset() {
    this.pause()
    this.wet.cancelScheduledValues(0)
    this.wet.value = 0
    for (const { amp } of this.layers) {
      amp.cancelScheduledValues(0)
      amp.value = 0
    }
  }
  update(c) {
    const { engine, ctx, p } = this
    if (!p.active) return
    const t = ctx.currentTime
    const set = (v, amp, pan = 0, freq = 0) => {
      v.amp.setTargetAtTime(amp, t, 0.064)
      v.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.12)
      if (freq) v.freq.setTargetAtTime(freq, t, 0.06)
    }
    const clear = p.radio === 2
    const age = clear ? p.evaded : p.alert
    const speaking = p.radio && age < (clear ? 4.64 : 7.94)
    const clip = clear ? 'clear' : age < 4.8 ? 'alert' : p.voice
    const offset = clear || age < 4.8 ? age : age - 4.8
    if (speaking && this.current !== clip && this.clips[clip]) {
      this.pause()
      const src = (this.source = ctx.createBufferSource())
      src.buffer = this.clips[clip]
      src.connect(this.radio)
      src.start(t, Math.min(offset, src.buffer.duration))
      this.current = clip
    }
    const end = clear ? 4.5 : 7.79
    const click = p.radio && (age < 0.15 || Math.abs(end - age) < 0.09)
    set(this.ptt, click ? 0.105 : 0, 0, age < 1 ? 1580 : 1080)
    set(this.static, click ? 0.28 : speaking ? 0.038 : 0)
    engine.mix.setTargetAtTime((speaking ? 0.38 : 1) * (1 - p.events.crash * 0.43), t, 0.096)
    const room = !!p.roam?.inside
    const alarm = p.roam?.alarm
    set(this.room, room ? 0.043 : 0)
    set(
      this.alarm,
      alarm && alarm.end > p.roam.time ? 0.037 / (1 + Math.hypot(c.x - alarm.x, c.s - alarm.s) / 15) : 0,
      0,
      840 + 240 * Math.sin(p.time * 8),
    )
    this.wet.setTargetAtTime(room ? 0.26 : 0.43 * p.tunnel, t, 0.17)
    for (let i = 0; i < 2; i++) if (!p.fleet.cars[i].active) set(this.sirens[i], 0)
    let nearest = Infinity,
      pan = 0,
      closing = 0,
      horn = null
    for (const v of p.fleet.cars) {
      v.horn = false
      if (!v.active) continue
      const x = v.x - c.x,
        s = v.s - c.s,
        d = Math.hypot(x, s)
      const stereo = (x * Math.cos(c.yaw) - s * Math.sin(c.yaw)) / Math.max(7, d)
      const rate =
        ((c.vx - v.speed * Math.sin(v.yaw)) * x + (c.vs - v.speed * Math.cos(v.yaw)) * s) / Math.max(1, d)
      if (v.police) {
        if (v.id > 1) continue
        const pitch = (v.id ? 1240 : 884) + Math.sin(p.time * (v.id ? 8 : 2.8)) * 273
        set(
          this.sirens[v.id],
          ((speaking ? 0.074 : 0.153) * p.fade) / (1 + d / 59),
          stereo,
          (p.d.scale * pitch * 343) / (343 - clamp(rate, -85, 85)),
        )
      } else if (d < nearest) {
        nearest = d
        pan = stereo
        closing = rate
        horn = d < 14 && v.braking && v.id % 3 === 0 ? v : null
      }
    }
    const h = p.heli
    const rotor = h.active
      ? (p.fade * (1 - p.tunnel * 0.96)) / (1 + Math.hypot(c.s - h.s, c.x - h.x) / 75)
      : 0
    const pitch = h.active ? 343 / (343 - clamp((c.vs - h.v) * Math.sign(h.s - c.s), -65, 65)) : 1
    set(this.rotor, 0.089 * rotor, h.x / 75, 39 * pitch * p.d.scale)
    set(this.chop, 0.68 * rotor, h.x / 75, 163 * pitch * p.d.scale)
    const coastX = c.s > BORDER + 300 ? -231 : c.s > 4090 && c.s < 4650 ? -182 : -19
    const coastPan = Math.sign(coastX - c.x) * Math.cos(c.yaw) * 0.74
    set(
      this.breeze,
      (room ? 0.15 : 1) * (0.096 + 0.042 * Math.sin(p.time * 0.73)) * (1 - p.tunnel),
      Math.sin(p.time * 0.33) * 0.49,
      246 + 55 * Math.sin(0.51 * p.time),
    )
    let crowdDistance = 55,
      crowdPan = 0
    for (const a of p.population?.pedestrians.values() ?? []) {
      if (a.state !== 'talk') continue
      const x = a.x - c.x,
        s = a.s - c.s,
        d = Math.hypot(x, s)
      if (d >= crowdDistance) continue
      crowdDistance = d
      crowdPan = (x * Math.cos(c.yaw) - s * Math.sin(c.yaw)) / Math.max(3, d)
    }
    this.voices.forEach(([a, b], i) => {
      const u = p.time + i * 13.78,
        syllable = Math.sin(u * (17.8 + i * 1.11))
      const pitch = [128, 194, 153][i] + 12 * Math.sin(7.2 * u) + syllable * 11
      const level =
        0.051 * (1 - crowdDistance / 55) ** 2 * Math.max(0, Math.sin(u * 1.81 + i)) * (0.63 + 0.37 * syllable)
      set(a, level, crowdPan, pitch)
      set(b, level * 0.59, crowdPan, pitch)
      a.filter.frequency.setTargetAtTime(584 + 183 * Math.sin(13 * u), t, 0.047)
      b.filter.frequency.setTargetAtTime(1318 + 448 * syllable, t, 0.043)
    })
    set(
      this.wave,
      ((room ? 0.13 : 1) * ((0.153 + 0.052 * Math.sin(p.time * 1.31)) * (1 - p.tunnel))) /
        (1 + Math.abs(c.x - coastX) / 58),
      coastPan,
    )
    const call = p.time % 11.3
    set(
      this.gull,
      call < 0.83 ? 0.017 * Math.sin(call * 3.76) * (1 - p.tunnel) : 0,
      coastPan,
      1140 + 340 * Math.sin(call * 4),
    )
    set(this.pass, 0.63 / (1 + nearest / 4), pan, (490 * 343) / (343 - clamp(closing, -130, 130)))
    if (horn) horn.horn = p.time % 3.77 < 0.31
    set(this.horn, horn?.horn ? 0.088 : 0, pan)
  }
}
