import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// One extra batch for the nearest examples of each body style. The parent
// GLB already contains the panelwork, arches, cabin, mirrors and lamp shells.
export function coachwork(name, [l, w, h]) {
  const parts = []
  const dark = 0x111823,
    silver = 0x99a5ad,
    grey = 0x46505a
  const patrol = ['police', 'interceptor', 'patrolSUV'].includes(name)
  const commercial = h > 2
  function box(x, y, z, a, b, d, paint, round = false) {
    const g = round ? new RoundedBoxGeometry(a, b, d, 1, 0.014) : new T.BoxGeometry(a, b, d).toNonIndexed()
    const c = new T.Color(paint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    parts.push(g.translate(x, y, z))
  }
  const center = commercial ? 0.91 : 0.464
  box(0, center, -l - 0.016, 0.84, commercial ? 0.4 : 0.186, 0.068, dark, true)
  for (let i = -2; i <= 2; i++)
    box(
      0,
      center + i * (commercial ? 0.072 : 0.033),
      -l - 0.053,
      0.81 - Math.abs(i) * 0.032,
      0.009,
      0.016,
      i === 2 ? silver : grey,
    )
  box(0, center, -l - 0.066, 0.092, 0.055, 0.013, silver, true)
  if (!patrol) {
    const y = commercial ? 0.51 : 0.596
    box(0, y, l + 0.02, 0.487, 0.141, 0.067, dark, true)
    box(0, y, l + 0.061, 0.447, 0.109, 0.017, 0xd7d5c7)
    for (let i = -3; i <= 3; i++) box(i * 0.047, y, l + 0.072, 0.021, 0.064, 0.007, dark)
  } else {
    box(0, h + 0.059, 0, 1.49, 0.058, 0.37, grey, true)
    for (const k of [-1, 1]) {
      box(0.338 * k, 0.477, -l - 0.106, 0.041, 0.51, 0.083, dark, true)
      box(0.338 * k, 0.477, -l - 0.155, 0.017, 0.425, 0.017, silver)
    }
    box(0, 0.359, -l - 0.14, 0.722, 0.042, 0.051, grey)
  }
  if (name === 'bus' || name === 'truck') {
    for (const k of [-1, 1]) {
      for (let i = 0; i < 5; i++)
        box(k * (w - 0.017), 0.505, (i - 2) * l * 0.344, 0.046, 0.049, 0.122, 0xc68429)
      box(k * 0.82, h - 0.26, -l + 0.047, 0.103, 0.084, 0.187, 0xf8bb47)
    }
    if (name === 'bus') {
      box(0, h + 0.018, 0.58, 1.43, 0.213, 2.69, 0xb0bac3, true)
      for (let i = -6; i <= 6; i++) box(0, h + 0.126, 0.58 + i * 0.13, 1.16, 0.008, 0.052, grey)
    }
  }
  return mergeGeometries(parts)
}
