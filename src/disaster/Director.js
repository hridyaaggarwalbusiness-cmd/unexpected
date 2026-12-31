import {bridge as B,disaster as D,car} from '../config.js'
import {MathUtils} from 'three'
import {Traffic} from './Traffic.js'
import {Structure} from './Structure.js'

const marker=D.shipImpactProgress*B.length
export class Director {
 constructor(game,seed){
  this.game=game
  this.structure=new Structure(game.road)
  this.traffic=new Traffic()
  this.seed=seed%8
  this.reset(false)
 }
 reset(retry,newSeed=false){
   this.run=(this.run??0)+1
   if(newSeed)this.seed=(this.seed+1)%8
   Object.assign(this,{time:-1,rear:false,lastBeam:Infinity,active:false,clock:0,horns:0,firstHorn:0,remainingTime:D.emergencyDuration,
    collapseSpeed:D.initialCollapseSpeed,collapseDistance:marker-D.initialCollapseGap,
    furthest:this.game.car.s,nearMisses:0,maxSpeed:0,reason:'',coast:0,won:false,
    shipSpeed:6,shipX:D.bowContact+(marker-this.game.car.s)*.128,impactSpeed:0,
    birdTime:-1,eta:Infinity})
   this.structure.reset(this.seed)
   this.traffic.reset(this.seed,this.game.road,retry)
   this.onReset?.()
 }
 get distanceToCollapse(){return this.game.car.s-this.collapseDistance}
 get distanceToSafety(){return Math.max(0,B.length-this.game.car.s)}
 emit(type,x,y,s,power){
    this.onEffect?.(type,x,y,s,power)
 }
 approach(c,dt){
   const gap=marker-this.furthest
   const eta=(marker-c.s)/Math.max(c.vs,1)
   this.eta=eta
   // Synchronise by the furthest distance driven. Coasting slack decays
   // continuously if the driver stops, without backing the vessel up.
   const previous=this.shipX
   this.shipX=D.bowContact+Math.max(0,gap)*(.102+.026*Math.exp(-this.clock/16))
   this.shipSpeed=MathUtils.damp(this.shipSpeed,(previous-this.shipX)/dt,1.8,dt)
   if(!this.horns && (eta<=5 || c.s>=B.length*D.initialWarningProgress)){
      this.horns=1;this.firstHorn=this.clock
      this.emit('horn',this.shipX+175,45,D.supports[1],.55)
   }
   if(this.horns===1 && (eta<=3 || c.s>=B.length*D.finalWarningProgress)){
     this.horns=2
     this.emit('horn',this.shipX+175,45,D.supports[1],1)
   }
   if(c.s>=marker){
     this.time=0;this.active=true
     this.impactSpeed=MathUtils.clamp(this.shipSpeed,3,9.5)
     this.emit('impact',D.bowContact,10,D.supports[1],1)
     this.game.dispatchEvent(new Event('emergency-marker'))
     this.game.reached=true
   }
 }
 tick(dt){
    const {car:c,road}=this.game
    this.clock+=dt
    this.maxSpeed=Math.max(this.maxSpeed,Math.abs(c.speed)*3.6)
    this.furthest=Math.max(this.furthest,c.s)
    if(!this.active)this.approach(c,dt)
    else {
      const t=this.time+=dt
      this.shipSpeed=this.impactSpeed*Math.exp(-t/1.34)
      this.shipX=D.bowContact-(this.impactSpeed-this.shipSpeed)*1.34
      if(t>=1 && t-dt<1)this.emit('alarm',c.x,c.y,c.s,1)
      if(t>=.27 && t-dt<.27)this.emit('water',D.bowContact,0,D.supports[1]-10,1.36)
      if(t>=1.55 && t-dt<1.55)this.emit('fracture',13,66,D.supports[1],1)
      if(t>=D.collapseInitialDelay){
        this.collapseSpeed=MathUtils.lerp(D.initialCollapseSpeed,D.maximumCollapseSpeed,Math.min(1,t/50))
        this.collapseDistance+=this.collapseSpeed*dt
      }
      if(t>=1.5 && t<4.16){
         const i=Math.floor((t-1.5)/.174)
         if(i!==Math.floor((t-1.5-dt)/.174)){
           const side=i%2?1:-1
           this.emit('snap',side*10.69,road.elevation(D.supports[1])+1,D.supports[1]+(i-5)*12,.76)
         }
      }
      if(this.furthest>=2540 && this.lastBeam===Infinity)this.lastBeam=t+1.8
      this.structure.tick(this,c,dt)
      if(!this.won)this.remainingTime=Math.max(0,D.emergencyDuration-Math.max(0,t-1))
    }
    this.traffic.tick(this,c,road,dt)
    if(this.won){
      this.coast+=dt
      if(this.coast>2.4)this.game.change('complete')
    }else if(c.y<=1){
      this.fail('Vehicle lost in the ocean')
    }else if(this.active){
      if(this.distanceToCollapse<1)this.fail('Collapse overtook you')
      else if(this.remainingTime<=0)this.fail('Escape time expired')
      else if(c.s>=B.length && c.contacts>0){
        this.won=true
        this.game.dispatchEvent(new Event('escape'))
      }
    }
 }
 fail(reason){
   this.reason=reason
   this.game.change('failed')
 }
}
