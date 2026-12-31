// Parcel builder, metres. Front is at depth 4, the footway ends at 0.
import {storefront} from './Places.js'

const stone=0xddd5bc, plaster=0xf3e6cb, iron=0x2d393c, teak=0x976744, tile=0xad5135
const families={
  villa:[2,3,14,0xecc395,'CASA SOLE'],
  pension:[3,5,16,0xe2ac88,'PENSIONE'],
  loggia:[4,6,17,0xdbc7a0,'LOGGIA'],
  hotel:[6,10,21,0xf6ead1,'MIRAMARE'],
  office:[9,16,19,0x9ca9ac,'STUDIO'],
  spire:[15,23,22,0x88a2a9,'TORRE VELA'],
  gallery:[3,5,16,0xd8b98c,'GALLERIA'],
  loft:[4,7,19,0xb5795e,'ATELIER'],
  cafe:[2,3,14,0xe6d3b5,'CAFFÈ'],
  depot:[2,3,23,0x97a5a1,'CANTIERE'],
}
const selections={
  Residential:['villa','pension','loggia','villa'],
  Downtown:['office','loft','gallery','spire','office'],
  Waterfront:['loggia','pension','hotel','cafe'],
  Beach:['cafe','villa','pension'],
  Industrial:['depot','loft','depot'],
}
export function architecture({windowBay,road,kit,structure,detail,blocks,glass,metal,trunk,glow,sign,pick,rng}) {
  return function build(at,angle,w,zone,lot,side){
    const family = lot?.type==='delivery'?'depot':lot?.type==='beach-entrance'?'cafe':lot?.type==='passenger-pickup'?'hotel':lot?.type==='dealership'?'gallery':pick(selections[zone])
    const [min,max,depth,tint,title]=families[family]
    const floors=min+Math.floor(rng()*(max-min+1))
    const villa=family==='villa', tower=family==='spire', modern=tower||family==='office', shed=family==='depot'
    const trim=pick([stone,plaster,0xc8c3b3]), base=pick([tint,tint,trim])
    const cloth=pick([0x963a28,0x286359,0xb38643,0x365766,0x872f35])
    const height=3.43*floors, mid=4+depth*.5
    const span=w/2, bays=Math.round(w/3.35)
    const point=(z,u)=>at(null,z,0,0,0,0,0,0,0,u)
    if(lot) kit.locations.push(storefront(road,lot,point,w,depth,side))
    // The upper volume bridges an actual open ground storey.
    at(blocks,mid,(height+3.43)*.5,w,height-3.43,depth,base,705)
    at(structure,mid,3.37,w+.37,.32,depth+.58,trim,315)
    at(structure,mid,-.18,w,.74,depth,stone,315)
    at(structure,4+depth-.13,1.73,w,3.42,.26,base,390)
    for(const k of [-1,1]){
      at(structure,mid,1.73,.22,3.42,depth,base,390,0,k*(span-.11))
      at(metal,3.82,height/2,.099,height,.106,iron,128,0,k*(span-.26))
    }
    at(structure,1.98,-.23,w+.29,.78,4.19,stone,220)
    // Entry steps, a stone threshold and recessed display glazing.
    for(let j=0;j<2;j++)at(detail,3.53+j*.26,.157+j*.02,3.1,.045,.31,plaster,69)
    const opening=lot?1.45:1
    for(const k of [-1,1]){
      const pane=span-opening-.21
      at(lot?glass:windowBay,4,1.71,pane,2.95,.079,lot?0x7fa0a9:0x364951,176,0,k*(opening+pane/2))
      for(let j=0;j<3;j++)at(metal,3.93,1.71,.084,3.06,.14,iron,119,0,k*(opening+j*pane/3))
      at(detail,3.78,1.1,.044,.55,.072,0xc19b56,71,0,k*opening)
      at(structure,3.96,.33,pane,.31,.32,trim,135,0,k*(opening+pane/2))
    }
    if(!lot)at(structure,4.55,1.71,2.1,3,.15,teak,158)
    else {
      at(detail,8.2,.73,3.2,1.08,.76,teak,101,0,-w*.29)
      at(metal,8.2,1.28,3.21,.06,.78,iron,88,0,-w*.29)
      at(glow,6.7,3.16,w*.73,.047,.13,0xffeac7,105)
      at(detail,depth+3.54,1.54,w-.9,2.4,.56,teak,100)
      for(let row=0;row<3;row++){
        at(detail,depth+3.19,.78+row*.61,w-.91,.049,.55,stone,90)
        for(let j=0;j<10;j++)at(detail,depth+3.05,1+row*.61,.29,.39,.25,pick([cloth,iron,plaster,teak]),66,0,(j-4.5)*.83)
      }
      if(lot.type==='dealership'||lot.type==='garage'){
        const [x,s]=point(9,2.6)
        kit.parked.push({x,s,yaw:side*1.2,model:lot.type==='garage'?'suv':'sport',id:4,display:true})
        const interior=kit.locations.at(-1).interior
        interior.solids.push([-.1,3.1,5.3,6.9])
      }
    }
    if(villa||family==='pension'||family==='cafe'){
      for(const k of [-1,1]){
        // Dual pitch and ridge cap. Positive local Z faces the street.
        at(structure,mid+k*depth*.25,height+1.05,w+.91,.26,depth*.54,tile,384,-k*.245)
        at(structure,mid+k*depth*.25,height+.42,w,.88,depth*.51,trim,310)
      }
      at(structure,mid,height+1.94,w+.6,.23,.31,tile,292)
      at(structure,mid+1,height+1.2,w-.4,1.91,depth*.39,base,297)
      at(structure,mid,height+2.02,.79,2.57,.72,base,271,0,span*.51)
    }else{
      at(structure,mid,height,w+.61,.46,depth+.51,trim,414)
      const cap=tower?6.86:1.64
      at(tower?blocks:structure,mid,height+cap*.5,w*.63,cap,depth*.68,modern?0x546975:stone,565)
      if(tower){
        at(trunk,mid,height+10,.11,10,.11,iron,534)
        at(glow,mid,height+15,.3,.32,.3,0xff7652,480)
      }
      for(let i=0;i<3;i++){
        at(structure,6,height+.82,2.1,1.22,1.86,0x9c9c91,240,0,i*2.52-2.52)
        for(let j=0;j<4;j++)at(detail,5.04,height+.5+j*.19,1.69,.058,.042,iron,131,0,i*2.52-2.52)
      }
    }
    if(shed){
      for(let j=0;j<bays;j++)at(structure,3.75,height*.54,.21,height,.39,iron,214,0,(j+.5)*w/bays-span)
      for(let j=0;j<4;j++)at(structure,mid,height+.83,w*.21,1.12,depth*.86,0x647d83,267,0,(j-1.5)*w*.24)
    } else if(modern){
      for(let j=0;j<=bays;j++)at(structure,3.86,(height+3.43)/2,.23,height-3.43,.45,tower?iron:trim,294,0,j*w/bays-span)
      for(let j=2;j<floors;j+=tower?4:2)at(structure,mid,j*3.43,w+.61,.23,depth+.63,trim,246)
    } else {
      const hotel=family==='hotel'
      for(let i=1;i<floors;i++){
        const y=i*3.43
        if(family!=='loft' && (i%2 || hotel || family==='loggia')){
          const width=w*(hotel?.97:family==='loggia'?.82:.47)
          const u=hotel||family==='loggia'?0:(i%3?-1:1)*w*.18
          at(structure,3.36,y,width,.21,1.55,trim,247,0,u)
          for(const h of [.24,1.03])at(metal,2.61,y+h,width,.06,.064,iron,134,0,u)
          for(let k=0;k<=12;k++)at(detail,2.61,y+.56,.038,.95,.041,iron,75,0,u+width*(k/12-.5))
          if(hotel)at(glass,2.64,y+.63,width,.78,.03,0x5c8992,133,0,u)
        }
        if(i>3)continue
        for(let j=0;j<bays;j++){
          const u=(j+.5)*w/bays-span, frame=w/bays*.69
          at(detail,3.88,y+.73,frame+.37,.13,.35,trim,138,0,u)
          at(detail,3.9,y+3.16,frame+.31,.16,.24,trim,121,0,u)
          for(const k of [-1,1])at(detail,3.89,y+1.94,villa?.43:.135,2.33,.21,villa?0x365448:trim,118,0,u+k*(frame/2+(villa?.21:0)))
        }
      }
    }
    if(family==='gallery'||family==='hotel'||villa){
      for(const k of [-1,1])for(const t of [.32,.91]){
        at(trunk,2.29,1.78,.186,3.24,.186,plaster,191,0,k*span*t)
        for(const y of [.31,3.1])at(detail,2.29,y,.57,.28,.57,stone,113,0,k*span*t)
      }
    }
    if(villa&&!lot){
      for(const k of [-1,1]){
        at(structure,.3,.56,span-1.74,.91,.31,trim,142,0,k*(span/2+.88))
        at(detail,.36,1.13,span-1.81,.43,.53,0x586331,124,0,k*(span/2+.88))
      }
    }
    if(!villa||lot){
      const roof=modern||shed?iron:cloth
      at(structure,2.88,3.24,w-.25,.17,2.49,roof,211,modern?0:-.115)
      at(structure,1.65,3.03,w-.24,.47,.09,roof,174)
      if(!modern&&!shed)for(let j=0;j<12;j++)at(detail,2.86,3.34,w/24,.016,2.49,plaster,81,-.115,(j-5.5)*w/12)
      const [x,s]=point(1.58,0)
      sign(lot?.title||title,x,s,3.08,Math.min(7,w*.53),.857,angle,'#193538')
    }
    if(family==='cafe'||lot?.type.includes('cafe')){
      for(const k of [-1,1]){
        const u=k*w*.29
        at(trunk,1.32,.93,.59,.078,.59,teak,86,0,u)
        at(trunk,1.32,.55,.07,.77,.07,iron,86,0,u)
        for(const d of [-1,1]){
          at(detail,1.32,.6,.51,.087,.48,teak,78,0,u+.89*d)
          at(detail,1.32,.86,.07,.51,.49,teak,78,0,u+1.13*d)
          for(const z of [1.14,1.5])at(detail,z,.37,.36,.42,.042,iron,71,0,u+.89*d)
        }
      }
    }
  }
}
