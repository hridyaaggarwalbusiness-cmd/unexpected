import { createSpray } from './effects/Spray.js'
import { Engine } from './audio/Engine.js'
import './ui/style.css'
import { Input } from './core/Input.js'
import { Renderer } from './rendering/Renderer.js'
import { Rig } from './rendering/Camera.js'
import { Game } from './gameplay/Game.js'
import { Road } from './world/Road.js'
import { createWorld } from './world/World.js'
import { makeAurex } from './vehicle/Aurex.js'
import { Instruments, el } from './ui/Instruments.js'

async function init() {
  const renderer = new Renderer(el('scene'))
  const input = new Input()
  const audio = new Engine()
  const road = new Road()
  const game = new Game(road, input, Math.floor(Math.random() * 10000))
  const rig = new Rig(renderer.camera, road)
  const ui = new Instruments(game)
  const model = makeAurex(renderer.scene)
  const spray = createSpray(model.root)
  const d = game.director
  const world = await createWorld(renderer, road, d)
  audio.director = d
  d.onEffect = (...args) => {
    world.effects.burst(...args)
    audio.effect(...args)
  }
  d.onReset = () => {
    renderer.blur.reset()
    renderer.rear.last = -1
    world.deck.primed = false
    world.effects.reset(d)
    audio.reset()
    rig.mode = 0
    rig.reset()
    input.held.clear()
  }
  let dirty = true
  let lastPhysics = 0
  const simulate = (time) => {
    if (time <= lastPhysics) return
    if (lastPhysics) game.advance((time - lastPhysics) * 0.001)
    lastPhysics = time
  }
  // Long GPU waits can space presentation callbacks further apart than the
  // catch-up budget. Keep the same accumulator moving on slow displays.
  const fallback = setInterval(() => {
    if (game.phase !== 'driving' || !renderer.economy || renderer.fps >= 15) return
    const now = performance.now()
    if (now - lastPhysics > 32) {
      simulate(now)
      audio.update(game.car)
    }
  }, 20)
  const start = () => {
    game.change('driving')
    rig.reset()
  }
  const mute = () => {
    audio.toggle()
    const button = el('sound')
    button.title = audio.muted ? 'Unmute (M)' : 'Mute (M)'
    button.setAttribute('aria-label', button.title)
    button.classList.toggle('muted', audio.muted)
  }
  window.addEventListener('pointerdown', () => audio.start(), { once: true })
  game.addEventListener('phase', () => {
    renderer.blur.reset()
    lastPhysics = 0
    audio.driving = game.phase === 'driving'
    audio.volume()
    dirty = true
  })
  game.addEventListener('collision', () => audio.hit(game.car.crash))
  el('sound').onclick = mute
  el('ignite').onclick = () => {
    audio.start()
    start()
  }
  input.bind(
    (code) => {
      audio.start()
      if (code === 'KeyM') mute()
      dirty = true
      if (code === 'F3') el('debug').hidden = !el('debug').hidden
      if (ui.help) {
        if (code === 'Escape' || code === 'Enter') ui.close()
        return
      }
      if (code === 'KeyR') {
        input.held.clear()
        game.restart(!!d.reason)
        rig.reset()
      }
      if (
        code === 'KeyC' &&
        !d.flight &&
        !d.reason &&
        !(d.won && d.state !== 'SAFE_DRIVE') &&
        game.phase === 'driving'
      ) {
        renderer.blur.reset()
        rig.switch()
      }
      if (game.phase === 'intro' && ['Enter', 'KeyW', 'ArrowUp'].includes(code)) start()
      else if (code === 'Escape') game.pause()
      else if (code === 'Enter' && game.phase !== 'driving') ui.close()
    },
    () => {
      if (game.phase === 'driving') game.pause()
    },
  )
  window.addEventListener('resize', () => {
    renderer.resize()
    dirty = true
  })
  let last = 0
  function render(time) {
    const dt = last ? Math.max(0, (time - last) * 0.001) : 0
    last = time
    if (dirty || game.phase === 'driving') {
      simulate(time)
      audio.update(game.car)
      const car = game.view
      model.update(car, d)
      if (game.phase === 'intro') rig.intro(car)
      else rig.update(car, Math.min(0.1, dt))
      if (game.phase !== 'intro') rig.disaster(car, d, ui.reduced)
      renderer.measure(dt, game.phase === 'driving')
      renderer.blur.mode = ui.blur
      renderer.low = ui.detail === 'Low' || (ui.detail === 'Auto' && renderer.economy)
      spray(game.car, d.clock, renderer.size.y)
      renderer.draw(world, car)
      ui.tick(renderer)
      dirty = false
    }
    requestAnimationFrame(render)
  }
  if (import.meta.env.DEV)
    window.gt = {
      game,
      renderer,
      model,
      world,
      rig,
      input,
      audio,
      ui,
      renderOnce: () => {
        dirty = true
      },
    }
  // Compile the preloaded ship, traffic, debris and deck variants before ignition.
  renderer.gl.compile(renderer.blur.quad, renderer.blur.cam)
  renderer.gl.compile(renderer.rear.panel, renderer.rear.screen)
  await document.fonts.ready
  if (renderer.gl.extensions.has('KHR_parallel_shader_compile'))
    await renderer.gl.compileAsync(renderer.scene, renderer.camera)
  else renderer.gl.compile(renderer.scene, renderer.camera)
  requestAnimationFrame((time) => {
    render(time)
    el('boot').remove()
  })
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      clearInterval(fallback)
      audio.dispose()
      world.dispose()
      renderer.dispose()
    }
  })
}
init().catch((e) => {
  console.error(e)
  el('boot').textContent = e.message
})
