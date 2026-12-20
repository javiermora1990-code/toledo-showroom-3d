import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Este estudio comparte las texturas originales, pero no la cámara ni los
// materiales modificados por la iluminación interactiva de la nave.
export function createInspection({T, root, renderer, scene, onPlans}) {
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
  const studio = new T.Scene()
  // Estudio del tráiler (escena 02_Estudio_Montaje de Blender). Los softboxes
  // conservan posición, medida, color y radiancia: P / (pi * área).
  const softboxes = [
    // x, y, z (Blender), ancho, alto, vatios, color
    [-1,3,13.5, 14,8.5, 260, [.99,.99,1]],
    [-5,-3.5,1.5, 10,2.4, 180, [1,.74,.42]],
    [5.5,-2.5,2.2, 9,2.2, 160, [1,.75,.44]],
    [-7.5,-5.5,6.5, 3.2,7.5, 280, [1,.955,.88]],
    [2.5,7.5,8.5, 11,.9, 240, [.93,.965,1]],
    [8,-6.5,5, 8.5,5.5, 85, [.96,.965,.98]]
  ]
  const fromBlender = (x,y,z) => new V(x+1.5,z-2.95,4-y)
  function studioLight(){
    const set = new T.Scene(), factory = new T.PMREMGenerator(renderer)
    set.background = new T.Color().setRGB(.085,.087,.092)
    for(const [x,y,z,w,h,watts,rgb] of softboxes){
      const color = new T.Color().setRGB(...rgb).multiplyScalar(watts/(Math.PI*w*h))
      const box = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color,side:T.DoubleSide}))
      box.position.copy(fromBlender(x,y,z))
      box.lookAt(0,0,0)
      set.add(box)
    }
    const map = factory.fromScene(set,.02,.1,60).texture
    for(const o of set.children){o.geometry.dispose();o.material.dispose()}
    factory.dispose()
    return map
  }
  studio.environment = studioLight()
  studio.environmentIntensity = 1

  // Ciclorama sin costuras: visible desde cualquier ángulo. Colores sRGB medidos
  // en el vídeo final; por eso no pasan por el mapeo de tonos.
  const cyclorama = new T.Mesh(new T.SphereGeometry(1,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{floorY:{value:0},size:{value:new T.Vector2(1,1)}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader:`
      uniform float floorY;
      uniform vec2 size;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec3 wall=mix(vec3(.250,.253,.264),vec3(.168,.183,.200),smoothstep(0.,.38,d.y));
        wall=mix(wall,vec3(.085,.098,.118),smoothstep(.35,1.,d.y));
        vec3 ground=mix(vec3(.250,.253,.264),vec3(.205,.207,.214),smoothstep(0.,.45,-d.y));
        float above=cameraPosition.y-floorY;
        if(d.y<0.&&above>0.){
          vec2 hit=cameraPosition.xz-d.xz*above/d.y;
          ground+=vec3(.085,.083,.080)*exp(-dot(hit,hit)/22.)*smoothstep(0.,.12,-d.y);
        }
        vec3 c=d.y<0.?ground:wall;
        vec2 q=gl_FragCoord.xy/size-vec2(.56,.46);
        c=mix(c,vec3(.062,.080,.106),.80*smoothstep(.12,.82,length(q*vec2(1.05,.80))));
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor=vec4(c+(grain-.5)/255.,1.);
      }`
  }))
  cyclorama.frustumCulled = false
  cyclorama.renderOrder = -10
  studio.add(cyclorama)

  const key = new T.DirectionalLight(0xfff6e8,2.4)
  key.position.set(-5,8,6)
  key.castShadow = true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.normalBias = .006
  key.shadow.bias = -.00012
  const edge = new T.DirectionalLight(0xedf6ff,1.5)
  edge.position.copy(fromBlender(2.5,7.5,8.5))
  studio.add(key,edge)
  const floor = new T.Mesh(new T.PlaneGeometry(38,38),new T.ShadowMaterial({opacity:.27,depthWrite:false}))
  floor.rotation.x = -Math.PI/2
  floor.receiveShadow = true
  studio.add(floor)

  let model, controls, presets, kind, dirty, shadowDirty, timer, lastFocus
  const vector = (x,y,z) => new V(x,y,z)
  function prepare(source) {
    source.updateWorldMatrix(true,true)
    const center = new T.Box3().setFromObject(source,true).getCenter(new V())
    const batches = new Map(), group = new T.Group(), parts = []
    source.traverse(o=>{
      if(!o.isMesh) return
      const g = o.geometry, p = g.attributes.position, m = o.material
      // Descuantificar antes de aplicar la transformación mundial del GLB ligero.
      const geo = new T.BufferGeometry()
      for(const name of ['position','normal','uv']){
        const attr = g.attributes[name], k = name==='uv'?2:3
        const dest = new T.BufferAttribute(new Float32Array(p.count*k),k)
        if(attr)for(let i=0;i<p.count;i++){
          if(k===2) dest.setXY(i,attr.getX(i),attr.getY(i))
          else dest.setXYZ(i,attr.getX(i),attr.getY(i),attr.getZ(i))
        }
        geo.setAttribute(name,dest)
      }
      geo.setIndex(g.index?g.index.clone():new T.BufferAttribute(Uint32Array.from({length:p.count},(_,i)=>i),1))
      if(o.matrixWorld.determinant()<0){
        const idx=geo.index.array
        for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]]
      }
      geo.applyMatrix4(o.matrixWorld)
      if(!g.attributes.normal)geo.computeVertexNormals()
      if(/Galvanizado/.test(m.name)){
        const {position:v,normal:n,uv} = geo.attributes
        for(let i=0;i<v.count;i++){
          const x=Math.abs(n.getX(i)), y=Math.abs(n.getY(i)), z=Math.abs(n.getZ(i))
          uv.setXY(i,1.8*(x>z&&x>y?v.getZ(i):v.getX(i)),1.8*(y>x&&y>z?v.getZ(i):v.getY(i)))
        }
      }
      geo.translate(-center.x,-center.y,-center.z)
      geo.computeBoundingBox()
      parts.push({name:o.name,box:geo.boundingBox})
      if(!batches.has(m))batches.set(m,[])
      batches.get(m).push(geo)
    })
    for(const [src,list] of batches){
      const mat = src.clone()
      mat.envMap = null
      mat.envMapIntensity = 1
      if(/Galvanizado/.test(src.name)){
        mat.color.setRGB(.63,.67,.71)
        mat.metalness=.87
        mat.roughness=mat.roughnessMap?1:.34
        mat.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor=clamp(.10+.80*roughnessFactor,.24,.53); diffuseColor.rgb*=1.34-roughnessFactor;')
        }
      }
      // En el tráiler la chapa antideslizante queda más oscura que las zancas.
      if(/Peldano/.test(src.name))mat.color.multiplyScalar(.5)
      const mesh=new T.Mesh(mergeGeometries(list),mat)
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    }
    const bounds=new T.Box3().setFromObject(group)
    floor.position.y=bounds.min.y-.003
    cyclorama.material.uniforms.floorY.value=floor.position.y
    const radius=bounds.getSize(new V()).length()*.53
    Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:.1,far:24})
    key.shadow.camera.updateProjectionMatrix()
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
    if(!model)return
    camera.aspect=surface.clientWidth/Math.max(1,surface.clientHeight)
    camera.updateProjectionMatrix()
    frame()
  }
  function release(){
    controls.dispose()
    studio.remove(model.group)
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
    studio.add(model.group)
    find('h2 span').textContent=kind==='escalera'?'Escalera 12 + 9':'Pasarela de 9 peldaños'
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
    const shadow=renderer.shadowMap, update=shadow.needsUpdate, auto=shadow.autoUpdate
    const exposure=renderer.toneMappingExposure, mapping=renderer.toneMapping
    renderer.getDrawingBufferSize(cyclorama.material.uniforms.size.value)
    try{
      shadow.autoUpdate=false
      shadow.needsUpdate=shadowDirty
      renderer.toneMapping=T.AgXToneMapping
      renderer.toneMappingExposure=1.75
      renderer.render(studio,camera)
      shadowDirty=false
      dirty=false
    }finally{
      renderer.toneMapping=mapping
      renderer.toneMappingExposure=exposure
      shadow.needsUpdate=update
      shadow.autoUpdate=auto
    }
  }
  function reset(){view.selectedIndex=0;frame()}
  view.onchange=frame
  find('.iback').onclick=close
  find('.iplans').onclick=()=>onPlans(kind)
  find('.ifit').onclick=reset
  const buttons=panel.querySelectorAll('.izoom')
  buttons[0].onclick=()=>zoom(1.25)
  buttons[1].onclick=()=>zoom(.8)
  return {get active(){return !!model},open,close,resize,render}
}
