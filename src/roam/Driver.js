import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { place, heading } from '../world/Path.js'
import { delta, clamp } from '../city/Network.js'
import { offset } from './Terrain.js'
const { sin, cos, PI } = Math
const { smoothstep, lerp, damp } = T.MathUtils
const V = T.Vector3,
  Q = T.Quaternion
const axis = new V(),
  pole = new V(),
  target = new V(),
  q = new Q(),
  inverse = new Q(),
  turn = new Q()

function localRotation(b, parent, world) {
  b.quaternion.copy(inverse.copy(parent).invert()).multiply(world)
}
// All rest transforms are translations. Solve in character space, then remove
// the parent's rotation once to get each joint's local quaternion.
class Leg {
  constructor(bones, prefix, side) {
    this.side = side
    this.thigh = bones[prefix + 'UpLeg']
    this.shin = bones[prefix + 'Leg']
    this.foot = bones[prefix + 'Foot']
    this.top = this.shin.position.length()
    this.bottom = this.foot.position.length()
    this.a = this.shin.position.clone().normalize()
    this.b = this.foot.position.clone().normalize()
    this.upper = new Q()
    this.lower = new Q()
    this.hip = new V()
    this.y = 0
    this.pitch = 0
    this.roll = 0
  }
  solve(hips, x, y, z, pitch, roll) {
    this.hip.copy(this.thigh.position).applyQuaternion(hips.quaternion).add(hips.position)
    target.set(x, y, z).sub(this.hip)
    const d = clamp(target.length(), 0.14, this.top + this.bottom - 0.0002)
    axis.copy(target).normalize()
    pole.set(0.105 * this.side, 0, 1)
    pole.addScaledVector(axis, -pole.dot(axis)).normalize()
    const along = (this.top ** 2 + d * d - this.bottom ** 2) / (2 * d)
    const up = Math.sqrt(Math.max(0, this.top ** 2 - along ** 2))
    target.copy(axis).multiplyScalar(along).addScaledVector(pole, up).normalize()
    this.upper.setFromUnitVectors(this.a, target)
    target
      .copy(axis)
      .multiplyScalar(d - along)
      .addScaledVector(pole, -up)
      .normalize()
    this.lower.setFromUnitVectors(this.b, target)
    localRotation(this.thigh, hips.quaternion, this.upper)
    localRotation(this.shin, this.upper, this.lower)
    q.setFromEuler(euler.set(pitch, 0.06 * this.side, roll, 'YXZ'))
    localRotation(this.foot, this.lower, q)
  }
}
const euler = new T.Euler()
function shadow() {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){gl_FragColor=vec4(.01,.014,.021,.33*(1.-smoothstep(.01,.48,length(v-.5))));}',
    }),
  )
  mesh.layers.set(1)
  mesh.rotation.x = -PI * 0.5
  return mesh
}
export class Driver {
  static async load() {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/driver.glb')
    return new Driver(gltf.scene)
  }
  constructor(root) {
    this.root = root
    this.b = {}
    this.faces = []
    const shared = []
    root.traverse((m) => {
      if (m.isBone) this.b[m.name] = m
      if (!m.isSkinnedMesh) return
      m.layers.set(1)
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      const match = shared.find((s) =>
        s.boneInverses.every((matrix, i) => matrix.equals(m.skeleton.boneInverses[i])),
      )
      if (match) m.skeleton = match
      else shared.push(m.skeleton)
      if (m.name.startsWith('seated_')) {
        this.seated.push(m)
        m.visible = false
      } else this.details.push(m)
      if (m.name.startsWith('seated_')) m.material = m.material.clone()
      if (!m.name.startsWith('seated_')) {
        m.material.onBeforeCompile = (shader) => {
          shader.uniforms.clearance = this.visibility
          shader.fragmentShader =
            'uniform float clearance;\n' +
            shader.fragmentShader.replace(
              '#include <alphatest_fragment>',
              `#include <alphatest_fragment>
             if(clearance<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))>clearance) discard;`,
            )
        }
      }
      if (m.morphTargetInfluences) this.faces.push(m)
      if (m.name.includes('male_casual')) {
        if (!m.name.startsWith('seated_')) this.jacket = m.material
        if (m.material.normalMap) m.material.normalScale.setScalar(1.18)
        const geo = m.geometry
        geo.computeBoundingBox()
        const box = geo.boundingBox,
          pos = geo.attributes.position
        const mask = new Float32Array(pos.count)
        for (let i = 0; i < pos.count; i++) {
          const f = (pos.getY(i) - box.min.y) / (box.max.y - box.min.y)
          mask[i] = 1 - smoothstep(f, 0.53, 0.595)
        }
        geo.setAttribute('trouser', new T.BufferAttribute(mask, 1))
        m.material.roughness = 0.79
        const original = m.material.onBeforeCompile
        m.material.onBeforeCompile = (shader, renderer) => {
          original.call(m.material, shader, renderer)
          shader.uniforms.trousers = this.trousers
          shader.uniforms.coat = this.coat
          shader.vertexShader =
            'attribute float trouser;varying float pants;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npants=trouser;')
          shader.fragmentShader =
            'uniform vec3 trousers,coat;varying float pants;\n' +
            shader.fragmentShader.replace(
              '#include <map_fragment>',
              '#include <map_fragment>\ndiffuseColor.rgb*=mix(coat,trousers,pants);',
            )
        }
      }
      if (m.name.includes('shoes')) this.shoes = m.material
      // Retain the source face's blink morphs and colour variation. The skin
      // texture also drives fine relief and the specular response at close range.
      if (m.name === 'body') {
        m.material.roughness = 0.69
        m.material.bumpMap = m.material.map
        m.material.bumpScale = 0.0013
        const base = m.material.onBeforeCompile
        m.material.onBeforeCompile = (shader, r) => {
          base(shader, r)
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor-=.19*smoothstep(.19,.63,diffuseColor.r);
            totalEmissiveRadiance+=vec3(.064,.016,.009)*diffuseColor.rgb;`,
          )
        }
      }
      if (m.name.includes('hair')) {
        m.material.alphaTest = 0.3
        m.material.roughness = 0.51
        m.material.alphaToCoverage = true
      }
    })
    this.legs = [new Leg(this.b, 'Left', 1), new Leg(this.b, 'Right', -1)]
    this.shades = new T.Group()
    const lens = new T.MeshStandardMaterial({ color: 0x12161a, roughness: 0.14, metalness: 0.58 })
    for (const k of [-1, 1]) {
      const m = new T.Mesh(new T.SphereGeometry(1, 16, 10), lens)
      m.position.set(k * 0.034, 0.094, 0.106)
      m.scale.set(0.033, 0.022, 0.009)
      m.rotation.y = k * 0.2
      this.shades.add(m)
      const arm = new T.Mesh(new T.BoxGeometry(0.005, 0.005, 0.112), lens)
      arm.position.set(k * 0.068, 0.099, 0.045)
      this.shades.add(arm)
    }
    this.b.Head.add(this.shades)
    this.shadow = shadow()
    this.fingers = []
    for (const side of ['Left', 'Right']) {
      const k = side === 'Left' ? 1 : -1
      const curl = new V(0.845, -0.06 * k, -0.53 * k).normalize()
      for (const name of ['Index', 'Middle', 'Ring', 'Pinky'])
        for (let i = 1; i <= 3; i++)
          this.fingers.push({
            joint: this.b[side + 'Hand' + name + i],
            curl,
            weight: [0, 0.47, 1, 0.54][i],
            right: k < 0,
          })
    }
  }
  trousers = { value: new T.Color() }
  coat = { value: new T.Color() }
  visibility = { value: 1 }
  details = []
  seated = []
  air = 0
  swim = 0
  equip = 0
  aim = 0
  lean = 0
  look = 0
  pose(w, pos, seated, dt) {
    const { walker: m, c, time: t } = w,
      b = this.b
    const afloat = w.mode === 'SWIMMING'
    const inCar = seated === 1 && !w.boat && !w.transition?.boat
    place(this.root.position, pos.x, pos.y, pos.s)
    this.root.rotation.set(
      0,
      heading(pos.s) + PI - pos.yaw,
      -(w.boat?.roll || 0) * (w.boat?.type === 'jet-ski' ? 1.48 : 1.05),
      'YXZ',
    )
    const data = w.panel?.fitting || w.save.data
    this.coat.value.set([0xffffff, 0x72acff, 0xffae56, 0x83c3a2, 0xe75469][data.outfit])
    this.trousers.value.set([0xffffff, 0x617ec4, 0xe0b593, 0x97b59b, 0xac5969][data.trousers || 0])
    this.jacket.color.set(0xffffff).multiplyScalar(1 - 0.46 * clamp(m.wet / 8, 0, 1))
    this.shoes.color.set(data['Leather trainers'] ? 0x673925 : 0xffffff)
    this.shades.visible = !!data['Aviator shades']
    for (const mesh of this.details) mesh.visible = !inCar
    for (const mesh of this.seated) mesh.visible = inCar
    this.air = damp(this.air, !m.grounded && !afloat && !w.transition && !seated ? 1 : 0, 18, dt)
    this.swim = damp(this.swim, afloat ? 1 : 0, 9, dt)
    this.equip = damp(this.equip, +!!w.equipped, 13, dt)
    this.aim = damp(this.aim, +!!w.aim, 15, dt)
    const swim = this.swim,
      air = this.air
    // Use the flight velocity to time the tuck. Reach forward for ground
    // contact before impact even if the landing elevation changes.
    const descent = 1 - smoothstep(m.vy, -5.35, 5.35)
    const tuck = sin(descent * PI)
    const step = 1 - Math.max(swim, seated, air)
    const speed = m.pace || 0
    const walk = m.blend * step,
      jog = smoothstep(speed, 1.92, 3.4),
      sprint = smoothstep(speed, 4.1, 6.85)
    const grasp = 0.32 + 0.49 * jog * walk + 0.57 * seated - 0.21 * swim
    for (const f of this.fingers)
      f.joint.quaternion.setFromAxisAngle(f.curl, f.weight * (grasp + (f.right ? 0.64 * this.equip : 0)))
    const phase = m.phase || 0,
      beat = phase * PI * 2
    const stride = m.stride || 1.35,
      stance = m.stance || 0.55
    const cycle = cos(beat - stance * PI),
      weight = cycle * walk
    const passing = sin(beat - stance * PI) * walk
    const landing = 1 - smoothstep(t - (m.landed ?? -5), 0, 0.24)
    const drop = (0.026 + 0.045 * jog + 0.036 * sprint) * walk + 0.073 * landing * step
    const breathe = sin(t * 1.97) + 0.28 * sin(t * 2.63)
    const reach = w.transition ? sin(PI * seated) : 0
    const height =
      0.986 -
      drop +
      (0.025 + 0.023 * jog) * walk * cos(beat * 2 - stance * PI * 2) -
      0.43 * seated -
      0.061 * air -
      0.195 * reach +
      0.01 * breathe * (1 - walk)
    b.Hips.position.set(0.029 * weight + 0.009 * sin(t * 1.35) * (1 - walk), height, 0.01 - 0.093 * seated)
    b.Hips.rotation.set(0.042 * walk, 0.14 * passing, -0.048 * weight)
    this.lean = damp(this.lean, clamp((m.turn || 0) * speed * 0.008, -0.24, 0.24) * step, 9, dt)
    this.look = damp(
      this.look,
      clamp(delta(pos.yaw - w.orbit), -0.8, 0.8) * (1 - 0.85 * walk) * (1 - seated),
      6,
      dt,
    )
    b.Spine.rotation.set(
      0.03 * walk + 0.085 * jog * walk + (0.1 + 0.24 * tuck) * air + 0.39 * reach + 0.25 * swim,
      -0.16 * passing,
      this.lean + 0.03 * weight,
    )
    b.Spine1.rotation.set(
      0.008 * breathe + 0.08 * sprint * walk + 0.34 * swim + 0.22 * reach,
      -0.107 * passing,
      0.023 * weight,
    )
    b.Spine2.rotation.set(
      0.01 * breathe + 0.075 * seated + 0.15 * swim,
      -0.058 * passing + 0.12 * this.look,
      0.008 * sin(t * 1.49),
    )
    const aimPitch = this.aim * ((w.tilt ?? 0.16) - 0.16)
    b.Spine2.rotation.x += 0.34 * aimPitch
    b.Spine2.rotation.y += 0.17 * this.aim
    b.Neck.rotation.set(
      -0.08 * jog * walk - 0.19 * swim + 0.21 * aimPitch,
      this.look * 0.19 - 0.15 * this.aim,
      0,
    )
    b.Head.rotation.set(
      -0.045 * walk - 0.26 * swim + 0.017 * breathe + 0.37 * aimPitch,
      this.look * 0.59 + 0.04 * sin(0.79 * t),
      -0.46 * this.lean,
    )
    const blink = Math.max(0, 1 - Math.abs(((t + 0.19 * sin(t * 0.92)) % 3.89) - 0.14) / 0.095)
    for (const m of this.faces) m.morphTargetInfluences[0] = m.morphTargetInfluences[1] = blink
    this.shadow.visible = !w.transition && !seated && !afloat
    const ground = w.land.getRoadHeight(pos.x, -pos.s)
    if (this.shadow.visible) {
      place(this.shadow.position, pos.x, ground + 0.026, pos.s)
      const size = 1 + clamp(pos.y - ground, 0, 1) * 0.45
      const nx = ground - w.land.getRoadHeight(pos.x + 0.25, -pos.s)
      const nz = ground - w.land.getRoadHeight(pos.x, -pos.s + 0.25)
      this.shadow.rotation.set(-PI / 2 - Math.atan(nz * 4), heading(pos.s), -Math.atan(nx * 4), 'YZX')
      this.shadow.scale.set(0.86 * size, 1.03 * size, 1)
    }
    const pivot = Math.min(1, Math.abs(m.turn || 0) * 0.25) * (1 - walk) * step
    this.pivotPhase = ((this.pivotPhase || 0) + dt * Math.abs(m.turn || 0) * 2.8) % (2 * PI)
    const travel = delta(
      (Math.abs(c.vx) + Math.abs(c.vs) > 0.035 ? Math.atan2(c.vx, c.vs) : (m.direction ?? pos.yaw)) - pos.yaw,
    )
    const transition = w.transition
    const open = transition?.v ? Math.sin((PI * transition.elapsed) / transition.duration) : 0
    for (const leg of this.legs) {
      const k = leg.side
      const u = (phase + (k > 0 ? 0 : 0.5)) % 1
      const f = clamp((u - stance) / (1 - stance), 0, 1)
      const swing = sin(PI * f)
      const reach = (u <= stance ? stance * 0.5 - u : -stance * 0.5 * cos(PI * f)) * stride * walk
      const lift = swing * (0.112 + 0.16 * jog + 0.12 * sprint) * walk
      let x = k * (0.106 - 0.037 * walk) - sin(travel) * reach
      let z = cos(travel) * reach + 0.013
      // A planted sole stays in world space while the pelvis turns over it.
      // Release at toe-off, at a sharp pivot or when a warp invalidates the step.
      if (u < stance && walk > 0.82 && Math.abs(m.turn) < 2.6) {
        if (leg.lock && u >= leg.previous) {
          const dx = leg.lock.x - pos.x,
            ds = leg.lock.s - pos.s
          const px = -dx * cos(pos.yaw) + ds * sin(pos.yaw)
          const pz = dx * sin(pos.yaw) + ds * cos(pos.yaw)
          if (Math.hypot(px - x, pz - z) < 0.13) {
            const release = smoothstep(u / stance, 0.8, 1)
            x = lerp(px, x, release)
            z = lerp(pz, z, release)
          } else leg.lock = null
        } else leg.lock = offset(pos, -x, z)
      } else leg.lock = null
      leg.previous = u
      const pt = offset(pos, -x, z)
      const floor = w.land.getRoadHeight(pt.x, -pt.s)
      const rise = clamp(floor - pos.y, -0.16, 0.21) * step
      leg.y = damp(leg.y, rise, 32, dt)
      const toe = offset({ ...pt, yaw: pos.yaw }, 0, 0.15)
      leg.pitch = damp(
        leg.pitch,
        clamp((floor - w.land.getRoadHeight(toe.x, -toe.s)) / 0.15, -0.26, 0.26),
        17,
        dt,
      )
      const toeOff = sin(PI * Math.sqrt(f)) * walk
      let y = 0.088 + leg.y + lift + 0.075 * toeOff
      y += 0.067 * pivot * Math.max(0, k * sin(this.pivotPhase))
      z += 0.081 * pivot * k * cos(this.pivotPhase) * Math.sign(m.turn || 0)
      if (open) {
        // Bring the inside knee over the sill before drawing in the trailing leg.
        const inside = transition.side === k
        const cross = smoothstep(seated, inside ? 0 : 0.38, inside ? 0.62 : 1)
        x += transition.side * (seated - cross) * 0.39
        y += 0.14 * Math.sin(cross * PI)
      }
      z =
        lerp(z, 0.44, seated) +
        air * (k * (0.26 - 0.16 * descent) - 0.14 + 0.21 * descent) -
        swim * (0.46 + 0.18 * sin(beat * 2) * k)
      y =
        lerp(y, 0.198, seated) +
        (0.029 + 0.095 * (1 - descent) + 0.18 * tuck + k * (0.064 * tuck + 0.023)) * air +
        0.29 * swim
      const lateral = offset({ ...pt, yaw: pos.yaw }, 0.07, 0)
      leg.roll = damp(
        leg.roll,
        clamp((floor - w.land.getRoadHeight(lateral.x, -lateral.s)) / 0.07, -0.25, 0.25),
        16,
        dt,
      )
      leg.solve(
        b.Hips,
        x,
        y,
        z,
        leg.pitch * step +
          toeOff * (0.43 + 0.57 * jog) +
          0.32 * seated +
          (0.64 - 0.5 * descent) * air +
          0.66 * swim,
        leg.roll * step,
      )
      this.arm(k, -k * passing, walk, jog, air, seated, swim, w, descent)
    }
  }
  arm(k, swing, walk, jog, air, seat, swim, w, descent) {
    const side = k > 0 ? 'Left' : 'Right'
    const upper = this.b[side + 'Arm'],
      lower = this.b[side + 'ForeArm'],
      hand = this.b[side + 'Hand']
    const aim = k < 0 ? this.equip : 0,
      raise = aim * (0.48 + 0.52 * this.aim)
    const a0 = w.transition
    const collect = w.collectUntil > w.time ? 0.84 + 0.32 * sin(12 * w.time + k) : 0
    const door = a0?.v && a0.side === k ? Math.sin((PI * a0.elapsed) / a0.duration) : 0
    const steer = seat * (w.c.wheelAngle || 0) * k
    const wave = w.time * 4 + k * PI * 0.5
    const a =
      -(0.43 + 0.45 * jog) * swing -
      0.13 * walk * jog +
      0.055 * sin(w.time * 1.91 + k) +
      seat * 0.79 +
      steer * 0.25 +
      collect +
      door * 0.68 +
      raise * 1.39 +
      air * (0.34 - 0.7 * descent - k * (0.62 - 0.51 * descent)) +
      swim * (1.5 + 1.45 * cos(wave))
    const spread =
      0.22 + door * 0.34 + 0.08 * walk + (0.18 + 0.38 * descent) * air + swim * (0.6 + 0.36 * sin(wave))
    const elbow =
      0.19 +
      0.13 * walk +
      0.96 * jog * walk +
      0.58 * seat +
      air * (0.58 - 0.29 * descent) +
      (w.wanted.reload ? 0.88 * aim : 0)
    this.b[side + 'Shoulder'].rotation.x = 0.052 * swing
    // Remove the authored A-pose and bent forearm before applying gait angles.
    q.setFromUnitVectors(axis.copy(lower.position).normalize(), target.set(0, -1, 0))
    turn.setFromEuler(euler.set(-a, 0, k * spread, 'ZXY'))
    upper.quaternion.copy(turn).multiply(q)
    q.setFromUnitVectors(axis.copy(hand.position).normalize(), target.set(0, -1, 0))
    turn.setFromEuler(euler.set(-a - elbow, -0.18 * k, 0.045 * k, 'YXZ')).multiply(q)
    localRotation(lower, upper.quaternion, turn)
    hand.rotation.set(0.022 + 0.12 * jog * walk, 0.04 * k, -0.06 * k)
  }
}
