import { MathUtils } from 'three'
import { entry } from '../config.js'
// Coordinates in the vehicle controller are arc length s and lateral
// displacement x. Integrate the easements once, sharing the same map
// between the tyres, road, barriers, ground shadows and camera.
const { start, length, ease, degrees } = entry
const end = start + length,
  k = MathUtils.degToRad(degrees) / (length - ease)
export const curvature = (s) => k * MathUtils.clamp(Math.min(s - start, end - s) / ease, 0, 1)
export function heading(s) {
  const t = MathUtils.clamp(s - start, 0, length)
  if (t < ease) return (k * t * t) / (2 * ease)
  if (t > length - ease) return k * (length - ease - (length - t) ** 2 / (2 * ease))
  return k * (t - ease * 0.5)
}
const X = new Float64Array(length + 1),
  Z = new Float64Array(length + 1)
Z[0] = -start
for (let i = 1; i <= length; i++) {
  const a = heading(start + i - 0.5)
  X[i] = X[i - 1] - Math.sin(a)
  Z[i] = Z[i - 1] - Math.cos(a)
}
export function place(out, x, y, s) {
  if (s <= start) return out.set(x, y, -s)
  const i = Math.min(length, Math.floor(s - start)),
    f = s - start - i
  const a = heading(s),
    mid = heading(start + i + f * 0.5)
  return out.set(X[i] + x * Math.cos(a) - f * Math.sin(mid), y, Z[i] - x * Math.sin(a) - f * Math.cos(mid))
}
