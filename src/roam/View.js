import * as T from 'three'
import { place, heading } from '../world/Path.js'
import { pose } from '../city/Humanoid.js'
import { overlaps } from './Motion.js'
import { vehicleAnchors, models } from '../vehicle/FleetModels.js'
import { waterHeight } from '../city/Marina.js'
import { delta, clamp } from '../city/Network.js'
import { seatPoint } from './Access.js'
import { distance, offset } from './Terrain.js'

const { lerp, damp, smoothstep } = T.MathUtils
function box(parent, x, y, z, width, height, depth, color) {
  const m = new T.Mesh(new T.BoxGeometry(width, height, depth), new T.MeshStandardMaterial({ color }))
  m.position.set(x, y, z)
  m.layers.set(1)
  parent.add(m)
  return m
}
export function actor(mesh, pos, state, t, opts = {}) {
  mesh.visible = true
  place(mesh.position, pos.x, pos.y, pos.s)
  mesh.rotation.set(0, heading(pos.s) + Math.PI - pos.yaw, 0, 'YXZ')
  pose(mesh, { state, time: t, ...opts })
}
function blockedView(w, cars, x, s, y) {
  for (const v of cars) {
    if (v.active === false || Math.abs(v.x - x) > 6 || Math.abs(v.s - s) > 6 || !overlaps(v, x, s, 0.16))
      continue
    if ((v.y ?? w.land.getRoadHeight(v.x, -v.s)) + (models[v.model]?.[2] ?? 1.22) > y - 0.18) return true
  }
  return false
}
export class View {
  group = new T.Group()

  door = new T.Group()
  target = new T.Vector3()
  eye = new T.Vector3()
  arm = 6
  constructor(w, model, renderer, driver) {
    this.driver = driver
    this.person = driver.root
    this.w = w
    w.view = this
    this.model = model
    this.cam = renderer.camera
    this.group.add(this.person, this.door, driver.shadow)
    this.group.visible = false
    renderer.scene.add(this.group)

    this.panel = box(this.door, 0, 0.04, 0.67, 0.065, 0.58, 1.34, 0xde1929)
    box(this.door, 0, 0.275, 1.04, 0.088, 0.05, 0.22, 0x363638)
    box(this.door, 0, 0.36, 0.67, 0.064, 0.035, 1.34, 0x20282e)
    this.tool = box(driver.b.RightHand, 0, -0.115, 0.045, 0.086, 0.33, 0.095, 0x284354)
    box(this.tool, 0, -0.12, 0, 0.096, 0.045, 0.106, 0x42efee)
    const canvas = renderer.gl.domElement
    const enabled = () => w.active && w.game.phase === 'driving' && !w.panel?.open
    canvas.addEventListener('mousemove', (e) => {
      if (!enabled() || (!document.pointerLockElement && !e.buttons)) return
      w.orbit += e.movementX * 0.004
      w.tilt = clamp(w.tilt + e.movementY * 0.003, -0.11, 0.83)
      w.manual = w.time + 2.1
    })
    canvas.addEventListener('contextmenu', (e) => {
      if (enabled()) e.preventDefault()
    })
    canvas.addEventListener('mousedown', (e) => {
      if (!enabled()) return
      if (!document.pointerLockElement) canvas.requestPointerLock?.()?.catch(() => {})
      if (w.equipped && w.mode === 'ON_FOOT') {
        if (e.button === 2) w.aim = true
        if (e.button === 0) w.wanted?.fire()
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) w.aim = false
    })
    w.game.addEventListener('phase', () => {
      if (w.game.phase !== 'driving') {
        document.exitPointerLock?.()
        w.aim = false
      }
    })
  }
  reset() {
    this.group.visible = false
    this.model.door()
    this.model.root.visible = true
    this.model.materials.paint.color.set(0xdb0617)
    this.model.materials.paint.roughness = 0.222
    this.model.materials.glass.opacity = 0.84
    this.model.rig.rim.color.set(0x787978)
    document.exitPointerLock?.()
  }
  render(c, dt) {
    const w = this.w,
      t = w.time,
      a = w.transition,
      walker = w.walker
    if (w.panel.open) w.panel.age += dt
    this.group.visible = true
    const v = w.aurex
    this.model.root.visible = distance(c, v) < 143
    const mods = v.mods || {}
    this.model.materials.paint.color.set(mods.paint ?? 0xdb0617)
    this.model.rig.rim.color.set(mods.wheels ? 0xcfa861 : 0x787978)
    this.model.materials.paint.roughness = mods.matte ? 0.79 : 0.22
    this.model.materials.glass.opacity = mods.tint ? 0.82 : 0.43
    if (this.model.root.visible)
      this.model.update(
        w.vehicle === v
          ? c
          : { ...c, ...v, brake: 0, eBrake: 0, wheelAngle: 0, speed: 0, wheels: [v.y, v.y, v.y, v.y] },
        w.d,
      )
    this.door.visible = false
    let sit = 0,
      angle = 0
    this.tool.visible = !!w.equipped
    let pos = c
    if (a) {
      const { point, exit, v, boat, start } = a
      const u = a.elapsed / a.duration
      const f = exit ? 1 - u : u
      const seated = smoothstep(f, 0.27, 0.82)
      const from = exit ? point : start
      const approach = smoothstep(f, 0, 0.27)
      const seat = v ? seatPoint(v) : this.rider(boat)
      const outside = boat && !exit ? start : point
      const recess = v ? 0.32 * Math.sin(approach * Math.PI * 0.5) * (1 - seated) : 0
      const sill = v ? offset({ ...outside, yaw: v.yaw }, a.side * recess * 0.28, -recess) : outside
      const y = Math.max(
        w.land.getRoadHeight(outside.x, -outside.s),
        waterHeight(outside.x, outside.s, t) - 1.3,
      )
      pos = {
        x: lerp(lerp(from.x, sill.x, approach), seat.x, seated),
        s: lerp(lerp(from.s, sill.s, approach), seat.s, seated),
        y: lerp(y, seat.y, seated) + 0.12 * Math.sin(seated * Math.PI),
        yaw:
          seat.yaw +
          delta(start.yaw - seat.yaw) * (1 - approach) -
          (a.side || 0) * 1.2 * (1 - seated) * approach,
      }
      sit = seated
      if (v) {
        const hinge = vehicleAnchors(v.model).doors[+(a.side > 0)].hinge
        const p = offset(v, hinge[0], -hinge[2])
        const open = a.side * 1.23 * smoothstep(f, 0.07, 0.33) * (1 - smoothstep(f, 0.78, 1))
        if (v === w.aurex) angle = open
        else this.door.visible = true
        place(this.door.position, p.x, v.y + hinge[1], p.s)
        this.panel.material.color.set(v.mods?.paint ?? (v === w.aurex ? 0xdb0617 : 0x59697b))
        this.door.rotation.y = heading(p.s) - v.yaw + open
      }
    } else if (w.vehicle || w.boat) {
      const seat = w.boat ? this.rider(w.boat) : seatPoint(w.vehicle)
      pos = seat
      sit = 1
    }
    this.model.door(angle)
    this.driver.pose(w, pos, sit, dt || 1 / 60)
    // Blend to the chassis as the driver takes their seat. Keep the same
    // focus through the last frame of a door or boarding animation.
    const mount = a?.v || a?.boat
    let focus = c
    if (mount) {
      const y = a.boat && !a.boat.controlled ? waterHeight(mount.x, mount.s, t) : mount.y
      focus = { x: lerp(pos.x, mount.x, sit), s: lerp(pos.s, mount.s, sit), y: lerp(pos.y, y, sit) }
    }
    this.camera(focus, dt || 1 / 60, sit)
    w.missions?.draw()
    this.effects?.draw(w)
  }
  rider(b) {
    const ski = b.type === 'jet-ski'
    return {
      ...offset({ ...b, yaw: b.yaw || 0 }, 0, ski ? -0.21 : -2.1),
      yaw: b.yaw || 0,
      y: (b.controlled ? b.y : waterHeight(b.x, b.s, this.w.time)) + (ski ? 0.04 : 0.59),
    }
  }
  camera(pos, dt, sit) {
    const w = this.w,
      cam = this.cam
    const preview = w.panel?.preview
    const vehicle = !!w.vehicle || !!w.boat
    const scenic = w.scenic > w.time
    if (preview) pos = preview
    const yaw = preview ? preview.yaw + 2.45 + 0.18 * Math.sin(w.time) : scenic ? w.time * 0.34 : w.orbit
    const tilt = preview ? 0.22 : scenic ? 0.28 : w.tilt - (w.wanted?.kick || 0)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const height = preview ? 0.76 : scenic ? 2.6 : lerp(1.28 + 0.38 * this.driver.swim, 1.15, sit)
    const base = pos.y + height
    const ride = (w.boat ?? w.transition?.boat)?.type === 'speedboat' ? 11 : 7.45
    const range = preview ? 5.4 : scenic ? 13 : lerp(3.5 - this.driver.aim * 1.75, ride, sit)
    let reach = range
    const side = preview ? 1.2 : 0.47 * this.driver.aim
    const foot = !vehicle && !w.transition && !preview
    for (let u = 0.24; u < range; u += 0.2) {
      const x = pos.x - u * sin + cos * side,
        s = pos.s - u * cos - sin * side
      const y = base + Math.tan(tilt) * u + 0.12

      if (
        !preview &&
        (w.land.grid.hit(x, s, 0.18, true) ||
          (foot && (blockedView(w, w.cars, x, s, y) || blockedView(w, w.p.fleet.cars, x, s, y))))
      ) {
        reach = Math.max(0.36, u - 0.2)
        break
      }
    }
    if (cam.position.distanceTo(this.eye) > 20) this.arm = reach
    this.arm = Math.min(reach, damp(this.arm, reach, 6, dt))
    this.person.visible = !foot || this.arm > 0.63
    const x = pos.x - sin * this.arm + cos * side,
      s = pos.s - cos * this.arm - sin * side
    const y = Math.max(
      w.land.getRoadHeight(x, -s) + 0.32,
      waterHeight(x, s, w.time) + 0.21,
      base + Math.tan(tilt) * this.arm + lerp(0.12, 0.56, sit),
    )
    place(this.eye, x, Math.min(y, base + (w.inside ? 1.45 : 12)), s)
    const ahead = 2.15 * sit
    place(this.target, pos.x + sin * ahead + cos * side, base, pos.s + cos * ahead - sin * side)
    if (cam.position.distanceTo(this.eye) > 12 || reach < range) cam.position.copy(this.eye)
    else cam.position.lerp(this.eye, 1 - Math.exp(-dt * 21))
    cam.lookAt(this.target)
    cam.fov = damp(cam.fov, w.aim ? 44 : preview ? 50 : lerp(56, 61, sit), 10, dt)
    cam.updateProjectionMatrix()
  }
}
