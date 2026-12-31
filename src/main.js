import { Feedback } from './roam/Feedback.js'
import { Driver } from './roam/Driver.js'
import { Activities } from './roam/Activities.js'
import { Wanted } from './roam/Wanted.js'
import { Panel } from './roam/Panel.js'
import { Roam } from './roam/Roam.js'
import { View } from './roam/View.js'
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
  const rig = new Rig(renderer.camera, road, game.director.pursuit.fleet)
  const ui = new Instruments(game)
  const model = makeAurex(renderer.scene)
  const spray = createSpray(model.root)
  const d = game.director
  const [world, driver] = await Promise.all([createWorld(renderer, road, d), Driver.load()])
  const roam = new Roam(game, world.kit)
  const roamView = new View(roam, model, renderer, driver)
  roamView.effects = new Feedback(roam)
  new Activities(roam)
  new Wanted(roam)
  new Panel(roam)
  el('explore').onclick = () => {
    audio.start()
    roam.resume()
  }
  audio.director = d
  d.onEffect = (...args) => {
    world.effects.burst(...args)
    audio.effect(...args)
  }
  d.onReset = () => {
    roam.reset()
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
  let last = 0
  let lastPhysics = 0
  const simulate = (time) => {
    d.pursuit.reduced = ui.reduced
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
    last = 0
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
      if (roam.active && game.phase === 'driving' && roam.key(code)) return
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
        (!d.won || d.pursuit.active) &&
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
  // While the first resolution samples settle, don't queue several draws
  // ahead of a canvas resize. Poll without blocking the input/simulation.
  const { gl, scene, camera, blur, rear } = renderer
  const gpu = gl.getContext()
  let settling = true
  let submitted
  function render(time) {
    const dt = last ? Math.max(0, (time - last) * 0.001) : 0
    if (dirty || game.phase === 'driving') {
      simulate(time)
      if (submitted) {
        if (!dirty && gpu.clientWaitSync(submitted, 0, 0) === gpu.TIMEOUT_EXPIRED) {
          requestAnimationFrame(render)
          return
        }
        gpu.deleteSync(submitted)
        submitted = null
      }
      audio.update(game.car)
      const car = game.view
      if (roam.active) roamView.render(car, Math.min(0.1, dt))
      else {
        model.update(car, d)
        if (game.phase === 'intro') rig.intro(car)
        else rig.update(car, Math.min(0.1, dt))
        if (game.phase !== 'intro') rig.disaster(car, d, ui.reduced)
      }
      document.body.classList.toggle('walking', roam.active && !roam.vehicle && !roam.boat)
      document.body.classList.toggle('cutaway', !!d.pursuit.events.camera.shot && game.phase === 'driving')
      const scale = renderer.scale
      renderer.measure(dt, game.phase === 'driving')
      renderer.blur.mode = ui.blur
      renderer.low = ui.detail === 'Low' || (ui.detail === 'Auto' && renderer.economy)
      spray(game.car, d.clock, renderer.size.y)
      renderer.draw(world, car)
      if (settling && game.phase === 'driving') {
        if (dt > 0 && renderer.time === 0 && scale === renderer.scale) settling = false
        else submitted = gpu.fenceSync(gpu.SYNC_GPU_COMMANDS_COMPLETE, 0)
      }
      ui.tick(renderer)
      roam.panel?.draw()
      dirty = false
    }
    last = time
    requestAnimationFrame(render)
  }
  if (import.meta.env.DEV)
    window.gt = {
      game,
      roam,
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
  const parallel = gl.extensions.has('KHR_parallel_shader_compile')
  const compile = () => (parallel ? gl.compileAsync(scene, camera) : gl.compile(scene, camera))
  gl.compile(blur.quad, blur.cam)
  gl.compile(rear.panel, rear.screen)
  await Promise.all([document.fonts.ready, compile()])
  await globalThis.scheduler?.yield?.()

  // The linear scene target uses different programs from the sRGB title
  // frame. Exercise the actual pass, including speed-gated wheel and spray
  // buffers, without advancing the simulation or seeding temporal history.
  const preview = { ...game.view, contacts: 4, speed: 40 }
  model.update(preview, d)
  spray(preview, 0, renderer.size.y)
  rig.intro(game.view)
  camera.updateMatrixWorld()
  renderer.low = ui.detail === 'Low'
  blur.mode = ui.blur
  world.update(game.view, renderer)
  world.preloadCity(renderer)
  if (blur.supported && blur.mode !== 'Off') {
    gl.setRenderTarget(blur.prepareTarget(renderer))
    world.preloadCity(renderer)
    await compile()
    await globalThis.scheduler?.yield?.()
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.render(blur.quad, blur.cam)
  } else gl.render(scene, camera)

  // The city is still over 30 driving seconds away. Compile each variant
  // between frames and restore the previous target before yielding control.
  scene.add(world.city)
  let stopped = false
  const idle = () =>
    new Promise((resolve) => {
      if (window.requestIdleCallback) requestIdleCallback(resolve, { timeout: 1200 })
      else setTimeout(resolve, 64)
    })
  async function warmCity() {
    for (const target of [null, blur.target]) {
      await idle()
      if (stopped || (target && !blur.supported)) return
      const previous = gl.getRenderTarget()
      let pending
      try {
        gl.setRenderTarget(target)
        if (parallel) pending = gl.compileAsync(world.city, camera, scene)
        else gl.compile(world.city, camera, scene)
      } finally {
        gl.setRenderTarget(previous)
      }
      await pending
    }
  }
  requestAnimationFrame((time) => {
    render(time)
    el('boot').remove()
    warmCity().catch((error) => console.warn('City shader warm-up deferred to first draw', error))
  })
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      stopped = true
      if (submitted) gpu.deleteSync(submitted)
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
