export const reflection = { road: { value: null }, amount: { value: 0 } }
// Add local reflections to the distant HDR environment. A ray projected onto
// either side of the deck gives parallax without a six-face capture per frame.
export function spanReflections(material, glass = false) {
  material.customProgramCacheKey = () => (glass ? 'glass' : 'paint')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.streetMirror = reflection.road
    shader.uniforms.inCity = reflection.amount
    shader.fragmentShader = 'uniform sampler2D streetMirror;uniform float inCity;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      roughnessFactor+=.013*(fract(sin(dot(gl_FragCoord.xy,vec2(15.2,73.9)))*1437.)-.5);
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      vec3 R=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
      vec3 hit=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      float facing=1.-max(0.,dot(geometryViewDir,normal));
      float horizon=exp(-abs(R.y+.065)*13.);
      float shore=sin(R.x*35.+R.z*9.+hit.z*.16);
      outgoingLight+=vec3(.91,.62,.48)*(.035+.19*facing*facing)*horizon*(1.+.49*shore);
      outgoingLight+=vec3(.23,.17,.14)*smoothstep(.05,.8,-R.y)*.19;
      float distanceToWall=(9.3-sign(R.x)*hit.x)/max(.045,abs(R.x));
      float along=-hit.z-R.z*distanceToWall;
      float height=hit.y-60.-5.8*sin(3.14159265*along/3200.)-.78*sin(.009*along)+R.y*distanceToWall;
      float rail=1.-smoothstep(.61,1.2,abs(height-.43));
      float edge=exp(-abs(height-1.09)*4.);
      float wire=abs(fract(along/12.+.5)-.5);
      float vertical=(1.-smoothstep(.005,.022,wire))*smoothstep(1.,3.,height)*(1.-smoothstep(10.,32.,height))*(1.-smoothstep(16.,57.,distanceToWall));
      float sky=smoothstep(.01,.36,R.y);
      float glint=pow(max(0.,dot(R,normalize(vec3(-.45,.28,.83)))),14.);
      outgoingLight*=mix(vec3(.56,.39,.34),vec3(1.,.95,.9),sky);
      outgoingLight*=1.-.29*rail-.53*vertical;
      outgoingLight+=vec3(.71,.47,.24)*edge*${glass ? '.21' : '.15'};
      outgoingLight+=glint*vec3(1.,.63,.36)*${glass ? '.22' : '.39'};
      ${glass ? '' : 'outgoingLight.r+=.054*(1.-abs(R.y))*(1.-rail*.5); outgoingLight.gb*=.74;'}
      if(inCity>0.){
        vec3 dir=mat3(viewMatrix)*R;
        vec2 sampleAt=clamp(vec2(.5+dir.x*.49,.48-dir.y*.51),.02,.98);
        vec3 nearby=min(texture2D(streetMirror,sampleAt).rgb,vec3(2.));
        outgoingLight=mix(outgoingLight,nearby,inCity*(.065+.28*facing*facing));
      }
      #include <opaque_fragment>
    `,
      )
  }
}
