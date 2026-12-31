// Metres in the same curvilinear frame as the bridge. A junction owns
// its whole square, so neither the curb nor a paint line crosses a turn.
export const START = 3504,
  MOTORWAY = 4850,
  LENGTH = 7500,
  TUNNEL = MOTORWAY + LENGTH * 0.43,
  PORTAL = MOTORWAY + LENGTH * 0.58,
  BORDER = MOTORWAY + LENGTH,
  BLOCK = BORDER - 285
export const ramps = [5200, 5680, 6650, 7730, 9580, 10430, 10970, 11530]
export const roads = [],
  nodes = []
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export function random(seed) {
  let state = seed >>> 0
  return () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
}
function node(x, s) {
  let n = nodes.find((n) => n.x === x && n.s === s)
  if (!n) nodes.push((n = { x, s, id: nodes.length, lanes: [], radius: 0 }))
  return n
}
function street(a, b, width) {
  const length = Math.hypot(a.x - b.x, a.s - b.s),
    dx = (b.x - a.x) / length,
    ds = (b.s - a.s) / length
  const e = { a, b, length, dx, ds, width, highway: a.s >= MOTORWAY && b.s <= BORDER && ds === 1 }
  roads.push(e)
  for (const n of [a, b]) {
    n.radius = Math.max(n.radius, width)
    const k = n === a ? 1 : -1
    n.lanes.push({
      from: n,
      to: k === 1 ? b : a,
      road: e,
      dx: k * dx,
      ds: k * ds,
      yaw: Math.atan2(k * dx, k * ds),
    })
  }
}
function grid(rows, columns, omit) {
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < columns.length; j++) {
      if (omit(i, j)) continue
      const n = node(columns[j], rows[i])
      if (i && !omit(i - 1, j)) street(node(n.x, rows[i - 1]), n, n.x === 0 ? 9.2 : j === 1 ? 6.8 : 4.6)
      if (j && !omit(i, j - 1)) street(node(columns[j - 1], n.s), n, i % 2 ? 5 : 7)
    }
}
grid(
  [3650, 3870, 4110, 4350, 4610, 4850],
  [-166, 0, 172, 395],
  (i, j) => (j === 0 && (i < 2 || i > 4)) || (j === 3 && (i === 0 || i === 5)),
)
grid(
  [BORDER + 180, BORDER + 340, BORDER + 560, BORDER + 730],
  [-214, 0, 128, 316],
  (i, j) => (j === 0 && i === 0) || (j === 3 && i === 3),
)
street(node(0, START), node(0, 3650), 9.2)
export const exit = node(0, MOTORWAY),
  boundary = node(0, BORDER)
const stations = Array.from({ length: 26 }, (_, i) => MOTORWAY + (i * LENGTH) / 25)
for (let i = 1; i < stations.length; i++) street(node(0, stations[i - 1]), node(0, stations[i]), 9.7)
street(boundary, node(0, BORDER + 180), 9.2)
// Append to keep the original junction ids (and their signal phases) stable.
function connect(x, z, x2, z2, width = 5) {
  street(node(x, BORDER + z), node(x2, BORDER + z2), width)
}
connect(128, 730, 316, 730)
connect(316, 560, 316, 730)
for (const [i, z] of [180, 340, 560, 730, 930].entries()) {
  connect(316, z, 496, z, 7)
  if (i) connect(496, [180, 340, 560, 730][i - 1], 496, z, 6.8)
}
for (const x of [-214, 0, 128, 316]) connect(x, 730, x, 930, x === 0 ? 9.2 : 5)
for (const [x, x2] of [
  [-214, 0],
  [0, 128],
  [128, 316],
])
  connect(x, 930, x2, 930)
for (const x of [0, 128]) {
  connect(x, 930, x, 1190)
  connect(x, 1190, x, 1440)
}
connect(0, 1190, 128, 1190)
connect(0, 1440, 128, 1440)
export function quarter(x, s) {
  if (s >= BORDER + 944) return 'Mountain'
  if (s < BORDER) return x >= 257 ? 'Residential' : x < 74 ? 'Waterfront' : 'Downtown'
  if (x < -145) return s >= BORDER + 560 ? 'Beach' : 'Waterfront'
  if (x >= 395) return 'Industrial'
  if (x >= 218 || s >= BORDER + 722) return 'Residential'
  return 'Downtown'
}
export const onHighway = (c) => c.s > MOTORWAY + 10 && c.s < BORDER
export const district = (x, s) =>
  s >= BORDER
    ? 'Bellavista · ' + quarter(x, s)
    : s > MOTORWAY + 10
      ? 'Cape Highway'
      : x > 257
        ? 'Cypress Hills'
        : x > 78
          ? 'Market District'
          : 'Port Azure'
export const green = (n, ds, t) => (t + n.id * 1.7) % 16 < 8 === !!ds
export const station = (e, x, s) => clamp((x - e.a.x) * e.dx + (s - e.a.s) * e.ds, 0, e.length)
export const nearest = (x, s) => {
  let best = Infinity,
    result
  for (const e of roads) {
    const u = station(e, x, s)
    const dist = (e.a.x + u * e.dx - x) ** 2 + (e.a.s + u * e.ds - s) ** 2
    if (dist < best) {
      best = dist
      result = e
    }
  }
  return result
}
// Shortest paths are immutable. Cache each requested node pair for all
// agents, including the HUD. Manhattan distance is admissible here.
const routes = new Map()
export function path(a, b) {
  const key = a.id * nodes.length + b.id
  if (routes.has(key)) return routes.get(key)
  const open = new Set([a]),
    costs = new Map([[a, 0]]),
    parent = new Map()
  while (open.size) {
    let n,
      best = Infinity
    for (const u of open) {
      const f = costs.get(u) + Math.abs(b.x - u.x) + Math.abs(b.s - u.s)
      if (f < best) {
        best = f
        n = u
      }
    }
    if (n === b) break
    open.delete(n)
    for (const l of n.lanes) {
      const d = costs.get(n) + l.road.length
      if (d >= (costs.get(l.to) ?? Infinity)) continue
      parent.set(l.to, l)
      costs.set(l.to, d)
      open.add(l.to)
    }
  }
  const lanes = []
  for (let n = b; n !== a; n = parent.get(n).from) lanes.unshift(parent.get(n))
  const result = { lanes, distance: costs.get(b) }
  routes.set(key, result)
  return result
}
export function route(c, goal = exit) {
  const e = nearest(c.x, c.s),
    u = station(e, c.x, c.s)
  const A = path(e.a, goal),
    B = path(e.b, goal)
  const back = A.distance + u < B.distance + e.length - u
  const first = back ? e.a : e.b,
    rest = back ? A : B
  const distance = (back ? u : e.length - u) + rest.distance
  const points = [first, ...rest.lanes.map((l) => l.to)]
  let turn = back ? Math.atan2(-e.dx, -e.ds) : Math.atan2(e.dx, e.ds),
    meters = back ? u : e.length - u
  let direction = delta(turn - c.yaw)
  if (Math.abs(direction) < 0.82 || meters < 8) {
    direction = 0
    for (const l of rest.lanes) {
      const angle = delta(l.yaw - turn)
      if (Math.abs(angle) > 0.35) {
        direction = angle
        break
      }
      meters += l.road.length
    }
  }
  return { points, distance, meters, direction }
}
// Project the car footprint into the union of street strips and junctions.
// On contact remove the velocity normal to the curb and keep tangential motion.
export function cameraClearance(x, s) {
  const e = nearest(x, s)
  const u = station(e, x, s)
  return Math.hypot(e.a.x + u * e.dx - x, e.a.s + u * e.ds - s) - e.width
}
export function contain(c) {
  let dist = Infinity,
    x = c.x,
    s = c.s
  const sin = Math.abs(Math.sin(c.yaw)),
    cos = Math.abs(Math.cos(c.yaw))
  const rx = cos + 1.95 * sin,
    rs = sin + 1.95 * cos
  for (const e of roads) {
    if (c.s < e.a.s - 15 || c.s > e.b.s + 15 || c.x < e.a.x - 15 || c.x > e.b.x + 15) continue
    const left = e.ds ? e.width : e.a.radius,
      right = e.ds ? e.width : e.b.radius
    const bottom = e.ds ? e.a.radius : e.width,
      top = e.ds ? e.b.radius : e.width
    const px = clamp(c.x, e.a.x - left + rx, e.b.x + right - rx)
    const ps = clamp(c.s, Math.max(START, e.a.s - bottom + rs), e.b.s + top - rs)
    const d = (px - c.x) ** 2 + (ps - c.s) ** 2
    if (!d) return
    if (d < dist) {
      dist = d
      x = px
      s = ps
    }
  }
  const dx = x - c.x,
    ds = s - c.s
  c.x = x
  c.s = s
  if (dx * c.vx + ds * c.vs >= 0) return
  const normal = Math.abs((dx * c.vx + ds * c.vs) / Math.sqrt(dist))
  c.crash = Math.min(1, normal * 0.13)
  c.impact = Math.max(c.crash, c.impact)
  if (dx) c.vx = 0
  if (ds) c.vs = 0
  c.speed = Math.sign(c.speed) * Math.hypot(c.vx, c.vs) * (1 - c.crash * 0.18)
  if (Math.abs(c.speed) > 1) {
    const along = Math.atan2(c.vx * Math.sign(c.speed), c.vs * Math.sign(c.speed))
    c.travelYaw += delta(along - c.travelYaw)
    c.yaw = c.travelYaw
  }
  c.yawRate = c.slip = 0
}
