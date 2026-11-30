import * as T from 'three'
import '@fontsource/pixelify-sans/400.css'
import '@fontsource/pixelify-sans/600.css'
import '@fontsource/pixelify-sans/700.css'
import '@fontsource/silkscreen/400.css'
import {actor,runner,arena,heaven,sword,forward} from './world.js'
import * as CombatMod from './combat.js'
import {animateCharacter} from './character.js'
import {animateWarden,wardensReady} from './warden-models.js'
import {rocksReady} from './rocks.js'
import {pillarsReady} from './pillars.js'
import {attachWeaponModel,replaceWeaponModel,weaponsReady} from './weapon-models.js'
import * as WeaponsMod from './weapons.js'
import {createSwordEffects} from './sword-effects.js'
import {hedgesReady} from './hedges.js'
import {forestReady,forestSky,updateForestWater} from './forest.js'
import {celestialReady,celestialSky,updateCloudDeck} from './celestial.js'
import {infernoReady,infernalSky,updateInfernalLava} from './inferno.js'
import {luckyChestsReady} from './lucky-chests.js'
import {emberCoinsReady} from './ember-coins.js'
import {stages,generateRoute} from './stage.js'
import * as InputMod from './input.js'
import {playCutscene} from './cutscene.js'
import {createRunnerJuice,realmOf} from './runner-juice.js'
import {sfx} from './sfx.js'
import {createPostFx} from './post-fx.js'

const {Combat,MAX_HEARTS=3,MAX_OVERHEAL=2,POTION_HEARTS=2,equipWeaponMesh}=CombatMod
const {axis,pressed,held}=InputMod
const fallbackPointer={x:innerWidth*.5,y:innerHeight*.5}
window.addEventListener('pointermove',e=>{fallbackPointer.x=e.clientX;fallbackPointer.y=e.clientY})
const getPointer=()=>InputMod.pointer??fallbackPointer
const isWheelHeld=()=>Boolean(InputMod.wheelHeld || held.has('wheel') || held.has('cycleWeapon'))

const GUARDIAN_BLESSINGS=WeaponsMod.GUARDIAN_BLESSINGS??{
  hell:{id:'hellfire_conduit',name:'Hellfire Conduit',sword:'Ember of the Fallen Sky',color:'#ff7a3d',desc:'Empowered Draw lasts 4.0s (+50% dmg) and Heavy finishers ignite targets.'},
  middleEarth:{id:'verdant_leech',name:'Verdant Leech',sword:'Blade of Middle Earth',color:'#7ee06a',desc:'Shattering Brittle enemies or breaking Obsidian Armor grants +1 Yellow Overheal Heart.'},
  heavensGate:{id:'seraphic_wrath',name:'Seraphic Wrath',sword:'Crownblade of Heaven',color:'#ffd35e',desc:'Thermal Detonations and Brittle Shatters deal +35% bonus damage and strike a wider radius.'}
}

const $=s=>document.querySelector(s), menu=$('#menu'),hud=$('#hud'),hint=$('#hint')
const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));document.body.prepend(renderer.domElement)
const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,1,.1,180)
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
resize();addEventListener('resize',resize)

const light=new T.HemisphereLight(0xffe8ce,0xbc7773,2.1);scene.add(light)
const sun=new T.DirectionalLight(0xffdcba,2.5);sun.position.set(-8,16,5);scene.add(sun)
const group=()=>{const g=new T.Group();scene.add(g);return g}
const track=group(),room=group(),sky=group()
const player=actor(scene), hellBoss=actor(room,true), earthBoss=actor(room,true), heavenBoss=actor(room,true), loot=new T.Group()
const updateSwordEffects=createSwordEffects(scene,player,renderer)
const bosses={hell:hellBoss,earth:earthBoss,heaven:heavenBoss}
let boss=hellBoss
const animatePlayer=animateCharacter(player)
const juice=createRunnerJuice(scene,camera,player,renderer)
const postFx=createPostFx(renderer)
let blurOn=localStorage.getItem('gmt-jam.blur')!=='off'
const VIEW_KEY='gmt-jam.view'
let firstPerson=localStorage.getItem(VIEW_KEY)==='fp',fpBlend=0,bodyHidden=false,bobPhase=0
const viewToggle=$('#view-toggle')
if(viewToggle){
  $('#view-mode').textContent=firstPerson?'First person':'Third person'
  viewToggle.classList.toggle('fp',firstPerson)
  viewToggle.addEventListener('click',()=>{toggleView();viewToggle.blur()})
}

const STREAK_WINDOW=3,NEAR_BONUS=25
let streak=0,streakTimer=0,pendingBonus=0,milestone=0
const multiplier=()=>1+Math.min(4,Math.floor(streak/5))
const previewParams=import.meta.env.DEV?new URLSearchParams(location.search):null
const preview=previewParams?.get('preview')??null
const previewRunnerStage=new Map([['hell','hell'],['middle-earth','middleEarth'],['heaven','heavensGate']]).get(preview)
const previewPickup=previewRunnerStage?(previewParams.has('ember')?'ember':previewParams.has('chest')?'chest':null):null
const previewSwords=preview==='hell-swords'
const previewBossStages=new Map([
  ['hell-boss','hell'],['middle-earth-boss','middleEarth'],['heaven-boss','heavensGate'],['hell-swords','hell']
])
const previewBossStage=previewBossStages.get(preview)
const previewPendulumStage=new Map([
  ['hell-pendulum','hell'],['earth-pendulum','middleEarth'],['heaven-pendulum','heavensGate']
]).get(preview)

let weaponCatalog=[...(WeaponsMod.WEAPONS??[])]
if(!weaponCatalog.length){
  weaponCatalog=[{
    id:'ember_blade',name:'Ember Blade',unlockType:'starter',price:0,element:'solar',role:'Duelist',
    desc:'Balanced celestial blade.',
    createMesh:parent=>{if(!attachWeaponModel(parent,'ember'))sword(parent,0,0,0)}
  }]
}
export function registerWeapons(customList){
  if(Array.isArray(customList) && customList.length){
    weaponCatalog=customList
    const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
    if(starter && !progress.weapons.has(starter.id)){
      progress.weapons.add(starter.id)
      progress.equipped=starter.id
    }
  }
}
window.registerWeapons=registerWeapons
const getWeapon=id=>weaponCatalog.find(w=>w.id===id)??weaponCatalog[0]

// --- SELF-HEALING HUD CONTAINERS ---
let passiveBar=$('#passive-bar')
if(!passiveBar){
  passiveBar=document.createElement('div')
  passiveBar.id='passive-bar'
  passiveBar.hidden=true
  passiveBar.innerHTML='<div id="passive-slots"></div><div id="passive-tooltip" hidden></div>'
  document.body.append(passiveBar)
}
const passiveSlots=$('#passive-slots'), passiveTooltip=$('#passive-tooltip')

let wheelEl=$('#weapon-wheel')
if(!wheelEl){
  wheelEl=document.createElement('div')
  wheelEl.id='weapon-wheel'
  wheelEl.hidden=true
  wheelEl.innerHTML='<div class="wheel-ring"></div><div id="wheel-slices"></div><div class="wheel-center"><small id="wheel-role">HOLD Q · SELECT WEAPON</small><b id="wheel-name">Ember Blade</b><p id="wheel-desc"></p><span id="wheel-special"></span></div>'
  document.body.append(wheelEl)
}
const wheelSlicesEl=$('#wheel-slices')

const shopEl=document.createElement('section')
shopEl.id='shop';shopEl.hidden=true
shopEl.innerHTML='<div class="shop-card"><h2>Ember Merchant</h2><div class="shop-sub" id="shop-embers"></div><div class="shop-grid" id="shop-items"></div><button id="shop-close">Continue Ascent</button></div>'
document.body.append(shopEl)

let state,prior,cfg,route,doors,combat,age,elapsed,retries,checkpoint,vertical,strafe,clock,stageId,dist,lat,height,ready=0,surge=1,jumpBuffer=0,squash=0,best=0
let pending=[],pendingBoxes=[],stageScore=0,stageEmbers=0,score=0,embers=0,bannerTimer=0
const MAX_POTIONS=3
const progress={
  swords:new Set(),
  stages:new Set(),
  blessings:new Set(),
  weapons:new Set(['ember_blade']),
  equipped:'ember_blade',
  lastWeapon:'ember_blade',
  potions:1,
  maxHp:MAX_HEARTS,
  overheal:0,
  entryPotions:1
}

const aim=new T.Vector3(),eye=new T.Vector3(),focus=new T.Vector3(),dir=new T.Vector3(),UP=new T.Vector3(0,1,0)
function set(s){
  state=s;age=0;hint.textContent='';pressed.clear()
  if(!['combat','reward','exit'].includes(s))closeWheel(false)
}
function panel(title,copy,actions){
  menu.hidden=false;hud.hidden=$('#score').hidden=true;shopEl.hidden=true;hint.textContent=''
  closeWheel(false)
  menu.classList.remove('paused');$('#sections').hidden=true
  $('h1').innerHTML=title;$('#copy').textContent=copy;$('#buttons').replaceChildren()
  for(const [name,fn] of actions){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{b.blur();fn()};$('#buttons').append(b)}
}
function play(){menu.hidden=true;hud.hidden=$('#score').hidden=false}

function equipWeaponById(targetId,triggerEmpowered=true){
  if(!targetId || targetId===progress.equipped)return false
  if(!progress.weapons.has(targetId)){
    bannerTimer=1.4;hint.textContent='Weapon still locked!'
    return false
  }
  if(combat && !combat.canSwitch){
    bannerTimer=1.4;hint.textContent='Cannot switch mid-attack'
    return false
  }
  progress.lastWeapon=progress.equipped
  progress.equipped=targetId
  const w=getWeapon(targetId)
  combat?.setWeapon(w,triggerEmpowered)
  bannerTimer=1.4
  hint.textContent=`Equipped: ${w.name} · Empowered Draw!`
  return true
}

// --- SLOW-MOTION RADIAL WEAPON WHEEL (HOLD Q / TAB / MIDDLE-CLICK) ---
let wheelOpen=false, wheelHoldTime=0, wheelSelectedId=null
const WHEEL_ANGLES=[-Math.PI/2, Math.PI/6, (5*Math.PI)/6]

function openWheel(){
  if(wheelOpen)return
  wheelOpen=true
  wheelSelectedId=progress.equipped
  wheelEl.hidden=false
  renderWheel()
}

function closeWheel(commit=true){
  if(!wheelOpen)return
  wheelOpen=false
  wheelEl.hidden=true
  const p=getPointer()
  if(commit){
    const quickTap=wheelHoldTime<.18 && Math.hypot(p.x-innerWidth*.5,p.y-innerHeight*.5)<36
    if(quickTap){
      const unlocked=weaponCatalog.filter(w=>progress.weapons.has(w.id))
      if(unlocked.length>1){
        const fallback=unlocked.find(w=>w.id===progress.lastWeapon && w.id!==progress.equipped)
          ??unlocked[(unlocked.findIndex(w=>w.id===progress.equipped)+1)%unlocked.length]
        equipWeaponById(fallback.id,true)
      }
    }else if(wheelSelectedId && wheelSelectedId!==progress.equipped){
      equipWeaponById(wheelSelectedId,true)
    }
  }
  wheelHoldTime=0
}

function updateWheelSelection(){
  if(!wheelOpen)return
  const p=getPointer()
  const cx=innerWidth*.5, cy=innerHeight*.5
  const dx=p.x-cx, dy=p.y-cy
  if(Math.hypot(dx,dy)>24){
    const ang=Math.atan2(dy,dx)
    let bestId=wheelSelectedId, bestDiff=Infinity
    weaponCatalog.slice(0,3).forEach((w,i)=>{
      let diff=Math.abs(((ang-WHEEL_ANGLES[i]+Math.PI)%(Math.PI*2))-Math.PI)
      if(diff>Math.PI)diff=Math.PI*2-diff
      if(diff<bestDiff){bestDiff=diff;bestId=w.id}
    })
    if(bestId!==wheelSelectedId)wheelSelectedId=bestId
  }
  renderWheel()
}

function renderWheel(){
  const radius=156
  wheelSlicesEl.innerHTML=weaponCatalog.slice(0,3).map((w,i)=>{
    const a=WHEEL_ANGLES[i]
    const x=220+Math.cos(a)*radius
    const y=220+Math.sin(a)*radius
    const unlocked=progress.weapons.has(w.id)
    const selected=wheelSelectedId===w.id
    const cd=combat?.getSpecialCooldownFor?.(w.id)??0
    const statusText=!unlocked?(w.unlockType==='shop'?'Shop Locked':'Box Locked'):cd<=0?'RMB Ready':`RMB ${cd.toFixed(1)}s`
    const statusCls=cd>0?'cd':''
    return `<div class="wheel-node ${selected?'selected':''} ${unlocked?'':'locked'}" style="left:${x}px;top:${y}px">
      <small>[${i+1}] ${(w.element||'solar').toUpperCase()}</small>
      <b>${unlocked?w.name:'???'}</b>
      <span class="${statusCls}">${statusText}</span>
    </div>`
  }).join('')

  const activeW=getWeapon(wheelSelectedId??progress.equipped)
  const unlocked=progress.weapons.has(activeW.id)
  $('#wheel-role').textContent=unlocked?(activeW.role||'ARCHETYPE'):'LOCKED ARCHETYPE'
  $('#wheel-name').textContent=unlocked?activeW.name:'Undiscovered Weapon'
  $('#wheel-desc').textContent=unlocked?(activeW.desc||''):(activeW.unlockType==='shop'?'Purchase at the Ember Merchant stall.':'Found inside Lucky Boxes on the runner.')
  const cd=combat?.getSpecialCooldownFor?.(activeW.id)??0
  $('#wheel-special').textContent=unlocked?(cd<=0?'Special [RMB]: READY':`Special [RMB]: Recharging (${cd.toFixed(1)}s)`):''
}

// --- MOBA-STYLE BOTTOM PASSIVE, BUFF & POTION BAR ---
let hoveredSlotKey=null, lastPassiveSig=''

const WEAPON_PASSIVES={
  ember_blade:{
    key:'wp_ember',
    icon:'./sprites/passive_ember.png',
    fallback:'SOLAR',
    tag:'WEAPON PASSIVE',
    name:'Solar Edge',
    desc:'Tap LMB for 3 rapid slashes, Hold LMB for lunging heavy strikes. Heavy strikes & Specials parry minion shots and detonate Burning enemies.'
  },
  cinder_greatsword:{
    key:'wp_cinder',
    icon:'./sprites/passive_cinder.png',
    fallback:'BURN',
    tag:'WEAPON PASSIVE',
    name:'Cinder Brand',
    desc:'Ignites enemies with Burning DoT, cracks Obsidian Armor, and shatters Chilled enemies for +50% damage.'
  },
  seraph_rapier:{
    key:'wp_rapier',
    icon:'./sprites/passive_rapier.png',
    fallback:'FROST',
    tag:'WEAPON PASSIVE',
    name:'Glacial Tempo',
    desc:'Chills and slows enemies by 35%, priming them as Brittle for heavy shatter combos.'
  }
}

function getSlotItems(){
  const items=[]
  items.push({
    key:'potion',
    icon:'./sprites/potion_icon.png',
    fallback:'HP',
    hotkey:'R',
    badge:`${progress.potions}/${MAX_POTIONS}`,
    active:progress.potions>0,
    tag:'CONSUMABLE [R / F]',
    name:`Crimson Draught (${progress.potions}/${MAX_POTIONS})`,
    desc:`Restores ${POTION_HEARTS} hearts. Repairs broken hearts first; excess becomes yellow overheal.`
  })

  const wp=WEAPON_PASSIVES[progress.equipped]??WEAPON_PASSIVES.ember_blade
  items.push({
    ...wp,
    hotkey:'Q',
    active:true
  })

  const empLeft=combat?.empoweredTimer??0
  const empMax=progress.blessings.has('hellfire_conduit')?4.0:2.5
  items.push({
    key:'buff_empowered',
    icon:'./sprites/buff_empowered.png',
    fallback:'DRAW',
    active:empLeft>0,
    timerPct:empLeft>0?Math.round((empLeft/empMax)*100):0,
    tag:'SWAP BUFF',
    name:empLeft>0?`Empowered Draw (${empLeft.toFixed(1)}s)`:'Empowered Draw (Inactive)',
    desc:'Switch weapons with Q to empower your next strike (+35% damage and shockwave burst).'
  })

  for(const blessing of Object.values(GUARDIAN_BLESSINGS)){
    if(!progress.blessings.has(blessing.id))continue
    items.push({
      key:blessing.id,
      icon:`./sprites/${blessing.id}.png`,
      fallback:blessing.name.slice(0,4).toUpperCase(),
      active:true,
      tag:'GUARDIAN BLESSING',
      name:blessing.name,
      desc:blessing.desc
    })
  }
  return items
}

function renderPassiveBar(){
  const show=menu.hidden && ['combat','reward','exit','shop'].includes(state)
  passiveBar.hidden=!show
  if(!show){
    passiveTooltip.hidden=true
    return
  }
  const items=getSlotItems()
  const sig=items.map(it=>`${it.key}:${it.active?1:0}:${it.badge??''}:${it.timerPct??0}`).join('|')
  if(sig!==lastPassiveSig){
    lastPassiveSig=sig
    passiveSlots.innerHTML=items.map((it,idx)=>`
      ${idx===2?'<div class="p-divider"></div>':''}
      <div class="p-slot ${it.active?'active-buff':'inactive-buff'}" data-key="${it.key}">
        ${it.hotkey?`<kbd>${it.hotkey}</kbd>`:''}
        <img class="p-icon" src="${it.icon}" alt="${it.name}" onerror="this.dataset.missing='1'">
        <span class="p-fallback">${it.fallback}</span>
        ${it.badge?`<span class="p-badge">${it.badge}</span>`:''}
        ${it.timerPct>0?`<div class="p-timer"><i style="width:${it.timerPct}%"></i></div>`:''}
      </div>
    `).join('')
  }

  if(hoveredSlotKey){
    const found=items.find(it=>it.key===hoveredSlotKey)
    if(found){
      passiveTooltip.hidden=false
      passiveTooltip.innerHTML=`<small>${found.tag}</small><b>${found.name}</b><span>${found.desc}</span>`
    }else{
      passiveTooltip.hidden=true
    }
  }else{
    passiveTooltip.hidden=true
  }
}

passiveSlots.addEventListener('pointerover',e=>{
  const slot=e.target.closest('.p-slot')
  hoveredSlotKey=slot?slot.dataset.key:null
  renderPassiveBar()
})
passiveSlots.addEventListener('pointerout',e=>{
  if(!passiveSlots.contains(e.relatedTarget)){
    hoveredSlotKey=null
    passiveTooltip.hidden=true
  }
})

// --- SHOP ---
function openShop(){
  set('shop')
  shopEl.hidden=false
  renderShop()
}
function closeShop(){
  shopEl.hidden=true
  set('exit')
}
$('#shop-close').onclick=e=>{e.stopPropagation();$('#shop-close').blur();closeShop()}

function renderShop(){
  $('#shop-embers').textContent=`Available Embers: ✦ ${embers}  ·  Next fight: ${progress.maxHp} hearts${progress.overheal?' + '+progress.overheal+' overheal':''}`
  const grid=$('#shop-items')
  grid.replaceChildren()

  const addRow=(title,desc,btnText,disabled,onBuy)=>{
    const row=document.createElement('div');row.className='shop-item'
    row.innerHTML=`<div><b>${title}</b><small>${desc}</small></div>`
    const btn=document.createElement('button');btn.textContent=btnText;btn.disabled=disabled
    btn.onclick=e=>{e.stopPropagation();btn.blur();onBuy();showScore(true);renderPassiveBar();renderShop()}
    row.append(btn);grid.append(row)
  }

  const fullPotions=progress.potions>=MAX_POTIONS
  addRow(
    `Crimson Draught (${progress.potions}/${MAX_POTIONS})`,
    `Heals ${POTION_HEARTS} hearts (R or F). Broken hearts are repaired first; the rest becomes overheal.`,
    fullPotions?'Maxed':'100 ✦',
    fullPotions || embers<100,
    ()=>{embers-=100;progress.potions++}
  )

  addRow(
    'Vitality Elixir',
    `Start the next fight with ${MAX_OVERHEAL} yellow overheal hearts.`,
    progress.overheal>=MAX_OVERHEAL?'Owned':'150 ✦',
    embers<150 || progress.overheal>=MAX_OVERHEAL,
    ()=>{embers-=150;progress.overheal=MAX_OVERHEAL}
  )

  for(const w of weaponCatalog){
    if(w.unlockType!=='shop')continue
    const owned=progress.weapons.has(w.id)
    addRow(
      w.name,
      w.desc||'Direct-purchase arsenal weapon.',
      owned?'Unlocked':`${w.price} ✦`,
      owned || embers<w.price,
      ()=>{
        embers-=w.price
        progress.weapons.add(w.id)
        equipWeaponById(w.id,true)
      }
    )
  }
}

function load(id){
  for(const hazard of route?.hazards??[])hazard.swing?.dispose()
  combat?.dispose();track.clear();room.clear()
  stageId=id;cfg=stages[id]
  boss=bosses[cfg.wardenModels]??hellBoss
  loot.clear()
  loot.rotation.set(0,0,0)
  loot.visible=false
  if(!cfg.rewardWeapon||!attachWeaponModel(loot,cfg.rewardWeapon,1.2))sword(loot)
  room.add(boss,loot)
  const segments=generateRoute(cfg)
  if(previewPendulumStage===id)segments[1]={type:'pendulum',side:'center'}
  route=runner(track,cfg,segments,{showcasePickup:id===previewRunnerStage?previewPickup:null});doors=arena(room,cfg)
  scene.background=cfg.infernal?infernalSky():cfg.celestial?celestialSky():cfg.forest?forestSky():new T.Color(cfg.sky)
  scene.fog=new T.FogExp2(cfg.sky,cfg.infernal?.014:cfg.celestial?.018:cfg.forest?.025:.017)
  light.color.setHex(cfg.celestial?0xf6f4ff:cfg.forest?0xf0ebc9:0xffe8ce)
  light.groundColor.setHex(cfg.celestial?0x9dadda:cfg.forest?0x60744c:0xbc7773)
  light.intensity=cfg.celestial?1.34:cfg.forest?1.65:2.1
  sun.color.setHex(cfg.celestial?0xffeac9:cfg.forest?0xf7e8ad:0xffdcba)
  sun.intensity=cfg.celestial?1.56:cfg.forest?2.05:2.5
  juice.setRealm(realmOf(cfg));postFx.setRealm(realmOf(cfg));milestone=0
  stageScore=score;stageEmbers=embers;checkpoint=clock=best=0;resetRunner();set('run')
}

const JUMP=22.4, RISE_GRAVITY=70, FALL_GRAVITY=95, JUMP_BUFFER=.15
const RESPAWN_PAUSE=.6, RESPAWN_RAMP=1.4
let runPace=0
let waitingForPickupPreview=false
function resetRunner(respawn=false){
  track.visible=true;room.visible=sky.visible=false;player.visible=true
  dist=checkpoint;lat=height=vertical=strafe=squash=jumpBuffer=0;player.scale.set(1,1,1)
  ready=respawn?RESPAWN_PAUSE:0;surge=respawn?0:1;runPace=0;pending=[];pendingBoxes=[];pendingBonus=0
  for(const h of route.hazards){h.passed=h.d+1.3<dist;h.close=false;h.mover?.reset(dist,route)}
  streak=0;streakTimer=0;drawStreak();juice.reset()
  waitingForPickupPreview=Boolean(previewPickup && stageId===previewRunnerStage && !respawn)
  place();runnerView(camera.position,aim)
}
function restartStage(){
  score=stageScore;embers=stageEmbers;best=checkpoint=0;showScore()
  for(const e of route.pickups){e.taken=false;e.mesh.visible=true}
  for(const b of route.boxes){b.taken=false;b.mesh.visible=true}
  resetRunner()
}
function showScore(pop=false){
  $('#points').textContent=score;$('#embers').textContent='✦ '+embers
  if(pop){const el=$('#points');el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')}
}
function die(){
  for(const e of pending){e.taken=false;e.mesh.visible=true;embers--;score-=e.awarded??cfg.embers.value}
  for(const b of pendingBoxes){
    b.taken=false;b.mesh.visible=true
    if(b.unlockedId)progress.weapons.delete(b.unlockedId)
  }
  score-=pendingBonus;pendingBonus=0
  if(streak>=5)callout('Streak lost','lost')
  pending=[];pendingBoxes=[];showScore();retries++;set('fall');hint.textContent='Returning to checkpoint'
  juice.death();sfx.death()
}
function place(){const h=route.at(dist,lat,player.position);player.position.y=height;player.rotation.set(0,h-strafe*.018,-strafe*.03)}
function runnerView(eyeOut,focusOut){
  const h=route.at(dist,lat*.45,eyeOut);eyeOut.addScaledVector(forward(h,dir),-8);eyeOut.y=4.8+height*.15
  route.at(dist,lat*.3,focusOut);focusOut.addScaledVector(dir,5);focusOut.y=1
}
function firstPersonView(eyeOut,focusOut){
  const h=route.at(dist,lat,eyeOut);forward(h,dir)
  const bob=state==='run'&&!height&&ready<=0?Math.abs(Math.sin(bobPhase))*.1-.05:0
  eyeOut.y=player.position.y+1.62+bob;eyeOut.addScaledVector(dir,.25)
  focusOut.copy(eyeOut).addScaledVector(dir,10);focusOut.y=eyeOut.y-1.25+Math.min(1,vertical*.04)
}
const toRoom=v=>v.sub(route.endPos).applyAxisAngle(UP,-route.endHeading)
function start(id='hell'){
  const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
  progress.swords.clear();progress.stages.clear();progress.blessings.clear()
  progress.weapons=new Set([starter.id]);progress.equipped=starter.id;progress.lastWeapon=starter.id
  equipWeaponMesh?.(player,starter)
  progress.potions=1;progress.maxHp=MAX_HEARTS;progress.overheal=0;progress.entryPotions=1
  elapsed=retries=score=embers=0;showScore();load(id);play()
}
function title(){
  start();set('title')
  panel(
    'From Hell<br><i>to Heaven</i>',
    'Survive the ascent. Collect Embers & Lucky Boxes. Conquer the chamber.\nRun · A/D to steer, Space to jump, V first/third person\nFight · Tap LMB light, Hold LMB heavy (parries minions), RMB special, Hold Space (>0.15s) phase-dash, Hold Q wheel, R potion',
    [['Start Ascent',intro],['Skip to Dungeon 1',()=>{start();embers=250;showScore();encounter()}]]
  )
}
function intro(){menu.hidden=true;playCutscene(()=>start())}
function encounter(){
  track.visible=sky.visible=false;room.visible=true;loot.visible=false;shopEl.hidden=true
  if(!boss)boss=hellBoss
  boss.position.set(0,0,-4);boss.rotation.set(0,0,0)
  boss.visible=true
  if(boss.userData.weapon){
    boss.userData.weapon.visible=true
    boss.userData.weapon.rotation.set(0,0,0)
  }
  player.position.set(0,0,7);player.rotation.set(0,0,0);player.scale.set(1,1,1);player.visible=true
  animatePlayer(.05,'idle',0,true)
  boss.userData.animate?.(.05,'idle',0,true)
  if(doors?.door)doors.door.position.y=2.5
  if(doors?.entry)doors.entry.position.y=-2
  if(doors?.stall)doors.stall.visible=false
  if(doors?.hazardGroup){
    doors.hazardGroup.visible=true
    doors.hazardGroup.position.y=-1.55
  }
  progress.entryPotions=progress.potions
  try{
    combat?.dispose?.()
    combat=new Combat(room,player,boss,cfg,progress.maxHp,getWeapon(progress.equipped),doors??{},progress.blessings)
    combat.overheal=progress.overheal
  }catch(err){
    console.error('Combat initialization error:',err)
    set('intro')
    bannerTimer=8
    hint.textContent='Combat error: '+(err?.message||err)
    return
  }
  set('intro')
  if(previewBossStage===stageId)set('combat')
}
function ascent(){
  room.visible=track.visible=false;sky.visible=true
  scene.background=celestialSky()
  scene.fog.color.setHex(stages.heavensGate.sky)
  player.position.set(0,0,0);player.rotation.set(0,0,0);set('heaven')
}

const SECTIONS=Object.entries(stages).flatMap(([id,s])=>[
  {key:id+':run',stage:id,kind:'Runner',name:s.name},
  {key:id+':fight',stage:id,kind:'Combat',name:s.guardian}
])
const SAVE_KEY='gmt-jam.sections'
const cleared=new Set((()=>{try{return JSON.parse(localStorage.getItem(SAVE_KEY))||[]}catch{return []}})())
function clearSection(kind){
  const key=stageId+':'+kind;if(cleared.has(key))return
  cleared.add(key);try{localStorage.setItem(SAVE_KEY,JSON.stringify([...cleared]))}catch{}
}
function renderSections(fromState){
  const current=['run','fall'].includes(fromState)?stageId+':run':fromState==='heaven'?null:stageId+':fight'
  $('#sections').replaceChildren(...SECTIONS.map((sec,i)=>{
    const li=document.createElement('li')
    li.className=sec.key===current?'current':cleared.has(sec.key)?'cleared':'locked'
    li.innerHTML=`<span class="num">${i+1}</span><span class="kind">${sec.kind}</span><span class="name">${cleared.has(sec.key)||sec.key===current?sec.name:'Locked'}</span>`
    if(li.className==='cleared'){li.tabIndex=0;li.title='Revisit this section';li.onclick=li.onkeydown=e=>{if(e.type==='keydown'&&e.key!=='Enter')return;revisit(sec)}}
    return li
  }))
  $('#sections').hidden=false
}
function revisit(sec){
  play();load(sec.stage)
  if(sec.kind==='Combat')encounter()
}
function pause(){
  if(state==='shop')closeShop()
  closeWheel(false)
  prior={state,age};set('pause')
  panel('Paused','The ascent can wait.',[['Resume',resume],['Restart section',()=>{
    play()
    if(['run','fall'].includes(prior.state)){restartStage();set('run')}
    else if(prior.state==='heaven')ascent()
    else{
      progress.swords.delete(cfg.sword)
      const blessing=GUARDIAN_BLESSINGS[stageId]
      if(blessing)progress.blessings.delete(blessing.id)
      progress.potions=progress.entryPotions
      encounter()
    }
  }],['Return to title',title]])
  menu.classList.add('paused');renderSections(prior.state)
}
function resume(){play();set(prior.state);age=prior.age}
function bars(label,objective,meters,tip){
  $('#label').textContent=label;$('#objective').textContent=objective
  if($('#meters').innerHTML!==meters)$('#meters').innerHTML=meters
  hint.textContent=tip
}
const meter=(label,value,detail='',tone='vitality')=>{
  const pct=Math.max(0,Math.min(100,Math.round(value)))
  return `<div class="meter meter-${tone}"><div class="meter-head"><span>${label}</span><b>${detail}</b></div><div class="meter-track"><div class="meter-fill" style="width:${pct}%"></div></div></div>`
}

function handleDungeonHotkeys(dt){
  if(!combat)return
  if(pressed.has('potion')){
    if(progress.potions>0 && combat.canHeal && combat.potionCooldown<=0){
      progress.potions--
      combat.heal()
      bannerTimer=1.6
      hint.textContent=`Used Crimson Draught (+${POTION_HEARTS} hearts)`
    }
  }

  if(isWheelHeld()){
    if(!wheelOpen)openWheel()
    wheelHoldTime+=dt
    updateWheelSelection()
  }else if(wheelOpen){
    closeWheel(true)
  }

  let targetId=null
  if(pressed.has('slot1'))targetId=weaponCatalog[0]?.id
  else if(pressed.has('slot2'))targetId=weaponCatalog[1]?.id
  else if(pressed.has('slot3'))targetId=weaponCatalog[2]?.id
  if(targetId)equipWeaponById(targetId,true)
}

// Fight HUD
const heartsEl=$('#hearts'),waveEl=$('#wave'),pbarsEl=$('#pbars'),dodgeFill=$('#pbars .dodge i'),specialFill=$('#pbars .special i'),feet=new T.Vector3()
let heartsKey='',fightHudShown=false
function showFightHud(on){
  if(on===fightHudShown)return;fightHudShown=on
  heartsEl.hidden=waveEl.hidden=pbarsEl.hidden=!on;document.body.classList.toggle('fighting',on)
  if(!on)heartsKey=''
}
function drawHearts(){
  const key=combat.hp+'/'+combat.maxHp+'+'+combat.overheal;if(key===heartsKey)return
  const [oldHp,,oldOver]=heartsKey?heartsKey.split(/[/+]/).map(Number):[combat.hp,0,combat.overheal]
  heartsKey=key;heartsEl.replaceChildren()
  for(let i=0;i<combat.maxHp+combat.overheal;i++){
    const h=document.createElement('i')
    h.className='heart '+(i>=combat.maxHp?'over':i<combat.hp?'full':'broken')
    if(i<combat.maxHp && i>=combat.hp && i<oldHp)h.classList.add('crack')
    if((i<combat.maxHp && i<combat.hp && i>=oldHp) || (i>=combat.maxHp+oldOver))h.classList.add('pop')
    heartsEl.append(h)
  }
}
function drawFightHud(){
  drawHearts()
  const w=combat.waves
  const pips=$('#wave-pips')
  if(combat.bossShielded){
    $('#wave-label').textContent='BARRIER WAVE'
    $('#wave-count').textContent=`${w.current} / ${w.total}`
    if(pips.childElementCount!==w.total)pips.replaceChildren(...Array.from({length:w.total},()=>document.createElement('i')))
    ;[...pips.children].forEach((p,i)=>p.className=i<w.current-1?'done':i===w.current-1?'now':'')
  }else{
    $('#wave-label').textContent=cfg.guardian.toUpperCase()
    $('#wave-count').textContent=`PHASE ${combat.bossPhase} / 3`
    if(pips.childElementCount!==3)pips.replaceChildren(...Array.from({length:3},()=>document.createElement('i')))
    ;[...pips.children].forEach((p,i)=>p.className=i<combat.bossPhase-1?'done':i===combat.bossPhase-1?'now':'')
  }
  feet.copy(player.position).project(camera)
  pbarsEl.style.left=(feet.x+1)/2*innerWidth+'px';pbarsEl.style.top=(1-feet.y)/2*innerHeight+8+'px'
  dodgeFill.style.width=100*(combat.dashMeter/combat.maxDashMeter)+'%'
  specialFill.style.width=100*(1-combat.specialCooldown/combat.specialMaxCd)+'%'
}

const popupLayer=$('#popups'),popupPos=new T.Vector3(),popupPos2=new T.Vector3()
function showHits(hits){
  for(const h of hits){
    popupPos.set(h.x,h.y,h.z).project(camera)
    if(popupPos.z>1)continue
    const el=document.createElement('div');el.className='hit-pop'+(h.heavy?' heavy':'')
    el.style.left=((popupPos.x+1)/2*innerWidth+(Math.random()*24-12))+'px'
    el.style.top=((1-popupPos.y)/2*innerHeight+(Math.random()*10-5))+'px'
    el.innerHTML=`<img src="./sprites/red_nacho.png" alt=""><b>${h.dmg}</b>${h.tag?`<em>${h.tag}</em>`:''}`
    popupLayer.append(el);el.addEventListener('animationend',()=>el.remove())
  }
}

const progressBar=$('#progress'),progressFill=$('#progress .fill')
let barShown=false,barFill=-1
function showProgress(on){if(on!==barShown){barShown=on;progressBar.hidden=$('#controls').hidden=!on;
  if(viewToggle)viewToggle.hidden=!on
  if(on && viewToggle && !localStorage.getItem(VIEW_KEY)){viewToggle.classList.remove('nudge');void viewToggle.offsetWidth;viewToggle.classList.add('nudge')}
  document.body.classList.toggle('running',on)}}
function drawProgress(fraction){
  const f=Math.round(Math.min(1,Math.max(0,fraction))*1000)/10;if(f===barFill)return;barFill=f
  progressFill.style.backgroundSize=f+'% 100%'
}
function bumpStreak(){
  const before=multiplier();streak++;streakTimer=STREAK_WINDOW
  const after=multiplier();if(after>before){callout('×'+after+' Streak!','tier');sfx.tier(after);juice.kick(5)}
  drawStreak()
}
function closeCall(){
  bumpStreak()
  const bonus=NEAR_BONUS*multiplier();score+=bonus;pendingBonus+=bonus;showScore(true)
  const at=popupPos.copy(player.position);at.y+=2.2
  worldPop(at,'Close call! +'+bonus,'close');juice.nearMiss(at);sfx.close();juice.slowmo(.12)
}
function worldPop(pos,text,cls=''){
  const v=popupPos2.copy(pos).project(camera);if(v.z>1)return
  const el=document.createElement('div');el.className='run-pop '+cls;el.textContent=text
  el.style.left=((v.x+1)/2*innerWidth)+'px';el.style.top=((1-v.y)/2*innerHeight)+'px'
  popupLayer.append(el);setTimeout(()=>el.remove(),1000)
}
function callout(text,cls=''){
  const el=document.createElement('div');el.className='callout '+cls;el.textContent=text
  el.style.marginTop=popupLayer.querySelectorAll('.callout').length*1.1+'em'
  popupLayer.append(el);setTimeout(()=>el.remove(),1400)
}
const streakEl=$('#streak')
function drawStreak(){
  if(!streakEl)return
  streakEl.hidden=streak<2
  if(streak<2)return
  streakEl.querySelector('b').textContent='×'+multiplier()
  streakEl.querySelector('span').textContent=streak+' streak'
  streakEl.classList.remove('bump');void streakEl.offsetWidth;streakEl.classList.add('bump')
}

function run(dt){
  if(waitingForPickupPreview){
    if(axis('right','left') || pressed.has('jump'))waitingForPickupPreview=false
    else{
      for(const chest of route.boxes)animateChest(chest)
      for(const coin of route.pickups)coin.mesh.rotation.y+=dt*2
      bars(cfg.name,previewPickup==='ember'?'Ember Coin Preview':'Lucky Chest Preview','','A / D or Space to start running')
      return
    }
  }
  strafe=T.MathUtils.damp(strafe,axis('right','left')*12,18,dt)
  lat=T.MathUtils.clamp(lat+strafe*dt,-4,4)
  jumpBuffer=pressed.has('jump')?JUMP_BUFFER:Math.max(0,jumpBuffer-dt)
  if(jumpBuffer>0 && height===0){vertical=JUMP;jumpBuffer=0;juice.jump();sfx.jump()}
  const airborne=height>0
  vertical-=(vertical>0?RISE_GRAVITY:FALL_GRAVITY)*dt;height=Math.max(0,height+vertical*dt)
  if(airborne && !height){
    const impact=T.MathUtils.clamp(-vertical/JUMP,.5,1.3)
    squash=impact;juice.land(impact);sfx.land(impact)
  }
  if(!height)vertical=0
  squash=Math.max(0,squash-dt*6);player.scale.set(1+.16*squash,1-.26*squash+(vertical>0?.1:0),1+.16*squash)
  if(streakTimer>0){streakTimer-=dt;if(streakTimer<=0){streak=0;drawStreak()}}
  if(ready>0)ready-=dt
  else{
    surge=Math.min(1,surge+dt/RESPAWN_RAMP)
    runPace=Math.min(1,dist/route.end)*surge
    const speed=cfg.speed+((cfg.topSpeed??cfg.speed)-cfg.speed)*runPace
    dist+=dt*speed
    if(!height)bobPhase+=dt*speed*.55
  }
  place()
  if(dist>best){score+=Math.floor(dist)-Math.floor(best);best=dist;showScore()}

  for(const e of route.pickups){
    if(e.taken)continue
    e.mesh.rotation.y+=dt*3
    if(Math.abs(dist-e.d)<.9 && Math.abs(lat-e.x)<1.1 && Math.abs(height+1-e.y)<1.4){
      e.taken=true;e.mesh.visible=false;pending.push(e);embers++
      bumpStreak()
      e.awarded=cfg.embers.value*multiplier();score+=e.awarded;showScore(true)
      const at=e.mesh.getWorldPosition(popupPos)
      juice.pickup(at);sfx.coin(streak);worldPop(at,'+'+e.awarded,multiplier()>1?'hot':'')
    }
  }

  for(const b of route.boxes){
    if(b.taken)continue
    animateChest(b)
    if(Math.abs(dist-b.d)<1.05 && Math.abs(lat-b.x)<1.25 && Math.abs(height+1-b.y)<1.5){
      b.taken=true;b.mesh.visible=false
      juice.pickup(b.mesh.getWorldPosition(popupPos),true);sfx.chest()
      const lockedBoxWeapons=weaponCatalog.filter(w=>w.unlockType==='box' && !progress.weapons.has(w.id))
      if(lockedBoxWeapons.length){
        const pick=lockedBoxWeapons[Math.floor(Math.random()*lockedBoxWeapons.length)]
        progress.weapons.add(pick.id)
        b.unlockedId=pick.id
        bannerTimer=2.8
        hint.textContent=`Lucky Box! Unlocked: ${pick.name} (Hold Q)`
      }else{
        embers+=150;score+=300;showScore(true)
        bannerTimer=2.2
        hint.textContent='Lucky Box! +150 Embers Bonus'
      }
      pendingBoxes.push(b)
    }
  }

  for(const h of route.hazards){
    const rel=dist-h.d,cycle=(clock+h.d)%3.5,near=Math.abs(rel)
    if(h.type==='fire'){
      if(h.jet){if(near<80)h.jet.update(dt,cycle)}
      else{
        const size=cycle>2.2?2.6:cycle>1.5?.33:.06
        h.mesh.scale.y=size;h.mesh.position.y=size/2+.1
      }
    }
    if(h.type==='pendulum')h.swing.update(clock,near<65)
    if(h.mover && near<80)h.mover.update(dt,clock,dist,route,ready<=0)
    if((h.type==='gap' && rel>.35 && rel<2.65 && !height) ||
      (h.type==='rocks' && near<1.2 && Math.abs(lat-h.x)<2.1 && height<1.95) ||
      (h.type==='fire' && cycle>2.2 && near<1.2 && Math.abs(lat-h.x)<2.1) ||
      (h.type==='hurdle' && near<.5 && height<1) ||
      (h.type==='gate' && near<.7 && Math.abs(lat-h.x)>1 && height<2.45) ||
      (h.type==='pendulum' && near<1.2 && h.swing.hits(lat,height+.85,rel)) ||
      (h.mover && h.mover.hits(dist,lat,height))){
      die();return
    }
    if(!h.passed){
      const dx=Math.abs(lat-(h.x??0))
      if((h.type==='rocks' && near<1.2 && dx<3) ||
        (h.type==='fire' && near<1.2 && ((cycle>1.5 && cycle<=2.2 && dx<2.1) || (cycle>2.2 && dx<3))) ||
        (h.type==='hurdle' && near<.5 && height<1.8) ||
        (h.type==='gate' && near<.7 && dx>.55) ||
        (h.type==='pendulum' && near<1.2 && (h.swing.hits(lat+.75,height+.85,rel)||h.swing.hits(lat-.75,height+.85,rel)||h.swing.hits(lat,height+1.4,rel))) ||
        (h.mover && h.mover.near(dist,lat,height)))h.close=true
      if(h.mover?.behind?h.mover.behind(dist):rel>1.3){h.passed=true;if(h.close)closeCall()}
    }
  }
  const cp=route.checkpoint(dist);if(cp!==checkpoint){checkpoint=cp;pending=[];pendingBoxes=[]}
  drawProgress(dist/route.end)
  const quarter=Math.floor(dist/route.end*4)
  if(quarter>milestone && quarter<4){milestone=quarter;callout(['','25% · Keep climbing','Halfway there','75% · Almost out'][quarter],'milestone');sfx.milestone()}
  const defaultTip=ready>0?'Get ready…':dist<45?'Hit Lucky Boxes for weapons':''
  bars(cfg.name,cfg.placeholder?'Placeholder Runner Section':'Reach the gate','',bannerTimer>0?hint.textContent:defaultTip)
  if(dist>=route.end){
    clearSection('run')
    toRoom(camera.position)
    toRoom(aim)
    encounter()
    return
  }
}

function animateChest(chest){
  chest.mesh.rotation.y=.45+Math.sin(clock*1.8+chest.d)*.38
  chest.mesh.position.y=chest.y+Math.sin(clock*3+chest.d)*.14
}

function dropGuardianSword(){
  if(loot.visible)return
  if(boss?.userData?.weapon)boss.userData.weapon.visible=false
  loot.position.copy(boss.position)
  loot.position.y=1
  loot.visible=true
}

function dungeon(dt,rawDt){
  if(state==='shop'){
    doors.stall.userData.orb.rotation.y+=dt*2
    renderPassiveBar()
    return
  }
  handleDungeonHotkeys(rawDt)
  renderPassiveBar()

  if(state==='intro'){
    if(doors?.entry)doors.entry.position.y=Math.min(2,-2+age*2)
    boss?.userData?.animate?.(dt,'idle',0,true)
    bars(cfg.name,cfg.guardian,'',bannerTimer>0?hint.textContent:'Tap LMB light · Hold LMB heavy (parries minions) · RMB special · Hold Space phase-dash · Hold Q wheel')
    if(age>3.0)set('combat')
  }else if(state==='combat'){
    combat.update(dt)
    showHits(combat.hits);combat.hits.length=0
    if(cfg.dropRewardOnDefeat && combat.waves.bossActive && combat.bossHp===0){
      dropGuardianSword()
      loot.rotation.y+=dt*2
    }
    const aliveMobs=combat.enemies.filter(e=>e.alive).length
    const titleLabel=combat.bossReviving>0
      ?`${cfg.guardian} · DIVINE REVIVAL!`
      :combat.bossShielded
      ?`Barrier Active · Wave ${combat.waves.current}`
      :`${cfg.guardian} · Phase ${combat.bossPhase}${combat.bossRevived?' (Ascended)':''}`
    const targetMeter=meter('Guardian',100*combat.bossHp/cfg.hp,`${Number(combat.bossHp.toFixed(1))} / ${cfg.hp}`,'boss')
    const defaultTip=combat.bossReviving>0
      ?'Seraphic Gatekeeper is resurrecting at half health!'
      :combat.bossShielded
      ?`Terrain barriers raised! Take cover & defeat ${aliveMobs} ${aliveMobs===1?'enemy':'enemies'} to shatter shield!`
      :combat.phase==='wind' && combat.key==='signature'
      ?'Infernal Chain Hook — sidestep the crimson line!'
      :combat.phase==='wind' && combat.key==='barrage'
      ?'Bullet barrage incoming — Hold Space (>0.15s) to phase-dash through!'
      :combat.phase==='wind'
      ?(combat.key==='slam'?'Ground slam — clear the circle':'Heavy swing — dodge')
      :'Tap LMB light · Hold LMB heavy (parries minions) · Hold Space phase-dash'
    bars(titleLabel,cfg.name,targetMeter,bannerTimer>0?hint.textContent:defaultTip)
    if(!combat.hp){
      combat.elements?.dispose?.()
      player.visible=true;retries++;progress.potions=progress.entryPotions;set('defeat')
      hint.textContent='You fell · Restarting the encounter'
    }else if(combat.cleared){
      clearSection('fight')
      combat.elements?.dispose?.()
      if(doors?.hazardGroup)doors.hazardGroup.visible=false
      player.visible=true;progress.overheal=0;score+=500;showScore(true);set('collapse')
    }
  }else if(state==='defeat'){if(age>1.4)encounter()}
  else if(state==='collapse'){
    if(loot.visible)loot.rotation.y+=dt*2
    if(age>1.1){dropGuardianSword();set('reward')}
  }else{
    combat.move(dt,false);loot.rotation.y+=dt*2
    const nearSword=player.position.distanceTo(loot.position)<3
    if(state==='reward'){
      bars('Guardian defeated',cfg.sword,'',nearSword?'E · Reclaim the fallen sword':'Approach the golden blade')
      if(nearSword && pressed.has('claim')){
        progress.swords.add(cfg.sword)
        const blessing=GUARDIAN_BLESSINGS[stageId]
        if(blessing){
          progress.blessings.add(blessing.id)
          bannerTimer=3.2
          hint.textContent=`Reclaimed ${cfg.sword}! Blessing: ${blessing.name}`
        }
        loot.visible=false
        if(doors?.stall)doors.stall.visible=Boolean(cfg.next)
        set('exit')
      }
    }else{
      if(doors?.door)doors.door.position.y=Math.min(8,2.5+age*3)
      if(doors?.stall?.visible){
        doors.stall.userData.orb.rotation.y+=dt*2.5
        const nearShop=player.position.distanceTo(doors.stall.position)<3.2
        if(nearShop && pressed.has('claim')){openShop();return}
        const exitTip=nearShop?'E · Open Ember Shop (Potions & Weapons)':'Visit the Ember Merchant stall or walk through the open arch'
        bars('Chamber Cleared','Next: '+stages[cfg.next].name,'',bannerTimer>0?hint.textContent:exitTip)
      }else{
        bars('Heaven\'s Gate Opened','Final Ascent Ahead','',bannerTimer>0?hint.textContent:'Walk through the open arch to ascend to Heaven')
      }
      if(Math.abs(player.position.x)<2.5 && player.position.z<-28.5 && age>1){
        progress.stages.add(stageId);if(cfg.next)load(cfg.next);else ascent()
      }
    }
  }
}

function update(dt,rawDt){
  if(bannerTimer>0)bannerTimer=Math.max(0,bannerTimer-rawDt)
  if(pressed.has('pause')){
    if(state==='pause')resume()
    else if(state==='shop')closeShop()
    else if(wheelOpen)closeWheel(false)
    else if(!['title','victory'].includes(state))pause()
    return
  }
  if(['title','victory','pause'].includes(state))return
  age+=dt;elapsed+=dt;clock+=dt
  if(state==='run')run(dt)
  else if(state==='fall'){player.position.y-=dt*2;if(age>.7){resetRunner(true);set('run')}}
  else if(state==='heaven'){
    player.position.z-=dt*4
    bars('The last ascent','Follow the light','',age<4?'The way is open':'')
    if(-player.position.z>=99){
      set('victory');panel('You Reached<br><i>Heaven</i>',[...progress.swords].join(' · ')+'\n'+'Score '+score+' · '+embers+' embers\n'+Math.floor(elapsed/60)+'m '+Math.floor(elapsed%60)+'s   ·   '+retries+' retries',[['Restart',start],['Return to title',title]])
    }
  }else{
    dungeon(dt,rawDt)
    if(state==='combat'||state==='defeat'||state==='collapse')combat?.updateBossFall?.(dt)
  }
}

function frameCamera(dt){
  const p=player.position
  if(room.visible){
    const fx=T.MathUtils.clamp(p.x,-23,23), fz=T.MathUtils.clamp(p.z,-23,23)
    focus.set(fx,1.0,fz);eye.set(fx+9.5,11.5,fz+9.5)
    if(state==='collapse'){focus.set(boss.position.x,1.0,boss.position.z);eye.set(boss.position.x+7.5,9.0,boss.position.z+7.5)}
    const aspectScale=Math.max(1,1.35/camera.aspect);eye.sub(focus).multiplyScalar(aspectScale).add(focus)
  }else{
    if(state==='title'){eye.set(6,5,7);focus.set(0,1,-10)}
    else if(track.visible){
      runnerView(eye,focus)
      if(fpBlend>0){
        const t=fpBlend*fpBlend*(3-2*fpBlend)
        firstPersonView(fpEye,fpFocus);eye.lerp(fpEye,t);focus.lerp(fpFocus,t)
      }
    }
    else{eye.set(p.x*.45,4.8+p.y*.15,p.z+8);focus.set(p.x*.3,1,p.z-5)}
  }
  const k=1-Math.exp(-dt*(state==='intro'?1.4:7+fpBlend*45))
  camera.position.lerp(eye,k);aim.lerp(focus,k)
  if(combat?.shake>0){
    camera.position.x+=(Math.random()-.5)*combat.shake
    camera.position.y+=(Math.random()-.5)*combat.shake
    combat.shake=Math.max(0,combat.shake-dt*2.4)
  }
  camera.lookAt(aim)
  juice.camera(dt,{active:runnerActive(),speed:runPace,strafe,fpBlend})
}
const fpEye=new T.Vector3(),fpFocus=new T.Vector3()
const runnerActive=()=>track.visible && (state==='run'||state==='fall')
function toggleView(){
  firstPerson=!firstPerson;localStorage.setItem(VIEW_KEY,firstPerson?'fp':'tp')
  if(viewToggle){
    $('#view-mode').textContent=firstPerson?'First person':'Third person'
    viewToggle.classList.toggle('fp',firstPerson);viewToggle.classList.remove('nudge','flip');void viewToggle.offsetWidth;viewToggle.classList.add('flip')
  }
  if(runnerActive())callout(firstPerson?'First person':'Third person','view')
}

function updatePlayerAnimation(dt){
  if(state==='pause' || state==='shop')return
  const inCombat=['intro','combat','reward','exit'].includes(state)
  if(state==='run')animatePlayer(dt,height>0?'jump':ready>0||waitingForPickupPreview?'idle':'run',runPace,false)
  else if(state==='fall')animatePlayer(dt,'fall',0,false)
  else if(state==='heaven')animatePlayer(dt,'walk',0,false)
  else if(state==='defeat')animatePlayer(dt,'defeat',Math.min(age*2,.5),true)
  else if(['combat','reward','exit'].includes(state) && combat){
    const {state:animState,action,speed,progress:animProg}=combat.anim
    if(animState==='dash')animatePlayer(dt,'dash',animProg,true)
    else if(animState==='charge')animatePlayer(dt,action,animProg,true)
    else if(animState==='attack')animatePlayer(dt,action,animProg,true)
    else if(animState==='run')animatePlayer(dt,speed>.7?'run':'walk',speed,true)
    else animatePlayer(dt,'idle',0,true)
  }else animatePlayer(dt,'idle',0,inCombat)
}

Promise.all([rocksReady,pillarsReady,wardensReady,weaponsReady,hedgesReady,forestReady,celestialReady,infernoReady,luckyChestsReady,emberCoinsReady]).then(()=>{
  heaven(sky)
  replaceWeaponModel(player.userData.weapon,'ember')
  for(const [name,stage,height] of [['hell',stages.hell,2.35],['earth',stages.middleEarth,2.25],['heaven',stages.heavensGate,2.18]]){
    const guardian=bosses[name]
    replaceWeaponModel(guardian.userData.weapon,stage.rewardWeapon)
    guardian.userData.animate=animateWarden(name,guardian,height)
  }
  if(previewBossStage){
    start(previewBossStage)
    if(previewSwords){
      progress.weapons.add('cinder_greatsword').add('seraph_rapier')
      progress.equipped='cinder_greatsword'
    }
    encounter()
  }
  else if(previewPendulumStage)start(previewPendulumStage)
  else if(preview==='heaven-ascent'){start('heavensGate');ascent()}
  else if(preview==='heaven-dungeon'){start('heavensGate');encounter()}
  else if(previewRunnerStage)start(previewRunnerStage)
  else title()
  let prev=performance.now()
  let reportedError=false
  renderer.setAnimationLoop(now=>{
    try{
      const dt=Math.min(.05,Math.max(0,(now-prev)/1000));prev=now
      if(pressed.has('view'))toggleView()
      if(pressed.has('blur')){blurOn=!blurOn;localStorage.setItem('gmt-jam.blur',blurOn?'on':'off');callout(blurOn?'Motion blur on':'Motion blur off','view')}
      if(pressed.has('mute'))callout(sfx.toggleMute()?'Sound off':'Sound on','view')
      const gdt=wheelOpen?dt*.12:runnerActive()?juice.scaleDt(dt):dt
      update(gdt,dt);updatePlayerAnimation(gdt);showProgress(['run','fall'].includes(state))
      const wantFp=firstPerson && track.visible && ['run','fall','pause'].includes(state)
      fpBlend=T.MathUtils.clamp(fpBlend+(wantFp?dt:-dt)*4,0,1)
      if(fpBlend>.55 && track.visible){player.visible=false;bodyHidden=true}
      else if(bodyHidden){player.visible=true;bodyHidden=false}
      if(state==='run' && streakEl)streakEl.style.setProperty('--t',(streakTimer/STREAK_WINDOW).toFixed(3))
      const fighting=!!combat && room.visible && !['pause','shop','title','victory'].includes(state);showFightHud(fighting);if(fighting)drawFightHud()
      if(state!=='pause'){
        frameCamera(dt)
        const swingProg=state==='combat' && (combat.anim.state==='attack'||combat.anim.state==='charge')?combat.anim.progress:0
        updateSwordEffects(gdt,swingProg,{
          state:combat?.anim.state,
          action:combat?.anim.action,
          empowered:combat?.empowered
        })
        const active=runnerActive()
        juice.update(gdt,{active:active && state==='run' && !waitingForPickupPreview,speed:ready>0?0:runPace*surge,running:state==='run'&&!height&&ready<=0,airborne:height>0,trails:fpBlend<.5,fp:fpBlend>.5})
        sfx.wind(active && state==='run' && ready<=0?.25+runPace*.75:0)
      }else sfx.wind(0)
      if(cfg.forest)updateForestWater(clock)
      if(cfg.celestial)updateCloudDeck(clock)
      if(cfg.infernal)updateInfernalLava(clock)
      if(room.visible)doors.updateGlow(clock)
      pressed.clear()
      const blur=blurOn && state==='run' && runnerActive() && ready<=0?(.45+runPace*.75)*surge:0
      postFx.render(scene,camera,player,dt,blur)
    }catch(err){
      if(!reportedError){
        reportedError=true
        console.error('Frame error:',err)
        hint.textContent='Runtime error: '+(err?.message||err)
      }
    }
  })
  window.addEventListener('blur',()=>{held.clear();if(!['title','victory','pause'].includes(state))pause()})
}).catch(err=>{
  console.error('Startup failed:',err)
  $('#copy').textContent='Startup error: '+err.message
})