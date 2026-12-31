import * as T from 'three'
import {place,heading} from '../world/Path.js'
import {character,body,pose} from '../city/Humanoid.js'
import {vehicleAnchors} from '../vehicle/FleetModels.js'
import {waterHeight} from '../city/Marina.js'
import {delta,clamp} from '../city/Network.js'
import {seatPoint} from './Access.js'
import {distance,offset} from './Terrain.js'

const {lerp,damp,smoothstep}=T.MathUtils
function box(parent,x,y,z,width,height,depth,color){
 const m=new T.Mesh(new T.BoxGeometry(width,height,depth),new T.MeshStandardMaterial({color}))
 m.position.set(x,y,z)
 m.layers.set(1);parent.add(m)
 return m
}
export function actor(mesh,pos,state,t,opts={}){
 mesh.visible=true
 place(mesh.position,pos.x,pos.y,pos.s)
 mesh.rotation.set(0,heading(pos.s)+Math.PI-pos.yaw,0,'YXZ')
 pose(mesh,{state,time:t,...opts})
}
export class View {
 group=new T.Group()
 person=character()
 door=new T.Group()
 target=new T.Vector3()
 eye=new T.Vector3()
 arm=6
 constructor(w,model,renderer){
  this.w=w;w.view=this
  this.model=model;this.cam=renderer.camera
  this.group.add(this.person,this.door)
  this.group.visible=false
  renderer.scene.add(this.group)
  this.coats=[this.person.geometry,body(6),body(12)]
  this.panel=box(this.door,0,.04,.67,.065,.58,1.34,0xde1929)
  box(this.door,0,.275,1.04,.088,.05,.22,0x363638)
  box(this.door,0,.36,.67,.064,.035,1.34,0x20282e)
  this.tool=box(this.person.skeleton.bones[16],0,-.115,.045,.086,.33,.095,0x284354)
  box(this.tool,0,-.12,0,.096,.045,.106,0x42efee)
  const canvas=renderer.gl.domElement
  const enabled=()=>w.active&&w.game.phase==='driving'&&!w.panel?.open
  canvas.addEventListener('mousemove',e=>{
   if(!enabled()||(!document.pointerLockElement&&!e.buttons))return
   w.orbit+=e.movementX*.004
   w.tilt=clamp(w.tilt+e.movementY*.003,-.11,.83)
   w.manual=w.time+2.1
  })
  canvas.addEventListener('contextmenu',e=>{if(enabled())e.preventDefault()})
  canvas.addEventListener('mousedown',e=>{
   if(!enabled())return
   if(!document.pointerLockElement)canvas.requestPointerLock?.()?.catch(()=>{})
   if(w.equipped&&w.mode==='ON_FOOT'){
    if(e.button===2)w.aim=true
    if(e.button===0)w.wanted?.fire()
   }
  })
  window.addEventListener('mouseup',e=>{if(e.button===2)w.aim=false})
  w.game.addEventListener('phase',()=>{if(w.game.phase!=='driving'){document.exitPointerLock?.();w.aim=false}})
 }
 reset(){
  this.group.visible=false
  this.model.root.visible=true
  this.model.materials.paint.color.set(0xdb0617)
  this.model.materials.paint.roughness=.222
  this.model.materials.glass.opacity=.84
  this.model.rig.rim.color.set(0x787978)
  document.exitPointerLock?.()
 }
 render(c,dt){
  const w=this.w,t=w.time,a=w.transition,walker=w.walker
  this.group.visible=true
  const v=w.aurex
  this.model.root.visible=distance(c,v)<143
  const mods=v.mods||{}
  this.model.materials.paint.color.set(mods.paint??0xdb0617)
  this.model.rig.rim.color.set(mods.wheels?0xcfa861:0x787978)
  this.model.materials.paint.roughness=mods.matte?.79:.22
  this.model.materials.glass.opacity=mods.tint?.82:.43
  if(this.model.root.visible)this.model.update(w.vehicle===v?c:{...c,...v,brake:0,eBrake:0,wheelAngle:0,speed:0,wheels:[v.y,v.y,v.y,v.y]},w.d)
  this.door.visible=false
  const human=this.person
  this.tool.visible=!!w.equipped
  human.geometry=this.coats[w.save?.data.outfit||0]
  human.material.color.setScalar(1-.42*clamp(walker.wet/6,0,1))
  let pos=c
  if(a){
   const {point,exit,v,boat,start}=a
   const u=a.elapsed/a.duration
   const f=exit?1-u:u
   const seated=smoothstep(f,.27,.82)
   const from=exit?point:start
   const approach=smoothstep(f,0,.27)
   const seat=v?seatPoint(v):this.rider(boat)
   const outside=boat&&!exit?start:point
   const y=Math.max(w.land.getRoadHeight(outside.x,-outside.s),waterHeight(outside.x,outside.s,t)-1.3)
   pos={x:lerp(lerp(from.x,outside.x,approach),seat.x,seated),
        s:lerp(lerp(from.s,outside.s,approach),seat.s,seated),
        y:lerp(y,seat.y,seated)+.12*Math.sin(seated*Math.PI),
        yaw:seat.yaw-(a.side||0)*1.35*(1-seated)}
   actor(human,pos,'entry',t,{progress:seated})
   human.skeleton.bones[0].rotation.y=0
   if(v){
    const hinge=vehicleAnchors(v.model).doors[+(a.side>0)].hinge
    const p=offset(v,hinge[0],-hinge[2])
    this.door.visible=true
    place(this.door.position,p.x,v.y+hinge[1],p.s)
    this.panel.material.color.set(v.mods?.paint??(v===w.aurex?0xdb0617:0x59697b))
    this.door.rotation.y=heading(p.s)-v.yaw+a.side*1.09*smoothstep(f,.09,.35)*(1-smoothstep(f,.78,1))
   }
  }else if(w.vehicle||w.boat){
   const seat=w.boat?this.rider(w.boat):seatPoint(w.vehicle)
   actor(human,seat,'sit',t)
   human.rotation.z=-(w.boat?.roll||0)*1.38
   human.skeleton.bones[1].rotation.x+=.13
  }else{
   const swim=w.mode==='SWIMMING',jump=!swim&&!walker.grounded
   const state=swim?'swim':jump?'jump':c.speed>3?'run':walker.blend>.05?'walk':'idle'
   actor(human,c,state,t,{blend:walker.blend,distance:walker.distance,progress:clamp(.5-walker.vy/10.7,0,1),look:clamp(delta(c.yaw-w.orbit),-.72,.72)})
   const bones=human.skeleton.bones
   if(jump)bones[0].position.y-=.48*Math.sin(Math.PI*clamp(.5-walker.vy/10.7,0,1))
   if(t-walker.landed<.23)bones[0].position.y-=.095*Math.sin((t-walker.landed)*Math.PI/.23)
   if(swim){
    const k=walker.blend
    bones[1].rotation.x=.24+.64*k
    bones[4].rotation.x=-.51*k
    for(const j of [5,11]){
     const phase=t*(2.6+1.78*k)+(j===5?0:Math.PI)
     bones[j].rotation.x=.67*k+.29*Math.cos(phase)
     bones[j+3].rotation.x=-1.24+k*1.93*Math.cos(phase)
     bones[j+3].rotation.z=(j===5?-1:1)*(.66+.44*Math.sin(phase))
    }
   }
   if(w.equipped){
    bones[14].rotation.x=w.wanted.reload>0?-.45:w.aim?-1.46:-.59
    bones[15].rotation.x=w.aim?-.14:-.75
   }
  }
  this.camera(pos,dt||1/60)
  w.missions?.draw()
  this.effects?.draw(w)
 }
 rider(b){
  const ski=b.type==='jet-ski'
  return {...offset({...b,yaw:b.yaw||0},0,ski?-.21:-2.1),yaw:b.yaw||0,y:(b.controlled?b.y:waterHeight(b.x,b.s,this.w.time))+(ski?.04:.59)}
 }
 camera(pos,dt){
  const w=this.w,cam=this.cam
  const preview=w.panel?.preview
  const vehicle=!!w.vehicle||!!w.boat
  const scenic=w.scenic>w.time
  if(preview)pos=preview
  const yaw=preview?preview.yaw+2.45+.18*Math.sin(w.time):scenic?w.time*.34:w.orbit
  const tilt=preview?.22:scenic?.28:w.tilt-(w.wanted?.kick||0)
  const sin=Math.sin(yaw),cos=Math.cos(yaw)
  const height=preview?.76:scenic?2.6:w.mode==='SWIMMING'?1.66:vehicle?1.15:1.28
  const base=pos.y+height
  const range=preview?5.4:scenic?13:w.aim?1.75:vehicle?w.boat?.type==='speedboat'?11:7.45:3.5
  let reach=range
  for(let u=.24;u<range;u+=.2){
   if(w.land.grid.hit(pos.x-u*sin,pos.s-u*cos,.18,true)){
    reach=Math.max(.36,u-.2);break
   }
  }
  if(cam.position.distanceTo(this.eye)>20)this.arm=reach
  this.arm=Math.min(reach,damp(this.arm,reach,6,dt))
  const side=w.aim?.47:0
  const x=pos.x-sin*this.arm+cos*side,s=pos.s-cos*this.arm-sin*side
  const y=Math.max(w.land.getRoadHeight(x,-s)+.32,waterHeight(x,s,w.time)+.21,base+Math.tan(tilt)*this.arm+(vehicle?.56:.12))
  place(this.eye,x,Math.min(y,base+(w.inside?1.45:12)),s)
  const ahead=vehicle?2.15:0
  place(this.target,pos.x+sin*ahead+cos*side,base,pos.s+cos*ahead-sin*side)
  if(cam.position.distanceTo(this.eye)>12||reach<range)cam.position.copy(this.eye)
  else cam.position.lerp(this.eye,1-Math.exp(-dt*21))
  cam.lookAt(this.target)
  cam.fov=damp(cam.fov,w.aim?44:preview?50:vehicle?61:56,10,dt)
  cam.updateProjectionMatrix()
 }
}
