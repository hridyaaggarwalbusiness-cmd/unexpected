// Adult rig. Rest pose faces local +Z. Distances and limb lengths are metres.
// One indexed skinned surface per person. No scene nodes for clothing or props.
import * as T from 'three'
const tau = 2 * Math.PI
const joints = [
  ['hips', -1, 0, 0.93, 0],
  ['spine', 0, 0, 1.09, 0],
  ['chest', 1, 0, 1.31, 0],
  ['neck', 2, 0, 1.49, 0],
  ['head', 3, 0, 1.554, 0.012],
]
for (const k of [-1, 1]) {
  const n = joints.length,
    s = k === -1 ? 'L' : 'R'
  joints.push(
    ['upperLeg' + s, 0, k * 0.097, 0.93, 0],
    ['lowerLeg' + s, n, k * 0.097, 0.5, 0],
    ['foot' + s, n + 1, k * 0.097, 0.07, 0],
    ['upperArm' + s, 2, k * 0.224, 1.42, 0],
    ['forearm' + s, n + 3, k * 0.254, 1.119, 0],
    ['hand' + s, n + 4, k * 0.266, 0.879, 0.017],
  )
}
export const adults = [
  // skin, hair, top, trousers, shoulder scale, height scale
  [0xb87853, 0x2d201b, 0x395465, 0x242b38, 1.04, 1.035],
  [0x75422e, 0x201a19, 0xc57542, 0xe0c6a7, 0.88, 0.957],
  [0xefbc95, 0x60381e, 0xe7e2cf, 0x586655, 0.99, 0.986],
  [0xd59571, 0x32231e, 0x328178, 0x273b53, 0.91, 0.937],
  [0x905d43, 0x362620, 0xa5483f, 0x514542, 1.091, 1.063],
  [0xe3b292, 0xb08349, 0xe5bb68, 0x486578, 0.932, 0.97],
]
const cloth = [0x794442, 0x2d565a, 0x727d8f, 0xb6a38b, 0x34445b, 0xd79361]
const dark = 0x201f20,
  white = 0xece7db
export function body(index = 0, detail = true, uniform = false) {
  const id = index % 6,
    female = id % 2
  const [skin, hair, shirt, trousers, width] = adults[id]
  const pants = uniform ? 0x111e33 : trousers
  const top = uniform ? 0x233d5c : index < 6 ? shirt : cloth[(id + Math.floor(index / 6)) % 6]
  const shoe = id % 3 === 1 ? white : 0x292523
  const position = [],
    color = [],
    weights = [],
    bones = [],
    tri = []
  const tint = new T.Color()
  // Elliptical lofts, optionally blending the seam to the parent bone.
  function loft(j, c, x, z, rows, count = 12, wrinkle = 0) {
    const n = detail ? count : Math.min(7, count)
    const start = position.length / 3
    tint.set(c)
    for (let r = 0; r < rows.length; r++) {
      const [y, rx, rz, dz = 0, dx = 0, blend = 0] = rows[r]
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n
        const f = 1 + wrinkle * Math.sin(5 * a + y * 36) * Math.cos(y * 53 + a)
        const k = position.length / 3,
          l = i === n - 1 ? k - n + 1 : k + 1
        position.push(x + dx + Math.sin(a) * rx * f, y, z + dz + Math.cos(a) * rz * f)
        const ao =
          (r === 0 ? 0.85 : r === 1 ? 0.95 : 1) *
          (0.97 + 0.03 * Math.cos(a)) *
          (1 - wrinkle * 2.1 * (0.5 + 0.5 * Math.cos(y * 149 + 2.8 * Math.sin(a * 4)))) *
          (c === pants && y > 0.72 ? 1 - 0.24 * Math.exp(-Math.abs(position[k * 3]) * 16) : 1)
        color.push(tint.r * ao, tint.g * ao, tint.b * ao)
        const joint = j === 2 && y < 1.12 ? 1 : j
        bones.push(joint, Math.max(0, joints[joint][1]), 0, 0)
        weights.push(1 - blend, blend, 0, 0)
        if (r) tri.push(k - n, l - n, k, k, l - n, l)
      }
    }
    const end = position.length / 3 - n
    for (let i = 1; i < n - 1; i++) tri.push(start, start + i + 1, start + i, end, end + i, end + i + 1)
  }
  function oval(j, c, x, y, z, w, h, d, n = 9) {
    const rows = [],
      rings = detail ? 6 : 4
    for (let i = 0; i <= rings; i++) {
      const a = Math.PI * (i / rings - 0.5)
      rows.push([y + h * Math.sin(a), w * Math.cos(a), d * Math.cos(a)])
    }
    loft(j, c, x, z, rows, n)
  }
  loft(0, pants, 0, 0, [
    [0.851, 0.144, 0.084],
    [0.923, 0.178, 0.112],
    [0.988, 0.166, 0.104],
  ])
  const waist = female ? 0.15 : 0.169
  const jacket = id === 0 || id === 4
  // One continuous garment across all three spine joints. The first
  // rings follow the pelvis, the collar follows the chest.
  loft(
    2,
    top,
    0,
    0,
    [
      [0.941, 0.204, 0.137, 0, 0, 1],
      [0.966, 0.199, 0.142, 0, 0, 1],
      [0.991, 0.192, 0.134, 0, 0, 0.81],
      [1.019, 0.192, 0.13, 0.009, 0, 0.59],
      [1.045, 0.184, 0.127, 0, 0, 0.41],
      [1.064, 0.184, 0.123, 0.008, 0, 0.29],
      [1.116, waist, 0.116, 0, 0, 0.06],
      [1.144, waist, 0.113, 0, 0, 1],
      [1.186, waist + 0.013, 0.117, 0, 0, 1],
      [1.22, 0.174, 0.119, 0, 0, 0.91],
      [1.285, 0.188, 0.127, 0.004, 0, 0.77],
      [1.323, 0.191, 0.128, 0.01, 0, 0.43],
      [1.359, 0.195, 0.123, 0.008, 0, 0.13],
      [1.405, 0.216, 0.111],
      [1.444, 0.206, 0.091],
      [1.473, 0.151, 0.079],
      [1.498, 0.078, 0.062],
    ],
    18,
    0.059,
  )
  if (jacket) {
    loft(1, dark, 0, 0.002, [
      [0.936, 0.207, 0.143, 0, 0, 1],
      [0.967, 0.206, 0.148, 0, 0, 1],
    ])
    loft(2, dark, 0, 0, [
      [1.458, 0.143, 0.089],
      [1.487, 0.106, 0.097],
      [1.538, 0.077, 0.079],
    ])
    loft(
      2,
      0xab9e88,
      0,
      0,
      [
        [0.96, 0.005, 0.149, 0, 0, 1],
        [1.08, 0.005, 0.146],
        [1.19, 0.005, 0.126, 0, 0, 0.99],
        [1.32, 0.005, 0.144],
        [1.476, 0.005, 0.104],
      ],
      6,
    )
  }
  if (id === 1 || id === 3) {
    loft(
      0,
      pants,
      0,
      0,
      [
        [0.827, 0.217, 0.166],
        [0.87, 0.214, 0.159],
        [0.913, 0.207, 0.152],
        [0.98, 0.195, 0.14],
      ],
      16,
      0.05,
    )
    loft(0, 0x563624, 0, 0, [
      [0.954, 0.211, 0.151],
      [0.986, 0.205, 0.148],
    ])
  }
  loft(3, skin, 0, 0.004, [
    [1.461, 0.08, 0.071],
    [1.536, 0.056, 0.055],
    [1.607, 0.062, 0.064, 0.012],
  ])
  loft(3, id === 0 ? 0x203242 : top, 0, 0, [
    [1.461, 0.1, 0.079],
    [1.493, 0.086, 0.082],
    [1.514, 0.072, 0.068],
  ])
  // Chin, jaw, lips, cheek, eye socket, brow and cranial vault.
  loft(
    4,
    skin,
    0,
    0.019,
    [
      [1.536, 0.026, 0.035, 0.045],
      [1.55, 0.048, 0.064, 0.03],
      [1.581, 0.066, 0.081, 0.013],
      [1.617, 0.075, 0.096, 0.003],
      [1.646, 0.078, 0.095],
      [1.663, 0.078, 0.091],
      [1.681, 0.079, 0.1, -0.004],
      [1.707, 0.078, 0.095, -0.007],
      [1.738, 0.072, 0.084, -0.012],
      [1.767, 0.046, 0.05, -0.014],
      [1.776, 0.023, 0.026],
    ],
    18,
  )
  loft(
    4,
    hair,
    0,
    0,
    [
      [1.57, 0.073, 0.062, -0.026],
      [1.67, 0.086, 0.083, -0.021],
      [1.707, 0.088, 0.104, 0.002],
      [1.731, 0.086, 0.112, 0.001, -0.005],
      [1.77, 0.073, 0.086, 0, -0.01],
      [1.795, 0.036, 0.052, 0, -0.019],
    ],
    15,
    0.085,
  )
  if (female) oval(4, hair, 0, id === 1 ? 1.73 : 1.554, -0.081, 0.092, id === 1 ? 0.084 : 0.163, 0.067, 12)
  if (id === 4) oval(4, hair, 0, 1.743, -0.017, 0.111, 0.094, 0.122, 12)
  if (id === 2 || id === 5) {
    oval(4, top, 0, 1.745, 0.001, 0.096, 0.068, 0.112)
    oval(4, top, 0, 1.704, 0.113, 0.093, 0.012, 0.095)
  }
  if (detail) {
    loft(
      4,
      skin,
      0,
      0.112,
      [
        [1.599, 0.012, 0.011],
        [1.609, 0.017, 0.021],
        [1.615, 0.011, 0.026],
        [1.66, 0.006, 0.003],
      ],
      10,
    )
    oval(4, 0x8c493a, 0, 1.582, 0.115, 0.026, 0.0045, 0.004)
    oval(4, 0xaf6050, 0, 1.576, 0.112, 0.019, 0.004, 0.006)
    if (id === 0 || id === 4)
      loft(4, hair, 0, 0.033, [
        [1.528, 0.029, 0.041, 0.03],
        [1.548, 0.054, 0.062, 0.023],
        [1.574, 0.069, 0.071, 0.008],
        [1.602, 0.073, 0.064, -0.012],
      ])
    if (id !== 5 && id !== 2)
      for (let i = 0; i < 12; i++)
        oval(
          4,
          hair,
          0.066 * Math.sin(i * 0.53),
          1.735 + 0.011 * Math.sin(i * 2),
          0.07 * Math.cos(i * 0.53),
          0.026,
          0.039,
          0.038,
        )
    if (id === 3 || id === 5)
      for (const k of [-1, 1]) oval(4, hair, k * 0.074, 1.598, -0.021, 0.026, 0.143, 0.064)
    if (id === 1 || id === 2 || id === 5) {
      // Leather bag and broad strap draped across the shirt.
      loft(2, 0x5b3826, 0, 0, [
        [0.98, 0.024, 0.033, 0.111, 0.16, 1],
        [1.106, 0.023, 0.019, 0.118, 0.092, 0],
        [1.18, 0.022, 0.017, 0.13, 0.04, 0.99],
        [1.32, 0.022, 0.018, 0.139, -0.048],
        [1.433, 0.021, 0.012, 0.081, -0.142],
        [1.476, 0.024, 0.018, 0.028, -0.16],
      ])
      loft(0, 0x734229, 0.192, 0.036, [
        [0.808, 0.047, 0.092],
        [0.854, 0.063, 0.109],
        [0.994, 0.064, 0.118],
        [1.022, 0.058, 0.104],
      ])
      loft(0, 0xaf7144, 0.19, 0.036, [
        [0.94, 0.071, 0.12],
        [0.982, 0.072, 0.12],
      ])
    }
    for (let j = 0; j < 6; j++)
      oval(j < 3 ? 1 : 2, 0xc6bd9e, 0, 1.12 + j * 0.063, 0.118, 0.005, 0.005, 0.006, 6)
    if (id === 2 || id === 3) {
      oval(4, dark, 0, 1.647, 0.12, 0.012, 0.003, 0.003)
      for (const k of [-1, 1]) oval(4, dark, k * 0.074, 1.645, 0.063, 0.006, 0.004, 0.056)
    }
    if (id === 0) oval(2, 0xc1904d, -0.098, 1.366, 0.119, 0.032, 0.012, 0.005)
  }
  for (const k of [-1, 1]) {
    const j = k < 0 ? 5 : 11,
      x = k * 0.097
    if (detail) {
      oval(4, skin, k * 0.077, 1.628, 0.001, 0.015, 0.028, 0.017)
      oval(4, 0x56382a, k * 0.031, 1.657, 0.105, 0.021, 0.003, 0.006)
      oval(4, 0xb4a396, k * 0.032, 1.643, 0.106, 0.015, 0.0048, 0.005)
      oval(4, 0x32241c, k * 0.032, 1.643, 0.111, 0.006, 0.0047, 0.003)
      if (id === 3 || id === 2) oval(4, 0x202632, k * 0.035, 1.642, 0.116, 0.033, 0.019, 0.009)
      if (female) oval(4, 0xd6ae69, k * 0.079, 1.602, 0.008, 0.005, 0.011, 0.005)
    }
    loft(
      j,
      pants,
      x,
      0,
      [
        [0.485, 0.061, 0.069],
        [0.551, 0.066, 0.077, 0.008],
        [0.59, 0.071, 0.073],
        [0.692, 0.078, 0.094, 0.004],
        [0.815, 0.087, 0.106],
        [0.891, 0.092, 0.108, 0, 0, 0.22],
        [0.949, 0.079, 0.091, 0, 0, 0.8],
      ],
      12,
      0.047,
    )
    loft(
      j + 1,
      pants,
      x,
      0,
      [
        [0.095, 0.057, 0.058],
        [0.135, 0.058, 0.061],
        [0.162, 0.052, 0.055],
        [0.225, 0.05, 0.054],
        [0.352, 0.063, 0.078, -0.014],
        [0.417, 0.066, 0.071, -0.012],
        [0.473, 0.061, 0.067, 0, 0, 0.14],
        [0.532, 0.062, 0.071, 0, 0, 0.92],
      ],
      10,
      0.054,
    )
    if (detail) {
      for (let n = 0; n < 3; n++)
        loft(
          j + 1,
          pants,
          x,
          0,
          [
            [0.14 + n * 0.033, 0.053, 0.061],
            [0.153 + n * 0.033, 0.058, 0.067],
            [0.166 + n * 0.033, 0.053, 0.061],
          ],
          9,
          0.045,
        )
      if (jacket)
        loft(j + 4, dark, k * 0.266, 0.015, [
          [0.866, 0.034, 0.039],
          [0.896, 0.039, 0.044],
        ])
    }
    loft(j + 2, white, x, 0, [
      [0.002, 0.052, 0.132, 0.053],
      [0.016, 0.058, 0.141, 0.055],
      [0.03, 0.058, 0.142, 0.055],
    ])
    loft(j + 2, shoe, x, 0, [
      [0.028, 0.057, 0.141, 0.056],
      [0.058, 0.055, 0.137, 0.053],
      [0.078, 0.053, 0.093, 0.016],
      [0.118, 0.049, 0.058, -0.006],
    ])
    if (detail)
      for (let a = 0; a < 4; a++)
        oval(j + 2, white, x, 0.068 + a * 0.006, 0.119 - a * 0.015, 0.031, 0.004, 0.005)
    if (detail) {
      // Welt, toe seam and heel tab.
      loft(j + 2, shoe, x, -0.056, [
        [0.02, 0.037, 0.022],
        [0.067, 0.044, 0.028],
        [0.121, 0.028, 0.016],
      ])
      oval(j + 2, shoe, x, 0.047, 0.159, 0.043, 0.019, 0.032)
    }
    const sleeve = id === 0 || id === 3 || id === 4
    loft(j + 3, sleeve ? top : skin, k * 0.224, 0, [
      [1.087, 0.045, 0.046, 0, k * 0.03],
      [1.16, 0.048, 0.052, 0, k * 0.026],
      [1.276, 0.054, 0.064, 0, k * 0.013],
      // End the bare arm inside the sleeve hem. A full shoulder
      // beneath the fabric showed through during arm swing.
      ...(sleeve
        ? [
            [1.37, 0.066, 0.077],
            [1.409, 0.065, 0.076, 0, -k * 0.013],
            [1.448, 0.059, 0.062, 0, -k * 0.032, 0.25],
            [1.462, 0.041, 0.048, 0, -k * 0.049, 0.7],
          ]
        : [[1.306, 0.046, 0.052, 0, k * 0.011]]),
    ])
    if (!sleeve)
      loft(
        j + 3,
        top,
        k * 0.224,
        0,
        [
          [1.271, 0.061, 0.071, 0, k * 0.014],
          [1.295, 0.065, 0.074, 0, k * 0.012],
          [1.37, 0.072, 0.081],
          [1.422, 0.078, 0.078, 0, -k * 0.018],
          [1.456, 0.063, 0.064, 0, -k * 0.035, 0.26],
          [1.468, 0.023, 0.031, 0, -k * 0.033, 0.72],
        ],
        10,
        0.043,
      )
    loft(
      j + 4,
      sleeve ? top : skin,
      k * 0.254,
      0,
      [
        [0.865, 0.031, 0.033, 0.017, k * 0.012],
        [0.931, 0.036, 0.043, 0.012, k * 0.009],
        [1.052, 0.046, 0.054, 0.005],
        [1.107, 0.045, 0.046, 0, 0, 0.32],
        [1.151, 0.044, 0.047, 0, 0, 0.9],
      ],
      10,
      0.04,
    )
    oval(j + 5, skin, k * 0.266, 0.837, 0.022, 0.027, 0.069, 0.042)
    if (detail) {
      for (let i = 0; i < 4; i++)
        oval(
          j + 5,
          skin,
          k * 0.262,
          0.778 + Math.abs(i - 2) * 0.004,
          -0.005 + i * 0.017,
          0.011,
          0.042,
          0.01,
          6,
        )
      oval(j + 5, skin, k * 0.247, 0.818, 0.056, 0.014, 0.04, 0.014)
      if (k < 0) oval(j + 4, dark, k * 0.266, 0.904, 0.016, 0.038, 0.015, 0.041)
    }
  }
  if (uniform) {
    oval(4, 0x13243e, 0, 1.73, 0, 0.112, 0.074, 0.123)
    oval(4, 0x0c1528, 0, 1.712, 0.109, 0.098, 0.009, 0.094)
    oval(4, 0xe2bc69, 0, 1.748, 0.117, 0.021, 0.021, 0.008)
    oval(2, 0xe6bc64, 0.088, 1.357, 0.14, 0.024, 0.031, 0.009)
    loft(0, 0x171923, 0, 0, [
      [0.933, 0.201, 0.139],
      [0.996, 0.195, 0.141],
    ])
    oval(0, 0x181c25, 0.186, 0.918, 0, 0.052, 0.091, 0.069)
  }
  const geo = new T.BufferGeometry()
  for (const [key, arr, n] of [
    ['position', position, 3],
    ['color', color, 3],
    ['skinWeight', weights, 4],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(arr, n))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(bones, 4))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  geo.userData.scale = [width, adults[id][5], width]
  return geo
}
export function character(
  geometry = body(),
  material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 }),
) {
  const mesh = new T.SkinnedMesh(geometry, material)
  const bones = []
  for (const [name, parent, x, y, z] of joints) {
    const bone = new T.Bone()
    bone.name = name
    bone.position.set(x, y, z)
    if (parent >= 0) {
      const [, , a, b, c] = joints[parent]
      bone.position.sub(new T.Vector3(a, b, c))
      bones[parent].add(bone)
    } else mesh.add(bone)
    bones.push(bone)
  }
  mesh.bind(new T.Skeleton(bones))
  mesh.scale.fromArray(geometry.userData.scale)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.layers.set(1)
  mesh.frustumCulled = false
  return mesh
}

// Continuous phase is distance travelled, not wall clock. During stance
// the foot moves backwards at root speed. Solve hip and knee as a 2-link IK.
export function pose(
  mesh,
  { state = 'idle', distance = 0, time = 0, blend = state === 'walk' ? 1 : 0, look = 0, progress = 0 },
) {
  const b = mesh.skeleton.bones,
    run = state === 'run' || state === 'flee'
  const entry = state === 'entry' ? T.MathUtils.smoothstep(progress, 0.11, 0.89) : 0
  const seat = state === 'sit' ? 1 : entry
  const jump = state === 'jump' ? Math.sin(Math.PI * progress) : 0
  const weight = run ? 1 : blend
  const stride = run ? 0.86 : 0.57,
    phase = (distance / mesh.scale.z / (stride * 2)) % 1
  const swing = Math.cos(phase * tau) * weight
  const panic = state === 'react' ? 1 : 0
  const sway = Math.sin(time * 1.8)
  const height =
    0.927 - 0.038 * weight - 0.043 * weight * Math.cos(phase * tau * 2) - 0.38 * seat - 0.049 * panic
  b[0].position.set(0.012 * sway * (1 - weight), height + 0.48 * jump, -0.12 * seat)
  b[0].rotation.x = 0
  b[0].rotation.y = swing * 0.089 + entry * 1.52
  b[1].rotation.set(
    0.031 * sway + 0.18 * Number(run) + 0.31 * jump + 0.14 * seat,
    -swing * 0.18 + (state === 'turn' ? progress * 1.57 : 0),
    0.018 * sway,
  )
  b[2].rotation.y = look * 0.24
  b[4].rotation.set(0.049 * Math.sin(time * 2.03) - panic * 0.13, look * 0.74 + 0.07 * sway, 0.042 * sway)
  for (const j of [5, 11]) {
    const k = j === 5 ? -1 : 1,
      t = (phase + (k > 0 ? 0.5 : 0)) % 1
    const swingTime = Math.max(0, 2 * t - 1)
    const reach = (t < 0.5 ? 0.5 - 2 * t : -0.5 * Math.cos(Math.PI * swingTime)) * stride * weight
    const lift = Math.sin(swingTime * Math.PI) * (run ? 0.265 : 0.125) * weight
    const dy = height - 0.07 - lift
    const bend = Math.acos(T.MathUtils.clamp(Math.hypot(reach, dy) / 0.86, 0, 1))
    const hip = -Math.atan2(reach, dy) - bend
    b[j].rotation.x = T.MathUtils.lerp(hip, -1.55, seat) - jump * 0.56
    b[j + 1].rotation.x = T.MathUtils.lerp(2 * bend, 1.48, seat) + jump * 0.8
    b[j + 2].rotation.x = -b[j].rotation.x - b[j + 1].rotation.x + 0.21 * lift
    b[j + 3].rotation.set(
      k * swing * (run ? 0.81 : 0.41) - panic * 0.55 - seat * 0.39,
      0.06 * k,
      k * (0.057 + 0.036 * sway + 0.47 * panic),
    )
    b[j + 4].rotation.x =
      -0.24 -
      0.12 * Math.cos(time * 1.46 + k) +
      0.11 * sway -
      0.8 * Number(run) -
      0.73 * panic -
      0.64 * seat -
      (state === 'talk' && k < 0 ? 0.69 + 0.3 * Math.sin(time * 4) : 0)
    if (state === 'photo' || state === 'load' || (state === 'request' && k > 0)) {
      b[j + 3].rotation.x = state === 'request' ? -2.6 : state === 'load' ? -0.72 : -1.06
      b[j + 4].rotation.x = state === 'photo' ? -1.76 : -0.63
      b[j + 3].rotation.z = k * (0.23 + 0.2 * Math.sin(time * 4))
    }
    if (state === 'phone' && k < 0) {
      b[j + 3].rotation.x = -0.42
      b[j + 4].rotation.x = -2.39
      b[j + 3].rotation.z = 0.12
      b[4].rotation.x = 0.18
    }
    if (state === 'shop') b[4].rotation.y = 0.64
    b[j + 5].rotation.z = k * 0.071 * sway
  }
}
