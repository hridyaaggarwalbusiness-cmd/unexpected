import { MotionBlur } from './MotionBlur.js'
import { RearView } from './RearView.js'
import * as T from 'three'
import { graphics as G } from '../config.js'

export class Renderer {
  rear = new RearView()
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(56, 1, G.cameraNear, G.cameraFar)
  scale = 1
  economy = false
  frames = 0
  time = 0
  slow = 0
  fps = 0
  ms = 0
  size = new T.Vector2()
  viewport = new T.Vector2()
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL 2 is required. Enable hardware acceleration and reload.')
    const r = (this.gl = new T.WebGLRenderer({ canvas, context: gl, antialias: true }))
    r.outputColorSpace = T.SRGBColorSpace
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = G.exposure
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFShadowMap
    this.camera.layers.enable(1)
    this.camera.layers.enable(2)
    r.info.autoReset = false
    this.blur = new MotionBlur(r)
    this.resize()
  }
  resize() {
    const dpr = Math.min(devicePixelRatio, G.maxPixelRatio) * this.scale
    const canvas = this.gl.domElement
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight)
    this.viewport.set(width, height)
    // Keep every WebGL pass in integer physical pixels, applying DPR once.
    this.gl.setDrawingBufferSize(Math.round(width * dpr), Math.round(height * dpr), 1)
    this.blur.reset()
    this.gl.getDrawingBufferSize(this.size)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
  measure(dt, driving) {
    if (dt <= 0) return
    this.time += dt
    this.frames++
    if (this.time < 0.8) return
    this.fps = this.frames / this.time
    this.ms = 1000 / this.fps
    this.time = this.frames = 0
    if (!driving || !G.adaptiveResolution) return
    let next = this.scale
    if (this.fps < G.targetFPS * 0.78) {
      next -= this.fps < G.minimumFPS ? 0.16 : 0.07
      this.slow = 0
    } else if (this.fps > G.targetFPS * 0.96 && ++this.slow >= 5) {
      next += 0.06
      this.slow = 0
    } else if (this.fps < G.targetFPS * 0.96) this.slow = 0
    next = T.MathUtils.clamp(next, G.minRenderScale, 1)
    if (next <= 0.73 && this.fps < G.minimumFPS) this.economy = true
    if (this.economy && this.fps < 20) this.constrained = true
    if (next > 0.9) this.economy = this.constrained = false
    if (next !== this.scale) {
      this.scale = next
      this.resize()
    }
  }
  draw(world, car) {
    this.gl.info.reset()
    this.gl.setViewport(0, 0, this.size.x, this.size.y)
    this.camera.updateMatrixWorld()
    this.rear.prepare(this, world.director)
    world.update(car, this)
    this.blur.draw(this, world.director, car)
    this.rear.draw(this, world.director, car)
  }
  dispose() {
    this.blur.dispose()
    this.rear.dispose()
    const resources = new Set()
    this.scene.traverse((o) => {
      if (o.isInstancedMesh) resources.add(o)
      if (o.shadow) resources.add(o.shadow)
      if (o.isSkinnedMesh) resources.add(o.skeleton)
      if (o.geometry) resources.add(o.geometry)
      if (o.material) {
        resources.add(o.material)
        if (o.material.map) resources.add(o.material.map)
      }
    })
    for (const r of resources) r.dispose()
    this.gl.dispose()
  }
}
