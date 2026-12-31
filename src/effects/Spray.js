import * as T from 'three'

// A single recycled draw of fine mist, anchored just behind the rear tyres.
// Age is wraparound shader time. No per-particle CPU simulation or allocations.
export function createSpray(root) {
  const geometry = new T.BufferGeometry()
  const points = new Float32Array(224 * 3)
  for (let i = 0; i < points.length; i++) points[i] = Math.random()
  geometry.setAttribute('position', new T.BufferAttribute(points, 3))
  const uniforms = {
    age: { value: 0 },
    amount: { value: 0 },
    slide: { value: 0 },
    pixels: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      uniform float age,amount,slide,pixels;
      varying float alpha;
      void main(){
        float t=fract(age*(1.+position.z*.65)+position.x);
        float side=position.z>.5?1.:-1.;
        vec3 p=vec3(side*(.85+t*position.x*(.29+amount*.81))-slide*t*1.85,.055+t*(.08+.28*position.y),1.64+t*(1.1+amount*3.24));
        float drift=smoothstep(.08,.37,abs(slide));
        p.x+=slide*t*6.;
        p.y+=drift*position.y*t*.6;
        p.z+=drift*t*4.;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_Position=clip;
        gl_PointSize=clamp((.09+t*(.32+.26*drift))*pixels/clip.w,2.,145.);
        alpha=amount*(.074+.17*drift)*(1.-t*t);
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(.85,.79,.78,alpha*(1.-smoothstep(0.,1.,r)));
      }`,
  })
  const mist = new T.Points(geometry, material)
  mist.frustumCulled = false
  mist.layers.set(1)
  root.add(mist)
  return (car, time, height) => {
    if (!car) {
      mist.visible = false
      return
    }
    const amount = Math.min(
      1,
      T.MathUtils.smoothstep(car.speed, 13, 84) + Math.abs(car.slip) * 0.85 + car.impact * 0.4,
    )
    mist.visible = amount > 0 && car.contacts > 2
    uniforms.age.value = time * 2.8
    uniforms.amount.value = amount
    uniforms.slide.value = car.slip
    uniforms.pixels.value = height
  }
}
