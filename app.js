import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas'),V=T.Vector3
async function start(){
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,.04,90)
const sun=new T.DirectionalLight(),sky=new T.HemisphereLight(0xdce9ff,0xd7bba2)
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.shadowMap.autoUpdate=false
scene.add(sun,sky,sun.target)
sun.target.position.set(0,1,-1)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14,near:.5,far:65})
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.normalBias=.018
sun.shadow.bias=-.00015
const pm=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
scene.environment=pm.fromScene(room,.05).texture
room.dispose();pm.dispose()
const bulbs=[[3,3.8,-5],[6,7.8,-6],[-2,5,-1]].map(([x,y,z])=>{
 const l=new T.PointLight(0xffe6c6,10,9,2);l.position.set(x,y,z);scene.add(l);return l
})
const lite=new URLSearchParams(location.search).has('lite')
let quality=1,scale=1
const maxShadow=Math.min(renderer.capabilities.maxTextureSize,renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE))
function resolution(){
 const ratio=quality===2?devicePixelRatio:Math.min(devicePixelRatio*(quality===0 ? .7:1),Math.sqrt((quality===0?420000:950000)/(innerWidth*innerHeight)))
 renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio*(quality===1?scale:1))
}
function size(){
 const a=innerWidth/innerHeight
 cam.aspect=a;cam.fov=T.MathUtils.clamp(2*Math.atan(.75/Math.max(.92,a))*180/Math.PI,45,79)
 cam.updateProjectionMatrix()
 scale=1
 resolution()
 const w=[1024,2048, Math.min(4096,maxShadow)][quality]
 if(sun.shadow.mapSize.x!==w){sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapSize.set(w,w);renderer.shadowMap.needsUpdate=true}
 $('quality').textContent=['Fluido','Equilibrado','Original'][quality]
}
onresize=size;size()
$('quality').onclick=()=>{quality=(quality+2)%3;size()}
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$('full').hidden=true}}
if(!document.fullscreenEnabled)$('full').hidden=true
const tex=new T.TextureLoader()
const files=lite?['hormigon.webp','marcas.webp','relieve.webp','chapa.webp']:[
 'smooth_concrete_floor_diff_2k.jpg','suelo_lineas_juntas_mascara.png','smooth_concrete_floor_nor_gl_2k.jpg',
 'peldano_chapa_normal.png','peldano_chapa_ao.png','smooth_concrete_floor_rough_2k.jpg',
 'concrete_floor_worn_001_diff_2k.jpg','blue_metal_plate_rough_2k.jpg']
const [model,floor,mask,norm,step,ao,rough,worn,zinc]=await Promise.all([
 new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(lite?'nave.glb':'original.glb',e=>{$('loading').textContent='Cargando nave · '+Math.min(100,Math.round(100*e.loaded/(e.total||(lite?3168896:23452016))))+' %'}),
 ...files.map(n=>tex.loadAsync(n))])
floor.colorSpace=T.SRGBColorSpace
step.flipY=false
const aniso=Math.min(renderer.capabilities.getMaxAnisotropy(),8)
if(!lite){
 ao.flipY=false
 worn.colorSpace=T.SRGBColorSpace
 zinc.wrapS=zinc.wrapT=worn.wrapS=worn.wrapT=T.RepeatWrapping
}
for(const t of [floor,norm,rough].filter(Boolean)){
 t.wrapS=t.wrapT=T.RepeatWrapping
 t.repeat.set(8.4,5.6);t.offset.set(-4.2,-2.8)
 t.anisotropy=aniso
}
mask.anisotropy=aniso
const root=model.scene,groups=new Map(),leds=[]
root.updateMatrixWorld(true)
root.traverse(o=>{
 if(!o.isMesh)return
 const m=o.material,n=m.name,g=o.geometry
 if(!groups.has(m))groups.set(m,[])
 const gg=new T.BufferGeometry(),p=g.attributes.position
 for(const key of ['position','normal','uv']){
   const attr=g.attributes[key],k=key==='uv'?2:3
   const dest=new T.BufferAttribute(new Float32Array(p.count*k),k)
   if(attr)for(let i=0;i<p.count;i++){
     if(k===2)dest.setXY(i,attr.getX(i),attr.getY(i))
     else dest.setXYZ(i,attr.getX(i),attr.getY(i),attr.getZ(i))
   }
   gg.setAttribute(key,dest)
 }
 gg.setIndex(g.index?g.index.clone():new T.BufferAttribute(Uint32Array.from({length:p.count},(_,i)=>i),1))
 if(o.matrixWorld.determinant()<0){const idx=gg.index.array;for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]]}
 gg.applyMatrix4(o.matrixWorld)
 if(!g.attributes.normal)gg.computeVertexNormals()
 if((/Galvanizado/.test(n)&&!lite)||n==='Panel_sandwich_blanco'){
   const v=gg.attributes.position,u=gg.attributes.uv,nor=gg.attributes.normal
   for(let i=0;i<v.count;i++){
     const x=v.getX(i),y=v.getY(i),z=v.getZ(i),nx=Math.abs(nor.getX(i)),ny=Math.abs(nor.getY(i)),nz=Math.abs(nor.getZ(i))
     const k=n==='Panel_sandwich_blanco'?1:1.8
     u.setXY(i,(nx>nz&&nx>ny?z:x)*k,(ny>nx&&ny>nz?z:y)*k)
   }
 }
 if(n==='Hormigon_pulido'){
   const v=gg.attributes.position
   for(let i=0;i<v.count;i++)gg.attributes.uv.setXY(i,v.getX(i)/30+.5,.5-v.getZ(i)/20)
 }
 groups.get(m).push(gg)
})
// Los acabados sólidos comparten programa. Sus valores PBR se interpolan por pieza.
const batches=new Map()
const paint=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
paint.onBeforeCompile=shader=>{
 shader.vertexShader='attribute vec2 finish; varying vec2 vFinish;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFinish=finish;')
 shader.fragmentShader='varying vec2 vFinish;\n'+shader.fragmentShader
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=vFinish.x;')
   .replace('#include <metalnessmap_fragment>','float metalnessFactor=vFinish.y;')
}
function addStatic(parts,material,cast=true,receive=true){
 const geometry=parts.length===1?parts[0]:mergeGeometries(parts)
 const mesh=new T.Mesh(geometry,material)
 mesh.castShadow=cast
 mesh.receiveShadow=receive
 mesh.matrixAutoUpdate=false
 scene.add(mesh)
}
function zone(g,span){
 g.computeBoundingBox()
 const b=g.boundingBox,c=b.getCenter(new V())
 return b.getSize(new V()).length()>span*1.6?'wide':[Math.floor(c.x/span),Math.floor(c.y/span),Math.floor(c.z/span)].join('/')
}
for(const [m,parts] of groups){
 const n=m.name,glass=/Vidrio|Policarbonato/.test(n)
 if(m.map)m.map.anisotropy=aniso
 if(glass){m.opacity=.19;m.transparent=true;m.depthWrite=false;m.color.set(0x779bb0);m.roughness=.15;m.metalness=.32}
 if(/Galvanizado|Acero_tornilleria|Aluminio/.test(n)){m.color.set(0xd6d9db);m.roughness=.32;m.metalness=.78;m.map=null}
 if(n==='Peldano_chapa'){
   m.normalMap=step;m.normalScale.set(.9,.9);m.roughness=.39
   if(ao){m.aoMap=ao;m.aoMapIntensity=.8;m.roughnessMap=zinc;m.roughness=.85}
 }
 if(!lite&&/Galvanizado/.test(n)){
   m.color.setRGB(.63,.65,.68);m.metalness=.88;m.roughness=.76;m.roughnessMap=zinc
   m.bumpMap=zinc;m.bumpScale=.0006
   m.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
     '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor,.24,.62);diffuseColor.rgb*=1.22-.53*roughnessFactor;')
   }
 }
 if(n==='Panel_sandwich_blanco'){m.color.set(0xe5e2dc);m.metalness=.10;m.roughness=.62
   m.onBeforeCompile=shader=>{
     shader.vertexShader='varying float joint;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\njoint=uv.x;')
     shader.fragmentShader='varying float joint;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat widthPx=max(.0001,fwidth(joint));float seam=abs(fract(joint+.5)-.5);diffuseColor.rgb*=1.-.45*(1.-smoothstep(.002,.003+widthPx,seam))*min(1.,.008/widthPx);')
   }
 }
 if(n==='Hormigon_pulido'){
   m.map=floor;m.normalMap=norm;m.normalScale.set(.27,.27);m.roughness=.56;m.metalness=.06;m.color.set(0xced2da)
   if(rough){m.roughnessMap=rough;m.roughness=.84;m.metalness=0}
   m.onBeforeCompile=shader=>{
     shader.uniforms.marks={value:mask}
     shader.uniforms.worn={value:worn||floor}
     shader.vertexShader='varying vec2 tile;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\ntile=uv;')
     shader.fragmentShader='uniform sampler2D worn; uniform sampler2D marks; varying vec2 tile;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nvec3 wear=texture2D(worn,(tile-.5)*vec2(5.1,3.4)).rgb;float mixWear=.36+.14*sin(tile.x*41.)*sin(tile.y*27.);diffuseColor.rgb=mix(diffuseColor.rgb,wear*.72,mixWear);vec2 paint=texture2D(marks,tile).rg; diffuseColor.rgb=mix(diffuseColor.rgb*(1.-paint.g*.75),vec3(.78,.45,.015),paint.r);')
   }
 }
 if(/LED_panel|Ofi_led/.test(n))leds.push(m)
 const cast=!glass&&!/Vinilo|LED|Rotulo|Logo|Lucernario/.test(n)
 const solid=cast&&m.isMeshStandardMaterial&&!m.isMeshPhysicalMaterial&&!m.transparent&&m.side===T.DoubleSide&&
   !m.map&&!m.normalMap&&!m.roughnessMap&&!m.metalnessMap&&!m.alphaTest&&!m.emissive.getHex()&&
   !/Galvanizado|Panel_sandwich|Hormigon|Pantalla|pantalla/.test(n)
 if(solid){
   for(const g of parts){
     const key=zone(g,8),count=g.attributes.position.count
     const color=new Float32Array(count*3),finish=new Float32Array(count*2)
     for(let i=0;i<count;i++){
       m.color.toArray(color,i*3)
       finish[2*i]=m.roughness;finish[2*i+1]=m.metalness
     }
     g.setAttribute('color',new T.BufferAttribute(color,3))
     g.setAttribute('finish',new T.BufferAttribute(finish,2))
     if(!batches.has(key))batches.set(key,[])
     batches.get(key).push(g)
   }
 }else if(n==='Galvanizado_mate'||n.startsWith('Negro_mate')){
   // Limitar las piezas enviadas a la GPU cuando están fuera del encuadre.
   const sectors=new Map()
   for(const g of parts){
     const key=zone(g,n==='Galvanizado_mate'?3:7)
     if(!sectors.has(key))sectors.set(key,[])
     sectors.get(key).push(g)
   }
   for(const block of sectors.values())addStatic(block,m)
 }else addStatic(parts,m,cast,!glass)
}
for(const block of batches.values())addStatic(block,paint)
batches.clear()
groups.clear()
const ids=['sun','az','alt','env','lamps','exp']
let shadowPose=''
function light(){
 const [power,az,alt,env,lamps,exp]=ids.map(i=>+$(i).value)
 sun.position.setFromSphericalCoords(30,(90-alt)*Math.PI/180,az*Math.PI/180).add(sun.target.position)
 sun.intensity=power;sun.color.set(alt<26?0xffbc7b:0xffe6ca)
 sky.intensity=env;scene.environmentIntensity=env*.9
 scene.background=new T.Color(0x9cbde1).multiplyScalar(env*.95+.02)
 bulbs.forEach((b,i)=>b.intensity=[32,25,40][i]*lamps)
 leds.forEach(m=>{m.emissive.set(0xfff8ea);m.emissiveIntensity=lamps*2.5})
 renderer.toneMappingExposure=exp
 sun.castShadow=$('shadow').checked&&power>0
 const pose=az+'/'+alt
 if(sun.castShadow&&(!sun.shadow.map||pose!==shadowPose)){
   renderer.shadowMap.needsUpdate=true
   shadowPose=pose
 }
}
for(const [key,vals] of Object.entries({day:[9,-55,40,.34,.3,.92],gold:[6,-35,19,.24,.8,.95],night:[0,-55,40,.05,1.65,1.05]})){
 $(key).onclick=()=>{ids.forEach((id,i)=>$(id).value=vals[i]);light()}
}
$('panel').oninput=light;$('day').click()
$('lights').onclick=()=>{$('panel').hidden=!$('panel').hidden;$('hint').hidden=true}
const views=[[-9.2,1.55,2.6,.640435,.70777,-.221091,-.200057],[-6.2,2.5,-2.3,.54203,.60835,-.43286,-.38567],[-3.9,1.45,-2.75,.7615,.57086,-.18413,-.24562],[1.35,6.25,-3.85,.68666,.22019,.21156,.65974],[2.9,6.1,-3.5]]
cam.rotation.order='YXZ'
function view(){
 const [x,y,z,w,a,b,c]=views[$('view').selectedIndex]
 cam.position.set(x,y,z)
 if(w)cam.quaternion.set(a,b,c,w).premultiply(new T.Quaternion().setFromAxisAngle(new V(1,0,0),-Math.PI/2)).normalize()
 else cam.lookAt(7.8,5.5,-7)
 cam.rotation.z=0;if(!$("view").selectedIndex&&cam.aspect<1)cam.rotation.y-=.26;$('panel').hidden=true
}
$('view').onchange=view;canvas.ondblclick=view;view()
let jx=0,jy=0,pointer=null
const pad=$('pad'),keys=new Set()
function joy(e){
 const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,k=Math.max(30,Math.hypot(x,y))
 jx=x/k;jy=y/k;$('dot').style.transform='translate('+jx*30+'px,'+jy*30+'px)'
}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);joy(e)}
pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))joy(e)}
pad.onlostpointercapture=()=>{jx=jy=0;$('dot').style.transform=''}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointer=e;$('panel').hidden=true;$('hint').hidden=true}
canvas.onpointermove=e=>{
 if(pointer?.pointerId!==e.pointerId)return
 cam.rotation.y-=(e.clientX-pointer.clientX)*.004
 cam.rotation.x=T.MathUtils.clamp(cam.rotation.x-(e.clientY-pointer.clientY)*.004,-1.48,1.48);pointer=e
}
canvas.onlostpointercapture=()=>pointer=null
canvas.onwheel=e=>cam.translateZ(Math.sign(e.deltaY)*.32)
onkeydown=e=>{keys.add(e.code);if(e.code==='Escape')$('panel').hidden=true;if(e.code==='KeyR')view()}
onkeyup=e=>keys.delete(e.code)
onblur=()=>keys.clear()
const lower=new V(-14.65,.3,-9.6),upper=new V(14.65,9.3,9.6)
let last=performance.now(),since=last,frames=0
// Durante el movimiento se regula únicamente la resolución interna de Equilibrado.
let movingUntil=0,slow=0,fast=0,sampleTime=0,samples=0
const movement=()=>{movingUntil=performance.now()+800}
canvas.addEventListener('pointermove',()=>{if(pointer)movement()})
canvas.addEventListener('wheel',movement)
function adapt(t,delta){
 if(quality!==1)return
 if(Math.abs(jx)+Math.abs(jy)>0||keys.size)movement()
 if(t>movingUntil||delta>180){
   slow=fast=sampleTime=samples=0
   if(scale!==1&&t>movingUntil){scale=1;resolution()}
   return
 }
 sampleTime+=delta;samples++
 if(sampleTime<600)return
 const rate=samples*1000/sampleTime
 sampleTime=samples=0
 slow=rate<51?slow+1:0
 fast=rate>68?fast+1:0
 if(slow>=2&&scale>.8){scale=Math.max(.8,scale-.1);slow=0;resolution()}
 else if(fast>=4&&scale<1){scale=Math.min(1,scale+.1);fast=0;resolution()}
}
function draw(t){
 adapt(t,t-last)
 const dt=Math.min(.06,(t-last)/1000);last=t
 cam.translateZ((jy+keys.has('KeyS')-keys.has('KeyW'))*dt*3)
 cam.translateX((jx+keys.has('KeyD')-keys.has('KeyA'))*dt*3)
 cam.position.clamp(lower,upper)
 renderer.render(scene,cam)
 frames++
 if(t-since>900){$('fps').textContent=(1000*frames/(t-since)).toFixed(1000*frames/(t-since)<5?1:0)+' FPS';frames=0;since=t}
 requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
$('loading').hidden=true;$('hint').hidden=false
setTimeout(()=>$('hint').hidden=true,4200)
}
canvas.addEventListener('webglcontextlost',()=>{
 $('loading').hidden=false
 $('loading').innerHTML='Memoria gráfica insuficiente o contexto perdido.<br><a href="?lite=1">Abrir versión ligera</a>'
})
start().catch(e=>{console.error(e);$('loading').innerHTML='No se pudo abrir la escena 3D.<br><a href="">Reintentar</a> · <a href="?lite=1">Versión ligera</a>'})





