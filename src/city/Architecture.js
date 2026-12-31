// Parcel builder, metres. Front is at depth 4, the footway ends at 0.
import { storefront } from './Places.js'

const stone = 0xddd5bc,
  plaster = 0xf3e6cb,
  iron = 0x2d393c,
  teak = 0x976744,
  tile = 0xad5135
const families = {
  villa: [2, 3, 14, 0xecc395, 'CASA SOLE'],
  pension: [3, 5, 16, 0xe2ac88, 'PENSIONE'],
  loggia: [4, 6, 17, 0xdbc7a0, 'LOGGIA'],
  hotel: [6, 10, 21, 0xf6ead1, 'MIRAMARE'],
  office: [9, 16, 19, 0x9ca9ac, 'STUDIO'],
  spire: [15, 23, 22, 0x88a2a9, 'TORRE VELA'],
  gallery: [3, 5, 16, 0xd8b98c, 'GALLERIA'],
  loft: [4, 7, 19, 0xb5795e, 'ATELIER'],
  cafe: [2, 3, 14, 0xe6d3b5, 'CAFFÈ'],
  depot: [2, 3, 23, 0x97a5a1, 'CANTIERE'],
}
const selections = {
  Residential: ['villa', 'pension', 'loggia', 'villa'],
  Downtown: ['office', 'loft', 'gallery', 'spire', 'office'],
  Waterfront: ['loggia', 'pension', 'hotel', 'cafe'],
  Beach: ['cafe', 'villa', 'pension'],
  Industrial: ['depot', 'loft', 'depot'],
}
export function architecture({
  arch,
  windowBay,
  road,
  kit,
  structure,
  detail,
  blocks,
  glass,
  metal,
  trunk,
  glow,
  sign,
  pick,
  rng,
}) {
  return function build(at, angle, w, zone, lot, side) {
    const family =
      lot?.type === 'delivery'
        ? 'depot'
        : lot?.type === 'beach-entrance'
          ? 'cafe'
          : lot?.type === 'passenger-pickup'
            ? 'hotel'
            : lot?.type === 'dealership'
              ? 'gallery'
              : pick(selections[zone])
    const [min, max, depth, tint, title] = families[family]
    const floors = min + Math.floor(rng() * (max - min + 1))
    const villa = family === 'villa',
      tower = family === 'spire',
      modern = tower || family === 'office',
      shed = family === 'depot'
    const trim = pick([stone, plaster, 0xc8c3b3]),
      base = pick([tint, tint, trim])
    const cloth = pick([0x963a28, 0x286359, 0xb38643, 0x365766, 0x872f35])
    const height = 3.43 * floors,
      mid = 4 + depth * 0.5
    const span = w / 2,
      bays = Math.round(w / 3.35)
    const point = (z, u) => at(null, z, 0, 0, 0, 0, 0, 0, 0, u)
    if (lot) kit.locations.push(storefront(road, lot, point, w, depth, side))
    else {
      const [x, s] = point(mid, 0)
      const vertical = Math.abs(Math.sin(angle)) > 0.5
      kit.obstacles.push([x, s, vertical ? depth : w, vertical ? w : depth])
    }
    // The upper volume bridges an actual open ground storey.
    at(blocks, mid, (height + 3.43) * 0.5, w, height - 3.43, depth, base, 705)
    at(structure, mid, 3.37, w + 0.37, 0.32, depth + 0.58, trim, 315)
    at(structure, mid, -0.18, w, 0.74, depth, stone, 315)
    at(structure, 4 + depth - 0.13, 1.73, w, 3.42, 0.26, base, 390)
    for (const k of [-1, 1]) {
      at(structure, mid, 1.73, 0.22, 3.42, depth, base, 390, 0, k * (span - 0.11))
      at(metal, 3.82, height / 2, 0.099, height, 0.106, iron, 128, 0, k * (span - 0.26))
    }
    at(structure, 1.98, -0.23, w + 0.29, 0.78, 4.19, stone, 220)
    // Entry steps, a stone threshold and recessed display glazing.
    for (let j = 0; j < 2; j++) at(detail, 3.53 + j * 0.26, 0.157 + j * 0.02, 3.1, 0.045, 0.31, plaster, 69)
    const opening = lot ? 1.45 : 1
    for (const k of [-1, 1]) {
      const pane = span - opening - 0.21
      if (zone !== 'Residential' || lot)
        at(
          lot ? glass : windowBay,
          4,
          1.71,
          pane,
          2.95,
          0.079,
          lot ? 0x7fa0a9 : 0x364951,
          176,
          0,
          k * (opening + pane / 2),
        )
      for (let j = 0; j < 3; j++)
        at(metal, 3.93, 1.71, 0.084, 3.06, 0.14, iron, 119, 0, k * (opening + (j * pane) / 3))
      at(detail, 3.78, 1.1, 0.044, 0.55, 0.072, 0xc19b56, 71, 0, k * opening)
      at(structure, 3.96, 0.33, pane, 0.31, 0.32, trim, 135, 0, k * (opening + pane / 2))
    }
    if (!lot) at(structure, 4.55, 1.71, 2.1, 3, 0.15, teak, 158)
    else {
      at(detail, 8.2, 0.73, 3.2, 1.08, 0.76, teak, 101, 0, -w * 0.29)
      at(metal, 8.2, 1.28, 3.21, 0.06, 0.78, iron, 88, 0, -w * 0.29)
      at(glow, 6.7, 3.16, w * 0.73, 0.047, 0.13, 0xffeac7, 105)
      at(detail, depth + 3.54, 1.54, w - 0.9, 2.4, 0.56, teak, 100)
      for (let row = 0; row < 3; row++) {
        at(detail, depth + 3.19, 0.78 + row * 0.61, w - 0.91, 0.049, 0.55, stone, 90)
        for (let j = 0; j < 10; j++)
          at(
            detail,
            depth + 3.05,
            1 + row * 0.61,
            0.29,
            0.39,
            0.25,
            pick([cloth, iron, plaster, teak]),
            66,
            0,
            (j - 4.5) * 0.83,
          )
      }
      const solids = kit.locations.at(-1).interior.solids
      solids.push([-span + 0.38, depth - 0.94, span - 0.38, depth - 0.21])
      // Fit-out shares the local collision frame. Keep the centre aisle open.
      at(detail, 8.01, 1.53, 0.51, 0.36, 0.061, iron, 79, 0, -w * 0.29)
      at(metal, 8.07, 1.41, 0.079, 0.27, 0.082, iron, 79, 0, -w * 0.29)
      if (lot.type === 'clothing' || lot.type === 'convenience') {
        for (const u of [2.2, 5.3]) {
          solids.push([u - 0.56, 2.63, u + 0.56, 6.52])
          at(detail, 8.58, 0.31, 1.12, 0.23, 3.85, teak, 98, 0, u)
          for (const z of [6.8, 10.31]) at(metal, z, 1.14, 0.061, 1.67, 0.061, iron, 93, 0, u)
          if (lot.type === 'clothing') {
            at(metal, 8.57, 1.99, 0.07, 0.061, 3.68, iron, 93, 0, u)
            for (let j = 0; j < 12; j++) {
              const fabric = [0xb06e56, 0xe7e1c9, cloth, 0x264757][j % 4]
              at(detail, 6.97 + j * 0.279, 1.36, 0.54, 1.02, 0.149, fabric, 84, 0, u)
              at(detail, 6.97 + j * 0.279, 1.69, 0.81, 0.3, 0.149, fabric, 84, 0, u)
            }
          } else
            for (let row = 0; row < 4; row++) {
              at(detail, 8.58, 0.61 + row * 0.39, 1.08, 0.06, 3.79, stone, 89, 0, u)
              for (let j = 0; j < 11; j++)
                at(
                  trunk,
                  6.99 + j * 0.31,
                  0.78 + row * 0.39,
                  0.099,
                  0.27,
                  0.099,
                  [cloth, iron, tile][j % 3],
                  74,
                  0,
                  u - 0.38,
                )
            }
        }
      }
      if (lot.type === 'bank') {
        for (let j = 0; j < 3; j++) {
          const u = 2.8 + j * 1.74
          at(metal, 6.95, 1.46, 1.58, 2.52, 0.83, 0x3b5662, 90, 0, u)
          at(glow, 6.51, 1.65, 0.91, 0.59, 0.08, 0x71c1d1, 76, 0, u)
          at(detail, 6.33, 1.19, 0.82, 0.12, 0.39, iron, 74, 0, u)
          solids.push([u - 0.79, 2.13, u + 0.79, 3.4])
        }
      }
      if (lot.type.includes('cafe') || lot.type === 'passenger-pickup') {
        for (const z of [7, 10.2]) {
          const u = 4.1
          at(trunk, z, 0.97, 0.79, 0.106, 0.79, teak, 101, 0, u)
          at(trunk, z, 0.56, 0.098, 0.81, 0.098, iron, 91, 0, u)
          for (const k of [-1, 1]) {
            at(trunk, z, 0.6, 0.34, 0.12, 0.34, cloth, 87, 0, u + k * 1.07)
            at(trunk, z, 0.39, 0.076, 0.42, 0.076, iron, 87, 0, u + k * 1.07)
          }
          solids.push([u - 1.4, z - 4.78, u + 1.4, z - 3.22])
        }
      }
      if (lot.type === 'dealership' || lot.type === 'garage') {
        const [x, s] = point(9, 2.6)
        kit.parked.push({
          x,
          s,
          yaw: side * 1.2,
          model: lot.type === 'garage' ? 'suv' : 'sport',
          id: 4,
          display: true,
        })
        const interior = kit.locations.at(-1).interior
        interior.solids.push([-0.1, 3.1, 5.3, 6.9])
        for (const k of [-1, 1]) {
          at(metal, 9, 0.25, 5.31, 0.12, 0.45, 0x697383, 96, 0, 2.6 + k * 0.49)
          if (lot.type === 'garage') {
            at(metal, 9 + k * 1.91, 1.61, 0.38, 2.86, 0.42, 0x35628c, 96, 0, 2.6)
            at(detail, 9 + k * 1.91, 1.97, 0.4, 0.33, 0.46, 0xe6a435, 96, 0, 2.6)
          }
        }
      }
    }
    if (villa || family === 'pension' || family === 'cafe') {
      for (const k of [-1, 1]) {
        // Dual pitch and ridge cap. Positive local Z faces the street.
        at(
          structure,
          mid + k * depth * 0.25,
          height + 1.05,
          w + 0.91,
          0.26,
          depth * 0.54,
          tile,
          384,
          -k * 0.245,
        )
        at(structure, mid + k * depth * 0.25, height + 0.42, w, 0.88, depth * 0.51, trim, 310)
      }
      at(structure, mid, height + 1.94, w + 0.6, 0.23, 0.31, tile, 292)
      at(structure, mid + 1, height + 1.2, w - 0.4, 1.91, depth * 0.39, base, 297)
      at(structure, mid, height + 2.02, 0.79, 2.57, 0.72, base, 271, 0, span * 0.51)
    } else {
      at(structure, mid, height, w + 0.61, 0.46, depth + 0.51, trim, 414)
      const cap = tower ? 6.86 : 1.64
      at(
        tower ? blocks : structure,
        mid,
        height + cap * 0.5,
        w * 0.63,
        cap,
        depth * 0.68,
        modern ? 0x546975 : stone,
        565,
      )
      if (tower) {
        at(trunk, mid, height + 10, 0.11, 10, 0.11, iron, 534)
        at(glow, mid, height + 15, 0.3, 0.32, 0.3, 0xff7652, 480)
      }
      for (let i = 0; i < 3; i++) {
        at(structure, 6, height + 0.82, 2.1, 1.22, 1.86, 0x9c9c91, 240, 0, i * 2.52 - 2.52)
        for (let j = 0; j < 4; j++)
          at(detail, 5.04, height + 0.5 + j * 0.19, 1.69, 0.058, 0.042, iron, 131, 0, i * 2.52 - 2.52)
      }
    }
    if (shed) {
      for (let j = 0; j < bays; j++)
        at(structure, 3.75, height * 0.54, 0.21, height, 0.39, iron, 214, 0, ((j + 0.5) * w) / bays - span)
      for (let j = 0; j < 4; j++)
        at(
          structure,
          mid,
          height + 0.83,
          w * 0.21,
          1.12,
          depth * 0.86,
          0x647d83,
          267,
          0,
          (j - 1.5) * w * 0.24,
        )
    } else if (modern) {
      for (let j = 0; j <= bays; j++)
        at(
          structure,
          3.86,
          (height + 3.43) / 2,
          0.23,
          height - 3.43,
          0.45,
          tower ? iron : trim,
          294,
          0,
          (j * w) / bays - span,
        )
      for (let j = 2; j < floors; j += tower ? 4 : 2)
        at(structure, mid, j * 3.43, w + 0.61, 0.23, depth + 0.63, trim, 246)
    } else {
      const hotel = family === 'hotel'
      for (let i = 1; i < floors; i++) {
        const y = i * 3.43
        if (family !== 'loft' && (i % 2 || hotel || family === 'loggia')) {
          const width = w * (hotel ? 0.97 : family === 'loggia' ? 0.82 : 0.47)
          const u = hotel || family === 'loggia' ? 0 : (i % 3 ? -1 : 1) * w * 0.18
          at(structure, 3.36, y, width, 0.21, 1.55, trim, 247, 0, u)
          for (const h of [0.24, 1.03]) at(metal, 2.61, y + h, width, 0.06, 0.064, iron, 134, 0, u)
          for (let k = 0; k <= 12; k++)
            at(detail, 2.61, y + 0.56, 0.038, 0.95, 0.041, iron, 75, 0, u + width * (k / 12 - 0.5))
          if (hotel) at(glass, 2.64, y + 0.63, width, 0.78, 0.03, 0x5c8992, 133, 0, u)
        }
        if (i > 3) continue
        for (let j = 0; j < bays; j++) {
          const u = ((j + 0.5) * w) / bays - span,
            frame = (w / bays) * 0.69
          at(detail, 3.88, y + 0.73, frame + 0.37, 0.13, 0.35, trim, 138, 0, u)
          at(detail, 3.9, y + 3.16, frame + 0.31, 0.16, 0.24, trim, 121, 0, u)
          for (const k of [-1, 1])
            at(
              detail,
              3.89,
              y + 1.94,
              villa ? 0.43 : 0.135,
              2.33,
              0.21,
              villa ? 0x365448 : trim,
              118,
              0,
              u + k * (frame / 2 + (villa ? 0.21 : 0)),
            )
        }
      }
    }
    if (family === 'gallery' || family === 'hotel' || villa) {
      for (const k of [-1, 1])
        for (const t of [0.32, 0.91]) {
          at(trunk, 2.29, 1.78, 0.186, 3.24, 0.186, plaster, 191, 0, k * span * t)
          for (const y of [0.31, 3.1]) at(detail, 2.29, y, 0.57, 0.28, 0.57, stone, 113, 0, k * span * t)
        }
    }
    const home = zone === 'Residential' && !lot
    if (home || (villa && !lot)) {
      at(arch, 3.58, 0.18, 2.89, 3.01, 0.39, trim, 135)
      for (const k of [-1, 1]) {
        at(structure, 3.89, 1.72, span - 1.63, 3.19, 0.21, base, 177, 0, k * (span * 0.5 + 0.73))
        for (let j = 0; j < 2; j++) {
          const u = k * (2.92 + (span - 3.95) * j)
          at(windowBay, 3.73, 1.81, 1.47, 1.61, 0.14, 0x456363, 140, 0, u)
          at(detail, 3.51, 0.97, 1.89, 0.11, 0.46, stone, 120, 0, u)
          for (const side of [-1, 1])
            at(detail, 3.62, 1.82, 0.38, 1.72, 0.11, 0x285344, 125, 0, u + side * 0.95)
        }
        at(trunk, 1.5, 0.51, 0.46, 0.75, 0.46, tile, 94, 0, k * 2.09)
        for (let j = -1; j <= 1; j++)
          at(trunk, 1.5, 1.19, 0.091, 0.86, 0.087, 0x527438, 94, 0, k * 2.09 + j * 0.18)
      }
      for (const k of [-1, 1]) {
        at(structure, 0.3, 0.56, span - 1.74, 0.91, 0.31, trim, 142, 0, k * (span / 2 + 0.88))
        at(detail, 0.36, 1.13, span - 1.81, 0.43, 0.53, 0x586331, 124, 0, k * (span / 2 + 0.88))
      }
    }
    if ((!villa && !home) || lot) {
      if (family === 'gallery' || family === 'hotel')
        for (const k of [-1, 1]) at(arch, 2.52, 0.18, span * 0.54, 3.1, 0.49, stone, 137, 0, k * span * 0.607)
      const roof = modern || shed ? iron : cloth
      at(structure, 2.88, 3.24, w - 0.25, 0.17, 2.49, roof, 211, modern ? 0 : -0.115)
      at(structure, 1.65, 3.03, w - 0.24, 0.47, 0.09, roof, 174)
      if (!modern && !shed)
        for (let j = 0; j < 12; j++)
          at(detail, 2.86, 3.34, w / 24, 0.016, 2.49, plaster, 81, -0.115, ((j - 5.5) * w) / 12)
      const [x, s] = point(1.58, 0)
      sign(lot?.title || title, x, s, 3.08, Math.min(7, w * 0.53), 0.857, angle, '#193538')
    }
    if (family === 'cafe' || lot?.type.includes('cafe')) {
      for (const k of [-1, 1]) {
        const u = k * w * 0.29
        at(trunk, 1.32, 0.93, 0.59, 0.078, 0.59, teak, 86, 0, u)
        at(trunk, 1.32, 0.55, 0.07, 0.77, 0.07, iron, 86, 0, u)
        for (const d of [-1, 1]) {
          at(detail, 1.32, 0.6, 0.51, 0.087, 0.48, teak, 78, 0, u + 0.89 * d)
          at(detail, 1.32, 0.86, 0.07, 0.51, 0.49, teak, 78, 0, u + 1.13 * d)
          for (const z of [1.14, 1.5]) at(detail, z, 0.37, 0.36, 0.42, 0.042, iron, 71, 0, u + 0.89 * d)
        }
      }
    }
  }
}
