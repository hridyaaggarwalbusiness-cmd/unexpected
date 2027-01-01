import * as T from 'three'

// Reproject a bounded history of surface impulses in chart space. R/G store
// positive/negative height separately so even RGBA8 supports additive blending.
// B is aeration, which outlives the initial wave. No readback or feedback loop.
export class Wake {
  target = new T.WebGLRenderTarget(256, 256, { depthBuffer: false })
  center = new T.Vector2()
  camera = new T.Camera()
  scene = new T.Scene()
  capacity = 192
  data = new T.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4)
  color = new T.Color()
  cursor = 0
  active = { value: 0 }
  constructor(clock) {
    const geo = new T.PlaneGeometry(2, 2)
    geo.setAttribute('impulse', this.data.setUsage(T.DynamicDrawUsage))
    const mat = new T.ShaderMaterial({
      uniforms: { clock, center: { value: this.center } },
      vertexShader: `
        attribute vec4 impulse;
        uniform vec2 center;
        uniform float clock;
        varying vec2 q;
        varying float age,power,front;
        void main(){
          age=clock-impulse.z;
          power=impulse.w;
          front=.18+age*(1.32+.57*power);
          q=position.xy*(front+1.);
          gl_Position=vec4((impulse.xy-center+q)/24.,0.,1.);
          if(age<0.||age>4.2||power==0.) gl_Position=vec4(2.,2.,0.,1.);
        }`,
      fragmentShader: `
        varying vec2 q;
        varying float age,power,front;
        void main(){
          float r=length(q),d=r-front;
          float energy=power*exp(-1.18*age);
          float h=energy*.42*cos(9.*d)*exp(-3.7*abs(d));
          float foam=power*(.23*exp(-2.6*abs(d)-age)+
            .6*exp(-r*r/(.15+.51*age)-.89*age));
          gl_FragColor=vec4(max(h,0.),max(-h,0.),foam,1.);
        }`,
      depthTest: false,
      depthWrite: false,
      blending: T.AdditiveBlending,
      transparent: true,
    })
    this.mesh = new T.InstancedMesh(geo, mat, this.capacity)
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
    this.reset()
  }
  reset() {
    this.data.array.fill(0)
    this.data.needsUpdate = true
    this.last = -Infinity
    this.active.value = 0
  }
  add(x, s, t, strength) {
    this.data.setXYZW(this.cursor++ % this.capacity, x, s, t, strength)
    this.data.needsUpdate = true
    this.last = t
  }
  update(gl, c, t, low) {
    this.active.value = +(t - this.last < 4.2)
    if (!this.active.value) return
    const size = low ? 160 : 256
    this.target.setSize(size, size)
    this.center.set(Math.round(c.x), Math.round(c.s))
    const prev = gl.getRenderTarget(),
      alpha = gl.getClearAlpha()
    gl.getClearColor(this.color)
    gl.setClearColor(0, 0)
    gl.setRenderTarget(this.target)
    gl.render(this.scene, this.camera)
    gl.setRenderTarget(prev)
    gl.setClearColor(this.color, alpha)
  }
  dispose() {
    this.target.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
