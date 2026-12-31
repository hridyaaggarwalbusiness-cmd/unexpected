import { buildSlabs } from './Slabs.js'
import * as T from 'three'
import { bridge as B } from '../config.js'

const vertexShader = `
#include <common>
#include <shadowmap_pars_vertex>
varying float fracture;
varying vec3 point;
varying vec2 space;
varying vec4 mirror;
attribute float failure;
uniform mat4 reflection;
void main(){
  fracture=failure;
  vec4 worldPosition=modelMatrix*vec4(position,1.);
  vec3 transformedNormal=normalMatrix*normal;
  point=worldPosition.xyz;
  space=uv;
  mirror=reflection*worldPosition;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
}`

const fragmentShader = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
varying float fracture;
varying vec3 point;
varying vec2 space;
varying vec4 mirror;
uniform sampler2D asphalt;
uniform sampler2D reflected;
uniform float laneWidth;
uniform float jointLength;
uniform vec4 car;
uniform float grounded;uniform float brake;uniform vec4 wake[12];
float stroke(float x,float width){
  float w=clamp(fwidth(x),.001,.16);
  return 1.-smoothstep(width-w,width+w,abs(x));
}
void main(){
  float x=space.x, s=space.y;
  vec2 d=space/5.25;
  float dist=distance(cameraPosition,point);
  vec3 v=normalize(cameraPosition-point);
  float g=texture2D(asphalt,d).r;
  float variation=texture2D(asphalt,d*vec2(.15,.085)).r;
  float rut=abs(mod(x,laneWidth)-.5*laneWidth);
  float track=(1.-smoothstep(.001,.38,abs(rut-.82)));
  float large=texture2D(asphalt,d*vec2(.064,.025)+.62).r;
  float wet=clamp(.34+6.*(variation-.14)+2.8*(large-.14)+2.5*(g-.14)-track*.17,.035,.94);
  vec3 col=vec3(.035,.041,.054)*(0.55+32.*g*g)*(1.-.32*track);
  float lines=max(stroke(x,.075),stroke(abs(x)-laneWidth,.075));
  float dash=stroke(mod(s+3.,11.)-5.5,1.75);
  float edge=stroke(abs(x)-laneWidth*2.,.085);
  float paint=max(edge,lines*dash);
  float studs=stroke(abs(x)-laneWidth*2.-.13,.045)*stroke(mod(s,6.)-3.,.09);
  col=mix(col,vec3(.85,.83,.77)*(.27+3.4*g),paint);
  float yellow=stroke(abs(x)-8.88,.06);
  col=mix(col,vec3(.72,.4,.03),yellow);
  float joint=abs(mod(s+jointLength*.5,jointLength)-jointLength*.5);
  col=mix(col,vec3(.014,.017,.023),.84*stroke(joint,.047));
  col+=vec3(.08)*stroke(joint-.067,.013);
  if(fracture>.0){
    float split=abs(mod(s+sin(x*3.)*.31+.1*sin(x*10.)+(g-.14)*1.3,6.8)-3.4);
    float lengthwise=abs(x+sin(s*1.38)*.22+sin(6.*s)*.062);
    float cut=min(split,lengthwise);
    col*=1.-fracture*.93*(1.-smoothstep(.016,.11,cut));
    wet*=.47;
  }
  float shadow=getShadowMask();
  col*=mix(vec3(.40,.48,.62),vec3(1.08,.95,.9),shadow);
  col+=vec3(1.,.68,.25)*studs;
  vec2 coord=.5*mirror.xy/mirror.w+.5;
  float distortion=(g-.138)*.115+(variation-.138)*.07;
  coord+=vec2(distortion*.32,distortion*1.8);
  vec3 reflectedColor=texture2D(reflected,coord).rgb;
  float amount=(.04+.55*pow(1.-clamp(v.y,0.,1.),4.))*(.175+wet*.71)*(1.-paint*.75);
  vec2 border=smoothstep(vec2(0.),vec2(.075),min(coord,1.-coord));
  amount*=border.x*border.y*step(.01,mirror.w);
  col=mix(col,min(reflectedColor,vec3(4.5,2.9,1.7)),amount);
  if(s>3370. && s<3510.){
    float wetTrack=0.;
    for(int i=0;i<12;i++){
      vec4 w=wake[i];
      float ax=abs(abs(x-w.x)-.84);
      wetTrack=max(wetTrack,w.z*(1.-smoothstep(.055,.168,ax))*(1.-smoothstep(1.25,2.4,abs(s-w.y))));
    }
    col*=1.-.41*wetTrack;
  }
  vec2 delta=vec2(space.x,-space.y)-car.xy;
  vec2 p=mat2(car.w,-car.z,car.z,car.w)*delta;
  float ao=1.-smoothstep(.35,1.24,length(vec2(p.x*.88,p.y*.42)));
  col*=1.-.91*ao*grounded;
  col+=vec3(1.,.016,.009)*(.28+brake*.55)*exp(-pow(abs(abs(p.x)-.69)*2.8,2.)-abs(p.y-2.4)*.86)*wet;
  col*=1.-.55*smoothstep(8.4,9.23,abs(x));
  gl_FragColor=vec4(mix(col,vec3(.92,.51,.33),1.-exp(-.00000105*dist*dist)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Deck {
  camera = new T.PerspectiveCamera()
  reflection = new T.WebGLRenderTarget(512, 288, { type: T.HalfFloatType })
  dir = new T.Vector3()
  normal = new T.Vector3()
  origin = new T.Vector3()
  constructor(scene, road, texture) {
    this.road = road
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.anisotropy = 4
    const uniforms = (this.uniforms = T.UniformsUtils.merge([
      T.UniformsLib.lights,
      {
        car: { value: new T.Vector4() },
        brake: { value: 0 },
        grounded: { value: 1 },
        wake: { value: Array.from({ length: 12 }, () => new T.Vector4()) },
        reflection: { value: new T.Matrix4() },
        laneWidth: { value: B.laneWidth },
        jointLength: { value: B.segmentLength },
      },
    ]))
    uniforms.asphalt = { value: texture }
    uniforms.reflected = { value: this.reflection.texture }
    const material = new T.ShaderMaterial({ uniforms, lights: true, vertexShader, fragmentShader })
    this.slabs = buildSlabs(scene, road)
    this.mesh = new T.Mesh(this.slabs.surface, material)
    this.mesh.frustumCulled = false
    road.onSegmentChange = this.slabs.sync
    this.mesh.receiveShadow = true
    scene.add(this.mesh)
  }
  update(car, { gl, scene, camera, size, economy, low }, d) {
    economy ||= low
    this.slabs.update(car.s, this.damaged, economy)
    this.damaged = this.road.structure.time >= 0
    this.uniforms.car.value.set(car.x, -car.s, Math.sin(car.yaw), Math.cos(car.yaw))
    this.uniforms.brake.value = car.brake
    // Retain the projecting matrix with the corresponding planar texture.
    // Large moves, cuts and direction changes invalidate it immediately.
    const now = d.clock
    if (!d.won) {
      this.wakeAt = 0
      for (const w of this.uniforms.wake.value) w.z = 0
    } else {
      for (const w of this.uniforms.wake.value) if (w.z > 0) w.z = Math.max(0, 1 - (now - w.w) / 0.94)
      if (Math.abs(car.slip) > 0.06 && car.s - this.wakeAt > 2.5) {
        this.wakeAt = car.s
        this.uniforms.wake.value[Math.floor(car.s / 2.5) % 12].set(
          car.x - Math.sin(car.yaw) * 1.39,
          car.s - 1.39,
          1,
          now,
        )
      }
    }
    this.uniforms.grounded.value = 1 - T.MathUtils.smoothstep(car.y - this.road.elevation(car.s), 0.1, 2.5)
    const cadence = economy ? 1 / 20 : 1 / 35
    if (
      this.primed &&
      now > this.baked &&
      now - this.baked < cadence &&
      camera.position.distanceToSquared(this.eye) < 25 &&
      Math.abs(camera.quaternion.dot(this.rotation)) > 0.999 &&
      this.aspect === camera.aspect
    )
      return
    this.baked = now
    this.eye ??= new T.Vector3()
    this.rotation ??= new T.Quaternion()
    this.eye.copy(camera.position)
    this.rotation.copy(camera.quaternion)
    this.aspect = camera.aspect
    const cam = this.camera
    const n = this.road.getRoadNormal(car.s, this.normal)
    const origin = this.road.getRoadPosition(car.s, this.origin)
    origin.y = d.flight ? this.road.elevation(car.s) : car.y

    cam.position.copy(camera.position).sub(origin).reflect(n).add(origin)
    camera.getWorldDirection(this.dir).reflect(n)
    cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(n)
    cam.lookAt(this.dir.add(cam.position))
    cam.projectionMatrix.copy(camera.projectionMatrix)
    cam.updateMatrixWorld()
    this.uniforms.reflection.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    // Detail layer 1 includes the full car and roadside hardware. The low
    // resolution pass retains the cables, lamps, railings, skyline and sky.
    // Exclude the large off-axis hull and particles from the road pass.
    cam.layers.mask = 1
    const ratio = Math.min(economy ? 0.26 : 0.4, 820 / size.x)
    this.reflection.setSize(Math.ceil(size.x * ratio), Math.ceil(size.y * ratio))
    this.mesh.visible = false
    if (!this.primed) {
      gl.shadowMap.needsUpdate = true
      this.primed = true
    }
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(this.reflection)
    gl.render(scene, cam)
    gl.setRenderTarget(null)
    gl.shadowMap.autoUpdate = true
    this.mesh.visible = true
  }
}
