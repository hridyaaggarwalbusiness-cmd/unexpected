import { car as C } from '../config.js'

export const el = (id) => document.getElementById(id)
const saved = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* Storage is optional in private windows. */
  }
}
const labels = {
  gap: 'Deck out',
  pole: 'Light pole',
  container: 'Cargo',
  wire: 'Cable',
  steel: 'Steel beam',
  truck: 'Truck',
  jump: 'Jump',
}
function dial() {
  const xy = (i, r) => {
    const t = ((131 + i * 31) * Math.PI) / 180
    return [120 + r * Math.cos(t), 120 + r * Math.sin(t)]
  }
  const arc = (a, b, color, width, extra = '') =>
    `<path d="M${xy(a, 103)} A103 103 0 ${b - a > 5.8 ? 1 : 0} 1 ${xy(b, 103)}" stroke="${color}" stroke-width="${width}" fill="none" ${extra}/>`
  let content =
    arc(0, 9, '#ffffff36', 6) +
    arc(7.72, 9, '#ff2844', 6) +
    arc(0, 9, '#fff', 6, 'id="rev" pathLength="1" stroke-dasharray="1"')
  for (let i = 0; i <= 45; i++) {
    const [x, y] = xy(i / 5, 79)
    const color = i >= 40 ? '#ff4353' : 'white'
    content += `<path d="M${xy(i / 5, 97)} L${xy(i / 5, i % 5 === 0 ? 89 : 94)}" stroke="${color}" stroke-width="${i % 5 === 0 ? 2 : 1}"/>`
    if (i % 5 === 0)
      content += `<text x="${x}" y="${y + 4}" fill="${color}" font-size="12" font-weight="700" text-anchor="middle">${i / 5}</text>`
  }
  el('dial').innerHTML = content
}
export class Instruments {
  help = false
  constructor(game) {
    this.game = game
    dial()
    this.best = Number(saved('gt-best', 0))
    this.reduced =
      saved('gt-reduced', String(matchMedia('(prefers-reduced-motion: reduce)').matches)) === 'true'
    const shake = el('shake')
    const update = () => {
      shake.setAttribute('aria-pressed', this.reduced)
      shake.lastElementChild.textContent = this.reduced ? 'On' : 'Off'
    }
    update()
    shake.onclick = () => {
      this.reduced = !this.reduced
      save('gt-reduced', this.reduced)
      update()
    }
    el('again').onclick = () => game.restart()
    game.addEventListener('escape', () => {
      this.best = Math.max(this.best, game.director.remainingTime)
      save('gt-best', this.best)
    })
    game.addEventListener('phase', () => this.updatePhase())
    el('controls').onclick = () => {
      this.help = true
      this.updatePhase()
    }
    el('resume').onclick = () => this.close()
    el('fullscreen').onclick = async () => {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }
  }
  close() {
    if (this.help) {
      this.help = false
      this.updatePhase()
    } else if (['complete', 'failed'].includes(this.game.phase)) this.game.restart(true)
    else this.game.pause()
  }
  updatePhase() {
    const { phase } = this.game
    document.body.dataset.phase = phase
    document.body.classList.toggle('help', this.help)
    const done = phase === 'complete' || phase === 'failed'
    el('heading').textContent = this.help
      ? 'CONTROLS'
      : done
        ? phase === 'complete'
          ? 'YOU ESCAPED'
          : 'ESCAPE FAILED'
        : 'PAUSED'
    el('resume').textContent = this.help ? 'Back' : done ? 'Retry emergency' : 'Resume'
    if (done) {
      const d = this.game.director
      el('cause').textContent = d.reason
      el('spare').textContent = d.remainingTime.toFixed(2) + ' s'
      el('peak').textContent = Math.round(d.maxSpeed) + ' km/h'
      el('misses').textContent = d.nearMisses
      el('best').textContent = this.best.toFixed(2) + ' s'
    }
  }
  emergency(d) {
    const panel = el('incident')
    panel.hidden = !d?.active || d.time < 1 || d.won
    if (panel.hidden) return
    panel.classList.toggle('intro', d.time < 3.5)
    const seconds = d.remainingTime,
      gap = Math.max(0, d.distanceToCollapse)
    el('remaining').textContent = seconds.toFixed(1).padStart(4, '0') + ' s'
    el('distance').textContent = Math.ceil(d.distanceToSafety) + ' m'
    el('clearance').textContent = Math.round(gap) + ' m behind'
    el('bar').style.transform = 'scaleX(' + Math.min(1, gap / 450) + ')'
    el('escape').classList.toggle('urgent', gap < 96 || seconds < 10)
    const n = d.traffic.advice
    el('nav').hidden = !n
    if (!n) return
    el('nav').firstElementChild.style.transform =
      'rotate(' + (n.side > 0 ? 180 : n.side < 0 ? 0 : -90) + 'deg)'
    el('instruction').textContent =
      n.kind === 'jump' ? 'Hold 80+ km/h' : n.side > 0 ? 'Keep left' : 'Keep right'
    const jump = d.traffic.jumpDistance
    el('hazard').textContent =
      (jump > 0 && jump < 160 && n.kind !== 'jump' ? 'Jump + ' : '') +
      labels[n.kind] +
      '  /  ' +
      Math.ceil(Math.max(0, n.distance)) +
      ' m'
  }
  tick(renderer) {
    const { car: c, progress } = this.game
    this.emergency(this.game.director)
    const speed = Math.abs(c.speed) * 3.6
    const gear = c.reverse ? 'R' : c.gear
    el('speed').textContent = Math.round(speed)
    el('gear').textContent = gear
    el('rev').style.strokeDashoffset = 1 - c.rpm / 9000
    el('rev').style.stroke = c.rpm > C.redline * 0.91 ? '#ff233e' : 'white'
    if (el('debug').hidden) return
    const stats = renderer.gl.info.render
    let active = 0
    renderer.scene.traverseVisible((o) => {
      if (o.isMesh) active += o.count ?? 1
    })
    el('debug').textContent = [
      'FPS          ' + renderer.fps.toFixed(1),
      'Frame        ' + renderer.ms.toFixed(2) + ' ms',
      'Draw calls   ' + stats.calls,
      'Triangles    ' + stats.triangles.toLocaleString(),
      'Active parts ' + active.toLocaleString(),
      'Speed        ' + speed.toFixed(1) + ' km/h',
      'Engine       ' + c.rpm.toFixed(0) + ' rpm',
      'Gear         ' + gear,
      'Steering     ' + ((c.wheelAngle * 180) / Math.PI).toFixed(2) + '°',
      'Contacts     ' + c.contacts + '/4',
      'Bridge       ' + (progress * 100).toFixed(2) + '%',
      'Render       ' + renderer.size.x + ' × ' + renderer.size.y,
    ].join('\n')
  }
}
