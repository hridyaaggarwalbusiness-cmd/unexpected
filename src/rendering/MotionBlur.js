import { place, heading } from '../world/Path.js'
import * as T from 'three'

// Reproject the visible surface, not a previous colour buffer. Sampling
// only the current frame prevents ghosts at disocclusions and camera cuts.
const fragmentShader = `
uniform sampler2D picture,zBuffer;
uniform mat4 fromClip,toPrevious,carSpace,worldSpace;
uniform vec4 traffic[4];
uniform vec2 resolution;
uniform float shutter,strength,cap;
uniform vec3 heat;
uniform int taps;
varying vec2 tex;
vec3 readAt(vec2 uv){
 if(heat.z>0.){
   vec2 r=(uv-heat.xy)*vec2(1.75,1.);
   float w=1.-smoothstep(.04,.21,length(r));
   uv.x+=.0022*w*sin(uv.y*218.+heat.z*41.)*sin(uv.x*132.+heat.z*24.);
 }
 return texture2D(picture,uv).rgb;
}
vec3 sweep(){
 vec3 base=readAt(tex);
 float depth=texture2D(zBuffer,tex).r;
 if(depth>=.999999 || strength<=.001)return base;
 vec4 v=fromClip*vec4(tex*2.-1.,depth*2.-1.,1.);
 v/=v.w;
 // A tight oriented volume includes the body, glazing, tyres and LEDs.
 vec3 local=(carSpace*v).xyz;
 if(all(lessThan(abs(local-vec3(0.,.62,0.)),vec3(1.21,.75,2.48))))return base;
 vec4 old=toPrevious*v;
 vec3 w=(worldSpace*v).xyz;
 float actor=1.;
 if(-v.z<85.)for(int i=0;i<4;i++){
   vec3 rel=w-traffic[i].xyz;
   if(all(lessThan(abs(rel),vec3(1.45,2.,5.2))))actor=traffic[i].w;
 }
 if(old.w<.1)return base;
 vec2 px=(tex-(old.xy/old.w*.5+.5))*resolution*shutter*actor;
 float len=length(px);
 float edge=smoothstep(.08,.53,length((tex-.5)*vec2(1.,1.15)));
 float lengthPx=min(cap,len)*strength*mix(.14,1.,edge)*(1.-smoothstep(38.,115.,-v.z));
 if(lengthPx<.43)return base;
 vec2 delta=px*(lengthPx/max(.0001,len))/resolution;
 vec3 result=base;
 float total=1.;
 for(int i=1;i<9;i++){
   if(i>=taps)break;
   float t=float((i+1)/2)/float(taps-1)*(i%2==0?1.:-1.);
   vec2 q=tex+delta*t;
   float z=texture2D(zBuffer,q).r;
   float dz=abs(z-depth)/max(1.-depth,.000001);
   float weight=(1.-smoothstep(.05,.19,dz))*(1.-abs(t)*.9);
   result+=readAt(q)*weight;
   total+=weight;
 }
 return result/total;
}
void main(){
 // Restrict the halo to HDR lamps and the solar disc.
 vec3 color=sweep();
 vec3 bloom=vec3(0.);
 for(int i=0;i<4;i++){
    vec2 d=vec2(i<2?1.:-1.,i%2==0?1.:-1.)*2.1/resolution;
    vec3 light=texture2D(picture,tex+d).rgb;
    bloom+=clamp(light-vec3(1.65),vec3(0.),vec3(4.));
 }
 gl_FragColor=vec4(color+.038*bloom,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`

export class MotionBlur {
  previous = new T.Matrix4()
  current = new T.Matrix4()
  anchor = new T.Vector3()
  car = new T.Matrix4()
  euler = new T.Euler()
  last = -1
  mode = 'Auto'
  active = false
  constructor(gl) {
    this.supported = gl.extensions.has('EXT_color_buffer_float')
    this.target = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthTexture: new T.DepthTexture(1, 1),
    })
    const u = (this.u = {})
    for (const [key, value] of Object.entries({
      picture: this.target.texture,
      zBuffer: this.target.depthTexture,
      fromClip: new T.Matrix4(),
      toPrevious: new T.Matrix4(),
      carSpace: new T.Matrix4(),
      worldSpace: new T.Matrix4(),
      resolution: new T.Vector2(),
      heat: new T.Vector3(),
      shutter: 0,
      strength: 0,
      cap: 0,
      taps: 7,
      traffic: Array.from({ length: 4 }, () => new T.Vector4()),
    }))
      u[key] = { value }
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: u,
        depthTest: false,
        depthWrite: false,
        vertexShader: 'varying vec2 tex; void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader,
      }),
    )
    this.quad.frustumCulled = false
  }
  reset() {
    this.last = -1
    this.active = false
  }
  lowDetail(renderer) {
    return this.mode === 'Low' || (this.mode === 'Auto' && (renderer.economy || renderer.low))
  }
  prepareTarget(renderer, low = this.lowDetail(renderer)) {
    const { size, economy } = renderer,
      target = this.target
    // The coastal transmission pass reads the opaque scene before drawing
    // water. Only a single-sample depth attachment can be copied mid-pass.
    const samples = this.mode === 'High' && !this.coastal ? 2 : 0
    if (target.samples !== samples) {
      target.dispose()
      target.samples = samples
    }
    // Keep a single-sample scene target under load. Going straight
    // back to the canvas restores expensive default-framebuffer MSAA.
    // The existing adaptive buffer already reduces the size in economy mode.
    const scale = low && (!economy || renderer.constrained) ? 0.84 : 1
    target.setSize(Math.round(size.x * scale), Math.round(size.y * scale))
    return target
  }
  draw(renderer, d, c) {
    const { gl, scene, camera, size } = renderer
    const speed = Math.abs(c.speed),
      t = d.clock
    const shot = d.pursuit?.events.camera.cut
    if (
      this.shot !== shot ||
      this.cut !== d.cinema?.cut ||
      this.flight !== !!d.flight ||
      Math.abs(c.s - this.station) > 100
    )
      this.reset()
    this.shot = shot
    this.cut = d.cinema?.cut
    this.station = c.s
    this.flight = !!d.flight
    const dt = t - this.last
    const low = this.lowDetail(renderer)
    this.active =
      this.supported &&
      (this.coastal || (this.mode !== 'Off' && speed > 11)) &&
      d.game.phase === 'driving' &&
      !d.sinking
    this.current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (this.active) {
      const target = this.prepareTarget(renderer, low),
        u = this.u
      const events = d.pursuit?.events
      const heat = u.heat.value
      heat.z = 0
      if (events?.fire > 0 && events.fire < 0.68 && !d.pursuit.reduced) {
        const origin = events.list.at(-1).ignition
        place(heat, origin.x, d.game.road.elevation(origin.s) + 4.2, origin.s).project(camera)
        heat.set(heat.x * 0.5 + 0.5, heat.y * 0.5 + 0.5, heat.z < 1 ? events.fire : 0)
      }
      u.resolution.value.copy(size)
      u.fromClip.value.copy(camera.projectionMatrixInverse)
      u.worldSpace.value.copy(camera.matrixWorld)
      u.toPrevious.value.multiplyMatrices(this.previous, camera.matrixWorld)
      this.euler.set(c.pitch, heading(c.s) - c.yaw, c.roll, 'YXZ')
      this.car.makeRotationFromEuler(this.euler).setPosition(place(this.anchor, c.x, c.y, c.s))
      u.carSpace.value.copy(this.car).invert().multiply(camera.matrixWorld)
      u.taps.value = d.scale < 0.65 ? 3 : low ? 5 : this.mode === 'High' ? 9 : 7
      u.cap.value = Math.min(36, size.y * 0.033)
      u.strength.value =
        this.mode !== 'Off' && this.last >= 0 && dt > 0 && dt < 0.115
          ? T.MathUtils.smoothstep(speed, 11, 86) * (d.flight ? 0.18 : 1)
          : 0
      u.shutter.value = ((d.scale ?? 1) * 0.0095) / Math.max(0.001, dt)
      let index = 0
      // Compensate nearby patrols and traffic using their actual world
      // positions on the curved road, including side-street headings.
      if (d.pursuit?.active) {
        for (const a of d.pursuit.fleet.cars) {
          if (index === 4) break
          if (!a.active || Math.abs(a.s - c.s) > 85 || Math.abs(a.x - c.x) > 35) continue
          place(this.anchor, a.x, d.game.road.elevation(a.s) + 1, a.s)
          const closing = 1 - (a.speed * Math.cos(a.yaw - c.yaw)) / Math.max(1, speed)
          u.traffic.value[index++].set(
            this.anchor.x,
            this.anchor.y,
            this.anchor.z,
            T.MathUtils.clamp(closing, 0.08, 1),
          )
        }
      } else
        for (const a of d.traffic.list) {
          if (index === 4) break
          if (Math.abs(a.s - c.s) < 85)
            u.traffic.value[index++].set(
              a.x,
              a.y + 1,
              -a.s,
              T.MathUtils.clamp(1 - a.speed / Math.max(1, speed), 0.08, 1),
            )
        }
      while (index < 4) u.traffic.value[index++].set(0, -999, 0, 1)
      gl.setRenderTarget(target)
      gl.render(scene, camera)
      gl.setRenderTarget(null)
      gl.render(this.quad, this.cam)
    } else gl.render(scene, camera)
    this.last = t
    this.previous.copy(this.current)
  }
  dispose() {
    this.target.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
