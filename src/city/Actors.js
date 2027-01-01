import { FleetModels, models } from '../vehicle/FleetModels.js'
import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { place, heading } from '../world/Path.js'
import { BLOCK, nodes, green, random } from './Network.js'
import { lettering } from './Materials.js'

const colors = [0xc4d0db, 0xbeb4a2, 0x576b7e, 0xe2d6c7, 0x753d32, 0x33364a, 0x96a3a5]
const white = 0xffffff
const red = new T.Color(6, 0.024, 0.016),
  blue = new T.Color(0.016, 0.26, 7),
  amber = new T.Color(4, 1.5, 0.1)

const bulb = new T.Color(2.65, 2.29, 1.7)
const cube = new T.BoxGeometry()
const smooth = T.MathUtils.smoothstep
function gradient() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.58, '#ffffff99')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(c)
}

export function actors(scene, road, p, kit, uniforms) {
  const group = new T.Group()
  scene.add(group)
  const pools = []
  function batch(geometry, material, n, cast = false) {
    const b = new Pool(group, geometry, material, n)
    b.castShadow = b.receiveShadow = cast
    pools.push(b)
    return b
  }
  const finish = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.38,
    metalness: 0.34,
  })
  const fleet = new FleetModels(group, kit)
  const model = {}
  for (const n of ['wheel', 'air'])
    model[n] = batch(kit.model[n], finish, n === 'wheel' ? 200 : 35, n !== 'wheel')
  const plain = new T.MeshLambertMaterial()
  const hard = batch(cube, plain, 670, true),
    lamps = batch(cube, new T.MeshBasicMaterial(), 510)
  const stone = batch(
    kit.model.stone,
    new T.MeshStandardMaterial({ map: kit.rock, normalMap: kit.rockNormal }),
    20,
    true,
  )
  const cones = batch(new T.ConeGeometry(0.25, 1, 9), plain, 28)
  const plate = batch(new T.PlaneGeometry(), lettering('AZURE   POLICE', '#16243a'), 55)
  const freight = batch(new T.PlaneGeometry(), lettering('CAPE FREIGHT', '#12445d'), 2)
  const sign = batch(new T.PlaneGeometry(), lettering('↓   BREAK THROUGH   ↓', '#c25b07'), 5)
  const circle = gradient()
  const haze = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: circle, transparent: true, opacity: 0.24, depthWrite: false }),
    150,
  )
  const shadow = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: circle,
      color: 0x040409,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
    90,
  )
  const fire = batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: circle,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    94,
  )
  // Noise is evaluated only on a handful of small, camera-facing quads.
  const flameClock = { value: 0 }
  const plumes = batch(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      uniforms: { clock: flameClock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 st;
      varying vec3 tint;
      void main(){
        st=uv; tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec2 st;
      varying vec3 tint;
      uniform float clock;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      void main(){
        vec2 q=st*2.-1.;
        vec2 wind=st*5.-vec2(tint.b*11.,clock*3.7);
        float curl=noise(wind)*.52+noise(wind*2.4)*.31+noise(wind*5.1)*.17;
        float d=1.-length(q)+.94*(curl-.64);
        float alpha=smoothstep(.06,.39,d)*tint.g;
        vec3 soot=mix(vec3(.025,.019,.018),vec3(.21,.19,.174),curl);
        vec3 heat=mix(vec3(1.32,.057,.003),vec3(5.,2.3,.25),smoothstep(.15,.88,d));
        gl_FragColor=vec4(mix(soot,heat,smoothstep(.04,.48,tint.r+d*.6-.36)),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
    64,
  )
  const chips = batch(
    new T.TetrahedronGeometry(1),
    new T.MeshStandardMaterial({ metalness: 0.67, roughness: 0.2 }),
    140,
  )
  // Use the existing local light uniform. Adding a PointLight to the
  // streamed group changes the light count for every shader at city entry.
  const ignition = new T.Vector3()
  const disc = batch(
    new T.CircleGeometry(1, 32),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false }),
    2,
  )
  const beam = batch(
    new T.ConeGeometry(1, 1, 15, 1, true),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.061,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    1,
  )
  const restore = new T.Matrix4()
  const pose = new T.Object3D(),
    local = new T.Object3D(),
    vec = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0)
  const flashes = uniforms.emergency.value,
    light = new T.Vector3()
  let count = 0,
    cam
  function frame(x, s, y, yaw = 0, pitch = 0, roll = 0) {
    place(pose.position, x, y + road.elevation(s), s)
    pose.rotation.set(pitch, heading(s) - yaw, roll, 'YXZ')
    pose.updateMatrix()
  }
  function part(b, x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) {
    if (b.count >= b.instanceMatrix.count) return
    local.position.set(x, y, z)
    local.rotation.set(rx, ry, rz, 'YXZ')
    local.scale.set(w, h, d)
    local.updateMatrix()
    local.matrix.premultiply(pose.matrix)
    b.setMatrixAt(b.count, local.matrix)
    b.setColorAt(b.count++, color.set(col))
  }
  const color = new T.Color()
  function flash(x, s, index, intensity = 1) {
    const left = Math.floor(p.time * 6.5 + index) % 2
    if (count < 3) flashes[count++].set(x, s, left, intensity)
    return left
  }
  function vehicle(v, x, s, yaw, police = false, strength = 1) {
    const name = v.model ?? v.kind
    const [l, w, h] = models[name]
    const col = police ? white : (v.mods?.paint ?? colors[(v.id ?? 2) % colors.length])
    const slope = v.parked && v.y !== undefined ? 0 : (road.elevation(s + 1) - road.elevation(s - 1)) * 0.5
    const curb = v.y !== undefined && v.parked ? v.y - road.elevation(s) : v.parked ? 0.174 : 0
    frame(x, s, curb + 0.046, yaw, slope * Math.cos(yaw), -slope * Math.sin(yaw))
    part(shadow, 0, 0, 0, w * 3.23, 2 * l + 1.8, 1, white, 0, -Math.PI / 2)
    const pivot = v.com || 0.6
    frame(
      x,
      s,
      curb + (v.lift || 0) + pivot - (v.compression || 0),
      yaw,
      (v.pitch || 0) + slope * Math.cos(yaw),
      (v.roll || 0) - slope * Math.sin(yaw),
    )
    pose.translateY(-pivot)
    pose.updateMatrix()
    const close = p.events.camera.shot?.target === v
    fleet.draw(pose, v, name, col, cam, close)
    const near = v.lod === 2
    const shaped = h < 2
    const front = v.damage > 0.55 && v.crush === 'front' ? l - 0.42 : l
    const rear = v.damage > 0.55 && v.crush === 'rear' ? l - 0.39 : l
    if (!v.lod && !police) return
    for (const sign of [-1, 1]) {
      part(
        lamps,
        sign * (shaped ? 0.58 : 0.65),
        shaped ? 0.627 : 0.68,
        rear + (shaped ? 0.023 : 0.047),
        0.45,
        0.11,
        0.06,
        v.indicator === sign && p.time % 1 < 0.45 ? amber : v.braking ? red : 0xb32319,
      )
      if (police || near)
        part(
          lamps,
          sign * (shaped ? 0.58 : 0.64),
          shaped ? 0.555 : 0.665,
          -front - (shaped ? 0.033 : 0.052),
          shaped ? 0.38 : 0.44,
          0.027,
          0.036,
          bulb,
        )
    }
    if (near && !v.parked && fire.count + 2 < fire.instanceMatrix.count) {
      const facing =
        (cam.position.x - pose.position.x) * pose.matrix.elements[8] +
        (cam.position.z - pose.position.z) * pose.matrix.elements[10]
      if (facing < 0 || v.braking)
        for (const side of [-1, 1]) {
          const o = fire.temp
          o.position
            .set(
              side * (shaped ? 0.585 : 0.67),
              facing < 0 ? 0.561 : 0.645,
              facing < 0 ? -front - 0.105 : rear + 0.098,
            )
            .applyMatrix4(pose.matrix)
          o.quaternion.copy(cam.quaternion)
          o.scale.set(0.64, 0.18, 1)
          fire.put(facing < 0 ? 0x76684b : 0xb4140c)
        }
    }
    if (near)
      for (const side of [-1, 1])
        for (const lamp of [0.565, 0.731]) {
          part(
            lamps,
            side * lamp * (shaped ? 0.89 : 1),
            shaped ? 0.49 : 0.603,
            -front - (shaped ? 0.024 : 0.049),
            0.111,
            0.063,
            0.037,
            bulb,
          )
        }
    if (v.detached && v.agePhysical < 1.7) {
      // Separate geometry, inherited velocity and a short ballistic bounce.
      const a = v.detached,
        t = v.agePhysical
      const old = restore.copy(pose.matrix)
      const f = (1 - Math.exp(-1.6 * t)) * 0.625
      frame(
        a.x + a.vx * f - a.side * t * 2,
        a.s + a.vs * f,
        0.19 + Math.max(0, t * (3.7 - 4.9 * t)),
        a.yaw + t * 2.3,
        t * 4,
      )
      fleet.part(name + 'Bumpers', 0, 0, 0, col)
      frame(
        a.x + a.vx * f + a.side * t * 3,
        a.s + a.vs * f,
        0.08 + Math.max(0, t * (4.2 - 4.9 * t)),
        a.yaw - t * 4,
        t * 6,
      )
      fleet.part(name + 'Mirrors', 0, 0, 0, col)
      pose.matrix.copy(old)
    }
    if (!police) return
    const left = strength > 0.05 ? flash(x, s, v.id || 0, strength) : 0
    for (const sign of [-1, 1]) {
      const hot = sign === 1 ? left : !left
      const active = hot && strength > 0.08
      const tint = active ? (sign > 0 ? red : blue) : sign > 0 ? 0x782128 : 0x243879
      part(lamps, sign * 0.38, h + 0.125, 0, 0.64, 0.14, 0.31, tint)
      part(lamps, sign * 0.24, 0.6, -front - 0.075, 0.22, 0.08, 0.05, tint)
      if (near) {
        if (active && fire.count < fire.instanceMatrix.count) {
          const o = fire.temp
          o.position.set(sign * 0.39, h + 0.13, 0).applyMatrix4(pose.matrix)
          o.quaternion.copy(cam.quaternion)
          o.scale.set(1.47, 0.38, 1)
          fire.put(tint)
        }
      }
    }
    if (v.lod) part(plate, 0, 0.792, rear + 0.046, 1.01, 0.169, 1, white)
  }
  const rng = random(78),
    particles = Array.from({ length: 390 }, () => ({ life: 0 }))
  let cursor = 0
  p.effect = (x, s, kind, power, vx = 0, vs = 0) => {
    const flame = kind === 'fire',
      gas = flame || kind === 'dust' || kind === 'spray'
    const count = Math.ceil(
      (flame ? 53 : kind === 'scrape' ? 11 : gas ? 14 : 27) * (0.38 + 0.62 * power) * (p.low ? 0.7 : 1),
    )
    for (let i = 0; i < count; i++) {
      const a = particles[cursor++ % particles.length]
      const spark = kind === 'sparks' || kind === 'scrape' || (flame && i % 4 === 0)
      const speed = (flame ? 10 : gas ? 4 : 17) * (0.3 + 0.7 * power)
      const t = rng()
      Object.assign(a, {
        x,
        s,
        kind,
        time: p.time,
        spark,
        gas: gas && !spark,
        life: flame
          ? 2.6 + rng()
          : kind === 'spray'
            ? 0.35
            : gas
              ? 0.8 + rng()
              : spark
                ? 0.14 + rng() * 0.36
                : 0.55 + rng() * 0.67,
        vx: (rng() - 0.5) * speed + vx * 0.34,
        vs: (rng() - 0.5) * speed + vs * (kind === 'spray' ? -0.43 : spark ? 0.43 : 0.6),
        vy: rng() * (flame ? 12 : spark ? 4 : gas ? 5 : 9) * (0.55 + 0.45 * power),
        h: kind === 'scrape' ? 0.17 : kind === 'spray' ? 0.06 : 0.34 + rng() * 0.77,
        r: t,
        size: flame
          ? 3.7 + rng() * 5
          : gas
            ? 1.5 + rng() * 2.8
            : kind === 'panels' && i < 5
              ? 0.16 + 0.19 * t
              : 0.025 + t * 0.078,
      })
    }
    p.sound?.(kind, power, x, s)
  }
  p.clear = () => {
    for (const a of particles) a.life = 0
  }
  function smoke(x, s, h, t, scale = 1) {
    for (let i = 0; i < 9; i++) {
      const k = (t * 0.84 + i / 9) % 1
      const o = haze.temp
      place(o.position, x + Math.sin(i * 7) * k * 1.35, road.elevation(s) + h + 3.9 * k * scale, s + 2 * k)
      o.scale.setScalar(scale * (1 + k * 2.5))
      o.quaternion.copy(cam.quaternion)
      haze.put(0x6c6b66)
    }
  }
  const plumeColor = new T.Color()
  function effects() {
    flameClock.value = p.time
    for (const a of particles) {
      const t = p.time - a.time
      if (!a.life || t > a.life || t < 0) continue
      const u = t / a.life
      const x = a.x + a.vx * t,
        s = a.s + a.vs * t,
        h = a.h + t * (a.vy - 4.9 * t)
      if (a.gas) {
        const flame = a.kind === 'fire',
          b = flame ? plumes : haze
        if (b.count >= b.instanceMatrix.count) continue
        const o = b.temp
        place(o.position, x, road.elevation(s) + a.h + t * (1 + a.vy * 0.57), s)
        o.quaternion.copy(cam.quaternion)
        o.rotateZ(a.r * 6 + t * 0.38)
        o.scale.setScalar(
          a.size *
            (flame ? 1 + 0.32 * Math.sin(3.4 * t + a.r) : 1) *
            Math.min(1, 4 * t + 0.25) *
            (1 - 0.68 * u),
        )
        if (flame) b.put(plumeColor.setRGB(1 - smooth(t, 0.13, 0.84 + a.r * 0.26), 1 - u, a.r))
        else b.put(a.kind === 'spray' ? 0xc0d6dc : 0xb9ab95)
      } else if (a.spark) {
        if (h < 0) continue
        frame(x, s, h, Math.atan2(a.vx, a.vs), Math.atan2(a.vy - 9.8 * t, Math.hypot(a.vx, a.vs)))
        part(lamps, 0, 0, 0, 0.017, 0.017, (0.17 + a.r * 0.58) * (1 - u), a.r > 0.72 ? bulb : amber)
      } else {
        frame(x, s, h > 0 ? h : 0.04 + Math.abs(h) * 0.16, t * 13, t * 19)
        if (a.size > 0.15) part(hard, 0, 0, 0, a.size * 2.6, 0.043, a.size, slate)
        else part(chips, 0, 0, 0, a.size, 0.024, a.size * 1.8, a.kind === 'glass' ? 0xcedeeb : 0x79716a)
      }
    }
  }
  function blockade(e) {
    const t = Math.max(0, e.breach),
      k = smooth(t, 0, 0.57) * e.momentum || 0
    if (e.breach < 0) {
      frame(0, BLOCK, 0)
      part(sign, 0, 2.52, 0, 4, 0.93, 1, white)
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        frame(
          e.gap + side * (0.55 + i * 1.14 + 3.4 * k),
          BLOCK - 3 + k * i,
          Math.sin(k * pi) * i * 0.25,
          0,
          k * i,
        )
        part(cones, 0, 0.47, 0, 1, 1, 1, 0xff5d21)
        part(hard, 0, 0.51, 0, 0.27, 0.11, 0.27, ivory)
      }
      frame(e.gap + side * (1.58 + k * 5), BLOCK - 0.57 + 11 * k, 1.5 * Math.sin(pi * k), k * 7, 0, k * 3)
      for (let i = 0; i < 6; i++)
        part(hard, -1.28 + 0.51 * i, 0.67, 0, 0.5, 0.73, 0.27, i % 2 ? 0xd84521 : ivory)
      for (const b of [-1, 1]) part(hard, b, 0.35, 0, 0.13, 0.68, 0.49, slate)
    }
    if (e.fire >= 0 && e.fire < 1.15) {
      const pos = e.list.at(-1).ignition
      const k = Math.min(1, 12 * e.fire) * (1 - e.fire / 1.15)
      uniforms.ignition.value.set(pos.x, pos.s, k)
      place(ignition, pos.x, road.elevation(pos.s) + 2, pos.s)

      if (e.fire < 0.24) {
        const o = fire.temp
        o.position.copy(ignition)
        o.quaternion.copy(cam.quaternion)
        o.scale.set(6.2, 3.6, 1).multiplyScalar((1 - e.fire / 0.24) ** 2)
        fire.put(0xff852d)
      }
    }
  }
  const pi = Math.PI,
    ivory = 0xeee9df,
    slate = 0x303638
  function helicopter(c, h) {
    uniforms.spot.value.set(c.x, c.s + 13, h.light * 0.29)
    frame(h.x, h.s, h.y, 0.32, h.v * -0.00155, h.bank)
    part(model.air, 0, 0, 0, 1, 1, 1, white)
    for (let i = 0; i < 2; i++) {
      part(hard, 0, 3.39, 0, 12.5, 0.073, 0.21, slate, h.rotor + (i * pi) / 2)
      part(hard, 0.28, 2.74, 8.8, 0.066, 2.11, 0.12, slate, 0, h.rotor * 2.7 + (i * pi) / 2)
    }
    part(disc, 0, 3.4, 0, 6.3, 6.3, 1, slate, 0, pi / 2)
    part(lamps, 0, 3.72, 9.1, 0.2, 0.19, 0.21, p.time % 1 < 0.27 ? red : 0x650000)
    for (const side of [-1, 1]) part(plate, side * 1.19, 1, 0.38, 2.1, 0.34, 1, white, (side * pi) / 2)
    if (h.light > 0.05 && h.active) {
      const o = beam.temp
      place(vec, c.x, c.y, c.s + 13)
      o.position.lerpVectors(vec, pose.position, 0.5)
      vec.subVectors(pose.position, vec)
      o.scale.set(5, vec.length(), 5)
      o.quaternion.setFromUnitVectors(axis, vec.normalize())
      beam.material.opacity = 0.022 * h.light
      beam.put(0xffefcc)
      part(lamps, 0, 0.52, -1.86, 0.46, 0.26, 0.52, bulb)
    }
  }
  return (c, camera) => {
    cam = camera
    group.visible = c.s > 3370
    if (!group.visible) return
    for (const pool of pools) pool.count = 0
    fleet.begin()
    count = 0

    uniforms.spot.value.z = uniforms.ignition.value.z = 0
    for (const v of flashes) v.w = 0
    const e = p.events
    if ((p.chasing && Math.abs(BLOCK - c.s) < 510) || (e.breach >= 0 && Math.abs(BLOCK - c.s) < 350))
      blockade(e)
    if (p.heli.active && (p.evaded < 9 || p.roam)) helicopter(c, p.heli)
    for (const event of e.list)
      if (event.age >= 0 && Math.abs(event.s - c.s) < 430) {
        // Distort a section of the rail at the crash site. Two buckled
        // strips and leaning reflectors share the debris instance buffer.
        if (event.fired && event.kind !== 'tunnel') {
          const sign = event.side,
            station = event.s + (event.kind === 'jackknife' ? 5 : 10)
          const bend = event.kind === 'rockfall' ? 0.43 : 1
          for (const end of [-1, 1]) {
            frame(9.91 * sign, station + end * 1.63, 0.7, -sign * end * 0.32 * bend, 0.13 * end)
            part(hard, -sign * 0.45 * bend, 0, 0, 0.18, 0.29, 3.55, 0x79868c)
            part(hard, -sign * 0.45 * bend, 0.13, 0, 0.2, 0.033, 3.55, 0xc3cbcb)
            part(hard, -sign * 0.56 * bend, -0.22, 0, 0.16, 1.09, 0.14, slate, 0, 0, 0.71 * sign * bend)
          }
        }
        if (event.kind === 'rockfall' && event.fired) {
          // Opening seams on the highway cut above the release point.
          for (let i = 0; i < 8; i++) {
            frame(11.9, event.s + i * 1.46 - 4, 6 + Math.sin(i) * 1.7)
            part(stone, 0, 0, 0, 1.43, 5.4, 2.3, 0x847268, 0.34, i * 0.38, 0.18)
            part(hard, -1.13, 0.16, 0, 0.12, 4.71, 0.14, 0x342b27, 0.08, 0.39 * Math.sin(4 * i))
          }
        }
        for (const a of event.parts) {
          if (a.kind === 'rock') {
            frame(a.x, a.s, a.y, a.yaw, 0, a.roll)
            part(stone, 0, 0, 0, a.w, a.w, a.w, white)
          } else if (a.kind === 'trailer') {
            frame(a.x, a.s, 0.04, a.yaw)
            part(hard, 0, 0.83, 0, 2.62, 0.29, 12, slate)
            part(hard, a.shift, 2.39, 0, 2.59, 2.78, 11.91, 0xc9d0cd)
            for (const side of [-1, 1]) {
              for (let j = 0; j < 32; j++)
                part(hard, a.shift + side * 1.3, 2.39, 5.68 - j * 0.367, 0.046, 2.67, 0.093, 0x939e9f)
              part(hard, a.shift + side * 0.647, 2.42, 6, 1.231, 2.65, 0.08, 0xadb4b6)
              for (const latch of [0.36, 0.89])
                part(hard, a.shift + side * latch, 2.43, 6.08, 0.053, 2.54, 0.062, slate)
              part(lamps, side * 1.09, 0.75, 6.03, 0.31, 0.14, 0.045, red)
              for (let j = -5; j <= 5; j++) part(lamps, side * 1.35, 0.84, j, 0.045, 0.052, 0.16, amber)
            }
            part(freight, 0, 1.45, 6.09, 1.86, 0.41, 1, white)
            part(hard, 0, 1.46, 0, 2.79, 0.51, 12.06, 0x21556b)
            for (const sign of [-1, 1])
              for (const j of [3, 4, 5])
                part(model.wheel, sign * 1.2, 0.41, j, 1, 1.23, 1.23, white, 0, -a.spin)
          } else {
            a.braking = true
            vehicle(a, a.x, a.s, a.yaw, a.police, p.fade)
            if (a.damage || (a.kind === 'truck' && event.fired)) smoke(a.x, a.s, 0.67, event.age, 0.75)
          }
        }
      }
    for (const v of p.fleet.cars) {
      if (!v.active || Math.abs(v.s - c.s) > 360 || Math.abs(v.x - c.x) > 260) continue
      vehicle(v, v.x, v.s, v.yaw, v.police, p.fade)
    }
    for (const v of kit.parked) {
      if ((v.x - c.x) ** 2 + (v.s - c.s) ** 2 > (p.low ? 61 : 112) ** 2) continue
      v.parked = true
      if (v === p.roam?.vehicle) vehicle({ ...v, ...c, steer: c.wheelAngle }, c.x, c.s, c.yaw)
      else vehicle(v, v.x, v.s, v.yaw, !!v.police)
    }
    for (const n of nodes)
      if (n.lanes.length >= 3 && Math.abs(n.x - c.x) < 160 && Math.abs(n.s - c.s) < 160) {
        for (const l of n.lanes) {
          const on = green(n, l.ds, p.time)
          frame(
            n.x + l.dx * (n.radius + 4) - l.ds * (l.road.width + 0.62),
            n.s + l.ds * (n.radius + 4) + l.dx * (l.road.width + 0.62),
            0,
            l.yaw,
          )
          part(lamps, 0, on ? 3.98 : 4.68, 0.24, 0.28, 0.28, 0.077, on ? 0x1dff80 : red)
        }
      }
    effects()
    const lamp = flashes[0]
    place(light, lamp.x, road.elevation(lamp.y) + 1, lamp.y)
    const intensity = uniforms.ignition.value.z
    if (intensity > 0) kit.light.value.set(ignition.x, ignition.y, ignition.z, 2 + intensity)
    else kit.light.value.set(light.x, light.y, light.z, lamp.w * (lamp.z ? 1 : -1))
    fleet.end()
    for (const pool of pools) pool.flush()
  }
}
