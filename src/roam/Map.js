import { roads, nearest, station, route } from '../city/Network.js'
import { distance, ramps } from './Terrain.js'
import { jobs } from './Activities.js'

export function navigation(w) {
  const t = w.missions.target,
    c = w.c
  if (!t) return null
  if (w.boat || w.mode === 'SWIMMING' || distance(c, t) < 55) return { points: [t] }
  const e = nearest(t.x, t.s),
    u = station(e, t.x, t.s)
  if (e === nearest(c.x, c.s)) return { points: [t] }
  const a = route(c, e.a),
    b = route(c, e.b)
  const r = a.distance + u < b.distance + e.length - u ? a : b
  return { points: [...r.points, { x: e.a.x + u * e.dx, s: e.a.s + u * e.ds }, t] }
}
export function chart(panel, bella) {
  const { w, content } = panel
  const map = document.createElement('canvas')
  map.width = 860
  map.height = 860
  map.className = 'city'
  content.append(map)
  const g = map.getContext('2d')
  const west = bella ? -396 : -300,
    south = bella ? 12300 : 3480,
    size = bella ? 1560 : 1470
  const X = (x) => 70 + (x - west) * 0.68,
    Y = (s) => 836 - ((s - south) * 800) / size
  g.fillStyle = '#142730'
  g.fillRect(0, 0, 860, 860)
  g.fillStyle = '#124459'
  g.beginPath()
  g.moveTo(0, 0)
  for (let i = size; i >= 0; i -= 10) {
    const s = south + i
    const x = bella
      ? s >= 13294
        ? -125
        : s > 12900
          ? -261
          : s > 12520
            ? -226
            : -16
      : s > 4100 && s < 4620
        ? -173
        : -16
    g.lineTo(X(x), Y(s))
  }
  g.lineTo(0, 860)
  g.fill()
  g.font = 'bold 20px Barlow'
  g.fillStyle = '#8ca1a6'
  for (const [name, x, s] of bella
    ? [
        ['MOUNTAIN', -36, 13680],
        ['RESIDENTIAL', 190, 13194],
        ['DOWNTOWN', 34, 12821],
        ['INDUSTRIAL', 360, 12820],
        ['BEACH', -205, 13022],
        ['WATERFRONT', -316, 12623],
      ]
    : [
        ['PORT AZURE', 68, 4000],
        ['CYPRESS HILLS', 228, 4490],
      ])
    g.fillText(name, X(x), Y(s))
  g.lineCap = 'round'
  for (const e of roads) {
    g.beginPath()
    g.moveTo(X(e.a.x), Y(e.a.s))
    g.lineTo(X(e.b.x), Y(e.b.s))
    g.lineWidth = e.width * 0.94
    g.strokeStyle = '#627580'
    g.stroke()
  }
  const markers = []
  function pin(p, name, color) {
    if (p.s > 8000 !== bella) return
    const x = X(p.x),
      y = Y(p.s)
    g.beginPath()
    g.arc(x, y, 8, 0, Math.PI * 2)
    g.fillStyle = color
    g.fill()
    g.font = 'bold 25px Barlow'
    g.strokeStyle = '#091722'
    g.lineWidth = 5
    const left = x > 150 && x < 254
    const at = left ? x - 13 - g.measureText(name).width : x + 13
    g.strokeText(name, at, y + 6)
    g.fillText(name, at, y + 6)
    markers.push({ p, x, y, at, length: g.measureText(name).width })
  }
  for (const l of w.kit.locations)
    pin(l.entrance, l.label || 'Lookout', w.save.data.found.includes(l.id) ? '#67ead5' : '#f2f6fb')
  for (const r of ramps) pin(r, 'jump', '#ffb882')
  if (w.missions.target)
    pin(w.missions.target, w.missions.active ? jobs[w.missions.active.kind][0] : '◆', '#ffc157')
  pin(w.c, 'You', '#ff445a')
  map.onclick = (e) => {
    const rect = map.getBoundingClientRect(),
      x = ((e.clientX - rect.left) * 860) / rect.width,
      y = ((e.clientY - rect.top) * 860) / rect.height
    const hit = markers.find(
      (m) =>
        Math.abs(m.y - y) < 13 && x >= Math.min(m.at, m.x - 13) && x <= Math.max(m.x + 13, m.at + m.length),
    )
    w.waypoint = hit?.p || { x: (x - 70) / 0.68 + west, s: south + ((836 - y) * size) / 800 }
    panel.close()
  }
  panel.button(bella ? 'Show Port Azure' : 'Show Bellavista', () => panel.map(!bella))
  panel.button('Clear waypoint', () => {
    w.waypoint = null
    panel.close()
  })
}
