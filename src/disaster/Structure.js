import { bridge as B, car, disaster as D } from '../config.js'
import { MathUtils } from 'three'
const {smoothstep,clamp}=MathUtils
export const State={INTACT:0,STRESSED:1,FRACTURED:2,UNSTABLE:3,DETACHED:4,FALLING:5,SUBMERGED:6}
const {INTACT,STRESSED,FRACTURED,UNSTABLE,DETACHED,FALLING,SUBMERGED}=State
export const sideIndex=x=>x<0?0:1
export const minimumJumpSpeed=Math.sqrt(car.gravity*D.jumpGap**2/(2*(D.rampRise+D.jumpGap*D.rampRise/D.rampLength)))
const slab=()=>({age:-1,state:INTACT,drop:0,slope:0,bank:0,crack:0,shock:0,pattern:0,side:0})

export class Structure {
 constructor(road){
  this.road=road
  this.panels=road.segments.map(seg=>seg.panels=[slab(),slab()])
  this.plug=slab()
  road.structure=this
 }
 reset(seed){
  this.seed=seed
  this.tower=0
  this.time=-1
  this.shockTime=-1
  this.ramp=0
  Object.assign(this.plug,slab(),{wet:false})
  for(let i=0;i<this.panels.length;i++)for(let j=0;j<2;j++){
    const p=this.panels[i][j]
    Object.assign(p,slab(),{pattern:(i*7+j+seed)%5,side:j?1:-1})
    p.delay=((seed*17+i*31)%13)/32+(j===(i+seed)%2?.21:0)
    p.broken=false;p.started=false;p.wet=false
  }
  this.partial=[
    {s:2180,side:seed%2?1:-1, length:80},
    {s:2540,side:seed%2?-1:1,length:60},
    {s:3040,side:seed%2?1:-1,length:60},
  ]
  for(const gap of this.partial){
   for(let s=gap.s;s<gap.s+gap.length;s+=20)this.panels[s/20][sideIndex(gap.side)].broken=true
  }
 }
 // State advances only on fixed ticks. Collision and rendering read the same
 // panel transform, including the separate expansion-joint plug at the jump.
 evolve(p,age,s,d){
  const before=p.state
  p.age=age
  const a=age-D.vibrationDuration,b=a-D.fractureDuration,t=b-D.detachmentDuration
  const hinge=smoothstep(b,0,D.detachmentDuration)
  const free=Math.max(0,t)
  const fall=free*(1.7+.5*car.gravity*free)
  const direction=p.pattern%2?1:-1
  const twist=p.pattern===2?.24:p.pattern===1?-.12:.084
  p.crack=smoothstep(a,0,D.fractureDuration)
  p.bank=p.side*(.004*Math.sin(24*age)-twist*hinge-free*(.09+.032*p.pattern))
  p.slope=direction*(hinge*(p.pattern===3?.24:.09)+free*(p.pattern===3?.33:.148))
  p.drop=.035*Math.sin(age*29)+.06*p.crack+hinge*(p===this.plug?1.4:2.6)+fall
  p.state=age<D.vibrationDuration?STRESSED:b<0?FRACTURED:t<0?UNSTABLE:t<.13?DETACHED:p.drop<100?FALLING:SUBMERGED
  const y=this.road.elevation(s),x=p.side*6
  if(before<FRACTURED && p.state>=FRACTURED)d.emit('break',x,y,s,1)
  if(before<UNSTABLE && p.state>=UNSTABLE)d.emit('snap',p.side*10.69,y+2,s,1)
  if(before<DETACHED && p.state>=DETACHED){
    d.emit('fall',x,y-3,s,1)
    d.emit('tear',p.side*2,y-.7,s-9,1)
  }
  if(!p.wet && p.drop>=y-3){
   p.wet=true
   d.emit('water',x,0,s,Math.min(1.4,(1.7+car.gravity*free)/32)*(p===this.plug?.57:1))
  }
 }
 tick(d,c,dt){
  const t=this.time=d.time
  this.tower=smoothstep(t,1.18,8.8)*.124+smoothstep(t,8,19)*.08
  const shockRadius=Math.max(0,t-.56)*320
  for(let i=0;i<this.panels.length;i++){
    const seg=this.road.segments[i],s=seg.start+10
    const wave=(shockRadius-Math.abs(s-D.supports[1]))/320
    for(let j=0;j<2;j++){
      const p=seg.panels[j]
      if(p.state===SUBMERGED)continue
      p.shock=wave>=0 && wave<2?.115*Math.sin(16*wave)*Math.exp(-2.4*wave):0
      if(!p.started){
        const partial=p.broken && d.furthest>=s-Math.max(175,c.speed*(3.08+p.delay)+22)
        const lead=D.vibrationDuration+D.fractureDuration+D.detachmentDuration
        const rupture=t>=D.collapseInitialDelay && s<=d.collapseDistance+d.collapseSpeed*(lead+p.delay) && s>520
        // The struck span pulls apart as soon as the player clears it.
        // Cap the tear behind a slow player so the reaction window survives.
        const support=t>=3.1 && Math.abs(s-D.supports[1])<122 && s<d.furthest-56
        const exit=s>2900 && s<3180 && s<d.furthest-38
        if(!partial && !rupture && !support && !exit)continue
        p.age=exit?.96-p.delay:rupture && s<716?-p.delay-(716-s)*.019:-p.delay
        p.started=true
      }
      if(p.started){
        p.age+=dt
        if(p.age>=0)this.evolve(p,p.age,s,d)
      }
    }
  }
  if(d.furthest>D.jumpStart-350) {
    if(this.plug.age<0)this.plug.age=0
    if(this.plug.state<SUBMERGED)this.evolve(this.plug,this.plug.age+dt,D.jumpStart+3,d)
    this.ramp=smoothstep(this.plug.age,0,1.5)
  }
  if(this.shockTime<0 && shockRadius>=Math.abs(c.s-D.supports[1])){
    this.shockTime=t
    d.emit('shock',c.x,c.y,c.s,1)
    for(const w of c.suspension.wheels)w.vy+=1.17
    c.contacts=0
  }
 }
 panel(x,s,seg) {
  if(s>=D.jumpStart && s<D.jumpStart+D.jumpGap && this.plug.age>=0)return this.plug
  return seg.panels[sideIndex(x)]
 }
 height(x,s,seg,p){
   if(this.time<0)return 0
   const ds=s-seg.start-10
   const wave=p.shock
   const lip=this.ramp && s<=D.jumpStart && p!==this.plug?this.ramp*D.rampRise*clamp(1+(s-D.jumpStart)/D.rampLength,0,1):0
   const bend=smoothstep(this.time,1,3.5)*(.32*Math.sin((s-1640)*.054)*smoothstep(s,1490,1710)*(1-smoothstep(s,2640,2780))+
     .053*x*Math.sin(s*.043)*smoothstep(s,1800,2130)*(1-smoothstep(s,2650,2780)))
   return lip+bend+wave-p.drop+(x-5.5*p.side)*p.bank+ds*p.slope
 }
}
