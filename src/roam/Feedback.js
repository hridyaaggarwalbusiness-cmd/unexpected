import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { place, heading } from '../world/Path.js'
import { waterHeight } from '../city/Marina.js'
import { distance, offset, ramps } from './Terrain.js'
import { clamp, random } from '../city/Network.js'
const p = new T.Vector3()
const dirt = { sand: 0xd6b987, mud: 0x78644a, gravel: 0xada598, grass: 0x879851, rock: 0x928575 }
export class Feedback {
  constructor(w) {
    this.w = w
    const root = w.view.group
    this.cases = new Pool(
      root,
      new T.CylinderGeometry(0.009, 0.009, 0.035, 7),
      new T.MeshStandardMaterial({ metalness: 0.68, roughness: 0.29 }),
      24,
    )
    this.bits = new Pool(root, new T.IcosahedronGeometry(0.5), new T.MeshLambertMaterial(), 220)
    const tread = new T.PlaneGeometry()
    this.fade = new T.InstancedBufferAttribute(new Float32Array(210), 1)
    tread.setAttribute('fade', this.fade)
    const imprint = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      vertexShader: `
        attribute float fade;
        varying vec2 t;
        varying float strength;
        void main(){
          strength=fade;
          t=uv-.5;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 t;
        varying float strength;
        void main(){
          float edge=abs(t.x)+.045*sin(50.*t.y+4.*t.x);
          float mask=(1.-smoothstep(.26,.48,edge))*(1.-smoothstep(.23,.5,abs(t.y)));
          float groove=smoothstep(.2,.92,cos(t.y*46.+abs(t.x)*11.));
          gl_FragColor=vec4(.072,.046,.025,strength*mask*(.48-.17*groove));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.marks = new Pool(root, tread, imprint, 210)
    this.props = new Pool(root, new T.BoxGeometry(), new T.MeshStandardMaterial({ roughness: 0.69 }), 64)
    this.glazing = new Pool(
      root,
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ transparent: true, opacity: 0.25, depthWrite: false, roughness: 0.16 }),
      24,
    )
    this.birds = new Pool(root, new T.SphereGeometry(0.5, 8, 6), new T.MeshLambertMaterial(), 54)
    this.cones = new Pool(root, new T.ConeGeometry(0.22, 0.71, 10), new T.MeshStandardMaterial(), 24)
    this.beacon = new T.Mesh(
      new T.TorusGeometry(0.59, 0.054, 6, 30),
      new T.MeshBasicMaterial({ color: 0xffbc43 }),
    )
    root.add(this.beacon)
    this.rng = random(6782)
    this.events = Array.from({ length: 200 }, () => ({ end: -1 }))
    this.index = 0
    this.reset()
    w.addEventListener('arrival', () => this.reset())
    w.addEventListener('resume', () => this.reset())
  }
  reset() {
    this.gulls = Array.from({ length: 16 }, (_, i) => ({
      x: -221 - this.rng() * 12,
      s: 12727 + i * 22 + this.rng() * 5,
      born: -100,
    }))
    this.items = []
    this.last = 0
    this.next = 0
    for (const e of this.events) e.end = -1
    for (const { x, s } of ramps)
      for (const k of [-1, 1])
        for (let j = 0; j < 4; j++) this.drop({ x: x + k * 3.67, s: s - j * 3 }, 'cone')
    for (const l of this.w.kit.locations)
      if (l.interior) this.drop({ x: l.entrance.x, s: l.entrance.s - 4 }, 'bin')
  }
  drop(pos, type) {
    this.items = this.items.filter((o) => o.until > this.w.time)
    if (this.items.length >= 55) return
    this.items.push({
      x: pos.x,
      s: pos.s,
      vx: 0,
      vs: 0,
      vy: 0,
      lift: 0,
      tilt: 0,
      type,
      until: type === 'cargo' ? this.w.time + 18 : Infinity,
    })
  }
  emit(kind, pt, y, life, color, yaw = 0, speed = 0) {
    const t = this.w.time
    return Object.assign(this.events[this.index++ % 200], {
      kind,
      x: pt.x,
      s: pt.s,
      y,
      born: t,
      end: t + life,
      color,
      yaw,
      speed,
      vx: (this.rng() - 0.5) * 3,
      vs: (this.rng() - 0.5) * 3,
      vy: 0.7 + this.rng() * 2.3,
    })
  }
  burst(pt, color) {
    for (let i = 0; i < 12; i++) this.emit('debris', pt, pt.y, 0.45, color)
  }
  frontage(c, t) {
    const { props, glazing, birds, w } = this
    glazing.count = birds.count = 0
    for (const l of w.land.shops) {
      const d = distance(c, l.entrance)
      if (d > 75) continue
      const { x, s } = l.entrance
      const open = 1 - T.MathUtils.smoothstep(d, 1.65, 3.8)
      for (const k of [-1, 1]) {
        const ds = k * (0.72 + open * 1.43)
        place(p, x, l.interior.floor, s + ds)
        glazing.box(p.x, p.y + 1.35, p.z, 0.044, 2.7, 1.42, 0x81cbe2, 0, heading(s))
        place(p, x, l.interior.floor, s + ds - k * 0.62)
        props.box(p.x, p.y + 1.18, p.z, 0.094, 0.66, 0.048, 0x595853, 0, heading(s))
      }
    }
    for (const b of this.gulls) {
      const d = distance(c, b)
      if (d > 115) continue
      if (d < (w.vehicle ? 16 : 6) && t - b.born > 24) b.born = t
      const u = t - b.born
      if (u > 9 && u < 24) continue
      const f = u >= 24 ? 0 : u
      const x = b.x - 5 * f,
        s = b.s + 1.8 * f,
        y = Math.max(60.92, w.land.getRoadHeight(b.x, -b.s)) + 0.13 + 2.2 * f
      place(p, x, y, s)
      const yaw = heading(s)
      birds.box(p.x, p.y, p.z, 0.36, 0.14, 0.14, 0xe4e7df, 0, yaw)
      const flap = f ? 0.85 * Math.sin(17 * f + b.s) : 0.08
      for (const k of [-1, 1]) {
        const size = f ? 0.39 : 0.08
        place(p, x, y + size * 0.48 * Math.sin(flap), s + k * size * 0.48 * Math.cos(flap))
        birds.box(p.x, p.y, p.z, 0.15, 0.035, size, 0xb1bcc3, k * flap, yaw)
      }
    }
    glazing.flush()
    birds.flush()
  }
  draw(w) {
    const c = w.c,
      t = w.time,
      v = Math.abs(c.speed),
      dt = clamp(t - this.last, 0, 0.12)
    this.last = t
    const { bits, marks, props, cones, beacon } = this
    const target = w.missions.target
    beacon.visible = !!target && distance(c, target) > 2 && distance(c, target) < 160
    if (beacon.visible) {
      place(
        beacon.position,
        target.x,
        Math.max(w.land.getRoadHeight(target.x, -target.s), 60.8) + 2.6 + 0.16 * Math.sin(3 * t),
        target.s,
      )
      beacon.rotation.y = heading(c.s) - w.orbit
    }
    this.cases.count = bits.count = marks.count = props.count = cones.count = 0
    this.frontage(c, t)
    for (const o of this.items) {
      if (t > o.until || distance(o, c) > 115) continue
      if (w.vehicle && distance(o, c) < 2.1 && v > 2 && o.lift < 0.06) {
        o.vx = c.vx * 0.39
        o.vs = c.vs * 0.39
        o.vy = Math.min(v * 0.44, 5)
      }
      o.x += dt * o.vx
      o.s += dt * o.vs
      o.vx *= Math.exp(-2 * dt)
      o.vs *= Math.exp(-2 * dt)
      o.vy -= 9.8 * dt
      o.lift = Math.max(0, o.lift + dt * o.vy)
      if (o.lift > 0) o.tilt = Math.min(Math.PI / 2, o.tilt + dt * 7)
      else o.vy = 0
      const floor = w.land.getRoadHeight(o.x, -o.s)
      const sea = waterHeight(o.x, o.s, t)
      if (floor + o.lift < sea && !o.wet) {
        o.wet = true
        w.kit.water?.disturb(o.x, o.s, t, clamp(Math.abs(o.vy) * 0.2 + 0.35, 0.4, 2))
        this.burst({ x: o.x, s: o.s, y: sea }, 0xe0fbff)
        o.until = Math.min(o.until, t + 2.4)
      }
      place(p, o.x, floor + o.lift, o.s)
      if (o.type === 'cone')
        cones.box(p.x, p.y + 0.34 - 0.09 * o.tilt, p.z, 1, 1, 1, 0xee6515, o.tilt, heading(o.s))
      else
        props.box(
          p.x,
          p.y + 0.42,
          p.z,
          0.62,
          0.86,
          0.62,
          o.type === 'bin' ? 0x415757 : 0xc58950,
          o.tilt,
          heading(o.s),
        )
    }
    const ground = w.land.sample(c.x, c.s)
    const wet = ground.height < waterHeight(c.x, c.s, t)
    if (t > this.next && (wet || v > 0.35)) {
      this.next = t + (wet ? 0.105 : w.vehicle ? 0.043 : 0.29)
      if (wet) {
        const boat = w.boat,
          ski = boat?.type === 'jet-ski',
          car = w.vehicle
        const swim = w.mode === 'SWIMMING'
        const power = boat
          ? Math.min(1.6, 0.18 + v * 0.076)
          : car
            ? Math.min(1.4, 0.1 + v * 0.069)
            : swim
              ? 0.41
              : 0.24
        const beam = boat ? (ski ? 0.54 : 1.26) : car ? 0.91 : swim ? 0.46 : 0.17
        const moving = v > 0.45
        this.next = t + (boat || car ? 0.092 : swim ? 0.18 : 0.24)
        if (moving || swim)
          for (const k of [-1, 1]) {
            const stroke = swim ? Math.cos(t * 4 + k * Math.PI * 0.5) : 0
            if (swim && stroke < 0) continue
            const pt = offset(c, k * beam, boat ? (ski ? -1.05 : -3.65) : car ? 1.38 : stroke * 0.52)
            w.kit.water?.disturb(pt.x, pt.s, t, power)
            if (car || boat) {
              const bow = offset(c, k * beam, car ? -1.35 : ski ? 0.82 : 2.77)
              w.kit.water?.disturb(bow.x, bow.s, t, power * 0.7)
            }
            const y = waterHeight(pt.x, pt.s, t)
            for (let i = 0; i < Math.min(7, v * (boat ? 0.38 : 0.22)); i++) {
              const e = this.emit('debris', pt, y, 0.36, 0xd7fbff)
              const back = clamp(v * (0.14 + 0.25 * this.rng()), 0, 7)
              e.vx += k * power * 2 * Math.cos(c.yaw) - back * Math.sin(c.yaw)
              e.vs -= k * power * 2 * Math.sin(c.yaw) + back * Math.cos(c.yaw)
              e.vy *= clamp(power + 0.25, 0.35, 1.3)
            }
          }
      } else if (w.vehicle && c.contacts && dirt[ground.kind]) {
        for (const k of [-1, 1]) {
          const pt = offset(c, k * 0.8, -1.4),
            y = w.land.getRoadHeight(pt.x, -pt.s)
          const length = clamp(v * Math.max(0.088, dt * 1.54), 0.38, 3.6)
          const back = offset({ ...pt, yaw: c.yaw }, 0, -length * 0.5)
          const front = offset({ ...pt, yaw: c.yaw }, 0, length * 0.5)
          const mark = this.emit('track', pt, y + 0.025, 4.5, 0x494330, c.yaw, length)
          mark.grade = Math.atan(
            (w.land.getRoadHeight(front.x, -front.s) - w.land.getRoadHeight(back.x, -back.s)) / length,
          )
          if (v > 3) this.emit('debris', pt, y, 0.42, dirt[ground.kind])
        }
      } else if (w.mode === 'ON_FOOT' && w.walker.wet && w.walker.grounded)
        this.emit('print', offset(c, this.index % 2 ? 0.1 : -0.1, 0), c.y + 0.024, 3, 0x264047, c.yaw)
    }
    for (const e of this.events) {
      if (t > e.end) continue
      const u = t - e.born,
        f = 1 - u / (e.end - e.born),
        yaw = heading(e.s) - e.yaw
      if (e.kind === 'case') {
        place(
          p,
          e.x + u * 2.13 * Math.cos(e.yaw),
          e.y + u * (1.32 - 4.9 * u),
          e.s - u * 2.13 * Math.sin(e.yaw),
        )
        this.cases.box(p.x, p.y, p.z, 1, 1, 1, e.color, u * 14, u * 25)
      } else if (e.kind === 'debris') {
        place(p, e.x + u * e.vx, e.y + u * (e.vy - 4.9 * u), e.s + u * e.vs)
        bits.box(p.x, p.y, p.z, 0.09 * f, 0.15 * f, 0.087 * f, e.color, u * 5)
      } else {
        this.fade.setX(marks.count, Math.min(1, f * 1.55))
        place(p, e.x, e.y, e.s)
        marks.box(
          p.x,
          p.y,
          p.z,
          e.speed ? 0.33 : 0.13,
          e.speed || 0.29,
          1,
          e.color,
          -Math.PI / 2 + (e.speed ? e.grade : 0),
          yaw,
        )
      }
    }
    if (marks.count) this.fade.needsUpdate = true
    for (const pool of [this.cases, bits, marks, props, cones]) pool.flush()
  }
}
