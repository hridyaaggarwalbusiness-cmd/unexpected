import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Shop coordinates are relative to the door. Positive v points into the shop.
// All fixtures stream from the same spatial cells as their building.
export function interiors(batch, kit) {
  const wood = new T.MeshStandardMaterial({ roughness: 0.51, metalness: 0.06 })
  const furniture = batch(new RoundedBoxGeometry(1, 1, 1, 1, 0.062), wood, 590, false)
  const steel = new T.MeshStandardMaterial({ metalness: 0.79, roughness: 0.24 })
  const disk = batch(new T.CylinderGeometry(0.5, 0.5, 1, 32), steel, 99, false)
  const oval = batch(new T.SphereGeometry(0.5, 12, 9), wood, 112, false)
  const mirror = batch(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ metalness: 1, roughness: 0.045 }),
    16,
    false,
  )
  const floor = batch(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({
      roughness: 0.55,
      roughnessMap: kit.rough ?? null,
      metalness: 0.15,
    }),
    64,
    false,
  )
  // Bake strip light falloff and perimeter occlusion in room coordinates.
  // Tile seams stay metre-sized regardless of the parcel's aspect ratio.
  floor.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec4 room;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       vec2 extent=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
       room=vec4(position.xz*extent,extent);`,
      )
    shader.fragmentShader =
      'varying vec4 room;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
       vec2 margin=room.zw*.5-abs(room.xy);
       vec2 grout=abs(fract(room.xy*.86)-.5);
       float seam=1.-smoothstep(.002,.005+fwidth(grout.x)+fwidth(grout.y),min(grout.x,grout.y));
       float strip=abs(room.x)-room.z*.305;
       float bulb=exp(-strip*strip*.31);
       float ambient=.77+.23*smoothstep(0.,1.3,min(margin.x,margin.y));
       diffuseColor.rgb*=ambient*(.76+.23*bulb-.17*seam);
       roughnessFactor=clamp(.36+roughnessFactor*.28+.23*seam,.32,.91);
       totalEmissiveRadiance+=vec3(.13,.108,.078)*bulb*diffuseColor.rgb;`,
      )
  }
  const torso = batch(
    new T.LatheGeometry(
      [
        [0.124, 0],
        [0.172, 0.065],
        [0.136, 0.27],
        [0.208, 0.54],
        [0.18, 0.59],
        [0.067, 0.64],
        [0.057, 0.69],
      ].map(([x, y]) => new T.Vector2(x, y)),
      12,
    ),
    wood,
    15,
    false,
  )
  const cloth = batch(
    new T.LatheGeometry(
      [
        [0.22, 0],
        [0.209, 0.046],
        [0.198, 0.41],
        [0.24, 0.68],
        [0.227, 0.73],
        [0.091, 0.79],
        [0.081, 0.84],
      ].map(([x, y]) => new T.Vector2(x, y)),
      12,
    ),
    wood,
    165,
    false,
  )
  return (at, l, { metal, glass, glow, detail }) => {
    const { width: w, depth: d, solids } = l.interior
    const bank = l.type === 'bank',
      boutique = ['clothing', 'beach-entrance'].includes(l.type)
    const dark = 0x192c38,
      gold = 0xc89b58,
      oak = 0xab7046,
      stone = 0xece4ce
    const tint = bank ? 0x14384b : boutique ? 0x915240 : l.type === 'garage' ? 0x253140 : 0x216158
    function add(pool, u, v, y, x, h, z, color, rx = 0) {
      at(pool, 4 + v, 0.19 + y, x, h, z, color, 52, rx, u)
    }
    function solid(u, v, x, z) {
      solids.push([u - x / 2, v - z / 2, u + x / 2, v + z / 2])
    }
    const rear = d - 0.43
    add(floor, 0, d / 2, 0.006, w - 0.43, 0.012, d - 0.49, bank ? 0xc7c3b3 : boutique ? 0xc69a70 : 0xa1aba7)
    add(detail, 0, rear, 1.54, w - 0.56, 3, 0.18, tint)
    add(glow, 0, d - 1, 2.91, w - 0.81, 0.067, 0.19, bank ? 0xe8ffff : 0xffdc93)
    for (const k of [-1, 1]) {
      add(glow, k * w * 0.305, d * 0.5, 2.94, 0.106, 0.061, d - 0.9, bank ? 0xc1e8ff : 0xffdfa2)
      add(metal, k * (w * 0.5 - 0.24), d * 0.5, 0.09, 0.084, 0.18, d - 0.61, dark)
    }
    if (bank) {
      // Blue stone teller wall with brass reveals, service windows and stools.
      for (let j = 0; j < 3; j++) {
        const u = -w * 0.29 + j * 2.45,
          v = j ? 9.48 : 4.2
        if (j) {
          add(furniture, u, v, 0.58, 2.45, 1.15, 0.78, dark)
          solid(u, v, 2.45, 0.78)
        }
        add(metal, u, v, 1.114, 2.46, 0.083, 0.92, gold)
        add(glass, u, v, 1.98, 2.36, 1.42, 0.074, 0x9fcad1)
        for (const k of [-1, 1]) add(metal, u + k * 1.18, v, 1.97, 0.053, 1.62, 0.082, gold)
        add(furniture, u, v + 0.89, 0.51, 0.56, 0.16, 0.47, dark)
        add(furniture, u, v + 1.08, 0.84, 0.56, 0.79, 0.13, dark)
      }
      for (const u of [-2.15, 2.15]) {
        for (const v of [4.75, 7.64]) {
          add(disk, u, v, 0.045, 0.41, 0.09, 0.41, 0x93876e)
          add(disk, u, v, 0.49, 0.054, 0.91, 0.054, gold)
          add(oval, u, v, 0.96, 0.115, 0.115, 0.115, gold)
        }
        add(furniture, u, 6.18, 0.84, 0.06, 0.093, 2.91, 0x7f3033)
        solid(u, 6.18, 0.15, 2.91)
      }
      // Vault door, concentric steel faces and eight radial locking bolts.
      const vault = 3.94
      add(detail, vault, rear - 0.24, 1.47, 4.4, 2.93, 0.38, 0x66737c)
      for (const [r, z, color] of [
        [2.78, 0.47, dark],
        [2.56, 0.58, 0x788896],
        [2.22, 0.68, 0x36495c],
        [2.1, 0.78, 0x92a2a8],
        [0.57, 0.93, gold],
      ])
        add(disk, vault, rear - z, 1.48, r, 0.18, r, color, Math.PI / 2)
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4
        add(
          disk,
          vault + 0.9 * Math.cos(a),
          rear - 0.915,
          1.48 + 0.9 * Math.sin(a),
          0.14,
          0.11,
          0.14,
          dark,
          Math.PI / 2,
        )
      }
      solid(vault, rear - 0.71, 4.44, 0.93)
      // The terminal has a clear 1.5 m approach on both sides.
      add(furniture, 0, 8.18, 0.55, 0.95, 1.1, 0.59, dark)
      add(metal, 0, 8.05, 1.27, 1.08, 0.69, 0.12, 0x10212c, -0.25)
      add(glow, 0, 7.97, 1.28, 0.92, 0.55, 0.031, 0x3ad4cc, -0.25)
      for (let i = 0; i < 3; i++) add(detail, 0, 7.91, 1.19 + i * 0.083, 0.62, 0.028, 0.072, 0xe2ffff)
      solid(0, 8.18, 1.09, 0.68)
      for (let j = 0; j < 3; j++) {
        const u = w * 0.5 - 1,
          v = 5.7 + j * 1.13
        add(furniture, u, v, 0.42, 0.92, 0.44, 1.04, 0x324d5a)
        add(furniture, u + 0.39, v, 0.87, 0.19, 0.81, 1.04, 0x324d5a)
      }
      solid(w * 0.5 - 1, 6.83, 1, 3.51)
    } else if (boutique) {
      for (const u of [-3, 0, 3]) {
        add(metal, u, rear - 0.18, 1.48, 2.64, 2.75, 0.17, gold)
        add(mirror, u, rear - 0.29, 1.48, 2.52, 2.64, 0.05, 0xe4eff0)
        add(glow, u - 1.16, rear - 0.34, 1.48, 0.039, 2.61, 0.03, 0xffdfba)
      }
      for (const u of [-2.71, 2.71]) {
        const v = 9.32
        solid(u, v, 2.23, 1.51)
        add(furniture, u, v, 0.4, 2.27, 0.76, 1.48, oak)
        for (let k = 0; k < 3; k++)
          for (let j = 0; j <= k + 1; j++)
            add(
              furniture,
              u + (k - 1) * 0.66,
              v,
              0.81 + 0.089 * j,
              0.57,
              0.09,
              0.74,
              [0xd1a489, 0x426887, stone][k],
            )
      }
      for (const u of [3.5, 5.12]) {
        const skin = 0xe9d6b8
        add(disk, u, 1, 0.073, 0.92, 0.132, 0.92, 0x826746)
        solid(u, 1, 0.88, 0.86)
        add(oval, u, 1, 1.805, 0.21, 0.29, 0.227, skin)
        add(torso, u, 1, 0.978, 1.08, 1, 0.74, u < 4 ? 0x2c586d : 0xb4583b)
        for (const k of [-1, 1]) {
          add(oval, u + k * 0.235, 1, 1.25, 0.096, 0.738, 0.12, skin)
          add(oval, u + k * 0.099, 1, 0.59, 0.164, 0.98, 0.196, dark)
        }
      }
      for (const u of [2.2, 5.3]) {
        for (let i = 0; i < 12; i++) {
          const v = 2.97 + i * 0.278
          add(cloth, u, v, 0.83, 1.28, 1, 0.29, [0xa55a47, 0x345365, 0xe6d8be, 0x417064][i % 4])
          add(metal, u, v, 1.718, 0.036, 0.18, 0.029, gold)
        }
      }
    } else if (l.type === 'garage' || l.type === 'dealership') {
      for (let j = -2; j <= 2; j++) {
        add(disk, 2.07 * j, rear - 0.25, 1.52, 1.12, 0.34, 1.12, 0x212733, Math.PI / 2)
        add(disk, 2.07 * j, rear - 0.48, 1.52, 0.81, 0.21, 0.81, j % 2 ? gold : 0xa9bac9, Math.PI / 2)
      }
    } else if (l.type === 'delivery') {
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 1 + (i % 3); j++)
          add(furniture, i - 2.5, rear - 0.64, 0.45 + j * 0.88, 0.98, 0.86, 1.18, 0xbe9266)
      solid(0, rear - 0.62, 6, 1.22)
    } else if (l.type === 'marina-rental') {
      for (const u of [-4, -2, 0, 2, 4])
        add(oval, u, rear - 0.38, 1.4, 0.75, 2.66, 0.24, u % 4 ? 0xefa55b : 0xfcf0d9)
    } else if (l.type === 'passenger-pickup') {
      for (let i = 0; i < 4; i++) add(furniture, 2 * i - 3, rear - 0.38, 1.6, 1.8, 1.87, 0.13, gold)
    } else {
      for (let j = 0; j < 3; j++) {
        add(detail, 0, rear - 0.27, 0.74 + j * 0.57, w - 1, 0.082, 0.48, oak)
        for (let i = -9; i <= 9; i++)
          add(
            oval,
            i * 0.64,
            rear - 0.35,
            0.94 + j * 0.57,
            0.173,
            0.35,
            0.17,
            [0xeddabe, 0x754435, 0x295445][(i + j + 9) % 3],
          )
      }
    }
  }
}
