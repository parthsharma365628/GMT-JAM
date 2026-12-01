import * as T from 'three'
import {actor} from './world.js'
import {animateCharacter} from './character.js'
import {replaceWeaponModel} from './weapon-models.js'

const STEPS=[
  {
    id:'light',
    title:'I · LIGHT SLASHES',
    prompt:'Tap Left Click twice to strike your reflection.',
    keys:'TAP LMB (×2)',
    goal:2
  },
  {
    id:'heavy',
    title:'II · CHARGED HEAVY STRIKE',
    prompt:'Hold Left Click until your blade glows, then release to break your reflection\'s guard.',
    keys:'HOLD LMB',
    goal:1
  },
  {
    id:'special',
    title:'III · WEAPON SPECIAL',
    prompt:'Press Right Click to unleash your Weapon Special.',
    keys:'RMB',
    goal:1
  },
  {
    id:'dash',
    title:'IV · SANDEVISTAN PHASE-DASH',
    prompt:'Hold Space (>0.15s) to phase-dash cleanly through the incoming wave.',
    keys:'HOLD SPACE + WASD',
    goal:1
  },
  {
    id:'parry',
    title:'V · DEFLECT ORB',
    prompt:'Swing your sword (LMB or RMB) right as the glowing orb reaches you to deflect it back!',
    keys:'SWING ON ORB (LMB / RMB)',
    goal:1
  },
  {
    id:'potion',
    title:'VI · CRIMSON DRAUGHT',
    prompt:'Your reflection landed a blow. Press R (or F) to drink a potion and restore hearts.',
    keys:'PRESS R',
    goal:1
  },
  {
    id:'weapon',
    title:'VII · WEAPON WHEEL & EMPOWERED DRAW',
    prompt:'Hold Q (or press 2) to equip Cinder Greatsword, then land 1 Empowered strike!',
    keys:'HOLD Q / 2 → LMB',
    goal:1
  }
]

const mirrorGuardMat=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.38,wireframe:true,depthWrite:false})
const mirrorGuardGeo=new T.SphereGeometry(1.25,16,12)
const orbHaloGeo=new T.RingGeometry(.34,.52,20).rotateX(-Math.PI/2)
const orbHaloMat=new T.MeshBasicMaterial({color:0xffe46b,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false})
const toPlayer=new T.Vector3()

export class MirrorTutorial{
  constructor(room,player,combat,{onGrantTempWeapon,onComplete}){
    this.room=room
    this.player=player
    this.combat=combat
    this.onGrantTempWeapon=onGrantTempWeapon
    this.onComplete=onComplete

    this.stepIndex=0
    this.count=0
    this.actionTimer=1.2
    this.flash=0
    this.animTime=0
    this.animAction='idle'
    this.swappedWeapon=false
    this.finished=false
    this.finishTimer=0

    this.mirror=actor(room)
    this.mirror.position.set(0,0,-5.5)
    replaceWeaponModel(this.mirror.userData.weapon,'ember')
    this.animateMirror=animateCharacter(this.mirror,{
      materialFor:src=>{
        const m=src.clone()
        if(m.color)m.color.setHex(0x040406)
        if(m.emissive){
          m.emissive.setHex(0xffffff)
          m.emissiveIntensity=.28
        }
        return m
      }
    })

    this.guardDome=new T.Mesh(mirrorGuardGeo,mirrorGuardMat)
    this.guardDome.position.y=1.0
    this.guardDome.visible=false
    this.mirror.add(this.guardDome)

    this.enterStep(0)
  }

  get step(){return STEPS[this.stepIndex]??STEPS[STEPS.length-1]}
  get progressText(){return `${Math.min(this.count,this.step.goal)} / ${this.step.goal}`}

  enterStep(idx){
    this.stepIndex=idx
    this.count=0
    this.actionTimer=.65
    this.guardDome.visible=this.step.id==='heavy'

    if(this.step.id==='parry'){
      // Clear any leftover projectiles so the deflect orb spawns cleanly right away
      for(const pr of this.combat.projectiles){
        pr.mesh.removeFromParent()
        if(pr.shadow)pr.shadow.removeFromParent()
      }
      this.combat.projectiles.length=0
      // Give the player a bit of breathing room so the orb has a clear flight path
      if(this.mirror.position.distanceTo(this.player.position)<5.2){
        this.mirror.position.set(0,0,-6.5)
        this.player.position.set(0,0,3.5)
      }
    }else if(this.step.id==='potion'){
      this.combat.hp=Math.max(1,this.combat.maxHp-1)
      this.combat.emitFx('hurt',this.player.position,new T.Vector3(0,0,1),0)
      this.combat.reportHit(this.player,10,true,'GUARD BREAK!')
    }else if(this.step.id==='weapon'){
      this.swappedWeapon=false
      this.onGrantTempWeapon?.()
    }
  }

  advanceProgress(amount=1){
    if(this.finished)return
    this.count+=amount
    this.flash=.22
    this.combat.spawnShockwave(this.mirror.position,0xffffff,2.6,.28)
    if(this.count>=this.step.goal){
      if(this.stepIndex+1<STEPS.length){
        this.enterStep(this.stepIndex+1)
      }else{
        this.finished=true
        this.finishTimer=.85
        this.guardDome.visible=false
        this.combat.clearArenaEffects()
        this.combat.spawnShockwave(this.mirror.position,0xffffff,6.5,.55)
        this.combat.reportHit(this.mirror,0,true,'AWAKENED!')
      }
    }
  }

  onPlayerHitMirror(move,isHeavy,wasEmpowered){
    if(this.finished)return
    this.flash=.2
    this.animAction='defeat'
    this.animTime=.28
    const id=this.step.id
    if(id==='light' && move!==this.combat.special){
      this.advanceProgress(1)
    }else if(id==='heavy' && isHeavy && move!==this.combat.special){
      this.guardDome.visible=false
      this.advanceProgress(1)
    }else if(id==='special' && move===this.combat.special){
      this.advanceProgress(1)
    }else if(id==='weapon' && this.swappedWeapon && wasEmpowered){
      this.advanceProgress(1)
    }
  }

  onParrySuccess(){
    if(this.step.id==='parry' && !this.finished){
      this.advanceProgress(1)
    }
  }

  onPotionUsed(){
    if(this.step.id==='potion')this.advanceProgress(1)
  }

  onWeaponSwitched(){
    if(this.step.id==='weapon'){
      this.swappedWeapon=true
    }
  }

  update(dt){
    if(this.finished){
      this.finishTimer-=dt
      this.mirror.scale.setScalar(Math.max(.01,this.finishTimer/.85))
      this.animateMirror(.016,'defeat',.5,true)
      if(this.finishTimer<=0){
        this.onComplete?.()
      }
      return
    }

    const p=this.player.position
    const m=this.mirror.position
    toPlayer.subVectors(p,m).setY(0)
    const dist=toPlayer.length()
    if(dist>.01)this.mirror.rotation.y=Math.atan2(-toPlayer.x,-toPlayer.z)

    const minRange=this.step.id==='parry'?5.5:3.0
    const maxRange=this.step.id==='parry'?8.5:6.5
    if(dist>maxRange){
      m.addScaledVector(toPlayer.normalize(),dt*3.4)
    }else if(dist<minRange){
      m.addScaledVector(toPlayer.normalize(),-dt*3.4)
    }

    this.flash=Math.max(0,this.flash-dt)
    this.mirror.rotation.z=this.flash*.8
    if(this.guardDome.visible)this.guardDome.rotation.y+=dt*2.2

    const id=this.step.id
    if(id==='dash'){
      this.actionTimer-=dt
      if(this.actionTimer<=0){
        this.actionTimer=2.4
        this.animAction='special_spin'
        this.animTime=.48
        const dir=toPlayer.clone().normalize()
        for(const spread of [-.32,-.16,0,.16,.32]){
          const d=dir.clone().applyAxisAngle(new T.Vector3(0,1,0),spread)
          this.combat.spawnProjectile(m.x+d.x*1.1,1.0,m.z+d.z*1.1,d,8.5,10,'heaven',false,true)
        }
      }
      if(this.combat.isDashInvincible && this.combat.projectiles.some(pr=>Math.hypot(pr.mesh.position.x-p.x,pr.mesh.position.z-p.z)<2.3)){
        this.advanceProgress(1)
      }
    }else if(id==='parry'){
      this.actionTimer-=dt
      const hasIncomingOrb=this.combat.projectiles.some(pr=>!pr.reflected)
      if(this.actionTimer<=0 && !hasIncomingOrb){
        this.actionTimer=.85
        this.animAction='attack_3'
        this.animTime=.42
        const dir=toPlayer.clone().normalize()
        this.combat.spawnProjectile(m.x+dir.x*1.3,1.05,m.z+dir.z*1.3,dir,6.2,10,'heaven',true,false)
        const latest=this.combat.projectiles.at(-1)
        if(latest){
          const halo=new T.Mesh(orbHaloGeo,orbHaloMat)
          latest.mesh.add(halo)
        }
      }
    }

    if(this.animTime>0){
      this.animTime=Math.max(0,this.animTime-dt)
      this.animateMirror(dt,this.animAction,.5,true)
    }else{
      this.animateMirror(dt,'idle',0,true)
    }
  }

  dispose(){
    this.mirror.traverse(node=>{if(node.isSkinnedMesh)node.skeleton.dispose()})
    this.mirror.removeFromParent()
  }
}