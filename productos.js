import * as T from 'three'

// Metros desde la cámara a las piezas. El margen al salir evita parpadeos.
const ENTER=2, EXIT=2.3, MARK=3
const V=T.Vector3

function prepare(object,button){
 if(button.dataset.inspect==='escalera'){
   let first
   object.traverse(o=>{
     if(!/^Peldano_\d\d/.test(o.name))return
     const box=new T.Box3().setFromObject(o,true)
     if(!first||box.max.y<first.max.y)first=box
   })
   // Un único punto en el arranque, junto al montante derecho.
   const base=first.getCenter(new V())
   const fixed=new V(first.min.x-.04,first.max.y+.64,first.max.z+.09)
   return {object,button,base,fixed,near:false,anchor:null,state:null}
 }
 // Entrada desde el pasillo de la escalera, junto al poste derecho.
 const base=object.getObjectByName('Lateral_poste_R_02').getWorldPosition(new V())
 const fixed=base.clone().add(new V(.04,.94,-.04))
 return {object,button,base,fixed,near:false,anchor:null,state:null}
}

export function createProducts({cam,root,productSource,walker}){
 const style=document.createElement('style')
 style.textContent=`
 #products[aria-label]{inset:auto 0 0 auto;width:0;height:0;pointer-events:none}
 #products button[data-inspect]{
   position:fixed;transform:translate(-50%,-50%);white-space:nowrap;
   visibility:hidden;opacity:0;pointer-events:none;
   transition:opacity .2s,visibility 0s .2s
 }
 #products button[data-state]{opacity:1;visibility:visible;transition-delay:0s}
 #products button[data-state=near]{pointer-events:auto}
 #products button.is-mark{
   min-height:0;width:12px;height:12px;padding:0;border-radius:50%;
   border:2px solid #342a16;background:#ffca32;box-shadow:0 0 0 3px #ffffff80
 }
 #products button.is-mark>*{display:none}
 #products button.is-mark[data-inspect]{
   justify-content:center;width:36px;height:36px;background:#101b28ec;color:#ffce49;
   font-size:12px;border:1px solid #ffce4999;box-shadow:0 2px 6px #0002
 }
 #products button.is-mark[data-inspect]::after{content:"360°"}
 @media(prefers-reduced-motion:reduce){#products button[data-inspect]{transition:none}}
 `
 document.head.append(style)
 productSource.updateMatrixWorld(true)
 const items=[]
 for(const button of document.querySelectorAll('#products [data-inspect]')){
   const name=button.dataset.inspect==='escalera'?'Escalera_12mas9':'Pasarela_9'
   const object=productSource.getObjectByName(name)
   button.inert=true
   if(object)items.push(prepare(object,button))
 }
 const obstacles=[]
 root.traverse(o=>{if(o.isMesh&&!o.material.transparent)obstacles.push(o)})
 const ray=new T.Raycaster(),p=new V(),dir=new V(),eye=cam.position
 function visible(point,item){
   dir.subVectors(point,eye)
   ray.far=dir.length()-.05
   ray.near=.04
   ray.set(eye,dir.normalize())
   if(ray.intersectObjects(obstacles,false).length)return false
   return !items.some(o=>o!==item&&ray.intersectObject(o.object,true).length)
 }
 function findAnchor(item){
   const {base,fixed}=item
   const distance=Math.hypot(eye.x-base.x,eye.z-base.z)
   p.copy(fixed).project(cam)
   const aim=Math.hypot(p.x,p.y)
   const crossed=item.button.dataset.inspect==='escalera'?eye.x>=base.x:eye.x<=base.x
   if(distance>MARK||crossed||eye.y>2.2||eye.y<.3||
      (walker.walking&&!walker.grounded)||Math.abs(p.z)>1||
      Math.abs(p.x)>1||Math.abs(p.y)>1||!visible(fixed,item)){
     item.near=false
     return null
   }
   item.near=distance<(item.near?EXIT:ENTER)&&aim<(item.near ? .68 : .48)
   return fixed
 }
 let elapsed=1
 return function updateProducts(dt,busy){
   elapsed+=dt
   cam.updateMatrixWorld()
   const refresh=elapsed>=.08
   if(refresh)elapsed=0
   for(const item of items){
     if(busy)item.anchor=null
     else if(refresh)item.anchor=findAnchor(item)
     let state=''
     if(item.anchor){
       p.copy(item.anchor).project(cam)
       if(Math.abs(p.z)<=1&&Math.abs(p.x)<1&&Math.abs(p.y)<1){
         const x=(1+p.x)*innerWidth/2
         const y=(1-p.y)*innerHeight/2
         item.button.style.left=Math.round(x)+'px'
         item.button.style.top=Math.round(y)+'px'
         state=item.near?'near':'mark'
         if(x<22||x>innerWidth-22||y<70||y>innerHeight-80)state=''
       }
     }
     if(state===item.state)continue
     item.state=state
     item.button.inert=state!=='near'
     if(state){
       item.button.classList.toggle('is-mark',state==='mark')
       item.button.dataset.state=state
     }
     else delete item.button.dataset.state
   }
 }
}

