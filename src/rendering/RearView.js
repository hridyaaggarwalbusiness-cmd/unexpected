import { place } from '../world/Path.js'
import * as T from 'three'

// Use a small texture so the mirror can update independently of the chase
// camera. The proximity gauge still operates when there is no GPU headroom.
export class RearView {
  camera = new T.PerspectiveCamera(23, 4, 0.3, 430)
  screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  target = new T.WebGLRenderTarget(352, 88)
  last = -1
  targetPoint = new T.Vector3()
  constructor() {
    this.camera.layers.enable(1)
    this.camera.layers.enable(2)
    this.panel = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { rear: { value: this.target.texture } },
        vertexShader: `varying vec2 coord;
        void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader: `uniform sampler2D rear;
        varying vec2 coord;
        void main(){
          vec2 edge=abs(coord-.5);
          float rim=max(edge.y,edge.x*4.-1.5+edge.y*.09);
          if(rim>.498) discard;
          vec3 c=texture2D(rear,vec2(1.-coord.x,coord.y)).rgb;
          c*=1.-.75*smoothstep(.36,.493,rim);
          gl_FragColor=vec4(mix(c,vec3(.019,.023,.039),smoothstep(.456,.473,rim)),1.);
          #include <colorspace_fragment>
        }`,
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.panel.frustumCulled = false
  }
  prepare(r, d) {
    const available =
      !r.economy &&
      (r.fps === 0 || r.fps > (d.rear ? 36 : 47)) &&
      r.viewport.x > 830 &&
      r.camera.aspect > 1.35
    const p = d.pursuit
    const pursuit =
      !p.events.camera.shot && p.chasing && p.alert > 8 && !p.events.blocked && p.events.breach < 0
    d.rear =
      available &&
      ((d.active && d.time >= 3.5 && !d.won && !d.reason && !d.final) || pursuit) &&
      d.game.phase === 'driving'
    if (!d.rear) this.last = -1
  }
  draw({ gl, scene, size }, d, c) {
    if (!d.rear) return
    const cam = this.camera
    const auto = gl.autoClear
    const p = d.pursuit
    if (this.last < 0 || d.clock - this.last > (p.events.active ? 0.057 : 0.12)) {
      if (p.active) {
        const x = Math.sin(c.yaw),
          z = Math.cos(c.yaw)
        place(cam.position, c.x - 2.38 * x, c.y + 1.56, c.s - 2.38 * z)
        cam.lookAt(place(this.targetPoint, c.x - 36 * x, c.y + 1.26, c.s - 36 * z))
      } else {
        cam.position.set(c.x, c.y + 3.4, -c.s + 3)
        cam.lookAt(c.x, c.y + 6, -c.s + 93)
      }
      const shadow = gl.shadowMap.autoUpdate
      gl.shadowMap.autoUpdate = false
      gl.setRenderTarget(this.target)
      gl.render(scene, cam)
      gl.setRenderTarget(null)
      gl.shadowMap.autoUpdate = shadow
      this.last = d.clock
    }
    const width = Math.round(Math.min(size.x * 0.212, size.y * 0.43))
    const h = Math.round(width * 0.25)
    gl.autoClear = false
    gl.setViewport(Math.floor((size.x - width) / 2), size.y - h - Math.round(size.y * 0.04), width, h)
    gl.render(this.panel, this.screen)
    gl.setViewport(0, 0, size.x, size.y)
    gl.autoClear = auto
  }
  dispose() {
    this.target.dispose()
    this.panel.geometry.dispose()
    this.panel.material.dispose()
  }
}
