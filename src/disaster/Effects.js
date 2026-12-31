import * as T from 'three'
import { disaster as D } from '../config.js'
import { Pool } from './Pool.js'
import { randomSeed } from './Traffic.js'
const pier = D.supports[1],
  { smoothstep } = T.MathUtils
// Fixed-size particle ring. Position and velocity are initial conditions;
// time, drag, colour falloff and ballistic flight are evaluated by the GPU.
class Plumes {
  constructor(scene) {
    const geo = (this.geo = new T.BufferGeometry())
    this.limit = 2260
    this.head = 0
    this.ends = 0
    for (const [key, n] of Object.entries({ position: 3, velocity: 3, life: 4, tint: 3 })) {
      geo.setAttribute(
        key,
        new T.BufferAttribute(new Float32Array(this.limit * n), n).setUsage(T.DynamicDrawUsage),
      )
    }
    const material = (this.mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { now: { value: 0 }, resolution: { value: 720 } },
      vertexShader: `
      uniform float now,resolution;
      attribute vec3 velocity,tint;
      attribute vec4 life;
      varying vec4 ink;
      varying float id;
      varying vec2 streak;
      void main(){
        float age=now-life.x;
        if(age<0. || life.y<=age){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        float f=age/life.y;
        vec3 p=position+velocity*age*(life.w<0.?1.-.48*f:1.);
        p.y-=max(life.w,0.)*age*age*.5;
        vec4 proj=projectionMatrix*viewMatrix*vec4(p,1.);
        float w=life.z*(life.w<0.?(.37+f*1.6):1.);
        gl_Position=proj;
        gl_PointSize=clamp(resolution*w/max(proj.w,.1),1.,154.);
        float opacity=life.w<0.?.35:.87;
        ink=vec4(tint,opacity*(1.-smoothstep(.26,1.,f))*smoothstep(-.01,.09,age)*smoothstep(-1.,.6,p.y));
        id=life.x*30.;
        vec3 dir=mat3(viewMatrix)*(velocity-vec3(0.,life.w*age,0.));
        streak=life.w>0.?normalize(vec2(dir.x,-dir.y)+.001):vec2(0.);
      }`,
      fragmentShader: `
      varying vec4 ink;varying float id;varying vec2 streak;
      void main(){
        vec2 q=gl_PointCoord-.5;
        if(dot(streak,streak)>.1)q=vec2(dot(q,streak),dot(q,vec2(-streak.y,streak.x))*3.);
        float grain=fract(sin(dot(floor(q*55.),vec2(15.1,22.8)))*222.23);
        float edge=length(q)*2.+.16*sin((q.x+q.y)*23.+id)*cos(q.x*17.)+.15*grain;
        gl_FragColor=vec4(ink.rgb,ink.a*(1.-smoothstep(.08,.99,edge)));
      }`,
    }))
    this.points = new T.Points(geo, material)
    this.points.layers.set(1)
    this.points.frustumCulled = false
    scene.add(this.points)
  }
  reset() {
    this.head = 0
    this.ends = 0
    this.geo.attributes.life.array.fill(0)
    this.dirty = true
  }
  add(t, x, y, z, vx, vy, vz, duration, size, g, r, b, c) {
    this.ends = Math.max(this.ends, t + duration)
    const i = this.head++ % this.limit,
      a = this.geo.attributes
    a.position.setXYZ(i, x, y, z)
    a.velocity.setXYZ(i, vx, vy, vz)
    a.life.setXYZW(i, t, duration, size, g)
    a.tint.setXYZ(i, r, b, c)
    this.dirty = true
  }
  update(now, resolution) {
    this.mat.uniforms.now.value = now
    this.mat.uniforms.resolution.value = resolution
    if (this.dirty) for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true
    this.dirty = false
    this.geo.setDrawRange(0, now > this.ends ? 0 : Math.min(this.limit, this.head))
  }
}
export class Effects {
  constructor(scene, water) {
    this.plumes = new Plumes(scene)
    this.waves = water.material.uniforms.impacts.value
    this.boat = water.material.uniforms.boat.value
    this.time = water.material.uniforms.t
    this.bits = Array.from({ length: 56 }, () => ({ start: -100 }))
    this.rocks = new Pool(
      scene,
      new T.DodecahedronGeometry(1, 0),
      new T.MeshStandardMaterial({ flatShading: true }),
      56,
    )
    this.rods = new Pool(scene, new T.BoxGeometry(), new T.MeshStandardMaterial({ metalness: 0.58 }), 56)
    this.birds = new Pool(scene, new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0x1a1210 }), 64)
    this.arc = new Pool(scene, new T.BoxGeometry(), new T.MeshBasicMaterial({ toneMapped: false }), 90)
    this.seed = randomSeed(32)
    this.crowns = []
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
        varying vec3 locus;varying float rim;
        void main(){
          rim=float(gl_VertexID%2);
          locus=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 locus;varying float rim;
        float hash(vec2 v){
           vec3 a=fract(vec3(v.xyx)*.1031);
           a+=dot(a,a.yzx+33.33);
           return fract((a.x+a.y)*a.z);
        }
        float foam(vec2 v){
           vec2 i=floor(v),f=fract(v);
           f=f*f*(3.-2.*f);
           return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
        }
        void main(){
          vec2 p=vec2(atan(locus.z,locus.x)*21.,locus.y);
          float froth=.56*foam(p)+.3*foam(p*3.)+.14*foam(p*15.);
          float opacity=smoothstep(.27,.86,froth)*.57*(1.-smoothstep(.04,.97,rim));
          gl_FragColor=vec4(mix(vec3(.44,.68,.76),vec3(1.),froth),opacity);
        }`,
    })
    for (let i = 0; i < this.waves.length; i++) {
      const geometry = new T.BufferGeometry()
      const indices = []
      for (let j = 0; j < 96; j++) {
        const n = j * 2
        indices.push(n, n + 1, n + 2, n + 1, n + 2, n + 3)
      }
      geometry.setIndex(indices)
      geometry.setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(194 * 3), 3).setUsage(T.DynamicDrawUsage),
      )
      const mesh = new T.Mesh(geometry, mat)
      mesh.layers.set(1)
      mesh.frustumCulled = false
      scene.add(mesh)
      this.crowns.push(mesh)
    }
  }
  reset(d) {
    this.d = d
    this.n = 0
    this.head = 0
    this.ends = 0
    this.exhaust = 0
    this.mist = 0
    this.nextSmoke = 0
    this.seed = randomSeed(d.seed + 293)
    this.plumes.reset()
    for (const w of this.waves) w.set(0, 0, -100, 0)
    for (const a of this.bits) a.start = -100
  }
  splash(x, z, energy) {
    const t = this.d.clock,
      k = energy
    const v = this.waves[this.n++ % this.waves.length]
    v.set(x, z, t, k)
    const rand = this.seed
    for (let i = 0; i < (this.economy ? 150 : 330) * k; i++) {
      const a = rand() * 6.28,
        r = (3 + rand() * 9) * k
      const dx = Math.cos(a),
        dz = Math.sin(a),
        h = rand()
      const mist = i % 7 === 0
      this.plumes.add(
        t + rand() * 0.25,
        x + dx * r * 0.55,
        0.65,
        z + dz * r * 0.55,
        dx * r * 0.85 - (k > 2 ? 4 : 0),
        (mist ? 6 + rand() * 9 : 9 + h * 20) * Math.sqrt(k),
        dz * r * (k > 2 ? 1.55 : 1),
        mist ? 3.8 : 2.8 + h * 1.2,
        (mist ? 8 : 0.33 + rand() ** 2 * 2.26) * k,
        mist ? -1 : 9.81,
        0.85,
        0.944,
        1,
      )
    }
  }
  burst(type, x, y, s, power) {
    const { clock: t, game } = this.d
    if (type === 'impact') {
      // Narrow parallel jets displaced to the exposed sides of the bow.
      for (let i = 0; i < (this.economy ? 78 : 148); i++) {
        const side = i % 2 ? 1 : -1,
          k = this.seed()
        this.plumes.add(
          t + k * 0.17,
          x + this.seed() * 4,
          2,
          -s + side * (4 + this.seed() * 6),
          -9 + this.seed() * 14,
          15 + this.seed() * 29,
          side * (8 + this.seed() * 20),
          2.1 + k,
          2 + k * 3.7,
          9.81,
          0.77,
          0.89,
          0.98,
        )
      }
    }
    if (type === 'landing' || type === 'takeoff') {
      for (let i = 0; i < 86; i++) {
        const side = i % 2 ? 1 : -1
        this.plumes.add(
          t + this.seed() * 0.04,
          x + side * 0.82,
          y - 0.04,
          -s + (type === 'landing' ? -1.24 : 1.42),
          side * (1 + this.seed() * 4),
          this.seed() * 3.4,
          -game.car.vs * (0.35 + 0.45 * this.seed()),
          0.3 + this.seed() * 0.33,
          0.18 + 0.35 * this.seed(),
          9.81,
          0.86,
          0.86,
          0.87,
        )
      }
      return
    }
    if (type === 'graze') {
      // Cross the shoulder just ahead of the car. These chips are visual
      // only and are deflected outside its swept footprint below.
      for (let i = 0; i < 7; i++) {
        const b = this.bits[this.head++ % this.bits.length]
        Object.assign(b, {
          start: t + i * 0.019,
          x,
          y: y + i * 0.13,
          z: -s,
          vx: -Math.sign(x) * (6 + i * 0.29),
          vy: 2 + i * 0.37,
          vz: 3 + i,
          size: 0.08 + 0.024 * i,
          road: true,
          rod: false,
          wet: false,
          spin: 8,
          graze: true,
        })
      }
      return
    }
    if (type === 'water' || type === 'impact') {
      if (type === 'water' && this.d.sinking) power *= 0.74
      if (Math.abs(game.car.s - s) < 590) this.splash(x, -s, type === 'impact' ? 2.54 : power)
      if (type === 'water') return
    }
    if (
      !['impact', 'snap', 'break', 'fracture', 'strike', 'tear'].includes(type) ||
      Math.abs(game.car.s - s) > 525
    )
      return
    const r = this.seed,
      big = type === 'impact' || type === 'fracture',
      spark = type === 'snap' || type === 'strike'
    const count = Math.ceil((big ? 34 : spark ? 6 : 9) * (this.economy ? 0.58 : 1))
    for (let i = 0; i < count; i++) {
      const a = this.bits[this.head++ % this.bits.length]
      Object.assign(a, {
        start: t + r() * 0.28,
        x: x + r() * 2 - 1,
        y,
        z: -s,
        vx: (r() - 0.5) * 19,
        vy: r() * 13,
        vz: (r() - 0.5) * 20,
        size: (0.16 + r() * 0.9) * (big ? 1.44 : type === 'tear' ? 0.61 : 0.38),
        graze: false,
        road: type === 'tear',
        rod: spark || i % 5 === 0,
        wet: false,
        spin: r() * 4,
      })
    }
    const dustScale = s > D.jumpStart - 50 && !spark ? 0.39 : 1
    for (let i = 0; i < (big ? 98 : spark ? 43 : 22) * dustScale; i++) {
      if (spark)
        this.plumes.add(
          t + r() * 0.19,
          x,
          y,
          -s,
          (r() - 0.5) * 21,
          r() * 8,
          (r() - 0.5) * 21,
          0.16 + r() * 0.48,
          0.15 + r() * 0.16,
          9.8,
          1,
          0.58,
          0.19,
        )
      else
        this.plumes.add(
          t + r() * 0.6,
          x,
          y,
          -s,
          (r() - 0.5) * 12,
          2 + r() * 8,
          (r() - 0.5) * 12,
          (1.8 + r() * 1.6) * Math.sqrt(dustScale),
          (big ? 8.5 : type === 'tear' ? 4.9 : 3) * (0.37 + r()) * dustScale,
          -1,
          0.74,
          0.69,
          0.61,
        )
    }
  }
  update(renderer) {
    const { d, plumes } = this,
      { clock: t, time } = d
    const rand = this.seed
    this.economy = renderer.low
    this.time.value = t
    this.boat.set(d.shipX, -pier, d.shipSpeed, time)
    const c = d.game.car
    if (c.s < pier + 90 && t > this.exhaust) {
      this.exhaust = t + 0.132
      plumes.add(t, d.shipX + 269, 49, -pier, 3.2, 2.8, 1, 4, 6, -1, 0.29, 0.28, 0.28)
    }
    if (time >= 0 && time < 2.25 && t >= this.mist) {
      this.mist = t + 0.07
      for (let i = 0; i < 6; i++)
        plumes.add(
          t,
          17 + rand() * 4,
          11,
          -pier + 9,
          rand() * 5,
          4 + rand() * 9,
          2 + rand() * 4,
          2.3,
          5 + rand() * 7,
          -1,
          0.74,
          0.75,
          0.71,
        )
    }
    if (t >= this.nextSmoke && !d.won) {
      this.nextSmoke = t + 0.04
      for (const a of d.traffic.list) {
        if (a.state === 'braking' && a.speed > 4 && Math.abs(a.s - c.s) < 135)
          plumes.add(t, a.x, a.y + 0.32, -a.s + 2, rand() - 0.5, 1, 0.4, 1.25, 1.68, -1, 0.72, 0.73, 0.77)
      }
      if (c.contacts && (c.eBrake > 0.25 || Math.abs(c.slip) > 0.11) && c.speed > 7) {
        for (const sign of [-1, 1])
          plumes.add(
            t,
            c.x + 0.87 * sign,
            c.y + 0.12,
            -c.s + 1.68,
            sign,
            1.2,
            1,
            1,
            1.86,
            -1,
            0.74,
            0.75,
            0.78,
          )
      }
    }
    this.rocks.count = this.rods.count = 0
    for (const b of this.bits) {
      const u = t - b.start
      if (u < 0 || u > 5.7 || Math.abs(c.s + b.z) > 360) continue
      const distance = (1 - Math.exp(-0.19 * u)) / 0.19
      let x = b.x + distance * b.vx,
        y = b.y + u * (b.vy - 4.905 * u),
        z = b.z + distance * b.vz
      if (b.graze) {
        const clearance = 1.5 + b.size
        const side = Math.sign(b.x)
        if (Math.abs(z + c.s) < 5 && side * (x - c.x) < clearance && Math.abs(y - c.y) < 2.4) {
          x = c.x + side * clearance
          b.vx = side * 3
          b.x = x - distance * b.vx
        }
      }
      if (y < 0) {
        if (!b.wet && b.size > 1.1 && Math.abs(c.s + z) < 190) {
          this.splash(x, z, 0.16 + b.size * 0.05)
          b.wet = true
        }
        continue
      }
      const size = b.size
      ;(b.rod ? this.rods : this.rocks).box(
        x,
        y,
        z,
        b.rod ? size * 0.29 : size,
        b.rod ? size * 4 : size * 0.71,
        b.rod ? size * 0.28 : size * 0.63,
        b.rod ? 0x6a4131 : b.road ? 0x312e2f : 0x746e64,
        u * 3,
        u * b.spin,
        u * 2,
      )
    }
    this.arc.count = 0
    for (const o of d.traffic.blockages) {
      if (o.age < 1 || o.age > 7 || Math.abs(o.s - c.s) > 150 || Math.sin(t * 29) < 0.5) continue
      if (o.kind === 'wire' || o.kind === 'pole') {
        const x = Math.sign(o.x) * 4.7
        let py = o.y + 0.25,
          px = x
        for (let i = 1; i <= 7; i++) {
          const h = o.y + 0.18 + i * 0.21,
            w = x + rand() * 0.69
          this.arc.beam(px, py, -o.s, w, h, -o.s, 0.042, 0x9fefff)
          px = w
          py = h
        }
      }
    }
    this.birds.count = 0
    if (c.s < pier + 60)
      for (let i = 0; i < 24; i++) {
        const u = d.horns ? Math.max(0, t - d.firstHorn - i * 0.033) : 0
        const x = 12 + Math.sin(i * 94) * 11 + u * (6 + Math.sin(i) * 10),
          z = -pier + 127 + i * 0.89 + u * 6
        const y = 70 + i * 0.42 + u * (6 + Math.cos(i * 0.8) * 3)
        for (let dir of [-1, 1])
          this.birds.beam(
            x,
            y,
            z,
            x + 0.89 * dir,
            y + 0.61 * Math.cos(10 * t + i),
            z + 0.2,
            0.095,
            0x473b36,
            0.28,
          )
      }
    for (const m of [this.birds, this.rocks, this.rods, this.arc]) m.flush()
    this.waves.forEach((v, i) => {
      const u = t - v.z,
        mesh = this.crowns[i]
      mesh.visible = u >= 0 && u < 2.5
      if (!mesh.visible) return
      mesh.position.set(v.x, 0, v.y)
      const a = mesh.geometry.attributes.position
      for (let j = 0; j <= 96; j++) {
        const phi = (j * Math.PI) / 48
        const r = v.w * (2.5 + 6.75 * u + Math.sin(phi * 8 + u) * 1.3 + Math.sin(phi * 18 + u) * 1.05)
        const h =
          v.w *
          (2.1 + Math.abs(Math.cos(phi * 8)) * 6.5 + Math.sin(phi * 27) * 2.1) *
          smoothstep(u, 0, 0.48) *
          (1 - smoothstep(u, 0.52, 2.5))
        a.setXYZ(j * 2, Math.cos(phi) * r, 0, Math.sin(phi) * r)
        a.setXYZ(j * 2 + 1, Math.cos(phi) * (r + h * 0.46), h, Math.sin(phi) * (r + h * 0.46))
      }
      a.needsUpdate = true
    })
    plumes.update(t, renderer.size.y)
  }
}
