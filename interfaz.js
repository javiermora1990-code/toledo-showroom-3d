export function setupInterface(go){
 const el=id=>document.getElementById(id)
 const hud=el('showroomHud'),panel=el('panel'),menu=el('explore'),launch=el('launch')
 function show(open){
   menu.hidden=!open
   launch.setAttribute('aria-expanded',String(open))
   if(open){
     panel.hidden=true
     el('hint').hidden=true
   }
 }
 launch.onclick=()=>show(menu.hidden)
 el('lights').addEventListener('click',()=>show(false))
 el('dismiss').onclick=()=>show(false)
 menu.onclick=e=>{
   const target=e.target.closest('[data-go]')
   if(!target)return
   show(false)
   go(Number(target.dataset.go))
 }
 const pressed=new Set()
 let timer
 function wake(e){
   if(e.type==='keydown'&&e.key==='Escape')show(false)
   if(e.type==='pointerdown'){
     pressed.add(e.pointerId)
     // El primer toque para recuperar la interfaz o cerrar el menú no inicia una ruta.
     if(e.target.matches('body > canvas')&&(hud.classList.contains('rest')||!menu.hidden))e.stopPropagation()
     if(!menu.contains(e.target)&&!launch.contains(e.target))show(false)
   }
   if(e.type==='pointerup'||e.type==='pointercancel')pressed.delete(e.pointerId)
   if(e.type==='blur')pressed.clear()
   hud.classList.remove('rest')
   clearTimeout(timer)
   timer=setTimeout(()=>{
     if(menu.hidden&&panel.hidden&&!pressed.size&&!hud.querySelector(':focus-visible'))hud.classList.add('rest')
   },5000)
 }
 for(const type of ['pointermove','pointerdown','pointerup','pointercancel','wheel','keydown','keyup','focusin','click']){
   window.addEventListener(type,wake,true)
 }
 window.addEventListener('blur',wake)
}
