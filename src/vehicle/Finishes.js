// Add local reflections to the distant HDR environment. A ray projected onto
// either side of the deck gives parallax without a six-face capture per frame.
export function spanReflections(material, glass = false) {
  material.customProgramCacheKey = () => (glass ? 'glass' : 'paint')
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 R=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
      vec3 hit=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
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
      ${glass ? '' : 'outgoingLight.r+=.115*(1.-abs(R.y))*(1.-rail*.5); outgoingLight.gb*=.74;'}
      #include <opaque_fragment>
    `,
    )
  }
}
