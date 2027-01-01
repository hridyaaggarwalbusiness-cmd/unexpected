import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { body, character, pose } from '../city/Humanoid.js'
import { fallPose } from '../city/Impacts.js'
import { place, heading } from '../world/Path.js'

const { smoothstep, lerp } = T.MathUtils

// Shared, vertex-coloured sidearm. Local +Z follows the shooter's gaze.
function sidearm() {
  const parts = []
  function add(g, color, x, y, z, rx = 0) {
    const a = g.index ? g.toNonIndexed() : g
    const cols = new Float32Array(a.attributes.position.count * 3)
    const tint = new T.Color(color)
    for (let i = 0; i < cols.length; i += 3) tint.toArray(cols, i)
    a.setAttribute('color', new T.BufferAttribute(cols, 3))
    parts.push(a.rotateX(rx).translate(x, y, z))
  }
  const part = (x, y, z, w, h, d, c, rx) => add(new RoundedBoxGeometry(w, h, d, 1, 0.004), c, x, y, z, rx)
  part(0, -0.005, -0.012, 0.046, 0.137, 0.056, 0x242936, 0.22)
  part(0, 0.043, 0.055, 0.045, 0.036, 0.184, 0x252d39)
  part(0, 0.073, 0.057, 0.041, 0.044, 0.207, 0x56606a)
  part(0, -0.069, -0.026, 0.054, 0.016, 0.066, 0x11151c, 0.22)
  part(0, 0.1, 0.131, 0.008, 0.012, 0.012, 0xf5bf64)
  part(0, 0.1, -0.032, 0.039, 0.013, 0.015, 0x1c2230)
  part(0, 0.078, 0.064, 0.044, 0.018, 0.041, 0x191e29)
  for (let i = 0; i < 6; i++) part(0, 0.074, -0.036 + i * 0.008, 0.043, 0.034, 0.0036, 0x232836, -0.24)
  add(new T.CylinderGeometry(0.013, 0.013, 0.021, 16), 0x0e141c, 0, 0.073, 0.162, Math.PI / 2)
  add(new T.TorusGeometry(0.027, 0.004, 6, 12), 0x303c48, 0, 0.018, 0.042, 0)
  parts
    .at(-1)
    .rotateY(Math.PI / 2)
    .translate(-0.042, 0, 0.042)
  part(0, 0.015, 0.034, 0.009, 0.023, 0.009, 0x0c1118, 0.22)
  const weapon = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.51,
      roughness: 0.33,
    }),
  )
  const flare = new T.Mesh(
    new T.IcosahedronGeometry(0.052),
    new T.MeshBasicMaterial({ color: new T.Color(6, 2.6, 0.58), toneMapped: false }),
  )
  flare.position.set(0, 0.073, 0.24)
  flare.scale.set(0.76, 0.79, 1.95)
  flare.layers.set(1)
  weapon.add(flare)
  weapon.layers.set(1)
  return weapon
}
const point = new T.Vector3(),
  axis = new T.Vector3(),
  bend = new T.Vector3(),
  rest = new T.Vector3()
const rotation = new T.Quaternion(),
  parent = new T.Quaternion(),
  root = new T.Quaternion()

// Solve both wrists against one grip. This runs after gait and spine blending.
function grip(driver, k, target, blend) {
  const side = k === 1 ? 'Left' : 'Right',
    b = driver.b
  const upper = b[side + 'Arm'],
    lower = b[side + 'ForeArm'],
    hand = b[side + 'Hand']
  const a = lower.position.length(),
    l = hand.position.length()
  driver.root.getWorldQuaternion(root)
  driver.root.worldToLocal(upper.getWorldPosition(point))
  axis.copy(target).sub(point)
  const d = T.MathUtils.clamp(axis.length(), 0.12, a + l - 0.001)
  axis.normalize()
  bend.set(k * 0.7, -1, -0.12)
  bend.addScaledVector(axis, -bend.dot(axis)).normalize()
  const x = (a * a + d * d - l * l) / (2 * d),
    y = Math.sqrt(Math.max(0, a * a - x * x))
  function aim(bone, local, u, v) {
    point.copy(axis).multiplyScalar(u).addScaledVector(bend, v).normalize().applyQuaternion(root)
    rotation.setFromUnitVectors(rest.copy(local).normalize(), point)
    bone.parent.getWorldQuaternion(parent)
    bone.quaternion.slerp(rotation.premultiply(parent.invert()), blend)
  }
  aim(upper, lower.position, x, y)
  aim(lower, hand.position, d - x, -y)
  aim(hand, b[side + 'HandMiddle1'].position, 1, 0.08)
}

export class ResponseView {
  constructor(view) {
    const gun = (view.weapon = sidearm())
    view.driver.root.add(gun)
    this.holster = new T.Mesh(
      new RoundedBoxGeometry(0.079, 0.142, 0.098, 2, 0.018),
      new T.MeshStandardMaterial({ color: 0x35261f, roughness: 0.71 }),
    )
    this.holster.layers.set(1)
    this.holster.position.set(-0.204, -0.086, 0)
    view.driver.b.Hips.add(this.holster)
    this.cash = new T.Mesh(
      new RoundedBoxGeometry(0.19, 0.065, 0.126, 1, 0.009),
      new T.MeshStandardMaterial({ color: 0x99b487 }),
    )
    this.cash.layers.set(1)
    this.cash.position.set(-0.057, -0.068, 0.086)
    view.driver.b.RightHand.add(this.cash)
    const variants = [body(0, true, true), body(4, true, true)]
    this.units = Array.from({ length: 6 }, (_, i) => {
      const mesh = character(variants[i % 2])
      mesh.visible = false
      const pistol = gun.clone()
      mesh.add(pistol)
      view.group.add(mesh)
      return { mesh, pistol }
    })
  }
  render(view) {
    const { w, driver, weapon: g } = view,
      t = w.time,
      law = w.wanted
    this.cash.visible = w.collectUntil > t
    const held = w.equipped && w.mode === 'ON_FOOT'
    this.holster.visible = g.visible = w.mode === 'ON_FOOT' && !law.defeat
    g.children[0].visible = held && law.flash > t
    const reload = Math.sin((Math.PI * law.reload) / 1.38)
    const pitch = 0.53 * (1 - driver.aim) + driver.aim * (w.tilt - 0.16) - law.kick * 2.1
    if (held) {
      const z = 0.49 - 0.15 * reload - 0.035 * (1 - driver.aim)
      const y = 1.418 - 0.245 * reload
      g.position.set(-0.043, y - Math.sin(pitch) * z, z * Math.cos(pitch))
      g.rotation.set(pitch - 0.63 * reload, 0, -0.62 * reload)
      const mix = smoothstep(driver.equip, 0.1, 0.93)
      grip(driver, -1, pointTarget.copy(g.position).add(right), mix)
      grip(driver, 1, pointTarget.copy(g.position).add(left).addScaledVector(down, reload), mix)
    } else {
      g.position.set(-0.205, 0.953, -0.036)
      g.rotation.set(Math.PI / 2, 0, 0)
    }
    if (law.surrender && !w.equipped && !w.vehicle) {
      for (const k of [-1, 1]) grip(driver, k, pointTarget.set(0.29 * k, 1.88, 0.18), 1)
    }
    if (law.defeat) {
      const f = smoothstep(2.8 - law.defeat + t, 0, 0.87)
      driver.b.Hips.position.y -= 0.795 * f
      driver.b.Hips.rotation.x -= 1.48 * f
    }
    for (const o of law.officers) {
      const { mesh, pistol } = this.units[o.id]
      mesh.visible = !!o.active && (o.x - w.c.x) ** 2 + (o.s - w.c.s) ** 2 < 100 ** 2
      if (!mesh.visible) continue
      const entry = o.state === 'exit' ? 1 - smoothstep(t - o.since, 0, 0.72) : 0
      place(mesh.position, lerp(o.x, o.car.x, entry * 0.74), o.y, lerp(o.s, o.car.s, entry * 0.74))
      mesh.rotation.y = heading(o.s) + Math.PI - o.yaw
      pose(mesh, {
        time: t + o.id,
        distance: o.distance,
        state: entry ? 'entry' : o.pace ? 'run' : 'idle',
        progress: entry,
      })
      const bones = mesh.skeleton.bones
      pistol.visible = !o.down && o.state === 'engage'
      if (o.down) fallPose(mesh, { age: t - o.since, end: Infinity, hard: true })
      else if (o.fall) fallPose(mesh, o.fall)
      if (pistol.visible) {
        const load = o.reload ? Math.sin((Math.PI * (o.reload - t)) / 1.86) : 0
        for (const j of [8, 14]) {
          bones[j].rotation.set(-1.21 + 0.53 * load, 0, j === 8 ? 0.38 : -0.38, 'ZXY')
          bones[j + 1].rotation.x = -0.6
        }
        pistol.position.set(-0.02, 1.34 - load * 0.23, 0.587)
        pistol.rotation.x = load * 0.85
        pistol.children[0].visible = o.flash > t
      } else if (o.state === 'arrest' && !o.down) {
        bones[8].rotation.x = bones[14].rotation.x = -1.16
      }
    }
  }
}
const pointTarget = new T.Vector3(),
  right = new T.Vector3(-0.027, -0.01, -0.09)
const left = new T.Vector3(0.053, -0.028, -0.05),
  down = new T.Vector3(0.11, -0.21, -0.1)
