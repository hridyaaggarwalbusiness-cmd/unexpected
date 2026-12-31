// Adult rig. Rest pose faces local +Z. Distances and limb lengths are metres.
// One indexed skinned surface per person. No scene nodes for clothing or props.
import * as T from 'three'
const tau=2*Math.PI
const joints=[
  ['hips',-1,0,.93,0],['spine',0,0,1.09,0],['chest',1,0,1.31,0],
  ['neck',2,0,1.49,0],['head',3,0,1.554,.012]
]
for(const k of [-1,1]){
 const n=joints.length,s=k===-1?'L':'R'
 joints.push(['upperLeg'+s,0,k*.097,.93,0],['lowerLeg'+s,n,k*.097,.5,0],['foot'+s,n+1,k*.097,.07,0],
  ['upperArm'+s,2,k*.224,1.42,0],['forearm'+s,n+3,k*.254,1.119,0],['hand'+s,n+4,k*.266,.879,.017])
}
export const adults=[
  // skin, hair, top, trousers, shoulder scale, height scale
  [0xb87853,0x2d201b,0x395465,0x242b38,1.04,1.035],
  [0x75422e,0x201a19,0xc57542,0xe0c6a7,.88,.957],
  [0xefbc95,0x60381e,0xe7e2cf,0x586655,.99,.986],
  [0xd59571,0x32231e,0x328178,0x273b53,.91,.937],
  [0x905d43,0x362620,0xa5483f,0x514542,1.091,1.063],
  [0xe3b292,0xb08349,0xe5bb68,0x486578,.932,.97],
]
const cloth=[0x794442,0x2d565a,0x727d8f,0xb6a38b,0x34445b,0xd79361]
const dark=0x201f20,white=0xece7db
export function body(index=0,detail=true){
  const id=index%6,female=id%2
  const [skin,hair,shirt,pants,width]=adults[id]
  const top=index<6?shirt:cloth[(id+Math.floor(index/6))%6]
  const shoe=id%3===1?white:0x292523
  const position=[],color=[],weights=[],bones=[],tri=[]
  const tint=new T.Color()
  // Elliptical lofts, optionally blending the seam to the parent bone.
  function loft(j,c,x,z,rows,count=12,wrinkle=0){
    const n=detail?count:Math.min(7,count)
    const start=position.length/3
    tint.set(c)
    for(let r=0;r<rows.length;r++){
      const [y,rx,rz,dz=0,dx=0,blend=0]=rows[r]
      for(let i=0;i<n;i++){
        const a=tau*i/n
        const f=1+wrinkle*Math.sin(5*a+y*36)*Math.cos(y*53+a)
        const k=position.length/3,l=i===n-1?k-n+1:k+1
        position.push(x+dx+Math.sin(a)*rx*f,y,z+dz+Math.cos(a)*rz*f)
        const ao=(r===0?.85:r===1?.95:1)*(.97+.03*Math.cos(a))
          *(1-wrinkle*2.1*(.5+.5*Math.cos(y*149+2.8*Math.sin(a*4))))
          *(c===pants&&y>.72?1-.24*Math.exp(-Math.abs(position[k*3])*16):1)
        color.push(tint.r*ao,tint.g*ao,tint.b*ao)
        const joint=j===2&&y<1.12?1:j
        bones.push(joint,Math.max(0,joints[joint][1]),0,0)
        weights.push(1-blend,blend,0,0)
        if(r)tri.push(k-n,l-n,k,k,l-n,l)
      }
    }
    const end=position.length/3-n
    for(let i=1;i<n-1;i++)tri.push(start,start+i+1,start+i,end,end+i,end+i+1)
  }
  function oval(j,c,x,y,z,w,h,d,n=9){
    const rows=[],rings=detail?6:4
    for(let i=0;i<=rings;i++){
      const a=Math.PI*(i/rings-.5)
      rows.push([y+h*Math.sin(a),w*Math.cos(a),d*Math.cos(a)])
    }
    loft(j,c,x,z,rows,n)
  }
  loft(0,pants,0,0,[[.851,.144,.084],[.923,.178,.112],[.988,.166,.104]])
  const waist=female?.15:.169
  const jacket=id===0||id===4
  // One continuous garment across all three spine joints. The first
  // rings follow the pelvis, the collar follows the chest.
  loft(2,top,0,0,[[.941,.204,.137,0,0,1],[.966,.199,.142,0,0,1],
    [.991,.192,.134,0,0,.81],[1.019,.192,.13,.009,0,.59],[1.045,.184,.127,0,0,.41],
    [1.064,.184,.123,.008,0,.29],[1.116,waist,.116,0,0,.06],
    [1.144,waist,.113,0,0,1],[1.186,waist+.013,.117,0,0,1],[1.22,.174,.119,0,0,.91],
    [1.285,.188,.127,.004,0,.77],[1.323,.191,.128,.01,0,.43],[1.359,.195,.123,.008,0,.13],
    [1.405,.216,.111],[1.444,.206,.091],[1.473,.151,.079],[1.498,.078,.062]],18,.059)
  if(jacket){
    loft(1,dark,0,.002,[[.936,.207,.143,0,0,1],[.967,.206,.148,0,0,1]])
    loft(2,dark,0,0,[[1.458,.143,.089],[1.487,.106,.097],[1.538,.077,.079]])
    loft(2,0xab9e88,0,0,[[.96,.005,.149,0,0,1],[1.08,.005,.146],[1.19,.005,.126,0,0,.99],[1.32,.005,.144],[1.476,.005,.104]],6)
  }
  if(id===1||id===3){
    loft(0,pants,0,0,[[.714,.225,.157],[.808,.216,.153],[.913,.207,.152],[.98,.195,.14]],16,.05)
    loft(0,0x563624,0,0,[[.954,.211,.151],[.986,.205,.148]])
  }
  loft(3,skin,0,.004,[[1.461,.08,.071],[1.536,.056,.055],[1.607,.062,.064,.012]])
  loft(3,id===0?0x203242:top,0,0,[[1.461,.1,.079],[1.493,.086,.082],[1.514,.072,.068]])
  // Chin, jaw, lips, cheek, eye socket, brow and cranial vault.
  loft(4,skin,0,.019,[[1.536,.026,.035,.045],[1.55,.048,.064,.03],[1.581,.066,.081,.013],[1.617,.075,.096,.003],[1.646,.078,.095],[1.663,.078,.091],[1.681,.079,.1,-.004],[1.707,.078,.095,-.007],[1.738,.072,.084,-.012],[1.767,.046,.05,-.014],[1.776,.023,.026]],18)
  loft(4,hair,0,0,[[1.57,.073,.062,-.026],[1.67,.086,.083,-.021],[1.707,.088,.104,.002],[1.731,.086,.112,.001,-.005],[1.77,.073,.086,0,-.01],[1.795,.036,.052,0,-.019]],15,.085)
  if(female)oval(4,hair,0,id===1?1.73:1.554,-.081,.092,id===1?.084:.163,.067,12)
  if(id===4)oval(4,hair,0,1.743,-.017,.111,.094,.122,12)
  if(id===2||id===5){
    oval(4,top,0,1.745,.001,.096,.068,.112)
    oval(4,top,0,1.704,.113,.093,.012,.095)
  }
  if(detail){
    loft(4,skin,0,.112,[[1.599,.012,.011],[1.609,.017,.021],[1.615,.011,.026],[1.66,.006,.003]],10)
    oval(4,0x8c493a,0,1.582,.115,.026,.0045,.004)
    oval(4,0xaf6050,0,1.576,.112,.019,.004,.006)
    if(id===0||id===4)loft(4,hair,0,.033,[[1.528,.029,.041,.03],[1.548,.054,.062,.023],[1.574,.069,.071,.008],[1.602,.073,.064,-.012]])
    if(id!==5&&id!==2)for(let i=0;i<12;i++)oval(4,hair,.066*Math.sin(i*.53),1.735+.011*Math.sin(i*2),.07*Math.cos(i*.53),.026,.039,.038)
    if(id===3||id===5)for(const k of [-1,1])oval(4,hair,k*.074,1.598,-.021,.026,.143,.064)
    if(id===1||id===2||id===5){
      // Leather bag and broad strap draped across the shirt.
      loft(2,0x5b3826,0,0,[[.98,.024,.033,.111,.16,1],[1.106,.023,.019,.118,.092,0],[1.18,.022,.017,.13,.04,.99],[1.32,.022,.018,.139,-.048],[1.433,.021,.012,.081,-.142],[1.476,.024,.018,.028,-.16]])
      loft(0,0x734229,.192,.036,[[.808,.047,.092],[.854,.063,.109],[.994,.064,.118],[1.022,.058,.104]])
      loft(0,0xaf7144,.19,.036,[[.94,.071,.12],[.982,.072,.12]])
    }
    for(let j=0;j<6;j++)oval(j<3?1:2,0xc6bd9e,0,1.12+j*.063,.118,.005,.005,.006,6)
    if(id===0)oval(2,0xc1904d,-.098,1.366,.119,.032,.012,.005)
  }
  for(const k of [-1,1]){
    const j=k<0?5:11,x=k*.097
    if(detail){
      oval(4,skin,k*.077,1.628,.001,.015,.028,.017)
      oval(4,0x56382a,k*.031,1.657,.105,.021,.003,.006)
      oval(4,0xd5c3ac,k*.032,1.643,.106,.016,.006,.005)
      oval(4,0x32241c,k*.032,1.643,.111,.005,.005,.003)
      if(id===3||id===2)oval(4,0x202632,k*.035,1.642,.116,.033,.019,.009)
      if(female)oval(4,0xd6ae69,k*.079,1.602,.008,.005,.011,.005)
    }
    loft(j,pants,x,0,[[.485,.061,.069],[.551,.066,.077,.008],[.59,.071,.073],[.692,.078,.094,.004],[.815,.087,.106],[.891,.092,.108,0,0,.22],[.949,.079,.091,0,0,.8]],12,.047)
    loft(j+1,pants,x,0,[[.095,.057,.058],[.135,.058,.061],[.162,.052,.055],[.225,.05,.054],[.352,.063,.078,-.014],[.417,.066,.071,-.012],[.473,.061,.067,0,0,.14],[.532,.062,.071,0,0,.92]],10,.054)
    if(detail){
      for(let n=0;n<3;n++)loft(j+1,pants,x,0,[[.14+n*.033,.053,.061],[.153+n*.033,.058,.067],[.166+n*.033,.053,.061]],9,.045)
      if(jacket)loft(j+4,dark,k*.266,.015,[[.866,.034,.039],[.896,.039,.044]])
    }
    loft(j+2,white,x,0,[[.002,.052,.132,.053],[.016,.058,.141,.055],[.03,.058,.142,.055]])
    loft(j+2,shoe,x,0,[[.028,.057,.141,.056],[.058,.055,.137,.053],[.078,.053,.093,.016],[.118,.049,.058,-.006]])
    if(detail)for(let a=0;a<4;a++)oval(j+2,white,x,.068+a*.006,.119-a*.015,.031,.004,.005)
    const sleeve=id===0||id===3||id===4
    loft(j+3,sleeve?top:skin,k*.224,0,[[1.087,.045,.046,0,k*.03],[1.16,.048,.052,0,k*.026],[1.276,.054,.064,0,k*.013],[1.37,.066,.077],[1.409,.065,.076,0,-k*.013],[1.448,.059,.062,0,-k*.032,.25],[1.462,.041,.048,0,-k*.049,.7]])
    if(!sleeve)loft(j+3,top,k*.224,0,[[1.271,.061,.071,0,k*.014],[1.295,.065,.074,0,k*.012],[1.37,.069,.079],[1.422,.062,.072],[1.456,.049,.056,0,-k*.014,.26],[1.468,.023,.031,0,-k*.033,.72]],10,.043)
    loft(j+4,sleeve?top:skin,k*.254,0,[[.865,.031,.033,.017,k*.012],[.931,.036,.043,.012,k*.009],[1.052,.046,.054,.005],[1.107,.045,.046,0,0,.32],[1.151,.044,.047,0,0,.9]],10,.04)
    oval(j+5,skin,k*.266,.837,.022,.027,.069,.042)
    if(detail){
      for(let i=0;i<4;i++)oval(j+5,skin,k*.262,.778+Math.abs(i-2)*.004,-.005+i*.017,.011,.042,.01,6)
      oval(j+5,skin,k*.247,.818,.056,.014,.04,.014)
      if(k<0)oval(j+4,dark,k*.266,.904,.016,.038,.015,.041)
    }
  }
  const geo=new T.BufferGeometry()
  for(const [key,arr,n] of [['position',position,3],['color',color,3],['skinWeight',weights,4]])geo.setAttribute(key,new T.Float32BufferAttribute(arr,n))
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4))
  geo.setIndex(tri);geo.computeVertexNormals()
  geo.userData.scale=[width,adults[id][5],width]
  return geo
}
export function character(geometry=body(),material=new T.MeshStandardMaterial({vertexColors:true,roughness:.74})){
  const mesh=new T.SkinnedMesh(geometry,material)
  const bones=[]
  for(const [name,parent,x,y,z] of joints){
    const bone=new T.Bone()
    bone.name=name
    bone.position.set(x,y,z)
    if(parent>=0){
      const [,,a,b,c]=joints[parent]
      bone.position.sub(new T.Vector3(a,b,c))
      bones[parent].add(bone)
    }else mesh.add(bone)
    bones.push(bone)
  }
  mesh.bind(new T.Skeleton(bones))
  mesh.scale.fromArray(geometry.userData.scale)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.layers.set(1)
  mesh.frustumCulled=false
  return mesh
}

// Continuous phase is distance travelled, not wall clock. During stance
// the foot moves backwards at root speed. Solve hip and knee as a 2-link IK.
export function pose(mesh,{state='idle',distance=0,time=0,blend=state==="walk"?1:0,look=0,progress=0}){
  const b=mesh.skeleton.bones,run=state==='run'||state==='flee'
  const entry=state==='entry'?T.MathUtils.smoothstep(progress,.11,.89):0
  const seat=state==='sit'?1:entry
  const jump=state==='jump'?Math.sin(Math.PI*progress):0
  const weight=run?1:blend
  const stride=run?.86:.57,phase=(distance/mesh.scale.z/(stride*2))%1
  const swing=Math.cos(phase*tau)*weight
  const panic=state==='react'?1:0
  const sway=Math.sin(time*1.8)
  const height=.927-.038*weight-.043*weight*Math.cos(phase*tau*2)-.38*seat-.049*panic
  b[0].position.set(.012*sway*(1-weight),height+.48*jump,-.12*seat)
  b[0].rotation.y=swing*.089+entry*1.52
  b[1].rotation.set(.031*sway+.18*Number(run)+.31*jump+.14*seat,-swing*.18+(state==='turn'?progress*1.57:0),.018*sway)
  b[2].rotation.y=look*.24
  b[4].rotation.set(.049*Math.sin(time*2.03)-panic*.13,look*.74+.07*sway,.042*sway)
  for(const j of [5,11]){
    const k=j===5?-1:1,t=(phase+(k>0?.5:0))%1
    const swingTime=Math.max(0,2*t-1)
    const reach=(t<.5?.5-2*t:-.5*Math.cos(Math.PI*swingTime))*stride*weight
    const lift=Math.sin(swingTime*Math.PI)*(run?.265:.125)*weight
    const dy=height-.07-lift
    const bend=Math.acos(T.MathUtils.clamp(Math.hypot(reach,dy)/.86,0,1))
    const hip=-Math.atan2(reach,dy)-bend
    b[j].rotation.x=T.MathUtils.lerp(hip,-1.55,seat)-jump*.56
    b[j+1].rotation.x=T.MathUtils.lerp(2*bend,1.48,seat)+jump*.8
    b[j+2].rotation.x=-b[j].rotation.x-b[j+1].rotation.x+.21*lift
    b[j+3].rotation.set(k*swing*(run?.81:.41)-panic*.55-seat*.39,.06*k,k*(.078+.052*sway+.47*panic))
    b[j+4].rotation.x=-.29+.11*sway-.8*Number(run)-.73*panic-.64*seat-(state==='talk'&&k<0?.69+.3*Math.sin(time*4):0)
    b[j+5].rotation.z=k*.071*sway
  }
}
