import * as T from 'three'
const up = new T.Vector3(0, 1, 0)
export class Pool extends T.InstancedMesh {
  constructor(parent, geometry, material, count, detail = true) {
    super(geometry, material, count)
    this.temp = new T.Object3D()
    this.diff = new T.Vector3()
    this.tint = new T.Color()
    if (detail) this.layers.set(1)
    this.frustumCulled = false
    this.setColorAt(0, this.tint)
    this.instanceMatrix.setUsage(T.DynamicDrawUsage)
    parent.add(this)
    this.count = 0
  }
  put(color) {
    if (this.count >= this.instanceMatrix.count) return
    const o = this.temp
    o.updateMatrix()
    this.setMatrixAt(this.count, o.matrix)
    this.setColorAt(this.count++, this.tint.set(color))
  }
  box(x, y, z, w, h, l, color, rx = 0, ry = 0, rz = 0) {
    const o = this.temp
    o.position.set(x, y, z)
    o.rotation.set(rx, ry, rz, 'YXZ')
    o.scale.set(w, h, l)
    this.put(color)
  }
  beam(x, y, z, x2, y2, z2, r, color, width = r) {
    const o = this.temp
    this.diff.set(x2 - x, y2 - y, z2 - z)
    o.position.set((x + x2) * 0.5, (y + y2) * 0.5, (z + z2) * 0.5)
    o.scale.set(r, this.diff.length(), width)
    o.quaternion.setFromUnitVectors(up, this.diff.normalize())
    this.put(color)
  }
  flush() {
    if (!this.count) return
    this.instanceMatrix.clearUpdateRanges()
    this.instanceMatrix.addUpdateRange(0, this.count * 16)
    this.instanceMatrix.needsUpdate = true
    this.instanceColor.clearUpdateRanges()
    this.instanceColor.addUpdateRange(0, this.count * 3)
    if (this.instanceColor) this.instanceColor.needsUpdate = true
  }
}
