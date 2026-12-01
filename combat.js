import * as T from 'three'
import {axis,pressed,held,attackHeld} from './input.js'
import {WaveSpawner} from './waves.js'
import {HitElements} from './hit-elements.js'
import {sword} from './world.js'
import {sfx} from './sfx.js'

const attacks={
  swing:{radius:3.6,arc:Math.PI*.75,wind:.78,recovery:1.20},
  slam:{radius:4.8,arc:Math.PI*2,wind:1.25,recovery:1.55},
  barrage:{radius:30,arc:Math.PI*2,wind:.85,recovery:1.25},
  signature:{radius:30,arc:Math.PI*2,wind:.95,recovery:1.20}
}

export const DEFAULT_COMBO=[
  {anim:'attack_1',dur:.36,dmg:10,range:3.1,arc:.15,winStart:.10,winEnd:.26,step:4.5,kb:3.0,stop:.045,shake:.22,slashRoll:.22},
  {anim:'attack_2',dur:.36,dmg:12,range:3.2,arc:.15,winStart:.10,winEnd:.26,step:5.0,kb:3.5,stop:.045,shake:.24,slashRoll:-.38},
  {anim:'attack_3',dur:.48,dmg:18,range:3.5,arc:-.15,winStart:.14,winEnd:.34,step:7.0,kb:11.0,stop:.085,shake:.42,detonate:true,slashRoll:1.45}
]
export const DEFAULT_HEAVY_COMBO=[
  {anim:'heavy_1',dur:.52,dmg:20,range:3.8,arc:.32,winStart:.16,winEnd:.36,step:9.5,kb:8.0,stop:.075,shake:.36,armorDmg:18,slashRoll:.08},
  {anim:'heavy_2',dur:.54,dmg:24,range:3.6,arc:-.35,winStart:.16,winEnd:.38,step:5.5,kb:10.0,stop:.085,shake:.44,armorDmg:22,slashRoll:-.12},
  {anim:'heavy_3',dur:.64,dmg:32,range:4.0,arc:-.25,winStart:.20,winEnd:.44,step:8.0,kb:16.0,stop:.11,shake:.58,armorDmg:30,detonate:true,slashRoll:1.57}
]
export const DEFAULT_DASH_STRIKE={anim:'dash_strike',dur:.34,dmg:15,range:3.8,arc:.15,winStart:.05,winEnd:.26,step:9.0,kb:7.5,stop:.06,shake:.32,slashRoll:.18}
export const DEFAULT_SPECIAL={
  anim:'special_spin',dur:.54,dmg:22,range:3.6,arc:-1.1,winStart:.12,winEnd:.42,step:3.5,kb:11.0,stop:.085,shake:.44,
  cd:2.0,deflect:true,detonate:true,slashRoll:0,proj:{speed:19,dmg:16,life:.70,color:0xffd470}
}

const MOVE_SPEED=5.6, DASH_SPEED=14.6, COMBO_WINDOW=.72, ARENA_LIMIT=28.5
const MAX_DASH_TIME=.65, DASH_REGEN_DELAY=.38, DASH_REGEN_RATE=.62
const DASH_MIN_HOLD=.14, DASH_LINGER_IFRAME=.14, DASH_STRIKE_CD=.45
const HOLD_THRESHOLD=.19, MAX_CHARGE=.45
const HIT_COMBO_WINDOW=2.6

const projGeo=new T.SphereGeometry(.26,10,10)
const projShadowGeo=new T.RingGeometry(.08,.24,14).rotateX(-Math.PI/2)
const projMat=new T.MeshBasicMaterial({color:0xff6b3d})
const earthProjMat=new T.MeshBasicMaterial({color:0xa4f180})
const heavenProjMat=new T.MeshBasicMaterial({color:0x8bdfff})
const parryOrbMat=new T.MeshBasicMaterial({color:0xffe46b})
const reflectedMat=new T.MeshBasicMaterial({color:0x6ef3ff})
const projShadowMat=new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.38,depthWrite:false})

const waveGeo=new T.RingGeometry(1.15,1.65,24,1,Math.PI*.22,Math.PI*.56)
waveGeo.rotateX(-Math.PI/2)
const slamRingGeo=new T.RingGeometry(.5,1.0,32)
slamRingGeo.rotateX(-Math.PI/2)
const barrierGeo=new T.SphereGeometry(2.6,24,16)
const mortarGeo=new T.RingGeometry(.25,2.3,28).rotateX(-Math.PI/2)
const meteorRockGeo=new T.DodecahedronGeometry(.85,0)
const chainLineGeo=new T.PlaneGeometry(.45,1).translate(0,.5,0).rotateX(-Math.PI/2)
const revivePillarGeo=new T.CylinderGeometry(1.8,2.2,16,20,1,true).translate(0,8,0)
const pactAuraGeo=new T.RingGeometry(1.2,2.1,32).rotateX(-Math.PI/2)
const dashGlimmerGeo=new T.OctahedronGeometry(.88,1)
const dashRingGeo=new T.RingGeometry(.52,.78,24).rotateX(-Math.PI/2)

const forward=new T.Vector3(), delta=new T.Vector3(), sep=new T.Vector3(), upAxis=new T.Vector3(0,1,0)
const noKnockback=new T.Vector3()

export function equipWeaponMesh(actor,weapon){
  const mount=actor.userData.weapon
  if(!mount)return
  mount.clear()
  if(weapon?.createMesh)weapon.createMesh(mount)
  else sword(mount,0,0,0)
}

function targetAngle(dir){return Math.atan2(-dir.x,-dir.z)}
function face(model,dir){model.rotation.y=targetAngle(dir)}
function turnToward(model,dir,rate,dt){
  const target=targetAngle(dir)
  let diff=((target-model.rotation.y+Math.PI)%(Math.PI*2))-Math.PI
  if(diff<-Math.PI)diff+=Math.PI*2
  model.rotation.y+=diff*(1-Math.exp(-rate*dt))
}
function facing(model){return forward.set(-Math.sin(model.rotation.y),0,-Math.cos(model.rotation.y))}

function resolveArena(pos,radius,solids,hazards=[]){
  for(const p of solids){
    const dx=pos.x-p.x, dz=pos.z-p.z
    const dist=Math.hypot(dx,dz), minDist=p.r+radius
    if(dist<minDist){
      const nx=dist>.001?dx/dist:1, nz=dist>.001?dz/dist:0
      pos.x=p.x+nx*minDist
      pos.z=p.z+nz*minDist
    }
  }
  for(const h of hazards){
    const rx=(h.rx??1)+radius*.7, rz=(h.rz??1)+radius*.7
    const nx=(pos.x-h.x)/rx, nz=(pos.z-h.z)/rz
    const d=Math.hypot(nx,nz)
    if(d<1){
      const ux=d>.001?nx/d:1, uz=d>.001?nz/d:0
      pos.x=h.x+ux*rx
      pos.z=h.z+uz*rz
    }
  }
  pos.x=T.MathUtils.clamp(pos.x,-ARENA_LIMIT,ARENA_LIMIT)
  pos.z=T.MathUtils.clamp(pos.z,-ARENA_LIMIT-.1,ARENA_LIMIT)
}

export const MAX_HEARTS=3, MAX_OVERHEAL=2, POTION_HEARTS=2

export class Combat{
  reportHit(target,dmg,heavy,tag=''){
    const y=target.position.y+(target.spec?.height??2.2)
    this.hits.push({x:target.position.x,y,z:target.position.z,dmg:Math.round(dmg),heavy,tag})
  }

  emitFx(type,pos,dir=this.dir,angle=.25){
    this.fxEvents.push({
      type,
      x:pos.x,
      y:(pos.y??0)+1.05,
      z:pos.z,
      dirX:dir.x,
      dirZ:dir.z,
      angle
    })
  }

  // Body material hit-flash: illuminates target mesh emissive briefly on impact
  flashTarget(obj,colorHex=0xfff2cc,duration=.08){
    if(!obj)return
    const records=[]
    obj.traverse(node=>{
      if(!node.isMesh || !node.material)return
      const mats=Array.isArray(node.material)?node.material:[node.material]
      for(const mat of mats){
        if(!mat.emissive)continue
        if(!mat.userData._baseEmissive){
          mat.userData._baseEmissive=mat.emissive.clone()
          mat.userData._baseEmissiveInt=mat.emissiveIntensity??0
        }
        mat.emissive.setHex(colorHex)
        mat.emissiveIntensity=1.25
        records.push(mat)
      }
    })
    if(records.length){
      this.materialFlashes.push({mats:records,timer:duration})
    }
  }

  updateMaterialFlashes(dt){
    for(let i=this.materialFlashes.length-1;i>=0;i--){
      const entry=this.materialFlashes[i]
      entry.timer-=dt
      if(entry.timer<=0){
        for(const mat of entry.mats){
          if(mat.userData._baseEmissive){
            mat.emissive.copy(mat.userData._baseEmissive)
            mat.emissiveIntensity=mat.userData._baseEmissiveInt
          }
        }
        this.materialFlashes.splice(i,1)
      }
    }
  }

  registerComboHit(bonus=1){
    this.hitCombo+=bonus
    this.hitComboTimer=HIT_COMBO_WINDOW
    if(this.shopPassives?.has('combo_siphon') && this.hitCombo>0 && this.hitCombo%12===0){
      this.grantOverheal(1)
      this.reportHit(this.player,1,true,'SIPHON +1')
    }
  }

  constructor(root,player,boss,cfg,maxHp=MAX_HEARTS,weapon=null,{solids=[],hazards=[],hazardGroup=null}={},blessings=new Set()){
    Object.assign(this,{
      root,player,boss,cfg,hp:maxHp,maxHp,overheal:0,bossHp:cfg.hp,phase:'chase',time:0,cycle:0,
      attack:0,immune:0,flash:0,hitstop:0,slowmo:0,shake:0,bossSquash:0,
      potionCooldown:0,specialMaxCd:DEFAULT_SPECIAL.cd,
      comboStep:0,comboTimer:0,comboBuffered:false,projFired:false,
      charging:false,chargeTime:0,chargeMult:1,empoweredTimer:0,
      hitCombo:0,hitComboTimer:0,
      maxDashMeter:MAX_DASH_TIME,dashMeter:MAX_DASH_TIME,dashRegenDelay:0,
      dashing:false,dashHoldTime:0,dashLingerImmune:0,dashPhaseTriggered:false,dashStrikeCooldown:0,
      bossPhase:1,bossShielded:false,wavesTriggered:0,mortarTimer:1.8,altarVolleyTimer:2.2,
      barrageTimer:.45,barrageStep:0,barragePattern:0,barrageElapsed:0,
      bossDashTimer:3.2,bossTrailTimer:0,signatureTimer:4.5,
      bossRevived:false,bossReviving:0,pactActive:false,pactWaveTimer:1.8,pactWaveCount:0,
      authorityRegenTimer:14.0,
      coverLift:0,shopCorridor:false,glimmerTime:0
    })
    this.bossBaseScale=boss.scale.x>0?boss.scale.x:1.35
    boss.scale.setScalar(this.bossBaseScale)

    this.blessings=blessings
    this.shopPassives=new Set()
    this.corruptedMaterials=[]
    this.materialFlashes=[]
    this.hits=[]
    this.fxEvents=[]
    this.solids=solids
    this.hazards=hazards
    this.hazardGroup=hazardGroup
    if(this.hazardGroup)this.hazardGroup.position.y=-1.55
    this.hazardHit=false
    this.elements=new HitElements(root)
    this.weaponCooldowns=new Map()
    this.lightCombo=DEFAULT_COMBO
    this.heavyCombo=DEFAULT_HEAVY_COMBO
    this.dashStrike=DEFAULT_DASH_STRIKE
    this.special=DEFAULT_SPECIAL
    this.activeMove=this.lightCombo[0]
    this.dir=new T.Vector3(0,0,-1)
    this.vel=new T.Vector3()
    this.bossVel=new T.Vector3()
    this.bossDashDir=new T.Vector3()
    this.chainDir=new T.Vector3()
    this.bossFallTime=0
    this.anim={state:'idle',action:'idle',trigger:null,speed:0,progress:0}
    this.enemies=[]
    this.projectiles=[]
    this.playerWaves=[]
    this.shockwaves=[]
    this.bossMeteors=[]
    this.brambleCages=[]
    this.hitTargets=new Set()
    this.waves=new WaveSpawner(root,cfg,player,boss,solids,hazards)
    this.tutorial=null

    // Sandevistan Dash Phase-Glimmer Shell attached to the player
    this.dashGlimmerMat=new T.MeshBasicMaterial({
      color:0xfff066,
      transparent:true,
      opacity:0,
      wireframe:true,
      blending:T.AdditiveBlending,
      depthWrite:false
    })
    this.dashGlimmer=new T.Mesh(dashGlimmerGeo,this.dashGlimmerMat)
    this.dashGlimmer.position.set(0,1.02,0)
    this.dashGlimmer.scale.set(.75,1.22,.75)
    this.dashGlimmer.visible=false
    player.add(this.dashGlimmer)

    this.dashRingMat=new T.MeshBasicMaterial({
      color:0x8beeff,
      transparent:true,
      opacity:0,
      side:T.DoubleSide,
      blending:T.AdditiveBlending,
      depthWrite:false
    })
    this.dashRing=new T.Mesh(dashRingGeo,this.dashRingMat)
    this.dashRing.position.set(0,.06,0)
    this.dashRing.visible=false
    player.add(this.dashRing)

    this.godMode=false
    this._onDebugKey=e=>{
      if(e.code==='Backquote'||e.key==='`'){
        this.godMode=!this.godMode
        this.reportHit(this.player,0,true,this.godMode?'GOD MODE ON':'GOD MODE OFF')
      }
    }
    window.addEventListener('keydown',this._onDebugKey)

    const realm=cfg.wardenModels??'hell'
    const domeColor=realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff7a3d
    this.barrierMat=new T.MeshBasicMaterial({color:domeColor,transparent:true,opacity:.32,wireframe:true,depthWrite:false})
    this.barrierDome=new T.Mesh(barrierGeo,this.barrierMat)
    this.barrierDome.position.set(0,1.4,-22)
    this.barrierDome.visible=false
    root.add(this.barrierDome)

    this.chainMat=new T.MeshBasicMaterial({color:0xff451c,transparent:true,opacity:.72,side:T.DoubleSide,depthWrite:false})
    this.chainMesh=new T.Mesh(chainLineGeo,this.chainMat)
    this.chainMesh.visible=false
    root.add(this.chainMesh)

    this.reviveMat=new T.MeshBasicMaterial({color:0xff2a1f,transparent:true,opacity:.65,side:T.DoubleSide,depthWrite:false})
    this.revivePillar=new T.Mesh(revivePillarGeo,this.reviveMat)
    this.revivePillar.visible=false
    root.add(this.revivePillar)

    this.pactAuraMat=new T.MeshBasicMaterial({color:0xff261b,transparent:true,opacity:.78,side:T.DoubleSide,depthWrite:false})
    this.pactAura=new T.Mesh(pactAuraGeo,this.pactAuraMat)
    this.pactAura.position.y=.08
    this.pactAura.visible=false
    boss.add(this.pactAura)

    this.markers={}
    for(const [key,a] of Object.entries(attacks)){
      const geo=new T.CircleGeometry(a.radius,48,Math.PI/2-a.arc/2,a.arc)
      geo.rotateX(-Math.PI/2)
      const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xff9a40,transparent:true,opacity:.45,depthWrite:false}))
      root.add(m);m.visible=false;this.markers[key]=m
    }
    if(weapon)this.setWeapon(weapon,false)
  }

  corruptBossAppearance(){
    this.bossBaseScale*=1.08
    this.boss.scale.setScalar(this.bossBaseScale)
    this.pactAura.visible=true
    this.boss.traverse(node=>{
      if(node.isMesh && node.material && node!==this.pactAura){
        const mats=Array.isArray(node.material)?node.material:[node.material]
        const nextMats=mats.map(m=>{
          const cloned=m.clone()
          if(cloned.color)cloned.color.setHex(0x19090d)
          if(cloned.emissive){
            cloned.emissive.setHex(0xff2617)
            cloned.emissiveIntensity=.52
          }
          cloned.userData._baseEmissive=new T.Color(0xff2617)
          cloned.userData._baseEmissiveInt=.52
          this.corruptedMaterials.push(cloned)
          return cloned
        })
        node.material=Array.isArray(node.material)?nextMats:nextMats[0]
      }
    })
  }

  restoreBossAppearance(){
    this.pactAura.visible=false
    this.pactAura.removeFromParent()
    for(const m of this.corruptedMaterials)m.dispose()
    this.corruptedMaterials.length=0
  }

  applyShopUpgrades(passives=new Set(),dashBonus=0){
    this.shopPassives=new Set(passives)
    this.maxDashMeter=MAX_DASH_TIME*(1+dashBonus)
    this.dashMeter=Math.min(this.maxDashMeter,Math.max(this.dashMeter,this.maxDashMeter))
  }

  clearArenaEffects(){
    for(const pr of this.projectiles){
      pr.mesh.removeFromParent()
      if(pr.shadow)pr.shadow.removeFromParent()
    }
    this.projectiles.length=0

    for(const wv of this.playerWaves){
      wv.mesh.removeFromParent()
      wv.mat.dispose()
    }
    this.playerWaves.length=0

    for(const sw of this.shockwaves){
      sw.mesh.removeFromParent()
      sw.mat.dispose()
    }
    this.shockwaves.length=0

    for(const m of this.bossMeteors){
      m.ring.removeFromParent();m.ringMat.dispose()
      m.meteor.removeFromParent();m.rockMat.dispose()
    }
    this.bossMeteors.length=0

    for(const cage of this.brambleCages){
      for(const orb of cage.orbs)orb.mesh.removeFromParent()
    }
    this.brambleCages.length=0

    for(const m of Object.values(this.markers))m.visible=false
    this.barrierDome.visible=false
    this.chainMesh.visible=false
    this.revivePillar.visible=false
  }

  get timeScale(){
    if(this.hitstop>0)return .05
    if(this.slowmo>0)return .28
    return 1.0
  }

  get cleared(){return this.waves.cleared}
  get canSwitch(){return this.attack<=0}
  get specialCooldown(){return this.weaponCooldowns.get(this.weapon?.id)??0}
  set specialCooldown(val){
    if(this.weapon?.id)this.weaponCooldowns.set(this.weapon.id,Math.max(0,val))
  }
  get specialReady(){return this.specialCooldown<=0}
  get empowered(){return this.empoweredTimer>0}

  get coverActive(){return this.coverLift>.45}
  get activeHazards(){return this.coverActive?this.hazards:[]}

  get isDashInvincible(){
    return (this.dashing && this.dashHoldTime>=DASH_MIN_HOLD) || this.dashLingerImmune>0
  }

  getSpecialCooldownFor(weaponId){
    return this.weaponCooldowns.get(weaponId)??0
  }

  updateCoverBlocks(dt){
    const target=(this.bossShielded || this.pactActive) && this.bossHp>0?1:0
    this.coverLift=T.MathUtils.damp(this.coverLift,target,8.5,dt)
    if(this.hazardGroup){
      this.hazardGroup.position.y=T.MathUtils.lerp(-1.55,0,this.coverLift)
    }
  }

  updateBossFall(dt){
    if(!this.waves.bossActive||this.bossHp>0||this.bossFallTime>=1)return
    const boss=this.boss
    if(this.bossFallTime===0)this.bossFallStart=boss.rotation.z
    this.bossFallTime=Math.min(1,this.bossFallTime+dt)
    const fall=T.MathUtils.smoothstep(this.bossFallTime,0,1)
    boss.rotation.z=T.MathUtils.lerp(this.bossFallStart,1.5,fall)
    boss.scale.setScalar(this.bossBaseScale)
    boss.userData.animate?.(dt,'defeat',.5*fall,true)
  }

  setWeapon(weapon,triggerEmpowered=false){
    const changed=this.weapon?.id!==weapon?.id
    this.weapon=weapon
    this.lightCombo=weapon?.lightCombo?.length?weapon.lightCombo:weapon?.combo?.length?weapon.combo:DEFAULT_COMBO
    this.heavyCombo=weapon?.heavyCombo?.length?weapon.heavyCombo:DEFAULT_HEAVY_COMBO
    this.dashStrike=weapon?.dashStrike??DEFAULT_DASH_STRIKE
    this.special=weapon?.special??DEFAULT_SPECIAL
    this.specialMaxCd=this.special.cd??2.0
    this.comboStep=0
    this.comboTimer=0
    this.comboBuffered=false
    this.charging=false
    this.chargeTime=0
    this.attack=0
    Object.assign(this.anim,{state:'idle',action:'idle',trigger:null,speed:0,progress:0})
    this.activeMove=this.lightCombo[0]
    equipWeaponMesh(this.player,weapon)
    if(triggerEmpowered && changed){
      sfx.equip()
      for(const sw of this.shockwaves){sw.mesh.removeFromParent();sw.mat.dispose()}
      this.shockwaves.length=0
      this.empoweredTimer=this.blessings.has('hellfire_conduit')?4.0:2.5
      this.spawnShockwave(this.player.position,weapon?.color??0xffd470,2.4,.22)
      this.emitFx('parry',this.player.position,this.dir,0)
    }
  }

  get canHeal(){return this.hp<this.maxHp || this.overheal<MAX_OVERHEAL}
  heal(hearts=POTION_HEARTS){
    sfx.potion()
    const repaired=Math.min(hearts,this.maxHp-this.hp)
    this.hp+=repaired
    this.overheal=Math.min(MAX_OVERHEAL,this.overheal+hearts-repaired)
    this.potionCooldown=1.5
  }
  grantPhaseHeart(){
    if(this.hp<this.maxHp)this.hp++
    else this.overheal=Math.min(MAX_OVERHEAL,this.overheal+1)
    this.reportHit(this.player,1,true,'+1 HEART')
  }
  grantOverheal(amount=1){
    this.overheal=Math.min(MAX_OVERHEAL,this.overheal+amount)
  }

  damagePlayer(amount=10,sourcePos=null){
    if(this.godMode || this.immune>0 || this.isDashInvincible)return
    if(this.overheal>0)this.overheal--
    else this.hp=Math.max(this.tutorial?1:0,this.hp-1)
    this.immune=.75
    this.hitCombo=0
    this.hitComboTimer=0
    this.hitstop=Math.max(this.hitstop,.065)
    this.shake=Math.max(this.shake,.48)
    this.flashTarget(this.player,0xff3b3b,.11)
    sfx.hit(true,false)
    const knockDir=sourcePos
      ?new T.Vector3().subVectors(this.player.position,sourcePos).setY(0).normalize()
      :this.dir
    this.emitFx('hurt',this.player.position,knockDir,0)
  }

  spawnShockwave(pos,color=0xff9a40,maxRadius=4.6,life=.36){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity:.9,side:T.DoubleSide,depthWrite:false})
    const mesh=new T.Mesh(slamRingGeo,mat)
    mesh.position.set(pos.x,.1,pos.z)
    this.root.add(mesh)
    this.shockwaves.push({mesh,mat,age:0,life,maxRadius})
  }

  spawnProjectile(x,y,z,dir,speed,damage,school='hell',parryable=false,fromBoss=false){
    const mat=fromBoss
      ?(school==='heaven'?heavenProjMat:school==='earth'?earthProjMat:projMat)
      :(parryable?parryOrbMat:school==='heaven'?heavenProjMat:school==='earth'?earthProjMat:projMat)
    const mesh=new T.Mesh(projGeo,mat)
    if(parryable && !fromBoss)mesh.scale.setScalar(1.25)
    const flightY=fromBoss?1.48:y
    mesh.position.set(x,flightY,z)
    this.root.add(mesh)

    let shadow=null
    if(fromBoss){
      shadow=new T.Mesh(projShadowGeo,projShadowMat)
      shadow.position.set(x,.04,z)
      this.root.add(shadow)
    }

    this.projectiles.push({mesh,shadow,vx:dir.x*speed,vz:dir.z*speed,damage,life:4.6,reflected:false,parryable:parryable && !fromBoss,fromBoss})
  }

  spawnSlashWave(spec){
    const p=this.player
    const mat=new T.MeshBasicMaterial({color:spec.color??0xffd470,transparent:true,opacity:.9,side:T.DoubleSide,depthWrite:false})
    const mesh=new T.Mesh(waveGeo,mat)
    mesh.position.set(p.position.x+this.dir.x*.9,1.0,p.position.z+this.dir.z*.9)
    face(mesh,this.dir)
    this.root.add(mesh)
    this.playerWaves.push({
      mesh,mat,vx:this.dir.x*spec.speed,vz:this.dir.z*spec.speed,
      dmg:spec.dmg,life:spec.life,maxLife:spec.life,hit:new Set()
    })
  }

  findNearestTarget(maxDist){
    let best=null, bestD=maxDist
    if(this.waves.bossActive && !this.bossShielded && this.bossReviving<=0 && this.bossHp>0){
      const d=this.player.position.distanceTo(this.boss.position)
      if(d<bestD){bestD=d;best=this.boss.position}
    }
    if(this.tutorial && !this.tutorial.finished){
      const d=this.player.position.distanceTo(this.tutorial.mirror.position)
      if(d<bestD){bestD=d;best=this.tutorial.mirror.position}
    }
    for(const e of this.enemies){
      if(!e.alive)continue
      const d=this.player.position.distanceTo(e.position)
      if(d<bestD){bestD=d;best=e.position}
    }
    return best
  }

  applyBossDamage(amount){
    if(this.bossShielded || this.bossReviving>0 || this.bossHp<=0)return 0
    const max=this.cfg.hp
    const t1=Math.ceil(max*.66)
    const t2=Math.ceil(max*.33)
    const prev=this.bossHp
    let next=Math.max(0,prev-amount)

    if(this.wavesTriggered===0 && prev>t1 && next<=t1){
      next=t1
      this.bossHp=next
      this.triggerRechargeWave(0)
      return prev-next
    }
    if(this.wavesTriggered===1 && prev>t2 && next<=t2){
      next=t2
      this.bossHp=next
      this.triggerRechargeWave(1)
      return prev-next
    }

    if(next<=0 && (this.cfg.wardenModels==='heaven') && !this.bossRevived){
      this.bossRevived=true
      this.bossReviving=2.0
      this.bossHp=1
      this.phase='reviving'
      this.clearArenaEffects()
      this.revivePillar.position.set(this.boss.position.x,0,this.boss.position.z)
      this.revivePillar.visible=true
      this.spawnShockwave(this.boss.position,0xff2617,8.5,.65)
      this.emitFx('detonate',this.boss.position,this.dir,0)
      this.shake=Math.max(this.shake,.58)
      sfx.revive()
      this.reportHit(this.boss,0,true,'PACT WITH THE DEVIL!')
      return prev-1
    }

    this.bossHp=next
    if(this.bossHp===0){
      this.pactActive=false
      this.clearArenaEffects()
      for(const e of this.enemies)e.dispose()
      this.enemies.length=0
      this.boss.scale.setScalar(this.bossBaseScale)
    }
    return prev-next
  }

  triggerRechargeWave(waveIndex){
    this.wavesTriggered=waveIndex+1
    this.bossShielded=true
    this.phase='shielded'
    this.clearArenaEffects()
    this.boss.position.set(0,0,-22)
    this.boss.scale.setScalar(this.bossBaseScale)
    this.bossVel.set(0,0,0)
    this.barrierDome.position.set(0,1.4,-22)
    this.barrierDome.visible=true
    this.mortarTimer=1.5
    this.altarVolleyTimer=2.0
    this.spawnShockwave(this.boss.position,0xff9a40,6.5,.45)
    this.emitFx('finisher',this.boss.position,this.dir,0)
    this.grantPhaseHeart()
    sfx.bossWarn()

    const realm=this.cfg.wardenModels??'hell'
    const riseColor=realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff7a3d
    for(const h of this.hazards){
      this.spawnShockwave({x:h.x,z:h.z},riseColor,Math.max(h.rx,h.rz)*1.5,.42)
    }

    this.waves.spawnRechargeWave(waveIndex)
  }

  onRechargeWaveCleared(){
    this.bossShielded=false
    this.barrierDome.visible=false
    this.bossPhase=Math.min(3,this.wavesTriggered+1)
    this.phase='chase'
    this.cycle=0
    this.barrageTimer=.3
    this.boss.position.set(0,0,-11)
    this.spawnShockwave(this.boss.position,0x6ef3ff,7.5,.48)
    this.emitFx('parry',this.boss.position,this.dir,0)
    this.shake=Math.max(this.shake,.42)
    this.grantPhaseHeart()
    this.dashMeter=this.maxDashMeter
    sfx.parry()
  }

  spawnPactReinforcements(){
    const waveCycle=this.pactWaveCount++
    const templates=[
      [{type:'rusher',realm:'hell'},{type:'shooter',realm:'heaven'}],
      [{type:'rusher',realm:'hell'},{type:'rusher',realm:'heaven'},{type:'shooter',realm:'hell'}],
      [{type:'brute',realm:'hell'},{type:'shooter',realm:'heaven'}]
    ]
    const list=templates[waveCycle%templates.length]
    const taken=[]
    list.forEach((spec,idx)=>{
      let pt={x:(idx%2===0?-1:1)*11,z:-6+idx*4}
      for(let attempt=0;attempt<35;attempt++){
        const x=(Math.random()*2-1)*21
        const z=(Math.random()*2-1)*20
        if(Math.hypot(x-this.player.position.x,z-this.player.position.z)<7.5)continue
        if(this.solids.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+1.5))continue
        if(this.hazards.some(h=>Math.hypot(x-h.x,z-h.z)<Math.max(h.rx,h.rz)+1.5))continue
        if(taken.some(p=>Math.hypot(x-p.x,z-p.z)<2.4))continue
        pt={x,z}
        break
      }
      taken.push(pt)
      const ringMat=new T.MeshBasicMaterial({color:0xff2a1f,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false})
      const ring=new T.Mesh(slamRingGeo,ringMat)
      ring.position.set(pt.x,.04,pt.z)
      this.root.add(ring)
      const delay=.35+idx*.15
      this.waves.spawning.push({
        type:spec.type,
        realm:spec.realm,
        variant:idx,
        slotIndex:idx,
        pos:pt,
        timer:delay,
        maxTimer:delay,
        ring
      })
    })
    sfx.bossWarn()
  }

  startAttack(move,chargeMult=1){
    const p=this.player
    this.charging=false
    this.chargeTime=0
    this.chargeMult=chargeMult
    this.activeMove=move
    this.attack=move.dur
    this.hitTargets.clear()
    this.comboBuffered=false
    this.projFired=false
    if(move===this.special){
      this.specialCooldown=this.specialMaxCd
      this.comboStep=0
      this.comboTimer=0
      sfx.special()
    }else{
      if(move===this.dashStrike)this.dashStrikeCooldown=DASH_STRIKE_CD
      sfx.slash(move.anim.startsWith('heavy') || move===this.dashStrike)
    }
    this.anim.trigger=move.anim
    this.anim.action=move.anim
    this.anim.state='attack'
    this.anim.progress=0
    const autoAimRange=move===this.special?5.4:move===this.dashStrike?4.4:4.2
    const target=this.findNearestTarget(autoAimRange)
    if(target){
      this.dir.subVectors(target,p.position).setY(0).normalize()
    }
    this.vel.copy(this.dir).multiplyScalar(move.step)
  }

  triggerThermalAoE(centerPos,baseDmg,excludeTarget){
    const wide=this.blessings.has('seraphic_wrath') || this.blessings.has('empyrean_authority')
    const radius=wide?4.8:3.6
    const aoEDmg=Math.round(baseDmg*(wide?1.22:.85))
    this.emitFx('detonate',centerPos,this.dir,.78)
    this.slowmo=Math.max(this.slowmo,.14)
    if(this.waves.bossActive && !this.bossShielded && this.bossReviving<=0 && this.bossHp>0 && this.boss!==excludeTarget){
      if(this.boss.position.distanceTo(centerPos)<radius+1.0){
        const dealt=this.applyBossDamage(aoEDmg)
        if(dealt>0){
          this.reportHit(this.boss,dealt,true,'BLAST')
          this.flashTarget(this.boss,0xffe49e,.08)
        }
      }
    }
    for(const e of this.enemies){
      if(!e.alive || e===excludeTarget)continue
      if(e.position.distanceTo(centerPos)<radius+e.radius){
        delta.subVectors(e.position,centerPos).setY(0)
        if(delta.lengthSq()<.001)delta.set(1,0,0);else delta.normalize()
        e.takeDamage(aoEDmg,delta,10)
        this.flashTarget(e.mesh,0xffe49e,.08)
        this.reportHit(e.mesh,aoEDmg,true,'BLAST')
      }
    }
  }

  deflectProjectiles(reach,onDeflect){
    let deflected=false
    for(let i=this.projectiles.length-1;i>=0;i--){
      const pr=this.projectiles[i]
      if(pr.reflected || pr.fromBoss)continue
      const d=Math.hypot(pr.mesh.position.x-this.player.position.x,pr.mesh.position.z-this.player.position.z)
      if(d<reach){
        pr.reflected=true
        pr.mesh.material=reflectedMat
        pr.mesh.scale.setScalar(1.45)
        if(pr.shadow){pr.shadow.removeFromParent();pr.shadow=null}
        const target=this.findNearestTarget(24)
        const reflectDir=target
          ?new T.Vector3().subVectors(target,pr.mesh.position).setY(0).normalize()
          :this.dir
        const spd=Math.max(21,Math.hypot(pr.vx,pr.vz)*1.5)
        pr.vx=reflectDir.x*spd
        pr.vz=reflectDir.z*spd
        pr.damage=38
        pr.life=2.8
        this.reportHit({position:pr.mesh.position,spec:{height:.4}},38,true,'PARRY!')
        this.emitFx('parry',pr.mesh.position,reflectDir,0)
        this.registerComboHit(2)
        this.slowmo=Math.max(this.slowmo,.16)
        sfx.parry()
        onDeflect?.()
        deflected=true
      }
    }
    return deflected
  }

  move(dt,active){
    const p=this.player,b=this.boss
    const x=axis('right','left'),z=axis('down','up')
    const dir=delta.set(x+z,0,z-x).normalize()

    this.anim.trigger=null
    this.immune=Math.max(0,this.immune-dt)
    this.dashLingerImmune=Math.max(0,this.dashLingerImmune-dt)
    this.dashStrikeCooldown=Math.max(0,this.dashStrikeCooldown-dt)
    this.potionCooldown=Math.max(0,this.potionCooldown-dt)
    this.empoweredTimer=Math.max(0,this.empoweredTimer-dt)
    for(const [wId,cd] of this.weaponCooldowns){
      if(cd>0)this.weaponCooldowns.set(wId,Math.max(0,cd-dt))
    }

    if(this.attack<=0 && !this.charging && this.comboTimer>0){
      this.comboTimer=Math.max(0,this.comboTimer-dt)
      if(this.comboTimer===0)this.comboStep=0
    }

    const holdingDash=active && (held.has('dodge') || held.has('jump'))
    const wantsAttack=pressed.has('attack')
    const wantsSpecial=pressed.has('special')

    if(holdingDash && this.dashMeter>0){
      if(!this.dashing)sfx.dash()
      if(this.attack>0 || this.charging){
        this.attack=0
        this.charging=false
        this.chargeTime=0
        this.comboStep=0
        this.comboBuffered=false
        this.dashStrikeCooldown=Math.max(this.dashStrikeCooldown,DASH_STRIKE_CD)
        if(dir.lengthSq()){
          this.dir.copy(dir)
          face(p,this.dir)
        }
      }
      this.dashing=true
      this.dashHoldTime+=dt
      if(this.dashHoldTime>=DASH_MIN_HOLD && !this.dashPhaseTriggered){
        this.dashPhaseTriggered=true
      }
      this.dashMeter=Math.max(0,this.dashMeter-dt)
      this.dashRegenDelay=DASH_REGEN_DELAY
      if(this.dashMeter===0){
        if(this.dashHoldTime>=DASH_MIN_HOLD)this.dashLingerImmune=DASH_LINGER_IFRAME
        this.dashing=false
        this.dashHoldTime=0
        this.dashPhaseTriggered=false
      }
    }else{
      if(this.dashing && this.dashHoldTime>=DASH_MIN_HOLD){
        this.dashLingerImmune=DASH_LINGER_IFRAME
      }
      this.dashing=false
      this.dashHoldTime=0
      this.dashPhaseTriggered=false
      if(this.dashRegenDelay>0)this.dashRegenDelay=Math.max(0,this.dashRegenDelay-dt)
      else this.dashMeter=Math.min(this.maxDashMeter,this.dashMeter+dt*DASH_REGEN_RATE*(this.maxDashMeter/MAX_DASH_TIME))
    }

    // Update Sandevistan Dash Phase-Glimmer Shell around the player
    this.glimmerTime+=dt
    const glimmerOn=this.dashing || this.isDashInvincible
    this.dashGlimmer.visible=glimmerOn
    this.dashRing.visible=glimmerOn
    if(glimmerOn){
      const phaseActive=this.isDashInvincible
      this.dashGlimmerMat.color.setHex(phaseActive?0x7eeeff:0xfff066)
      this.dashGlimmerMat.opacity=phaseActive?(.34+.16*Math.sin(this.glimmerTime*28)):.22
      this.dashGlimmer.rotation.y+=dt*7.5
      const pulse=1+.08*Math.sin(this.glimmerTime*24)
      this.dashGlimmer.scale.set(.74*pulse,1.20,.74*pulse)

      this.dashRingMat.color.setHex(phaseActive?0x7eeeff:0xffe46b)
      this.dashRingMat.opacity=phaseActive?.68:.42
      this.dashRing.scale.setScalar(.85+.25*Math.sin(this.glimmerTime*20))
    }

    if(active && wantsAttack && this.dashing && this.dashStrikeCooldown<=0){
      if(this.dashHoldTime>=DASH_MIN_HOLD)this.dashLingerImmune=DASH_LINGER_IFRAME
      this.dashing=false
      this.dashHoldTime=0
      this.dashPhaseTriggered=false
      this.comboStep=0
      this.startAttack(this.dashStrike,1)
    }else if(active && wantsSpecial && this.specialReady && this.attack<=0){
      if(this.dashHoldTime>=DASH_MIN_HOLD)this.dashLingerImmune=DASH_LINGER_IFRAME
      this.dashing=false
      this.dashHoldTime=0
      this.dashPhaseTriggered=false
      this.comboStep=0
      this.startAttack(this.special,1)
    }

    if(this.charging){
      this.vel.set(dir.x*MOVE_SPEED*.45,0,dir.z*MOVE_SPEED*.45)
      p.position.addScaledVector(this.vel,dt)

      const nearest=this.findNearestTarget(4.5)
      if(nearest){
        this.dir.subVectors(nearest,p.position).setY(0).normalize()
        turnToward(p,this.dir,20,dt)
      }else if(dir.lengthSq()){
        this.dir.copy(dir)
        turnToward(p,dir,18,dt)
      }

      this.chargeTime+=dt
      this.anim.state='charge'
      this.anim.action=`charge_${this.comboStep+1}`
      this.anim.speed=0
      this.anim.progress=Math.min(1,this.chargeTime/MAX_CHARGE)

      const autoRelease=this.tutorial?.step?.id==='parry' && !attackHeld
      if(!active || !attackHeld || autoRelease || this.chargeTime>=MAX_CHARGE){
        if(this.chargeTime<HOLD_THRESHOLD){
          this.startAttack(this.lightCombo[this.comboStep],1)
        }else{
          const bonus=1+.25*Math.min(1,(this.chargeTime-HOLD_THRESHOLD)/(MAX_CHARGE-HOLD_THRESHOLD))
          this.startAttack(this.heavyCombo[this.comboStep],bonus)
        }
      }
    }else if(this.attack>0){
      turnToward(p,this.dir,24,dt)
      if(active && wantsAttack && this.activeMove!==this.dashStrike && this.activeMove!==this.special){
        this.comboBuffered=true
      }
      this.vel.x=T.MathUtils.damp(this.vel.x,0,10,dt)
      this.vel.z=T.MathUtils.damp(this.vel.z,0,10,dt)
      p.position.addScaledVector(this.vel,dt)

      this.attack=Math.max(0,this.attack-dt)
      this.anim.state='attack'
      this.anim.action=this.activeMove.anim
      this.anim.speed=0
      this.anim.progress=1-this.attack/this.activeMove.dur

      if(this.attack===0){
        if(this.activeMove!==this.dashStrike && this.activeMove!==this.special){
          this.comboStep=(this.comboStep+1)%this.lightCombo.length
          this.comboTimer=COMBO_WINDOW
          if(this.comboBuffered || (active && attackHeld)){
            this.charging=true
            this.chargeTime=0
            this.comboBuffered=false
          }
        }else{
          this.comboStep=0
        }
      }
    }else{
      const topSpeed=this.dashing?DASH_SPEED:MOVE_SPEED
      const moveDir=dir.lengthSq()?dir:(this.dashing?this.dir:dir)
      this.vel.set(moveDir.x*topSpeed,0,moveDir.z*topSpeed)
      p.position.addScaledVector(this.vel,dt)

      if(dir.lengthSq()){
        this.dir.copy(dir)
        turnToward(p,dir,this.dashing?28:20,dt)
      }
      if(active && wantsSpecial && this.specialReady){
        this.startAttack(this.special,1)
      }else if(active && wantsAttack){
        this.charging=true
        this.chargeTime=0
        this.anim.state='charge'
        this.anim.action=`charge_${this.comboStep+1}`
        this.anim.progress=0
      }else if(this.dashing){
        this.anim.state='dash'
        this.anim.action='dash'
        this.anim.speed=1
        this.anim.progress=.5
      }else{
        const speedNorm=Math.min(1,Math.hypot(this.vel.x,this.vel.z)/MOVE_SPEED)
        this.anim.state=speedNorm>.08?'run':'idle'
        this.anim.action=this.anim.state
        this.anim.speed=speedNorm
        this.anim.progress=0
      }
    }

    if(this.shopCorridor){
      p.position.x=T.MathUtils.clamp(p.position.x,-3.9,3.9)
      p.position.z=T.MathUtils.clamp(p.position.z,-13.2,11.5)
      if(p.position.x<-1.6 && p.position.z>-5.2 && p.position.z<-0.8){
        p.position.x=-1.6
      }
    }else{
      resolveArena(p.position,.45,this.solids,this.activeHazards)
    }
    p.visible=this.godMode || this.isDashInvincible || !this.immune || Math.floor(this.immune*20)%2===0

    const w=p.userData.weapon
    if(this.anim.state==='attack'){
      const prog=this.anim.progress
      if(!p.userData.rigged && w){
        p.rotation.x=Math.sin(prog*Math.PI)*.18
        if(this.activeMove===this.special){
          w.rotation.x=-Math.sin(prog*Math.PI)*2.6
          w.rotation.y=prog*Math.PI*2
        }else{
          w.rotation.x=-Math.sin(prog*Math.PI)*1.9
          w.rotation.z=0
        }
      }
      const m=this.activeMove
      const isFinisher=m===this.lightCombo[this.lightCombo.length-1] || m===this.heavyCombo[this.heavyCombo.length-1] || m===this.special

      if(this.tutorial?.step?.id==='parry'){
        if(this.deflectProjectiles(m.range+2.2,()=>this.tutorial.onParrySuccess())){
          this.hitstop=Math.max(this.hitstop,m.stop)
          this.shake=Math.max(this.shake,m.shake)
        }
      }

      if(this.shopPassives.has('twin_wave') && isFinisher && m!==this.special && !this.projFired && this.attack<m.winEnd){
        this.projFired=true
        this.spawnSlashWave({speed:17,dmg:14,life:.55,color:0xffd470})
      }
      if(this.attack<m.winEnd && this.attack>m.winStart){
        if(m.proj && !this.projFired){
          this.projFired=true
          this.spawnSlashWave(m.proj)
        }
        if(m.slamRing && !this.projFired){
          this.projFired=true
          this.spawnShockwave(p.position,0xff6a2a,m.range+.6,.38)
        }
        let landedAny=false
        const isHeavy=m.anim.startsWith('heavy') || isFinisher
        const canParry=m.anim.startsWith('heavy') || m===this.special
        const empMult=this.empowered?(this.blessings.has('hellfire_conduit')?1.5:1.35):1.0
        const authMult=this.blessings.has('empyrean_authority')?1.35:1.0
        const fxTone=isFinisher?'finisher':isHeavy?'heavy':'light'

        if(this.waves.bossActive && !this.bossShielded && this.bossReviving<=0 && this.bossHp>0 && !this.hitTargets.has(b)){
          diffCheck(b.position,p.position,this.dir,m.range+.6,m.arc,()=>{
            const {bonusDmg,detonated,shattered}=this.elements.onHit(b,this.weapon?.id,m,this.blessings)
            const rawDmg=Math.round((m.dmg*this.chargeMult*empMult+bonusDmg)*authMult)
            const dealt=this.applyBossDamage(rawDmg)
            const tag=detonated?'DETONATE!':shattered?'SHATTER!':this.empowered?'EMPOWERED':''
            if(dealt>0)this.reportHit(b,dealt,isHeavy||detonated||shattered,tag)
            this.emitFx(shattered?'break':fxTone,b.position,this.dir,m.slashRoll??.22)
            this.flashTarget(b,isHeavy?0xffffff:0xffe49e,.08)
            sfx.hit(isHeavy||detonated||shattered,false)
            this.registerComboHit()
            if(detonated)this.triggerThermalAoE(b.position,rawDmg,b)
            this.hitTargets.add(b)
            this.flash=.18
            this.bossSquash=isHeavy?.32:.16
            this.bossVel.copy(this.dir).multiplyScalar(m.kb)
            landedAny=true
          })
        }

        if(this.tutorial && !this.tutorial.finished && !this.hitTargets.has(this.tutorial.mirror)){
          diffCheck(this.tutorial.mirror.position,p.position,this.dir,m.range+1.1,-.5,()=>{
            const wasEmp=this.empowered
            this.reportHit(this.tutorial.mirror,m.dmg,isHeavy,wasEmp?'EMPOWERED':'')
            this.emitFx(fxTone,this.tutorial.mirror.position,this.dir,m.slashRoll??.22)
            this.flashTarget(this.tutorial.mirror,0xffffff,.08)
            sfx.hit(isHeavy,false)
            this.registerComboHit()
            this.tutorial.onPlayerHitMirror(m,isHeavy,wasEmp)
            this.hitTargets.add(this.tutorial.mirror)
            landedAny=true
          })
        }

        for(const e of this.enemies){
          if(!e.alive || this.hitTargets.has(e))continue
          diffCheck(e.position,p.position,this.dir,m.range+e.radius,m.arc,()=>{
            const {bonusDmg,detonated,shattered}=this.elements.onHit(e,this.weapon?.id,m,this.blessings)
            const baseDmg=Math.round((m.dmg*this.chargeMult*empMult+bonusDmg)*authMult)
            const armorDmg=Math.round((m.armorDmg??m.dmg*.65)*(this.weapon?.armorBreak??1)*this.chargeMult)
            const result=e.takeDamage(baseDmg,this.dir,m.kb,{armorDmg,isHeavy})
            if(result.parried){
              this.reportHit(e,0,false,'PARRIED!')
              this.emitFx('parry',e.position,this.dir,0)
              this.flashTarget(e.mesh,0x7eeeff,.08)
              sfx.parry()
              this.hitTargets.add(e)
              landedAny=true
              return
            }
            if((result.armorBroke || shattered) && this.blessings.has('verdant_leech')){
              this.grantOverheal(1)
            }
            if(result.armorBroke || shattered)sfx.parry()
            else sfx.hit(isHeavy||detonated,e.armored)
            const tag=result.armorBroke?'ARMOR BREAK!':detonated?'DETONATE!':shattered?'SHATTER!':this.empowered?'EMPOWERED':''
            this.reportHit(e,result.dealt,isHeavy||detonated||shattered||result.armorBroke,tag)
            this.emitFx(result.armorBroke||shattered?'break':fxTone,e.position,this.dir,m.slashRoll??.22)
            this.flashTarget(e.mesh,result.armorBroke?0xffe46b:0xffffff,.08)
            this.registerComboHit()
            if(detonated)this.triggerThermalAoE(e.position,baseDmg,e)
            this.hitTargets.add(e)
            landedAny=true
          })
        }

        if(canParry){
          if(this.deflectProjectiles(m.range+.75,()=>{
            this.tutorial?.onParrySuccess?.()
            if(this.shopPassives.has('chrono_parry')){
              this.specialCooldown=Math.max(0,this.specialCooldown-this.specialMaxCd*.65)
            }
          })){
            landedAny=true
          }
        }

        if(landedAny){
          if(this.empowered)this.empoweredTimer=0
          this.hitstop=Math.max(this.hitstop,m.stop)
          this.shake=Math.max(this.shake,m.shake)
          if(isFinisher)this.slowmo=Math.max(this.slowmo,.12)
          if(m!==this.special){
            this.specialCooldown=Math.max(0,this.specialCooldown-.35)
          }
        }
      }
    }else if(!p.userData.rigged && w){
      p.rotation.x=0
      w.rotation.set(0,0,0)
    }
  }

  spawnBrambleCage(centerPos){
    const count=12
    const startRadius=8.5
    const orbs=[]
    for(let i=0;i<count;i++){
      const ang=(i*Math.PI*2)/count
      const mesh=new T.Mesh(projGeo,earthProjMat)
      mesh.scale.setScalar(1.3)
      mesh.position.set(centerPos.x+Math.cos(ang)*startRadius,1.0,centerPos.z+Math.sin(ang)*startRadius)
      this.root.add(mesh)
      orbs.push({mesh,ang})
    }
    this.brambleCages.push({cx:centerPos.x,cz:centerPos.z,radius:startRadius,orbs,age:0,life:2.6})
  }

  fireBossBulletPattern(){
    const b=this.boss, p=this.player
    const realm=this.pactActive?'hell':(this.cfg.wardenModels??'hell')
    const tier=this.bossPhase
    const baseDir=new T.Vector3().subVectors(p.position,b.position).setY(0)
    if(baseDir.lengthSq()<.001)baseDir.set(0,0,1);else baseDir.normalize()

    const subPattern=(this.barragePattern+Math.floor(this.barrageElapsed/1.4))%4

    if(realm==='hell'){
      if(subPattern===0){
        const arms=6+tier*2
        const spinA=this.barrageStep*.40
        const spinB=-this.barrageStep*.32
        for(let i=0;i<arms;i++){
          const ang=(i%2===0?spinA:spinB)+(i*Math.PI*2)/arms
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,9.5+tier*.6,14,'hell',false,true)
        }
      }else if(subPattern===1){
        const sweepAngle=Math.sin(this.barrageStep*.62)*.82
        const fanCount=6+tier*2
        for(let i=0;i<fanCount;i++){
          const spread=((i/(fanCount-1))-.5)*1.25+sweepAngle
          const d=baseDir.clone().applyAxisAngle(upAxis,spread)
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,10.8+tier*.6,14,'hell',false,true)
        }
      }else if(subPattern===2){
        const count=14+tier*2
        for(let i=0;i<count;i++){
          if(i%7===0)continue
          const ang=(this.barrageStep%2)*(Math.PI/count)+(i*Math.PI*2)/count
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,10.2,15,'hell',false,true)
        }
      }else{
        for(const side of [-1,1]){
          for(let k=0;k<4;k++){
            const ang=side*(.22+k*.18)+Math.sin(this.barrageStep*.4)*.25
            const d=baseDir.clone().applyAxisAngle(upAxis,ang)
            this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,11.4,15,'hell',false,true)
          }
        }
        if(this.barrageStep%4===0)this.spawnBossMeteor(p.position,'hell')
      }
    }else if(realm==='earth'){
      if(subPattern===0){
        const count=14+tier*2
        const gapA=this.barrageStep%count
        const gapB=(gapA+Math.floor(count/2))%count
        for(let i=0;i<count;i++){
          if(Math.abs(i-gapA)<=1 || Math.abs(i-gapB)<=1)continue
          const ang=this.barrageStep*.24+(i*Math.PI*2)/count
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,9.6+tier*.7,15,'earth',false,true)
        }
      }else if(subPattern===1){
        const petals=8+tier*2
        for(let i=0;i<petals;i++){
          const ang=Math.sin(this.barrageStep*.45)*1.35+(i*Math.PI*2)/petals
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,11.0,15,'earth',false,true)
        }
      }else if(subPattern===2){
        const beams=6+tier
        for(let i=0;i<beams;i++){
          const ang=(this.barrageStep*.36)+(i*Math.PI*2)/beams
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,11.8,16,'earth',false,true)
        }
      }else{
        for(let i=-4;i<=4;i++){
          const d=baseDir.clone().applyAxisAngle(upAxis,i*.17)
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,10.6,16,'earth',false,true)
        }
        if(this.barrageStep%3===0)this.spawnBossMeteor(p.position,'earth')
      }
    }else{
      if(subPattern===0){
        const count=14+tier*2
        const spin=(this.barrageStep%2)*(Math.PI/count)+this.barrageStep*.16
        for(let i=0;i<count;i++){
          const ang=spin+(i*Math.PI*2)/count
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          const spd=i%2===0?12.6:8.8
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,spd,16,'heaven',false,true)
        }
      }else if(subPattern===1){
        const scissor=Math.cos(this.barrageStep*.52)*.72
        for(const sign of [-1,1]){
          for(let k=-2;k<=2;k++){
            const d=baseDir.clone().applyAxisAngle(upAxis,sign*scissor+k*.14)
            this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,12.4,16,'heaven',false,true)
          }
        }
      }else if(subPattern===2){
        const wave=Math.sin(this.barrageStep*.65)*.55
        for(const sign of [-1,1]){
          const d=baseDir.clone().applyAxisAngle(upAxis,sign*wave)
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,13.2,16,'heaven',false,true)
        }
        if(this.barrageStep%2===0){
          for(let i=0;i<8;i++){
            const ang=this.barrageStep*.3+(i*Math.PI/4)
            const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
            this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,9.8,16,'heaven',false,true)
          }
        }
      }else{
        const count=16
        for(let i=0;i<count;i++){
          const ang=this.barrageStep*.28+(i*Math.PI*2)/count
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.2,1.0,b.position.z+d.z*1.2,d,12.6,17,'heaven',false,true)
        }
        if(this.barrageStep%3===0)this.spawnBossMeteor(p.position,'heaven')
      }
    }
    this.barrageStep++
  }

  spawnBossMeteor(targetPos,realm=this.cfg.wardenModels??'hell'){
    const color=realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff5a36
    const ringMat=new T.MeshBasicMaterial({color,transparent:true,opacity:.72,side:T.DoubleSide,depthWrite:false})
    const ring=new T.Mesh(mortarGeo,ringMat)
    ring.position.set(targetPos.x,.05,targetPos.z)
    this.root.add(ring)

    const rockMat=new T.MeshBasicMaterial({color})
    const meteor=new T.Mesh(meteorRockGeo,rockMat)
    meteor.position.set(targetPos.x,18,targetPos.z)
    this.root.add(meteor)

    this.bossMeteors.push({ring,ringMat,meteor,rockMat,timer:1.35,maxTimer:1.35,realm})
  }

  update(dt,rawDt=dt){
    if(this.hitstop>0)this.hitstop=Math.max(0,this.hitstop-rawDt)
    if(this.slowmo>0)this.slowmo=Math.max(0,this.slowmo-rawDt)
    this.updateMaterialFlashes(rawDt)
    if(this.hitComboTimer>0){
      this.hitComboTimer=Math.max(0,this.hitComboTimer-rawDt)
      if(this.hitComboTimer===0)this.hitCombo=0
    }

    if(this.blessings.has('empyrean_authority') && this.overheal<MAX_OVERHEAL){
      this.authorityRegenTimer-=dt
      if(this.authorityRegenTimer<=0){
        this.authorityRegenTimer=14.0
        this.grantOverheal(1)
        this.reportHit(this.player,1,true,'EMPYREAN AEGIS')
      }
    }

    this.elements.update(dt,(target,damage)=>{
      if(target===this.boss)this.applyBossDamage(damage)
      else if(target.hp<=damage)target.takeDamage(damage,noKnockback,0,{armorDmg:0,isHeavy:false})
      else target.hp-=damage
    },target=>target===this.boss?this.bossHp>0:target.alive)

    this.updateCoverBlocks(dt)
    this.move(dt,true)
    const b=this.boss,p=this.player

    this.waves.update(dt,this.enemies,this.bossHp>0,()=>this.onRechargeWaveCleared())

    for(let i=this.brambleCages.length-1;i>=0;i--){
      const cage=this.brambleCages[i]
      cage.age+=dt
      const t=Math.min(1,cage.age/cage.life)
      cage.radius=T.MathUtils.lerp(8.5,1.1,t)
      for(const orb of cage.orbs){
        orb.ang+=dt*1.1
        orb.mesh.position.x=cage.cx+Math.cos(orb.ang)*cage.radius
        orb.mesh.position.z=cage.cz+Math.sin(orb.ang)*cage.radius
        if(!this.immune && !this.isDashInvincible && Math.hypot(p.position.x-orb.mesh.position.x,p.position.z-orb.mesh.position.z)<.75){
          this.damagePlayer(14,orb.mesh.position)
        }
      }
      if(cage.age>=cage.life){
        for(const orb of cage.orbs)orb.mesh.removeFromParent()
        this.brambleCages.splice(i,1)
      }
    }

    for(let i=this.bossMeteors.length-1;i>=0;i--){
      const m=this.bossMeteors[i]
      m.timer-=dt
      const prog=T.MathUtils.clamp(1-m.timer/m.maxTimer,0,1)
      m.ring.scale.setScalar(.3+.7*prog)
      m.ringMat.opacity=.35+.55*Math.sin(prog*Math.PI)
      m.meteor.position.y=T.MathUtils.lerp(18,.6,prog*prog)
      m.meteor.rotation.x+=dt*5
      m.meteor.rotation.z+=dt*4
      m.meteor.scale.setScalar(.7+.5*prog)

      if(m.timer<=0){
        const impactPos=m.ring.position
        const burstColor=m.realm==='heaven'?0x8beeff:m.realm==='earth'?0x8ce86b:0xff5a36
        this.spawnShockwave(impactPos,burstColor,3.2,.34)
        this.shake=Math.max(this.shake,.26)
        sfx.meteor()
        if(!this.immune && !this.isDashInvincible && Math.hypot(p.position.x-impactPos.x,p.position.z-impactPos.z)<2.3){
          this.damagePlayer(15,impactPos)
        }
        const orbCount=this.wavesTriggered>=2?8:6
        for(let k=0;k<orbCount;k++){
          const ang=(k*Math.PI*2)/orbCount+Math.PI/orbCount
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(impactPos.x+d.x*.8,.9,impactPos.z+d.z*.8,d,9.2,14,m.realm,false,true)
        }
        m.ring.removeFromParent();m.ringMat.dispose()
        m.meteor.removeFromParent();m.rockMat.dispose()
        this.bossMeteors.splice(i,1)
      }
    }

    for(let i=this.enemies.length-1;i>=0;i--){
      const e=this.enemies[i]
      e.update(dt,p,this)
      if(!e.alive){
        if(e.deathTime<=0){
          e.dispose()
          this.enemies.splice(i,1)
        }
        continue
      }
      resolveArena(e.position,e.radius,this.solids,this.activeHazards)
      sep.subVectors(e.position,p.position).setY(0)
      const pd=sep.length(), minPd=e.radius+.45
      if(pd<minPd){
        if(pd>.001)sep.divideScalar(pd);else sep.set(1,0,0)
        e.position.addScaledVector(sep,minPd-pd)
      }
    }

    for(let i=0;i<this.enemies.length;i++){
      const a=this.enemies[i]; if(!a.alive)continue
      for(let j=i+1;j<this.enemies.length;j++){
        const c=this.enemies[j]; if(!c.alive)continue
        sep.subVectors(a.position,c.position).setY(0)
        const d=sep.length(), minD=a.radius+c.radius
        if(d<minD){
          if(d>.001)sep.divideScalar(d);else sep.set(1,0,0)
          const push=(minD-d)*.5
          a.position.addScaledVector(sep,push)
          c.position.addScaledVector(sep,-push)
        }
      }
    }

    for(let i=this.shockwaves.length-1;i>=0;i--){
      const sw=this.shockwaves[i]
      sw.age+=dt
      const t=Math.min(1,sw.age/sw.life)
      sw.mesh.scale.setScalar(.3+t*sw.maxRadius)
      sw.mat.opacity=(1-t)*.88
      if(sw.age>=sw.life){
        sw.mesh.removeFromParent()
        sw.mat.dispose()
        this.shockwaves.splice(i,1)
      }
    }

    const coverUp=this.coverActive
    for(let i=this.playerWaves.length-1;i>=0;i--){
      const wv=this.playerWaves[i]
      wv.life-=dt
      wv.mesh.position.x+=wv.vx*dt
      wv.mesh.position.z+=wv.vz*dt
      const t=1-wv.life/wv.maxLife
      wv.mesh.scale.setScalar(1+t*.55)
      wv.mat.opacity=Math.max(0,(wv.life/wv.maxLife)*.9)

      const hitWall=Math.abs(wv.mesh.position.x)>ARENA_LIMIT || Math.abs(wv.mesh.position.z)>ARENA_LIMIT
      const hitPillar=this.solids.some(pl=>Math.hypot(wv.mesh.position.x-pl.x,wv.mesh.position.z-pl.z)<pl.r+.4)
      const hitCover=coverUp && this.hazards.some(h=>Math.hypot((wv.mesh.position.x-h.x)/(h.rx+.3),(wv.mesh.position.z-h.z)/(h.rz+.3))<1)
      if(this.waves.bossActive && !this.bossShielded && this.bossReviving<=0 && this.bossHp>0 && !wv.hit.has(b)){
        if(Math.hypot(wv.mesh.position.x-b.position.x,wv.mesh.position.z-b.position.z)<1.6){
          const {bonusDmg,detonated}=this.elements.onHit(b,this.weapon?.id,{dmg:wv.dmg,detonate:true},this.blessings)
          const total=wv.dmg+bonusDmg
          const dealt=this.applyBossDamage(total)
          if(dealt>0)this.reportHit(b,dealt,true,detonated?'DETONATE!':'')
          this.emitFx('heavy',b.position,this.dir,0)
          this.flashTarget(b,0xffffff,.08)
          sfx.hit(true,false)
          this.registerComboHit()
          if(detonated)this.triggerThermalAoE(b.position,total,b)
          wv.hit.add(b)
          this.flash=.15
          this.bossSquash=.22
        }
      }
      if(this.tutorial && !this.tutorial.finished && !wv.hit.has(this.tutorial.mirror)){
        if(Math.hypot(wv.mesh.position.x-this.tutorial.mirror.position.x,wv.mesh.position.z-this.tutorial.mirror.position.z)<1.6){
          const wasEmp=this.empowered
          this.reportHit(this.tutorial.mirror,wv.dmg,true,wasEmp?'EMPOWERED':'')
          this.emitFx('heavy',this.tutorial.mirror.position,this.dir,0)
          this.flashTarget(this.tutorial.mirror,0xffffff,.08)
          sfx.hit(true,false)
          this.registerComboHit()
          this.tutorial.onPlayerHitMirror(this.activeMove,true,wasEmp)
          wv.hit.add(this.tutorial.mirror)
        }
      }
      for(const e of this.enemies){
        if(!e.alive || wv.hit.has(e))continue
        if(Math.hypot(wv.mesh.position.x-e.position.x,wv.mesh.position.z-e.position.z)<e.radius+1.15){
          const {bonusDmg,detonated}=this.elements.onHit(e,this.weapon?.id,{dmg:wv.dmg,detonate:true},this.blessings)
          const total=wv.dmg+bonusDmg
          const res=e.takeDamage(total,this.dir,5.0,{armorDmg:12,isHeavy:true})
          if(res.parried){
            this.reportHit(e,0,false,'PARRIED!')
            this.emitFx('parry',e.position,this.dir,0)
            this.flashTarget(e.mesh,0x7eeeff,.08)
            sfx.parry()
          }else{
            this.reportHit(e,res.dealt,true,detonated?'DETONATE!':'')
            this.emitFx('heavy',e.position,this.dir,0)
            this.flashTarget(e.mesh,0xffffff,.08)
            sfx.hit(true,e.armored)
            this.registerComboHit()
            if(detonated)this.triggerThermalAoE(e.position,total,e)
          }
          wv.hit.add(e)
        }
      }
      if(wv.life<=0 || hitWall || hitPillar || hitCover){
        wv.mesh.removeFromParent()
        wv.mat.dispose()
        this.playerWaves.splice(i,1)
      }
    }

    for(let i=this.projectiles.length-1;i>=0;i--){
      const pr=this.projectiles[i]
      pr.life-=dt
      pr.mesh.position.x+=pr.vx*dt
      pr.mesh.position.z+=pr.vz*dt
      if(pr.shadow){
        pr.shadow.position.x=pr.mesh.position.x
        pr.shadow.position.z=pr.mesh.position.z
      }
      const hitWall=Math.abs(pr.mesh.position.x)>ARENA_LIMIT || Math.abs(pr.mesh.position.z)>ARENA_LIMIT
      const hitPillar=this.solids.some(pl=>Math.hypot(pr.mesh.position.x-pl.x,pr.mesh.position.z-pl.z)<pl.r+.22)
      const hitCover=coverUp && this.hazards.some(h=>Math.hypot((pr.mesh.position.x-h.x)/(h.rx+.18),(pr.mesh.position.z-h.z)/(h.rz+.18))<1)
      if(hitCover){
        this.spawnShockwave({x:pr.mesh.position.x,z:pr.mesh.position.z},0xffd470,.85,.18)
      }
      let hitUnit=false
      if(pr.reflected){
        if(this.waves.bossActive && !this.bossShielded && this.bossReviving<=0 && this.bossHp>0 && Math.hypot(pr.mesh.position.x-b.position.x,pr.mesh.position.z-b.position.z)<1.35){
          const dealt=this.applyBossDamage(pr.damage)
          if(dealt>0)this.reportHit(b,dealt,true,'PARRY!')
          this.emitFx('parry',b.position,this.dir,0)
          this.flashTarget(b,0x7eeeff,.09)
          sfx.parry()
          this.flash=.18
          this.bossSquash=.24
          hitUnit=true
        }
        if(this.tutorial && !this.tutorial.finished && Math.hypot(pr.mesh.position.x-this.tutorial.mirror.position.x,pr.mesh.position.z-this.tutorial.mirror.position.z)<1.35){
          this.reportHit(this.tutorial.mirror,pr.damage,true,'PARRY!')
          this.emitFx('parry',this.tutorial.mirror.position,this.dir,0)
          this.flashTarget(this.tutorial.mirror,0x7eeeff,.09)
          sfx.parry()
          hitUnit=true
        }
        for(const e of this.enemies){
          if(!e.alive)continue
          if(Math.hypot(pr.mesh.position.x-e.position.x,pr.mesh.position.z-e.position.z)<e.radius+.35){
            const res=e.takeDamage(pr.damage,this.dir,9.0,{armorDmg:18,isHeavy:true})
            this.reportHit(e,res.dealt,true,'PARRY!')
            this.emitFx('parry',e.position,this.dir,0)
            this.flashTarget(e.mesh,0x7eeeff,.09)
            sfx.parry()
            hitUnit=true
            break
          }
        }
      }else{
        hitUnit=Math.hypot(pr.mesh.position.x-p.position.x,pr.mesh.position.z-p.position.z)<.62
        if(hitUnit)this.damagePlayer(pr.damage,pr.mesh.position)
      }
      if(pr.life<=0 || hitWall || hitPillar || hitCover || hitUnit){
        pr.mesh.removeFromParent()
        if(pr.shadow)pr.shadow.removeFromParent()
        this.projectiles.splice(i,1)
      }
    }

    if(!this.waves.bossActive || !this.bossHp){
      this.pactActive=false
      this.clearArenaEffects()
      b.scale.setScalar(this.bossBaseScale)
      return
    }

    if(this.pactAura.visible){
      this.pactAura.rotation.z+=dt*2.4
      this.pactAuraMat.opacity=.5+.32*Math.sin(this.pactWaveTimer*5)
    }

    this.bossSquash=Math.max(0,this.bossSquash-dt*2.8)
    const bs=this.bossBaseScale
    b.scale.set(bs*(1+.18*this.bossSquash),bs*(1-.22*this.bossSquash),bs*(1+.18*this.bossSquash))

    if(this.bossReviving>0){
      this.bossReviving=Math.max(0,this.bossReviving-dt)
      const prog=1-this.bossReviving/2.0
      this.revivePillar.rotation.y+=dt*4.5
      this.revivePillar.scale.set(1.35-.6*prog,1,1.35-.6*prog)
      this.reviveMat.opacity=.4+.55*Math.sin(prog*Math.PI)
      b.rotation.z=Math.sin(prog*Math.PI)*.85
      b.userData.animate?.(dt,'defeat',.4*Math.sin(prog*Math.PI),true)

      if(this.bossReviving===0){
        this.revivePillar.visible=false
        b.rotation.z=0
        this.bossHp=this.cfg.hp
        this.pactActive=true
        this.pactWaveTimer=.6
        this.phase='chase'
        this.barrageTimer=.35
        this.corruptBossAppearance()
        for(const h of this.hazards){
          this.spawnShockwave({x:h.x,z:h.z},0xff2a1f,Math.max(h.rx,h.rz)*1.6,.48)
        }
        this.spawnShockwave(b.position,0xff2a1f,10.5,.62)
        this.emitFx('detonate',b.position,this.dir,0)
        this.shake=Math.max(this.shake,.58)
        sfx.bossSlam()
        this.reportHit(b,this.bossHp,true,'FULL HP · ABYSSAL PACT!')
      }
      return
    }

    if(this.pactActive && !this.bossShielded){
      this.pactWaveTimer-=dt
      const aliveCount=this.enemies.filter(e=>e.alive).length+this.waves.spawning.length
      if(this.pactWaveTimer<=0 && aliveCount<3){
        this.pactWaveTimer=9.5
        this.spawnPactReinforcements()
      }
    }

    if(this.bossShielded){
      const realm=this.cfg.wardenModels??'hell'
      this.barrierDome.rotation.y+=dt*1.5
      face(b,delta.subVectors(p.position,b.position))
      b.userData.animate?.(dt,'idle',0,true)

      this.mortarTimer-=dt
      if(this.mortarTimer<=0){
        this.mortarTimer=this.wavesTriggered>=2?2.1:3.0
        this.spawnBossMeteor(p.position,realm)
        if(this.wavesTriggered>=2){
          const lead=p.position.clone().add(new T.Vector3((Math.random()-.5)*6,0,(Math.random()-.5)*6))
          this.spawnBossMeteor(lead,realm)
        }
      }

      this.altarVolleyTimer-=dt
      if(this.altarVolleyTimer<=0){
        this.altarVolleyTimer=this.wavesTriggered>=2?2.6:3.6
        const count=this.wavesTriggered>=2?10:7
        const baseAng=Math.atan2(p.position.z-b.position.z,p.position.x-b.position.x)
        for(let i=0;i<count;i++){
          const ang=baseAng+((i/(count-1))-.5)*1.35
          const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
          this.spawnProjectile(b.position.x+d.x*1.5,1.1,b.position.z+d.z*1.5,d,9.5,14,realm,false,true)
        }
      }
      return
    }

    this.bossVel.x=T.MathUtils.damp(this.bossVel.x,0,12,dt)
    this.bossVel.z=T.MathUtils.damp(this.bossVel.z,0,12,dt)
    b.position.addScaledVector(this.bossVel,dt)
    resolveArena(b.position,.85,this.solids,this.activeHazards)

    this.flash=Math.max(0,this.flash-dt);b.rotation.z=this.flash*.9
    const animateBoss=b.userData.animate
    const diff=delta.subVectors(p.position,b.position),distance=diff.length()
    const realm=this.cfg.wardenModels??'hell'
    const realmMult=realm==='heaven'?(this.bossRevived?1.45:1.28):realm==='earth'?1.14:1.0
    const phaseCadence=realmMult*(this.bossPhase===3?1.25:this.bossPhase===2?1.12:1.0)

    if(this.phase==='boss_dash'){
      this.time-=dt
      this.bossTrailTimer-=dt
      const dashSpd=realm==='heaven'?18.5:realm==='earth'?16.5:15.5
      b.position.addScaledVector(this.bossDashDir,dt*dashSpd)
      resolveArena(b.position,.85,this.solids,this.activeHazards)
      if(this.bossTrailTimer<=0){
        this.bossTrailTimer=.14
        const trailColor=this.pactActive?0xff2a1f:realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff5a1f
        this.spawnShockwave(b.position,trailColor,2.2,.32)
      }
      animateBoss?.(dt,'special_thrust',.7,true)
      if(this.time<=0 || b.position.distanceTo(p.position)<2.8){
        this.key=this.cfg.attacks[this.cycle++%this.cfg.attacks.length]
        this.phase='wind';this.time=attacks[this.key].wind/phaseCadence
        const m=this.markers[this.key];m.position.copy(b.position);m.position.y=.025
        m.rotation.y=b.rotation.y;m.visible=true;m.scale.setScalar(1)
      }
      return
    }

    if(this.phase==='chase'){
      face(b,diff)
      animateBoss?.(dt,distance>2.9?'warden_walk':'idle',0,true)

      if(realm!=='heaven'){
        this.signatureTimer-=dt*phaseCadence
        if(this.signatureTimer<=0 && distance>4.2 && distance<18){
          this.signatureTimer=6.5
          if(realm==='hell'){
            this.key='signature'
            this.phase='wind'
            this.time=attacks.signature.wind
            this.chainDir.copy(diff).setY(0).normalize()
            this.chainMesh.position.set(b.position.x,.06,b.position.z)
            face(this.chainMesh,this.chainDir)
            this.chainMesh.scale.set(1,1,16)
            this.chainMesh.visible=true
            sfx.bossWarn()
            return
          }else if(realm==='earth'){
            this.spawnBrambleCage(p.position)
            this.spawnShockwave(b.position,0x8ce86b,4.2,.35)
            sfx.bossWarn()
            this.reportHit(b,0,true,'BRAMBLE CAGE!')
          }
        }
      }

      this.barrageTimer-=dt*phaseCadence
      if(this.barrageTimer<=0){
        this.key='barrage'
        this.phase='wind'
        this.time=attacks.barrage.wind
        this.barrageElapsed=0
        this.barragePattern=(this.barragePattern+1)%4
        this.barrageTimer=Math.max(3.6,5.8-this.bossPhase*.65)
        const m=this.markers.barrage
        m.position.copy(b.position);m.position.y=.025
        m.visible=true;m.scale.setScalar(.25)
        sfx.bossWarn()
        return
      }

      this.bossDashTimer-=dt*phaseCadence
      if(this.bossDashTimer<=0 && distance>5.5){
        this.bossDashTimer=Math.max(2.6,4.6-this.bossPhase*.5)
        if(realm==='earth'){
          const side=Math.random()<.5?1:-1
          const perp=new T.Vector3(-diff.z*side,0,diff.x*side).normalize()
          b.position.addScaledVector(perp,6.5)
          resolveArena(b.position,.85,this.solids,this.activeHazards)
          this.spawnShockwave(b.position,0x8ce86b,3.6,.35)
          face(b,new T.Vector3().subVectors(p.position,b.position))
        }else{
          this.phase='boss_dash'
          this.time=.46
          this.bossTrailTimer=0
          this.bossDashDir.copy(diff).setY(0).normalize()
          face(b,this.bossDashDir)
          sfx.dash()
          return
        }
      }

      if(distance>2.9){
        b.position.addScaledVector(diff.normalize(),dt*this.cfg.chaseSpeed*phaseCadence*this.elements.speed(b))
        resolveArena(b.position,.85,this.solids,this.activeHazards)
      }else{
        this.key=this.cfg.attacks[this.cycle++%this.cfg.attacks.length]
        this.phase='wind';this.time=attacks[this.key].wind/phaseCadence
        const m=this.markers[this.key];m.position.copy(b.position);m.position.y=.025
        m.rotation.y=b.rotation.y;m.visible=true;m.scale.setScalar(1)
      }
      return
    }

    this.time-=dt
    const a=attacks[this.key],m=this.markers[this.key]
    if(this.phase==='wind'){
      m.position.copy(b.position);m.position.y=.025
      if(!animateBoss)b.userData.weapon.rotation.x=.85
      m.material.opacity=.32+.18*Math.sin(this.time*17)
      if(this.key==='signature'){
        this.chainMat.opacity=.4+.45*Math.sin(this.time*22)
      }
      if(this.time<=0){
        this.phase='impact'
        this.time=this.key==='barrage'?(4.2+this.bossPhase*.55):.24
        this.barragePulse=0
        if(!animateBoss)b.userData.weapon.rotation.x=-1.5

        if(this.key==='signature'){
          this.chainMesh.visible=false
          sfx.bossSlam()
          const toPlayer=new T.Vector3().subVectors(p.position,b.position).setY(0)
          const along=toPlayer.dot(this.chainDir)
          const perpDist=Math.abs(toPlayer.x*this.chainDir.z-toPlayer.z*this.chainDir.x)
          if(along>0 && along<16.5 && perpDist<1.45 && !this.isDashInvincible){
            p.position.copy(b.position).addScaledVector(this.chainDir,2.4)
            resolveArena(p.position,.45,this.solids,this.activeHazards)
            this.damagePlayer(15,b.position)
            this.reportHit(p,15,true,'CHAIN HOOK!')
          }
          this.spawnShockwave(b.position,0xff451c,7.2,.45)
          const dAfter=p.position.distanceTo(b.position)
          if(dAfter>3.8 && dAfter<7.2 && !this.immune && !this.isDashInvincible){
            this.damagePlayer(16,b.position)
          }
        }else if(this.key!=='barrage'){
          if(this.key==='slam')sfx.bossSlam()
          else sfx.slash(true)
          if(!this.immune && !this.isDashInvincible && distance<a.radius && (a.arc>=6 || diff.normalize().dot(facing(b))>Math.cos(a.arc/2))){
            this.damagePlayer(this.cfg.damage,b.position)
          }
          if(this.key==='slam'){
            const ringColor=this.pactActive?0xff2a1f:realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff6a2a
            this.spawnShockwave(b.position,ringColor,5.2+this.bossPhase*.8,.44)
          }
        }
      }
    }else if(this.phase==='impact'){
      if(this.key==='barrage'){
        this.barrageElapsed+=dt
        face(b,diff)
        this.barragePulse-=dt
        const pulseRate=Math.max(.16,.30/phaseCadence)
        if(this.barragePulse<=0){
          this.barragePulse=pulseRate
          this.fireBossBulletPattern()
        }
      }else{
        m.scale.setScalar(1+(.24-this.time)*.6)
      }
      if(this.time<=0){
        m.visible=false
        this.phase='recover'
        this.time=a.recovery/phaseCadence
      }
    }else if(this.time<=0){
      this.phase='chase'
      b.userData.weapon.rotation.x=0
    }

    if(animateBoss){
      if(this.phase==='boss_dash'){
        animateBoss(dt,'special_thrust',.7,true)
      }else if(this.key==='barrage'){
        if(this.phase==='wind')animateBoss(dt,'charge_3',1-this.time/a.wind,true)
        else if(this.phase==='impact')animateBoss(dt,'warden_slam',.52+.12*Math.sin(this.barrageElapsed*10),true)
        else animateBoss(dt,'warden_slam',.65+.35*(1-this.time/a.recovery),true)
      }else{
        const motion=this.key==='slam'||this.key==='signature'?'warden_slam':'warden_swing'
        if(this.phase==='wind')animateBoss(dt,motion,.48*(1-this.time/a.wind),true)
        else if(this.phase==='impact')animateBoss(dt,motion,.48+.28*(1-this.time/.24),true)
        else if(this.phase==='recover')animateBoss(dt,motion,.76+.24*(1-this.time/a.recovery),true)
        else animateBoss(dt,'idle',0,true)
      }
    }
  }

  dispose(){
    window.removeEventListener('keydown',this._onDebugKey)
    this.updateMaterialFlashes(10)
    this.dashGlimmer.removeFromParent()
    this.dashGlimmer.geometry.dispose()
    this.dashGlimmerMat.dispose()
    this.dashRing.removeFromParent()
    this.dashRing.geometry.dispose()
    this.dashRingMat.dispose()
    this.restoreBossAppearance()
    this.elements.dispose()
    this.waves.dispose()
    this.clearArenaEffects()
    this.barrierDome.removeFromParent()
    this.barrierDome.geometry.dispose()
    this.barrierMat.dispose()
    this.chainMesh.removeFromParent()
    this.chainMat.dispose()
    this.revivePillar.removeFromParent()
    this.reviveMat.dispose()
    this.pactAura.geometry.dispose()
    this.pactAuraMat.dispose()
    for(const e of this.enemies)e.dispose()
    for(const m of Object.values(this.markers)){m.removeFromParent();m.geometry.dispose();m.material.dispose()}
  }
}

export default Combat

function diffCheck(targetPos,playerPos,dir,range,arc,onHit){
  delta.subVectors(targetPos,playerPos).setY(0)
  const d=delta.length()
  if(d<range && (d<.001 || delta.divideScalar(d).dot(dir)>arc))onHit()
}