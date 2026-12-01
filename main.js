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
import {createCombatJuice} from './combat-juice.js'
import {MirrorTutorial} from './tutorial.js'
import {sfx} from './sfx.js'
import {createPostFx} from './post-fx.js'

const {Combat,MAX_HEARTS=3,MAX_OVERHEAL=2,POTION_HEARTS=2,equipWeaponMesh}=CombatMod
const {axis,pressed,held}=InputMod
const fallbackPointer={x:innerWidth*.5,y:innerHeight*.5}
window.addEventListener('pointermove',e=>{fallbackPointer.x=e.clientX;fallbackPointer.y=e.clientY})
const unlockAudio=()=>sfx.ensure?.()
window.addEventListener('pointerdown',unlockAudio,{once:true})
window.addEventListener('keydown',unlockAudio,{once:true})
const getPointer=()=>InputMod.pointer??fallbackPointer
const isWheelHeld=()=>Boolean(InputMod.wheelHeld || held.has('wheel') || held.has('cycleWeapon'))

const GUARDIAN_BLESSINGS={
  hell:{
    id:'hellfire_conduit',
    name:'Hellfire Conduit',
    sword:'Ember of the Fallen Sky',
    color:'#ff7a3d',
    desc:'Empowered Draw lasts 4.0s (+50% dmg) and Heavy finishers ignite targets.'
  },
  middleEarth:{
    id:'verdant_leech',
    name:'Verdant Leech',
    sword:'Blade of Middle Earth',
    color:'#7ee06a',
    desc:'Shattering Brittle enemies or breaking Obsidian Armor grants +1 Yellow Overheal Heart.'
  },
  heavensGate:{
    id:'empyrean_authority',
    name:'Empyrean Mandate',
    sword:'Crownblade of Heaven',
    color:'#ffd35e',
    desc:'Sovereign Authority of Heaven: +35% damage, wider detonations, periodic +1 Overheal barrier, and right to dwell in Paradise.'
  }
}

const $=s=>document.querySelector(s), menu=$('#menu'),hud=$('#hud'),hint=$('#hint')
const renderer=new T.WebGLRenderer({antialias:true})
const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,1,.1,180)
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
resize();addEventListener('resize',resize)

let blurOn=localStorage.getItem('gmt-jam.blur')==='on'
let shakeLevel=localStorage.getItem('gmt-jam.shake')||'full'
let qualityLevel=localStorage.getItem('gmt-jam.quality')||'high'

function applyQualitySetting(){
  const maxDpr=qualityLevel==='perf'?1.0:1.5
  renderer.setPixelRatio(Math.min(devicePixelRatio,maxDpr))
  renderer.setSize(innerWidth,innerHeight)
}
applyQualitySetting()
document.body.prepend(renderer.domElement)

const shakeMult=()=>shakeLevel==='off'?0:shakeLevel==='subtle'?.45:1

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
const combatJuice=createCombatJuice(scene,camera)
const postFx=createPostFx(renderer)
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

let weaponCatalog=[...(WeaponsMod.WEAPONS??[])]
if(!weaponCatalog.length){
  weaponCatalog=[{
    id:'ember_blade',name:'Ember Blade',unlockType:'starter',price:0,element:'solar',role:'Duelist',
    desc:'Balanced celestial blade.',
    createMesh:parent=>{if(!attachWeaponModel(parent,'ember'))sword(parent,0,0,0)}
  }]
}
function normalizeCatalogForShop(){
  for(const w of weaponCatalog){
    if(w.unlockType!=='starter'){
      w.unlockType='shop'
      w.price=w.id==='cinder_greatsword'?420:540
    }
  }
}
normalizeCatalogForShop()

export function registerWeapons(customList){
  if(Array.isArray(customList) && customList.length){
    weaponCatalog=customList
    normalizeCatalogForShop()
    const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
    if(starter && !progress.weapons.has(starter.id)){
      progress.weapons.add(starter.id)
      progress.equipped=starter.id
    }
  }
}
window.registerWeapons=registerWeapons
const getWeapon=id=>weaponCatalog.find(w=>w.id===id)??weaponCatalog[0]

// --- SELF-HEALING HUD, SETTINGS DRAWER & TRANSITION OVERLAYS ---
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

let shutterEl=$('#shutter-wipe')
if(!shutterEl){
  shutterEl=document.createElement('div')
  shutterEl.id='shutter-wipe'
  Object.assign(shutterEl.style,{
    position:'fixed',
    inset:'0',
    background:'#050407',
    borderBottom:'3px solid #ff9a40',
    boxShadow:'0 18px 45px rgba(0,0,0,0.92)',
    transform:'translateY(-102%)',
    pointerEvents:'none',
    zIndex:'30'
  })
  document.body.append(shutterEl)
}

let whiteVeilEl=$('#white-veil')
if(!whiteVeilEl){
  whiteVeilEl=document.createElement('div')
  whiteVeilEl.id='white-veil'
  Object.assign(whiteVeilEl.style,{
    position:'fixed',
    inset:'0',
    background:'#ffffff',
    opacity:'0',
    pointerEvents:'none',
    zIndex:'29'
  })
  document.body.append(whiteVeilEl)
}

let tutCardEl=$('#tut-card')
if(!tutCardEl){
  tutCardEl=document.createElement('div')
  tutCardEl.id='tut-card'
  tutCardEl.hidden=true
  Object.assign(tutCardEl.style,{
    position:'fixed',
    top:'18px',
    left:'50%',
    transform:'translateX(-50%)',
    padding:'12px 22px',
    borderRadius:'12px',
    background:'rgba(0, 0, 0, 0.90)',
    border:'1px solid rgba(255, 255, 255, 0.65)',
    boxShadow:'0 12px 32px rgba(0,0,0,0.75)',
    color:'#ffffff',
    textAlign:'center',
    zIndex:'12',
    pointerEvents:'none',
    minWidth:'310px',
    maxWidth:'520px'
  })
  tutCardEl.innerHTML='<small id="tut-step" style="display:block;letter-spacing:.14em;font-size:11px;color:#ffd470;margin-bottom:4px"></small><b id="tut-keys" style="display:inline-block;padding:2px 8px;border-radius:6px;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.45);font-size:12px;margin-bottom:6px"></b><p id="tut-msg" style="margin:0;font-size:13px;line-height:1.4;color:#e6dfd3"></p>'
  document.body.append(tutCardEl)
}

let sideUiStyle=document.getElementById('side-ui-style')
if(!sideUiStyle){
  sideUiStyle=document.createElement('style')
  sideUiStyle.id='side-ui-style'
  sideUiStyle.textContent=`
    #streak {
      left: auto !important;
      right: 22px !important;
      top: 94px !important;
      transform: none !important;
      text-align: right !important;
    }
    #popups .callout {
      left: auto !important;
      right: 24px !important;
      top: 158px !important;
      transform: none !important;
      text-align: right !important;
    }
    #shop .shop-card {
      max-height: 82vh;
      display: flex;
      flex-direction: column;
    }
    #shop-items {
      max-height: 52vh;
      overflow-y: auto;
      padding-right: 8px;
      overscroll-behavior: contain;
    }
    #shop-items::-webkit-scrollbar {
      width: 6px;
    }
    #shop-items::-webkit-scrollbar-track {
      background: rgba(255,255,255,0.06);
      border-radius: 4px;
    }
    #shop-items::-webkit-scrollbar-thumb {
      background: rgba(255,175,85,0.55);
      border-radius: 4px;
    }
    #settings-drawer {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(4, 3, 7, 0.78);
      backdrop-filter: blur(6px);
      z-index: 40;
    }
    #settings-drawer[hidden] {
      display: none;
    }
    .settings-box {
      width: min(440px, 92vw);
      background: rgba(16, 13, 22, 0.96);
      border: 1px solid rgba(255, 212, 112, 0.4);
      border-radius: 14px;
      padding: 22px 24px;
      color: #fff6e5;
      box-shadow: 0 20px 50px rgba(0,0,0,0.8);
    }
    .settings-box h2 {
      margin: 0 0 14px;
      font-size: 20px;
      color: #ffd470;
    }
    .settings-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 0;
      border-bottom: 1px solid rgba(255,255,255,0.08);
      gap: 12px;
    }
    .settings-row b {
      display: block;
      font-size: 13px;
    }
    .settings-row small {
      display: block;
      font-size: 11px;
      color: #b9b0a4;
    }
    .settings-keys {
      margin-top: 14px;
      padding: 10px 12px;
      border-radius: 8px;
      background: rgba(255,255,255,0.04);
      font-size: 11px;
      line-height: 1.55;
      color: #d6cec2;
    }
    .settings-close {
      margin-top: 16px;
      width: 100%;
    }
  `
  document.head.append(sideUiStyle)
}

const settingsEl=document.createElement('div')
settingsEl.id='settings-drawer'
settingsEl.hidden=true
settingsEl.innerHTML=`
  <div class="settings-box">
    <h2>Settings</h2>
    <div class="settings-row">
      <div><b>Sound Effects</b><small>Web Audio synth & combat foley</small></div>
      <button id="set-mute"></button>
    </div>
    <div class="settings-row">
      <div><b>Screen Shake</b><small>Camera impact & boss rumble</small></div>
      <button id="set-shake"></button>
    </div>
    <div class="settings-row">
      <div><b>Speed Blur</b><small>Runner peripheral motion blur</small></div>
      <button id="set-blur"></button>
    </div>
    <div class="settings-row">
      <div><b>Graphics Quality</b><small>Renderer pixel ratio scale</small></div>
      <button id="set-quality"></button>
    </div>
    <div class="settings-keys">
      <b>Controls:</b> A/D Steer · Space Jump / Hold Space Phase-Dash · Tap LMB Light / Hold LMB Heavy &amp; Deflect · RMB Special · Hold Q / 1-3 Weapon Wheel · R Potion · E Interact · Esc Pause
    </div>
    <button class="settings-close" id="set-close">Done</button>
  </div>
`
document.body.append(settingsEl)

function refreshSettingsLabels(){
  $('#set-mute').textContent=sfx.muted?'Muted':'On'
  $('#set-shake').textContent=shakeLevel==='off'?'Off':shakeLevel==='subtle'?'Subtle':'Full'
  $('#set-blur').textContent=blurOn?'On':'Off'
  $('#set-quality').textContent=qualityLevel==='perf'?'Performance':'High'
}
function openSettings(){refreshSettingsLabels();settingsEl.hidden=false}
function closeSettings(){settingsEl.hidden=true}

$('#set-mute').onclick=e=>{e.stopPropagation();sfx.toggleMute();refreshSettingsLabels()}
$('#set-shake').onclick=e=>{
  e.stopPropagation()
  shakeLevel=shakeLevel==='full'?'subtle':shakeLevel==='subtle'?'off':'full'
  localStorage.setItem('gmt-jam.shake',shakeLevel)
  refreshSettingsLabels()
}
$('#set-blur').onclick=e=>{
  e.stopPropagation()
  blurOn=!blurOn
  localStorage.setItem('gmt-jam.blur',blurOn?'on':'off')
  refreshSettingsLabels()
}
$('#set-quality').onclick=e=>{
  e.stopPropagation()
  qualityLevel=qualityLevel==='high'?'perf':'high'
  localStorage.setItem('gmt-jam.quality',qualityLevel)
  applyQualitySetting()
  refreshSettingsLabels()
}
$('#set-close').onclick=e=>{e.stopPropagation();closeSettings()}

const shopEl=document.createElement('section')
shopEl.id='shop';shopEl.hidden=true
shopEl.innerHTML='<div class="shop-card"><h2>Ember Merchant</h2><div class="shop-sub" id="shop-embers"></div><div class="shop-grid" id="shop-items"></div><button id="shop-close">Continue to Chamber</button></div>'
document.body.append(shopEl)

// --- 3D EXIT PORTAL VORTEX (SPAWNS AFTER BOSS DEFEAT) ---
const exitPortal=new T.Group()
const exitOuterMat=new T.MeshBasicMaterial({color:0xffd470,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false})
const exitInnerMat=new T.MeshBasicMaterial({color:0x7ee8ff,transparent:true,opacity:.75,side:T.DoubleSide,depthWrite:false})
const exitCoreMat=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.26,side:T.DoubleSide,depthWrite:false})
const exitOuterRing=new T.Mesh(new T.RingGeometry(1.75,2.15,32),exitOuterMat)
const exitInnerRing=new T.Mesh(new T.RingGeometry(1.05,1.38,24),exitInnerMat)
const exitCoreDisc=new T.Mesh(new T.CircleGeometry(1.85,32),exitCoreMat)
exitPortal.add(exitOuterRing,exitInnerRing,exitCoreDisc)
exitPortal.position.set(0,2.45,-28.2)
exitPortal.visible=false

function showExitPortal(on,accentHex=0xffd470){
  exitPortal.visible=on
  if(on){
    exitOuterMat.color.setHex(accentHex)
    if(exitPortal.parent!==room)room.add(exitPortal)
  }
}

function clearPostBossArtifacts(){
  for(const sel of ['#radar','#minimap','#boss-radar','.radar','.minimap']){
    const el=document.querySelector(sel)
    if(el)el.hidden=true
  }
  if(combat){
    combat.clearArenaEffects()
    for(const m of Object.values(combat.markers??{}))m.visible=false
  }
  if(doors?.hazardGroup)doors.hazardGroup.visible=false
}

let state,prior,cfg,route,doors,combat,tutorial,age,elapsed,retries,checkpoint,vertical,strafe,clock,stageId,dist,lat,height,ready=0,surge=1,jumpBuffer=0,squash=0,best=0
let pending=[],pendingBoxes=[],stageScore=0,stageEmbers=0,score=0,embers=0,bannerTimer=0
let shutterY=-102, shutterTarget=-102, onShutterClosed=null
let whiteAlpha=0, whiteFadeTimer=0
let pactVisualApplied=false
const gateEye=new T.Vector3(), gateFocus=new T.Vector3()
const MAX_POTIONS=3
const progress={
  swords:new Set(),
  stages:new Set(),
  blessings:new Set(),
  shopPassives:new Set(),
  dashLevel:0,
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
  if(!['combat','reward','exit','pre_shop','tutorial_combat','cutscene'].includes(s))closeWheel(false)
}
function panel(title,copy,actions){
  menu.hidden=false;hud.hidden=$('#score').hidden=true;shopEl.hidden=true;tutCardEl.hidden=true;settingsEl.hidden=true;hint.textContent=''
  closeWheel(false)
  menu.classList.remove('paused');$('#sections').hidden=true
  $('h1').innerHTML=title;$('#copy').textContent=copy;$('#buttons').replaceChildren()
  for(const [name,fn] of actions){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{b.blur();fn()};$('#buttons').append(b)}
  const sb=document.createElement('button')
  sb.textContent='Settings'
  sb.onclick=()=>{sb.blur();openSettings()}
  $('#buttons').append(sb)
}
function play(){menu.hidden=true;hud.hidden=$('#score').hidden=stageId==='tutorial' || state==='cutscene'}

function triggerShutterTransition(accentHex,callback){
  if(shutterEl){
    const hex='#'+new T.Color(accentHex??0xff9a40).getHexString()
    shutterEl.style.borderBottomColor=hex
  }
  shutterTarget=0
  onShutterClosed=()=>{
    callback?.()
    shutterTarget=-102
  }
}

function updateShutter(dt){
  if(!shutterEl)return
  if(Math.abs(shutterY-shutterTarget)>.05){
    const speed=shutterTarget===0?520:460
    if(shutterY<shutterTarget)shutterY=Math.min(shutterTarget,shutterY+speed*dt)
    else shutterY=Math.max(shutterTarget,shutterY-speed*dt)
    shutterEl.style.transform=`translateY(${shutterY.toFixed(1)}%)`
    if(shutterTarget===0 && shutterY>=0 && onShutterClosed){
      const fn=onShutterClosed
      onShutterClosed=null
      fn()
    }
  }
}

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
  tutorial?.onWeaponSwitched?.()
  bannerTimer=1.4
  hint.textContent=`Equipped: ${w.name} · Empowered Draw!`
  return true
}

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
    const statusText=!unlocked?'Shop Locked':cd<=0?'RMB Ready':`RMB ${cd.toFixed(1)}s`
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
  $('#wheel-desc').textContent=unlocked?(activeW.desc||''):'Purchase at the Ember Merchant stall before a dungeon.'
  const cd=combat?.getSpecialCooldownFor?.(activeW.id)??0
  $('#wheel-special').textContent=unlocked?(cd<=0?'Special [RMB]: READY':`Special [RMB]: Recharging (${cd.toFixed(1)}s)`):''
}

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

const SHOP_PASSIVES=[
  {
    id:'chrono_parry',
    code:'PARRY',
    name:'Chrono Riposte',
    price:320,
    desc:'Deflecting an orb with a Heavy strike refunds 65% of your Special cooldown immediately.'
  },
  {
    id:'twin_wave',
    code:'WAVE',
    name:'Crescent Finisher',
    price:380,
    desc:'Every 3rd light or heavy combo finisher unleashes a piercing solar crescent wave.'
  },
  {
    id:'combo_siphon',
    code:'VAMP',
    name:'Soul Siphon',
    price:420,
    desc:'Every 12-hit combo restores +1 Yellow Overheal Heart.'
  }
]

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

  if(progress.dashLevel>0){
    items.push({
      key:'dash_cap',
      icon:'./sprites/dash_cap.png',
      fallback:`+${progress.dashLevel*25}%`,
      active:true,
      tag:'DASH CAPACITOR',
      name:`Phase Capacitor Lv.${progress.dashLevel}`,
      desc:`Increases Sandevistan phase-dash duration and meter capacity by +${progress.dashLevel*25}%.`
    })
  }

  for(const sp of SHOP_PASSIVES){
    if(!progress.shopPassives.has(sp.id))continue
    items.push({
      key:sp.id,
      icon:`./sprites/${sp.id}.png`,
      fallback:sp.code,
      active:true,
      tag:'MERCHANT PASSIVE',
      name:sp.name,
      desc:sp.desc
    })
  }

  for(const blessing of Object.values(GUARDIAN_BLESSINGS)){
    if(!progress.blessings.has(blessing.id))continue
    items.push({
      key:blessing.id,
      icon:`./sprites/${blessing.id}.png`,
      fallback:blessing.name.slice(0,4).toUpperCase(),
      active:true,
      tag:blessing.id==='empyrean_authority'?'HEAVENLY AUTHORITY':'GUARDIAN BLESSING',
      name:blessing.name,
      desc:blessing.desc
    })
  }
  return items
}

function renderPassiveBar(){
  const show=menu.hidden && ['combat','reward','exit','shop','pre_shop','tutorial_combat'].includes(state)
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

// --- SCROLLABLE PRE-DUNGEON EMBER MERCHANT SHOP ---
function openShop(){
  set('shop')
  shopEl.hidden=false
  renderShop()
}
function closeShop(){
  shopEl.hidden=true
  set('pre_shop')
}
$('#shop-close').onclick=e=>{e.stopPropagation();$('#shop-close').blur();closeShop()}

function renderShop(){
  const dashPct=100+progress.dashLevel*25
  $('#shop-embers').textContent=`Embers: ✦ ${embers}  ·  Hearts: ${progress.maxHp}${progress.overheal?'+'+progress.overheal:''}  ·  Dash Cap: ${dashPct}%`
  const grid=$('#shop-items')
  grid.replaceChildren()

  const addRow=(title,desc,btnText,disabled,onBuy)=>{
    const row=document.createElement('div');row.className='shop-item'
    row.innerHTML=`<div><b>${title}</b><small>${desc}</small></div>`
    const btn=document.createElement('button');btn.textContent=btnText;btn.disabled=disabled
    btn.onclick=e=>{
      e.stopPropagation();btn.blur();onBuy()
      combat?.applyShopUpgrades?.(progress.shopPassives,progress.dashLevel*.25)
      if(combat)combat.overheal=progress.overheal
      showScore(true);renderPassiveBar();renderShop()
    }
    row.append(btn);grid.append(row)
  }

  for(const w of weaponCatalog){
    if(w.unlockType==='starter')continue
    const owned=progress.weapons.has(w.id)
    addRow(
      `[Sword] ${w.name}`,
      w.desc||'Forged arsenal blade.',
      owned?'Owned':`${w.price} ✦`,
      owned || embers<w.price,
      ()=>{
        embers-=w.price
        progress.weapons.add(w.id)
        equipWeaponById(w.id,true)
      }
    )
  }

  const dashCost=280+progress.dashLevel*100
  addRow(
    `Dash Capacitor (Tier ${progress.dashLevel}/2)`,
    'Increases Sandevistan phase-dash duration and maximum meter by +25%.',
    progress.dashLevel>=2?'Maxed':`${dashCost} ✦`,
    progress.dashLevel>=2 || embers<dashCost,
    ()=>{
      embers-=dashCost
      progress.dashLevel++
    }
  )

  addRow(
    `Heart Container (${progress.maxHp}/5)`,
    'Permanently increases your maximum heart capacity by +1.',
    progress.maxHp>=5?'Maxed':'400 ✦',
    progress.maxHp>=5 || embers<400,
    ()=>{embers-=400;progress.maxHp++}
  )

  const fullPotions=progress.potions>=MAX_POTIONS
  addRow(
    `Crimson Draught (${progress.potions}/${MAX_POTIONS})`,
    `Restores ${POTION_HEARTS} hearts (R or F).`,
    fullPotions?'Maxed':'175 ✦',
    fullPotions || embers<175,
    ()=>{embers-=175;progress.potions++}
  )

  addRow(
    'Vitality Overheal (+2)',
    `Grants ${MAX_OVERHEAL} yellow overheal hearts for the upcoming boss fight.`,
    progress.overheal>=MAX_OVERHEAL?'Maxed':'260 ✦',
    progress.overheal>=MAX_OVERHEAL || embers<260,
    ()=>{embers-=260;progress.overheal=MAX_OVERHEAL}
  )

  for(const p of SHOP_PASSIVES){
    const owned=progress.shopPassives.has(p.id)
    addRow(
      `[Passive] ${p.name}`,
      p.desc,
      owned?'Equipped':`${p.price} ✦`,
      owned || embers<p.price,
      ()=>{embers-=p.price;progress.shopPassives.add(p.id)}
    )
  }
}

function applyShopRealmTheme(){
  if(!doors?.stall)return
  const accent=cfg.shopColor??0xff6b3d
  doors.stall.traverse(node=>{
    if(node.isMesh && node.material){
      if(node===doors.stall.userData.orb){
        node.material.color?.setHex(accent)
      }else if(node.material.emissive){
        node.material.emissive.setHex(accent)
        node.material.emissiveIntensity=.35
      }
    }
  })
}

function applyRealmAtmosphere(){
  pactVisualApplied=false
  scene.background=cfg.void?new T.Color(0x000000):cfg.infernal?infernalSky():cfg.celestial?celestialSky():cfg.forest?forestSky():new T.Color(cfg.sky)
  scene.fog=new T.FogExp2(cfg.void?0x000000:cfg.sky,cfg.void?.028:cfg.infernal?.014:cfg.celestial?.018:cfg.forest?.025:.017)
  light.color.setHex(cfg.void?0xffffff:cfg.celestial?0xf6f4ff:cfg.forest?0xf0ebc9:0xffe8ce)
  light.groundColor.setHex(cfg.void?0x000000:cfg.celestial?0x9dadda:cfg.forest?0x60744c:0xbc7773)
  light.intensity=cfg.void?1.2:cfg.celestial?1.34:cfg.forest?1.65:2.1
  sun.color.setHex(cfg.void?0xffffff:cfg.celestial?0xffeac9:cfg.forest?0xf7e8ad:0xffdcba)
  sun.intensity=cfg.void?1.4:cfg.celestial?1.56:cfg.forest?2.05:2.5
}

function applyDevilPactAtmosphere(){
  if(pactVisualApplied)return
  pactVisualApplied=true
  scene.background=new T.Color(0x180408)
  if(scene.fog){
    scene.fog.color.setHex(0x2b070c)
    scene.fog.density=.022
  }
  light.color.setHex(0xff5a4a)
  light.groundColor.setHex(0x140204)
  light.intensity=1.55
  sun.color.setHex(0xff3b2a)
  sun.intensity=2.1
  callout('THE GATEKEEPER SEALED AN ABYSSAL PACT!','lost')
}

function tintChestsBrightYellow(routeObj){
  for(const b of routeObj?.boxes??[]){
    if(!b.mesh)continue
    b.mesh.traverse(node=>{
      if(node.isMesh && node.material){
        const mat=node.material.clone()
        if(mat.color)mat.color.setHex(0xffe600)
        if(mat.emissive){
          mat.emissive.setHex(0xffb700)
          mat.emissiveIntensity=.42
        }
        node.material=mat
      }
    })
  }
}

const cpBaseGeo=new T.CylinderGeometry(1.15,1.35,.22,24).translate(0,.11,0)
const cpPoleGeo=new T.CylinderGeometry(.07,.09,3.4,10).translate(0,1.7,0)
const cpPennantGeo=new T.ConeGeometry(.65,1.35,4).rotateZ(-Math.PI/2).translate(.65,2.85,0)
const cpParticleGeo=new T.BoxGeometry(.14,.14,.14)

let checkpointFlags=[]
let checkpointParticles=[]

function clearCheckpoints(){
  for(const cp of checkpointFlags){
    cp.group.removeFromParent()
    cp.baseMat.dispose()
    cp.flagMat.dispose()
  }
  checkpointFlags.length=0
  for(const pt of checkpointParticles){
    pt.mesh.removeFromParent()
    pt.mat.dispose()
  }
  checkpointParticles.length=0
}

function buildCheckpointFlags(trackGroup,routeObj,flagHex){
  clearCheckpoints()
  if(cfg.void || !routeObj)return
  const color=flagHex??0xff4d1f
  const fractions=[.25,.50,.75]

  fractions.forEach((frac,idx)=>{
    const d=routeObj.end*frac
    const pos=new T.Vector3()
    const h=routeObj.at(d,0,pos)

    const g=new T.Group()
    g.position.set(pos.x,0,pos.z)
    g.rotation.y=h

    const baseMat=new T.MeshStandardMaterial({
      color:0x1b1a22,
      emissive:color,
      emissiveIntensity:.25,
      roughness:.45
    })
    const base=new T.Mesh(cpBaseGeo,baseMat)
    g.add(base)

    const poleMat=new T.MeshStandardMaterial({color:0xe8e4dc,metalness:.6,roughness:.3})
    const pole=new T.Mesh(cpPoleGeo,poleMat)
    pole.position.x=-2.9
    g.add(pole)

    const flagMat=new T.MeshStandardMaterial({
      color,
      emissive:color,
      emissiveIntensity:.35,
      roughness:.35
    })
    const pennant=new T.Mesh(cpPennantGeo,flagMat)
    pennant.position.x=-2.9
    g.add(pennant)

    trackGroup.add(g)
    checkpointFlags.push({
      index:idx,
      d,
      group:g,
      pennant,
      baseMat,
      flagMat,
      color,
      reached:false
    })
  })
}

function triggerCheckpointBurst(cp){
  cp.reached=true
  cp.baseMat.emissiveIntensity=.85
  cp.flagMat.emissiveIntensity=.95
  for(let i=0;i<28;i++){
    const mat=new T.MeshBasicMaterial({
      color:i%3===0?0xffffff:cp.color,
      transparent:true,
      opacity:1,
      blending:T.AdditiveBlending,
      depthWrite:false
    })
    const mesh=new T.Mesh(cpParticleGeo,mat)
    const ang=(i/28)*Math.PI*2
    const rad=.4+Math.random()*.8
    mesh.position.set(
      cp.group.position.x+Math.cos(ang)*rad,
      .35+Math.random()*.5,
      cp.group.position.z+Math.sin(ang)*rad
    )
    track.add(mesh)
    checkpointParticles.push({
      mesh,
      mat,
      vx:Math.cos(ang)*(2.2+Math.random()*2.8),
      vy:4.5+Math.random()*4.5,
      vz:Math.sin(ang)*(2.2+Math.random()*2.8),
      age:0,
      life:.75+Math.random()*.35
    })
  }
}

function updateCheckpoints(dt){
  for(const cp of checkpointFlags){
    cp.pennant.rotation.y=Math.sin(clock*6+cp.index)*.22
    if(!cp.reached && dist>=cp.d){
      triggerCheckpointBurst(cp)
      checkpoint=cp.d
      pending=[]
      pendingBoxes=[]
      callout(`Checkpoint ${cp.index+1} Reached!`,'milestone')
      sfx.milestone()
    }
  }
  for(let i=checkpointParticles.length-1;i>=0;i--){
    const pt=checkpointParticles[i]
    pt.age+=dt
    if(pt.age>=pt.life){
      pt.mesh.removeFromParent()
      pt.mat.dispose()
      checkpointParticles.splice(i,1)
      continue
    }
    pt.vy-=6.5*dt
    pt.mesh.position.x+=pt.vx*dt
    pt.mesh.position.y+=pt.vy*dt
    pt.mesh.position.z+=pt.vz*dt
    pt.mesh.rotation.x+=dt*7
    pt.mesh.rotation.y+=dt*8
    const t=1-pt.age/pt.life
    pt.mat.opacity=t
    pt.mesh.scale.setScalar(.5+t*.9)
  }
}

const voidBlackMat=new T.MeshBasicMaterial({color:0x000000,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
const voidEdgeMat=new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.92})
const voidPillarGeo=new T.CylinderGeometry(.55,.68,6.5,8).translate(0,3.25,0)
const voidPillarEdges=new T.EdgesGeometry(voidPillarGeo,15)
const voidWallGeo=new T.BoxGeometry(3.6,2.4,1.6).translate(0,1.2,0)
const voidWallEdges=new T.EdgesGeometry(voidWallGeo,15)
const voidGapGeo=new T.BoxGeometry(8.2,.14,2.8).translate(0,-.04,0)
const voidGapEdges=new T.EdgesGeometry(voidGapGeo,15)
const voidWireMeshes=new Set()

function buildVoidObstaclesAndPillars(trackGroup,routeObj){
  const totalDist=routeObj?.end??220
  for(let d=14;d<totalDist-10;d+=22){
    for(const side of [-1,1]){
      const pos=new T.Vector3()
      const h=routeObj.at(d,side*6.2,pos)
      const pillar=new T.Mesh(voidPillarGeo,voidBlackMat)
      pillar.position.set(pos.x,0,pos.z)
      pillar.rotation.y=h
      const lines=new T.LineSegments(voidPillarEdges,voidEdgeMat)
      pillar.add(lines)
      voidWireMeshes.add(pillar)
      voidWireMeshes.add(lines)
      trackGroup.add(pillar)
    }
  }

  for(const haz of routeObj?.hazards??[]){
    const pos=new T.Vector3()
    const h=routeObj.at(haz.d,haz.x??0,pos)
    if(haz.type==='rocks'){
      const wall=new T.Mesh(voidWallGeo,voidBlackMat)
      wall.position.set(pos.x,0,pos.z)
      wall.rotation.y=h
      const lines=new T.LineSegments(voidWallEdges,voidEdgeMat)
      wall.add(lines)
      voidWireMeshes.add(wall)
      voidWireMeshes.add(lines)
      trackGroup.add(wall)
    }else if(haz.type==='gap'){
      const gapPos=new T.Vector3()
      const gh=routeObj.at(haz.d+1.5,0,gapPos)
      const pitFrame=new T.LineSegments(voidGapEdges,voidEdgeMat)
      pitFrame.position.set(gapPos.x,.04,gapPos.z)
      pitFrame.rotation.y=gh
      voidWireMeshes.add(pitFrame)
      trackGroup.add(pitFrame)
    }
  }
}

function applyVoidWireframe(group,stripRoadsideProps=false){
  if(stripRoadsideProps && route){
    for(const child of [...group.children]){
      if(voidWireMeshes.has(child))continue
      let isRoadOrGate=false
      if(child.position.distanceTo(route.endPos)<14)isRoadOrGate=true
      child.traverse(n=>{
        if(n.isMesh && !voidWireMeshes.has(n) && n.geometry?.type==='BoxGeometry'){
          const p=n.geometry.parameters
          if(p && p.width>=7 && p.height<=1.5)isRoadOrGate=true
        }
      })
      if(!isRoadOrGate){
        child.removeFromParent()
      }
    }
  }

  const targets=[]
  group.traverse(node=>{
    if(node.isMesh && !node.isLineSegments && !voidWireMeshes.has(node)){
      targets.push(node)
    }
  })
  for(const mesh of targets){
    voidWireMeshes.add(mesh)
    mesh.material=voidBlackMat
    if(mesh.geometry){
      const edges=new T.EdgesGeometry(mesh.geometry,22)
      const lines=new T.LineSegments(edges,voidEdgeMat)
      voidWireMeshes.add(lines)
      mesh.add(lines)
    }
  }
}

const shopCorridorGroup=new T.Group()

function buildShopCorridor(){
  shopCorridorGroup.clear()
  const accent=cfg.shopColor??0xff6b3d
  const stoneHex=cfg.stone??0x4f414d
  const floorMat=new T.MeshStandardMaterial({color:stoneHex,roughness:.85})
  const trimMat=new T.MeshStandardMaterial({color:accent,emissive:accent,emissiveIntensity:.38,roughness:.4})
  const wallMat=new T.MeshStandardMaterial({color:0x141218,roughness:.9})

  const deck=new T.Mesh(new T.BoxGeometry(9,.8,25),floorMat)
  deck.position.set(0,-.4,-.5)
  shopCorridorGroup.add(deck)

  for(const side of [-1,1]){
    const rail=new T.Mesh(new T.BoxGeometry(.35,.45,25),trimMat)
    rail.position.set(side*4.35,.22,-.5)
    shopCorridorGroup.add(rail)
  }

  for(const side of [-1,1]){
    const pillar=new T.Mesh(new T.BoxGeometry(.9,5.4,1.1),wallMat)
    pillar.position.set(side*2.3,2.7,-12.5)
    shopCorridorGroup.add(pillar)

    const strip=new T.Mesh(new T.BoxGeometry(.18,4.8,.2),trimMat)
    strip.position.set(side*1.82,2.5,-12.0)
    shopCorridorGroup.add(strip)
  }
  const lintel=new T.Mesh(new T.BoxGeometry(5.6,.85,1.2),wallMat)
  lintel.position.set(0,5.2,-12.5)
  shopCorridorGroup.add(lintel)

  const portalMat=new T.MeshBasicMaterial({color:accent,transparent:true,opacity:.32,side:T.DoubleSide,depthWrite:false})
  const portal=new T.Mesh(new T.PlaneGeometry(3.7,4.8),portalMat)
  portal.position.set(0,2.4,-12.5)
  shopCorridorGroup.add(portal)

  if(doors?.stall){
    doors.stall.visible=true
    doors.stall.position.set(-2.95,0,-3.0)
    doors.stall.rotation.y=Math.PI/2
    applyShopRealmTheme()
    shopCorridorGroup.add(doors.stall)
  }
}

function buildRunnerCourse(){
  for(const hazard of route?.hazards??[])hazard.swing?.dispose()
  clearCheckpoints()
  track.clear()
  voidWireMeshes.clear()

  const segments=generateRoute(cfg)
  route=runner(track,cfg,segments)

  if(cfg.void){
    applyVoidWireframe(track,true)
    buildVoidObstaclesAndPillars(track,route)
  }else{
    tintChestsBrightYellow(route)
    buildCheckpointFlags(track,route,cfg.flagColor)
  }
}

function load(id){
  for(const hazard of route?.hazards??[])hazard.swing?.dispose()
  tutorial?.dispose();tutorial=null
  shopCorridorGroup.removeFromParent()
  showExitPortal(false)
  clearCheckpoints()
  combat?.dispose();combatJuice.reset();track.clear();room.clear();voidWireMeshes.clear()
  stageId=id;cfg=stages[id]
  boss=bosses[cfg.wardenModels]??hellBoss
  loot.clear()
  loot.rotation.set(0,0,0)
  loot.visible=false
  if(!cfg.void){
    if(!cfg.rewardWeapon||!attachWeaponModel(loot,cfg.rewardWeapon,1.2))sword(loot)
    room.add(boss,loot)
  }
  doors=arena(room,cfg)
  buildRunnerCourse()
  if(cfg.void){
    applyVoidWireframe(room,false)
  }else{
    applyShopRealmTheme()
  }
  applyRealmAtmosphere()
  juice.setRealm(cfg.void?'heaven':realmOf(cfg));postFx.setRealm(cfg.void?'heaven':realmOf(cfg));milestone=0
  stageScore=score;stageEmbers=embers;checkpoint=clock=best=0
  resetRunner(false)
  set('run')
  if(hud)$('#score').hidden=cfg.void===true
}

const JUMP=22.4, RISE_GRAVITY=70, FALL_GRAVITY=95, JUMP_BUFFER=.15
const RESPAWN_PAUSE=.6, RESPAWN_RAMP=1.1
let runPace=0
function resetRunner(respawn=false){
  track.visible=true;room.visible=sky.visible=false;player.visible=true
  dist=checkpoint;lat=height=vertical=strafe=squash=jumpBuffer=0;player.scale.set(1,1,1)
  ready=respawn?RESPAWN_PAUSE:0;surge=respawn?0:1;runPace=0;pending=[];pendingBoxes=[];pendingBonus=0
  for(const h of route.hazards){h.passed=h.d+1.3<dist;h.close=false;h.mover?.reset(dist,route)}
  streak=0;streakTimer=0;drawStreak();juice.reset();combatJuice.reset()
  if(stageId==='tutorial'){
    firstPerson=true
    fpBlend=1
  }
  place();runnerView(camera.position,aim)
}
function restartStage(){
  score=stageScore;embers=stageEmbers;best=checkpoint=0;showScore()
  buildRunnerCourse()
  resetRunner(false)
}
function showScore(pop=false){
  $('#points').textContent=score;$('#embers').textContent='✦ '+embers
  if(pop){const el=$('#points');el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')}
}
function die(){
  for(const e of pending){e.taken=false;e.mesh.visible=true;embers-=(e.awarded??cfg.embers.value);score-=(e.awarded??cfg.embers.value)}
  for(const b of pendingBoxes){b.taken=false;b.mesh.visible=true;embers-=65;score-=350}
  embers=Math.max(stageEmbers,embers)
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

const SECTIONS=Object.entries(stages).filter(([id])=>id!=='tutorial').flatMap(([id,s])=>[
  {key:id+':run',stage:id,kind:'Runner',name:s.name},
  {key:id+':fight',stage:id,kind:'Combat',name:s.guardian}
])
const cleared=new Set()
function clearSection(kind){
  if(stageId==='tutorial')return
  cleared.add(stageId+':'+kind)
}

// Plays the cutscene right after the tutorial (whether completed or skipped) and before Runner 1 (Hell)
function enterCutsceneBeforeHell(){
  tutorial?.dispose?.();tutorial=null
  combat?.dispose?.();combat=null
  shopEl.hidden=true
  tutCardEl.hidden=true
  settingsEl.hidden=true
  showExitPortal(false)
  closeWheel(false)
  menu.hidden=true
  hud.hidden=true
  $('#score').hidden=true
  progressBar.hidden=true
  set('cutscene')

  playCutscene(()=>{
    const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
    progress.weapons=new Set([starter.id]);progress.equipped=starter.id;progress.lastWeapon=starter.id
    equipWeaponMesh?.(player,starter)
    progress.potions=1;progress.maxHp=MAX_HEARTS;progress.overheal=0;progress.entryPotions=1
    embers=0;score=0;showScore()

    whiteAlpha=1
    whiteFadeTimer=2.6
    if(whiteVeilEl)whiteVeilEl.style.opacity='1'

    load('hell')
    firstPerson=localStorage.getItem(VIEW_KEY)==='fp'
    fpBlend=0
    ready=2.6
    surge=0
    hud.hidden=true
    $('#score').hidden=true
    progressBar.hidden=true
  })
}

function start(id='tutorial'){
  const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
  cleared.clear()
  progress.swords.clear();progress.stages.clear();progress.blessings.clear();progress.shopPassives.clear()
  progress.dashLevel=0
  progress.weapons=new Set([starter.id]);progress.equipped=starter.id;progress.lastWeapon=starter.id
  equipWeaponMesh?.(player,starter)
  progress.potions=1;progress.maxHp=MAX_HEARTS;progress.overheal=0;progress.entryPotions=1
  elapsed=retries=score=embers=0;showScore();load(id);play()
}

function title(){
  start('tutorial');set('title')
  panel(
    'From Hell<br><i>to Heaven</i>',
    'Ascend from the abyss, claim the Crownblade, and earn the authority to dwell in Heaven.\nRun · A/D to steer, Space to jump\nFight · Tap LMB light, Hold LMB heavy (parries orbs), RMB special, Hold Space phase-dash, Hold Q wheel, R potion',
    [
      ['Start Ascent',()=>start('tutorial')],
      ['Skip Tutorial',()=>enterCutsceneBeforeHell()]
    ]
  )
}

function enterPreShop(){
  track.visible=sky.visible=false;room.visible=true;loot.visible=false;shopEl.hidden=true;tutCardEl.hidden=true
  showExitPortal(false)
  juice.reset();combatJuice.reset()
  if(bodyHidden){player.visible=true;bodyHidden=false}
  fpBlend=0

  boss.visible=false
  boss.removeFromParent()

  for(const child of room.children)child.visible=false
  buildShopCorridor()
  room.add(shopCorridorGroup)
  shopCorridorGroup.visible=true

  player.position.set(0,0,9.5);player.rotation.set(0,0,0);player.scale.set(1,1,1);player.visible=true
  animatePlayer(.05,'idle',0,true)

  combat?.dispose?.()
  combat=new Combat(room,player,boss,cfg,progress.maxHp,getWeapon(progress.equipped),{solids:[],hazards:[]},progress.blessings)
  combat.overheal=progress.overheal
  combat.waves.bossActive=false
  combat.shopCorridor=true
  combat.applyShopUpgrades(progress.shopPassives,progress.dashLevel*.25)
  set('pre_shop')
}

function enterTutorialCombat(){
  track.visible=sky.visible=false;room.visible=true;loot.visible=false;shopEl.hidden=true
  showExitPortal(false)
  juice.reset();combatJuice.reset()
  if(bodyHidden){player.visible=true;bodyHidden=false}
  firstPerson=localStorage.getItem(VIEW_KEY)==='fp'
  fpBlend=0
  boss.visible=false
  boss.removeFromParent()
  applyVoidWireframe(room,false)
  if(shutterEl)shutterEl.style.borderBottomColor='#ffffff'
  if(tutCardEl){
    tutCardEl.style.borderColor='rgba(255,255,255,0.65)'
    tutCardEl.style.background='rgba(0,0,0,0.92)'
  }

  player.position.set(0,0,5);player.rotation.set(0,0,0);player.scale.set(1,1,1);player.visible=true
  animatePlayer(.05,'idle',0,true)
  if(doors?.door)doors.door.position.y=2.5
  if(doors?.entry)doors.entry.position.y=2
  if(doors?.stall)doors.stall.visible=false
  if(doors?.hazardGroup)doors.hazardGroup.visible=false

  const starter=weaponCatalog.find(w=>w.unlockType==='starter')??weaponCatalog[0]
  progress.weapons=new Set([starter.id]);progress.equipped=starter.id;progress.lastWeapon=starter.id
  progress.potions=1

  combat?.dispose?.()
  combat=new Combat(room,player,boss,cfg,MAX_HEARTS,starter,doors??{},new Set())
  combat.waves.bossActive=false

  tutorial?.dispose?.()
  tutorial=new MirrorTutorial(room,player,combat,{
    onGrantTempWeapon:()=>{
      const second=weaponCatalog[1]??weaponCatalog[0]
      progress.weapons.add(second.id)
    },
    onComplete:()=>enterCutsceneBeforeHell()
  })
  combat.tutorial=tutorial
  set('tutorial_combat')
}

function encounter(){
  track.visible=sky.visible=false;room.visible=true;loot.visible=false;shopEl.hidden=true;tutCardEl.hidden=true
  showExitPortal(false)
  shopCorridorGroup.removeFromParent()
  for(const child of room.children)child.visible=true
  applyRealmAtmosphere()
  juice.reset();combatJuice.reset()
  if(!boss)boss=hellBoss
  if(boss.parent!==room)room.add(boss)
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
  if(doors?.stall){
    doors.stall.visible=false
    doors.stall.rotation.y=0
  }
  if(doors?.hazardGroup){
    doors.hazardGroup.visible=true
    doors.hazardGroup.position.y=-1.55
  }
  progress.entryPotions=progress.potions
  try{
    combat?.dispose?.()
    combat=new Combat(room,player,boss,cfg,progress.maxHp,getWeapon(progress.equipped),doors??{},progress.blessings)
    combat.overheal=progress.overheal
    combat.applyShopUpgrades(progress.shopPassives,progress.dashLevel*.25)
  }catch(err){
    console.error('Combat initialization error:',err)
    set('intro')
    bannerTimer=8
    hint.textContent='Combat error: '+(err?.message||err)
    return
  }
  set('intro')
}

function ascent(){
  room.visible=track.visible=false;sky.visible=true
  showExitPortal(false)
  combatJuice.reset()
  scene.background=celestialSky()
  scene.fog.color.setHex(stages.heavensGate.sky)
  scene.fog.density=.018
  light.color.setHex(0xf6f4ff)
  light.groundColor.setHex(0x9dadda)
  sun.color.setHex(0xffeac9)
  player.position.set(0,0,0);player.rotation.set(0,0,0);set('heaven')
}

function renderSections(fromState){
  const current=['run','fall'].includes(fromState)?stageId+':run':fromState==='heaven'?null:stageId+':fight'
  $('#sections').replaceChildren(...SECTIONS.map((sec,i)=>{
    const li=document.createElement('li')
    const isCurrent=sec.key===current
    const isCleared=cleared.has(sec.key)
    li.className=isCurrent?'current':isCleared?'cleared':'locked'
    li.style.cursor='default'
    li.innerHTML=`<span class="num">${i+1}</span><span class="kind">${sec.kind}</span><span class="name">${isCleared||isCurrent?sec.name:'Sealed'}</span>`
    return li
  }))
  $('#sections').hidden=false
}

function pause(){
  if(!settingsEl.hidden){closeSettings();return}
  if(state==='shop')closeShop()
  closeWheel(false)
  prior={state,age};set('pause')
  const actions=[['Resume',resume]]
  if(stageId==='tutorial'){
    actions.push(['Skip Tutorial → Stage 1',()=>enterCutsceneBeforeHell()])
  }else{
    actions.push(['Restart section',()=>{
      play()
      if(['run','fall','gate_pan'].includes(prior.state)){restartStage();set('run')}
      else if(prior.state==='heaven')ascent()
      else if(prior.state==='pre_shop')enterPreShop()
      else{
        progress.swords.delete(cfg.sword)
        const blessing=GUARDIAN_BLESSINGS[stageId]
        if(blessing)progress.blessings.delete(blessing.id)
        progress.potions=progress.entryPotions
        encounter()
      }
    }])
  }
  actions.push(['Return to title',title])
  panel('Paused','The ascent can wait.',actions)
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
      tutorial?.onPotionUsed?.()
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
  if(state==='tutorial_combat' || state==='pre_shop'){
    waveEl.hidden=true
  }else{
    waveEl.hidden=false
    if(combat.pactActive){
      $('#wave-label').textContent='ABYSSAL PACT'
      $('#wave-count').textContent='FINAL STAND'
      if(pips.childElementCount!==3)pips.replaceChildren(...Array.from({length:3},()=>document.createElement('i')))
      ;[...pips.children].forEach(p=>p.className='now')
    }else if(combat.bossShielded){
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
  el.style.left=Math.min(innerWidth-140,((v.x+1)/2*innerWidth+74))+'px'
  el.style.top=((1-v.y)/2*innerHeight)+'px'
  popupLayer.append(el);setTimeout(()=>el.remove(),1000)
}
function callout(text,cls=''){
  const el=document.createElement('div');el.className='callout '+cls;el.textContent=text
  el.style.marginTop=popupLayer.querySelectorAll('.callout').length*1.35+'em'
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
  if(stageId==='tutorial'){
    applyVoidWireframe(track,true)
  }
  strafe=T.MathUtils.damp(strafe,axis('right','left')*13.5,20,dt)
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
    runPace=Math.min(1,dist/(route.end*.28))*surge
    const speed=cfg.speed+((cfg.topSpeed??cfg.speed)-cfg.speed)*runPace
    dist+=dt*speed
    if(!height)bobPhase+=dt*speed*.55
  }
  place()
  updateCheckpoints(dt)
  if(dist>best && stageId!=='tutorial'){score+=Math.floor(dist)-Math.floor(best);best=dist;showScore()}

  for(const e of route.pickups){
    if(e.taken)continue
    e.mesh.rotation.y+=dt*3
    if(Math.abs(dist-e.d)<.9 && Math.abs(lat-e.x)<1.1 && Math.abs(height+1-e.y)<1.4){
      const val=cfg.embers?.value??12
      e.taken=true;e.mesh.visible=false;pending.push(e)
      embers+=val
      bumpStreak()
      e.awarded=val*multiplier();score+=e.awarded;showScore(true)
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
      embers+=65;score+=350;showScore(true)
      bannerTimer=2.2
      hint.textContent='Golden Treasure Chest! +65 Embers'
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
  drawProgress(dist/route.end)

  if(stageId==='tutorial'){
    const pct=dist/route.end
    tutCardEl.hidden=false
    if(pct<.22){
      $('#tut-step').textContent='THE VOID · AWAKENING'
      $('#tut-keys').textContent='FIRST PERSON'
      $('#tut-msg').textContent='Run forward into the darkness...'
    }else if(pct<.74){
      $('#tut-step').textContent='THE VOID · MOVEMENT'
      $('#tut-keys').textContent='A / D TO STEER · SPACE TO JUMP'
      $('#tut-msg').textContent='Dodge the white-outlined monoliths and leap over the floor chasms.'
    }else{
      $('#tut-step').textContent='THE VOID · THRESHOLD'
      $('#tut-keys').textContent='ACCELERATING'
      $('#tut-msg').textContent='The gateway ahead pulls you in...'
    }
  }else{
    tutCardEl.hidden=true
    const defaultTip=ready>0?'Get ready…':dist<45?'Touch Checkpoint Flags & collect Embers for the Merchant':''
    bars(cfg.name,'Reach the gate','',bannerTimer>0?hint.textContent:defaultTip)
  }

  if(dist>=route.end){
    clearSection('run')
    tutCardEl.hidden=true
    gateFocus.copy(route.endPos).addScaledVector(forward(route.endHeading,dir),6)
    gateFocus.y=2.2
    gateEye.copy(route.endPos).addScaledVector(forward(route.endHeading,dir),-4.5)
    gateEye.y=2.4
    set('gate_pan')
    triggerShutterTransition(cfg.void?0xffffff:(cfg.shopColor??0xff9a40),()=>{
      if(stageId==='tutorial')enterTutorialCombat()
      else enterPreShop()
    })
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

  if(state==='tutorial_combat'){
    combat.update(dt,rawDt)
    tutorial?.update(dt)
    showHits(combat.hits);combat.hits.length=0
    if(combat.fxEvents){
      while(combat.fxEvents.length)combatJuice.emit(combat.fxEvents.shift())
    }
    if(tutorial){
      tutCardEl.hidden=false
      $('#tut-step').textContent=`${tutorial.step.title}  (${tutorial.progressText})`
      $('#tut-keys').textContent=tutorial.step.keys
      $('#tut-msg').textContent=tutorial.step.prompt
    }
    bars('The Void · Mirror Spar','Conquer Your Reflection','',bannerTimer>0?hint.textContent:'Esc → Skip Tutorial anytime')
  }else if(state==='pre_shop'){
    combat.move(dt,true)
    if(doors?.stall?.visible){
      doors.stall.userData.orb.rotation.y+=dt*2.5
      const nearShop=player.position.distanceTo(doors.stall.position)<3.1
      if(nearShop && pressed.has('claim')){openShop();return}
      const tip=nearShop
        ?'Press E · Open Ember Merchant (Swords, Passives & Upgrades)'
        :'Visit the Merchant on the left, or walk straight through the gate to face the Guardian'
      bars('Sanctuary Before the Storm',cfg.name,'',bannerTimer>0?hint.textContent:tip)
    }
    if(Math.abs(player.position.x)<2.2 && player.position.z<-11.6 && age>.5){
      triggerShutterTransition(cfg.shopColor??0xff9a40,()=>encounter())
    }
  }else if(state==='intro'){
    if(doors?.entry)doors.entry.position.y=Math.min(2,-2+age*2)
    boss?.userData?.animate?.(dt,'idle',0,true)
    bars(cfg.name,cfg.guardian,'',bannerTimer>0?hint.textContent:'Tap LMB light · Hold LMB heavy (parries orbs) · RMB special · Hold Space phase-dash · Hold Q wheel')
    if(age>3.0)set('combat')
  }else if(state==='combat'){
    combat.update(dt,rawDt)
    if(combat.pactActive && !pactVisualApplied){
      applyDevilPactAtmosphere()
    }
    showHits(combat.hits);combat.hits.length=0
    if(combat.fxEvents){
      while(combat.fxEvents.length)combatJuice.emit(combat.fxEvents.shift())
    }
    if(cfg.dropRewardOnDefeat && combat.waves.bossActive && combat.bossHp===0){
      dropGuardianSword()
      loot.rotation.y+=dt*2
    }
    const aliveMobs=combat.enemies.filter(e=>e.alive).length
    const godTag=combat.godMode?' · [GOD]':''
    const titleLabel=(combat.bossReviving>0
      ?`${cfg.guardian} · DEAL WITH THE DEVIL!`
      :combat.pactActive
      ?`${cfg.guardian} · ABYSSAL PACT (FULL POWER)`
      :combat.bossShielded
      ?`Barrier Active · Wave ${combat.waves.current}`
      :`${cfg.guardian} · Phase ${combat.bossPhase}`)+godTag
    const targetMeter=meter('Guardian',100*combat.bossHp/cfg.hp,`${Number(combat.bossHp.toFixed(1))} / ${cfg.hp}`,'boss')
    const defaultTip=combat.bossReviving>0
      ?'The Seraphic Gatekeeper seals a Pact with the Devil — full health restored!'
      :combat.pactActive
      ?`Abyssal Pact active! Defeat the Gatekeeper directly (${aliveMobs} reinforcements active)!`
      :combat.bossShielded
      ?`Terrain barriers raised! Take cover & defeat ${aliveMobs} ${aliveMobs===1?'enemy':'enemies'} to shatter shield!`
      :combat.phase==='wind' && combat.key==='signature'
      ?'Infernal Chain Hook — sidestep the crimson line!'
      :combat.phase==='wind' && combat.key==='barrage'
      ?'Bullet barrage incoming — Hold Space (>0.15s) to phase-dash through!'
      :combat.phase==='wind'
      ?(combat.key==='slam'?'Ground slam — clear the circle':'Heavy swing — dodge')
      :'Tap LMB light · Hold LMB heavy (parries orbs) · Hold Space phase-dash'
    bars(titleLabel,cfg.name,targetMeter,bannerTimer>0?hint.textContent:defaultTip)
    if(!combat.hp){
      clearPostBossArtifacts()
      combat.elements?.dispose?.()
      combatJuice.reset()
      player.visible=true;retries++;progress.potions=progress.entryPotions;set('defeat')
      hint.textContent='You fell · Restarting the encounter'
    }else if(combat.cleared){
      clearSection('fight')
      clearPostBossArtifacts()
      combat.elements?.dispose?.()
      combatJuice.reset()
      player.visible=true
      progress.overheal=Math.min(MAX_OVERHEAL,combat.overheal+1)
      score+=500;showScore(true);set('collapse')
    }
  }else if(state==='defeat'){if(age>1.4)encounter()}
  else if(state==='collapse'){
    clearPostBossArtifacts()
    if(loot.visible)loot.rotation.y+=dt*2
    if(age>1.1){dropGuardianSword();set('reward')}
  }else{
    clearPostBossArtifacts()
    combat.move(dt,false);loot.rotation.y+=dt*2
    const nearSword=player.position.distanceTo(loot.position)<3
    if(state==='reward'){
      showExitPortal(false)
      bars('Guardian defeated',cfg.sword,'',nearSword?'E · Reclaim the fallen sword':'Approach the golden blade')
      if(nearSword && pressed.has('claim')){
        progress.swords.add(cfg.sword)
        const blessing=GUARDIAN_BLESSINGS[stageId]
        if(blessing){
          progress.blessings.add(blessing.id)
          bannerTimer=3.8
          hint.textContent=blessing.id==='empyrean_authority'
            ?'Claimed Crownblade! EMPYREAN MANDATE: You have gained the Authority to dwell in Heaven!'
            :`Reclaimed ${cfg.sword}! Blessing: ${blessing.name}`
        }
        loot.visible=false
        if(doors?.stall)doors.stall.visible=false
        showExitPortal(true,cfg.shopColor??0xffd470)
        sfx.portal()
        set('exit')
      }
    }else{
      showExitPortal(true,cfg.shopColor??0xffd470)
      if(doors?.door)doors.door.position.y=Math.min(8,2.5+age*3)
      exitOuterRing.rotation.z+=dt*1.8
      exitInnerRing.rotation.z-=dt*2.8
      const pulse=1+.06*Math.sin(clock*5)
      exitPortal.scale.setScalar(pulse)
      if(cfg.next){
        bars('Chamber Cleared','Next: '+stages[cfg.next].name,'',bannerTimer>0?hint.textContent:'Walk into the glowing portal arch to ascend to the next realm')
      }else{
        bars('Empyrean Mandate Granted','Heaven\'s Gate Opened','',bannerTimer>0?hint.textContent:'Step through the radiant portal to enter Heaven')
      }
      if(Math.abs(player.position.x)<2.5 && player.position.z<-28.0 && age>.8){
        sfx.portal()
        showExitPortal(false)
        progress.stages.add(stageId);if(cfg.next)load(cfg.next);else ascent()
      }
    }
  }
}

function renderVictoryScorecard(){
  const mins=Math.floor(elapsed/60)
  const secs=Math.floor(elapsed%60)
  const rank=retries===0 && elapsed<420?'S':retries<=2 && elapsed<600?'A':retries<=5?'B':'C'
  const blessingsList=[...progress.blessings].map(id=>Object.values(GUARDIAN_BLESSINGS).find(b=>b.id===id)?.name??id).join(' · ')
  panel(
    `Ascended to<br><i>Heaven · Rank ${rank}</i>`,
    `Authority: ${blessingsList || 'Empyrean Mandate'}\nArsenal: ${[...progress.swords].join(' · ')}\nFinal Score: ${score}  ·  Embers: ${embers}\nClear Time: ${mins}m ${secs}s  ·  Retries: ${retries}`,
    [['Play Again',()=>start('tutorial')],['Return to Title',title]]
  )
}

function update(dt,rawDt){
  updateShutter(rawDt)
  if(whiteFadeTimer>0){
    whiteFadeTimer=Math.max(0,whiteFadeTimer-rawDt)
    whiteAlpha=T.MathUtils.smoothstep(whiteFadeTimer,0,2.2)
    if(whiteVeilEl)whiteVeilEl.style.opacity=whiteAlpha.toFixed(3)
    if(whiteFadeTimer===0 && hud){
      hud.hidden=false
      $('#score').hidden=false
    }
  }

  if(bannerTimer>0)bannerTimer=Math.max(0,bannerTimer-rawDt)
  if(pressed.has('pause')){
    if(!settingsEl.hidden)closeSettings()
    else if(state==='pause')resume()
    else if(state==='shop')closeShop()
    else if(wheelOpen)closeWheel(false)
    else if(!['title','victory','gate_pan','cutscene'].includes(state))pause()
    return
  }
  if(['title','victory','pause','gate_pan','cutscene'].includes(state))return
  age+=dt;elapsed+=dt;clock+=dt
  if(state==='run')run(dt)
  else if(state==='fall'){player.position.y-=dt*2;if(age>.7){resetRunner(true);set('run')}}
  else if(state==='heaven'){
    player.position.z-=dt*4
    bars('Empyrean Paradise','Ascend into the Eternal Light','',age<4?'By the Empyrean Mandate, Heaven welcomes you':'')
    if(-player.position.z>=99){
      set('victory')
      renderVictoryScorecard()
    }
  }else{
    dungeon(dt,rawDt)
    if(state==='combat'||state==='defeat'||state==='collapse')combat?.updateBossFall?.(dt)
  }
}

function frameCamera(dt){
  const p=player.position
  const sm=shakeMult()
  if(state==='cutscene')return
  if(state==='gate_pan'){
    const k=1-Math.exp(-dt*7)
    camera.position.lerp(gateEye,k)
    aim.lerp(gateFocus,k)
    camera.lookAt(aim)
    return
  }
  if(room.visible){
    if(state==='pre_shop'){
      const fz=T.MathUtils.clamp(p.z,-10,8)
      focus.set(0,1.1,fz-2.5);eye.set(5.2,7.2,fz+7.5)
    }else{
      const fx=T.MathUtils.clamp(p.x,-23,23), fz=T.MathUtils.clamp(p.z,-23,23)
      focus.set(fx,1.0,fz);eye.set(fx+9.5,11.5,fz+9.5)
      if(state==='collapse'){focus.set(boss.position.x,1.0,boss.position.z);eye.set(boss.position.x+7.5,9.0,boss.position.z+7.5)}
      const aspectScale=Math.max(1,1.35/camera.aspect);eye.sub(focus).multiplyScalar(aspectScale).add(focus)
    }
    const k=1-Math.exp(-dt*(state==='intro'?1.4:7))
    camera.position.lerp(eye,k);aim.lerp(focus,k)
    if(combat?.shake>0){
      const amt=combat.shake*sm
      camera.position.x+=(Math.random()-.5)*amt
      camera.position.y+=(Math.random()-.5)*amt
      combat.shake=Math.max(0,combat.shake-dt*2.4)
    }
    camera.lookAt(aim)
    combatJuice.applyCamera(camera,aim)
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
    const k=1-Math.exp(-dt*(7+fpBlend*45))
    camera.position.lerp(eye,k);aim.lerp(focus,k)
    camera.lookAt(aim)
    juice.camera(dt,{active:runnerActive(),speed:runPace*.42*sm,strafe:strafe*sm,fpBlend})
  }
}
const fpEye=new T.Vector3(),fpFocus=new T.Vector3()
const runnerActive=()=>track.visible && (state==='run'||state==='fall')
function toggleView(){
  if(stageId==='tutorial')return
  firstPerson=!firstPerson;localStorage.setItem(VIEW_KEY,firstPerson?'fp':'tp')
  if(viewToggle){
    $('#view-mode').textContent=firstPerson?'First person':'Third person'
    viewToggle.classList.toggle('fp',firstPerson);viewToggle.classList.remove('nudge','flip');void viewToggle.offsetWidth;viewToggle.classList.add('flip')
  }
  if(runnerActive())callout(firstPerson?'First person':'Third person','view')
}

function updatePlayerAnimation(dt){
  if(state==='pause' || state==='shop' || state==='gate_pan' || state==='cutscene')return
  const inCombat=['intro','combat','reward','exit','pre_shop','tutorial_combat'].includes(state)
  if(state==='run')animatePlayer(dt,height>0?'jump':ready>0?'idle':'run',runPace,false)
  else if(state==='fall')animatePlayer(dt,'fall',0,false)
  else if(state==='heaven')animatePlayer(dt,'walk',0,false)
  else if(state==='defeat')animatePlayer(dt,'defeat',Math.min(age*2,.5),true)
  else if(['combat','reward','exit','pre_shop','tutorial_combat'].includes(state) && combat){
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
  title()
  let prev=performance.now()
  let reportedError=false
  renderer.setAnimationLoop(now=>{
    try{
      const dt=Math.min(.05,Math.max(0,(now-prev)/1000));prev=now
      if(pressed.has('view'))toggleView()
      if(pressed.has('mute'))callout(sfx.toggleMute()?'Sound off':'Sound on','view')
      const combatScale=(state==='combat'||state==='tutorial_combat') && combat?(combat.timeScale??1):1
      const gdt=wheelOpen?dt*.12:runnerActive()?juice.scaleDt(dt):dt*combatScale
      update(gdt,dt);updatePlayerAnimation(gdt);showProgress(['run','fall'].includes(state) && stageId!=='tutorial')
      const wantFp=firstPerson && track.visible && ['run','fall','pause','gate_pan'].includes(state)
      fpBlend=T.MathUtils.clamp(fpBlend+(wantFp?dt:-dt)*4,0,1)
      if(fpBlend>.55 && track.visible){player.visible=false;bodyHidden=true}
      else if(bodyHidden){player.visible=true;bodyHidden=false}
      if(state==='run' && streakEl)streakEl.style.setProperty('--t',(streakTimer/STREAK_WINDOW).toFixed(3))
      const fighting=!!combat && room.visible && !['pause','shop','title','victory','cutscene'].includes(state);showFightHud(fighting);if(fighting)drawFightHud()
      if(state!=='pause'){
        frameCamera(dt)
        const swingProg=(state==='combat'||state==='tutorial_combat') && (combat.anim.state==='attack'||combat.anim.state==='charge')?combat.anim.progress:0
        updateSwordEffects(gdt,swingProg,{
          state:combat?.anim.state,
          action:combat?.anim.action,
          empowered:combat?.empowered
        })
        const active=runnerActive()
        juice.update(gdt,{active:active && state==='run',speed:ready>0?0:runPace*surge*.45,running:state==='run'&&!height&&ready<=0,airborne:height>0,trails:fpBlend<.5,fp:fpBlend>.5})
        combatJuice.update(gdt,dt,{
          active:fighting && (state==='combat'||state==='tutorial_combat'),
          dashing:Boolean(combat?.dashing),
          phaseShift:Boolean(combat?.isDashInvincible),
          combo:combat?.hitCombo??0,
          comboTimer:combat?.hitComboTimer??0,
          comboWindow:2.6
        })
        sfx.wind(active && state==='run' && ready<=0?.25+runPace*.75:0)
      }else sfx.wind(0)
      if(cfg.forest)updateForestWater(clock)
      if(cfg.celestial)updateCloudDeck(clock)
      if(cfg.infernal)updateInfernalLava(clock)
      if(room.visible)doors.updateGlow(clock)
      pressed.clear()
      const blur=blurOn && state==='run' && runnerActive() && ready<=0?(.15+runPace*.28)*surge:0
      postFx.render(scene,camera,player,dt,blur)
    }catch(err){
      if(!reportedError){
        reportedError=true
        console.error('Frame error:',err)
        hint.textContent='Runtime error: '+(err?.message||err)
      }
    }
  })
  window.addEventListener('blur',()=>{held.clear();if(!['title','victory','pause','cutscene'].includes(state))pause()})
}).catch(err=>{
  console.error('Startup failed:',err)
  $('#copy').textContent='Startup error: '+(err?.message||err)
})