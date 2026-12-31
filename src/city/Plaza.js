import * as T from 'three'
import { BORDER } from './Network.js'

// A setback in the east frontage opens the sightline to the civic clock.
export function piazza({ batch, put, structure, metal, detail, trunk, tree, kit }) {
  const s = BORDER + 442,
    x = 32
  const terra = 0xc39978,
    stone = 0xe1d0b7,
    iron = 0x364345
  put(structure, x, s, -0.27, 39, 0.82, 59, 0xbcafa0, 339)
  for (let j = -6; j <= 6; j++) put(detail, x, s + 4 * j, 0.15, 37, 0.021, 0.084, stone, 110)
  const drum = batch(new T.CylinderGeometry(1, 1, 1, 32), new T.MeshStandardMaterial({ roughness: 0.56 }), 14)
  put(drum, 24, s, 0.34, 5, 0.48, 5, stone, 185)
  put(drum, 24, s, 0.61, 4.66, 0.09, 4.66, 0x41888a, 189)
  for (const [h, r] of [
    [1.5, 1.14],
    [2.32, 2.27],
    [3.34, 0.46],
    [4.3, 1.31],
    [4.9, 0.25],
  ])
    put(drum, 24, s, h, r, r > 1.3 ? 0.19 : 1.73, r, stone, 202)
  for (let j = 0; j < 14; j++) {
    const a = (Math.PI * 2 * j) / 14
    put(metal, 24 + 2.23 * Math.cos(a), s + 2.23 * Math.sin(a), 1.43, 0.019, 1.68, 0.023, 0xadd3d7, 87)
  }
  for (const z of [-21, -14, 14, 21]) {
    tree(17, s + z, 0, 1.22)
    tree(36, s + z, 0, 1.06)
    for (const h of [0.6, 0.94])
      put(detail, 21, s + z, h, h === 0.6 ? 0.63 : 0.12, h === 0.6 ? 0.09 : 0.55, 2.87, 0x754e34, 115)
    for (const k of [-1, 1]) put(metal, 21, s + z + k, 0.36, 0.41, 0.46, 0.11, iron, 94)
    kit.benches.push({ x: 21.23, s: s + z, yaw: 1.57 })
  }
  put(structure, 42, s, 12, 8.5, 24, 8.5, terra, 712)
  for (const y of [3, 8, 12]) {
    for (const k of [-1, 1]) {
      put(detail, 37.68, s + k * 1.59, y, 0.17, 2.36, 0.95, iron, 179)
      put(detail, 37.61, s + k * 1.59, y - 1.23, 0.42, 0.19, 1.36, stone, 176)
    }
  }
  for (let j = 0; j < 4; j++)
    put(structure, 36.7 - j * 0.41, s, 0.54 - j * 0.11, 0.58, 0.22, 6.29, stone, 143)
  for (const h of [1, 14, 22.7, 24, 30.2]) put(structure, 42, s, h, 9.37, 0.49, 9.37, stone, 589)
  for (const k of [-1, 1])
    for (const z of [-1, 1]) {
      put(structure, 42 + k * 3.76, s + z * 3.76, 15, 0.99, 30, 0.99, stone, 479)
    }
  const cap = batch(
    new T.ConeGeometry(1, 1, 4),
    new T.MeshStandardMaterial({ roughness: 0.44, metalness: 0.48 }),
    4,
  )
  put(cap, 42, s, 34, 6.87, 8, 6.87, 0x448579, 636, Math.PI / 4)
  put(trunk, 42, s, 38, 0.089, 3, 0.089, iron, 573)
  put(drum, 42, s, 27, 1.64, 3.33, 1.64, 0x83612b, 306)
  // Reusable enamel dial on three faces.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')
  g.translate(128, 128)
  g.fillStyle = '#f8ebcf'
  g.fillRect(-128, -128, 256, 256)
  g.strokeStyle = g.fillStyle = '#333635'
  g.lineWidth = 12
  g.beginPath()
  g.arc(0, 0, 122, 0, Math.PI * 2)
  g.stroke()
  for (let i = 0; i < 60; i++) {
    g.fillRect(-2, -110, i % 5 ? 3 : 6, i % 5 ? 7 : 21)
    g.rotate(Math.PI / 30)
  }
  g.rotate(-0.86)
  g.fillRect(-5, -64, 10, 74)
  g.rotate(2.13)
  g.fillRect(-3, -95, 6, 107)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const face = batch(new T.CircleGeometry(1, 32), new T.MeshStandardMaterial({ map }), 4)
  for (const a of [0, -Math.PI / 2, Math.PI])
    put(face, 42 + 4.29 * Math.sin(a), s - 4.29 * Math.cos(a), 18.41, 2.61, 2.61, 1, 0xffffff, 426, a)
}
