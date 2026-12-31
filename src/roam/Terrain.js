import { MathUtils as M } from 'three'
import { BORDER,roads,clamp } from '../city/Network.js'
import { beachHeight,waterHeight } from '../city/Marina.js'
import { curvature,heading } from '../world/Path.js'

export const distance=(a,b)=> Math.hypot(a.x-b.x,a.s-b.s)
export function offset(v,x,s){
 const cos=Math.cos(v.yaw), sin=Math.sin(v.yaw)
 return {x:v.x+x*cos+s*sin,s:v.s+s*cos-x*sin}
}
// Integrate a Cartesian displacement in the local tangent frame. The Jacobian
// compensates for the different lengths of the inside and outside of a bend.
// Transport yaw back into the new frame so a released wheel goes straight.
export function move(v,dx,ds){
 const start=v.s
 const half=start+ds*.5/Math.max(.22,1+curvature(start)*v.x)
 v.s+=ds/Math.max(.22,1+curvature(half)*(v.x+dx*.5))
 v.x+=dx
 const turn=heading(v.s)-heading(start)
 v.yaw+=turn
 if(v.travelYaw!==undefined)v.travelYaw+=turn
}
export const ramps=[{x:61,s:12789},{x:407,s:12789}]
const key=(i,j)=>i+j*4096
export class Solids{
 cells=new Map()
 add(x,s,w,d,kind='wall'){
  const box={x,s,w:w*.5,d:d*.5,kind}
  for(let i=Math.floor((x-box.w-3)/16);i<=Math.floor((x+box.w+3)/16);i++)
   for(let j=Math.floor((s-box.d-3)/16);j<=Math.floor((s+box.d+3)/16);j++){
    const k=key(i,j)
    if(!this.cells.has(k)) this.cells.set(k,[])
    this.cells.get(k).push(box)
   }
 }
 hit(x,s,r=.3,ignoreLow=false){
  const list=this.cells.get(key(Math.floor(x/16),Math.floor(s/16)))
  if(list)for(const b of list){
   if(ignoreLow&&b.kind==='low')continue
   if(Math.max(0,Math.abs(x-b.x)-b.w)**2+Math.max(0,Math.abs(s-b.s)-b.d)**2<r*r)return b
  }
 }
 clear(a,b,r=.09){
  const n=Math.ceil(distance(a,b)/.45)
  for(let i=1;i<n;i++)if(this.hit(M.lerp(a.x,b.x,i/n),M.lerp(a.s,b.s,i/n),r,true))return false
  return true
 }
}
export function indexWorld(kit){
 const grid=new Solids()
 for(const box of kit.obstacles)grid.add(...box)
 for(const shop of kit.locations){
  if(!shop.interior)continue
  const {x,s}=shop.entrance, k=Math.sign(x-shop.vehicleSpawns[0].x)
  for(const [u,v,a,b] of shop.interior.solids)
   grid.add(x+k*(v+b)/2,s+k*(u+a)/2,b-v,a-u)
 }
 for(const b of kit.benches)grid.add(b.x,b.s,Math.abs(Math.sin(b.yaw))>.5?.68:2.8,Math.abs(Math.sin(b.yaw))>.5?2.8:.68,'low')
 grid.add(42,12792,9,9)
 grid.add(24,12792,9,9,'low')
 for(const s of [12723,12774,12825,12876])for(let j=0;j<8;j++)for(const k of [-1,1])
  grid.add(-241-5*j,s+k*1.57,.17,.17)
 return grid
}
// Material coefficients are longitudinal traction, lateral grip and rolling loss.
export const surfaces={
 asphalt:[1,1,0],pavement:[.96,.94,.13],grass:[.65,.62,.64],gravel:[.81,.68,.41],
 sand:[.53,.48,1.35],mud:[.43,.46,1.18],rock:[.78,.76,.31],water:[.21,.32,2.1],ramp:[1,1,0]
}
export function pier(x,s){
 if(x> -225||x< -276.6)return false
 return s>12721&&s<12878&&Math.abs(s-12723-51*Math.round((s-12723)/51))<1.65
}
export function seabed(road,x,s){
 if(s>=12900&&s<=13293&&x<=-221)return beachHeight(road,x,s)-Math.max(0,-x-277)*.18
 if(x< -226&&s>=12520&&s<12900)return 54
 if(s<BORDER+170&&x< -16&&!(s>4100&&s<4620&&x> -173))return 54
 return road.elevation(s)-.075
}
export class Terrain{
 constructor(road,kit){
  this.road=road
  this.grid=indexWorld(kit)
  this.shops=kit.locations.filter(l=>l.interior)
  this.edges=roads.filter(e=>!e.highway)
 }
 sample(x,s,out={}){
  const base=this.road.elevation(s)
  let y=base-.075,kind=x>395?'gravel':s>13294?'rock':x>330&&s>13090?'mud':'grass'
  if(s>4860&&s<BORDER&&Math.abs(x)<11)kind='asphalt',y=base
  else {
   for(const e of this.edges){
    if(x<e.a.x-13||x>e.b.x+13||s<e.a.s-13||s>e.b.s+13)continue
    const lateral=Math.abs(e.ds?x-e.a.x:s-e.a.s)-e.width
    const along=e.ds?s-e.a.s:x-e.a.x
    if(lateral<=0&&along>=0&&along<=e.length||
      Math.max(Math.abs(x-e.a.x),Math.abs(s-e.a.s))<=e.a.radius||
      Math.max(Math.abs(x-e.b.x),Math.abs(s-e.b.s))<=e.b.radius){
     kind='asphalt';y=base;break
    }
    if(lateral>0&&lateral<=3&&along>=e.a.radius&&along<=e.length-e.b.radius){
      kind='pavement';y=base+.15*clamp(lateral/.22,0,1)
    }
   }
   if(s>4860&&s<BORDER&&x>11){
    y=base-1.55+Math.max(0,x-18)*(s>5220&&s<BORDER-740?80/626:0)
    kind='rock'
   }
   if(kind!=='asphalt'){
    if(x< -221&&s>=12900&&s<=13293){
     y=x>=-224.7?base+.18:seabed(this.road,x,s);kind=x>=-224.7?'pavement':'sand'
    }else if(pier(x,s)){
     y=M.lerp(61.59,base+.15,clamp((x+240)/13,0,1));kind='pavement'
    }else if(x< -9){
     if(s>=12690&&s<12900&&x<=-221&&x>=-226)y=base+.1,kind='pavement'
     else if(seabed(this.road,x,s)===54)y=54,kind='water'
     if(s>13293)y=M.lerp(base-.43,57,clamp((-x-8)/166,0,1))
     if(x>=-20.5&&[13464,13736].some(h=>Math.abs(s-h)<7.5))y=base+.15,kind='pavement'
    }
    if(Math.abs(x-32)<19.5&&Math.abs(s-12792)<29.5)y=base+.15,kind='pavement'
    if(Math.abs(s-12792)<3.14&&x>35.18&&x<37.01)y=base+.32+.11*clamp(Math.floor((x-35.18)/.41),0,3)
    for(const l of this.shops){
     const side=Math.sign(l.entrance.x-l.vehicleSpawns[0].x),v=(x-l.entrance.x)*side
     if(v>=-4.25&&v<l.interior.depth&&Math.abs(s-l.entrance.s)<l.interior.width/2){
      y=l.interior.floor;kind='pavement';break
     }
    }
    for(const ramp of ramps)if(Math.abs(x-ramp.x)<3.2&&s>=ramp.s&&s<=ramp.s+10){
     y+=(s-ramp.s)*.245; kind='ramp'
    }
   }
  }
  out.height=y;out.kind=kind
  return out
 }
 getRoadHeight(x,z,w){
  const s=-z
  if(!w)return this.sample(x,s).height
  const y=this.sample(x,s,w).height
  const nx=(y-this.sample(x+.25,s,this.tmp).height)*4, ns=(y-this.sample(x,s+.25,this.tmp).height)*4
  const length=Math.hypot(nx,ns,1)
  w.nx=nx/length;w.ns=ns/length;w.ny=1/length
  return y
 }
 tmp={}
 depth(x,s,t){return Math.max(0,waterHeight(x,s,t)-this.sample(x,s,this.tmp).height)}
 // Distant surf and escarpments end the playable landscape. No road projection.
 outside(x,s){
  return s<3505||s>13865||x>615||x< -376|| (s>13300&&x>310) 
 }
}
