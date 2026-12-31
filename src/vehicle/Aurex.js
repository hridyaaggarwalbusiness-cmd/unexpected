import { hinges } from './Hinges.js'
import { place, heading } from '../world/Path.js'
import { tailGlow } from '../effects/Glow.js'
import { spanReflections } from './Finishes.js'
import * as T from 'three'
import { car } from '../config.js'
import { group, Shapes, profile } from './Shapes.js'
import { wheels } from './Wheels.js'

const { lerp, smoothstep } = T.MathUtils
const widthProfile = [
  [-2.325, 0.725],
  [-2.17, 0.892],
  [-1.8, 0.976],
  [-1.39, 1.005],
  [-1, 0.962],
  [-0.42, 0.906],
  [0.23, 0.895],
  [0.91, 0.97],
  [1.39, 1.014],
  [1.81, 1.002],
  [2.15, 0.966],
  [2.325, 0.961],
]
const shoulderProfile = [
  [-2.325, 0.438],
  [-2.11, 0.585],
  [-1.76, 0.73],
  [-1.38, 0.785],
  [-0.98, 0.729],
  [-0.37, 0.678],
  [0.15, 0.693],
  [0.75, 0.773],
  [1.38, 0.856],
  [1.75, 0.842],
  [2.09, 0.812],
  [2.325, 0.789],
]
const centerProfile = [
  [-2.325, 0.414],
  [-2.03, 0.53],
  [-1.19, 0.638],
  [-0.37, 0.686],
  [0.86, 0.695],
  [1.78, 0.724],
  [2.1, 0.76],
  [2.325, 0.787],
]
const width = (z) => profile(widthProfile, z),
  shoulder = (z) => profile(shoulderProfile, z)
const arch = (z) => {
  const a = Math.abs(Math.abs(z) - car.wheelBase / 2)
  if (a < 0.388) return 0.35 + Math.sqrt(0.388 ** 2 - a * a)
  return 0.15 + 0.2 * (1 - smoothstep(a, 0.388, 0.422))
}
function top(t, z) {
  const h = profile(centerProfile, z)
  return h + (shoulder(z) - h) * smoothstep(Math.abs(t), 0.43, 0.93) + 0.018 * (1 - t * t)
}
const sweepTail = (z, t) => z - smoothstep(z, 1.84, 2.325) * 0.18 * t ** 6
function hull(p, m, mirrors) {
  // Lower sill, pinched intake, high rear haunch and rolled fender lip.
  for (const side of [-1, 1]) {
    p.patch(m.paint, 12, 184, (u, v) => {
      const z = lerp(-2.325, 2.325, v),
        t = 1 - u
      const low = arch(z),
        high = shoulder(z)
      const y = lerp(low + 0.1 * smoothstep(z, 1.79, 2.3), high, Math.sin(u * 1.571))
      const inset =
        (0.058 + 0.053 * Math.exp(-((z - 0.46) ** 2) * 3)) * t * t * (1 - smoothstep(low, 0.15, 0.6))
      return [side * (width(z) - inset - 0.024 * u ** 10), y, sweepTail(z, 1)]
    })
    p.patch(m.paint, 18, 76, (u, v) => {
      const z = lerp(-2.325, 2.325, v)
      return [side * width(z) * u * 0.976, top(u, z), sweepTail(z, u)]
    })
    for (const axle of [-1.39, 1.39]) {
      p.patch(m.black, 24, 2, (u, v) => {
        const a = u * Math.PI,
          z = axle + Math.cos(a) * 0.387
        return [side * (width(z) - 0.37 * v), 0.35 + 0.386 * Math.sin(a), z]
      })
      // Wheelhouse liner behind the brake assembly, exposed at opposite lock.
      p.patch(m.black, 24, 2, (u, v) => {
        const a = u * Math.PI,
          z = axle + 0.387 * Math.cos(a)
        return [side * (width(z) - 0.37), lerp(0.147, 0.35 + 0.386 * Math.sin(a), v), z]
      })
      p.patch(m.paint, 36, 3, (u, v) => {
        const a = u * Math.PI,
          z = axle + Math.cos(a) * (0.388 + v * 0.018)
        return [
          side * (width(z) + 0.004 - 0.022 * v - 0.016 * Math.abs(Math.cos(a)) ** 3),
          0.345 + Math.sin(a) * (0.389 + v * 0.018),
          z,
        ]
      })
    }
    p.patch(m.carbon, 18, 3, (u, v) => {
      const z = -1.02 + u * 2.04
      return [side * (width(z) - 0.024 + v * 0.039), 0.17 - v * 0.049 + 0.044 * Math.sin(u * 3.14), z]
    })
    p.patch(m.black, 15, 5, (u, v) => {
      const z = 0.19 + u * 0.81 - v * 0.09
      return [
        side * (width(z) + 0.002 - 0.042 * v),
        0.595 + 0.06 * u - v * (0.035 + 0.34 * Math.sin(u * 2.7)),
        z,
      ]
    })
    p.sweep(
      m.paint,
      [
        [side * 0.881, 0.21, -0.85],
        [side * 0.885, 0.235, 0.41],
        [side * 0.948, 0.41, 0.85],
        [side * 0.978, 0.689, 1],
      ],
      0.024,
    )
    p.sweep(
      m.black,
      [
        [side * 0.965, 0.72, -0.96],
        [side * 0.93, 0.57, -0.79],
        [side * 0.849, 0.27, -0.72],
        [side * 0.863, 0.248, 0.21],
        [side * 0.894, 0.352, 0.43],
        [side * 0.918, 0.702, 0.5],
      ],
      0.004,
    )
    p.ellipsoid(m.carbon, side * 0.917, 0.652, 0.32, 0.016, 0.019, 0.09)
    p.sweep(
      m.black,
      [
        [side * 0.75, 0.693, -0.66],
        [side * 0.941, 0.756, -0.59],
        [side * 1.036, 0.79, -0.62],
      ],
      0.021,
    )
    mirrors.ellipsoid(m.carbon, side * 1.043, 0.811, -0.606, 0.13, 0.057, 0.108, side * 0.33)
    mirrors.ellipsoid(m.paint, side * 1.044, 0.835, -0.619, 0.124, 0.042, 0.098, side * 0.33)
    mirrors.ellipsoid(m.chrome, side * 1.051, 0.814, -0.531, 0.098, 0.035, 0.015, -side * 0.22)
    // Slim, swept LED projectors and bonnet shut line
    p.patch(m.black, 12, 5, (u, v) => {
      const z = -2.22 + 0.45 * u,
        t = 0.69 + 0.16 * u + v * (0.19 - 0.14 * u)
      return [side * width(z) * t * 0.955, top(t, z) + 0.009, z]
    })
    for (let i = 0; i < 3; i++) {
      const z = -2.173 + i * 0.075
      p.sweep(
        m.white,
        [0.748, 0.82, 0.892].map((t) => [side * width(z) * t, top(t / 0.976, z) + 0.019, z]),
        0.012,
        8,
      )
    }
    p.sweep(
      m.black,
      [-2.31, -2.08, -1.82, -1.49, -1.08].map((z) => [side * width(z) * 0.58, top(0.595, z) + 0.003, z]),
      0.004,
    )
  }
  // Carbon floor, rounded splitter and recessed cooling channels.
  for (const side of [-1, 1]) {
    p.sweep(
      m.carbon,
      [
        [side * 0.88, 0.136, -1.82],
        [side * 0.87, 0.134, -2.14],
        [side * 0.68, 0.127, -2.325],
        [side * 0.36, 0.125, -2.366],
        [0, 0.125, -2.36],
      ],
      0.023,
    )
    p.sweep(
      m.fin,
      [
        [side * 0.58, 0.145, -2.31],
        [side * 0.57, 0.333, -2.34],
        [side * 0.68, 0.438, -2.31],
      ],
      0.021,
    )
    for (let i = 0; i < 4; i++) {
      const x = side * (0.17 + i * 0.174)
      p.sweep(
        m.carbon,
        [
          [x, 0.147, -2.24],
          [x, 0.123, -1.25],
          [x, 0.123, 0.95],
          [x, 0.21, 2.09],
        ],
        0.026,
        16,
      )
    }
    for (let j = 0; j < 4; j++) {
      const z = 0.59 + j * 0.084
      p.sweep(
        m.fin,
        [
          [side * (width(z) - 0.019), 0.38, z],
          [side * (width(z) - 0.005), 0.55, z + 0.042],
          [side * width(z), 0.63, z + 0.068],
        ],
        0.007,
        8,
      )
    }
    p.sweep(
      m.fin,
      [
        [side * 0.973, 0.15, -1],
        [side * 0.94, 0.156, -0.41],
        [side * 0.92, 0.155, 0.27],
        [side * 0.96, 0.19, 0.93],
      ],
      0.016,
    )
    // Seal follows the pinched door surface.
    p.sweep(
      m.black,
      [
        [0.957, 0.711, -0.974],
        [0.922, 0.563, -0.773],
        [0.873, 0.322, -0.691],
        [0.869, 0.255, -0.57],
        [0.847, 0.244, 0.197],
        [0.887, 0.309, 0.374],
        [0.907, 0.584, 0.44],
        [0.916, 0.719, 0.445],
      ].map(([x, y, z]) => [side * x, y, z]),
      0.006,
    )
  }
  for (let j = 0; j < 5; j++)
    p.sweep(
      m.carbon,
      [
        [-0.68, 0.237 + 0.04 * j, -2.32],
        [0, 0.23 + 0.042 * j, -2.328],
        [0.68, 0.237 + 0.04 * j, -2.32],
      ],
      0.009,
      10,
    )
  for (let j = -8; j <= 8; j++)
    p.sweep(
      m.fin,
      [
        [0.061 * j, 0.23, -2.318],
        [0.061 * j, 0.42, -2.318],
      ],
      0.004,
      2,
    )
  p.patch(m.black, 2, 1, (u, v) => [lerp(-0.74, 0.74, u), 0.185, lerp(-2.28, 2.12, v)])
  p.patch(m.black, 16, 3, (u, v) => [lerp(-0.716, 0.716, u), lerp(0.143, 0.447, v), -2.314])
  p.sweep(
    m.paint,
    [
      [-0.85, 0.2, -2.18],
      [-0.46, 0.198, -2.32],
      [0, 0.179, -2.325],
      [0.46, 0.198, -2.32],
      [0.85, 0.2, -2.18],
    ],
    0.046,
  )
}
const roofHeight = [
  [-1.15, 0.627],
  [-0.84, 0.806],
  [-0.27, 1.109],
  [0.035, 1.172],
  [0.51, 1.16],
  [0.83, 1.086],
  [1.49, 0.886],
  [1.96, 0.765],
]
const cabinWidth = [
  [-1.15, 0.63],
  [-0.82, 0.741],
  [-0.11, 0.798],
  [0.51, 0.796],
  [1.25, 0.695],
  [1.96, 0.565],
]
function canopy(side, t, z) {
  const w = profile(cabinWidth, z)
  const h = profile(roofHeight, z)
  const base = top(w / width(z), z) - 0.031
  return [side * w * t, lerp(h, base, 0.106 * t * t + 0.894 * t ** 8), z]
}
function greenhouse(glass, body, trim, m) {
  for (const side of [-1, 1]) {
    glass.patch(m.glass, 22, 54, (u, v) => canopy(side, u, lerp(-1.15, 1.96, v)))
    body.patch(m.paint, 15, 12, (u, v) => {
      const [x, y, z] = canopy(side, u * 0.79, lerp(-0.25 + u * u * 0.092, 0.65 - u * u * 0.08, v))
      return [x, y + 0.013, z]
    })
    // A-pillar and solid rear buttress
    body.sweep(
      m.paint,
      [-1.06, -0.68, -0.36, -0.155, 0.22, 0.586].map((z) => canopy(side, 0.79, z)),
      0.028,
    )
    body.patch(m.paint, 16, 22, (u, v) => {
      const z = lerp(0.576 - u * 0.19, 1.94, v)
      const [x, y] = canopy(side, 0.762 + 0.255 * u, z)
      return [x + side * v * 0.13, y + 0.019 + 0.023 * Math.sin(u * Math.PI), z]
    })
    trim.sweep(
      m.black,
      [-1.12, -0.85, -0.52, -0.24, 0.08, 0.37, 0.78, 1.22].map((z) => canopy(side, 0.992, z)),
      0.015,
    )
    trim.sweep(
      m.black,
      [
        [side * 0.778, 0.72, 0.21],
        [side * 0.719, 0.962, 0.25],
        [side * 0.642, 1.08, 0.31],
      ],
      0.016,
    )
    for (let j = 0; j < 3; j++) {
      const z = 1.48 + j * 0.115
      trim.sweep(
        m.black,
        [
          [side * 0.7, shoulder(z) + 0.008, z],
          [side * 0.796, shoulder(z) + 0.007, z - 0.027],
          [side * 0.903, shoulder(z) + 0.007, z - 0.063],
        ],
        0.016,
      )
    }
  }
  for (let i = 0; i < 7; i++) {
    const z = 1.02 + i * 0.118
    const pts = [-1, -0.56, 0, 0.56, 1].map((t) => {
      const [x, y] = canopy(Math.sign(t), Math.abs(t) * 0.75, z)
      return [x, y + 0.014, z]
    })
    trim.sweep(m.carbon, pts, 0.027)
  }
}
function nameplate() {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#efeffa'
  ctx.textAlign = 'center'
  ctx.font = 'bold italic 84px Arial'
  ctx.fillText('A U R E X', 384, 92)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}
function rear(body, trim, lights, m) {
  const back = (t, y, offset = 0) => {
    const low = 1 - smoothstep(y, 0.145, 0.52)
    return [
      t * (0.951 - 0.063 * low),
      y + 0.107 * t ** 4 * low,
      2.307 - 0.163 * t ** 6 + offset - 0.115 * low,
    ]
  }
  // Banded rear fascia with recessed lighting, painted shoulders and vented diffuser.
  for (const [low, high, material, offset] of [
    [0.145, 0.329, m.carbon, 0],
    [0.329, 0.495, m.black, 0],
    [0.495, 0.588, m.paint, 0.008],
    [0.588, 0.744, m.black, 0.012],
    [0.744, 0.8, m.paint, 0.014],
  ]) {
    body.patch(material, 56, 5, (u, v) => {
      const t = u * 2 - 1
      return back(
        t,
        lerp(low, high, v) + (0.033 * t * t - 0.022 * t ** 8) * Math.sin(lerp(low, high, v) * 3.14),
        offset,
      )
    })
  }
  const line = (mat, y, thickness, offset = 0) =>
    trim.sweep(
      mat,
      [-0.99, -0.87, -0.61, 0, 0.61, 0.87, 0.99].map((t) => back(t, y + 0.017 * t * t, offset)),
      thickness,
      42,
    )
  line(m.carbon, 0.812, 0.023, 0.024)
  line(m.paint, 0.781, 0.024, 0.012)
  line(m.carbon, 0.178, 0.026, 0.106)
  for (const side of [-1, 1]) {
    body.patch(m.paint, 9, 18, (u, v) => {
      const [x, y, z] = back(side, lerp(0.149, 0.794, v), 0.012)
      return [
        lerp(x, side * (0.903 + 0.051 * Math.sin(v * 2.97)), u) + side * 0.013 * Math.sin(u * Math.PI),
        lerp(y, 0.248 + 0.536 * v, u),
        lerp(z, 2.099, u),
      ]
    })
    trim.patch(m.carbon, 25, 5, (u, v) => {
      const t = 0.22 + 0.73 * u
      return back(side * t, lerp(0.329, 0.489, v) + 0.014 * t * t, 0.014)
    })
  }
  line(m.carbon, 0.496, 0.016, 0.016)
  for (const side of [-1, 1]) {
    const tail = (t, y, d = 0.04) => back(side * t, y, d)
    const outline = [
      tail(0.275, 0.686),
      tail(0.54, 0.686),
      tail(0.814, 0.705),
      tail(0.945, 0.719),
      tail(0.863, 0.649),
      tail(0.69, 0.642),
    ]
    lights.sweep(m.lens, outline, 0.023, 42, 8)
    lights.sweep(
      m.red,
      outline.map(([x, y, z]) => [x, y + 0.004, z + 0.023]),
      0.008,
      42,
      8,
    )
    for (let i = 0; i < 6; i++) {
      const t = 0.421 + i * 0.054
      lights.sweep(m.red, [tail(t, 0.644, 0.054), tail(t + 0.014, 0.66, 0.055)], 0.005, 2)
    }
    lights.sweep(m.red, [tail(0.945, 0.719), [side * 0.981, 0.713, 2.08], [side * 0.989, 0.73, 1.965]], 0.011)
    for (let j = 0; j < 4; j++) {
      const x = side * (0.367 + j * 0.143)
      trim.patch(m.fin, 3, 2, (u, v) => [
        x + 0.016 * v,
        lerp(0.123 + 0.04 * u, 0.327, v) + 0.12 * x ** 4,
        lerp(1.928, 2.395 - 0.1 * v - 0.11 * Math.abs(x), u),
      ])
    }
    for (let j = 0; j < 3; j++) {
      const x = side * (0.823 - 0.127 * j)
      trim.sweep(
        m.carbon,
        [
          [x, 0.338, 2.235],
          [x - 0.033 * side, 0.4, 2.261],
          [x - 0.067 * side, 0.5, 2.308],
        ],
        0.017,
      )
    }
    const x = side * 0.112
    trim.add(m.fin, new T.CylinderGeometry(0.092, 0.101, 0.16, 28, 1, true), x, 0.303, 2.316, Math.PI / 2)
    trim.add(m.chrome, new T.TorusGeometry(0.092, 0.01, 8, 32), x, 0.303, 2.383)
    trim.add(m.black, new T.CircleGeometry(0.087, 32), x, 0.303, 2.351)
    trim.add(m.carbon, new T.TorusGeometry(0.073, 0.004, 6, 28), x, 0.303, 2.375)
    lights.sweep(m.lens, [tail(0.71, 0.372, 0.048), tail(0.847, 0.383, 0.048)], 0.009)
  }
  lights.sweep(
    m.red,
    [
      [-0.24, 0.804, 2.358],
      [0, 0.804, 2.363],
      [0.24, 0.804, 2.358],
    ],
    0.007,
  )
  trim.add(nameplate(), new T.PlaneGeometry(0.62, 0.102), 0, 0.664, 2.356)
}
export function makeAurex(scene) {
  const root = group('VehicleRoot', scene)
  group('PhysicsRoot', root)
  const pivot = group('BodyPivot', root)
  const body = new Shapes(),
    glass = new Shapes(),
    trim = new Shapes(),
    lights = new Shapes(),
    interior = new Shapes()
  const finish = (color, metalness, roughness) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide })
  const red = new T.MeshBasicMaterial({ color: 0xff1832, toneMapped: false, side: T.DoubleSide })
  const m = {
    paint: new T.MeshPhysicalMaterial({
      color: 0xdb0617,
      metalness: 0.36,
      roughness: 0.222,
      clearcoat: 1,
      clearcoatRoughness: 0.136,
      side: T.DoubleSide,
      emissive: 0x1c0004,
    }),
    fin: finish(0x484854, 0.61, 0.31),
    carbon: finish(0x171923, 0.5, 0.33),
    black: finish(0x080812, 0.23, 0.38),
    chrome: finish(0xc2c6ce, 0.86, 0.2),
    glass: new T.MeshPhysicalMaterial({
      color: 0x1c2737,
      metalness: 0.24,
      roughness: 0.085,
      clearcoat: 0.94,
      transparent: true,
      opacity: 0.84,
      side: T.DoubleSide,
    }),
    red,
    lens: finish(0xac0010, 0.24, 0.21),
    white: new T.MeshBasicMaterial({ color: 0xfffaff }),
  }
  m.lens.emissive.set(0xe1000b)
  spanReflections(m.paint)
  spanReflections(m.glass, true)
  const mirrors = new Shapes(),
    mirrorRig = group('Mirrors', pivot)
  hull(body, m, mirrors)
  mirrors.bake(mirrorRig)
  greenhouse(glass, body, trim, m)
  rear(body, trim, lights, m)
  for (const side of [-1, 1]) interior.ellipsoid(m.black, side * 0.34, 0.809, 0.256, 0.217, 0.257, 0.123)
  for (const side of [-1, 1]) {
    interior.ellipsoid(m.black, side * 0.345, 0.948, 0.253, 0.136, 0.137, 0.095)
    interior.ellipsoid(m.carbon, side * 0.32, 0.67, -0.585, 0.385, 0.084, 0.158)
  }
  interior.add(m.black, new T.TorusGeometry(0.168, 0.019, 8, 28), -0.407, 0.642, -0.327, -0.26)
  interior.add(m.black, new T.BoxGeometry(0.302, 0.046, 0.043), -0.407, 0.642, -0.327)
  interior.ellipsoid(m.carbon, -0.407, 0.642, -0.339, 0.061, 0.058, 0.062)
  body.bake(group('Bodywork', pivot))
  glass.bake(group('Windows', pivot))
  trim.bake(group('Details', pivot))
  lights.bake(group('Lights', pivot))
  interior.bake(group('Interior', pivot))
  const rig = wheels(root, m)
  const glow = tailGlow(pivot)
  const shadow = group('ShadowHull', root)
  const proxy = new T.Mesh(
    new T.BoxGeometry(1.91, 0.59, 4.27),
    new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  )
  proxy.position.y = 0.49
  proxy.castShadow = true
  shadow.add(proxy)
  const door = hinges(pivot)
  root.traverse((o) => o.layers.set(1))
  return {
    root,
    pivot,
    materials: m,
    door,
    rig,
    update(c, d) {
      const shock = d.structure.shockTime < 0 ? 9 : d.time - d.structure.shockTime
      mirrorRig.position.y = 0.019 * Math.exp(-shock * 3.75) * Math.sin(67 * shock)
      place(root.position, c.x, c.y, c.s)

      // In the fall the wheels and brake assemblies rotate with the chassis.
      const rigid = d.reason && d.crossing.fallAge >= d.crossing.release
      root.rotation.set(rigid ? c.pitch : 0, heading(c.s) - c.yaw, rigid ? c.roll : 0, 'YXZ')
      pivot.rotation.set(rigid ? 0 : c.pitch, 0, rigid ? 0 : c.roll, 'YXZ')
      for (let i = 0; i < 4; i++) {
        const w = rig[i]
        w.pivot.position.y = rigid ? car.wheelRadius - car.travel : c.wheels[i] - c.y + car.wheelRadius
        w.pivot.rotation.y = w.front ? -c.wheelAngle : 0
        w.spin.rotation.x = -c.spin
        w.streak.opacity = 0.24 * smoothstep(Math.abs(c.speed), 18, 66) * (d.flight ? 0.67 : 1)
        w.streak.visible = w.streak.opacity > 0.02
      }
      glow.opacity = 0.66 + 0.75 * Math.max(c.brake, c.eBrake)
      red.color.set(c.brake > 0.1 || c.eBrake > 0.1 ? 0xffddbb : 0xff5966)
      m.lens.emissiveIntensity = 1.1 + 3.9 * Math.max(c.brake, c.eBrake)
    },
  }
}
