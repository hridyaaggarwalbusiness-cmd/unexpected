import * as T from 'three'
import { coachwork } from './Coachwork.js'
import { Pool } from '../disaster/Pool.js'
function markings() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const g = canvas.getContext('2d')
  g.fillStyle = '#e6edef'
  g.fillRect(0, 0, 1024, 256)
  g.fillStyle = '#132640'
  g.fillRect(0, 201, 1024, 44)
  g.fillStyle = '#dbab52'
  g.fillRect(0, 196, 1024, 8)
  g.beginPath()
  g.moveTo(36, 44)
  g.lineTo(115, 22)
  g.lineTo(193, 44)
  g.quadraticCurveTo(185, 156, 115, 184)
  g.quadraticCurveTo(36, 156, 36, 44)
  g.fill()
  g.strokeStyle = '#1b3654'
  g.lineWidth = 9
  g.stroke()
  g.fillStyle = '#19385a'
  g.font = 'bold 104px sans-serif'
  g.fillText('★', 71, 137)
  g.font = 'italic 1000 157px sans-serif'
  g.fillText('POLICE', 226, 169, 740)
  g.font = 'bold 32px sans-serif'
  g.fillStyle = '#f4e9cc'
  g.fillText('P O R T    A Z U R E      /      T R A F F I C    D I V I S I O N', 234, 236)
  g.fillStyle = '#172333'
  g.fillRect(553, 2, 5, 254)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, metalness: 0.24, roughness: 0.33 })
}

// Blender kit, metres, right handed with local -Z forward.
export const models = {
  sport: [2.32, 0.96, 1.31, 1.43, 0.346],
  sedan: [2.32, 0.96, 1.46, 1.43, 0.346],
  hatch: [1.99, 0.91, 1.49, 1.26, 0.33],
  suv: [2.45, 1, 1.79, 1.48, 0.381],
  van: [2.56, 1.04, 2.46, 1.57, 0.397],
  truck: [2.48, 1.19, 3.13, 1.53, 0.47],
  bus: [4.6, 1.18, 3.21, 2.92, 0.46],
  police: [2.41, 0.99, 1.48, 1.47, 0.36],
  interceptor: [2.42, 0.99, 1.36, 1.51, 0.35],
  patrolSUV: [2.48, 1, 1.79, 1.49, 0.39],
}
// Metres in the car root frame. Door hinge yaw is applied around local Y.
// Entry faces the sill. Seat positions are hip centres, not floor contacts.
export function vehicleAnchors(name) {
  const [, w, h, ax] = name === 'aurex' ? [2.32, 1, 1.22, 1.4] : models[name]
  const commercial = h > 2
  const z = commercial ? -ax + 0.31 : 0.13
  const hip = commercial ? (name === 'van' ? 0.89 : 1.12) : h * 0.31
  const doors = [-1, 1].map((side) => ({
    side,
    hinge: [side * w, hip, z - 0.84],
    entry: [side * (w + 0.72), 0, z],
    yaw: (-side * Math.PI) / 2,
    seat: [side * 0.407, hip, z],
  }))
  return { doors, driver: doors[0].seat, recovery: [0, 0, (models[name]?.[0] ?? 2.32) + 1] }
}
const white = 0xffffff
function dent(body, l, front) {
  const g = body.clone(),
    a = g.attributes.position
  const sign = front ? -1 : 1
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i)
    const k = T.MathUtils.smoothstep(z * sign, l - 1.19, l)
    a.setXYZ(
      i,
      x * (1 - 0.086 * k),
      y + k * (0.079 + 0.12 * Math.sin(z * 18 + 4 * x)),
      z - sign * k * (0.36 + 0.12 * x),
    )
  }
  g.computeVertexNormals()
  return g
}
export class FleetModels {
  pools = {}
  local = new T.Object3D()
  color = new T.Color()
  constructor(parent, kit, names = Object.keys(models)) {
    const coat = new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.275,
      metalness: 0.49,
      clearcoat: 0.87,
      clearcoatRoughness: 0.19,
      side: T.DoubleSide,
    })
    const glass = new T.MeshStandardMaterial({
      vertexColors: true,
      color: 0x67889d,
      metalness: 0.44,
      roughness: 0.15,
      transparent: true,
      opacity: 0.81,
      depthWrite: false,
      side: T.DoubleSide,
    })
    glass.forceSinglePass = true
    glass.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float edge = pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
        diffuseColor.a = mix(.61,.98,edge);
        outgoingLight += edge*.075;
        #include <opaque_fragment>`,
      )
    }
    const trim = new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.38,
      roughness: 0.39,
      side: T.DoubleSide,
    })
    const matte = coat.clone()
    matte.clearcoat = 0
    matte.roughness = 0.83
    const rubber = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
    // Fade clipped foreground surfaces without making every instance
    // transparent or changing sorting and depth for distant traffic.
    for (const m of [coat, matte, trim, rubber, glass]) {
      const base = m.onBeforeCompile
      m.onBeforeCompile = (shader, r) => {
        base.call(m, shader, r)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          if(vViewPosition.z<.85 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))>
            smoothstep(.21,.85,length(vViewPosition)))discard;`,
        )
      }
    }
    const add = (key, g, m, n = 24) => {
      const b = (this.pools[key] = new Pool(parent, g, m, n))
      b.castShadow = m === coat || m === rubber || m === matte
      b.receiveShadow = true
    }
    for (const name of names) {
      const base = kit.model[name]
      add(name, base, coat)
      add(name + 'Finish', coachwork(name, models[name]), trim, 12)
      if (['hatch', 'sedan', 'suv', 'sport'].includes(name)) add(name + 'Matte', base, matte, 5)
      for (const part of ['Glass', 'Trim', 'Detail', 'Mirrors', 'Bumpers', 'Far'])
        add(name + part, kit.model[name + part], part === 'Glass' ? glass : trim)
      if (names.length > 2)
        for (const end of ['front', 'rear']) {
          add(name + end, dent(base, models[name][0], end === 'front'), coat, 10)
          add(name + end + 'Trim', dent(kit.model[name + 'Trim'], models[name][0], end === 'front'), trim, 10)
        }
    }
    for (const key of ['rubber', 'alloy', 'wheel'])
      add(key, kit.model[key], key === 'rubber' ? rubber : trim, 160)
    add('shield', new T.PlaneGeometry(), markings(), 40)
    this.batches = Object.values(this.pools)
  }
  begin() {
    for (const b of this.batches) b.count = 0
  }
  end() {
    for (const b of this.batches) b.flush()
  }
  part(key, x = 0, y = 0, z = 0, tint = white, size = 1, yaw = 0, pitch = 0) {
    const pool = this.pools[key],
      o = this.local
    if (pool.count === pool.instanceMatrix.count) return
    o.position.set(x, y, z)
    o.rotation.set(pitch, yaw, 0, 'YXZ')
    o.scale.setScalar(size)
    if (key === 'shield') o.scale.set(1.952, 0.48, 1)
    o.updateMatrix()
    pool.setMatrixAt(pool.count, o.matrix.premultiply(this.pose))
    pool.setColorAt(pool.count++, this.color.set(tint))
  }
  draw(pose, v, name, col, cam, force = false) {
    this.pose = pose.matrix
    const [l, w, h, ax, r] = models[name]
    const distance = Math.max(0.1, pose.position.distanceTo(cam.position))
    const size = (l * cam.projectionMatrix.elements[5]) / distance
    const bias = v.parked && !v.display ? 1.34 : 1
    const level = (v.lod =
      force || size / bias > (v.lod === 2 ? 0.108 : 0.146)
        ? 2
        : size / bias > (v.lod === 1 ? 0.032 : 0.043)
          ? 1
          : 0)
    if (!level) {
      this.part(name + 'Far', 0, 0, 0, col)
      return
    }
    const damaged = v.damage > 0.55 && v.crush && this.pools[name + v.crush]
    this.part(damaged ? name + v.crush : v.mods?.matte ? name + 'Matte' : name, 0, 0, 0, col)
    this.part(name + 'Glass', 0, 0, 0, v.mods?.tint ? 0x323849 : white)
    this.part((damaged ? name + v.crush : name) + 'Trim')
    if (level === 2) {
      if (!damaged && distance < 31) this.part(name + 'Finish')
      this.part(name + 'Detail')
      if (!damaged) this.part(name + 'Mirrors', 0, 0, 0, col)
    }
    if (!damaged) this.part(name + 'Bumpers', 0, 0, 0, col)
    for (const side of [-1, 1]) {
      if (v.police) this.part('shield', side * (w + 0.026), 0.605, 0, white, 1, (side * Math.PI) / 2)
      for (const end of [-1, 1]) {
        const steer = end < 0 ? -(v.steer || 0) : 0
        const drop =
          v.lift > 0.08
            ? -0.086
            : Math.min(
                0.087,
                Math.max(-0.087, (v.compression || 0) - side * (v.roll || 0) * w + end * (v.pitch || 0) * ax),
              )
        const x = side * (w - 0.106),
          z = end * ax
        this.part(level === 2 ? 'rubber' : 'wheel', x, r + drop, z, white, r / 0.35, steer, -(v.spin || 0))
        if (level === 2)
          this.part(
            'alloy',
            x,
            r + drop,
            z,
            v.mods?.wheels ? 0xd0aa66 : white,
            r / 0.35,
            steer,
            -(v.spin || 0),
          )
      }
    }
  }
}
