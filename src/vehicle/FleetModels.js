import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { lettering } from '../city/Materials.js'

// Blender kit, metres, right handed with local -Z forward.
export const models={
 sedan:[2.32,.96,1.46,1.43,.346],hatch:[1.99,.91,1.49,1.26,.33],
 suv:[2.45,1,1.79,1.48,.381],van:[2.56,1.04,2.46,1.57,.397],
 truck:[2.48,1.19,3.13,1.53,.47],bus:[4.6,1.18,3.21,2.92,.46],
 police:[2.41,.99,1.48,1.47,.36],interceptor:[2.42,.99,1.36,1.51,.35],
 patrolSUV:[2.48,1,1.79,1.49,.39]
}
const white=0xffffff
function dent(body,l,front){
  const g=body.clone(),a=g.attributes.position
  const sign=front?-1:1
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
    const k=T.MathUtils.smoothstep(z*sign,l-1.19,l)
    a.setXYZ(i,x*(1-.086*k),y+k*(.079+.12*Math.sin(z*18+4*x)),z-sign*k*(.36+.12*x))
  }
  g.computeVertexNormals()
  return g
}
export class FleetModels {
  pools={}
  local=new T.Object3D()
  color=new T.Color()
  constructor(parent,kit,names=Object.keys(models)){
    const coat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.275,metalness:.49,clearcoat:.87,clearcoatRoughness:.19,side:T.DoubleSide})
    const glass=new T.MeshStandardMaterial({vertexColors:true,color:0x67889d,metalness:.44,roughness:.15,transparent:true,opacity:.81,depthWrite:false,side:T.DoubleSide})
    const trim=new T.MeshStandardMaterial({vertexColors:true,metalness:.38,roughness:.39,side:T.DoubleSide})
    const rubber=new T.MeshStandardMaterial({vertexColors:true,roughness:.91})
    const add=(key,g,m,n=24)=>{
      const b=this.pools[key]=new Pool(parent,g,m,n)
      b.castShadow=m===coat||m===rubber
      b.receiveShadow=true
    }
    for(const name of names){
      const base=kit.model[name]
      add(name,base,coat)
      for(const part of ['Glass','Trim','Detail','Mirrors','Bumpers','Far'])
        add(name+part,kit.model[name+part],part==='Glass'?glass:trim)
      if(names.length>2)for(const end of ['front','rear'])
        add(name+end,dent(base,models[name][0],end==='front'),coat,10)
    }
    for(const key of ['rubber','alloy','wheel'])add(key,kit.model[key],key==='rubber'?rubber:trim,160)
    add('shield',new T.PlaneGeometry(),lettering('POLICE','#0d223b','#fff7da'),40)
    this.batches=Object.values(this.pools)
  }
  begin(){for(const b of this.batches)b.count=0}
  end(){for(const b of this.batches)b.flush()}
  part(key,x=0,y=0,z=0,tint=white,size=1,yaw=0,pitch=0){
    const pool=this.pools[key],o=this.local
    if(pool.count===pool.instanceMatrix.count)return
    o.position.set(x,y,z)
    o.rotation.set(pitch,yaw,0,'YXZ')
    o.scale.setScalar(size)
    if(key==='shield')o.scale.set(1.52,.354,1)
    o.updateMatrix()
    pool.setMatrixAt(pool.count,o.matrix.premultiply(this.pose))
    pool.setColorAt(pool.count++,this.color.set(tint))
  }
  draw(pose,v,name,col,cam,force=false){
    this.pose=pose.matrix
    const [l,w,h,ax,r]=models[name]
    const distance=Math.max(.1,pose.position.distanceTo(cam.position))
    const size=l*cam.projectionMatrix.elements[5]/distance
    const level=v.lod=force||size>(v.lod===2?.084:.113)?2:size>(v.lod===1?.018:.025)?1:0
    if(!level){this.part(name+'Far',0,0,0,col);return}
    const damaged=v.damage>.55&&v.crush&&this.pools[name+v.crush]
    this.part(damaged?name+v.crush:name,0,0,0,col)
    this.part(name+'Glass')
    this.part(name+'Trim')
    if(level===2){
      this.part(name+'Detail')
      if(!damaged)this.part(name+'Mirrors',0,0,0,col)
    }
    if(!damaged)this.part(name+'Bumpers',0,0,0,col)
    for(const side of [-1,1]){
      if(v.police)this.part('shield',side*(w+.026),.605,0,white,1,side*Math.PI/2)
      for(const end of [-1,1]){
        const steer=end<0?-(v.steer||0):0
        const drop=v.lift>.08?-.086:Math.min(.087,Math.max(-.087,
          (v.compression||0)-side*(v.roll||0)*w+end*(v.pitch||0)*ax))
        const x=side*(w-.106),z=end*ax
        this.part(level===2?'rubber':'wheel',x,r+drop,z,white,r/.35,steer,-(v.spin||0))
        if(level===2)this.part('alloy',x,r+drop,z,white,r/.35,steer,-(v.spin||0))
      }
    }
  }
}
