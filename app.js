import {setupInterface} from './interfaz.js'
import {createProducts} from './productos.js'
import {createInspection} from './inspeccion.js'
import {createManual} from './manual.js'
import {createMonitor} from './monitor.js'
import {createPlans} from './planos.js'
import {createDesk} from './mesa.js'
import {createWalker,officeDoor} from './navegacion.js'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas'),V=T.Vector3
// Proyección de las piezas próximas al hormigón. El eje V del suelo apunta hacia -Z.
// Se calcula al abrir la nave y se descarta la memoria auxiliar al crear la textura.
function floorContacts(groups){
 const W=1536,H=1024,ppm=W/30
 const field=new Uint8Array(W*H),tmp=new Uint8Array(W*H)
 for(const [m,parts] of groups){
   if(m.transparent||/Hormigon|Vidrio|Rotulo|Marca_|Vinilo|Alfombra|Policarbonato/.test(m.name))continue
   for(const g of parts){
     const p=g.attributes.position.array,id=g.index.array
     for(let i=0;i<id.length;i+=3){
       const a=id[i]*3,b=id[i+1]*3,c=id[i+2]*3
       const ya=p[a+1],yb=p[b+1],yc=p[c+1]
       if(Math.min(ya,yb,yc)>.58||Math.max(ya,yb,yc)<-.015)continue
       const x0=p[a]*ppm+W/2,z0=H/2-p[a+2]*ppm
       const x1=p[b]*ppm+W/2,z1=H/2-p[b+2]*ppm
       const x2=p[c]*ppm+W/2,z2=H/2-p[c+2]*ppm
       const dx=x1-x0,dz=z1-z0,ex=x2-x0,ez=z2-z0,det=dx*ez-ex*dz
       if(Math.abs(det)<.00001)continue
       const left=Math.max(0,Math.floor(Math.min(x0,x1,x2))),right=Math.min(W-1,Math.ceil(Math.max(x0,x1,x2)))
       const top=Math.max(0,Math.floor(Math.min(z0,z1,z2))),bottom=Math.min(H-1,Math.ceil(Math.max(z0,z1,z2)))
       for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
         const u=((x+.5-x0)*ez-(y+.5-z0)*ex)/det
         const v=(dx*(y+.5-z0)-dz*(x+.5-x0))/det
         if(u<0||v<0||u+v>1)continue
         const height=ya+(yb-ya)*u+(yc-ya)*v
         if(height<-.015||height>.58)continue
         const j=y*W+x
         field[j]=Math.max(field[j],255*Math.exp(-Math.max(0,height)*6))
       }
     }
   }
 }
 // Filtro separable con dos escalas para conservar la sombra junto a cada apoyo.
 function blur(src,dst,rows,length,stride,step,r){
   for(let i=0;i<rows;i++){
     const start=i*stride
     let sum=0
     for(let k=0;k<r;k++)sum+=src[start+k*step]
     for(let k=0;k<length;k++){
       if(k+r<length)sum+=src[start+(k+r)*step]
       if(k>r)sum-=src[start+(k-r-1)*step]
       dst[start+k*step]=Math.round(sum/(2*r+1))
     }
   }
 }
 function soften(r){
   blur(field,tmp,H,W,W,1,r)
   blur(tmp,field,W,H,1,W,r)
 }
 soften(1);soften(1)
 const result=field.slice()
 soften(4);soften(5)
 for(let i=0;i<field.length;i++)result[i]=Math.min(255,result[i]*.98+field[i]*.95)
 const texture=new T.DataTexture(result,W,H,T.RedFormat)
 texture.generateMipmaps=true
 texture.minFilter=T.LinearMipmapLinearFilter
 texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 return texture
}

// Una sonda de reflexión compartida por el acero. Captura elementos fijos sin
// volver a dibujar los productos ni cargar todas las texturas en seis cámaras.
function steelEnvironment(renderer,groups){
 const probe=new T.Scene(),factory=new T.PMREMGenerator(renderer)
 probe.background=new T.Color().setRGB(.42,.59,.85)
 const layers=new Map()
 for(const [m,parts] of groups){
   if(m.transparent||/Galvanizado|Peldano|Hojas|Vidrio|Vinilo|Marca_|Rotulo/.test(m.name))continue
   const color=m.color.clone().multiplyScalar(.52)
   if(/Policarbonato/.test(m.name))color.setRGB(9.2,10.4,12.5)
   else if(/LED|led_techo/.test(m.name))color.setRGB(4.5,4.2,3.8)
   else if(m.name==='Hormigon_pulido')color.setRGB(.26,.225,.195)
   else if(m.name==='Panel_sandwich_blanco')color.setRGB(.47,.47,.46)
   const key=color.r>1?2:color.r>.26?1:0
   if(!layers.has(key))layers.set(key,[])
   const list=layers.get(key)
   for(const g of parts){
     if(g.index.count>30000)continue
     const proxy=new T.BufferGeometry(),pos=g.attributes.position
     proxy.setAttribute('position',pos)
     proxy.setIndex(g.index)
     const rgb=new Float32Array(pos.count*3)
     for(let i=0;i<pos.count;i++)color.toArray(rgb,i*3)
     proxy.setAttribute('color',new T.BufferAttribute(rgb,3))
     list.push(proxy)
   }
 }
 for(const list of layers.values()){
   if(list.length)probe.add(new T.Mesh(mergeGeometries(list),new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})))
 }
 const target=factory.fromScene(probe,0,.1,60,{position:new V(-2.2,2.2,-4),size:128})
 for(const o of probe.children){o.geometry.dispose();o.material.dispose()}
 factory.dispose()
 return target.texture
}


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
let quality=1,scale=1,inspection=null,manual=null
// Pantalla de estudio abierta, si la hay. El manual puede estar encima de la inspección.
const study=()=>manual?.active?manual:inspection?.active?inspection:null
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
 study()?.resize()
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
// Tamaños de los recursos locales para medir el progreso incluso sin Content-Length.
const bytes={
  "nave.glb": 3168896,
  "marcas.webp": 13218,
  "hormigon.webp": 315962,
  "relieve.webp": 4318,
  "chapa.webp": 34854,
  "suelo_lineas_juntas_mascara.png": 157054,
  "smooth_concrete_floor_diff_2k.jpg": 3561275,
  "smooth_concrete_floor_nor_gl_2k.jpg": 2819837,
  "smooth_concrete_floor_rough_2k.jpg": 2181493,
  "peldano_chapa_normal.png": 141320,
  "peldano_chapa_ao.png": 66809,
  "blue_metal_plate_rough_2k.jpg": 1588770,
  "concrete_floor_worn_001_diff_2k.jpg": 482906,
  "original.glb": 23452016
}
const asset=lite?'nave.glb':'original.glb'
const total=[asset,...files].reduce((sum,key)=>sum+bytes[key],0)
let received=0
function download(name,type){
 return new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest()
   xhr.open('GET',name)
   xhr.responseType=type
   let previous=0
   function report(count){
     received+=count-previous
     previous=count
     const value=Math.min(100,Math.floor(100*received/total))
     $('load').querySelector('strong').textContent=value+' %'
     $('load').querySelector('.bar').style.width=value+'%'
     $('load').querySelector('.track').setAttribute('aria-valuenow',value)
     if(value===100)$('phase').textContent='Preparando la vista 3D…'
   }
   xhr.onprogress=e=>report(Math.min(bytes[name],e.loaded))
   xhr.onerror=xhr.onabort=()=>reject(Error(name+' '+xhr.status))
   xhr.onload=()=>{
     if(xhr.status<200||xhr.status>=300)return xhr.onerror()
     report(bytes[name])
     resolve(xhr.response)
   }
   xhr.send()
 })
}
const [model,floor,mask,norm,step,ao,rough,worn,zinc]=await Promise.all([
 download(asset,'arraybuffer').then(data=>new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data,'./')),
 ...files.map(async name=>{
   const url=URL.createObjectURL(await download(name,'blob'))
   try{return await tex.loadAsync(url)}finally{URL.revokeObjectURL(url)}
 })])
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
// Los tirantes de la pata corta venían 158 mm por encima de su taladro y con el giro contrario.
for(const name of ['Estabilizador_pata_01','Estabilizador_pata_02']){
 const part=root.getObjectByName(name)
 part.updateMatrix()
 part.applyMatrix4(new T.Matrix4().makeTranslation(1.4378,1.2658,0)
   .multiply(new T.Matrix4().makeRotationZ(20.14*Math.PI/180))
   .multiply(new T.Matrix4().makeTranslation(-1.4384,-1.424,0)))
}
// El puesto 01 conserva el tablero y la silla. El PC del taller sigue allí apagado.
const originalPC=root.getObjectByName('PC_demo')
const officePC=originalPC.clone(true)
officePC.name='Equipo_ensamble'
const oldPC=root.getObjectByName('Oficina_mobiliario_pc_01')
const top=new T.Box3().setFromObject(oldPC,true).min.y
oldPC.removeFromParent()
officePC.scale.setScalar(.87)
officePC.position.set(4.02,top,-6.625)
root.add(officePC)
const officeDisplay=officePC.getObjectByName('PC_demo_pantalla')
root.updateMatrixWorld(true)
// Se retira el carro que tapaba el banco del monitor. Su cuerpo comparte malla con el
// otro carro, y sus tiradores, con la estructura de los bancos.
for(const name of ['Carros_y_soportes','Bancos_estructura']){
 const o=root.getObjectByName(name),{geometry}=o,kept=[],v=new V()
 const index=geometry.index.array,p=geometry.attributes.position
 for(let i=0;i<index.length;i+=3){
   o.localToWorld(v.fromBufferAttribute(p,index[i]))
   if(v.x>3.4||v.z<-3.03)kept.push(index[i],index[i+1],index[i+2])
 }
 geometry.setIndex(kept)
}
let display
const door=officeDoor(scene)
const walker=createWalker(root,cam,door)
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
 if(n==='PC_pantalla_demo'){
   if(o===officeDisplay)display=gg
   else scene.add(new T.Mesh(gg,new T.MeshBasicMaterial({color:0x101419,toneMapped:false})))
   return
 }
 if(!door.separate(o,gg,m))groups.get(m).push(gg)
})
const contacts=floorContacts(groups)
const contactAmount={value:.8}
const reflection=steelEnvironment(renderer,groups)
const metals=[]
const correction={value:1}
// Intersección del rayo reflejado con las paredes y el techo de la nave.
function warehouseSpecular(shader,projection=correction){
 shader.uniforms.warehouseMix=projection
 const chunk=T.ShaderChunk.envmap_physical_pars_fragment.replace(
   'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );',
   `
   vec3 origin=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
   vec3 plane=mix(vec3(-15.,0.,-10.),vec3(15.,10.66,10.),step(vec3(0.),reflectVec));
   vec3 distances=abs(plane-origin)/max(abs(reflectVec),vec3(.0001));
   float travel=min(distances.x,min(distances.y,distances.z));
   vec3 hit=origin+travel*reflectVec-vec3(-2.2,2.2,-4.);
   reflectVec=mix(reflectVec,normalize(hit),warehouseMix);
   vec4 envMapColor=textureCubeUV(envMap,envMapRotation*reflectVec,roughness);
   `)
 shader.fragmentShader='uniform float warehouseMix;\n'+shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',chunk)
}
// Los acabados sólidos comparten programa. Sus valores PBR se interpolan por pieza.
// Aproximación de luz difusa reflejada. La entreplanta cubre 13,24 × 8,5 m.
// La intensidad sigue al sol y a los paneles sin generar mapas en cada fotograma.
const bounceSun={value:new T.Color()},bounceLED={value:0},bounceAxis={value:new T.Vector2()}
const surfaceReflection={value:1},glazing=[],concrete=[]
const modified=new Set()
function addBounce(m){
 if(modified.has(m)||m.transparent||m.emissive.getHex()||metals.includes(m))return
 modified.add(m)
 const original=m.onBeforeCompile,cache=m.customProgramCacheKey()
 m.customProgramCacheKey=()=>cache+'-rebote-v1'
 m.onBeforeCompile=function(shader,renderer){
   original.call(this,shader,renderer)
   Object.assign(shader.uniforms,{bounceSun,bounceLED,bounceAxis})
   shader.fragmentShader=`
     uniform vec3 bounceSun;
     uniform float bounceLED;
     uniform vec2 bounceAxis;
   `+shader.fragmentShader.replace('#include <lights_fragment_end>',`
     // Posición y orientación en los ejes de la nave, incluso en los lotes agrupados.
     vec3 wp=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
     vec3 wn=(vec4(normal,0.)*viewMatrix).xyz;
     vec2 dist=abs(wp.xz-vec2(7.53,-5.25))-vec2(6.62,4.25);
     float inside=1.-smoothstep(-1.6,.9,max(dist.x,dist.y));
     float under=inside*(1.-smoothstep(4.53,4.66,wp.y));
     float office=inside*smoothstep(4.56,4.77,wp.y)*(1.-smoothstep(7.3,8.2,wp.y));
     float low=1./(1.+.11*wp.y*wp.y);
     float groundBounce=(.5-.46*wn.y)*(.24+.76*low+.48*under);
     float wallBounce=(.45+.35*dot(wn.xz,bounceAxis))*(1.-.6*under);
     vec3 reflectedSun=bounceSun*(groundBounce*vec3(1.,.86,.72)+wallBounce*vec3(.75,.85,1.));
     float panelFill=under*(.55+.25*wn.y)+.38*office+.05*low;
     irradiance+=reflectedSun+bounceLED*panelFill*vec3(1.,.88,.75);
     #include <lights_fragment_end>
   `)
 }
}
function officeGlass(m){
 // Los paños tienen espesor. Dibujar solo las caras exteriores evita sumar el tinte dos veces.
 m.side=T.FrontSide
 m.color.setRGB(.12,.22,.28)
 m.roughness=.085
 m.metalness=.06
 m.envMap=reflection
 glazing.push(m)
 m.onBeforeCompile=shader=>{
   warehouseSpecular(shader,surfaceReflection)
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
     float fresnel=pow(grazing,4.);
     diffuseColor.a=.115+.16*grazing+.56*fresnel;
     outgoingLight=totalDiffuse*.26+totalSpecular/max(.09,diffuseColor.a);
     #include <opaque_fragment>
   `)
 }
}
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
 addBounce(material)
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
 if(n==='Vidrio.001')officeGlass(m)
 if(/Galvanizado|Acero_tornilleria|Aluminio/.test(n)){m.color.set(0xd6d9db);m.roughness=.32;m.metalness=.78;m.map=null}
 if(/Galvanizado|Acero_tornilleria|Peldano_chapa/.test(n)){
   metals.push(m)
   m.envMap=reflection
   m.onBeforeCompile=shader=>warehouseSpecular(shader)
 }
 if(n==='Peldano_chapa'){
   m.normalMap=step;m.normalScale.set(.9,.9);m.roughness=.39
   if(ao){m.aoMap=ao;m.aoMapIntensity=.8;m.roughnessMap=zinc;m.roughness=1.0}
 }
 if(!lite&&/Galvanizado/.test(n)){
   m.color.setRGB(.63,.65,.68);m.metalness=.88;m.roughness=.76;m.roughnessMap=zinc
   m.bumpMap=zinc;m.bumpScale=.00022
   m.onBeforeCompile=shader=>{
     warehouseSpecular(shader)
     shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
     '#include <roughnessmap_fragment>\nroughnessFactor=clamp(.11+.80*roughnessFactor,.21,.53);diffuseColor.rgb*=1.37-1.10*roughnessFactor;')
   }
 }
 if(n==='Panel_sandwich_blanco'){m.color.set(0xe5e2dc);m.metalness=.10;m.roughness=.62
   m.onBeforeCompile=shader=>{
     shader.vertexShader='varying float joint;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\njoint=uv.x;')
     shader.fragmentShader='varying float joint;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat widthPx=max(.0001,fwidth(joint));float seam=abs(fract(joint+.5)-.5);diffuseColor.rgb*=1.-.45*(1.-smoothstep(.002,.003+widthPx,seam))*min(1.,.008/widthPx);')
   }
 }
 if(n==='Hormigon_pulido'){
   concrete.push(m)
   m.envMap=reflection
   m.map=floor;m.normalMap=norm;m.normalScale.set(.14,.14)
   m.roughness=.4;m.metalness=0;m.color.setRGB(1.,1.,1.)
   if(rough){m.roughnessMap=rough;m.roughness=1}
   m.onBeforeCompile=shader=>{
     warehouseSpecular(shader,surfaceReflection)
     shader.uniforms.marks={value:mask}
     shader.uniforms.contactMap={value:contacts}
     shader.uniforms.contactAmount=contactAmount
     shader.uniforms.worn={value:worn||floor}
     shader.vertexShader='varying vec2 tile;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\ntile=uv;')
     shader.fragmentShader=`
       uniform sampler2D contactMap;
       uniform float contactAmount;
       uniform sampler2D worn;
       uniform sampler2D marks;
       varying vec2 tile;
     `+shader.fragmentShader.replace('#include <map_fragment>',`
       #include <map_fragment>
       vec3 wear=texture2D(worn,(tile-.5)*vec2(5.1,3.4)).rgb;
       float grain=dot(diffuseColor.rgb,vec3(.27,.64,.09));
       vec2 paint=texture2D(marks,tile).rg;
       float joint=paint.g;
       float enamel=paint.r*clamp(1.02-abs(grain-.06)*2.,.84,1.);
       vec3 cement=mix(vec3(grain*1.80),wear*1.32,.53)*vec3(1.02,1.,.975);
       diffuseColor.rgb=mix(cement,vec3(.84,.49,.032)*(.87+grain*1.8),enamel)*(1.-.60*joint);
     `).replace('#include <roughnessmap_fragment>',`
       #include <roughnessmap_fragment>
       #ifdef USE_ROUGHNESSMAP
         roughnessFactor=clamp(.32+(roughnessFactor-.68)*1.56+(wear.g-.09)*.85,.23,.54);
       #endif
       roughnessFactor=mix(roughnessFactor,.31,enamel);
       roughnessFactor=mix(roughnessFactor,.82,joint);
     `).replace('#include <opaque_fragment>',`
       outgoingLight*=1.-contactAmount*texture2D(contactMap,tile).r;
       #include <opaque_fragment>
     `)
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
 }else if(parts.length)addStatic(parts,m,cast,!glass)
}
for(const block of batches.values())addStatic(block,paint)
batches.clear()
groups.clear()
// La nave dibujada ya tiene sus propios lotes. Conservamos únicamente los dos
// conjuntos originales para la inspección, sin solicitar otro GLB.
const productSource=new T.Group()
for(const name of ['Escalera_12mas9','Pasarela_9']){
 const item=root.getObjectByName(name)
 if(item)productSource.attach(item)
}
const plans=createPlans()
await document.fonts.load('600 120px Montserrat').catch(()=>{})
const desk=createDesk({T,scene,root,cam,walker,plans,hud:$('showroomHud')})
const monitor=createMonitor({geometry:display,scene,cam,walker,hud:$('showroomHud'),blocked:desk.blocked,open:openManual})
const updateProducts=createProducts({cam,root,productSource,walker})
// Mesa y monitor comparten trato: llevan la cámara al abrirse y ceden ante cualquier gesto.
const busy=()=>desk.busy||monitor.busy
const settle=()=>{desk.cancel();monitor.cancel()}
const ids=['sun','az','alt','env','lamps','exp']
let shadowPose=''
function light(){
 const [power,az,alt,env,lamps,exp]=ids.map(i=>+$(i).value)
 sun.position.setFromSphericalCoords(30,(90-alt)*Math.PI/180,az*Math.PI/180).add(sun.target.position)
 sun.intensity=power;sun.color.set(alt<26?0xffbc7b:0xffe6ca)
 contactAmount.value=$('contact').checked ? .8:0
 correction.value=$('steel').checked?1:0
 for(const m of metals){
   m.envMap=correction.value?reflection:scene.environment
   m.envMapIntensity=correction.value?env*.85+.021*power+.065*lamps:env*.9
 }
 const gain=Number($('bounce').value)
 bounceAxis.value.set(Math.sin(az*Math.PI/180),Math.cos(az*Math.PI/180))
 bounceSun.value.copy(sun.color).multiplyScalar(gain*.074*power*Math.sin(alt*Math.PI/180))
 bounceLED.value=gain*.58*lamps
 for(const m of glazing)m.envMapIntensity=.74*env+.029*power+.076*lamps
 for(const m of concrete)m.envMapIntensity=.93*env+.031*power+.085*lamps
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
const phases={day:[9,-55,40,.34,.3,.92],gold:[6,-35,19,.24,.8,.95],night:[0,-55,40,.05,1.65,1.05]}
const localTime=$('localTime')
let phase
function selectPhase(next){
 phase=next
 for(const key of Object.keys(phases)){
   $(key).classList.toggle('on',key===next)
   $(key).setAttribute('aria-pressed',String(key===next))
 }
 if(next)ids.forEach((id,i)=>$(id).value=phases[next][i])
 light()
}
function phaseAt(hour){return hour<7||hour>=20?'night':hour<17?'day':'gold'}
function syncClock(){
 if(!localTime.checked)return
 const next=phaseAt(new Date().getHours())
 if(next!==phase)selectPhase(next)
}
for(const key of Object.keys(phases))$(key).onclick=()=>{localTime.checked=false;selectPhase(key)}
$('panel').oninput=e=>{
 if(e.target===localTime)return syncClock()
 if(ids.includes(e.target.id)){localTime.checked=false;selectPhase(null)}
 else light()
}
syncClock()
setInterval(syncClock,30000)
document.addEventListener('visibilitychange',syncClock)
new MutationObserver(()=>$('lights').setAttribute('aria-expanded',String(!$('panel').hidden))).observe($('panel'),{attributes:true,attributeFilter:['hidden']})
$('lights').onclick=()=>{$('panel').hidden=!$('panel').hidden;$('hint').hidden=true}
const views=[[-9.2,1.55,2.6,.640435,.70777,-.221091,-.200057],[-6.2,2.5,-2.3,.54203,.60835,-.43286,-.38567],[-3.9,1.45,-2.75,.7615,.57086,-.18413,-.24562],[1.35,6.25,-3.85,.68666,.22019,.21156,.65974],[-6.8,1.62,-7.98],[4.1,6.15,-5.55]]
cam.rotation.order='YXZ'
let currentView=0
function view(){
 settle()
 walker.cancel()
 const [x,y,z,w,a,b,c]=views[currentView]
 cam.position.set(x,y,z)
 if(w)cam.quaternion.set(a,b,c,w).premultiply(new T.Quaternion().setFromAxisAngle(new V(1,0,0),-Math.PI/2)).normalize()
 else if(currentView===4)cam.lookAt(-6.8,1.68,-9.47)
 else if(currentView===5)cam.lookAt(4.1,5.61,-7.2)
 cam.rotation.z=0;if(!currentView&&cam.aspect<1)cam.rotation.y-=.26;$('panel').hidden=true
 walker.preset(currentView)
}
setupInterface(index=>{
 currentView=index
 view()
 $('hint').hidden=true
})
canvas.ondblclick=()=>{if(!study()&&!busy())view()};view()
let jx=0,jy=0,pointer=null,touchStart=null,padId=null
let tipTimer
function tip(){
 $('hint').textContent=walker.walking?(matchMedia('(any-pointer:coarse)').matches?'Arrastra para mirar · Toca el suelo o usa el círculo para caminar':'Arrastra para mirar · Haz clic en el suelo o usa WASD para caminar'):'Cámara libre · Mira hacia arriba o abajo para volar'
 $('hint').hidden=false
 clearTimeout(tipTimer)
 tipTimer=setTimeout(()=>$('hint').hidden=true,4200)
}
$('mode').onclick=()=>{
 settle()
 walker.toggle()
 $('mode').textContent=walker.walking?'Primera persona':'Cámara libre'
 $('mode').title=walker.walking?'Cambiar a cámara libre':'Cambiar a primera persona'
 $('panel').hidden=true;tip()
}
const pad=$('pad'),keys=new Set()
function joy(e){
 const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,k=Math.max(30,Math.hypot(x,y))
 jx=x/k;jy=y/k;$('dot').style.transform='translate('+jx*30+'px,'+jy*30+'px)'
}
function releasePad(){
 padId=null;jx=jy=0;$('dot').style.transform=''
}
pad.onpointerdown=e=>{
 if(padId!==null)return
 padId=e.pointerId;pad.setPointerCapture(padId);settle();walker.cancel();joy(e)
}
pad.onpointermove=e=>{if(padId===e.pointerId)joy(e)}
pad.onlostpointercapture=e=>{if(e.pointerId===padId)releasePad()}
canvas.onpointerdown=e=>{
 if(study()||busy()||pointer||e.button!==0)return
 canvas.setPointerCapture(e.pointerId);pointer=e
 touchStart=$('panel').hidden&&padId===null?e:null
 $('panel').hidden=true;$('hint').hidden=true
}
canvas.onpointermove=e=>{
 if(pointer?.pointerId!==e.pointerId||busy())return
 if(touchStart&&Math.hypot(e.clientX-touchStart.clientX,e.clientY-touchStart.clientY)<=5)return
 touchStart=null;settle();walker.look()
 cam.rotation.y-=(e.clientX-pointer.clientX)*.004
 cam.rotation.x=T.MathUtils.clamp(cam.rotation.x-(e.clientY-pointer.clientY)*.004,-1.48,1.48);pointer=e
}
canvas.onpointerup=e=>{
 if(e.pointerId===touchStart?.pointerId&&e.timeStamp-touchStart.timeStamp<400&&padId===null&&!busy()){
   const x=e.clientX/innerWidth*2-1,y=1-e.clientY/innerHeight*2
   settle()
   if(!desk.tap(x,y)&&!monitor.tap(x,y))walker.tap(x,y)
 }
}
canvas.onlostpointercapture=e=>{if(e.pointerId===pointer?.pointerId)touchStart=pointer=null}
canvas.onwheel=e=>{if(!study()&&!busy()&&!walker.walking)cam.translateZ(Math.sign(e.deltaY)*.32)}
onkeydown=e=>{
 if(!$("cover").hidden)return
 if(study()||busy())return
 if(e.target.matches('input,select')&&e.code.startsWith('Arrow'))return
 keys.add(e.code)
 if(e.code==='Escape'){$('panel').hidden=true;walker.cancel()}
 if(e.code==='KeyE'&&!e.repeat&&!e.target.matches('input,select')&&(desk.open()||monitor.open()))keys.clear()
 if(e.code==='KeyR')view()
 if(e.code==='KeyV'&&!e.repeat)$('mode').click()
}
onkeyup=e=>keys.delete(e.code)
onblur=()=>{keys.clear();releasePad();settle();walker.cancel();pointer=touchStart=null}
const lower=new V(-14.65,.3,-9.6),upper=new V(14.65,9.3,9.6)
let last=performance.now(),since=last,frames=0
// Durante el movimiento se regula únicamente la resolución interna de Equilibrado.
let movingUntil=0,slow=0,fast=0,sampleTime=0,samples=0
const movement=()=>{movingUntil=performance.now()+800}
canvas.addEventListener('pointermove',()=>{if(pointer)movement()})
canvas.addEventListener('wheel',movement)
function adapt(t,delta){
 if(quality!==1)return
 if(Math.abs(jx)+Math.abs(jy)>0||keys.size||walker.moving)movement()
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
// El estudio usa otra cámara. Suspender también la ruta al tocar el suelo y el joystick.
let launcher=null
function openStudy(button){
 if(inspection?.active||busy())return
 settle()
 launcher=button
 if(!inspection)inspection=createInspection({T,root:productSource,renderer,onManual:()=>openManual(launcher),onPlans:kind=>plans.open(kind==='escalera'?'107':'101')})
 inspection.open(button.dataset.inspect)
}
function openManual(button){
 if(manual?.active||desk.busy)return
 settle()
 launcher=button
 if(!manual)manual=createManual({root:productSource,renderer,inspection:()=>inspection})
 manual.open()
}
for(const button of $('products').querySelectorAll('[data-inspect]')){
 const name=button.dataset.inspect==='escalera'?'Escalera_12mas9':'Pasarela_9'
 button.disabled=!productSource.getObjectByName(name)
 button.onclick=()=>openStudy(button)
}
document.addEventListener('inspectionchange',()=>{
 const active=!!study()
 clearTimeout(tipTimer)
 $('hint').hidden=true
 $('panel').hidden=true
 $('showroomHud').hidden=active
 document.body.classList.toggle('inspecting',active)
 keys.clear()
 releasePad()
 pointer=touchStart=null
 walker.cancel()
 movingUntil=slow=fast=sampleTime=samples=frames=0
 last=since=performance.now()
 if(scale!==1){scale=1;resolution()}
 if(!active){
   launcher?.focus({preventScroll:true})
   $('fps').textContent='— FPS'
   renderer.shadowMap.needsUpdate=true
 }
})
// Con los planos abiertos la escena 3D queda en pausa y no gasta batería.
document.addEventListener('planschange',()=>{
 clearTimeout(tipTimer)
 $('hint').hidden=true
 $('panel').hidden=true
 keys.clear()
 releasePad()
 pointer=touchStart=null
 walker.cancel()
 movingUntil=slow=fast=sampleTime=samples=frames=0
 last=since=performance.now()
})
$('products').hidden=false
function draw(t){
 if(plans.active){
   last=t
   requestAnimationFrame(draw)
   return
 }
 const open=study()
 if(open){
   const dt=Math.max(0,Math.min(.06,(t-last)/1000))
   last=t
   open.render(dt)
   requestAnimationFrame(draw)
   return
 }
 adapt(t,t-last)
 const dt=Math.max(0,Math.min(.06,(t-last)/1000));last=t
 const right=jx+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
 const forward=-jy+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'))
 if(desk.move()||monitor.move()){
   updateProducts(0,true)
   renderer.render(scene,cam)
   requestAnimationFrame(draw)
   return
 }
 if(right||forward)settle()
 if(!walker.walking){
   cam.translateZ(-forward*dt*3)
   cam.translateX(right*dt*3)
   cam.position.clamp(lower,upper)
 }
 walker.step(dt,right,forward)
 desk.update(dt)
 monitor.update(dt)
 updateProducts(dt,busy())
 renderer.render(scene,cam)
 frames++
 if(t-since>900){$('fps').textContent=(1000*frames/(t-since)).toFixed(1000*frames/(t-since)<5?1:0)+' FPS';frames=0;since=t}
 requestAnimationFrame(draw)
}
// Renderizar una vez y esperar en reposo incluso si el visitante está viendo el tráiler.
renderer.render(scene,cam)
if(renderer.getContext().isContextLost())return
const cover=$('cover'),enter=cover.querySelector('.enter')
$('load').hidden=true
enter.hidden=false
enter.onclick=()=>{
 enter.disabled=true
 $('showroomHud').hidden=false
 cover.style.opacity='0'
 cover.inert=true
 setTimeout(()=>{cover.hidden=true;tip()},330)
 last=since=performance.now()
 requestAnimationFrame(draw)
}
}
function loadingError(message){
 if(!$('cover').hidden){
   $('load').hidden=false
   $('cover').querySelector('.enter').hidden=true
   $('load').innerHTML='<div class="problem">'+message+'</div>'
 }else{
   $('loading').hidden=false
   $('loading').innerHTML=message
 }
}
canvas.addEventListener('webglcontextlost',()=>loadingError('Se perdió el contexto gráfico.<br><a href="?lite=1">Abrir versión ligera</a>'))
start().catch(e=>{console.error(e);loadingError('No se pudo abrir la escena 3D.<br><a href="./">Reintentar</a> · <a href="?lite=1">Versión ligera</a>')})
