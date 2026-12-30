import * as T from 'three'
import { bridge, chase as K } from '../config.js'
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
  reset() {
    this.yaw = this.lag = this.side = this.lift = 0
    this.fov = K.baseFOV
  }
}
