import { Vector3 } from 'three'
import { heading, place } from '../world/Path.js'
import { roads, district, onHighway, BORDER, BLOCK } from '../city/Network.js'

const el = (id) => document.getElementById(id)
const pos = new Vector3()
function line(ctx, x, s, first = false) {
  place(pos, x, 0, s)
  if (first) ctx.moveTo(pos.x, pos.z)
  else ctx.lineTo(pos.x, pos.z)
}
function edge(ctx, a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.s - a.s) / 24)
  for (let i = 1; i <= n; i++) line(ctx, a.x + ((b.x - a.x) * i) / n, a.s + ((b.s - a.s) * i) / n)
}
const distance = (n) => (n > 999 ? (n / 1000).toFixed(1) + ' km' : Math.ceil(Math.max(n, 0)) + ' m')
export class Navigator {
  streets = new Path2D()
  coast = new Path2D()
  constructor() {
    this.ctx = el('chart').getContext('2d')
    for (const { a, b } of roads) {
      line(this.streets, a.x, a.s, true)
      edge(this.streets, a, b)
    }
    for (let s = 3220; s <= BORDER + 1640; s += 20)
      line(
        this.coast,
        s > 4060 && s < 4650 ? -206 : s > BORDER + 560 ? -263 : s > BORDER + 310 ? -235 : -26,
        s,
        s === 3220,
      )
    for (let s = BORDER + 1640; s >= 3220; s -= 100) line(this.coast, -630, s)
    this.coast.closePath()
  }
  draw(c, p) {
    const g = this.ctx
    g.save()
    g.clearRect(0, 0, 400, 400)
    g.fillStyle = '#1e282bcd'
    g.fillRect(0, 0, 400, 400)
    const zoom = onHighway(c) ? 0.64 : 1.04
    place(pos, c.x, 0, c.s)
    g.translate(200, 243)
    g.rotate(heading(c.s) - c.yaw)
    g.scale(zoom, zoom)
    g.translate(-pos.x, -pos.z)
    g.fillStyle = '#29616cca'
    g.fill(this.coast)
    g.lineWidth = 2
    g.strokeStyle = '#69a4aa'
    g.stroke(this.coast)
    g.lineJoin = g.lineCap = 'round'
    g.lineWidth = 20 / zoom
    g.strokeStyle = '#172126'
    g.stroke(this.streets)
    g.lineWidth = 13 / zoom
    g.strokeStyle = '#879294'
    g.stroke(this.streets)
    const nav = p.roam ? p.exploreNav : p.nav
    if (nav && (p.roam || p.fade > 0)) {
      g.globalAlpha = p.roam ? 1 : p.fade
      g.beginPath()
      line(g, c.x, c.s, true)
      let at = c
      for (const n of nav.points) {
        edge(g, at, n)
        at = n
      }
      g.lineWidth = 9 / zoom
      g.strokeStyle = '#ffc557'
      g.stroke()
      g.globalAlpha = 1
    }
    if (p.roam) {
      g.font = 'bold 24px Barlow'
      g.textAlign = 'center'
      for (const l of p.roam.kit.locations) {
        const a = l.entrance
        if (Math.abs(a.x - c.x) > 230 || Math.abs(a.s - c.s) > 260) continue
        place(pos, a.x, 0, a.s)
        g.save()
        g.translate(pos.x, pos.z)
        g.rotate(c.yaw - heading(c.s))
        g.fillStyle = '#102637'
        g.beginPath()
        g.arc(0, 0, 18, 0, Math.PI * 2)
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = '#7de4d5'
        g.stroke()
        g.fillStyle = '#edfff8'
        g.fillText(l.icon || '•', 0, 8)
        g.restore()
      }
      for (const o of p.roam.wanted.officers)
        if (o.active && !o.down) {
          place(pos, o.x, 0, o.s)
          g.fillStyle = '#ff525d'
          g.fillRect(pos.x - 5, pos.z - 5, 10, 10)
        }
    }
    if (p.fade > 0) {
      for (const v of p.fleet.cars) {
        if (!v.active || !v.police) continue
        place(pos, v.x, 0, v.s)
        g.fillStyle = (v.id + Math.floor(p.time * 3)) % 2 ? '#ff4b4e' : '#509fff'
        g.beginPath()
        g.arc(pos.x, pos.z, 10 / zoom, 0, Math.PI * 2)
        g.fill()
        g.lineWidth = 2 / zoom
        g.strokeStyle = '#fff'
        g.stroke()
      }
      g.globalAlpha = 1
    }
    g.restore()
    g.fillStyle = 'white'
    g.strokeStyle = '#101516'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(200, 212)
    g.lineTo(221, 267)
    g.lineTo(200, 257)
    g.lineTo(179, 267)
    g.closePath()
    g.stroke()
    g.fill()
  }
  tick(c, p) {
    const panel = el('route')
    panel.hidden = !p.active
    if (!p.active) return
    this.draw(c, p)
    el('district').textContent = district(c.x, c.s)
    let guide = '',
      arrow = '↑',
      title = '',
      caption = '',
      detail = '',
      sub = ''
    if (p.radio === 1) {
      if (p.alert < 3) {
        title = 'Vehicle identified'
        detail = 'You are driving a reported stolen vehicle.'
      } else if (p.alert < 7.4) {
        title = 'Escape the city'
        detail = 'Reach the highway and lose the police.'
      }
      if (p.alert < 3.6) sub = 'Dispatch to all units. Plate reader confirms a stolen vehicle.'
      else if (p.alert < 5) sub = 'Red sports coupe.'
      else if (p.alert < 7.91)
        sub =
          'Last seen ' +
          (p.voice === 'market'
            ? 'in the market district'
            : p.voice === 'hills'
              ? 'in the hills'
              : 'near the waterfront') +
          '. Units respond.'
    }
    if (p.chasing && p.nav) {
      const { distance: d, meters, direction } = p.nav
      const angle = Math.abs(direction)
      arrow = angle > 2.4 ? '↶' : angle > 0.53 ? (direction < 0 ? '↰' : '↱') : '↑'
      const goal = onHighway(c) ? 'Bellavista' : 'M8 Highway'
      guide = goal + '   ·   ' + distance(d)
      caption =
        angle > 0.53
          ? angle > 2.4
            ? 'Turn around'
            : (direction < 0 ? 'Left' : 'Right') + ' in ' + distance(meters)
          : 'Continue straight'
      const e = p.events
      if (e.blocked) {
        title = 'Break through the blockade'
        detail = e.slow
          ? 'Hit the marked centre cruiser'
          : distance(BLOCK - c.s) + '   ·   Hit the marked centre cruiser'
      } else if (e.active && e.active.s > c.s) {
        const event = e.active
        arrow = event.side > 0 ? '↖' : '↗'
        caption = (event.side > 0 ? 'Keep left' : 'Keep right') + '   ·   ' + distance(event.s - c.s)
      }
    } else if (p.finished && p.evaded < 5) {
      if (p.evaded > 0.52) {
        title = 'Pursuit evaded'
        detail = 'You lost the police. Welcome to the new city.'
      }
      if (p.evaded < 4.6) sub = 'All units, discontinue pursuit. Vehicle has crossed the city boundary.'
    }
    el('guide').hidden = !guide
    el('destination').textContent = guide
    el('turn').textContent = caption
    const icon = el('arrow')
    icon.style.transform =
      'rotate(' + { '↑': 0, '↱': 90, '↰': -90, '↶': 180, '↖': -41, '↗': 41 }[arrow] + 'deg)'
    el('callout').hidden = !title
    el('callout').classList.toggle('danger', p.state === 'STOLEN_VEHICLE_ALERT' || p.events.blocked)
    el('objective').textContent = title
    el('message').textContent = detail
    el('subtitle').hidden = !sub
    el('transmission').textContent = sub
    el('capture').hidden = p.fleet.capture < 0.05
    el('arrest').style.transform = 'scaleX(' + p.fleet.capture / 4 + ')'
  }
}
