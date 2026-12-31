import { BORDER, MOTORWAY, LENGTH } from '../city/Network.js'
import { place, heading } from '../world/Path.js'
import { Vector3, MathUtils } from 'three'
import { bridge as B, disaster as D } from '../config.js'

const { clamp } = MathUtils
// s increases along the span, x is lateral offset. All sections share seam vertices
// until their individual transforms move. Surface callbacks can add ramps or gaps.
export class Road {
  constructor() {
    this.segments = Array.from({ length: B.length / B.segmentLength }, (_, id) => ({
      id,
      start: id * B.segmentLength,
      end: (id + 1) * B.segmentLength,
      intact: true,
      drop: 0,
      tilt: 0,
      roll: 0,
      surface: null,
    }))
    this.p = new Vector3()
    this.t = new Vector3()
  }
  getSegmentAtDistance(s) {
    return this.segments[clamp(Math.floor(s / B.segmentLength), 0, this.segments.length - 1)]
  }
  centerX(s) {
    return 0
  }
  bank(s) {
    return 0
  }
  elevation(s) {
    if (s >= B.cityEnd) {
      const t = s - B.cityEnd
      return (
        61 +
        33 * MathUtils.smoothstep(s, BORDER + 948, BORDER + 1440) +
        D.rampRise +
        D.landingRise +
        1.15 * (1 - Math.cos(t / 88)) +
        18 *
          (MathUtils.smoothstep(s, MOTORWAY + LENGTH * 0.23, MOTORWAY + LENGTH * 0.41) -
            MathUtils.smoothstep(s, MOTORWAY + LENGTH * 0.58, MOTORWAY + LENGTH * 0.75)) +
        5.5 * (MathUtils.smoothstep(s, 4830, 5170) - MathUtils.smoothstep(s, 5210, 5540))
      )
    }
    const span = B.waterClearance + 5.8 * Math.sin((s * Math.PI) / B.length) + 0.78 * Math.sin(s * 0.009)
    const approach = MathUtils.lerp(
      span,
      61,
      MathUtils.smoothstep(s, D.jumpStart - 110, D.jumpStart - D.rampLength),
    )
    return approach + (D.rampRise + D.landingRise) * MathUtils.smoothstep(s, D.jumpStart, D.farEdge)
  }
  surface(x, s, seg = this.getSegmentAtDistance(s)) {
    const joint = Math.abs(s - Math.round(s / B.segmentLength) * B.segmentLength)
    return (
      this.elevation(s) +
      x * Math.tan(this.bank(s) + seg.roll) -
      seg.drop +
      (s - seg.start - B.segmentLength * 0.5) * Math.tan(seg.tilt) +
      0.003 * Math.sin(x * 2 + s * 0.68) -
      0.008 * Math.max(0, 1 - joint / 0.13) +
      (seg.surface ? seg.surface(x, s - seg.start) : 0)
    )
  }
  getRoadHeight(x, z) {
    if (-z >= B.cityEnd) return this.elevation(-z)
    const seg = this.getSegmentAtDistance(-z)
    if (!seg.intact) return -Infinity
    const offset = x - this.centerX(-z)
    const base = this.surface(offset, -z, seg)
    if (!this.structure || this.structure.time < 0) return base
    const p = this.structure.panel(offset, -z, seg)
    return p.state >= 4 ? -Infinity : base + this.structure.height(offset, -z, seg, p)
  }
  getRoadPosition(s, out = new Vector3(), x = 0) {
    return place(out, x, this.surface(x, s), s)
  }
  getRoadTangent(s, out = new Vector3()) {
    return this.getRoadPosition(s + 0.5, out)
      .sub(this.getRoadPosition(s - 0.5, this.p))
      .normalize()
  }
  getRoadNormal(s, out = new Vector3()) {
    return out
      .set(
        Math.cos(heading(s)),
        Math.tan(this.bank(s) + this.getSegmentAtDistance(s).roll),
        -Math.sin(heading(s)),
      )
      .cross(this.getRoadTangent(s, this.t))
      .normalize()
  }
  getLanePosition(s, laneIndex, out = new Vector3()) {
    return this.getRoadPosition(s, out, (laneIndex - (B.laneCount - 1) / 2) * B.laneWidth)
  }
  setSegmentState(id, changes) {
    const seg = this.segments[id]
    if (!seg) throw new RangeError('Unknown road segment')
    // Keep indices and seam coordinates immutable for renderer buffer offsets.
    for (const key of ['intact', 'drop', 'tilt', 'roll', 'surface']) {
      if (key in changes) seg[key] = changes[key]
    }
    this.onSegmentChange?.(seg)
  }
  reset() {
    for (const seg of this.segments) {
      if (!seg.intact || seg.drop || seg.tilt || seg.roll || seg.surface) {
        this.setSegmentState(seg.id, { intact: true, drop: 0, tilt: 0, roll: 0, surface: null })
      }
    }
  }
}
