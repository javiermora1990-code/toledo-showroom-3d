// Mesa de planos: rótulo anclado al banco de trabajo, acercamiento y apertura del carrusel.
// Medidas en metros, en los ejes de la nave. El visitante llega por +Z.
const TABLE={x0:-8,x1:-5.6,front:-9.15}, SHEETS={x0:-7.7,x1:-6.05,y:.91,z:-9.47}
// Entre el banco y la pasarela queda un pasillo transitable de z -8,90 a -7,50, es decir,
// de 0,25 a 1,65 m del canto. Sobre la pasarela nunca se está a menos de 2,15 m.
const ENTER={distance:1.25,side:.3,angle:35}, EXIT={distance:1.6,side:.6,angle:50}
const STAND={x:-6.9,z:-8.2}
const THIN=/^(Banco_trabajo|Hoja_plano|Plano|Taller_|Pizarra_|Tubos_carton|Oficina_vidrio|Vinilo|Hojas|Palma_|Helecho_)/

// El tablero de Banco_trabajo ocupa x [-8,-5.6] y termina en y=2.05.
function createSign(T,scene){
 const group=new T.Group()
 group.name='Cartel de planos'
 group.position.set(-6.8,2.29,-9.969)
 scene.add(group)
 const body=new T.Mesh(new T.BoxGeometry(2.4,.32,.05),new T.MeshStandardMaterial({color:0x202126,roughness:.92}))
 group.add(body)
 function plate(w,h,z,width,height,paint,halo=false){
   const canvas=document.createElement('canvas')
   canvas.width=width;canvas.height=height
   paint(canvas.getContext('2d'))
   const map=new T.CanvasTexture(canvas)
   map.colorSpace=T.SRGBColorSpace
   map.anisotropy=4
   const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false})
   if(halo){mat.blending=T.AdditiveBlending;mat.opacity=0}
   const plane=new T.Mesh(new T.PlaneGeometry(w,h),mat)
   plane.position.z=z
   group.add(plane)
   return mat
 }
 plate(2.4,.32,.026,1800,240,c=>{
   c.strokeStyle='#ffcb35';c.lineWidth=8;c.lineJoin='round'
   c.strokeRect(178,53,156,111)
   c.beginPath()
   c.moveTo(238,53);c.lineTo(238,112);c.lineTo(178,112)
   c.moveTo(278,164);c.lineTo(278,119);c.lineTo(334,119)
   c.stroke()
   c.fillStyle='#ffcb35';c.fillRect(410,188,1212,6)
   c.fillStyle='#f6f5ee';c.font='bold 142px Arial, sans-serif'
   c.scale(1212/c.measureText('PLANOS TÉCNICOS').width,1)
   c.fillText('PLANOS TÉCNICOS',410/c.getTransform().a,161)
 })
 // Resplandor sobre la pared, sin sumar una luz dinámica a la nave.
 const glow=plate(2.88,.8,-.022,1152,320,c=>{
   c.shadowColor='#ffd582';c.shadowBlur=38
   c.fillStyle='#ffd582';c.fillRect(96,96,960,128)
 },true)
 return strength=>{
   glow.opacity=.52*strength
   body.material.emissive.setHex(0xffcc75).multiplyScalar(.016*strength)
 }
}

export function createDesk({T,scene,root,cam,walker,plans,hud}){
 const V=T.Vector3,{clamp,damp,degToRad}=T.MathUtils
 const illuminate=createSign(T,scene)
 const label=document.createElement('button')
 label.id='desk'
 label.type='button'
 label.tabIndex=-1
 label.setAttribute('aria-label','Consultar planos')
 label.innerHTML='<i></i><span>Consultar planos</span><kbd>E</kbd>'
 hud.prepend(label)
 const anchor=new V(),point=new V(),toward=new V(),ray=new T.Raycaster(),hit=new V()
 const zone=new T.Box3(new V(-8.05,.05,-10),new V(-5.55,2.46,-9.1))
 const focus=new T.Box3(new V(-8.16,.65,-10),new V(-5.44,2.6,-9.12))
 const gaze=new T.Ray(),center=new V(-6.8,1.65,-9.88)
 let since=null,strength=0
 function updateSign(dt){
   const p=cam.position
   gaze.origin.copy(p)
   cam.getWorldDirection(gaze.direction)
   const looking=p.z>TABLE.front&&p.distanceToSquared(center)<100&&gaze.intersectBox(focus,hit)&&!blocked(p,hit)
   const now=performance.now()
   since=looking?(since??now):null
   const target=looking&&now-since>=1000?1:0
   strength=reduced.matches?target:damp(strength,target,4,dt)
   illuminate(strength)
 }
 const blockers=[]
 root.traverse(o=>{if(o.isMesh&&!THIN.test(o.name)&&!THIN.test(o.parent?.name||''))blockers.push(o)})
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 let near=false,approach=false,saved=null,motion=null,area=null,shown=''
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))

 function blocked(from,to){
   toward.subVectors(to,from)
   const far=toward.length()-.12
   if(far<=0)return false
   ray.set(from,toward.normalize())
   ray.near=.05;ray.far=far
   return ray.intersectObjects(blockers,false).length>0
 }
 // Delante del banco, a un paso, y mirando hacia las hojas. Con margen distinto al salir.
 function inFront(limit){
   const {x,y,z}=cam.position
   if(y>2.3||z<TABLE.front||(walker.walking&&!walker.grounded))return false
   const side=Math.abs(x-clamp(x,TABLE.x0,TABLE.x1))
   if(side>limit.side||Math.hypot(side,z-TABLE.front)>limit.distance||cam.rotation.x>.5)return false
   return Math.abs(heading())<degToRad(limit.angle)
 }
 function heading(){
   const dx=clamp(cam.position.x,SHEETS.x0,SHEETS.x1)-cam.position.x,dz=SHEETS.z-cam.position.z
   return wrap(Math.atan2(-dx,-dz)-cam.rotation.y)
 }
 function measure(){
   const box=s=>hud.querySelector(s).getBoundingClientRect()
   area={top:box('header').bottom+10,bottom:box('footer').top-10}
 }
 addEventListener('resize',()=>{area=null})
 function look(state){
   if(state===shown)return
   shown=state
   label.className=state
   if(state)document.getElementById('hint').hidden=true
   label.tabIndex=state==='near'?0:-1
 }
 // El rótulo solo existe delante de la mesa; de lejos no se muestra nada.
 function place(){
   near=inFront(near?EXIT:ENTER)
   look(near?'near':'')
   if(!near)return
   // Sobre el fondo de la mesa, en el hueco libre bajo el panel, y frente al visitante.
   anchor.set(clamp(cam.position.x,SHEETS.x0,SHEETS.x1),.98,-9.9)
   point.copy(anchor).applyMatrix4(cam.matrixWorldInverse)
   const ahead=point.z<-.1
   point.copy(anchor).project(cam)
   if(!area||area.bottom<area.top)measure()
   let x=(point.x+1)/2*innerWidth,y=(1-point.y)/2*innerHeight
   const w=label.offsetWidth,h=label.offsetHeight
   if(!ahead){x=innerWidth/2;y=area.bottom}
   x=clamp(x-w/2,12,innerWidth-w-12)
   y=clamp(y-h/2,area.top,area.bottom-h)
   label.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
 }

 function start(to,time,done){
   motion={t:0,time,done,last:performance.now(),from:{p:cam.position.clone(),q:cam.quaternion.clone()},to}
 }
 function open(){
   if(!near||saved||motion||plans.active)return false
   approach=false
   walker.cancel()
   look('')
   if(reduced.matches){plans.open('107');return true}
   saved={p:cam.position.clone(),r:cam.rotation.clone(),q:cam.quaternion.clone()}
   hud.inert=true
   const eye=cam.clone()
   eye.position.set(clamp(saved.p.x,-7.25,-6.5),1.5,-8.98)
   eye.lookAt(clamp(saved.p.x,-7.25,-6.5),SHEETS.y,SHEETS.z)
   start({p:eye.position,q:eye.quaternion},1,()=>plans.open('107'))
   return true
 }
 document.addEventListener('planschange',()=>{
   if(plans.active||!saved)return
   start(saved,.8,()=>{
     cam.position.copy(saved.p)
     cam.rotation.copy(saved.r)
     saved=null
     hud.inert=false
   })
 })
 // Devuelve true mientras la cámara la lleva la mesa.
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
     const left=Math.hypot(cam.position.x-STAND.x,cam.position.z-STAND.z)
     if(left<2.2||!walker.moving){
       const turn=heading()
       cam.rotation.y+=turn*(1-Math.exp(-4.5*dt))
       cam.rotation.x=damp(cam.rotation.x,-.2,4.5,dt)
       if(!walker.moving&&Math.abs(turn)<.01)approach=false
     }
   }
   cam.updateMatrixWorld()
   updateSign(dt)
   place()
 }
 // Tocar la mesa: de cerca abre los planos; de lejos lleva al visitante hasta ella.
 function tap(x,y){
   cam.updateMatrixWorld()
   ray.setFromCamera({x,y},cam)
   if(!ray.ray.intersectBox(zone,hit)||blocked(cam.position,hit))return false
   if(near)return open()
   if(!walker.go(STAND.x,STAND.z))return false
   approach=true
   return true
 }
 label.onclick=open
 return {move,update,tap,open,blocked,cancel(){approach=false},get busy(){return !!motion||!!saved}}
}
