import * as T from 'three'
import {MapaColisiones} from './colisiones.js'

const V=T.Vector3, clamp=T.MathUtils.clamp
const lower='ground', upper='mezzanine', eye=1.62
const ease=t=>T.MathUtils.smoothstep(t,0,1)

// Las piezas llegan transformadas al espacio de la nave antes de agrupar por acabado.
export function officeDoor(scene){
 const door=new T.Group()
 door.name='Puerta corredera'
 scene.add(door)
 function movable(g,m){
   const part=new T.Mesh(g,m)
   part.receiveShadow=false
   door.add(part)
 }
 function separate(o,g,m){
   if(o.name==='Oficina_puerta'){movable(g,m);return true}
   if(o.name==='Vinilo_O'){
     const p=g.attributes.position,uv=g.attributes.uv
     g.computeBoundingBox()
     const {min,max}=g.boundingBox
     const strip=(start,end)=>{
       const piece=g.clone(),v=piece.attributes.position,u=piece.attributes.uv
       for(let i=0;i<v.count;i++){
         const z=p.getZ(i)<-5?start:end
         let j=0
         for(let k=0;k<v.count;k++)if(Math.abs(p.getY(k)-p.getY(i))<.01&&Math.abs(p.getZ(k)-p.getZ(i))>1)j=k
         const t=(z-p.getZ(i))/(p.getZ(j)-p.getZ(i))
         v.setZ(i,z);u.setXY(i,T.MathUtils.lerp(uv.getX(i),uv.getX(j),t),T.MathUtils.lerp(uv.getY(i),uv.getY(j),t))
       }
       piece.computeBoundingBox();piece.computeBoundingSphere()
       return piece
     }
     movable(strip(-4.44,-3.56),m)
     const fixed=new T.Group()
     for(const part of [strip(min.z,-4.44),strip(-3.56,max.z)])fixed.add(new T.Mesh(part,m))
     scene.add(fixed)
     return true
   }
   if(o.name.startsWith('Oficina_perfiles')){
     const p=g.attributes.position,idx=g.index.array,handle=[],frame=[]
     const inside=i=>p.getX(i)>2.41&&p.getX(i)<2.48&&p.getZ(i)>-4.36&&p.getZ(i)<-4.28&&p.getY(i)>5.39&&p.getY(i)<6.21
     for(let i=0;i<idx.length;i+=3){
       const a=idx[i],b=idx[i+1],c=idx[i+2]
       if(inside(a)&&inside(b)&&inside(c))handle.push(a,c,b)
       else frame.push(a,b,c)
     }
     if(handle.length){
       const piece=g.clone()
       piece.setIndex(handle);g.setIndex(frame)
       // Tirador en el borde de cierre, como en la puerta del primer visor.
       piece.scale(1,1,-1);piece.translate(0,0,-8)
       movable(piece,m)
     }
   }
   return false
 }
 let opening=0
 function update(dt,x,y,z,snap=false){
   const near=Math.abs(y-6.1)<1.55&&Math.hypot(x-2.5,z+4)<1.8
   opening=snap?Number(near):clamp(opening+(near?1:-1)*dt*1.65,0,1)
   door.position.set(-.075*ease(opening/.2),0,-.91*ease((opening-.2)/.8))
 }
 return {separate,update,get open(){return opening>.82}}
}

export function createWalker(root,cam,door){
 const map=new MapaColisiones().construir(root)
 const stairs=root.getObjectByName('Escalera_12mas9')
 const steps=[]
 stairs.traverse(o=>{
   if(!/^Peldano_\d\d/.test(o.name))return
   const box=new T.Box3().setFromObject(o,true),c=box.getCenter(new V())
   steps.push({x:c.x,y:box.max.y,z:c.z})
 })
 steps.sort((a,b)=>a.x-b.x)
 if(steps.length!==21)throw Error('No se han identificado los 21 peldaños')
 const axis=steps[0].z, foot=steps[0].x-.59, landing=steps[20].x+.51
 const profile=[{x:foot,y:0},{x:steps[0].x-.22,y:0},...steps,{x:landing,y:map.cota}]
 function stairHeight(x){
   for(let i=1;i<profile.length;i++){
     const a=profile[i-1],b=profile[i]
     if(x<=b.x)return T.MathUtils.lerp(a.y,b.y,clamp((x-a.x)/(b.x-a.x),0,1))
   }
   return map.cota
 }
 const p=new V(),ray=new T.Raycaster(),plane=new T.Plane(new V(0,1,0)),target=new V()
 let level=lower,climbing=false,route=[],held=0,drive=0,walk=true
 let guided=false
 function look(){guided=false}
 function cancel(){route=[];held=drive=0}
 function place(x,z,floor){
   const valid=map.lugarLibre(floor,x,z)
   if(!valid)return false
   cancel();level=floor;climbing=false
   p.set(valid.x,map.altura(level,valid.x,valid.z),valid.z)
   cam.position.set(p.x,p.y+eye,p.z)
   door.update(0,cam.position.x,cam.position.y,cam.position.z,true)
   return true
 }
 function preset(i){
   guided=i===1||i===3
   if(!walk)return
   const pos=[[-9.2,2.2],[-5.9,axis],[-4.12,-6.8],[1.38,axis],[4.15,-4.05],[-6.8,-7.98],[4.1,-5.55]][i]
   place(...pos,i===3||i===4||i===6?upper:lower)
   if(i===1)cam.lookAt(steps[0].x,1.08,axis+.19)
   if(i===2)cam.lookAt(-7.3,.51,-7.03)
   if(i===3)cam.lookAt(-3.8,1.3,axis)
   if(i===4)cam.lookAt(7.8,5.6,-7.2)
   if(i===6)cam.lookAt(4.1,5.61,-7.2)
   if(i===5)cam.lookAt(-6.8,cam.position.y+.06,-9.47)
 }
 function toggle(){
   guided=false
   walk=!walk
   cancel()
   if(!walk)return
   const {x,y,z}=cam.position
   if(Math.abs(z-axis)<.5&&x>foot&&x<landing&&Math.abs(y-eye-stairHeight(x))<1.1){
     climbing=true;p.set(x,stairHeight(x),axis);cam.position.set(x,p.y+eye,axis)
     return
   }
   if(!place(x,z,y>map.cota+.15?upper:lower))preset(0)
 }
 function tap(x,y){
   if(!walk||climbing)return
   cam.updateMatrixWorld()
   ray.setFromCamera({x,y},cam)
   if(ray.ray.direction.y>-.025)return
   plane.constant=level===upper?-map.cota:0
   if(ray.ray.intersectPlane(plane,target))route=map.camino(level,p,target)
 }
 function go(x,z,upstairs=false){
   if(!walk||climbing||level!==(upstairs?upper:lower))return false
   guided=false
   route=map.camino(level,p,{x,z})
   return route.length>0
 }
 function step(dt,right,forward){
   if(!walk){door.update(dt,cam.position.x,cam.position.y,cam.position.z);return}
   door.update(dt,p.x,p.y+eye,p.z)
   let mag=Math.hypot(right,forward)
   if(mag<.09){right=forward=mag=0;held=drive=0}
   if(mag)route.length=0
   const yaw=cam.rotation.y,s=Math.sin(yaw),c=Math.cos(yaw)
   let dx=right*c-forward*s,dz=-right*s-forward*c
   if(mag>1){dx/=mag;dz/=mag;mag=1}
   let distance=2.25*dt
   if(route.length){
     const q=route[0],d=Math.hypot(q.x-p.x,q.z-p.z)
     if(d<.015)route.shift()
     else{dx=(q.x-p.x)/d;dz=(q.z-p.z)/d;distance=Math.min(d,distance)}
   }
   if(!climbing&&mag&&Math.abs(p.z-axis)<.49){
     const enter=level===lower&&dx>.22&&p.x<=foot+.16&&p.x+dx*distance>=foot
     const descend=level===upper&&dx<-.22&&p.x>=landing-.12&&p.x+dx*distance<=landing+.035
     if(enter||descend){climbing=true;held=0}
   }
   if(climbing){
     // Mantener el sentido al mirar a los lados. Soltar para parar o invertir para retroceder.
     const key=Math.abs(forward)>.25?Math.sign(forward):2*Math.sign(right)
     if(key!==held){
       held=key
       drive=Math.abs(dx)>.16?Math.sign(dx):Math.sign(forward)
     }
     p.x=clamp(p.x+drive*mag*dt*.88,foot,landing)
     if(guided){
       const up=cam.rotation.y<0
       const pitch=up ? .50-.62*ease((p.x+.85)/1.92):-.76+.64*ease((-p.x-2.8)/1.42)
       cam.rotation.x=T.MathUtils.damp(cam.rotation.x,pitch,8,dt)
     }
     p.z=T.MathUtils.damp(p.z,axis,10,dt)
     p.y=stairHeight(p.x)
     if((drive<0&&p.x<=foot)||(drive>0&&p.x>=landing)){
       level=drive>0?upper:lower
       p.z=axis;climbing=false;held=drive=0
     }
   }else if(dx||dz){
     const count=Math.ceil(distance/.04)
     for(let i=0;i<count;i++){
       let x=p.x+dx*distance/count,z=p.z+dz*distance/count
       if(level===upper){
         const passage=Math.abs(p.x-2.5)<.63&&Math.abs(p.z+4)<.31
         if(passage&&Math.abs(dx)>.15&&Math.abs(dz)<.5)z=T.MathUtils.damp(p.z,-4,14,dt/count)
         if(!door.open&&Math.abs(x-2.5)<.35&&Math.abs(z+4)<.65)x=p.x
       }
       if(!map.mover(level,p,x,z)&&route.length&&(level===lower||door.open)){
         route=[]
         break
       }
     }
     p.y=map.altura(level,p.x,p.z)
   }
   cam.position.set(p.x,T.MathUtils.damp(cam.position.y,p.y+eye,18,dt),p.z)
 }
 return {step,preset,toggle,tap,go,cancel,look,get upstairs(){return level===upper&&!climbing},get grounded(){return level===lower&&!climbing},get walking(){return walk},get moving(){return route.length>0}}
}


