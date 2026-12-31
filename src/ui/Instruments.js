import { Navigator } from './Navigator.js'
import { Vector3, MathUtils } from 'three'
import { disaster as D } from '../config.js'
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
    this.map = new Navigator()
    el('retry').onclick = () => game.retryPursuit()
    this.anchor = new Vector3()
    this.guideX = 0.5
    this.guideY = 0.32
    for (const key of ['blur', 'detail']) {
      const options = key === 'blur' ? ['Auto', 'High', 'Low', 'Off'] : ['Auto', 'High', 'Low']
      const button = el(key)
      const set = (v) => {
        this[key] = v
        button.lastElementChild.textContent = v
      }
      set(saved('gt-' + key, 'Auto'))
      button.onclick = () => {
        set(options[(options.indexOf(this[key]) + 1) % options.length])
        save('gt-' + key, this[key])
      }
    }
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
    } else if (this.game.phase === 'failed') this.game.restart(true)
    else this.game.pause()
  }
  updatePhase() {
    const { phase } = this.game
    document.body.dataset.phase = phase
    document.body.classList.toggle('help', this.help)
    const failed = phase === 'failed'
    const p = this.game.director.pursuit
    el('retry').hidden = phase !== 'paused' || !p.radio || this.help
    document.body.classList.toggle('pursuit', !!p.radio)
    el('heading').textContent = this.help
      ? 'CONTROLS'
      : failed
        ? p.failed
          ? 'PURSUIT FAILED'
          : 'ESCAPE FAILED'
        : 'PAUSED'
    el('resume').textContent = this.help
      ? 'Back'
      : failed
        ? p.failed
          ? 'Retry pursuit'
          : 'Retry emergency'
        : 'Resume'
    if (failed) el('cause').textContent = p.failed ? 'Police boxed you in.' : this.game.director.reason
  }
  emergency(d, renderer) {
    const panel = el('incident')
    panel.hidden = !d?.active || d.time < 1
    if (panel.hidden) return
    panel.classList.toggle('quiet', !!(d.won || d.reason))
    if (d.won || d.reason) return
    const launch = d.final && !d.flight
    panel.classList.toggle('intro', d.time < 3.5)
    panel.classList.toggle('launch', !!launch)
    if (launch) {
      const ready = this.game.car.speed * 3.6 >= D.recommended
      el('pace').textContent = ready ? 'Maintain speed' : 'Accelerate — ' + D.recommended + '+ km/h'
      el('launch').classList.toggle('ready', ready)
    }
    const gap = Math.max(0, d.distanceToCollapse)
    el('remaining').textContent = d.remainingTime.toFixed(1).padStart(4, '0') + ' s'
    el('distance').textContent = Math.ceil(d.distanceToSafety) + ' m'
    el('clearance').textContent = Math.round(gap) + ' m behind'
    el('bar').style.transform = 'scaleX(' + Math.min(1, gap / 450) + ')'
    el('escape').classList.toggle('urgent', gap < 96 || d.remainingTime < 10)
    const n = d.traffic.advice,
      nav = el('nav')
    const guide = n && !d.final && d.time >= 3.5
    nav.hidden = false
    nav.classList.toggle('show', !!guide)
    if (!guide) return
    const c = this.game.view,
      side = -n.side
    const s = c.s + MathUtils.clamp(n.distance, 23, 72)
    this.anchor.set(side * 3.35, this.game.road.elevation(s) + 2.1, -s).project(renderer.camera)
    const x = MathUtils.clamp(0.5 + this.anchor.x * 0.5 + side * 0.055, 0.26, 0.74)
    const y = MathUtils.clamp(0.5 - this.anchor.y * 0.5 - 0.095, 0.24, 0.39)
    nav.style.left = x * 100 + '%'
    nav.style.top = y * 100 + '%'
    nav.classList.toggle('left', side < 0)
    el('instruction').textContent = side < 0 ? 'Keep left' : 'Keep right'
    el('hazard').textContent = labels[n.kind] + (n.distance > 4 ? '  ·  ' + Math.ceil(n.distance) + ' m' : '')
  }
  tick(renderer) {
    const { car: c, progress } = this.game
    const film = this.game.director.cinema,
      notice = el('escaped')
    const age = film.real - film.notice
    notice.hidden = film.notice < 0 || age >= 3.85 || this.game.phase !== 'driving'
    if (!notice.hidden) {
      const fade = MathUtils.smoothstep(age, 0, 0.35) * (1 - MathUtils.smoothstep(age, 3.35, 3.85))
      notice.style.opacity = fade
      notice.style.transform = 'translate(-50%,' + -9 * (1 - fade) + 'px)'
    }
    this.emergency(this.game.director, renderer)
    this.map.tick(c, this.game.director.pursuit)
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
