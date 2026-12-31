import { place, heading, curvature } from '../world/Path.js'
import * as T from 'three'
import { BridgeMotion } from '../disaster/BridgeMotion.js'
import { bridge as B, disaster as D } from '../config.js'

const turn = new T.Quaternion()
const up = new T.Vector3(0, 1, 0)
// Matrices are baked once, sorted along the route, then streamed into a small
// visible instance pool when the car changes cells.
class Instances {
  records = []
  cell = -Infinity
  constructor(geometry, material, range, cast = false) {
    Object.assign(this, { geometry, material, range, cast })
  }
  add(transform, color) {
    const s = -transform.position.z
    if (s > 3380) {
      const point = transform.position
      place(point, point.x, point.y, s)
      transform.quaternion.premultiply(turn.setFromAxisAngle(up, heading(s)))
    }
    transform.updateMatrix()
    this.records.push({
      kind: this.kind,
      s,
      m: transform.matrix.clone(),
      c: new T.Color(color),
    })
  }
  build(scene) {
    this.records.sort((a, b) => a.s - b.s)
    this.mesh = new T.InstancedMesh(this.geometry, this.material, this.records.length)
    this.mesh.castShadow = this.cast
    this.mesh.receiveShadow = this.cast
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.mesh)
    this.show(0)
  }
  show(s, motion, economy) {
    const cell = Math.floor(s / 40)
    if (this.economy !== economy) this.cell = -Infinity
    this.economy = economy
    if (!motion && this.cell === cell && !this.wasMoving) return
    this.wasMoving = !!motion
    this.cell = cell
    const director = motion?.d
    const rear = director?.rear || director?.flight || (director?.won && director.state !== 'SAFE_DRIVE')
    const min = cell * 40 - (rear ? Math.min(this.range, 435) : 60),
      max = cell * 40 + (economy && this.range < 1800 ? this.range * 0.74 : this.range) + 40
    let n = 0
    // Records are sorted by station. Skip whole districts and upload
    // only the visible prefix rather than the full 7.7 km buffer.
    let first = 0,
      last = this.records.length
    while (first < last) {
      const mid = (first + last) >>> 1
      if (this.records[mid].s < min) first = mid + 1
      else last = mid
    }
    for (let i = first; i < this.records.length; i++) {
      const r = this.records[i]
      if (r.s < min) continue
      if (r.s > max) break
      const matrix = motion ? motion.deform(r) : r.m
      if (!matrix) continue
      this.mesh.setMatrixAt(n, matrix)
      this.mesh.setColorAt(n++, r.c)
    }
    this.mesh.count = n
    for (const buffer of [this.mesh.instanceMatrix, this.mesh.instanceColor]) {
      if (!buffer) continue
      buffer.clearUpdateRanges()
      if (n) buffer.addUpdateRange(0, n * buffer.itemSize)
    }
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.mesh.frustumCulled = false
  }
}
export function makeBridge(scene, road, texture) {
  const metal = new T.MeshStandardMaterial({ metalness: 0.38, roughness: 0.44 })
  const stone = new T.MeshStandardMaterial({ roughness: 0.88 })
  stone.onBeforeCompile = (shader) => {
    shader.uniforms.grit = { value: texture }
    shader.vertexShader =
      'varying vec3 local;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
      local=vec3(world.z,abs(normal.y)>.5?world.x:world.y,position.y);
    `,
      )
    shader.fragmentShader =
      'varying vec3 local;uniform sampler2D grit;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float fine=texture2D(grit,local.xy/3.5).r;
      float dirt=texture2D(grit,local.xy/vec2(1.65,11.)).r;
      diffuseColor.rgb*=clamp(.29+.56*fine+.39*dirt,.38,1.14);
      float panel=abs(fract(local.x*.25)-.5);
      float stain=texture2D(grit,local.xy*vec2(1.23,.076)).r;
      diffuseColor.rgb*=1.-.22*(1.-smoothstep(.002,.008,panel))-.14*stain;
      diffuseColor.rgb*=.59+.35*smoothstep(-.5,.15,local.z);
    `,
      )
  }
  const lamp = new T.MeshBasicMaterial({ color: new T.Color(5, 2.6, 1.0) })
  const cube = new T.BoxGeometry()
  const cylinder = new T.CylinderGeometry(1, 1, 1, 6)
  const towers = new Instances(cube, stone, 2150)
  const cables = new Instances(cylinder, metal, 1220)
  const rails = new Instances(cube, stone, 760)
  const fine = new Instances(cube, metal, 145, false)
  const lamps = new Instances(cylinder, metal, 490, true)
  const bright = new Instances(cube, lamp, 670)
  const pools = [towers, cables, rails, fine, lamps, bright]
  const tmp = new T.Object3D(),
    v = new T.Vector3()
  const red = 0xb74629,
    rust = 0x782823,
    steel = 0x435367,
    concrete = 0x9d9a94
  function box(pool, x, y, s, w, h, l, color, rz = 0, rx = 0) {
    if (l >= 20 && s > 3370 && s < 3515) {
      for (let i = -8; i <= 8; i += 4)
        box(pool, x, y, s + i, w, h, 4.025 + 4 * x * curvature(s + i), color, rz, rx)
      return
    }
    tmp.position.set(x, y, -s)
    tmp.scale.set(w, h, l)
    tmp.rotation.set(rx, 0, rz)
    pool.add(tmp, color)
  }
  function rod(pool, x, y, s, x2, y2, s2, r, color) {
    v.set(x2 - x, y2 - y, s - s2)
    tmp.position.set((x + x2) / 2, (y + y2) / 2, -(s + s2) / 2)
    tmp.scale.set(r, v.length(), r)
    tmp.quaternion.setFromUnitVectors(up, v.normalize())
    pool.add(tmp, color)
  }
  const motion = new BridgeMotion(scene, road)
  for (let side of [-1, 1]) {
    const edge = B.edge * side
    for (const pool of pools) pool.kind = 'road'
    for (let i = -2; i < Math.floor(B.cityEnd / B.segmentLength); i++) {
      const s = i * B.segmentLength,
        mid = s + B.segmentLength / 2
      const y = road.elevation(mid),
        pitch = Math.atan((road.elevation(s + B.segmentLength) - road.elevation(s)) / B.segmentLength)
      const x = edge + side * 0.29
      box(rails, x, y + 0.26, mid, 0.58, 0.62, B.segmentLength + 0.01, concrete, 0, pitch)
      box(rails, x, y + 0.68, mid, 0.36, 0.32, B.segmentLength + 0.01, 0xb9b5a9, 0, pitch)
      box(rails, x, y + 0.87, mid, 0.4, 0.07, B.segmentLength + 0.01, steel, 0, pitch)
      box(rails, x, y + 1.13, mid, 0.18, 0.097, B.segmentLength + 0.01, steel, 0, pitch)
      box(rails, side * 10.2, y - 0.5, mid, 1.65, 1.08, B.segmentLength + 0.01, rust, 0, pitch)
      for (let j = 0; j < B.segmentLength / 4; j++) {
        const d = s + j * 4,
          h = road.elevation(d)
        box(fine, x, h + 1, d, 0.11, 0.3, 0.13, steel)
        box(fine, edge, h + 0.27, d, 0.02, 0.6, 0.03, 0x5a5651)
        for (const height of [0.18, 0.43])
          box(fine, edge - side * 0.004, h + height, d + 0.18, 0.015, 0.038, 0.038, 0x4a4441)
        if (j % 2 === 1) {
          box(fine, edge - side * 0.13, h + 0.008, d, 0.248, 0.012, 0.72, 0x24262b)
          for (let slot = 0; slot < 4; slot++)
            box(fine, edge - side * 0.13, h + 0.017, d - 0.24 + slot * 0.16, 0.23, 0.013, 0.035, steel)
        }
        if (j === 0) {
          box(fine, edge - side * 0.026, h + 0.53, d, 0.051, 0.67, 0.036, 0x3b4349)
          box(bright, edge - side * 0.052, h + 0.74, d, 0.028, 0.168, 0.073, 0xffdc94)
        }
        if (j % 2 === 0) {
          box(fine, edge + side * 0.09, h + 0.68, d, 0.035, 0.15, 0.43, 0x262931)
          box(bright, edge + side * 0.068, h + 0.7, d, 0.018, 0.075, 0.32, 0xff7422)
        }
      }
    }
    lamps.kind = fine.kind = bright.kind = 'lamp'
    for (let s = 0; s < B.cityEnd; s += s > B.length ? 33 : B.streetLightSpacing) {
      const x = side * 9.79,
        y = road.elevation(s)
      rod(lamps, x, y, s, x, y + 8.35, s, 0.092, steel)
      rod(lamps, x, y + 8.3, s, x - side * 0.32, y + 8.87, s, 0.084, steel)
      rod(lamps, x - side * 0.32, y + 8.87, s, x - side * 2.47, y + 9.35, s, 0.064, steel)
      box(fine, x - side * 2.72, y + 9.36, s, 1.28, 0.15, 0.36, steel, -side * 0.09)
      box(bright, x - side * 2.74, y + 9.27, s, 1.1, 0.045, 0.32, 0xfff5d9, -side * 0.09)
    }
    towers.kind = bright.kind = 'tower'
    const top = B.towerHeight - B.waterClearance
    const points = [0]
    for (let i = 0; i < B.towerCount; i++) {
      const s = D.supports[i],
        y = road.elevation(s)
      points.push(s)
      const x = side * 13.3
      box(towers, x, (y + top) / 2 - 2, s, 4.4, y + top + 4, 7.7, red, side * 0.008)
      if (i !== 1 || side < 0) box(towers, x, 6, s, 13, 18, 17, concrete)
      for (let face of [-1, 1]) {
        box(towers, x, y + top * 0.48, s + face * 3.88, 2.95, top + 1, 0.14, rust)
        for (let a of [-1, 1])
          box(towers, x + a * 1.8, y + top * 0.47, s + face * 3.98, 0.64, top + 3, 0.27, 0xc55031)
      }
      for (let h of [0, 30, 68, 105, top]) {
        box(towers, x, y + h, s, 5.18, h === top ? 2 : 1.28, 8.8, red)
        box(towers, x, y + h - 0.8, s, 5.18, 0.34, 8.8, rust)
      }
      box(bright, x, y + top + 1.4, s, 0.6, 0.7, 1, 0xff230a)
      if (side === 1) {
        for (let h of [-4, 30, 68, 105]) {
          box(towers, 0, y + h, s, 23, 4.25, 6.7, red)
          box(towers, 0, y + h, s - 3.41, 22.5, 2.8, 0.18, rust)
          for (let k of [-1, 1]) {
            box(towers, 0, y + h + k * 1.8, s - 3.49, 23, 0.42, 0.35, 0xd96039)
            box(towers, k * 9.25, y + h - 2.85, s, 6, 1.86, 6.38, red, -k * 0.69)
          }
          for (let j = -10; j <= 10; j += 2) box(towers, j, y + h, s - 3.55, 0.15, 3.25, 0.22, red)
        }
      }
    }
    towers.kind = 'cable'
    let hangerIndex = 0
    points.push(B.length)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        count = Math.round((b - a) / B.hangerSpacing)
      const height = (t) =>
        road.elevation(a + (b - a) * t) +
        8 +
        (top - 8) * (a === 0 ? t * t : b === B.length ? (1 - t) ** 2 : (2 * t - 1) ** 2)
      for (let j = 0; j < count; j++) {
        const s = a + ((b - a) * j) / count,
          next = a + ((b - a) * (j + 1)) / count
        const y = height(j / count),
          ny = height((j + 1) / count),
          x = side * 10.69
        cables.kind = 'cable'
        rod(cables, x, y, s, x, ny, next, 0.37, red)
        cables.kind = 'hanger'
        rod(cables, x, road.elevation(s), s, x, y, s, 0.086, rust)
        cables.records.at(-1).hanger = road.structure.hangers[hangerIndex++][side < 0 ? 0 : 1]
        box(towers, x, y, s, 0.83, 0.88, 0.58, rust)
      }
    }
  }
  // Riveted inspection portal at the last expansion joint. Both halves
  // use the existing steel instance batch and separate at the centre pin.
  const station = D.jumpStart - 12,
    base = road.elevation(station)
  towers.kind = 'portal'
  for (const side of [-1, 1]) {
    for (const dz of [-1, 1]) {
      const s = station + dz
      box(towers, side * 10.25, base + 7.6, s, 0.69, 16, 0.65, red)
      for (const h of [12.6, 15.35]) {
        box(towers, side * 5.2, base + h, s, 10.4, 0.49, 0.53, rust)
        box(towers, side * 5.2, base + h + 0.22, s, 10.4, 0.14, 0.68, red)
      }
      for (let j = 0; j < 4; j++) {
        box(
          towers,
          side * (1.28 + 2.56 * j),
          base + 14,
          s,
          0.34,
          3.56,
          0.35,
          red,
          side * (j % 2 ? 0.75 : -0.75),
        )
        box(towers, side * (1.28 + 2.56 * j), base + 15.36, station, 0.3, 0.29, 2.4, steel)
      }
      box(towers, side * 8.88, base + 11.04, s, 0.67, 4, 0.57, red, side * 0.74)
    }
    for (let i = 0; i < 6; i++)
      box(towers, side * 10.25, base + 1.4 + i * 2.6, station, 0.53, 0.42, 2.56, rust)
  }
  for (const pool of pools) pool.build(scene)
  fine.mesh.layers.set(1)
  return (s, d, economy) => {
    if (d.won && s > 3650) {
      for (const pool of pools) pool.show(s, null, economy)
      motion.chains.count = 0
      return
    }
    motion.begin(d)
    for (const pool of pools) pool.show(s, d.active || d.horns ? motion : null, economy)
    motion.chains.flush()
  }
}
