import { TUNNEL, PORTAL } from '../city/Network.js'
import { asphalt } from '../city/Asphalt.js'
import { buildSlabs } from './Slabs.js'
import * as T from 'three'
import { bridge as B } from '../config.js'

const vertexShader = `
#include <common>
#include <shadowmap_pars_vertex>
varying float fracture;
varying vec4 streetData;
varying vec3 point;
varying vec2 space;
varying vec4 mirror;
attribute float failure;
attribute vec4 street;
uniform mat4 reflection;
void main(){
  fracture=failure;streetData=street;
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
varying vec4 streetData;
varying vec3 point;
varying vec2 space;
varying vec4 mirror;
uniform sampler2D asphalt;
uniform sampler2D reflected, relief, grain;
uniform vec4 emergency[3];
uniform vec3 spot, ignition, sunlight;
uniform float coast, mirrorStrength;

uniform float laneWidth;
uniform float jointLength;
uniform vec4 car;
uniform float grounded;uniform float brake;uniform vec4 wake[12];
float seed(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float patchNoise(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(seed(i),seed(i+vec2(1.,0.)),f.x),mix(seed(i+vec2(0.,1.)),seed(i+1.),f.x),f.y);
}
float stroke(float x,float width){
  float w=clamp(fwidth(x),.001,.16);
  return 1.-smoothstep(width-w,width+w,abs(x));
}
void main(){
  float x=space.x, s=space.y;
  bool city=streetData.w>.5;
  vec2 chart=city?streetData.xy:space;
  vec2 d=space/5.25;
  float width=city?streetData.z:9.2;
  float portal=smoothstep(${TUNNEL}.,${TUNNEL + 5}.,chart.y)*(1.-smoothstep(${PORTAL - 4}.,${PORTAL}.,chart.y));
  float dist=distance(cameraPosition,point);
  vec3 v=normalize(cameraPosition-point);
  // The scan is sRGB. Keep the calibration of the original wear masks
  // in encoded space and use linear reflectance for the diffuse lobe.
  float albedo=texture2D(asphalt,d).r;
  float g=1.055*pow(max(.0001,albedo),.41667)-.055;
  float variation=1.055*pow(texture2D(asphalt,d*vec2(.15,.085)).r,.41667)-.055;
  float rut=abs(mod(x,laneWidth)-.5*laneWidth);
  float track=(1.-smoothstep(.001,.38,abs(rut-.82)));
  float large=1.055*pow(texture2D(asphalt,d*vec2(.064,.025)+.62).r,.41667)-.055;
  float micro=texture2D(grain,d).r;
  vec2 normalTex=texture2D(relief,d*1.6).rg*2.-1.;
  normalTex+=.48*(texture2D(relief,d.yx*4.7).gr*2.-1.);
  float moisture=texture2D(grain,chart*vec2(.042,.074)).r;
  vec2 q=chart*vec2(.32,.21);
  float mask=.72*patchNoise(q)+.28*patchNoise(q*3.7)+.56*(variation-.12)+.45*(large-.12)+.36*(g-.12)+(.831-moisture)*.41;
  mask+=.17*smoothstep(width-3.5,width,abs(x))-.065*track;
  float wet=smoothstep(.36,.73,mask)*(1.-portal*.94);
  float pool=smoothstep(.685,.786,mask)*(1.-portal);
  vec3 col=vec3(.038,.041,.045)*(.43+40.*albedo)*(1.-.23*track);
  float fissure=abs(fract((s+1.1*sin(x*.46)+2.8*(variation-.14)+g)*.038)-.53);
  float repair=step(.87,fract(s/51.))*step(.55,fract(x*.14+.7+g*.13));
  col*=1.-.13*repair-.42*(1.-smoothstep(.0004,.0025,fissure));
  col*=1.35-.29*wet+.17*(micro-.5)+.18*normalTex.x;
  float seam=abs(fract((x+patchNoise(chart*.72)*.49+patchNoise(chart*4.3)*.08)*.217)-.56);
  float splitMask=(1.-smoothstep(.0007,.003+fwidth(seam),seam))*smoothstep(.53,.7,mask);
  col*=1.-.55*splitMask*(1.-smoothstep(12.,34.,dist));
  float lines=max(stroke(x,.075),stroke(abs(x)-laneWidth,.075));
  float dash=stroke(mod(s+3.,11.)-5.5,1.75);
  float edge=stroke(abs(x)-laneWidth*2.,.085);
  float paint=max(edge,lines*dash);
  float studs=stroke(abs(x)-laneWidth*2.-.13,.045)*stroke(mod(s,6.)-3.,.09);
  if(city){
    float inset=width>8.?7.26:width-.38;
    float middle=width>6.?stroke(abs(x)-inset*.5,.069)*dash:0.;
    paint=max(stroke(x,.065)*(streetData.w>1.5?dash:1.),max(middle,stroke(abs(x)-inset,.094)));
    paint*=1.-step(2.5,streetData.w);
    studs=stroke(abs(x)-inset-.17,.048)*stroke(mod(s,6.)-3.,.14);
  }
  paint*=clamp(.81+(g-.14)*6.,.28,.99);
  col=mix(col,vec3(.85,.83,.77)*(.27+3.4*g),paint);
  float yellow=city?0.:stroke(abs(x)-8.88,.06);
  col=mix(col,vec3(.72,.4,.03),yellow);
  float joint=city?2.:abs(mod(s+jointLength*.5,jointLength)-jointLength*.5);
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
  col*=mix(vec3(.43,.49,.57),vec3(1.13,1.08,1.01),shadow);
  float roughness=mix(clamp(.55+.38*micro-.13*track,.38,.93),.105,pool);
  vec3 n=normalize(vec3(normalTex.x*roughness,1.,normalTex.y*roughness));
  float spec=pow(max(0., dot(n,normalize(sunlight+v))),mix(360.,11.,roughness));
  col+=vec3(1.,.82,.54)*spec*(.025+.51*wet)*shadow*(1.-portal);
  col+=vec3(1.,.68,.25)*studs;
  vec2 coord=.5*mirror.xy/mirror.w+.5;
  float distortion=(g-.138)*.115+(variation-.138)*.07;
  coord+=(vec2(distortion*.32,distortion*1.8)+normalTex*.015)*(1.-.78*pool);
  vec3 reflectedColor=texture2D(reflected,coord).rgb;
  float amount=(.025+.70*pow(1.-clamp(v.y,0.,1.),3.))*(.032+wet*.12+pool*.68)*(1.-paint*.75)*(1.-smoothstep(83.,225.,dist)*.74);
  vec2 border=smoothstep(vec2(0.),vec2(.075),min(coord,1.-coord));
  amount*=mirrorStrength*border.x*border.y*step(.01,mirror.w);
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
  if(city){
    float gutter=stroke(width-abs(x)-.2,.2)*(1.-step(2.5,streetData.w));
    col*=1.-gutter*(.38+.35*stroke(mod(s,13.)-5.,.42)*stroke(fract(s*7.)-.5,.24));
    col*=1.-portal*.62;
    col+=portal*vec3(.078,.057,.036)*(.57+.43*cos(chart.y*.785));
    for(int i=0;i<3;i++){
      vec4 lamp=emergency[i];
      vec2 dp=(chart-lamp.xy)*vec2(.68,.28);
      col+=lamp.w*mix(vec3(.015,.16,1.),vec3(1.,.024,.013),lamp.z)*(.17+wet*.36)/(1.+dot(dp,dp));
    }
    vec2 fireDist=(chart-ignition.xy)*vec2(.46,.21);
    col+=vec3(2.8,.79,.052)*ignition.z*(.43+pool)/(1.+dot(fireDist,fireDist));
    col+=vec3(.19,.2,.16)*spot.z*(1.-smoothstep(1.,6.,length(chart-spot.xy)));
  }
  vec2 delta=vec2(chart.x,-chart.y)-car.xy;
  vec2 p=mat2(car.w,-car.z,car.z,car.w)*delta;
  float ao=1.-smoothstep(.35,1.24,length(vec2(p.x*.88,p.y*.42)));
  col*=1.-.91*ao*grounded;
  col+=vec3(1.,.016,.009)*(.28+brake*.55)*exp(-pow(abs(abs(p.x)-.69)*2.8,2.)-abs(p.y-2.4)*.86)*wet;
  col*=1.-.45*smoothstep(width-.82,width+.04,abs(x))*(1.-step(2.5,streetData.w));
  gl_FragColor=vec4(mix(col,mix(vec3(.92,.51,.33),vec3(.48,.595,.68),coast),1.-exp(-mix(.00000105,.000008,coast)*dist*dist)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Deck {
  camera = new T.PerspectiveCamera()
  reflection = new T.WebGLRenderTarget(512, 288, { type: T.HalfFloatType })
  dir = new T.Vector3()
  normal = new T.Vector3()
  origin = new T.Vector3()
  constructor(scene, road, texture, maps) {
    this.road = road
    texture.colorSpace = T.SRGBColorSpace
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.anisotropy = maps.aniso
    const uniforms = (this.uniforms = T.UniformsUtils.merge([
      T.UniformsLib.lights,
      {
        coast: { value: 0 },
        mirrorStrength: { value: 1 },
        sunlight: { value: new T.Vector3() },
        spot: { value: new T.Vector3() },
        ignition: { value: new T.Vector3() },
        emergency: { value: Array.from({ length: 3 }, () => new T.Vector4()) },
        car: { value: new T.Vector4() },
        brake: { value: 0 },
        grounded: { value: 1 },
        wake: { value: Array.from({ length: 12 }, () => new T.Vector4()) },
        reflection: { value: new T.Matrix4() },
        laneWidth: { value: B.laneWidth },
        jointLength: { value: B.segmentLength },
      },
    ]))
    uniforms.grain = { value: maps.rough }
    uniforms.relief = { value: maps.normal }
    uniforms.asphalt = { value: texture }
    uniforms.reflected = { value: this.reflection.texture }
    const material = new T.ShaderMaterial({ uniforms, lights: true, vertexShader, fragmentShader })
    material.defaultAttributeValues.street = [0, 0, 0, 0]
    this.streets = asphalt(scene, road, material)
    this.streets.renderOrder = -1
    this.slabs = buildSlabs(scene, road)
    this.mesh = new T.Mesh(this.slabs.surface, material)
    this.mesh.frustumCulled = false
    road.onSegmentChange = this.slabs.sync
    this.mesh.receiveShadow = true
    scene.add(this.mesh)
  }
  update(car, { gl, scene, camera, size, economy, low, constrained }, d) {
    economy ||= low
    this.streets.visible = car.s > 2750
    this.uniforms.coast.value = T.MathUtils.smoothstep(car.s, 3130, 3660)
    if (car.s < 4000 || this.mesh.visible) this.slabs.update(car.s, this.damaged, economy)
    this.mesh.visible = car.s < 4000
    this.damaged = this.road.structure.time >= 0
    // On foot the shared simulation root follows the walker. Leave the
    // tyre occlusion and reflected tail lamps with the parked Aurex.
    const roam = d.pursuit?.roam
    const body = roam && !roam.vehicle ? roam.aurex : car
    this.uniforms.car.value.set(body.x, -body.s, Math.sin(body.yaw), Math.cos(body.yaw))
    this.uniforms.brake.value = body === car ? car.brake : 0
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
    this.uniforms.grounded.value = 1 - T.MathUtils.smoothstep(body.y - this.road.elevation(body.s), 0.1, 2.5)
    // Keep the road and water on the same fallback. A skipped mirror must
    // never project the last capture onto a new view or leave a stale lamp.
    this.uniforms.mirrorStrength.value = constrained ? 0 : 1
    if (constrained) {
      this.wasCoastal = undefined
      return
    }
    const cadence = this.coastal
      ? economy
        ? 1 / 10
        : 1 / 20
      : car.s > 3500
        ? economy
          ? 1 / 12
          : 1 / 25
        : economy
          ? 1 / 20
          : 1 / 35
    if (
      this.primed &&
      this.wasCoastal === this.coastal &&
      now >= this.baked &&
      now - this.baked < cadence &&
      camera.position.distanceToSquared(this.eye) < 25 &&
      Math.abs(camera.quaternion.dot(this.rotation)) > 0.999 &&
      this.aspect === camera.aspect
    )
      return
    this.wasCoastal = this.coastal
    this.baked = now
    this.eye ??= new T.Vector3()
    this.rotation ??= new T.Quaternion()
    this.eye.copy(camera.position)
    this.rotation.copy(camera.quaternion)
    this.aspect = camera.aspect
    const cam = this.camera
    const n = this.road.getRoadNormal(car.s, this.normal)
    const origin = this.road.getRoadPosition(car.s, this.origin, car.x)
    origin.y = d.flight ? this.road.elevation(car.s) : car.y

    if (this.coastal) {
      origin.y = 60.8
      n.set(0, 1, 0)
    }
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
    if (this.coastal) cam.layers.enable(3)
    const ratio = Math.min(economy ? 0.26 : this.coastal ? 0.5 : 0.4, (this.coastal ? 1080 : 820) / size.x)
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
    this.mesh.visible = car.s < 4000
  }
}
