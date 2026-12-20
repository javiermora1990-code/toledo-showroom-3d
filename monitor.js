import * as T from 'three'

const {clamp,damp,degToRad}=T.MathUtils, V=T.Vector3
const ENTER={distance:2,side:1.35,angle:35}, EXIT={distance:2.3,side:1.6,angle:50}

export function createMonitor({geometry,scene,cam,walker,hud,blocked,open:openManual}){
 const pos=geometry.attributes.position,uv=geometry.attributes.uv
 geometry.computeBoundingBox()
 const bounds=geometry.boundingBox,extent=bounds.getSize(new V())
 for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)-bounds.min.x)/extent.x,(pos.getY(i)-bounds.min.y)/extent.y)
 const center=bounds.getCenter(new V()),normal=new V(0,extent.z,extent.y).normalize()
 const screen=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x101419,toneMapped:false}))
 scene.add(screen)
 const current={screen,center,size:extent,normal,zone:bounds.clone().expandByScalar(.04),stand:{x:center.x,z:center.z+1.65}}
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const video=document.createElement('video')
 Object.assign(video,{muted:true,loop:true,playsInline:true,preload:'auto',src:'./montaje.mp4'})
 video.setAttribute('playsinline','')
 const picture=new T.VideoTexture(video)
 picture.colorSpace=T.SRGBColorSpace
 const dark=new T.Color(0x101419),white=new T.Color(0xffffff)
 function power(on){
   const mat=current.screen.material
   if(!!mat.map===on)return
   mat.map=on?picture:null;mat.color.copy(on?white:dark);mat.needsUpdate=true
 }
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
 label.setAttribute('aria-label','Ver ensamble')
 label.innerHTML='<i></i><span>VER ENSAMBLE</span><kbd>E</kbd>'
 label.querySelector('i').style.cssText='width:12px;height:14px;clip-path:polygon(0 0,100% 50%,0 100%)'
 hud.prepend(label)

 const point=new V(),ray=new T.Raycaster(),hit=new V()
 let near=false,approach=false,saved=null,motion=null
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
 function heading(){
   const {center}=current
   return wrap(Math.atan2(cam.position.x-center.x,cam.position.z-center.z)-cam.rotation.y)
 }
 function inFront({distance,side,angle}){
   const {center}=current,{x,z}=cam.position
   if(z<center.z+.25||(walker.walking&&!walker.upstairs))return false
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
 // La etiqueta queda bajo la pantalla y no tapa el montaje.
 function place(){
   look(awake&&clear&&inFront(near?EXIT:ENTER))
   if(!near)return
   const {center,size}=current
   point.copy(center);point.y-=size.y*.5+.03;point.project(cam)
   const w=label.offsetWidth,h=label.offsetHeight
   const x=clamp((point.x+1)/2*innerWidth-w/2,12,innerWidth-w-12)
   const y=clamp((1-point.y)/2*innerHeight,76,Math.max(76,innerHeight-100-h))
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
   const {size,center,normal}=current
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
 let awake=false,clear=false,started=0,lastSeen=0,nextCheck=0
 function update(dt){
   const {center,stand}=current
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
   const now=performance.now(),distance=center.distanceTo(cam.position)
   point.copy(center);point.y+=.1;point.project(cam)
   const radius=awake ? .68 : .39
   const facing=cam.position.y>4.5&&distance<7&&cam.position.z>center.z+.18&&point.z<1&&point.z>-1&&
     Math.abs(point.x)<radius&&Math.abs(point.y)<radius+.15
   if(!facing)clear=false
   else if(now>=nextCheck){
     nextCheck=now+165
     clear=!blocked(cam.position,center)
   }
   if(clear){
     if(!started)started=now
     lastSeen=now
     if(now-started>=1000)awake=true
   }else{
     started=0
     if(now-lastSeen>750)awake=false
   }
   power(awake);play(awake)
   place()
 }
 // Tocar la pantalla: de cerca abre el manual; de lejos lleva al visitante hasta ella.
 function tap(x,y){
   cam.updateMatrixWorld()
   const {center,stand,zone}=current
   ray.setFromCamera({x,y},cam)
   if(cam.position.y<=4.5||cam.position.z<center.z||!ray.ray.intersectBox(zone,hit)||blocked(cam.position,hit))return false
   if(near)return open()
   if(!walker.go(stand.x,stand.z,true))return false
   approach=true
   return true
 }
 label.onclick=open
 return {move,update,tap,open,cancel(){approach=false},get busy(){return !!motion||!!saved}}
}

