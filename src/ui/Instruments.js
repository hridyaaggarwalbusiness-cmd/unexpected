import { car as C } from '../config.js'

export const el = (id) => document.getElementById(id)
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
    } else if (this.game.phase === 'complete') this.game.restart()
    else this.game.pause()
  }
  updatePhase() {
    const { phase } = this.game
    document.body.dataset.phase = phase
    document.body.classList.toggle('help', this.help)
    el('heading').textContent = this.help ? 'CONTROLS' : phase === 'complete' ? 'CROSSING COMPLETE' : 'PAUSED'
    el('resume').textContent = this.help ? 'Back' : phase === 'complete' ? 'Drive again' : 'Resume'
  }
  tick(renderer) {
    const { car: c, progress } = this.game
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
