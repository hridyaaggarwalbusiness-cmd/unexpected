import { MathUtils as M } from 'three'
import {delta} from '../city/Network.js'
import {Terrain,distance} from './Terrain.js'
import {Drive,Walker,Watercraft,overlaps} from './Motion.js'
import {useAccess,finishAccess} from './Access.js'

export class Roam extends EventTarget{
 active=false
 walker=new Walker()
 water=new Watercraft()
 constructor(game,kit){
  super()
  Object.assign(this,{game,kit,input:game.input,c:game.car,d:game.director,p:game.director.pursuit})
  this.land=new Terrain(game.road,kit)
  this.drive=new Drive(this)
  this.originals=kit.parked.map(v=>({...v}))
  this.berths=kit.boats.map(({x,s})=>({x,s}))
  game.roam=this
 }
 get time(){return this.d.clock}
 notify(text){this.message=text;this.until=this.time+3.3}
 reset(){
  if(!this.active)return
  this.panel?.close()
  this.active=false
  this.kit.parked=this.originals.map(v=>({...v}))
  this.kit.boats.forEach((b,i)=>Object.assign(b,this.berths[i],{controlled:false,yaw:0}))
  this.p.roam=null
  this.view?.reset()
 }
 resume(){
  this.game.retryPursuit()
  Object.assign(this.p,{finished:true,radio:2,evaded:12,chasing:false,alert:12})
  this.p.set('SECOND_CITY_FREE_ROAM')
  Object.assign(this.c,{x:2,s:12559,yaw:0,speed:0,vs:0})
  this.c.suspension.sample(this.game.road,this.c,0,true)
  this.begin(true)
  this.game.sync()
 }
 begin(resume=false){
  const {c,p}=this
  this.active=true
  p.roam=this
  p.nav=null
  Object.assign(this,{mode:'DRIVING',orbit:c.yaw,tilt:.19,boat:null,transition:null,aim:false,equipped:false,manual:0,waypoint:null,walker:new Walker()})
  this.aurex={model:'aurex',key:'aurex',x:c.x,s:c.s,y:c.y,yaw:c.yaw,spin:c.spin,pitch:c.pitch,roll:c.roll}
  this.cars=[this.aurex,...this.kit.parked]
  this.vehicle=this.aurex
  this.c.terrain=this.drive
  this.notify('Bellavista   ·   F  Exit car    E  Interact    M  Map    Tab  Inventory')
  this.dispatchEvent(new Event(resume?'resume':'arrival'))
 }
 stop(){
  Object.assign(this.c,{speed:0,vx:0,vs:0,steer:0,yawRate:0,ax:0,ay:0,slip:0,reverse:false,throttle:0,brake:0,eBrake:0,gear:1,impact:0,crash:0,travelYaw:this.c.yaw})
 }
 take(v){
  this.mode='DRIVING';this.vehicle=v
  this.boat=null
  Object.assign(this.c,{x:v.x,s:v.s,yaw:v.yaw,spin:v.spin||0,terrain:this.drive})
  this.stop()
  this.c.suspension.sample(this.land,this.c,0,true)
  this.orbit=v.yaw
 }
 blocked(x,s,r,ignore,vehicle=false){
  if(this.land.outside(x,s)||this.land.grid.hit(x,s,r))return true
  for(const v of this.cars)if(v!==ignore&&Math.abs(v.x-x)<5&&Math.abs(v.s-s)<5&&overlaps(v,x,s,r))return true
  for(const v of this.p.fleet.cars)if(v.active&&Math.abs(v.x-x)<8&&Math.abs(v.s-s)<8&&overlaps(v,x,s,r))return true
  for(const a of this.kit.population.pedestrians.values())if(Math.abs(a.x-x)<2&&(a.x-x)**2+(a.s-s)**2<(r+.25)**2)return true
  return false
 }
 permit(type){return true}
 collision(amount){
  const v=this.vehicle
  v.damage=Math.min(1,(v.damage||0)+amount*.17);v.crush='front'
  this.dispatchEvent(new Event('impact'))
 }
 splash(){this.p.sound?.('scrape',.27,this.c.x,this.c.s)}
 key(code){
  if(code==='Escape'||code==='F3')return false
  if(this.transition)return true
  if(code==='KeyF')useAccess(this)
  if(code==='Space'&&this.mode==='ON_FOOT'&&this.walker.grounded){
   this.walker.grounded=false;this.walker.vy=5.35
  }
  if(code==='KeyH'&&this.vehicle)this.hornUntil=this.time+.55
  return true
 }
 tick(dt){
  const {p,d,c}=this
  if(this.panel?.open)return
  d.clock+=dt;d.time+=dt;d.cinema.real+=dt;p.time+=dt;p.evaded+=dt
  if(p.evaded>=5&&p.state!=='SECOND_CITY_FREE_ROAM')p.set('SECOND_CITY_FREE_ROAM')
  c.crash=0
  if(this.transition){
   const a=this.transition
   if((a.elapsed+=dt)>=a.duration)finishAccess(this,a)
  }else if(this.vehicle){
   this.drive.prepare(c,dt)
   c.step(dt,this.input)
  }else if(this.boat)this.water.step(this,dt)
  else this.walker.step(this,dt)
  if((this.vehicle||this.boat)&&this.time>this.manual)this.orbit+=delta(c.yaw-this.orbit)*(1-Math.exp(-dt*7))
  if(p.evaded<9)p.flight(c,dt)
  else if(!this.wanted?.level)p.heli.active=false
  p.fade=Math.max(0,p.fade-dt*.29)
  p.fleet.update(dt,c,p)
  this.missions?.tick(dt)
  this.wanted?.tick(dt)
 }
}
