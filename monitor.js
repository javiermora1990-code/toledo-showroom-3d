import * as T from 'three'

// Ordenador del taller: la pantalla reproduce el montaje en bucle y, de cerca,
// da paso al manual. Medidas en metros, en los ejes de la nave; mira hacia +Z.
const {clamp,damp,degToRad}=T.MathUtils, V=T.Vector3
const ENTER={distance:1.9,side:.8,angle:35}, EXIT={distance:2.3,side:1.1,angle:50}
const DESK=-3.2, WATCH=16

export function createMonitor({geometry,scene,cam,walker,hud,blocked,open:openManual}){
 geometry.computeBoundingBox()
 const box=geometry.boundingBox,center=box.getCenter(new V()),size=box.getSize(new V())
 const pos=geometry.attributes.position,uv=geometry.attributes.uv
 for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)-box.min.x)/size.x,(pos.getY(i)-box.min.y)/size.y)
 const normal=new V(0,size.z,size.y).normalize(), stand={x:center.x,z:DESK+.65}

 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const video=document.createElement('video')
 Object.assign(video,{muted:true,loop:true,playsInline:true,preload:'auto',src:'./montaje.mp4'})
 video.setAttribute('playsinline','')
 const picture=new T.VideoTexture(video)
 picture.colorSpace=T.SRGBColorSpace
 const screen=new T.Mesh(geometry,new T.MeshBasicMaterial({map:picture,toneMapped:false}))
 screen.matrixAutoUpdate=false
 scene.add(screen)
 // Sin animaciones, la pantalla muestra la escalera ya montada.
 if(reduced.matches)video.addEventListener('loadedmetadata',()=>{video.currentTime=video.duration-1.5},{once:true})
 let wanted=false
 const start=()=>{if(wanted&&video.paused)video.play().catch(()=>{})}
 function play(on){
   on=on&&!reduced.matches
   if(on===wanted)return
   wanted=on
   on?start():video.pause()
 }
 // Algunos móviles solo permiten reproducir después de un toque.
 addEventListener('pointerup',start)

 const label=document.createElement('button')
 label.id='build'
 label.type='button'
 label.tabIndex=-1
 label.setAttribute('aria-label','Ver el montaje')
 label.innerHTML='<i></i><span>VER MONTAJE</span><kbd>E</kbd>'
 hud.prepend(label)

 const point=new V(),ray=new T.Raycaster(),hit=new V(),zone=box.clone().expandByScalar(.04)
 let near=false,approach=false,saved=null,motion=null
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
 const heading=()=>wrap(Math.atan2(cam.position.x-center.x,cam.position.z-center.z)-cam.rotation.y)
 function inFront({distance,side,angle}){
   const {x,y,z}=cam.position
   if(y>2.3||z<DESK||(walker.walking&&!walker.grounded))return false
   const dx=Math.abs(x-center.x)
   return dx<side&&Math.hypot(dx,z-center.z)<distance&&Math.abs(heading())<degToRad(angle)
 }
 function look(on){
   if(on===near)return
   near=on
   label.className=on?'near':''
   label.tabIndex=on?0:-1
   if(on)document.getElementById('hint').hidden=true
 }
 // Encima del monitor, para no tapar la animación.
 function place(){
   look(inFront(near?EXIT:ENTER))
   if(!near)return
   point.set(center.x,box.max.y+.12,center.z).project(cam)
   const w=label.offsetWidth,h=label.offsetHeight
   const x=clamp((point.x+1)/2*innerWidth-w/2,12,innerWidth-w-12)
   const y=clamp((1-point.y)/2*innerHeight-h,76,Math.max(76,innerHeight*.58-h))
   label.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
 }

 function fly(to,time,done){
   motion={t:0,time,done,last:performance.now(),from:{p:cam.position.clone(),q:cam.quaternion.clone()},to}
 }
 // La cámara entra en la pantalla y el manual continúa donde estaba el vídeo.
 function open(){
   if(!near||saved||motion)return false
   approach=false
   walker.cancel()
   look(false)
   if(reduced.matches){openManual(label);return true}
   saved={p:cam.position.clone(),r:cam.rotation.clone(),q:cam.quaternion.clone()}
   hud.inert=true
   const eye=cam.clone(),tan=Math.tan(cam.fov*Math.PI/360)
   const gap=Math.max(size.x/2/(tan*cam.aspect),Math.hypot(size.y,size.z)/2/tan)
   eye.position.copy(center).addScaledVector(normal,gap)
   eye.lookAt(center)
   fly({p:eye.position,q:eye.quaternion},.9,()=>openManual(label))
   return true
 }
 document.addEventListener('inspectionchange',()=>{
   play(false)
   if(!saved||motion||!document.getElementById('manual')?.hidden)return
   fly(saved,.8,()=>{
     cam.position.copy(saved.p)
     cam.rotation.copy(saved.r)
     saved=null
     hud.inert=false
   })
 })
 document.addEventListener('planschange',()=>play(false))
 // Devuelve true mientras la cámara la lleva el monitor.
 function move(){
   if(!motion)return false
   const m=motion,now=performance.now()
   m.t=Math.min(1,m.t+Math.min(.12,(now-m.last)/1000)/m.time)
   m.last=now
   const k=m.t*m.t*m.t*(m.t*(m.t*6-15)+10)
   cam.position.lerpVectors(m.from.p,m.to.p,k)
   cam.quaternion.slerpQuaternions(m.from.q,m.to.q,k)
   if(m.t===1){motion=null;m.done()}
   return true
 }
 function update(dt){
   if(approach){
     const left=Math.hypot(cam.position.x-stand.x,cam.position.z-stand.z)
     if(left<2.2||!walker.moving){
       const turn=heading()
       cam.rotation.y+=turn*(1-Math.exp(-4.5*dt))
       cam.rotation.x=damp(cam.rotation.x,-.2,4.5,dt)
       if(!walker.moving&&Math.abs(turn)<.01)approach=false
     }
   }
   cam.updateMatrixWorld()
   // Solo se reproduce cuando la pantalla puede verse: por delante y desde la planta baja.
   play(cam.position.z>center.z&&cam.position.y<4.4&&cam.position.distanceTo(center)<WATCH)
   place()
 }
 // Tocar la pantalla: de cerca abre el manual; de lejos lleva al visitante hasta ella.
 function tap(x,y){
   cam.updateMatrixWorld()
   ray.setFromCamera({x,y},cam)
   if(cam.position.z<center.z||!ray.ray.intersectBox(zone,hit)||blocked(cam.position,hit))return false
   if(near)return open()
   if(!walker.go(stand.x,stand.z))return false
   approach=true
   return true
 }
 label.onclick=open
 return {move,update,tap,open,cancel(){approach=false},get busy(){return !!motion||!!saved}}
}
