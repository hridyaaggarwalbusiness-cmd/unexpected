import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { bridge as B } from '../config.js'

// Rock breakwater, a concrete abutment, and the elevated city exit.
export function landing(scene, road) {
  const end = B.length,
    y = road.elevation(end)
  const group = new T.Group()
  scene.add(group)
  const material = new T.MeshStandardMaterial({ roughness: 0.83 })
  const works = new Pool(group, new T.BoxGeometry(), material, 530)
  const rock = new Pool(group, new T.DodecahedronGeometry(1, 0), material, 90)
  works.box(0, y * 0.5 - 1.25, -end - 129, 24, y - 1.65, 258, 0x737073)
  works.box(0, 9, -end - 117, 159, 21, 207, 0x655f54)
  for (const side of [-1, 1]) {
    for (let j = 0; j < 42; j++) {
      const a = j * 0.76
      rock.box(
        side * (13 + j * 1.66),
        8 + 6 * Math.sin(a),
        -end - 14 + 6 * Math.sin(a * 4.23),
        7,
        8,
        13,
        0x524a45,
        a,
        3 * a,
      )
    }
    works.box(32 * side, y * 0.5 - 5, -end - 135, 44, y - 10, 170, 0x857770)
    for (let j = 0; j < 15; j++) {
      const z = -end - 4 - j * 10
      const h = road.elevation(-z)
      works.box(side * 11.8, h - 2.5, z, 1.3, 6, 9.99, 0x807976)
      works.box(side * 10.3, h - 0.27, z, 2.83, 0.36, 10, 0x867d76)
      works.box(side * 10.1, h + 0.02, z, 1.64, 0.08, 9.44, 0x555455)
      works.box(side * 9.97, h + 0.49, z, 1.23, 1.04, 0.35, 0x7f8380)
      works.box(side * 10.97, h + 0.56, z, 0.22, 1.34, 10, 0x737776)
      if (j % 2 === 0) works.box(side * 10.82, h + 0.94, z, 0.27, 0.14, 4, 0xe9bc70)
    }
    // Ribbed seawall, steel fenders and salt-darkened tidal band.
    for (let i = 0; i < 18; i++) {
      const x = side * (4.5 + 9 * i)
      works.box(x, 6.4, -end - 12.8, 8.94, 13.2, 3.5, 0x4b4e50)
      works.box(x, 14.8, -end - 12.8, 8.94, 4.3, 3.66, 0x918982)
      works.box(x, 8.8, -end - 10.91, 0.96, 17.8, 1.36, 0x353337)
      works.box(x, 16.75, -end - 10.79, 1.16, 0.45, 1.6, 0xd6ae66)
    }
    for (let i = 0; i < 6; i++) {
      const x = side * (1.1 + i * 1.85)
      works.box(x, y * 0.5, -end + 0.52, 1.77, y - 5, 1.62, 0x696565)
      works.box(x, y - 5.6, -end + 1.15, 1.8, 0.45, 2.1, 0x403f42)
      works.box(x, y - 12, -end + 1.07, 1.79, 0.31, 2.2, 0x514b4b)
    }
    // Cable sockets and overhead wayfinding support.
    works.box(side * 10.69, y + 3.2, -end, 1.7, 10.35, 4.3, 0x9a908a)
    works.box(side * 10.69, y + 7.67, -end, 1.96, 1.63, 4.52, 0xb8472e)
    works.box(side * 9.41, y + 5.28, -end - 4, 0.46, 11.3, 0.62, 0x455667)
    works.beam(9.45 * side, y + 7.17, -end - 4, 5.64 * side, y + 10.6, -end - 4, 0.28, 0x475865)
  }
  for (const a of [9.12, 10.69]) works.box(0, y + a, -end - 4, 19.4, 0.21, 0.38, 0x42515a)
  for (let j = -9; j < 9; j++) works.beam(j, y + 9.11, -end - 4, j + 1, y + 10.6, -end - 4, 0.11, 0x596772)
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#125354'
  ctx.fillRect(0, 0, 1024, 256)
  ctx.strokeStyle = ctx.fillStyle = '#fff'
  ctx.lineWidth = 6
  ctx.strokeRect(12, 12, 1000, 232)
  ctx.textAlign = 'center'
  ctx.font = 'bold 98px Arial'
  ctx.fillText('Port Azure', 512, 121)
  ctx.font = 'bold 54px Arial'
  ctx.fillText('W A T E R F R O N T', 512, 196)
  ctx.font = 'bold 124px Arial'
  for (const x of [100, 924]) ctx.fillText('↑', x, 158)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(new T.PlaneGeometry(11, 2.75), new T.MeshBasicMaterial({ map }))
  panel.position.set(0, y + 9.86, -end - 3.74)
  group.add(panel)
  works.flush()
  rock.flush()
  return (s) => {
    group.visible = s > end - 950
  }
}
