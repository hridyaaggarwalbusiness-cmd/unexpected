import { disaster as D } from '../config.js'

// Every one-shot has a world position. All its partials share one spatial
// bus so the tail can move behind the listener while the car drives away.
export class DisasterAudio {
  constructor(ctx, master, noise, director) {
    this.ctx=ctx
    this.d=director
    this.noise=noise
    this.master=master
    this.events=new Set()
    this.last=new Map()
    const loop=(hz,q)=>{
      const source=ctx.createBufferSource(),f=ctx.createBiquadFilter(),amp=ctx.createGain(),pan=ctx.createStereoPanner()
      source.buffer=noise;source.loop=true
      f.type='bandpass'; f.Q.value=q;f.frequency.value=hz
      amp.gain.value=0
      source.connect(f).connect(amp).connect(pan).connect(master)
      source.start(0,Math.random())
      return {amp:amp.gain,pan:pan.pan}
    }
    this.diesel=loop(69,2.4)
    this.hum=loop(122,3.5)
    this.rubble=loop(91,1.1)
    this.stress=loop(392,9.5)
  }
  reset(){
    for(const e of this.events){
      for(const node of e.nodes)node.stop()
      e.spatial.disconnect()
    }
    this.events.clear()
    this.last.clear()
    for(const layer of [this.diesel,this.hum,this.rubble,this.stress]){
      layer.amp.cancelScheduledValues(0)
      layer.amp.value=0
    }
  }
  position(e,c,initial=false){
    if(e.type==='alarm')return
    const x=e.x-c.x, ds=e.s-c.s
    const dist=Math.hypot(x,ds,e.y-c.y)
    const gain=e.power/(1+(dist/e.radius)**1.7)
    const angle=(x*Math.cos(c.yaw)-ds*Math.sin(c.yaw))/Math.max(7,dist)
    const bias=e.type==='impact'||e.type==='horn'?.28:0
    const pan=Math.min(.95,angle*.87+bias)
    if(initial){
      e.amp.gain.value=gain
      e.spatial.pan.value=pan
    }else{
      e.amp.gain.setTargetAtTime(gain,this.ctx.currentTime,.085)
      e.spatial.pan.setTargetAtTime(pan,this.ctx.currentTime,.072)
    }
  }
  play(type,x,y,s,power=1){
    const {ctx,d}=this
    const c=d.game.car
    const now=ctx.currentTime
    const primary=['horn','alarm','impact','shock','fracture'].includes(type)
    const dist=Math.abs(s-c.s)
    if(!primary && (dist>330 || this.events.size>15 || now-(this.last.get(type)??-10)<.136))return
    this.last.set(type,now)
    const amp=ctx.createGain(),spatial=ctx.createStereoPanner()
    amp.connect(spatial).connect(this.master)
    const e={type,x,y,s,power,amp,spatial,nodes:new Set(),radius:type==='horn'?440:primary?230:type==='water'?180:86}
    this.position(e,c,true)
    this.events.add(e)
    const voice=(shape,f,end,level,duration,attack=.009,delay=0,sustain=.14)=>{
      const a=now+delay
      const g=ctx.createGain()
      g.gain.setValueAtTime(.00001,a)
      g.gain.linearRampToValueAtTime(level,a+attack)
      g.gain.linearRampToValueAtTime(level*.76,a+Math.max(attack,duration*sustain))
      g.gain.exponentialRampToValueAtTime(.00001,a+duration)
      g.connect(amp)
      let node,pitch
      if(typeof shape==='number'){
        const filter=ctx.createBiquadFilter()
        node=ctx.createBufferSource()
        node.buffer=this.noise;node.loop=true
        filter.type='bandpass';filter.Q.value=shape
        node.connect(filter).connect(g);pitch=filter.frequency
      }else{
        node=ctx.createOscillator()
        node.type=shape
        node.connect(g);pitch=node.frequency
      }
      pitch.setValueAtTime(f,a)
      pitch.exponentialRampToValueAtTime(end,a+duration)
      node.start(a)
      node.stop(a+duration+.02)
      e.nodes.add(node)
      node.onended=()=>{
        e.nodes.delete(node)
        if(!e.nodes.size){spatial.disconnect();this.events.delete(e)}
      }
    }
    const noise=(...args)=>voice(.88,...args)
    const tone=(...args)=>voice('sine',...args)
    const variation=1+.14*Math.sin(s*7.23+x)
    switch(type){
      case 'horn':
        for(const [hz,level] of [[62,.34],[63.3,.16],[93,.17],[124,.25],[186,.18],[248,.09],[310,.042],[496,.024]])
          voice('triangle',hz,hz*.977,level,power<.8?2.25:2.9,.15,.003*hz/12,.64)
        voice(3,222,161,.89,3.8,.26,0,.48)
        break
      case 'impact':
        tone(96,24,.92,2.32,.018)
        noise(125,41,5.8,3.9,.027)
        noise(1600,105,1.37,1.66,.011)
        voice(6,364,111,1.04,4.6,.23,.12,.56)
        voice(16,922,373,.61,3.19,.28,.38,.43)
        for(let i=0;i<7;i++)noise(982+i*246,172,.54,.6,.003,.056+i*i*.041)
        break
      case 'shock':
        tone(82,35,.56,.76)
        noise(190,58,2,.73)
        break
      case 'fracture':
      case 'break':
        noise(380*variation,104,1.75,1.21)
        for(let i=0;i<5;i++)noise(2360-i*271,225,.52,.27,.003,i*i*.029)
        break
      case 'snap':
        voice(12,502,1146,1,.63,.04)
        noise(3830,850,.85,.22,.003,.11)
        voice('triangle',736*variation,78,.23,1.24,.005,.11)
        break
      case 'fall':
        voice(6,352*variation,74,1.35,3,.28,0,.67)
        noise(199,68,2.28,2.6,.12)
        break
      case 'water':
        noise(124,55,3.37,2.09,.08)
        noise(1120,510,.86,3.76,.1,.1,.36)
        noise(3260,640,.4,3.2,.22,.24)
        break
      case 'strike':
        noise(503,71,2,.8)
        voice(6,2020,786,.84,1.02)
        break
      case 'traffic':
        for(const hz of [362,444])voice('triangle',hz*variation,hz*variation*.98,.23,1.28,.037,0,.52)
        voice(4,1255,693,.65,1.6,.29)
        break
      case 'alarm':
        for(let i=0;i<3;i++){
          tone(830,830,.17,.23,.012,.31*i,.54)
          tone(1245,1245,.064,.23,.012,.31*i,.54)
        }
    }
  }
  update(c){
    const {d,ctx}=this
    const t=ctx.currentTime
    const volume=(layer,level,pan)=>{
      layer.amp.setTargetAtTime(level,t,.085)
      layer.pan.setTargetAtTime(pan,t,.123)
    }
    const ship=(d.horns===2?2.6:d.horns===1?1.85:.98)/(1+((D.supports[1]-c.s)/208)**2)
    volume(this.diesel,ship*(1+.16*Math.sin(17*t)),.75)
    volume(this.hum,ship*.54,.73)
    const close=d.active?1/(1+(d.distanceToCollapse/147)**2):0
    volume(this.rubble,close*(3.1+Math.sin(t*7)),.12*Math.sin(t))
    volume(this.stress,d.active?(.74*Math.exp(-d.time*.39)+close*.95):0,-.23)
    for(const e of this.events)this.position(e,c)
  }
}
