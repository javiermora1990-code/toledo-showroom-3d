import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createStudio, studioMaterial, worldGeometry } from './estudio.js'

export function createInspection({T, root, renderer, onPlans, onManual}) {
  const panel = document.createElement('section')
  panel.id = 'inspection'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Inspección del producto')
  panel.innerHTML = `
    <style>
      #inspection{position:fixed;inset:0;touch-action:none;z-index:20;color:#fff;--gap:clamp(10px,2.2vw,24px)}
      #inspection .orbit{position:absolute;inset:0;touch-action:none;cursor:grab}
      #inspection .orbit:active{cursor:grabbing}
      #inspection .itop,#inspection .ibar{position:absolute;display:flex;align-items:center;gap:8px;left:max(var(--gap),env(safe-area-inset-left));right:max(var(--gap),env(safe-area-inset-right));pointer-events:none}
      #inspection .itop{top:max(12px,env(safe-area-inset-top));justify-content:space-between;align-items:flex-start}
      #inspection .iside{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
      #inspection .ibar{bottom:max(14px,env(safe-area-inset-bottom));justify-content:center}
      #inspection button,#inspection select{pointer-events:auto;touch-action:manipulation;color:#fff;background:#111e2eef;min-height:44px;font:600 14px Arial;cursor:pointer;border:1px solid #ffffff44;border-radius:12px;padding:0 12px}
      #inspection select{max-width:42vw}
      #inspection .iback{background:#ffcb35;color:#14202d;border-color:transparent}
      #inspection .izoom{font-size:21px;padding:0;min-width:42px}
      #inspection button:active{background:#ffe485;color:#14202d}
      #inspection h2{margin:0;border-left:3px solid #ffcb35;padding-left:10px;font-size:clamp(14px,3vw,20px);line-height:1.15;text-shadow:0 1px 5px #101b2c}
      #inspection small{letter-spacing:1.4px;font-size:9px;color:#c4d2e0}
      #inspection .itip{position:absolute;bottom:calc(68px + env(safe-area-inset-bottom));width:100%;margin:0;text-align:center;pointer-events:none;font-size:12px;line-height:1.5;color:#e4edf6;text-shadow:0 1px 4px #0e1624;transition:opacity .25s}
      @media(max-height:500px),(min-width:700px){#inspection .iside{flex-direction:row-reverse}}
      @media(max-height:500px){#inspection .itip{display:none}#inspection .ibar{bottom:max(6px,env(safe-area-inset-bottom))}#inspection .itop{top:max(6px,env(safe-area-inset-top))}}
      @media(max-width:380px){#inspection .ibar{gap:4px}#inspection select{max-width:37vw;padding:0 4px}#inspection button{font-size:12px;padding:0 8px}#inspection .izoom{min-width:37px}}
    </style>
    <div class="orbit" aria-label="Arrastra para girar y pellizca para acercar"></div>
    <div class="itop">
      <h2><small>PROTECCIONES TOLEDO</small><span></span></h2>
      <div class="iside">
        <button class="iback" type="button">← Volver a la nave</button>
        <button class="iplans" type="button">Planos</button>
        <button class="imanual" type="button">Montaje</button>
      </div>
    </div>
    <p class="itip">Arrastra para girar · Usa dos dedos para acercar o desplazar</p>
    <div class="ibar">
      <select aria-label="Vista de producto"></select>
      <button class="izoom" type="button" aria-label="Alejar">−</button>
      <button class="izoom" type="button" aria-label="Acercar">+</button>
      <button class="ifit" type="button">Centrar</button>
    </div>`
  document.body.append(panel)
  const find = sel => panel.querySelector(sel)
  const view = find('select'), surface = find('.orbit'), tip = find('.itip')
  const V = T.Vector3
  const camera = new T.PerspectiveCamera(36,1,.012,110)
  // Estudio del tráiler, compartido con el manual de montaje.
  const studio = createStudio(renderer)

  let model, controls, presets, kind, dirty, shadowDirty, timer, lastFocus
  const vector = (x,y,z) => new V(x,y,z)
  function prepare(source) {
    source.updateWorldMatrix(true,true)
    const center = new T.Box3().setFromObject(source,true).getCenter(new V())
    const batches = new Map(), group = new T.Group(), parts = []
    source.traverse(o=>{
      if(!o.isMesh) return
      const m = o.material, geo = worldGeometry(o,o.matrixWorld)
      geo.translate(-center.x,-center.y,-center.z)
      geo.computeBoundingBox()
      parts.push({name:o.name,box:geo.boundingBox})
      if(!batches.has(m))batches.set(m,[])
      batches.get(m).push(geo)
    })
    for(const [src,list] of batches){
      const mat = studioMaterial(src)
      const mesh=new T.Mesh(mergeGeometries(list),mat)
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    }
    const bounds=new T.Box3().setFromObject(group)
    const radius=bounds.getSize(new V()).length()*.53
    studio.ground(bounds.min.y-.003,radius)
    const anchor=(prefix,offset=null)=>{
      const part=parts.find(p=>p.name.startsWith(prefix))
      const point=part?part.box.getCenter(new V()):new V()
      if(offset)point.add(offset)
      return point
    }
    const ladder=kind==='escalera'
    presets=[
      ['Conjunto',new V(),vector(-.7,.32,1)],
      ['Perfil',new V(),vector(0,.01,1)],
      ['Peldaños',anchor(ladder?'Peldano_03':'Peldano_01'),vector(-1,.85,.15),1.48],
      ...(ladder?[['Empalme',anchor('Empalme_zanca_01',vector(-.1,.025,0)),vector(-.23,.12,1),.6]]
                 :[['Barandilla',anchor('Poste_barandilla_01'),vector(-.55,.27,1),1.74]]),
      ['Apoyo inferior',anchor('Pie_inferior_L'),vector(-.8,.56,1),.86],
      ['Apoyo superior',anchor('Apoyo_superior_01'),vector(.68,.65,1),.91]
    ]
    view.replaceChildren(...presets.map(([label],i)=>new Option(label,i)))
    return {group,parts,radius}
  }
  function frame(){
    if(!model)return
    const [,point,direction,span]=presets[view.selectedIndex]
    const axis=direction.clone().normalize()
    const right=new V().crossVectors(camera.up,axis).normalize()
    const up=new V().crossVectors(axis,right)
    const tan=Math.tan(camera.fov*Math.PI/360)
    const height=surface.clientHeight, width=surface.clientWidth
    const safeHeight=Math.max(.4,1-(find('.itop').getBoundingClientRect().bottom+height-find('.ibar').getBoundingClientRect().top+24)/height)
    const tx=tan*camera.aspect*.88, ty=tan*safeHeight
    let dist=span?span/(2*Math.min(tx,ty)):0
    if(!span){
      // Encuadrar con las cajas individuales, no con la enorme caja vacía de una diagonal.
      const v=new V()
      for(const {box} of model.parts)for(let i=0;i<8;i++){
        v.set((i&1?box.max:box.min).x,(i&2?box.max:box.min).y,(i&4?box.max:box.min).z).sub(point)
        dist=Math.max(dist,v.dot(axis)+Math.max(Math.abs(v.dot(right))/tx,Math.abs(v.dot(up))/ty))
      }
    }
    controls.target.copy(point)
    controls.maxDistance=Math.max(50,dist*1.6)
    camera.position.copy(point).addScaledVector(axis,dist*1.025)
    controls.update()
    dirty=true
  }
  function zoom(factor){
    if(!model)return
    const delta=camera.position.clone().sub(controls.target)
    camera.position.copy(controls.target).add(delta.setLength(T.MathUtils.clamp(delta.length()*factor,controls.minDistance,controls.maxDistance)))
    controls.update()
    dirty=true
  }
  function resize(){
    if(!model||panel.hidden)return
    camera.aspect=surface.clientWidth/Math.max(1,surface.clientHeight)
    camera.updateProjectionMatrix()
    frame()
  }
  function release(){
    controls.dispose()
    studio.scene.remove(model.group)
    for(const mesh of model.group.children){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    model=null
    controls=null
    clearTimeout(timer)
  }
  function keys(e){
    if(!model)return
    if(e.key==='Escape')close()
    else if(e.key==='+'||e.key==='=')zoom(.8)
    else if(e.key==='-')zoom(1.25)
    else if(e.key==='0')reset()
  }
  function open(product){
    const src=root.getObjectByName(product==='escalera'?'Escalera_12mas9':'Pasarela_9')
    if(!src)throw new Error('Producto ausente: '+product)
    if(model)release()
    else lastFocus=document.activeElement
    kind=product
    model=prepare(src)
    studio.scene.add(model.group)
    find('h2 span').textContent=kind==='escalera'?'Escalera 12 + 9':'Pasarela de 9 peldaños'
    find('.imanual').hidden=kind!=='escalera'
    panel.hidden=false
    controls=new OrbitControls(camera,surface)
    controls.minDistance=.12
    controls.minPolarAngle=.02
    controls.maxPolarAngle=Math.PI-.02
    controls.rotateSpeed=.75
    controls.zoomSpeed=1.15
    controls.maxTargetRadius=model.radius*1.1
    controls.addEventListener('change',()=>{dirty=true})
    tip.style.opacity=1
    timer=setTimeout(()=>{tip.style.opacity=0},3700)
    controls.addEventListener('start',()=>{tip.style.opacity=0})
    shadowDirty=true
    resize()
    window.addEventListener('keydown',keys)
    document.dispatchEvent(new Event('inspectionchange'))
    find('.iback').focus({preventScroll:true})
  }
  function close(){
    if(!model)return
    release()
    panel.hidden=true
    window.removeEventListener('keydown',keys)
    document.dispatchEvent(new Event('inspectionchange'))
    lastFocus?.focus?.({preventScroll:true})
  }
  function render(){
    if(!model||!dirty)return
    studio.render(camera,shadowDirty)
    shadowDirty=dirty=false
  }
  // El manual ocupa la pantalla encima de la inspección y la deja como estaba.
  function suspend(on){
    if(!model)return
    panel.hidden=on
    if(on)return
    const aspect=surface.clientWidth/Math.max(1,surface.clientHeight)
    if(Math.abs(aspect-camera.aspect)>.001)resize()
    dirty=true
  }
  function reset(){view.selectedIndex=0;frame()}
  view.onchange=frame
  find('.iback').onclick=close
  find('.iplans').onclick=()=>onPlans(kind)
  find('.imanual').onclick=onManual
  find('.ifit').onclick=reset
  const buttons=panel.querySelectorAll('.izoom')
  buttons[0].onclick=()=>zoom(1.25)
  buttons[1].onclick=()=>zoom(.8)
  return {get active(){return !!model},open,close,resize,render,suspend}
}
