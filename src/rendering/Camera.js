import * as T from 'three'
import { disaster as D, bridge, chase as K } from '../config.js'
const { damp, clamp, lerp } = T.MathUtils
export class Rig {
  mode = 0
  yaw = 0
  lag = 0
  side = 0
  lift = 0
  fov = K.baseFOV
  target = new T.Vector3()
  constructor(camera, road) {
    this.cam = camera
    this.road = road
  }
  switch() {
    this.mode = (this.mode + 1) % 3
  }
  intro(car) {
    const cam = this.cam
    const narrow = cam.aspect < 1.2
    const a = narrow ? 0.74 : 0.54
    const radius = narrow ? Math.max(6.9, 3.5 / cam.aspect) : 7.2
    cam.position.set(car.x - Math.sin(a) * radius, car.y + 1.36, -car.s + Math.cos(a) * radius)
    const pan = narrow ? a : 0.344
    this.target.set(
      cam.position.x + Math.sin(pan) * 10,
      car.y + (narrow ? 1.7 : 1.26),
      cam.position.z - Math.cos(pan) * 10,
    )
    cam.lookAt(this.target)
    const horizontalFit = 2 * Math.atan((Math.tan(T.MathUtils.degToRad(21.5)) * 1.7778) / cam.aspect)
    cam.fov = narrow
      ? Math.min(89, 67 / cam.aspect)
      : T.MathUtils.clamp(T.MathUtils.radToDeg(horizontalFit), 38, 61)
    cam.updateProjectionMatrix()
  }
  update(c, dt) {
    const cam = this.cam
    const speed = clamp(Math.abs(c.speed) / 86, 0, 1)
    const acc = clamp(c.ax / 10, -1.25, 1)
    this.yaw = damp(this.yaw, clamp(c.yaw * 0.65 - c.slip * 0.32, -0.32, 0.32), K.rotationDamping, dt)
    this.lag = damp(this.lag, acc * K.accelerationLag, K.positionDamping, dt)
    this.side = damp(this.side, c.steer * K.steeringOffset + c.slip * 0.85, 8, dt)
    const road = this.road.elevation(c.s)
    this.lift = damp(this.lift, c.y - road, 11, dt)
    this.fov = damp(this.fov, lerp(K.baseFOV, K.maximumFOV, speed ** 1.32), 3.9, dt)
    const vibration = c.impact * Math.sin(performance.now() * 0.084)
    const low = this.mode === 1,
      hood = this.mode === 2
    const pitch = this.road.elevation(c.s + 4) - road
    const distance = hood ? -0.49 : (low ? 5.36 : K.followDistance) + this.lag - 0.52 * speed
    const height = hood ? 1.09 : low ? 1.24 : K.followHeight
    const a = hood ? c.yaw : this.yaw
    const x = c.x - Math.sin(a) * distance - (hood ? 0 : this.side)
    const z = -c.s + Math.cos(a) * distance
    const center = this.road.centerX(-z)
    cam.position.set(
      clamp(x, center - bridge.edge + 0.35, center + bridge.edge - 0.35),
      Math.max(
        this.road.elevation(-z) + 0.57,
        road + height + this.lift + vibration * 0.045 - distance * pitch * 0.25,
      ),
      z,
    )
    const ahead = K.lookAhead
    this.target.set(
      c.x + Math.sin(a) * ahead + (hood ? 0 : this.side * 0.78),
      road + (hood ? 0.63 : low ? 0.72 : 0.88) + pitch * ahead * 0.25 + this.lift * 0.56 + vibration * 0.026,
      -c.s - ahead * Math.cos(a),
    )
    cam.lookAt(this.target)
    const fit = T.MathUtils.clamp(1.7778 / cam.aspect, 0.87, 1.53)
    cam.fov =
      T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(this.fov / 2)) * fit)) +
      (hood ? 12 : low ? 6 : 0)
    cam.updateProjectionMatrix()
  }
  disaster(c, d, reduced) {
    const cam = this.cam
    const { smoothstep } = T.MathUtils
    // Crane out over the shipping channel while keeping the car and lane
    // vanishing point in the same field of view. No input is intercepted.
    const anticipation = d.horns ? smoothstep(d.clock - d.firstHorn, 0, 2.25) : 0
    const distance = D.supports[1] - c.s
    const pan =
      anticipation *
      smoothstep(c.s, 620, 846) *
      (1 - smoothstep(d.time, 1, 3.5)) *
      smoothstep(distance, 14, 85)
    if (pan > 0 && this.mode !== 2) {
      cam.position.x = lerp(cam.position.x, 18.6 + c.x * 0.25, pan)
      cam.position.y = lerp(cam.position.y, c.y + 16.7, pan)
      cam.position.z = lerp(cam.position.z, -c.s + 25.6, pan)
      this.target.set(c.x + 12.4, c.y + 2, -c.s - 15)
      this.target.x = lerp(c.x, this.target.x, pan)
      this.target.y = lerp(c.y + 0.9, this.target.y, pan)
      this.target.z = lerp(-c.s - 8.5, this.target.z, pan)
      cam.lookAt(this.target)
      cam.fov = lerp(cam.fov, cam.aspect > 1.4 ? 51 : 68, pan)
      cam.updateProjectionMatrix()
    }
    if (!d.active) return
    const t = d.time
    if (d.sinking) {
      cam.position.set(c.x - 5, 6.3, -c.s + 12)
      cam.lookAt(c.x, 1.5, -c.s)
    } else if (c.y < this.road.elevation(c.s) - 2) {
      const fall = smoothstep(this.road.elevation(c.s) - c.y, 2, 10)
      cam.position.y = lerp(cam.position.y, c.y + 5.2, fall)
      cam.position.z += 4.2 * fall
      cam.lookAt(c.x, c.y + 1, -c.s - 4)
    }
    const shock = d.structure.shockTime < 0 ? -1 : t - d.structure.shockTime
    const intensity = reduced ? 0.12 : 1
    const echo = shock < 0 || shock > D.secondaryShake ? 0 : Math.exp(-shock * D.vibrationDecay * 0.58)
    const hit = t > D.shakeDuration ? 0 : Math.exp(-t * D.vibrationDecay)
    const rumble = 1 - smoothstep(d.distanceToCollapse, 0, 170)
    const pulse = intensity * (0.53 * hit + 0.93 * echo + 0.31 * rumble)
    cam.position.x += 0.09 * pulse * Math.cos(44 * t)
    cam.position.y += D.maximumVerticalOffset * pulse * Math.sin(32 * t)
    cam.rotateZ(pulse * T.MathUtils.degToRad(D.maximumCameraRoll) * Math.sin(18 * t))
    if (this.mode !== 2 && !d.won && c.y > this.road.elevation(c.s) - 1.25) {
      let view = 0
      for (const gap of d.structure.partial) {
        const offset = c.s - gap.s
        view = Math.max(view, smoothstep(offset, -140, -18) * (1 - smoothstep(offset, 24, gap.length + 48)))
      }
      view = Math.max(view, smoothstep(c.s, 2700, 2800) * (1 - smoothstep(c.s, 2830, 2930)))
      if (view > 0) {
        cam.position.y += 2.25 * view
        cam.position.z += 3.32 * view
        cam.lookAt(this.target)
      }
    }
    if (d.won) {
      const k = smoothstep(d.coast, 0, 2.37)
      const a = 2.68 * k
      const r = 6.6 + 16.7 * k
      cam.position.set(c.x - Math.sin(a) * r, c.y + 2.25 + k * 14, -c.s + Math.cos(a) * r)
      cam.lookAt(c.x + 3 * k, c.y + 1, -c.s - Math.cos(a) * 9)
    }
  }
  reset() {
    this.yaw = this.lag = this.side = this.lift = 0
    this.fov = K.baseFOV
  }
}
