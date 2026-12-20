import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createStudio, studioMaterial, worldGeometry } from './estudio.js'

// Manual de montaje de la escalera 12 + 9. La escalera se articula como la real:
// dos perfiles paralelos por lado que giran sobre los apoyos, con los peldaños
// siempre horizontales. Medidas en metros, en los ejes del conjunto a 45°.
const {clamp,lerp,smoothstep,degToRad} = T.MathUtils
const V = T.Vector3
const PIVOT = {A:[-.177,-.099],B:[.023,-.149]}   // ejes de giro de los dos perfiles
const PITCH = .315, SPAN = 6.565                 // paso entre taladros y pivote–apoyo superior
const GROUND = -.1885, LIFT = 1.1
const MIN = 35, MAX = 50, SAFE = 45              // recorrido de las patas y máximo recomendado
const AMBER = new T.Color(0xffd000)

const STEPS = [
  {title:'Escalera 12 + 9', text:'Casco, chaleco y arnés. Mide la altura y la distancia antes de empezar.', time:0},
  {title:'Perfiles', text:'Cuatro perfiles de doce sobre los dos apoyos inferiores.', time:2.6},
  {title:'Peldaños', text:'Doce, de abajo arriba. El 2, el 7 y el 12 llevan la placa del poste.', time:3.4},
  {title:'Unión', text:'El tramo de nueve se une con cuatro empalmes atornillados.', time:3.6},
  {title:'Barandillas', text:'Primero los postes. Después, el pasamanos y la barra intermedia.', time:3.6},
  {title:'Herrajes', text:'Cuatro bloqueos, las anillas de izado y los dos apoyos superiores.', time:2.6},
  {title:'Izado', text:'Cadena de cuatro ramales, enganchada a las anillas de los extremos.', time:3.4},
  {title:'Apoyo', text:'Apóyala en el forjado y fíjala con tornillos.', time:7},
  {title:'Bloqueo', text:'Destensa las cadenas despacio y encaja los cuatro bloqueos con el martillo.', time:2.6},
  {title:'Patas', text:'Extiende las patas hasta el suelo y sujétalas con su tirante.', time:4},
  {title:'Inclinación', text:'', time:1}
]
const LAST = STEPS.length-1

// Encuadres: puntos [x,y] que deben caber (a ambos lados) y dirección de la cámara,
// con otra más frontal para el móvil en vertical.
const flat = (x,top=1.25) => [[-.45,GROUND],[-.45,top],[x,top],[x,GROUND]]
const SLOPE = [[-.42,GROUND],[-.2,1.1],[4.5,5.75],[4.95,4.45],[3.5,GROUND]]
const SHOTS = [
  [{fit:SLOPE,dir:[-.8,.3,1],tall:[-1,.22,.8]}],
  [{fit:flat(3.85,.3),dir:[-.5,.5,1],tall:[-1,.75,.62]}],
  [{fit:flat(3.85,.3),dir:[-.6,.62,1],tall:[-1,.75,.5]}],
  [{fit:flat(6.6,.2),dir:[-.45,.5,1],tall:[-1,.62,.42]}],
  [{fit:flat(6.6),dir:[-.6,.36,1],tall:[-1,.5,.46]}],
  [{fit:flat(6.9),dir:[-.36,.3,1],tall:[-1,.5,.5]}],
  [{fit:[...flat(6.9),[3,3.9]],dir:[-.4,.16,1],tall:[-1,.22,.62]}],
  [{fit:[[-.45,GROUND],[2,6.2],[6.6,1],[5.5,5.6]],dir:[-.3,.12,1],tall:[-.75,.14,.8]},
   {at:.8,fit:[[4.2,4.15],[5.3,4.15],[4.2,4.95],[5.3,4.95]],dir:[-.55,.5,1],tall:[-.6,.55,1]}],
  [{fit:[[.35,.35],[1.2,.35],[.35,1.15],[1.2,1.15]],side:1,dir:[-.28,.12,1],tall:[-.3,.14,1]}],
  [{fit:[[.6,GROUND],[3.9,GROUND],[.9,1.9],[3.7,3.6]],dir:[-.5,.1,1],tall:[-.42,.1,1]}],
  [{fit:[...SLOPE,[5.5,4.45],[4.6,6]],dir:[-.12,.06,1],tall:[-.3,.08,1]}]
]

const ease = t => 1-Math.pow(1-clamp(t,0,1),4)
const soft = (t,a,b) => {const k=clamp((t-a)/(b-a),0,1);return k*k*k*(k*(k*6-15)+10)}
const along = deg => [Math.cos(degToRad(deg)),Math.sin(degToRad(deg))]
const slope = (s,deg) => {const a=along(deg),b=along(45);return [s*(a[0]-b[0]),s*(a[1]-b[1])]}

// Giro de una chapa con colisa: su eje, a una distancia e del pivote, pasa por el tornillo.
const SLOT = {
  brake:{e:.0496,sign:-1,pin:d=>{const [c,s]=along(d);return [.2-PITCH*c,-.05-PITCH*s]}},
  strut:{e:-.035,sign:1,pin:d=>{const [c,s]=along(d);return [2*PITCH*c,2*PITCH*s-.4]}}
}
function slotAngle({e,sign,pin},deg){
  const turn=d=>{const [x,y]=pin(d);return Math.atan2(y,x)-Math.atan2(sign*Math.sqrt(x*x+y*y-e*e),e)}
  const a=turn(deg)-turn(45)
  return Math.atan2(Math.sin(a),Math.cos(a))
}

// Qué pieza es, cómo se mueve y en qué paso llega. `path` son desplazamientos de
// entrada [x,y,z,a,b]; a y b, el tramo de la animación en el que se recorren.
const tread = k => k<12?.2227*k:2.6764+.2227*(k-12)
const reach = k => Math.SQRT2*(tread(k)+.0785)
const PARTS = [
  [/^Pie_/, (c,z)=>({key:'pie'+z,move:'fixed',step:1,path:[[0,.45,0,0,.35]]})],
  [/^Zanca_inf/, (c,z,p)=>({key:'inf'+p+z,move:p,step:1,path:[[0,0,z*.9,p==='A'?.25:.45,p==='A'?.75:1]]})],
  [/^Zanca_sup/, (c,z,p)=>({key:'sup'+p,move:p,step:3,path:[[1.3,0,0,.25,.75]]})],
  [/^(Peldano|Lateral|Casquillo|Placa_poste_A|(Tornillo|Tuerca)_M10)/, c=>{
    const k=Math.round((c.y+.029)/.2227)
    return {key:'peldano'+k,move:'slide',s:reach(k),step:k<12?2:3,
      path:[k<12?[0,.8,0,k*.055,k*.055+.36]:[1.3,0,0,.25,.75]]}
  }],
  [/^Empalme/, (c,z,p)=>({key:'empalme'+p+z,move:p,step:3,path:[[0,0,z*.4,0,.3]]})],
  [/^(Tornillo|Tuerca)_(Empalme|Lateral)/, (c,z,p)=>({key:'perno'+p,move:p,step:3,path:[[0,0,z*.3,.75,1]]})],
  [/^(Poste|Placa_poste_B|Tuerca_poste)/, c=>{
    const k=Math.round((c.x+.03)/.2227)
    return {key:'poste'+k,move:'slide',s:reach(k),step:4,path:[[0,.9,0,k*.008,k*.008+.36]]}
  }],
  [/^(Pasamanos|Soporte|Tapon)/, (c,z)=>rail('pasamanos',c,z,1.18,[0,.5,0,.38,.72])],
  [/^Rodillera/, (c,z)=>rail('barra',c,z,.78,[0,0,z*.5,.62,1])],
  [/^Brazo/, (c,z)=>({key:'bloqueo'+(c.x<2)+z,move:'brake',s:reach(c.x<2?4:16),step:5,also:8,path:[[0,0,z*.5,0,.45]]})],
  [/^Anilla/, (c,z)=>{
    const end=c.x<1||c.x>3.5
    return {key:'anilla'+end+z,move:'A',step:5,also:end?6:0,path:[[0,0,z*.4,.25,.7]]}
  }],
  [/^Apoyo_superior/, ()=>({key:'apoyo',move:'slide',s:SPAN,step:5,also:7,path:[[.7,0,0,.5,1]]})],
  [/^Anclaje/, ()=>({key:'anclaje',move:'slide',s:SPAN,step:7,path:[[0,.25,0,.86,1]]})],
  [/^(Pata_ext|Collarin|Cruz|Palomilla|Tuerca_pata)/, c=>leg('slide',c)],
  [/^(Pata_tel|Tope|Placa_base)/, c=>leg('foot',c)],
  [/^Estabilizador/, (c,z)=>({key:'tirante'+(c.x<2.6)+z,move:'strut',s:reach(c.x<2.6?6:13),step:9,path:[[0,0,z*-.35,.7,1]]})]
]
function rail(name,c,z,height,path){
  const low=c.x<2.45, k=low?1:13
  return {key:name+low+z,move:'rail',s:reach(k),step:4,path:[path],pivot:[tread(k)-.03,tread(k)-.089+height]}
}
function leg(move,c){
  const short=c.x<2.6, late=short?0:.12
  const path=[[1,0,0,late,late+.4]]
  if(move==='foot')path.push([0,short?.28:.22,0,.46,.72])
  return {key:'pata'+move+short,move,s:reach(short?8:15),step:9,path}
}

// Desplazamiento y giro de un conjunto para una inclinación dada.
function place(g,deg){
  let w=[0,0], r=0, c=[0,0]
  if(PIVOT[g.move]){r=degToRad(deg-45);c=PIVOT[g.move]}
  else if(g.move!=='fixed'){
    w=slope(g.s,deg)
    if(g.move==='foot')w[1]=0
    else if(g.move==='rail'){r=degToRad(deg-45);c=g.pivot}
    else if(SLOT[g.move]){
      r=slotAngle(SLOT[g.move],deg)
      c=PIVOT[g.move==='strut'?'B':'A'].map(v=>v+g.s/Math.SQRT2)
    }
  }
  const cos=Math.cos(r), sin=Math.sin(r)
  return {x:c[0]+w[0]-cos*c[0]+sin*c[1],y:c[1]+w[1]-sin*c[0]-cos*c[1],r}
}

export function createManual({root,renderer,inspection}){
  const panel=document.createElement('section')
  panel.id='manual'
  panel.hidden=true
  panel.setAttribute('role','dialog')
  panel.setAttribute('aria-modal','true')
  panel.setAttribute('aria-label','Manual de montaje')
  panel.innerHTML=`
    <style>
      #manual{position:fixed;inset:0;z-index:25;color:#fff;font:400 15px/1.5 Montserrat,"Century Gothic",Avenir,sans-serif;touch-action:none;
        --l:max(clamp(20px,4vw,56px),env(safe-area-inset-left));--r:max(clamp(20px,4vw,56px),env(safe-area-inset-right))}
      #manual[hidden],#manual [hidden]{display:none}
      #manual .orbit{position:absolute;inset:0;touch-action:none;cursor:grab}
      #manual .orbit:active{cursor:grabbing}
      #manual .veil{position:absolute;inset:0;background:#30333a;opacity:0;pointer-events:none;transition:opacity .22s}
      #manual.dip .veil{opacity:1}
      #manual .shade{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .8s;background:linear-gradient(0deg,#1b1f25e6,#1b1f25c4 25%,#1b1f2500 42%)}
      #manual.near .shade{opacity:1}
      #manual .mclose{filter:drop-shadow(0 0 5px #1b1f25)}
      #manual button{all:unset;box-sizing:border-box;cursor:pointer;touch-action:manipulation;display:grid;place-items:center;min-width:48px;height:48px;-webkit-tap-highlight-color:transparent}
      #manual button:focus-visible,#manual input:focus-visible{outline:1px solid #ffcb35;outline-offset:2px}
      #manual svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
      #manual .mclose{position:absolute;top:max(12px,env(safe-area-inset-top));right:calc(var(--r) - 11px)}
      #manual .mfoot{position:absolute;left:var(--l);right:var(--r);bottom:max(14px,env(safe-area-inset-bottom));pointer-events:none;display:flex;flex-direction:column;gap:16px}
      #manual .mtext{border-left:2px solid #ffcb35;padding:1px 0 1px 18px;max-width:560px;min-height:78px;transition:opacity .22s}
      #manual.dip .mtext{opacity:0}
      #manual h2{margin:0 0 7px;font-weight:300;font-size:clamp(20px,2.6vw,30px);line-height:1.2;letter-spacing:.16em;text-transform:uppercase}
      #manual p{margin:0;color:#dfe4ea;max-width:38ch;text-wrap:pretty}
      #manual .mbar{display:flex;align-items:center;gap:8px;margin:0 -11px;pointer-events:auto}
      #manual .mrail{flex:1;display:flex}
      #manual .mrail button{flex:1;min-width:0;padding:0 2px}
      #manual .mrail i{display:block;width:100%;height:2px;background:#ffffff3d;overflow:hidden;transition:background .2s}
      #manual .mrail button:hover i{background:#ffffff80}
      #manual .mrail b{display:block;height:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0)}
      #manual .mrail [aria-current=step] b{background:#ffcb35}
      #manual .mprev:disabled{opacity:.25;cursor:default}
      #manual .mtilt{pointer-events:auto;display:flex;align-items:center;gap:20px;max-width:420px}
      #manual output{font-weight:300;font-size:22px;font-feature-settings:"tnum";white-space:nowrap}
      #manual input{-webkit-appearance:none;appearance:none;flex:1;min-width:0;height:44px;margin:0;background:transparent;cursor:pointer;touch-action:none}
      #manual input::-webkit-slider-runnable-track{height:2px;background:linear-gradient(90deg,#fffc 66.6%,#ffffff3d 66.6%)}
      #manual input::-moz-range-track{height:2px;background:linear-gradient(90deg,#fffc 66.6%,#ffffff3d 66.6%)}
      #manual input::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;margin-top:-9px;border-radius:50%;background:#ffcb35;border:0}
      #manual input::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:#ffcb35;border:0}
      #manual dl{display:flex;gap:clamp(20px,4vw,44px);margin:10px 0 0}
      #manual dl div{display:flex;flex-direction:column-reverse}
      #manual dt{font-size:12px;color:#ccd3db}
      #manual dd{margin:0;font-weight:300;font-size:19px;white-space:nowrap}
      @media(min-aspect-ratio:21/20){#manual .shade{background:linear-gradient(0deg,#1b1f25d9,#1b1f2500 18%),radial-gradient(ellipse 62% 52% at 0 0,#1b1f25f0 35%,#1b1f2500)}#manual .mtext{position:fixed;left:var(--l);top:max(26px,env(safe-area-inset-top))}}
      @media(max-height:500px){
        #manual .mfoot{gap:4px;bottom:max(4px,env(safe-area-inset-bottom))}
        #manual .mtext{max-width:270px;min-height:0}
        #manual h2{font-size:18px;letter-spacing:.12em}
        #manual p{font-size:13px}
        #manual dl{gap:16px}
        #manual dd{font-size:15px}
        #manual dt{font-size:11px}
        #manual .mtilt{gap:12px}
        #manual output{font-size:16px}
      }
      @media(prefers-reduced-motion:reduce){#manual .veil,#manual .mtext{transition:none}}
    </style>
    <div class="orbit" aria-label="Arrastra para girar y pellizca para acercar"></div>
    <div class="shade"></div>
    <div class="veil"></div>
    <button class="mclose" type="button" aria-label="Cerrar el manual"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button>
    <div class="mfoot">
      <div class="mtext">
        <div aria-live="polite"><h2></h2><p></p></div>
        <div class="mlimits" hidden>
          <div class="mtilt"><input type="range" min="${MIN}" max="${MAX}" step=".5" value="${SAFE}" aria-label="Inclinación"><output></output></div>
          <dl><div><dt>por punto</dt><dd>150 kg</dd></div><div><dt>repartida</dt><dd>100 kg/m²</dd></div><div><dt>revisión</dt><dd>7 días</dd></div></dl>
        </div>
      </div>
      <nav class="mbar" aria-label="Pasos">
        <button class="mprev" type="button" aria-label="Paso anterior"><svg viewBox="0 0 24 24"><path d="M20 12H4m6-6-6 6 6 6"/></svg></button>
        <div class="mrail"></div>
        <button class="mnext" type="button"><svg viewBox="0 0 24 24"></svg></button>
      </nav>
    </div>`
  document.body.append(panel)
  const find=s=>panel.querySelector(s)
  const surface=find('.orbit'), tilt=find('input'), next=find('.mnext')
  const marks=STEPS.map((s,i)=>{
    const b=document.createElement('button')
    b.type='button'
    b.title=s.title
    b.setAttribute('aria-label',i?`Paso ${i}: ${s.title}`:'Inicio')
    b.innerHTML='<i><b></b></i>'
    b.onclick=()=>go(i)
    find('.mrail').append(b)
    return b
  })
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  const camera=new T.PerspectiveCamera(32,1,.05,110)
  const up=new V(0,1,0), to=new V()
  let studio=null, ladder, parts, chains, slab, controls=null
  let step=0, clock=0, dirty=false, tween=null, shot=0, opener=null, pending=0, below=false

  // La geometría se prepara la primera vez y se conserva para las siguientes.
  function build(){
    const source=root.getObjectByName('Escalera_12mas9')
    source.updateWorldMatrix(true,true)
    const inverse=source.matrixWorld.clone().invert(), groups=new Map(), matrix=new T.Matrix4()
    studio=createStudio(renderer)
    ladder=new T.Group()
    ladder.position.set(-2.4,-2.78,0)
    studio.scene.add(ladder)
    studio.ground(GROUND-.003-2.78,6)
    const ruleFor=name=>PARTS.find(([test])=>test.test(name))
    const add=(name,geo,material)=>{
      const rule=ruleFor(name)
      if(!rule){console.warn('Pieza sin paso de montaje:',name);return}
      geo.computeBoundingBox()
      const c=geo.boundingBox.getCenter(new V()), z=c.z<0?-1:1
      const info=rule[1](c,z,c.y-c.x>-.05?'A':'B')
      if(!groups.has(info.key))groups.set(info.key,{...info,lots:new Map()})
      const {lots}=groups.get(info.key)
      if(!lots.has(material))lots.set(material,[])
      lots.get(material).push(geo)
    }
    let steel
    source.traverse(o=>{
      if(!o.isMesh)return
      if(/Galvanizado/.test(o.material.name))steel=o.material
      // Las piezas con dos acabados llegan como un grupo con una malla por material.
      add(ruleFor(o.name)?o.name:o.parent.name,worldGeometry(o,matrix.multiplyMatrices(inverse,o.matrixWorld)),o.material)
    })
    for(const z of [-.508,.508])for(const x of [4.806,4.906]){
      add('Anclaje',new T.CylinderGeometry(.013,.013,.011,6).translate(x,4.4635,z),steel)
    }
    parts=[...groups.values()].map(({lots,...info})=>{
      const node=new T.Group()
      const skins=[...lots].map(([src,list])=>{
        const mat=studioMaterial(src)
        const mesh=new T.Mesh(mergeGeometries(list),mat)
        mesh.castShadow=mesh.receiveShadow=true
        node.add(mesh)
        return {mat,mesh,color:mat.color.clone(),metalness:mat.metalness}
      })
      ladder.add(node)
      return {...info,node,skins}
    })
    // Cadena de cuatro ramales con su gancho.
    const link=new T.CylinderGeometry(.009,.009,1,8).translate(0,.5,0)
    const yellow=new T.MeshStandardMaterial({color:AMBER,roughness:.55,metalness:.1,transparent:true})
    chains={node:new T.Group(),mat:yellow,hook:new T.Group(),links:[]}
    for(const [x,y] of [[-.135,.016],[4.324,4.474]])for(const z of [-.476,.476]){
      const mesh=new T.Mesh(link,yellow)
      chains.links.push({mesh,x,y,z,end:new V()})
      chains.node.add(mesh)
    }
    chains.hook.add(
      new T.Mesh(new T.TorusGeometry(.075,.016,10,28,4.9).rotateZ(-2.2),yellow),
      new T.Mesh(new T.CylinderGeometry(.07,.09,.2,20).translate(0,.2,0),yellow))
    chains.node.add(chains.hook)
    slab=new T.Mesh(new T.BoxGeometry(1,1,1.8).translate(.5,-.5,0),new T.MeshStandardMaterial({color:0x2b2e33,roughness:.95}))
    slab.castShadow=slab.receiveShadow=true
    ladder.add(chains.node,slab)
  }

  // Estado completo de la escena en un instante del paso actual.
  function state(t){
    const s={deg:step>0&&step<7?0:45,lift:0,chain:0,slab:step>7?1:0}
    if(step===6){s.lift=LIFT*soft(t,.35,1);s.chain=soft(t,0,.3)}
    if(step===7){
      s.deg=45*soft(t,.02,.42)
      s.slab=soft(t,.34,.52)
      s.lift=LIFT*(1-soft(t,.5,.76))
      s.chain=1
    }
    if(step===8)s.chain=1-soft(t,0,.35)
    if(step===LAST)s.deg=lerp(45,+tilt.value,soft(t,0,.5))
    return s
  }
  function pose(){
    const t=STEPS[step].time?clamp(clock/STEPS[step].time,0,1):1, s=state(t)
    for(const g of parts){
      const p=place(g,s.deg)
      let x=p.x, y=p.y+s.lift, z=0
      let shown=(step?g.step<=step:g.key!=='anclaje')?1:0
      if(g.step===step)for(const [i,[dx,dy,dz,a,b]] of g.path.entries()){
        const k=(t-a)/(b-a), left=1-ease(k)
        x+=dx*left
        y+=dy*left
        z+=dz*left
        if(!i)shown=smoothstep(k,0,.35)
      }
      g.node.visible=shown>0
      if(!shown)continue
      g.node.position.set(x,y,z)
      g.node.rotation.z=p.r
      // Ámbar mientras la pieza es la protagonista; vuelve a acero en el paso siguiente.
      const stars=n=>n>0&&(g.step===n||g.also===n)
      const glow=g.step===step?1:stars(step)?soft(clock,0,.6):stars(step-1)?1-soft(clock,0,.7):0
      for(const {mat,mesh,color,metalness} of g.skins){
        mat.color.copy(color).lerp(AMBER,glow*.92)
        mat.metalness=lerp(metalness,.25,glow)
        mat.opacity=shown
        if(mat.transparent!==shown<1){mat.transparent=shown<1;mat.needsUpdate=true}
        mesh.castShadow=shown>.5
      }
    }
    chains.node.visible=s.chain>.001
    if(chains.node.visible){
      chains.mat.opacity=s.chain
      const r=place({move:'A'},s.deg), c=Math.cos(r.r), n=Math.sin(r.r)
      const hook=chains.hook.position.set(0,2.6,0)
      for(const {end,x,y,z} of chains.links){
        end.set(r.x+c*x-n*y,r.y+n*x+c*y+s.lift,z)
        hook.addScaledVector(end,.25)
      }
      for(const {mesh,end} of chains.links){
        to.subVectors(hook,end)
        mesh.position.copy(end)
        mesh.scale.y=to.length()
        mesh.quaternion.setFromUnitVectors(up,to.normalize())
        mesh.castShadow=s.chain>.5
      }
    }
    slab.visible=s.slab>.001
    if(slab.visible){
      // Al apoyar, la escalera aún puede estar girando: el forjado ya está en su sitio.
      const [c,n]=along(step===7?45:s.deg), top=PIVOT.B[1]+SPAN*n-.04
      slab.scale.set(.95,(top-GROUND)*s.slab,1)
      slab.position.set(PIVOT.B[0]+SPAN*c+.005,GROUND+(top-GROUND)*s.slab,0)
    }
    marks.forEach((b,i)=>{b.querySelector('b').style.transform=`scaleX(${i<step?1:i===step?t:0})`})
  }

  // Cámara: encuadra los puntos del plano en el hueco libre sobre el texto.
  function aim(){
    const {fit,dir,tall,side}=SHOTS[step][shot]
    const w=Math.max(1,surface.clientWidth), h=Math.max(1,surface.clientHeight)
    const wide=w/h>=1.05
    // En apaisado el texto va arriba; las vistas en plano ocupan ese ancho y lo esquivan.
    const text=find('.mtext').getBoundingClientRect()
    const top=wide&&step&&step<6?text.bottom+8:wide?24:60, bottom=wide?find('.mbar').offsetHeight+30:h-find('.mfoot').getBoundingClientRect().top+14
    camera.aspect=w/h
    camera.setViewOffset(w,h,0,(bottom-top)/2,w,h)
    const axis=new V(...tall).lerp(new V(...dir),clamp((w/h-.7)/.7,0,1)).normalize()
    const right=new V().crossVectors(up,axis).normalize(), high=new V().crossVectors(axis,right)
    const tan=Math.tan(camera.fov*Math.PI/360)
    const tx=tan*camera.aspect*.9, ty=tan*Math.max(.3,(h-top-bottom)/h)
    const points=fit.flatMap(([x,y])=>(side?[.475]:[-.54,.54]).map(z=>new V(x,y,z).add(ladder.position)))
    // Centro en pantalla y distancia mínima, afinados en unas pocas iteraciones.
    const target=new T.Box3().setFromPoints(points).getCenter(new V()), v=new V()
    let dist=10
    for(let i=0;i<8;i++){
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9
      for(const p of points){
        v.subVectors(p,target)
        const d=Math.max(.1,dist-v.dot(axis)), x=v.dot(right)/d, y=v.dot(high)/d
        x0=Math.min(x0,x);x1=Math.max(x1,x)
        y0=Math.min(y0,y);y1=Math.max(y1,y)
      }
      target.addScaledVector(right,(x0+x1)/2*dist).addScaledVector(high,(y0+y1)/2*dist)
      dist*=Math.max((x1-x0)/2/tx,(y1-y0)/2/ty)
    }
    return {target,axis,dist}
  }
  function look({target,axis,dist}){
    controls.target.copy(target)
    camera.position.copy(target).addScaledVector(axis,dist)
    controls.update()
    dirty=true
  }
  function frame(moving){
    const end=aim()
    if(!moving||reduced.matches){tween=null;look(end);return}
    const from=camera.position.clone().sub(controls.target)
    tween={t:0,end,target:controls.target.clone(),dist:from.length(),axis:from.normalize()}
  }

  function show(i,moving){
    step=i
    clock=reduced.matches?Math.max(STEPS[i].time,.7):0
    shot=reduced.matches?SHOTS[i].length-1:0
    const last=i===LAST
    panel.classList.toggle('near',i>6&&!last)
    find('h2').textContent=STEPS[i].title
    find('p').textContent=STEPS[i].text
    find('p').hidden=last
    find('.mlimits').hidden=!last
    if(last){tilt.value=SAFE;measure()}
    marks.forEach((b,k)=>k===i?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'))
    find('.mprev').disabled=!i
    next.setAttribute('aria-label',last?'Volver al inicio':i?'Paso siguiente':'Empezar')
    next.firstElementChild.innerHTML=last?'<path d="M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4"/>':'<path d="M4 12h16m-6-6 6 6-6 6"/>'
    frame(moving)
  }
  // Avanzar desde un paso terminado es continuo; cualquier otro salto pasa por un fundido.
  function go(i){
    i=clamp(i,0,LAST)
    clearTimeout(pending)
    const still=!panel.classList.contains('dip')
    if(still&&step&&i===step+1&&clock>=STEPS[step].time){show(i,true);return}
    if(reduced.matches){show(i,false);return}
    panel.classList.add('dip')
    pending=setTimeout(()=>{show(i,false);panel.classList.remove('dip')},230)
  }
  const forward=()=>go(step===LAST?0:step+1)
  const comma=(n,d)=>n.toFixed(d).replace('.',',')
  function measure(){
    const deg=+tilt.value, out=find('output')
    out.textContent=`${comma(deg,deg%1?1:0)}° · ${comma(SPAN*Math.sin(degToRad(deg)),2)} m`
    out.style.color=deg>SAFE?'#ffcb35':''
    tilt.setAttribute('aria-valuetext',`${comma(deg,deg%1?1:0)} grados${deg>SAFE?', por encima de lo recomendado':''}`)
    dirty=true
  }

  function render(dt){
    const before=clock
    clock=Math.min(clock+dt,Math.max(STEPS[step].time,.7))
    const coming=SHOTS[step][shot+1]
    if(coming&&clock>=coming.at*STEPS[step].time){shot++;frame(true)}
    if(tween){
      const {end,...w}=tween
      tween.t=Math.min(1,w.t+dt/1.5)
      const k=soft(tween.t,0,1)
      const done=tween.t===1
      look({target:w.target.clone().lerp(end.target,k),axis:w.axis.clone().lerp(end.axis,k).normalize(),dist:lerp(w.dist,end.dist,k)})
      if(done)tween=null
    }
    if(clock===before&&!dirty)return
    pose()
    studio.render(camera,true)
    dirty=false
  }
  // En captura, para que ni la nave ni la inspección reciban estas teclas.
  function keys(e){
    e.stopPropagation()
    const slide=e.target===tilt&&e.key.startsWith('Arrow')
    const act=!slide&&{Escape:close,ArrowRight:forward,ArrowLeft:()=>go(step-1)}[e.key]
    if(act){e.preventDefault();act();return}
    if(e.key==='Tab'){
      const list=[...panel.querySelectorAll('button:not(:disabled),input')].filter(b=>b.offsetParent)
      const edge=e.shiftKey?list[0]:list.at(-1)
      if(document.activeElement===edge){e.preventDefault();(e.shiftKey?list.at(-1):list[0]).focus()}
    }
  }
  function open(){
    if(controls)return
    opener=document.activeElement
    if(!studio)build()
    below=!!inspection()?.active
    if(below)inspection().suspend(true)
    panel.hidden=false
    controls=new OrbitControls(camera,surface)
    Object.assign(controls,{minDistance:.4,maxDistance:45,maxPolarAngle:Math.PI/2+.04,rotateSpeed:.7})
    controls.addEventListener('change',()=>{dirty=true})
    controls.addEventListener('start',()=>{tween=null})
    show(0,false)
    window.addEventListener('keydown',keys,true)
    document.dispatchEvent(new Event('inspectionchange'))
    next.focus({preventScroll:true})
  }
  function close(){
    if(!controls)return
    clearTimeout(pending)
    panel.classList.remove('dip')
    controls.dispose()
    controls=tween=null
    panel.hidden=true
    window.removeEventListener('keydown',keys,true)
    if(below)inspection().suspend(false)
    document.dispatchEvent(new Event('inspectionchange'))
    opener?.focus?.({preventScroll:true})
  }
  tilt.oninput=measure
  next.onclick=forward
  find('.mprev').onclick=()=>go(step-1)
  find('.mclose').onclick=close
  return {get active(){return !!controls},open,close,render,resize(){if(controls)frame(false)}}
}

// Rótulo junto al arranque de la escalera. Solo existe de cerca y de frente.
const FOOT={x0:-4.2,x1:-1.6,z0:-4.55,z1:-3.45}
export function createManualLabel({cam,walker,hud,open}){
  const label=document.createElement('button')
  label.id='build'
  label.type='button'
  label.tabIndex=-1
  label.setAttribute('aria-label','Ver el montaje')
  label.innerHTML='<i></i><span>VER MONTAJE</span><kbd>E</kbd>'
  hud.prepend(label)
  label.onclick=open
  const point=new V()
  let near=false
  function facing(){
    const {x,y,z}=cam.position
    const gap=Math.hypot(x-clamp(x,FOOT.x0,FOOT.x1),z-clamp(z,FOOT.z0,FOOT.z1))
    if(y>2.1||gap<.05||gap>(near?2:1.6)||(walker.walking&&!walker.grounded))return false
    const a=Math.atan2(x-clamp(x,FOOT.x0+.4,FOOT.x1),z+4)-cam.rotation.y
    return Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<degToRad(near?50:36)
  }
  function update(){
    const now=facing()
    if(now!==near){
      near=now
      label.className=near?'near':''
      label.tabIndex=near?0:-1
      if(near)document.getElementById('hint').hidden=true
    }
    if(!near)return
    point.set(clamp(cam.position.x,FOOT.x0+.5,FOOT.x1),1.35,-4).project(cam)
    const w=label.offsetWidth, h=label.offsetHeight
    const x=clamp((point.x+1)/2*innerWidth-w/2,12,innerWidth-w-12)
    const y=clamp((1-point.y)/2*innerHeight-h/2,76,Math.max(76,innerHeight*.58-h))
    label.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
  }
  return {update,open(){if(!near)return false;open();return true}}
}
