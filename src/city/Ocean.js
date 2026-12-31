import * as T from 'three'
import { random } from './Network.js'

export const seaLevel = 60.8
// Amplitude, chart-space wave vector (rad/m), angular frequency (rad/s).
const waves = [
  [0.225, 0.094, 0.043, 0.94],
  [0.13, 0.216, -0.137, 1.55],
  [0.088, 0.39, 0.26, 2.11],
  [0.052, -0.29, 0.68, 2.69],
  [0.038, 0.86, -0.39, 3.04],
  [0.022, 1.27, 0.73, 3.79],
].map(([a, k, l, w]) => [a, k, l, w, (0.54 * a) / Math.hypot(k, l)])

const { smoothstep } = T.MathUtils
function attenuation(x, s) {
  const open = smoothstep(-x, s < 5000 ? 32 : 256, s < 5000 ? 92 : 318)
  const surf = smoothstep(s, 12891, 12920) * (1 - smoothstep(s, 13274, 13299))
  return 0.24 + 0.76 * open + 0.16 * surf * (1 - open)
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
  const rings = Array.from({ length: 12 }, () => new T.Vector4(0, 0, -100, 0))
  const hulls = Array.from({ length: 6 }, () => new T.Vector4())
  let cursor = 0
  const u = {
    clock,
    wind: { value: wind },
    sky: { value: kit.sky },
    rings: { value: rings },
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
    disturb(x, s, t, strength) {
      rings[cursor++ % rings.length].set(x, s, t, strength)
    },
    reset() {
      for (const ring of rings) ring.z = -100
    },
    dispose() {
      wind.dispose()
      snapshot.dispose()
    },
    // Only sample a separate, resolved copy of an existing HDR target.
    // The canvas and MSAA paths use bathymetry and alpha transmission.
    capture(renderer, scene, camera) {
      const target = renderer.getRenderTarget()
      u.useDepth.value = 0
      if (
        !u.reflection.value ||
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
      attribute vec2 chart;
      attribute float bottom;
      varying vec3 P,N;
      varying vec2 st;
      varying float floorY;
      uniform float clock;
      void wave(inout vec3 d,inout vec2 slope,float a,vec2 k,float w,float q){
        float phase=dot(chart,k)-clock*w;
        d.xz+=q*k*cos(phase);
        d.y+=a*sin(phase);
        slope+=k*a*cos(phase);
      }
      void main(){
        vec3 d=vec3(0.);
        vec2 slope=vec2(0.);
        ${waves.map(([a, k, l, w, q]) => 'wave(d,slope,' + a + ',vec2(' + k + ',' + l + '),' + w + ',' + q + ');').join('\n')}
        float offshore=chart.y<5000.?smoothstep(32.,92.,-chart.x):smoothstep(256.,318.,-chart.x);
        float surf=smoothstep(12891.,12920.,chart.y)*(1.-smoothstep(13274.,13299.,chart.y));
        float damping=.24+.76*offshore+.16*surf*(1.-offshore);
        mat2 world=mat2(.809017,-.587785,-.587785,-.809017);
        st=chart+d.xz*damping;
        floorY=bottom;
        P=position+vec3(world*d.xz,d.y).xzy*damping;
        N=normalize(vec3(world*(-slope*damping),1.).xzy);
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `
      uniform sampler2D wind,sky,mirror,sceneColor,sceneDepth;
      uniform float clock,reflection,useDepth;
      uniform mat4 projector;
      uniform vec3 sun;
      uniform vec2 size,viewRange;
      uniform vec4 rings[12],hulls[6];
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
        vec3 cap=texture2D(wind,st*.31+vec2(-.047,.022)*clock+.04*chop.xy).rgb-.5;
        float grain=swell.b*.45+chop.b*.38+cap.b*.17;
        vec2 slope=.22*swell.xy+.19*chop.yx+.10*cap.xy;
        float trail=0.;
        if(range<65.)for(int i=0;i<12;i++){
          vec4 ring=rings[i];
          float age=clock-ring.z;
          if(age<0.||age>2.4)continue;
          vec2 q=st-ring.xy;
          float r=length(q), front=r-.12-age*(1.4+ring.w);
          float energy=ring.w*exp(-age*1.48-abs(front)*3.);
          slope+=q/max(.1,r)*cos(12.*front)*energy*.27;
          trail+=energy*(.55+grain);
        }
        vec3 n=normalize(N+vec3(slope,0.).xzy);
        float facing=clamp(dot(v,n),0.,1.);
        float fresnel=.024+.72*pow(1.-facing,4.7);
        vec3 r=reflect(-v,n);
        vec2 skyUV=vec2(fract(.44+atan(r.x,-r.z)/6.2831853),.5+asin(clamp(r.y,0.,1.))/3.14159);
        vec3 reflected=mix(vec3(.29,.48,.60),min(texture2D(sky,skyUV).rgb,vec3(2.)),.61);
        if(reflection>0.){
          vec4 clip=projector*vec4(P,1.);
          vec2 uv=.5+.5*clip.xy/clip.w+.026*n.xz;
          float edge=max(abs(uv.x-.5),abs(uv.y-.5));
          reflected=mix(reflected,texture2D(mirror,uv).rgb,.51*(1.-smoothstep(.38,.49,edge)));
        }
        float depth=max(0.,P.y-floorY+.085*grain);
        vec3 bottomLight=vec3(.57,.51,.32);
        if(useDepth>.5){
          vec2 uv=gl_FragCoord.xy/size;
          float z=linearDepth(gl_FragCoord.z);
          vec2 bent=uv+n.xz*.018*min(depth,1.7);
          if(linearDepth(texture2D(sceneDepth,bent).r)<z)bent=uv;
          depth=min(depth,max(0.,linearDepth(texture2D(sceneDepth,uv).r)-z)*max(.21,v.y));
          bottomLight=texture2D(sceneColor,bent).rgb;
        }
        float optical=depth/max(.28,facing);
        vec3 tr=exp(-vec3(1.13,.46,.32)*optical);
        vec3 scatter=mix(vec3(.019,.284,.26),vec3(.008,.083,.15),smoothstep(.45,7.5,depth));
        float caustic=pow(max(0.,1.-abs(swell.x+chop.x+.12*cap.y)*2.9),5.);
        vec3 sea=bottomLight*tr*(.84+.39*caustic)+(1.-tr)*scatter;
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
        color+=vec3(1.,.88,.64)*(.16*pow(spec,53.)+3.5*pow(spec,425.));
        float runup=.11+.08*sin(st.x*1.5-clock*1.96)+.14*swell.b;
        float swash=1.-smoothstep(.024,.26,abs(depth-runup+.4*grain));
        swash*=.33+.64*smoothstep(-.13,.22,grain+.4*cap.b);
        float breaker=smoothstep(.13,.34,P.y-60.8+.22*grain)*(1.-smoothstep(.25,1.5,depth));
        float contact=(1.-smoothstep(.04,.47,edge+.19*grain))*.58;
        float foam=clamp((swash+breaker+contact+trail)*(.39+grain*1.96+cap.g*.51),0.,.89);
        color=mix(color,vec3(.91,.96,.93),foam);
        float alpha=mix(.28,.999,smoothstep(0.,1.95,optical));
        gl_FragColor=vec4(mix(color,vec3(.42,.56,.64),smoothstep(115.,405.,range)),max(useDepth,min(1.,alpha+foam+fresnel)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
