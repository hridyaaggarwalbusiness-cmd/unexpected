import * as T from 'three'
import { Wake } from './Wake.js'
import { random } from './Network.js'

export const seaLevel = 60.8
// Amplitude, chart-space wave vector (rad/m), angular frequency (rad/s).
const waves = [
  [0.225, 0.094, 0.043, 0.94],
  [0.13, 0.216, -0.137, 1.55],
  [0.117, 0.47, 0.105, 2.18],
  [0.074, 0.68, -0.29, 2.69],
  [0.038, 0.86, -0.39, 3.04],
  [0.022, 1.27, 0.73, 3.79],
].map(([a, k, l, w]) => [a, k, l, w, (0.54 * a) / Math.hypot(k, l)])

const { smoothstep } = T.MathUtils
function attenuation(x, s) {
  const open = smoothstep(-x, s < 5000 ? 32 : 256, s < 5000 ? 92 : 318)
  const surf = smoothstep(s, 12891, 12920) * (1 - smoothstep(s, 13274, 13299))
  return 0.24 + 0.76 * open + 0.43 * surf * smoothstep(-x, 239, 254) * (1 - open)
}
// Invert horizontal Gerstner drift at the sampling point. The second
// iteration corrects the first-order phase offset on steep crests.
function sample(x, s, t, out) {
  const damping = attenuation(x, s)
  let u = x,
    v = s,
    y = 0,
    dx = 0,
    ds = 0
  for (let pass = 0; pass < 3; pass++) {
    dx = ds = y = 0
    for (let i = 0; i < waves.length; i++) {
      const [a, k, l, w, q] = waves[i],
        phase = u * k + v * l - t * w
      if (pass < 2) {
        const shift = q * Math.cos(phase)
        dx += k * shift
        ds += l * shift
      } else {
        const h = Math.sin(phase)
        y += a * h
        if (out) {
          dx += q * k * w * h
          ds += q * l * w * h
        }
      }
    }
    u = x - damping * dx
    v = s - damping * ds
  }
  if (out) out.set(dx * damping, 0, ds * damping)
  return seaLevel + damping * y
}
export const waterHeight = (x, s, t) => sample(x, s, t)
export function getWaterVelocity(x, s, t, out = new T.Vector3()) {
  sample(x, s, t, out)
  out.y = (sample(x, s, t + 0.001) - sample(x, s, t - 0.001)) * 500
  return out
}
export function getWaterNormal(x, s, t, out = new T.Vector3()) {
  return out
    .set(
      sample(x - 0.05, s, t) - sample(x + 0.05, s, t),
      0.1,
      sample(x, s - 0.05, t) - sample(x, s + 0.05, t),
    )
    .normalize()
}

// Periodic directional capillary ripples with mipmaps for the horizon.
function windMap() {
  const size = 128,
    field = new Float32Array(size * size),
    pixels = new Uint8Array(size * size * 4)
  const rng = random(417)
  for (let i = 0; i < 32; i++) {
    const k = 2 + Math.floor(26 * rng()),
      l = Math.floor((rng() - 0.5) * k * 1.5),
      phase = rng() * 6.28
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        field[y * size + x] += Math.sin(phase + (2 * Math.PI * (k * x + l * y)) / size) / k
  }
  const at = (x, y) => field[(x & 127) + (y & 127) * size]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = 4 * (x + y * size)
      pixels[i] = T.MathUtils.clamp(128 + 250 * (at(x - 1, y) - at(x + 1, y)), 0, 255)
      pixels[i + 1] = T.MathUtils.clamp(128 + 310 * (at(x, y - 1) - at(x, y + 1)), 0, 255)
      pixels[i + 2] = T.MathUtils.clamp(128 + 90 * at(x, y), 0, 255)
      pixels[i + 3] = 255
    }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipMapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function ocean(kit, clock) {
  const wind = windMap()
  const snapshot = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
  })
  const wake = new Wake(clock)
  const hulls = Array.from({ length: 6 }, () => new T.Vector4())

  const u = {
    clock,
    wind: { value: wind },
    sky: { value: kit.sky },
    wakeTex: { value: wake.target.texture },
    wakeOn: wake.active,
    wakeCenter: { value: wake.center },
    origin: { value: new T.Vector2() },
    roadBase: { value: 0 },
    low: { value: 0 },
    hulls: { value: hulls },
    sun: { value: new T.Vector3(-0.96, 0.44, -0.07).normalize() },
    mirror: { value: null },
    projector: { value: new T.Matrix4() },
    reflection: { value: 0 },
    sceneDepth: { value: null },
    sceneColor: { value: null },
    size: { value: new T.Vector2() },
    useDepth: { value: 0 },
    viewRange: { value: new T.Vector2(0.12, 5000) },
  }
  kit.water = {
    uniforms: u,
    wake,
    disturb(x, s, t, strength) {
      wake.add(x, s, t, strength)
    },
    reset() {
      wake.reset()
    },
    dispose() {
      wake.dispose()
      wind.dispose()
      snapshot.dispose()
    },
    // Only sample a separate, resolved copy of an existing HDR target.
    // The canvas and MSAA paths use bathymetry and alpha transmission.
    capture(renderer, scene, camera) {
      const target = renderer.getRenderTarget()
      u.useDepth.value = 0
      if (
        !kit.water.near ||
        !target?.depthTexture ||
        target.samples ||
        target.texture.type !== T.HalfFloatType
      )
        return
      snapshot.setSize(target.width, target.height)
      renderer.initRenderTarget(snapshot)
      renderer.copyTextureToTexture(target.texture, snapshot.texture)
      renderer.copyTextureToTexture(target.depthTexture, snapshot.depthTexture)
      renderer.setRenderTarget(target)
      u.sceneDepth.value = snapshot.depthTexture
      u.sceneColor.value = snapshot.texture
      u.size.value.set(target.width, target.height)
      u.viewRange.value.set(camera.near, camera.far)
      u.useDepth.value = 1
    },
  }
  return new T.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    side: T.DoubleSide,
    vertexShader: `
      uniform vec2 origin, wakeCenter;
      uniform float roadBase, wakeOn;
      uniform sampler2D wakeTex;
      vec2 chart;
      varying vec3 P,N;
      varying vec2 st;
      varying float floorY;
      uniform float clock;
      void wave(inout vec3 d,inout vec2 slope,inout vec3 jac,float a,vec2 k,float w,float q){
        float phase=dot(chart,k)-clock*w;
        d.xz+=q*k*cos(phase);
        d.y+=a*sin(phase);
        slope+=k*a*cos(phase);
        jac-=q*sin(phase)*vec3(k.x*k.x,k.x*k.y,k.y*k.y);
      }
      void main(){
        // Compact metre-scale cells around the eye, coarse at the horizon.
        vec2 extent=position.xy;
        bool bella=origin.y>5000.;
        chart=clamp(origin+extent, bella?vec2(-680.,12518.):vec2(-560.,3504.),
                    bella?vec2(-219.,13318.):vec2(-10.,4624.));
        vec3 jac=vec3(0.);
        vec3 d=vec3(0.);
        vec2 slope=vec2(0.);
        ${waves.map(([a, k, l, w, q]) => 'wave(d,slope,jac,' + a + ',vec2(' + k + ',' + l + '),' + w + ',' + q + ');').join('\n')}
        float offshore=chart.y<5000.?smoothstep(32.,92.,-chart.x):smoothstep(256.,318.,-chart.x);
        float surf=smoothstep(12891.,12920.,chart.y)*(1.-smoothstep(13274.,13299.,chart.y));
        float damping=.24+.76*offshore+.43*surf*smoothstep(239.,254.,-chart.x)*(1.-offshore);
        mat2 world=mat2(.809017,-.587785,-.587785,-.809017);
        st=chart+d.xz*damping;
        floorY=54.;
        if(st.y>12900.&&st.y<13293.){
          float span=39.-2.4*sin(st.y*.061)-1.5*sin(st.y*.127);
          float f=clamp((-st.x-222.)/span,0.,1.42);
          float top=roadBase+1.15*(1.-cos((st.y-3504.)/88.));
          floorY=mix(top,60.8,f)+.11*sin(st.y*.71+st.x*.18)*sin(f*3.141593)-max(0.,-st.x-277.)*.18;
        }
        P=modelMatrix[3].xyz+vec3(world*(st-origin),d.y*damping).xzy;
        jac=vec3(1.,0.,1.)+jac*damping;
        vec2 grad=mat2(jac.z,-jac.y,-jac.y,jac.x)*slope*damping;
        N=normalize(vec3(world*(-grad),jac.x*jac.z-jac.y*jac.y).xzy);
        vec2 w=(st-wakeCenter)/48.;
        if(wakeOn>.5&&max(abs(w.x),abs(w.y))<.5){
          vec2 h=texture2D(wakeTex,w+.5).rg;
          P.y+=.095*(h.r-h.g);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `
      uniform sampler2D wind,sky,mirror,sceneColor,sceneDepth;
      uniform float clock,reflection,useDepth;
      uniform mat4 projector;
      uniform vec3 sun;
      uniform vec2 size,viewRange;
      uniform vec4 hulls[6];
      uniform sampler2D wakeTex;
      uniform float wakeOn,low;
      uniform vec2 wakeCenter;
      float heightAt(vec2 uv){
        return dot(texture2D(wakeTex,uv).rg,vec2(1.,-1.));
      }
      varying vec3 P,N;
      varying vec2 st;
      varying float floorY;
      float linearDepth(float z){
        return viewRange.x*viewRange.y/(viewRange.y-z*(viewRange.y-viewRange.x));
      }
      void main(){
        vec3 v=normalize(cameraPosition-P);
        float range=distance(P,cameraPosition);
        vec3 swell=texture2D(wind,st*.024+vec2(-.007,.004)*clock).rgb-.5;
        vec3 chop=texture2D(wind,st.yx*.087+vec2(.013,-.018)*clock+.032*swell.xy).rgb-.5;
        vec3 cap=low>.5&&range>55.?vec3(0.):texture2D(wind,st*.31+vec2(-.047,.022)*clock+.04*chop.xy).rgb-.5;
        float grain=swell.b*.45+chop.b*.38+cap.b*.17;
        vec2 slope=.32*swell.xy+.27*chop.yx+.17*cap.xy;
        float trail=0.;
        vec2 wakeUV=(st-wakeCenter)/48.+.5;
        if(wakeOn>.5&&max(abs(wakeUV.x-.5),abs(wakeUV.y-.5))<.49){
          vec2 px=vec2(1./mix(256.,160.,low),0.);
          slope+=.28*vec2(heightAt(wakeUV-px)-heightAt(wakeUV+px),
                           heightAt(wakeUV-px.yx)-heightAt(wakeUV+px.yx));
          trail=texture2D(wakeTex,wakeUV).b*(.83+grain);
        }
        mat2 world=mat2(.809017,-.587785,-.587785,-.809017);
        float rough=mix(.074,.21,smoothstep(6.,130.,range))+.07*trail;
        vec3 n=normalize(N+vec3(world*slope,0.).xzy);
        float facing=clamp(dot(v,n),0.,1.);
        float fresnel=.021+.915*pow(1.-facing,5.)*(1.-rough);
        vec3 r=reflect(-v,n);
        vec2 skyUV=vec2(fract(.44+atan(r.x,-r.z)/6.2831853),.5+asin(clamp(r.y,0.,1.))/3.14159);
        vec3 env=texture2D(sky,skyUV).rgb;
        vec3 reflected=mix(vec3(.08,.22,.32),env/(1.+env),.72);
        if(reflection>0.){
          vec4 clip=projector*vec4(P,1.);
          vec2 uv=.5+.5*clip.xy/clip.w+vec2(.14,.32)*n.xz/(1.+range*.035);
          float edge=max(abs(uv.x-.5),abs(uv.y-.5));
          vec3 image=texture2D(mirror,uv).rgb;
          reflected=mix(reflected,image/(1.+.85*image),.84*(1.-smoothstep(.35,.49,edge))*step(0.,clip.w));
        }
        float depth=max(0.,P.y-floorY+.062*grain);
        float intersection=depth;
        vec3 bottomLight=vec3(.57,.51,.32);
        if(useDepth>.5){
          vec2 uv=gl_FragCoord.xy/size;
          float z=linearDepth(gl_FragCoord.z);
          vec2 bend=(mat3(viewMatrix)*vec3(n.x,0.,n.z)).xy;
          vec2 bent=clamp(uv+vec2(bend.x,bend.y+n.z*.56)*.082*min(depth,1.5),.001,.999);
          if(linearDepth(texture2D(sceneDepth,bent).r)<z)bent=uv;
          intersection=max(0.,linearDepth(texture2D(sceneDepth,uv).r)-z);
          depth=min(depth,intersection*max(.22,v.y));
          bottomLight=texture2D(sceneColor,bent).rgb;
        }
        float optical=depth/max(.21,facing);
        vec3 tr=exp(-vec3(1.64,.58,.37)*optical);
        vec3 scatter=mix(vec3(.009,.295,.256),vec3(.003,.059,.127),smoothstep(.28,5.5,depth));
        float caustic=pow(max(0.,1.-abs(swell.x+chop.x+.12*cap.y)*2.9),5.);
        float causticLight=.48*caustic*smoothstep(.03,.59,depth);
        vec3 sea=bottomLight*tr*(.87+causticLight)+(1.-tr)*scatter*(.8+.42*dot(n,sun));
        float pier=12723.+51.*clamp(floor((st.y-12723.)/51.+.5),0.,3.);
        float dock=length(max(abs(st-vec2(-251.,pier))-vec2(25.,1.58),vec2(0.)));
        float hull=20.;
        if(range<80.)for(int i=0;i<6;i++){
          vec4 h=hulls[i];
          vec2 q=st-h.xy;
          q=mat2(cos(h.w),sin(h.w),-sin(h.w),cos(h.w))*q;
          hull=min(hull,length(q*vec2(1.,.32))-1.54*h.z);
        }
        float edge=min(dock,abs(hull));
        sea*=.68+.32*smoothstep(.0,1.9,min(dock,hull));
        vec3 color=mix(sea*(1.+grain*.21),reflected,fresnel);
        float spec=max(dot(r,sun),0.);
        float lobe=1./(rough*rough);
        color+=vec3(1.,.84,.56)*(.095*pow(spec,36.)+.028*lobe*pow(spec,2.8*lobe));
        float crest=P.y-60.8;
        float wash=depth+.14*grain+.03*cap.b;
        float swash=1.-smoothstep(.015,.14,abs(wash-.078));
        float breaker=smoothstep(.09,.30,crest+.21*grain)*(1.-smoothstep(.35,1.8,depth));
        float contact=1.-smoothstep(.025,.42,min(intersection,edge)+.16*grain);
        float lace=smoothstep(-.21,.22,grain+cap.b*.42+chop.r*.23);
        if(range<24. && wash<.8){
          vec2 flow=st*vec2(1.06,.68)+.18*chop.xy-.087*clock;
          float froth=texture2D(wind,flow).b;
          lace*=mix(.48,1.32,smoothstep(.21,.74,froth+.37*grain));
        }
        float foam=clamp((.78*swash+breaker+.36*contact+trail)*(.23+.92*lace),0.,.96);
        color=mix(color,vec3(.82,.94,.91),foam);
        float alpha=mix(.15,.998,smoothstep(0.,1.95,optical));
        float border=smoothstep(0.,.044,depth+.028*grain);
        gl_FragColor=vec4(mix(color,vec3(.34,.51,.6),smoothstep(90.,420.,range)),
          border*max(useDepth,min(1.,alpha+foam+fresnel)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
