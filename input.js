const keys={
  KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',
  KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',
  Space:'jump',KeyJ:'attack',KeyI:'special',KeyK:'dodge',ShiftLeft:'dodge',ShiftRight:'dodge',
  KeyE:'claim',Escape:'pause',
  Digit1:'slot1',Digit2:'slot2',Digit3:'slot3',
  KeyQ:'wheel',Tab:'wheel',
  KeyR:'potion',KeyF:'potion',
  KeyV:'view',KeyM:'mute',KeyB:'blur'
}

export const held=new Set(), pressed=new Set()
export const pointer={x:innerWidth*.5,y:innerHeight*.5}
export let attackHeld=false
export let wheelHeld=false

function press(action){
  if(!action)return
  held.add(action)
  pressed.add(action)
  if(action==='attack')attackHeld=true
  if(action==='wheel')wheelHeld=true
}

function release(action){
  if(!action)return
  held.delete(action)
  if(action==='attack' && !held.has('attack'))attackHeld=false
  if(action==='wheel' && !held.has('wheel'))wheelHeld=false
}

window.addEventListener('keydown',e=>{
  const a=keys[e.code]
  if(!a || (e.target.tagName==='BUTTON' && a==='jump'))return
  e.preventDefault()
  if(!e.repeat)press(a)
})

window.addEventListener('keyup',e=>release(keys[e.code]))

window.addEventListener('blur',()=>{
  held.clear()
  pressed.clear()
  attackHeld=false
  wheelHeld=false
})

window.addEventListener('pointermove',e=>{
  pointer.x=e.clientX
  pointer.y=e.clientY
})

window.addEventListener('pointerdown',e=>{
  pointer.x=e.clientX
  pointer.y=e.clientY
  if(e.target.tagName!=='CANVAS')return
  if(e.button===0){
    attackHeld=true
    pressed.add('attack')
  }else if(e.button===2){
    pressed.add('special')
  }else if(e.button===1){
    e.preventDefault()
    wheelHeld=true
    pressed.add('wheel')
  }
})

window.addEventListener('pointerup',e=>{
  if(e.button===0 && !held.has('attack'))attackHeld=false
  if(e.button===1 && !held.has('wheel'))wheelHeld=false
})

window.addEventListener('contextmenu',e=>e.preventDefault())

export const axis=(a,b)=>{
  let v=0
  for(const k of held){if(k===a)v=1;else if(k===b)v=-1}
  return v
}