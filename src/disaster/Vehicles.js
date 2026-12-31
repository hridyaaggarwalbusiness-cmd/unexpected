import * as T from 'three'
import {Pool} from './Pool.js'
import {disaster as D} from '../config.js'

function vehicleShell(rows){
 const pts=[],indices=[]
 for(const [z,low,high,w] of rows){
    const n=pts.length/3
    for(const [x,y] of [[-w*.88,low],[-w,low+.12],[-w,high-.13],[-w*.85,high],[w*.85,high],[w,high-.13],[w,low+.12],[w*.88,low]])pts.push(x,y,z)
    if(n)for(let i=0;i<8;i++){
       const a=n-8+i,b=n-8+(i+1)%8
       indices.push(a,b,a+8,a+8,b,b+8)
    }
 }
 const last=pts.length/3-8
 for(let i=1;i<7;i++)indices.push(0,i,i+1,last,last+i+1,last+i)
 const g=new T.BufferGeometry()
 g.setIndex(indices)
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.computeVertexNormals()
 return g
}
const paints=[0xd5dbe1,0xf6e5c8,0x324357,0x21496c,0x746467,0xb2afad]
export function makeVehicles(scene,cargo){
  const box=new T.BoxGeometry()
  const paint=new T.MeshStandardMaterial({metalness:.41,roughness:.32,side:T.DoubleSide})
  const body=new Pool(scene,vehicleShell([[-2.3,.21,.71,.83],[-1.97,.15,.86,.937],[-1.1,.15,.92,.96],[1.34,.15,.98,.97],[2.22,.19,.91,.93],[2.32,.32,.86,.82]]),paint,22)
  const glass=new Pool(scene,vehicleShell([[-1.4,.78,.96,.82],[-.48,.79,1.45,.77],[.8,.8,1.47,.78],[1.91,.82,.986,.857]]),paint,22)
  const detail=new Pool(scene,box,new T.MeshStandardMaterial({roughness:.61}),470)
  const wheels=new Pool(scene,new T.CylinderGeometry(1,1,1,12),new T.MeshStandardMaterial({roughness:.79}),165)
  const lights=new Pool(scene,box,new T.MeshBasicMaterial({toneMapped:false}),165)
  const containers=new Pool(scene,box,cargo,18)
  const all=[body,glass,detail,wheels,lights,containers]
  const dummy=new T.Object3D()
  function piece(pool,x,y,z,w,h,l,c,axis=false){
    const temp=pool.temp
    temp.position.set(x,y,z).applyMatrix4(dummy.matrix)
    temp.quaternion.copy(dummy.quaternion)
    if(axis)temp.rotateZ(Math.PI*.5)
    temp.scale.set(w,h,l)
    pool.put(c)
  }
  const amber=new T.Color(4,1.1,.042),stop=new T.Color(4,.031,.018)
  return d=>{
    for(const p of all)p.count=0
    const s=d.game.car.s
    for(const a of d.traffic.list){
      if(a.s<s-125||a.s>s+610||a.y<-8)continue
      const truck=a.truck, x=a.width*.5, c=paints[a.colour]
      const near=Math.abs(a.s-s)<175
      dummy.position.set(a.x,a.y,-a.s)
      dummy.rotation.set(-.024*a.brake,-a.yaw,a.roll,'YXZ')
      dummy.updateMatrix()
      if(truck){
        piece(detail,0,1.75,-3.69,2.45,2.8,2.48,c)
        piece(detail,0,2.39,-3.77,2.48,.95,2.44,0x243040)
        piece(detail,0,.72,0,2.4,.49,9.82,0x1c2126)
        piece(containers,0,2.21,1.21,2.53,2.64,7.39,0xb65a2a)
        if(near)for(let i=0;i<2;i++)piece(detail,i-.5,2.17,4.94,.045,2.44,.035,0xc6beac)
      }else{
        piece(body,0,0,0,1,1,1,c)
        piece(glass,0,0,0,1,1,1,0x151f30)
        piece(detail,0,1.455,.18,1.38,.082,1.33,c)
        piece(detail,0,.314,2.27,1.71,.22,.086,0x222329)
      }
      const rear=truck?4.99:2.331
      if(near)piece(detail,0,truck?.65:.59,rear,.46,.142,.029,0xebe5d0)
      for(const side of [-1,1]){
        const signal=a.state!=='normal'&&a.state!=='alerted'&&(d.clock+a.delay)%1<.45
        piece(lights,side*(x-.29),truck?.7:.746,rear,.48,.106,.053,a.brake>.25?stop:0xc91819)
        if(signal)piece(lights,side*(x-.096),truck?.92:.756,rear+.04,.19,.125,.05,amber)
        if(near){
          const r=truck?.49:.344
          for(let j=0;j<(truck?3:2);j++){
            const z=truck?[-3.76,2.94,4.04][j]:j?1.43:-1.39
            piece(wheels,side*(x-.135),r,z,r,.29,r,0x10121b,true)
            piece(wheels,side*(x+.014),r,z,r*.6,.017,r*.6,0x8791a1,true)
          }
          if(!truck){
           piece(detail,side*.779,1.13,.287,.06,.551,.132,c)
           piece(detail,side*1.011,1.05,-.59,.183,.107,.18,c)
          }
        }
      }
    }
    for(const o of d.traffic.blockages){
      if(o.kind==='trailer'||o.age<0||o.s<s-110||o.s>s+480||o.y<0)continue
      const u=Math.min(1,o.age/1.28)
      const h=o.y,x=o.x,z=-o.s,sig=o.side
      if(o.kind==='container'){
        // A lost freight load skids out of alignment on its chassis.
        const angle=sig*Math.min(1,u*1.5)
        dummy.position.set(x+sig*(1-u)*3.45,h+1.34+(1-u*u)*1.6,z-5*(1-u)**2)
        dummy.rotation.set(.017*angle,Math.PI/2+.071*angle,(1-u)*.52)
        dummy.updateMatrix()
        piece(containers,0,0,0,12,2.64,2.55,0xca4a21)
        for(let i=0;i<3;i++)piece(detail,6.055,0,-.8+i*.8,.06,2.54,.052,0xe0d5aa)
        detail.box(5.65*sig,h+.56,z-3,2.43,.65,11,0x434247,0,-sig*.05)
        detail.box(6.1*sig,h+1.65,z-9,2.46,3.2,2.64,0xfcdb96)
        for(let j=0;j<3;j++)detail.box(5.65*sig,h+.32,z+1-j*3,2.5,.64,.86,0x101217)
      }else if(o.kind==='pole'){
        const a=u*u*1.47
        const tipX=sig*(9.79-5.32*Math.sin(a)),tipY=h+.16+8.2*Math.cos(a)
        detail.beam(9.79*sig,h+.15,z,tipX,tipY,z+5.93*u,.21,0x61616a)
        detail.beam(tipX,tipY,z+5.93*u,tipX-(1-u)*2.48*sig,tipY+.92-u*1.17,z+8.1*u,.21,0x3a424a,.49)
        lights.box(tipX-(1-u)*2.35*sig,tipY+.87-u,z+7.81*u,.31,.23,1.15,u<.6?0xffffaa:0xff6622)
      }else if(o.kind==='wire'){
        let px=10.69*sig,py=h+26
        for(let i=1;i<=12;i++){
          const k=i/12
          const tx=sig*(10.69-5.85*u*k+Math.sin(5*k+o.age*2)*k*.72)
          const ty=h+26*(1-k)+.32
          detail.beam(px,py,z,tx,ty,z,.13,0x411f1c)
          px=tx;py=ty
        }
      }else{
        const rot=.64*sig*u
        const y=h+.89+8*(1-u*u)+.1*Math.sin(Math.max(0,o.age-1.28)*32)*Math.exp(-10*Math.max(0,o.age-1.28))
        detail.box(x,y,z,1.2,1.54,7.3,0x983320,0,rot)
        for(let j of [-1,1])detail.box(x,y+j*.77,z,1.62,.19,7.36,0x601e0e,0,rot)
      }
    }
    for(const p of all)p.flush()
  }
}
