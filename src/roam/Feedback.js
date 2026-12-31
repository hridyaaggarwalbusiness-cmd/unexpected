import * as T from 'three'
import {Pool} from '../disaster/Pool.js'
import {place,heading} from '../world/Path.js'
import {waterHeight} from '../city/Marina.js'
import {distance,offset,ramps} from './Terrain.js'
import {clamp,random} from '../city/Network.js'
const p=new T.Vector3()
const dirt={sand:0xd6b987,mud:0x78644a,gravel:0xada598,grass:0x879851,rock:0x928575}
export class Feedback{
 constructor(w){
  this.w=w
  const root=w.view.group
  this.bits=new Pool(root,new T.IcosahedronGeometry(.5),new T.MeshLambertMaterial(),220)
  this.marks=new Pool(root,new T.PlaneGeometry(),new T.MeshBasicMaterial({transparent:true,opacity:.46,depthWrite:false}),210)
  this.rings=new Pool(root,new T.RingGeometry(.46,.5,30),new T.MeshBasicMaterial({transparent:true,opacity:.54,depthWrite:false,side:T.DoubleSide}),64)
  this.props=new Pool(root,new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.69}),64)
  this.cones=new Pool(root,new T.ConeGeometry(.22,.71,10),new T.MeshStandardMaterial(),24)
  this.beacon=new T.Mesh(new T.TorusGeometry(.59,.054,6,30),new T.MeshBasicMaterial({color:0xffbc43}))
  root.add(this.beacon)
  this.rng=random(6782)
  this.events=Array.from({length:200},()=>({end:-1}))
  this.index=0
  this.reset()
  w.addEventListener('arrival',()=>this.reset());w.addEventListener('resume',()=>this.reset())
 }
 reset(){
  this.items=[];this.last=0;this.next=0
  for(const e of this.events)e.end=-1
  for(const {x,s} of ramps)for(const k of [-1,1])for(let j=0;j<4;j++)this.drop({x:x+k*3.67,s:s-j*3},'cone')
  for(const l of this.w.kit.locations)if(l.interior)this.drop({x:l.entrance.x,s:l.entrance.s-4},'bin')
 }
 drop(pos,type){
  if(this.items.length>=55)return
  this.items.push({x:pos.x,s:pos.s,vx:0,vs:0,vy:0,lift:0,tilt:0,type,until:type==='cargo'?this.w.time+18:Infinity})
 }
 emit(kind,pt,y,life,color,yaw=0,speed=0){
  const t=this.w.time
  Object.assign(this.events[this.index++%200],{kind,x:pt.x,s:pt.s,y,born:t,end:t+life,color,yaw,speed,
    vx:(this.rng()-.5)*3,vs:(this.rng()-.5)*3,vy:.7+this.rng()*2.3})
 }
 burst(pt,color){
  for(let i=0;i<12;i++)this.emit('debris',pt,pt.y,.45,color)
 }
 draw(w){
  const c=w.c,t=w.time,v=Math.abs(c.speed),dt=clamp(t-this.last,0,.12)
  this.last=t
  const {bits,marks,rings,props,cones,beacon}=this
  const target=w.missions.target
  beacon.visible=!!target&&distance(c,target)>2&&distance(c,target)<160
  if(beacon.visible){
   place(beacon.position,target.x,Math.max(w.land.getRoadHeight(target.x,-target.s),60.8)+2.6+.16*Math.sin(3*t),target.s)
   beacon.rotation.y=heading(c.s)-w.orbit
  }
  bits.count=marks.count=rings.count=props.count=cones.count=0
  for(const o of this.items){
   if(t>o.until||distance(o,c)>115)continue
   if(w.vehicle&&distance(o,c)<2.1&&v>2&&o.lift<.06){
    o.vx=c.vx*.39;o.vs=c.vs*.39;o.vy=Math.min(v*.44,5)
   }
   o.x+=dt*o.vx;o.s+=dt*o.vs
   o.vx*=Math.exp(-2*dt);o.vs*=Math.exp(-2*dt)
   o.vy-=9.8*dt;o.lift=Math.max(0,o.lift+dt*o.vy)
   if(o.lift>0)o.tilt=Math.min(Math.PI/2,o.tilt+dt*7)
   else o.vy=0
   place(p,o.x,w.land.getRoadHeight(o.x,-o.s)+o.lift,o.s)
   if(o.type==='cone')cones.box(p.x,p.y+.34-.09*o.tilt,p.z,1,1,1,0xee6515,o.tilt,heading(o.s))
   else props.box(p.x,p.y+.42,p.z,.62,.86,.62,o.type==='bin'?0x415757:0xc58950,o.tilt,heading(o.s))
  }
  const ground=w.land.sample(c.x,c.s)
  const wet=ground.height<waterHeight(c.x,c.s,t)
  if(t>this.next&&(wet||v>.35)){
   this.next=t+(wet?.105:w.vehicle?.043:.29)
   if(wet){
    this.emit('ripple',c,0,1.36,0xdeffff,c.yaw,w.boat?3:1.3)
    for(const k of [-1,1]){
     const pt=offset(c,k*(w.boat?.8:.46),w.boat?-1.3:0)
     if(v>.6)this.emit('debris',pt,waterHeight(pt.x,pt.s,t),.38,0xd7fbff)
     if(w.boat&&v>2)this.emit('wake',pt,0,2,0xc6edef,c.yaw+k*.43,k)
    }
   }else if(w.vehicle&&c.contacts&&dirt[ground.kind]){
    for(const k of [-1,1]){
     const pt=offset(c,k*.8,-1.4),y=w.land.getRoadHeight(pt.x,-pt.s)
     this.emit('track',pt,y+.045,5,0x494330,c.yaw,v)
     if(v>3)this.emit('debris',pt,y,.42,dirt[ground.kind])
    }
   }else if(w.mode==='ON_FOOT'&&w.walker.wet&&w.walker.grounded)this.emit('print',offset(c,this.index%2?.1:-.1,0),c.y+.024,3,0x264047,c.yaw)
  }
  for(const e of this.events){
   if(t>e.end)continue
   const u=t-e.born,f=1-u/(e.end-e.born),yaw=heading(e.s)-e.yaw
   if(e.kind==='debris'){
    place(p,e.x+u*e.vx,e.y+u*(e.vy-4.9*u),e.s+u*e.vs)
    bits.box(p.x,p.y,p.z,.09*f,.15*f,.087*f,e.color,u*5)
   }else if(e.kind==='ripple'||e.kind==='wake'){
    const pt=e.kind==='wake'?offset(e,e.speed*u*2.8,0):e
    place(p,pt.x,waterHeight(pt.x,pt.s,t)+.062,pt.s)
    const r=1+Math.abs(e.speed)*u
    if(e.kind==='wake')marks.box(p.x,p.y,p.z,.74*f,2.86,1,e.color,-Math.PI/2,yaw)
    else rings.box(p.x,p.y,p.z,r,r,1,e.color,-Math.PI/2,yaw)
   }else{
    place(p,e.x,e.y,e.s)
    marks.box(p.x,p.y,p.z,(e.speed?.23:.13)*Math.sqrt(f),e.speed?Math.min(e.speed*.056,1.9):.29,1,e.color,-Math.PI/2,yaw)
   }
  }
  for(const pool of [bits,marks,rings,props,cones])pool.flush()
 }
}
