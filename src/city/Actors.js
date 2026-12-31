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
const flameCore = new T.Color(5, 1.57, 0.056)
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
  const model = {}
  for (const n of ['police', 'sedan', 'suv', 'van', 'hatch', 'truck', 'bus', 'wheel', 'air'])
    model[n] = batch(kit.model[n], finish, n === 'wheel' ? 200 : 35, n !== 'wheel')
  const plain = new T.MeshLambertMaterial()
  const hard = batch(cube, plain, 670, true),
    lamps = batch(cube, new T.MeshBasicMaterial(), 510)
  const stone = batch(
    kit.model.stone,
    new T.MeshStandardMaterial({ map: kit.rock, normalMap: kit.rockNormal }),
    10,
    true,
  )
  const cones = batch(new T.ConeGeometry(0.25, 1, 9), plain, 28)
  const plate = batch(new T.PlaneGeometry(), lettering('AZURE   POLICE', '#16243a'), 55)
  const sign = batch(new T.PlaneGeometry(), lettering('POLICE   |   STOP', '#a22b21'), 5)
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
    const damage = v.damage || 0,
      tall = name === 'truck' || name === 'bus'
    const l = name === 'bus' ? 4.6 : name === 'hatch' ? 1.98 : 2.32
    const col = police ? white : colors[(v.id ?? 2) % colors.length]
    const slope = (road.elevation(s + 1) - road.elevation(s - 1)) * 0.5
    frame(x, s, 0.046, yaw, slope * Math.cos(yaw), -slope * Math.sin(yaw))
    part(shadow, 0, 0, 0, 3.63, 2 * l + 2.5, 1, white, 0, -Math.PI / 2)
    frame(
      x,
      s,
      v.lift || v.y || 0,
      yaw,
      (v.pitch || 0) + slope * Math.cos(yaw),
      (v.roll || 0) - slope * Math.sin(yaw),
    )
    part(model[name], 0, 0, 0, 1, 1 - damage * 0.13, 1 - damage * 0.106, col)
    const near = pose.position.distanceToSquared(cam.position) < 105 ** 2
    if (near) {
      for (const sign of [-1, 1])
        for (const end of [-1, 1])
          part(
            model.wheel,
            sign * (tall ? 1.07 : 0.887),
            0.346,
            end * l * 0.638,
            1,
            1,
            1,
            white,
            0,
            -(v.spin || 0),
          )
    }
    for (const sign of [-1, 1]) {
      part(
        lamps,
        sign * 0.65,
        0.68,
        l * (1 - damage * 0.106) + 0.05,
        0.45,
        0.11,
        0.06,
        v.indicator === sign && p.time % 1 < 0.45 ? amber : v.braking ? red : 0xb32319,
      )
      if (police || near)
        part(lamps, sign * 0.64, 0.61, -l * (1 - damage * 0.106) - 0.041, 0.44, 0.108, 0.06, bulb)
    }
    if (!police) return
    const left = strength > 0.05 ? flash(x, s, v.id || 0, strength) : 0
    for (const sign of [-1, 1]) {
      const hot = sign === 1 ? left : !left
      const active = hot && strength > 0.08
      const tint = active ? (sign > 0 ? red : blue) : sign > 0 ? 0x782128 : 0x243879
      part(lamps, sign * 0.38, 1.58 - damage * 0.19, 0, 0.64, 0.14, 0.31, tint)
      part(lamps, sign * 0.24, 0.6, -2.38, 0.22, 0.08, 0.05, tint)
      if (near) {
        part(plate, sign * 0.996, 0.62, -0.25, 1.91, 0.275, 1, white, (sign * Math.PI) / 2)
        if (active) part(fire, sign * 0.39, 1.59, 0.19, 1.44, 0.77, 1, tint)
      }
    }
    part(plate, 0, 0.81, 2.366, 1.01, 0.218, 1, white)
  }
  const rng = random(78),
    particles = Array.from({ length: 164 }, () => ({ life: 0 }))
  let cursor = 0
  p.effect = (x, s, kind, power) => {
    const flame = kind === 'fire',
      gas = flame || kind === 'dust' || kind === 'spray'
    for (let i = 0; i < (p.low ? 24 : 47); i++) {
      const a = particles[cursor++ % particles.length]
      Object.assign(a, {
        x,
        s,
        kind,
        time: p.time,
        life: gas ? 1.22 + rng() : 0.47 + rng() * 0.8,
        vx: (rng() - 0.5) * 12,
        vs: (rng() - 0.5) * 16,
        vy: rng() * (gas ? 7 : 11),
        h: rng() * 1.5,
        r: rng(),
        size: gas ? 1.56 + rng() * 2.3 : 0.04 + rng() * 0.12,
      })
    }
    p.sound?.(kind, power)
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
  function effects() {
    for (const a of particles) {
      const t = p.time - a.time
      if (!a.life || t > a.life || t < 0) continue
      const x = a.x + a.vx * t,
        s = a.s + a.vs * t
      const h = a.h + t * (a.vy - 4.9 * t)
      if (a.size > 1) {
        const burning = a.kind === 'fire' && t < 0.69
        const b = burning ? fire : haze,
          o = b.temp
        place(o.position, x, road.elevation(s) + a.h + t * (2 + a.vy * 0.56), s)
        o.quaternion.copy(cam.quaternion)
        o.scale.setScalar(a.size * Math.min(1, 3 * t + 0.25) * (1 - t / a.life))
        b.put(burning ? (a.r > 0.5 ? 0xff6815 : 0xffbe4a) : a.kind === 'fire' ? 0x322f2b : 0xdacdb8)
      } else {
        frame(x, s, Math.abs(h) * 0.61, t * 13, t * 19)
        part(a.r < 0.44 ? lamps : hard, 0, 0, 0, a.size, 0.047, a.size * 3, a.r < 0.44 ? amber : 0xabc8ca)
      }
    }
  }
  const blocker = { model: 'police', braking: true }
  function blockade(e) {
    const t = Math.max(0, e.breach),
      k = smooth(t, 0, 0.57) * e.momentum || 0
    for (const side of [-1, 1]) {
      const x = side * (5.17 + 3.27 * k) + e.gap * 0.63
      blocker.lift = side === e.side ? Math.sin(k * Math.PI) * 0.62 : 0
      blocker.roll = side * blocker.lift * 0.6
      blocker.damage = k
      blocker.id = side === 1 ? 1 : 2
      vehicle(blocker, x, BLOCK + k * 7, side * (1.21 - 0.08 * e.gap + k * 1.99), true, p.fade)
      if (k > 0.52) smoke(x, BLOCK + 6, 1, t)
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
      if (!k) part(sign, 0, 1.4, 0, 2.46, 0.76, 1, white)
    }
    if (e.secondary) {
      frame(e.side * 8.3, BLOCK + 6, 0, e.side * 1.12)
      for (let j = 0; j < 4; j++) {
        const t = Math.min(1.1, e.breach - 0.51)
        part(
          hard,
          j * 0.8 * t,
          Math.max(0.13, 0.8 + 3.2 * t - 4.9 * t * t),
          -j * t,
          0.39,
          0.16,
          0.72,
          slate,
          j * t,
          t * 8,
        )
      }
    }
    if (e.fire >= 0 && e.fire < 0.95) {
      const k = Math.sin((pi * e.fire) / 0.95)
      const o = fire.temp
      place(o.position, e.side * 8.3, road.elevation(BLOCK + 6) + 1.2 + e.fire * 3, BLOCK + 6)
      o.quaternion.copy(cam.quaternion)
      o.scale.set(k * 13, k * 11, 1)
      fire.put(flameCore)
      uniforms.ignition.value.set(e.side * 8.3, BLOCK + 6, k)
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
    count = 0
    uniforms.spot.value.z = uniforms.ignition.value.z = 0
    for (const v of flashes) v.w = 0
    const e = p.events
    if ((p.chasing && Math.abs(BLOCK - c.s) < 510) || (e.breach >= 0 && Math.abs(BLOCK - c.s) < 350))
      blockade(e)
    if (p.heli.active && p.evaded < 9) helicopter(c, p.heli)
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
        for (const a of event.parts) {
          if (a.kind === 'rock') {
            frame(a.x, a.s, a.y, a.yaw, 0, a.roll)
            part(stone, 0, 0, 0, a.w, a.w, a.w, white)
          } else if (a.kind === 'trailer') {
            frame(a.x, a.s, 0.04, a.yaw)
            part(hard, 0, 2.19, 0, 2.73, 3.1, 12, 0xabb8b4)
            part(hard, 0, 1.46, 0, 2.79, 0.51, 12.06, 0x21556b)
            for (const sign of [-1, 1])
              for (const j of [3, 4, 5])
                part(model.wheel, sign * 1.2, 0.41, j, 1, 1.23, 1.23, white, 0, -a.spin)
          } else {
            a.braking = true
            vehicle(a, a.x, a.s, a.yaw, a.kind === 'police', p.fade)
            if (a.damage || event.kind === 'tunnel' || event.kind === 'jackknife')
              smoke(a.x, a.s, 0.67, event.age, 0.75)
          }
        }
      }
    for (const v of p.fleet.cars) {
      if (!v.active || Math.abs(v.s - c.s) > 360 || Math.abs(v.x - c.x) > 260) continue
      vehicle(v, v.x, v.s, v.yaw, v.police, p.fade)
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
    kit.light.value.set(light.x, light.y, light.z, lamp.w * (lamp.z ? 1 : -1))
    for (const pool of pools) pool.flush()
  }
}
