import * as T from 'three'

// The baked coupe shares geometry between fixed bodywork and the opening panels.
// Keep its original draw count and index order when the doors are shut. Only
// swap index buffers during a transition. All three surfaces share vertex data.
export function hinges(pivot) {
  const panels = []
  const hinges = [-1, 1].map((side) => {
    const hinge = new T.Group()
    hinge.position.set(0.917 * side, 0.34, -0.735)
    pivot.add(hinge)
    hinge.visible = false
    for (const group of ['Bodywork', 'Windows', 'Details']) {
      for (const mesh of pivot.getObjectByName(group).children) {
        const g = mesh.geometry,
          p = g.attributes.position,
          idx = g.index.array
        const moving = [],
          fixed = []
        const mid = (j, k) =>
          (p.array[idx[j] * 3 + k] + p.array[idx[j + 1] * 3 + k] + p.array[idx[j + 2] * 3 + k]) / 3
        for (let i = 0; i < idx.length; i += 3) {
          const x = mid(i, 0) * side,
            y = mid(i, 1),
            z = mid(i, 2)
          const inDoor =
            z > -0.747 + Math.max(0, y - 0.72) * 0.82 &&
            z < 0.43 - Math.max(0, y - 0.72) * 0.37 &&
            y > 0.195 &&
            x > (y > 0.73 ? 0.643 : 0.73)
          const deck =
            group === 'Bodywork' && y > 0.64 && y < 0.735 && x > 0.085 && x < 0.73 && z > -0.48 && z < 0.36
          if (inDoor) moving.push(idx[i], idx[i + 1], idx[i + 2])
          else if (!deck) fixed.push(idx[i], idx[i + 1], idx[i + 2])
        }
        if ((!moving.length && !fixed.length) || fixed.length === idx.length) continue
        const slice = (indices) => {
          const geo = new T.BufferGeometry()
          for (const [key, attr] of Object.entries(g.attributes)) geo.setAttribute(key, attr)
          return geo.setIndex(indices)
        }
        if (moving.length) {
          const part = new T.Mesh(slice(moving), mesh.material)
          part.position.copy(hinge.position).negate()
          part.receiveShadow = true
          hinge.add(part)
        }
        panels.push({ hinge, mesh, original: g, open: slice(fixed) })
      }
    }
    return hinge
  })
  let active
  return (angle = 0) => {
    const next = angle ? hinges[+(angle > 0)] : null
    if (active !== next) {
      if (active) active.visible = false
      for (const p of panels) if (p.hinge === active) p.mesh.geometry = p.original
      for (const p of panels) if (p.hinge === next) p.mesh.geometry = p.open
      active = next
    }
    if (active) {
      active.visible = true
      active.rotation.y = angle
    }
  }
}
