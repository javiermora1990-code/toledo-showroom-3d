// Consulta de planos: carrusel con miniaturas, zoom y giro de la lámina.
// Alturas a 35° y 50° y peso, tal como figuran en cada plano (mm y kg).
const PLANS = [
  {id:'102', name:'6 peldaños', low:1053, high:1406, kg:86.08, bridge:true},
  {id:'101', name:'9 peldaños', low:1595, high:2130, kg:118.44, bridge:true},
  {id:'103', name:'12 peldaños', low:2137, high:2854, kg:156.56, bridge:true},
  {id:'104', name:'12 peldaños', mix:'6 + 6', low:2139, high:2857, kg:166.27},
  {id:'105', name:'15 peldaños', mix:'9 + 6', low:2681, high:3581, kg:228.29},
  {id:'106', name:'18 peldaños', mix:'9 + 9', low:3223, high:4305, kg:260.64},
  {id:'107', name:'21 peldaños', mix:'12 + 9', low:3766, high:5029, kg:338.35},
  {id:'108', name:'24 peldaños', mix:'12 + 12', low:4308, high:5753, kg:376.47}
]
const src = (i,size) => `./planos/${PLANS[i].id}-${size}.webp`
const metres = mm => (Math.round(mm/10)/100).toFixed(2).replace('.',',')
const clamp = (v,a,b) => Math.min(b,Math.max(a,v))
const RATIO = 4200/2970, MAX = 9

export function createPlans(){
  const panel = document.createElement('section')
  panel.id = 'plans'
  panel.hidden = true
  panel.setAttribute('role','dialog')
  panel.setAttribute('aria-modal','true')
  panel.setAttribute('aria-label','Planos técnicos')
  panel.innerHTML = `
    <style>
      #plans{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;color:#fff;touch-action:none;overflow:hidden;background:radial-gradient(circle at 56% 46%,#3f4043,#2b2f33 55%,#13181e)}
      #plans[hidden]{display:none}
      #plans button{color:#fff;background:#111e2eef;min-height:44px;min-width:44px;font:600 14px Arial;cursor:pointer;border:1px solid #ffffff44;border-radius:12px;padding:0 12px;touch-action:manipulation;box-shadow:none}
      #plans button:focus-visible{outline:2px solid #ffcb35;outline-offset:2px}
      #plans .phead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 8px max(14px,env(safe-area-inset-left))}
      #plans h2{margin:0;border-left:3px solid #ffcb35;padding-left:10px;font-size:clamp(16px,3vw,21px);line-height:1.2}
      #plans h2 small{display:block;letter-spacing:1.4px;font-size:9px;color:#c4d2e0;margin-bottom:3px}
      #plans .pdata{margin:5px 0 0 13px;font-size:12px;line-height:1.5;color:#dde5ec}
      #plans .pclose{background:#ffcb35;color:#14202d;border-color:transparent;flex:none}
      #plans .pstage{position:relative;flex:1;min-height:0;overflow:hidden;cursor:grab}
      #plans .pstage.drag{cursor:grabbing}
      #plans .ptrack{position:absolute;inset:0}
      #plans .pslide{position:absolute;left:50%;top:50%;transform-origin:50% 50%}
      #plans .pslide img{display:block;width:100%;height:100%;background:#fff;border-radius:3px;box-shadow:0 12px 40px #0009;user-select:none;-webkit-user-drag:none;pointer-events:none}
      #plans .anim,#plans .anim .pslide{transition:.32s cubic-bezier(.22,.8,.3,1);transition-property:transform,width,height}
      #plans .pnav{position:absolute;top:50%;margin-top:-26px;width:48px;height:52px;font-size:24px;padding:0;z-index:2}
      #plans .pprev{left:max(14px,env(safe-area-inset-left))}#plans .pnext{right:max(14px,env(safe-area-inset-right))}
      #plans .pnav:disabled{opacity:.25;cursor:default}
      #plans .ptools{display:flex;justify-content:center;gap:8px;padding:8px 12px}
      #plans .ptools .sq{font-size:21px;padding:0}
      #plans .pstrip{display:flex;gap:8px;overflow-x:auto;overscroll-behavior:contain;touch-action:pan-x;scrollbar-width:none;padding:4px max(14px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
      #plans .pstrip::-webkit-scrollbar{display:none}
      #plans .pstrip button{flex:none;width:104px;padding:4px;border-radius:9px;font-size:12px;line-height:1.35;touch-action:pan-x;opacity:.72}
      #plans .pstrip button:first-child{margin-left:auto}#plans .pstrip button:last-child{margin-right:auto}
      #plans .pstrip img{display:block;width:100%;aspect-ratio:1.414;background:#fff;border-radius:5px;margin-bottom:4px;pointer-events:none}
      #plans .pstrip [aria-current=true]{opacity:1;border-color:#ffcb35;box-shadow:0 0 0 1px #ffcb35}
      @media(max-width:699px),(pointer:coarse){#plans .pnav{display:none}}
      @media(max-height:500px){
        #plans .pnav{display:none}
        #plans .phead{padding-bottom:2px;padding-top:max(6px,env(safe-area-inset-top))}
        #plans .ptools{position:absolute;right:max(14px,env(safe-area-inset-right));top:58px;flex-direction:column;padding:0;z-index:3}
        #plans .pstrip{padding-bottom:max(6px,env(safe-area-inset-bottom))}
        #plans .pstrip button{width:auto;min-height:36px;padding:0 10px}#plans .pstrip img{display:none}
        #plans .pdata{margin-top:2px}
      }
    </style>
    <div class="phead">
      <div aria-live="polite"><h2><small></small><span></span></h2><p class="pdata"></p></div>
      <button class="pclose" type="button">✕ Cerrar</button>
    </div>
    <div class="pstage" aria-label="Plano. Desliza para cambiar y pellizca para ampliar">
      <div class="ptrack"></div>
      <button class="pnav pprev" type="button" aria-label="Plano anterior">‹</button>
      <button class="pnav pnext" type="button" aria-label="Plano siguiente">›</button>
    </div>
    <div class="ptools">
      <button class="sq pout" type="button" aria-label="Alejar">−</button>
      <button class="sq pin" type="button" aria-label="Acercar">+</button>
      <button class="pturn" type="button">⟳ Girar</button>
      <button class="pfit" type="button">Ajustar</button>
    </div>
    <div class="pstrip" aria-label="Elegir plano"></div>`
  document.body.append(panel)
  const $ = s => panel.querySelector(s)
  const stage = $('.pstage'), track = $('.ptrack'), strip = $('.pstrip')
  let index = 0, zoom = 1, x = 0, y = 0, turn = 0, shift = 0
  let W = 1, H = 1, opener = null, raf = 0

  const slides = PLANS.map((p,i) => {
    const box = document.createElement('div'), img = new Image()
    box.className = 'pslide'
    img.alt = `Plano de la escalera de ${p.name}${p.mix?` (${p.mix})`:''}`
    img.draggable = false
    box.append(img)
    track.append(box)
    return {box,img,size:''}
  })
  const thumbs = PLANS.map((p,i) => {
    const b = document.createElement('button'), img = new Image()
    b.type = 'button'
    img.alt = ''
    b.append(img,p.mix||p.name)
    b.setAttribute('aria-label',`${p.name}${p.mix?` (${p.mix})`:''}`)
    b.onclick = () => go(i)
    strip.append(b)
    return {b,img}
  })

  // Tamaño de la lámina encajada en el visor, teniendo en cuenta el giro.
  function sheet(){
    const side = turn%180 !== 0
    const aw = W-(W>699&&matchMedia('(pointer:fine)').matches?150:24), ah = H-16
    const w = side ? Math.min(ah,aw*RATIO) : Math.min(aw,ah*RATIO)
    return {w,h:w/RATIO,vw:side?w/RATIO:w,vh:side?w:w/RATIO}
  }
  function limit(){
    const s = sheet()
    const mx = Math.max(0,(s.vw*zoom-W)/2+20), my = Math.max(0,(s.vh*zoom-H)/2+20)
    x = zoom>1 ? clamp(x,-mx,mx) : 0
    y = zoom>1 ? clamp(y,-my,my) : 0
  }
  function load(i,size){
    const s = slides[i]
    if(!s||s.size===size||s.size==='g')return
    s.size = size
    if(size==='m'){s.img.src = src(i,'m');return}
    // La lámina de detalle sustituye a la ligera solo cuando ya está lista.
    const big = new Image()
    big.src = src(i,'g')
    big.decode().then(()=>{s.img.src = big.src},()=>{if(s.size==='g')s.size = 'm'})
  }
  function paint(){
    raf = 0
    const s = sheet()
    track.style.transform = `translate(${-index*W+shift}px,0)`
    slides.forEach((o,i)=>{
      const near = i===index||(zoom===1&&Math.abs(i-index)<2)
      o.box.style.visibility = near?'visible':'hidden'
      if(!near)return
      const on = i===index
      // Ampliar por tamaño y no con scale(): así el navegador redibuja las líneas nítidas.
      o.box.style.width = s.w*(on?zoom:1)+'px'
      o.box.style.height = s.h*(on?zoom:1)+'px'
      o.box.style.transform = `translate(${i*W+(on?x:0)}px,${on?y:0}px) translate(-50%,-50%) rotate(${turn}deg)`
    })
    $('.pout').disabled = zoom<=1
    if(zoom*s.w*devicePixelRatio>1500)load(index,'g')
  }
  const draw = () => {raf = raf||requestAnimationFrame(paint)}
  const smooth = on => track.classList.toggle('anim',on&&!matchMedia('(prefers-reduced-motion:reduce)').matches)

  function reveal(behavior){
    const b = thumbs[index].b
    strip.scrollTo({left:b.offsetLeft-strip.offsetLeft-(strip.clientWidth-b.offsetWidth)/2,behavior})
  }
  function go(i){
    index = clamp(i,0,PLANS.length-1)
    zoom = 1;x = y = shift = 0
    const p = PLANS[index]
    $('h2 small').textContent = `PLANO ${index+1} DE ${PLANS.length} · PRT05-11-${p.id}`
    $('h2 span').textContent = `Escalera ${p.mix||'de '+p.name}`.replace(/ \+ /,'\u00a0+\u00a0')
    $('.pdata').textContent = `${p.mix?p.name+' · ':''}Altura ${metres(p.low)}–${metres(p.high)} m (35° a 50°) · ${p.kg.toFixed(0)} kg${p.bridge?' · También como pasarela':''}`
    $('.pprev').disabled = !index
    $('.pnext').disabled = index===PLANS.length-1
    thumbs.forEach(({b},k)=>b.setAttribute('aria-current',k===index))
    reveal('smooth')
    for(const k of [index,index+1,index-1])if(slides[k])load(k,'m')
    smooth(true)
    draw()
  }
  // Ampliar manteniendo fijo el punto (px,py), medido desde el centro del visor.
  function zoomTo(value,px=0,py=0){
    const next = clamp(value,1,MAX), k = next/zoom
    x = px-(px-x)*k
    y = py-(py-y)*k
    zoom = next
    limit()
    draw()
  }
  const step = k => {smooth(true);zoomTo(zoom*k)}
  function measure(){
    W = stage.clientWidth||1
    H = stage.clientHeight||1
    limit()
    smooth(false)
    reveal('instant')
    draw()
  }

  // Un dedo: cambiar de plano o desplazar la lámina ampliada. Dos dedos: ampliar.
  const fingers = new Map()
  let start = null, lastTap = null
  const local = e => {const r = stage.getBoundingClientRect();return {x:e.clientX-r.left-W/2,y:e.clientY-r.top-H/2}}
  function begin(){
    const p = [...fingers.values()]
    if(p.length===2){
      shift = 0
      start = {pinch:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1,zoom,x,y,cx:(p[0].x+p[1].x)/2,cy:(p[0].y+p[1].y)/2}
    }else if(p.length===1)start = {px:p[0].x,py:p[0].y,x,y,t:performance.now(),swipe:zoom===1}
    else start = null
  }
  stage.onpointerdown = e => {
    if(e.target.closest('button')||e.button>0||fingers.size>1)return
    stage.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,local(e))
    stage.classList.add('drag')
    smooth(false)
    begin()
  }
  stage.onpointermove = e => {
    if(!fingers.has(e.pointerId)||!start)return
    fingers.set(e.pointerId,local(e))
    const p = [...fingers.values()]
    if(start.pinch&&p.length===2){
      const d = Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)
      const next = clamp(start.zoom*d/start.pinch,1,MAX), k = next/start.zoom
      x = (p[0].x+p[1].x)/2-(start.cx-start.x)*k
      y = (p[0].y+p[1].y)/2-(start.cy-start.y)*k
      zoom = next
      limit()
    }else if(start.swipe){
      const d = p[0].x-start.px, end = (d>0&&!index)||(d<0&&index===PLANS.length-1)
      shift = end?d*.3:d
    }else if(!start.pinch){
      x = start.x+p[0].x-start.px
      y = start.y+p[0].y-start.py
      limit()
    }
    draw()
  }
  function finish(e){
    if(!fingers.has(e.pointerId))return
    const p = fingers.get(e.pointerId), s = start
    fingers.delete(e.pointerId)
    if(!fingers.size)stage.classList.remove('drag')
    if(s&&!s.pinch&&!fingers.size){
      const dx = p.x-s.px, dy = p.y-s.py, ms = performance.now()-s.t
      if(Math.hypot(dx,dy)<8&&ms<300&&e.type==='pointerup'){
        const now = performance.now()
        if(lastTap&&now-lastTap.t<320&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<35){
          lastTap = null
          smooth(true)
          zoom>1?zoomTo(1):zoomTo(3,p.x,p.y)
        }else lastTap = {t:now,x:p.x,y:p.y}
      }else if(s.swipe&&e.type==='pointerup'&&(Math.abs(dx)>W*.22||(Math.abs(dx)>35&&Math.abs(dx)/ms>.45))){
        go(index-Math.sign(dx))
        begin()
        return
      }
      shift = 0
      smooth(true)
      draw()
    }
    begin()
  }
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = finish
  stage.addEventListener('wheel',e=>{
    e.preventDefault()
    const p = local(e)
    smooth(false)
    zoomTo(zoom*Math.exp(-clamp(e.deltaY,-120,120)*.0022),p.x,p.y)
  },{passive:false})

  $('.pprev').onclick = () => go(index-1)
  $('.pnext').onclick = () => go(index+1)
  $('.pin').onclick = () => step(1.6)
  $('.pout').onclick = () => step(1/1.6)
  $('.pfit').onclick = () => {turn = 0;smooth(true);zoomTo(1)}
  $('.pturn').onclick = () => {turn += 90;zoom = 1;x = y = 0;smooth(true);draw()}
  $('.pclose').onclick = close

  // En captura, para que ni la nave ni la inspección reciban estas teclas.
  function keys(e){
    e.stopPropagation()
    const act = {Escape:close,ArrowLeft:()=>go(index-1),ArrowRight:()=>go(index+1),'+':()=>step(1.6),'=':()=>step(1.6),'-':()=>step(1/1.6),'0':$('.pfit').onclick,r:$('.pturn').onclick,R:$('.pturn').onclick}[e.key]
    if(act){e.preventDefault();act();return}
    if(e.key==='Tab'){
      const list = [...panel.querySelectorAll('button:not(:disabled)')].filter(b=>b.offsetParent)
      const edge = e.shiftKey?list[0]:list.at(-1)
      if(document.activeElement===edge){e.preventDefault();(e.shiftKey?list.at(-1):list[0]).focus()}
    }
  }
  function open(id){
    if(!panel.hidden)return
    opener = document.activeElement
    panel.hidden = false
    thumbs.forEach(({img},i)=>{if(!img.src)img.src = src(i,'t')})
    turn = 0
    measure()
    go(Math.max(0,PLANS.findIndex(p=>p.id===id)))
    smooth(false)
    reveal('instant')
    window.addEventListener('keydown',keys,true)
    window.addEventListener('resize',measure)
    document.dispatchEvent(new Event('planschange'))
    $('.pclose').focus({preventScroll:true})
  }
  function close(){
    if(panel.hidden)return
    panel.hidden = true
    fingers.clear()
    start = lastTap = null
    window.removeEventListener('keydown',keys,true)
    window.removeEventListener('resize',measure)
    document.dispatchEvent(new Event('planschange'))
    opener?.focus?.({preventScroll:true})
  }
  return {get active(){return !panel.hidden},open,close}
}
