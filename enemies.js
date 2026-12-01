import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {box,sword} from './world.js'
import {animateWarden} from './warden-models.js'
import {replaceWeaponModel} from './weapon-models.js'

const loader=new GLTFLoader()
const modelCache=new Map()
const markerGeoCache=new Map()
const markerMat=new T.MeshBasicMaterial({color:0xff7b36,transparent:true,opacity:.38,depthWrite:false})
const parryMarkerMat=new T.MeshBasicMaterial({color:0x6ef3ff,transparent:true,opacity:.45,depthWrite:false})

const armorShellGeo=new T.CylinderGeometry(.92,1.02,1.95,12,1,true).translate(0,1.0,0)
const obsidianMat=new T.MeshBasicMaterial({color:0xff8c3a,transparent:true,opacity:.26,side:T.DoubleSide,depthWrite:false})
const radiantMat=new T.MeshBasicMaterial({color:0x78e8ff,transparent:true,opacity:.28,side:T.DoubleSide,depthWrite:false})
const parryDomeGeo=new T.SphereGeometry(1.22,16,12)
const parryDomeMat=new T.MeshBasicMaterial({color:0x6ef3ff,transparent:true,opacity:.42,wireframe:true,depthWrite:false})
const hazardRingGeo=new T.RingGeometry(.22,1.75,24).rotateX(-Math.PI/2)

const hpBgGeo=new T.PlaneGeometry(1.3,.14)
const hpFillGeo=new T.PlaneGeometry(1.24,.09)
const hpBgMat=new T.MeshBasicMaterial({color:0x120608,side:T.DoubleSide,depthWrite:false})

const forward=new T.Vector3(), diff=new T.Vector3(), flankTarget=new T.Vector3(), upAxis=new T.Vector3(0,1,0)
const spellDirection=new T.Vector3()
const spellGlowGeometry=new T.IcosahedronGeometry(.14,1)
const spellGlowMaterials={
  hell:new T.MeshBasicMaterial({color:0xff713d}),
  earth:new T.MeshBasicMaterial({color:0xb0fb91}),
  heaven:new T.MeshBasicMaterial({color:0x9debff})
}
const wardenWeapons={
  hell:{sword:'warden',staff:'hellStaff'},
  earth:{sword:'earthSword',staff:'earthStaff'},
  heaven:{sword:'heavenSword',staff:'heavenStaff'}
}

function face(model,dir){model.rotation.y=Math.atan2(-dir.x,-dir.z)}
function facing(model){return forward.set(-Math.sin(model.rotation.y),0,-Math.cos(model.rotation.y))}

function getMarkerGeo(radius,arc){
  const key=`${radius}:${arc.toFixed(2)}`
  if(!markerGeoCache.has(key)){
    const geo=new T.CircleGeometry(radius,32,Math.PI/2-arc/2,arc)
    geo.rotateX(-Math.PI/2)
    markerGeoCache.set(key,geo)
  }
  return markerGeoCache.get(key)
}

function attachModel(root,modelUrl,targetHeight,buildFallback){
  const fallback=buildFallback(root)
  if(!modelUrl)return
  if(!modelCache.has(modelUrl)){
    modelCache.set(modelUrl,loader.loadAsync(modelUrl).then(({scene})=>{
      scene.updateMatrixWorld(true)
      const bounds=new T.Box3().setFromObject(scene,true)
      const h=Math.max(.01,bounds.max.y-bounds.min.y)
      const center=bounds.getCenter(new T.Vector3())
      const wrapper=new T.Group()
      const clone=scene.clone(true)
      clone.position.set(-center.x,-bounds.min.y,-center.z)
      wrapper.add(clone)
      wrapper.scale.setScalar(targetHeight/h)
      return wrapper
    }))
  }
  modelCache.get(modelUrl).then(template=>{
    if(!root.parent)return
    fallback.removeFromParent()
    root.add(template.clone(true))
  }).catch(err=>console.warn('Using blocky fallback for enemy model:',err))
}

function buildRusherMesh(parent){
  const g=new T.Group();parent.add(g)
  box(g,0,.65,0,.65,.95,.45,0x8f2d2d)
  box(g,0,1.32,0,.46,.44,.44,0x2a1d24)
  box(g,0,1.31,-.23,.34,.09,.05,0xff9429)
  for(const s of [-1,1]){
    box(g,s*.2,.14,0,.22,.28,.3,0x1f1820)
    box(g,s*.38,.95,0,.24,.26,.36,0xb84739)
  }
  g.userData.weapon=sword(g,.46,.65,-.18)
  g.userData.weapon.scale.setScalar(.72)
  return g
}

function buildShooterMesh(parent){
  const g=new T.Group();parent.add(g)
  box(g,0,.78,0,.7,1.25,.55,0x4c295c)
  box(g,0,1.62,0,.48,.48,.48,0x251a2e)
  box(g,0,1.60,-.25,.34,.09,.05,0xd45bff)
  for(const s of [-1,1]){
    box(g,s*.44,1.15,0,.26,.28,.4,0x6d3b7d)
  }
  const staff=new T.Group();staff.position.set(.52,.9,-.2);g.add(staff)
  box(staff,0,0,0,.1,1.4,.1,0x59372c)
  box(staff,0,.8,0,.28,.28,.28,0xff66cc)
  g.userData.weapon=staff
  return g
}

function buildBruteMesh(parent){
  const g=new T.Group();parent.add(g)
  box(g,0,.95,0,1.15,1.45,.8,0x5c2722)
  box(g,0,1.92,0,.68,.62,.64,0x231d26)
  box(g,0,1.90,-.33,.5,.12,.06,0xff451c)
  for(const s of [-1,1]){
    box(g,s*.34,.22,0,.42,.44,.5,0x29212b)
    box(g,s*.68,1.4,0,.48,.45,.68,0x944834)
  }
  g.userData.weapon=sword(g,.78,.95,-.25)
  g.userData.weapon.scale.setScalar(1.25)
  return g
}

export const ENEMY_TYPES={
  rusher:{
    name:'Ashen Stalker',modelUrl:null,height:1.55,
    hp:34,armor:0,speed:4.8,radius:.5,kbResist:1.0,
    attackRange:2.1,hitRadius:2.5,arc:Math.PI*.74,
    wind:.48,recovery:.78,damage:10,
    build:buildRusherMesh
  },
  shooter:{
    name:'Cinder Acolyte',modelUrl:null,height:1.85,
    hp:36,armor:0,speed:2.9,radius:.55,kbResist:.9,
    preferredMin:8.5,preferredMax:14.5,
    wind:.78,recovery:1.25,damage:12,projSpeed:12.5,
    build:buildShooterMesh
  },
  brute:{
    name:'Magma Guard',modelUrl:null,height:2.2,
    hp:68,armor:48,speed:2.6,radius:.75,kbResist:.45,
    attackRange:2.7,hitRadius:3.2,arc:Math.PI*.88,
    wind:.80,recovery:1.20,damage:16,
    build:buildBruteMesh
  }
}

const FLANK_ANGLES=[0, Math.PI*.28, -Math.PI*.28, Math.PI*.58, -Math.PI*.58, Math.PI*.85, -Math.PI*.85, Math.PI]

export class Enemy{
  constructor(root,typeKey,pos,wardenModel='hell',variant=0,slotIndex=0){
    const spec=ENEMY_TYPES[typeKey]??ENEMY_TYPES.rusher
    this.root=root
    this.spec=spec
    this.type=typeKey
    this.realm=wardenModel||'hell'
    this.slotAngle=FLANK_ANGLES[slotIndex%FLANK_ANGLES.length]

    const realmHpScale=this.realm==='heaven'?1.18:this.realm==='earth'?1.08:1.0
    this.hp=Math.round(spec.hp*realmHpScale)
    this.maxHp=this.hp
    this.armor=spec.armor?Math.round(spec.armor*realmHpScale):0
    this.maxArmor=this.armor
    this.armorRegenDelay=0

    this.radius=spec.radius
    this.phase='chase'
    this.time=0
    this.windDur=spec.wind
    this.flash=0
    this.flinchTime=0
    this.deathTime=0
    this.abilityCd=1.8+Math.random()*1.4
    this.parryTime=0
    this.comboCount=0
    this.slashIndex=0
    this.pounceTime=0
    this.burstLeft=0
    this.burstTimer=0
    this.chargeDir=new T.Vector3()
    this.vel=new T.Vector3()
    this.floorHazards=[]

    this.mesh=new T.Group()
    this.mesh.position.set(pos.x,0,pos.z)
    root.add(this.mesh)

    if(this.maxArmor>0){
      this.armorShell=new T.Mesh(armorShellGeo,this.realm==='heaven'?radiantMat:obsidianMat)
      this.mesh.add(this.armorShell)
    }

    if(wardenModel){
      const weapon=spec.build(this.mesh).userData.weapon
      const models=wardenWeapons[wardenModel]
      if(typeKey==='shooter')replaceWeaponModel(weapon,models.staff)
      else replaceWeaponModel(weapon,models.sword,.85)
      this.mesh.userData.weapon=weapon
      this.animate=animateWarden(wardenModel,this.mesh,spec.height,typeKey,variant)
      this.castTip=weapon.getObjectByName('spell-origin')
      if(this.castTip){
        this.magicSchool=wardenModel
        this.castGlow=new T.Mesh(spellGlowGeometry,spellGlowMaterials[wardenModel])
        this.castGlow.visible=false
        this.castTip.add(this.castGlow)
      }
    }else attachModel(this.mesh,spec.modelUrl,spec.height,spec.build)
    this.weaponScale=this.animate?this.weapon.scale.x:1

    if(spec.hitRadius){
      this.marker=new T.Mesh(getMarkerGeo(spec.hitRadius,spec.arc),markerMat)
      this.marker.visible=false
      root.add(this.marker)
    }

    this.barGroup=new T.Group()
    this.barGroup.position.y=spec.height+.38
    this.barGroup.rotation.set(-.55,Math.PI/4,0)
    this.barGroup.visible=false
    this.mesh.add(this.barGroup)

    const hpBg=new T.Mesh(hpBgGeo,hpBgMat)
    this.barGroup.add(hpBg)
    this.hpMat=new T.MeshBasicMaterial({color:0xff4757,side:T.DoubleSide,depthWrite:false})
    this.hpFill=new T.Mesh(hpFillGeo,this.hpMat)
    this.hpFill.position.z=.005
    this.barGroup.add(this.hpFill)

    if(this.maxArmor>0){
      this.barGroup.visible=true
      const armBg=new T.Mesh(hpBgGeo,hpBgMat)
      armBg.position.y=.16
      this.barGroup.add(armBg)
      this.armMat=new T.MeshBasicMaterial({color:this.realm==='heaven'?0x6ef3ff:0xffa502,side:T.DoubleSide,depthWrite:false})
      this.armFill=new T.Mesh(hpFillGeo,this.armMat)
      this.armFill.position.set(0,.16,.005)
      this.barGroup.add(this.armFill)
    }
  }

  get position(){return this.mesh.position}
  get alive(){return this.hp>0}
  get armored(){return this.armor>0}
  get weapon(){return this.mesh.userData.weapon??this.mesh.children[0]?.userData?.weapon}

  updateBars(){
    if(!this.barGroup)return
    if(this.hp<this.maxHp || this.armor>0)this.barGroup.visible=true
    const hpRatio=Math.max(0,this.hp/this.maxHp)
    this.hpFill.scale.x=Math.max(.001,hpRatio)
    this.hpFill.position.x=(hpRatio-1)*.62
    if(this.armFill){
      const armRatio=Math.max(0,this.armor/this.maxArmor)
      this.armFill.scale.x=Math.max(.001,armRatio)
      this.armFill.position.x=(armRatio-1)*.62
      this.armFill.visible=this.armor>0
    }
  }

  takeDamage(dmg,dir,kb,{armorDmg=0,isHeavy=false}={}){
    if(!this.alive)return {dealt:0,armorBroke:false,parried:false}

    if(this.parryTime>0){
      const facingDot=-facing(this.mesh).dot(dir)
      if(facingDot>-.15){
        this.vel.copy(dir).multiplyScalar(4.5)
        return {dealt:0,armorBroke:false,parried:true}
      }
    }

    let dealt=dmg
    let armorBroke=false
    this.armorRegenDelay=4.0

    if(this.armor>0){
      if(!isHeavy)dealt=Math.max(1,Math.round(dmg*.45))
      this.armor=Math.max(0,this.armor-Math.max(1,armorDmg))
      if(this.armorShell){
        this.armorShell.visible=true
        const ratio=this.armor/this.maxArmor
        this.armorShell.scale.setScalar(.85+.15*ratio)
      }
      if(this.armor===0){
        armorBroke=true
        dealt+=16
        if(this.armorShell)this.armorShell.visible=false
      }
    }

    this.hp=Math.max(0,this.hp-dealt)
    this.flash=.18
    this.flinchTime=.22
    this.parryTime=0
    this.burstLeft=0
    if(this.parryDome)this.parryDome.visible=false
    this.updateBars()

    const kbScale=this.armored && !isHeavy?.35:1.0
    this.vel.copy(dir).multiplyScalar(kb*this.spec.kbResist*kbScale)
    if(this.marker)this.marker.visible=false
    const w=this.weapon
    if(w){w.rotation.x=0;w.scale.setScalar(this.weaponScale)}
    if(this.castGlow)this.castGlow.visible=false

    if(this.hp===0){
      this.deathTime=.4
      this.vel.multiplyScalar(.45)
      if(this.armorShell)this.armorShell.visible=false
      if(this.barGroup)this.barGroup.visible=false
      if(this.realm==='hell'){
        this.spawnFloorHazard(this.mesh.position,0xff5a1f,1.35,.55,10)
      }
      return {dealt,armorBroke,parried:false}
    }
    if(armorBroke || (this.phase==='wind' && (!this.armored || isHeavy))){
      this.phase='recover'
      this.time=armorBroke?.80:.45
    }
    return {dealt,armorBroke,parried:false}
  }

  update(dt,player,combat){
    const pos=this.mesh.position
    this.vel.x=T.MathUtils.damp(this.vel.x,0,12,dt)
    this.vel.z=T.MathUtils.damp(this.vel.z,0,12,dt)
    pos.addScaledVector(this.vel,dt)

    this.updateFloorHazards(dt,player,combat)

    if(!this.alive){
      if(this.marker)this.marker.visible=false
      this.deathTime=Math.max(0,this.deathTime-dt)
      const t=1-this.deathTime/.4
      const ease=t*t
      this.mesh.rotation.x=Math.min(1.35,ease*1.5)
      this.mesh.position.y=-ease*.35
      this.mesh.scale.setScalar(Math.max(.02,1-ease*.9))
      return
    }

    if(this.realm==='heaven' && this.maxArmor>0 && this.armor<this.maxArmor){
      if(this.armorRegenDelay>0)this.armorRegenDelay-=dt
      else{
        this.armor=Math.min(this.maxArmor,this.armor+dt*14)
        if(this.armorShell)this.armorShell.visible=true
        this.updateBars()
      }
    }

    if(this.armorShell?.visible){
      this.armorShell.rotation.y+=dt*1.8
    }
    if(this.parryTime>0){
      this.parryTime=Math.max(0,this.parryTime-dt)
      if(this.parryDome){
        this.parryDome.visible=this.parryTime>0
        this.parryDome.rotation.y+=dt*4
      }
    }

    this.flash=Math.max(0,this.flash-dt)
    this.flinchTime=Math.max(0,this.flinchTime-dt)
    this.abilityCd=Math.max(0,this.abilityCd-dt)
    this.pounceTime=Math.max(0,this.pounceTime-dt)
    const flinch=Math.sin((this.flinchTime/.22)*Math.PI)
    this.mesh.rotation.z=this.flash*1.1
    this.mesh.rotation.x=-flinch*.24
    if(this.pounceTime>0){
      pos.y=Math.sin((this.pounceTime/.36)*Math.PI)*.85
    }else{
      pos.y=T.MathUtils.damp(pos.y,0,18,dt)
    }

    diff.subVectors(player.position,pos)
    const distance=diff.length()
    const w=this.weapon
    const {x,z}=pos

    const bloodlust=this.realm==='hell' && this.hp<this.maxHp*.5?1.30:1.0
    const speed=this.spec.speed*bloodlust*combat.elements.speed(this)

    if(this.type==='shooter'){
      this.updateShooter(dt,player,combat,diff,distance,w,speed)
    }else{
      this.updateMelee(dt,player,combat,diff,distance,w,speed)
    }

    // Distinct archetype-driven skeleton animations
    if(this.animate&&!this.castTip){
      const isBrute=this.type==='brute'
      const strikeClip=isBrute?'warden_slam':(this.slashIndex%2===0?'attack_1':'attack_2')
      const moveClip=isBrute?'warden_walk':'run'
      if(this.pounceTime>0){
        this.animate(dt,'special_thrust',1-this.pounceTime/.36,true)
      }else if(this.phase==='bull_wind'){
        this.animate(dt,'charge_1',1-this.time/.68,true)
      }else if(this.phase==='bull_dash'){
        this.animate(dt,'special_thrust',.65,true)
      }else if(this.phase==='wind'){
        const wProg=T.MathUtils.clamp(1-this.time/Math.max(.05,this.windDur),0,1)
        this.animate(dt,strikeClip,.24*wProg,true)
      }else if(this.phase==='impact'){
        const iProg=T.MathUtils.clamp(1-this.time/.18,0,1)
        this.animate(dt,strikeClip,.24+.56*iProg,true)
      }else if(this.phase==='recover' && this.time>this.spec.recovery*.45){
        const rProg=T.MathUtils.clamp(1-(this.time-this.spec.recovery*.45)/(this.spec.recovery*.55),0,1)
        this.animate(dt,strikeClip,.80+.20*rProg,true)
      }else{
        const moved=Math.hypot(pos.x-x,pos.z-z)>.0005
        this.animate(dt,moved?moveClip:'idle',moved?Math.min(1,speed/5.2):0,true)
      }
    }
  }

  updateMelee(dt,player,combat,diff,distance,w,speed){
    const s=this.spec,pos=this.mesh.position

    if(this.phase==='chase' && this.abilityCd<=0){
      if((this.realm==='hell' || this.realm==='heaven') && this.type==='brute' && distance>5.0 && distance<16){
        this.abilityCd=4.8
        this.phase='bull_wind'
        this.time=.68
        this.chargeDir.copy(diff).setY(0).normalize()
        face(this.mesh,this.chargeDir)
        return
      }
      if(this.realm==='earth' && this.type==='brute' && distance>4.2 && distance<11){
        this.abilityCd=5.2
        const pullDir=diff.clone().setY(0).normalize()
        player.position.addScaledVector(pullDir,-1.6)
        combat.spawnShockwave(pos,0x8ce86b,4.0,.32)
      }
      if(this.realm==='earth' && this.type==='rusher' && distance>3.5 && distance<9.5){
        this.abilityCd=3.4
        this.pounceTime=.36
        const side=Math.random()<.5?.35:-.35
        this.vel.copy(diff).setY(0).normalize().applyAxisAngle(upAxis,side).multiplyScalar(15.5)
        return
      }
      if(this.realm==='heaven' && this.type==='rusher' && distance<5.5){
        this.abilityCd=4.2
        this.parryTime=1.35
        this.pounceTime=.32
        if(!this.parryDome){
          this.parryDome=new T.Mesh(parryDomeGeo,parryDomeMat)
          this.parryDome.position.y=.95
          this.mesh.add(this.parryDome)
        }
        this.parryDome.visible=true
        this.vel.copy(diff).setY(0).normalize().multiplyScalar(12.5)
      }
    }

    if(this.phase==='bull_wind'){
      this.time-=dt
      if(this.time<=0){
        this.phase='bull_dash'
        this.time=.52
      }
      return
    }
    if(this.phase==='bull_dash'){
      this.time-=dt
      pos.addScaledVector(this.chargeDir,dt*(this.realm==='heaven'?15.0:13.0))
      if(!combat.immune && !combat.isDashInvincible && pos.distanceTo(player.position)<1.4){
        combat.damagePlayer(s.damage)
        this.phase='recover';this.time=.95
      }else if(this.time<=0){
        this.phase='recover';this.time=1.0
      }
      return
    }

    if(this.phase==='chase'){
      face(this.mesh,diff)
      if(distance>s.attackRange){
        const blendFlank=T.MathUtils.smoothstep(distance,2.5,8.0)
        const desiredAngle=Math.atan2(pos.z-player.position.z,pos.x-player.position.x)+this.slotAngle*blendFlank
        const ringR=Math.max(1.8,distance-1.5)
        flankTarget.set(
          player.position.x+Math.cos(desiredAngle)*ringR,
          0,
          player.position.z+Math.sin(desiredAngle)*ringR
        )
        flankTarget.sub(pos).setY(0)
        if(flankTarget.lengthSq()>.01)pos.addScaledVector(flankTarget.normalize(),dt*speed)
      }else{
        this.phase='wind';this.time=s.wind;this.windDur=s.wind
        this.comboCount=this.realm==='hell' && this.type==='rusher'?1:0
        if(this.marker){
          this.marker.material=this.parryTime>0?parryMarkerMat:markerMat
          this.marker.position.set(pos.x,.025,pos.z)
          this.marker.rotation.y=this.mesh.rotation.y
          this.marker.visible=true;this.marker.scale.setScalar(1)
        }
      }
      return
    }

    this.time-=dt
    if(this.phase==='wind'){
      if(w&&!this.animate)w.rotation.x=.8
      if(this.marker)this.marker.position.set(pos.x,.025,pos.z)
      if(this.time<=0){
        this.phase='impact';this.time=.18
        if(w&&!this.animate)w.rotation.x=-1.4
        if(!combat.immune && !combat.isDashInvincible && distance<s.hitRadius && diff.normalize().dot(facing(this.mesh))>Math.cos(s.arc/2)){
          combat.damagePlayer(s.damage)
        }
        if(this.type==='brute'){
          const baseDir=facing(this.mesh).clone()
          if(this.realm==='earth'){
            for(const spread of [-.32,0,.32]){
              const d=baseDir.clone().applyAxisAngle(upAxis,spread)
              combat.spawnProjectile(pos.x+d.x*1.1,.9,pos.z+d.z*1.1,d,11.0,s.damage,'earth',spread===0)
            }
          }else if(this.realm==='heaven'){
            for(let k=0;k<6;k++){
              const ang=k*Math.PI/3
              const d=new T.Vector3(Math.cos(ang),0,Math.sin(ang))
              combat.spawnProjectile(pos.x+d.x*1.1,.9,pos.z+d.z*1.1,d,9.5,s.damage,'heaven',k%2===0)
            }
          }else{
            combat.spawnShockwave(pos,0xff5a1f,4.2,.34)
          }
        }
      }
    }else if(this.phase==='impact'){
      if(this.marker)this.marker.scale.setScalar(1+(.18-this.time)*.5)
      if(this.time<=0){
        if(this.marker)this.marker.visible=false
        this.slashIndex++
        if(this.comboCount>0){
          this.comboCount--
          face(this.mesh,diff)
          this.vel.copy(diff).setY(0).normalize().multiplyScalar(9.5)
          this.phase='wind';this.time=.34;this.windDur=.34
        }else{
          this.phase='recover';this.time=s.recovery
        }
      }
    }else if(this.time<=0){
      this.phase='chase'
      if(w)w.rotation.x=0
    }
  }

  updateShooter(dt,player,combat,diff,distance,w,speed){
    const s=this.spec,pos=this.mesh.position
    const {x,z}=pos
    face(this.mesh,diff)

    if(this.realm==='hell' && this.phase==='chase' && distance<5.5 && this.abilityCd<=0){
      this.abilityCd=3.8
      const side=Math.random()<.5?1:-1
      pos.x=T.MathUtils.clamp(pos.x-diff.z*side*1.4,-24,24)
      pos.z=T.MathUtils.clamp(pos.z+diff.x*side*1.4,-24,24)
      combat.spawnShockwave(pos,0xff6b3d,2.2,.25)
    }

    if(this.phase==='chase'){
      if(distance>s.preferredMax){
        pos.addScaledVector(diff.normalize(),dt*speed)
      }else if(distance<s.preferredMin){
        pos.addScaledVector(diff.normalize(),-dt*speed*.85)
      }else{
        this.phase='wind';this.time=s.wind;this.windDur=s.wind
      }
      if(this.castTip)this.animate?.(dt,pos.x!==x||pos.z!==z?'walk':'idle',0,true)
      return
    }

    this.time-=dt
    if(this.phase==='wind'){
      const charge=T.MathUtils.clamp(1-this.time/s.wind,0,1)
      if(this.castTip){
        this.animate?.(dt,'cast',.57*charge,true)
        this.castGlow.visible=true
        this.castGlow.scale.setScalar(.25+charge*.85)
      }else if(w)w.scale.setScalar(this.weaponScale*(1+.35*Math.sin(charge*Math.PI)))

      if(this.time<=0){
        if(this.castTip)this.castGlow.visible=false
        else if(w)w.scale.setScalar(this.weaponScale)

        const origin=new T.Vector3()
        if(this.castTip)this.mesh.parent.worldToLocal(this.castTip.getWorldPosition(origin))
        else origin.set(pos.x,1.1,pos.z)
        const baseDir=spellDirection.subVectors(player.position,origin).setY(0).normalize()

        if(this.realm==='earth'){
          for(const spread of [-.38,-.19,0,.19,.38]){
            const d=baseDir.clone().applyAxisAngle(upAxis,spread)
            combat.spawnProjectile(origin.x,origin.y,origin.z,d,s.projSpeed*.94,s.damage,'earth',spread===0)
          }
          this.spawnFloorHazard(player.position,0x8ce86b,1.75,.95,12)
        }else if(this.realm==='heaven'){
          for(const spread of [-.20,0,.20]){
            const d=baseDir.clone().applyAxisAngle(upAxis,spread)
            combat.spawnProjectile(origin.x,origin.y,origin.z,d,s.projSpeed*1.12,s.damage,'heaven',spread===0)
          }
          this.spawnFloorHazard(player.position,0x8beeff,1.75,.90,14)
          const leadPos=player.position.clone().addScaledVector(baseDir,2.4)
          this.spawnFloorHazard(leadPos,0x8beeff,1.75,.90,14)
        }else{
          this.burstLeft=2
          this.burstTimer=.18
          combat.spawnProjectile(origin.x,origin.y,origin.z,baseDir,s.projSpeed*1.16,s.damage,'hell',true)
        }
        this.phase='recover';this.time=s.recovery
      }
    }else{
      if(this.burstLeft>0){
        this.burstTimer-=dt
        if(this.burstTimer<=0){
          this.burstLeft--
          this.burstTimer=.18
          const origin=new T.Vector3(pos.x,1.1,pos.z)
          const baseDir=spellDirection.subVectors(player.position,origin).setY(0).normalize()
          combat.spawnProjectile(origin.x,origin.y,origin.z,baseDir,s.projSpeed*1.16,s.damage,'hell',this.burstLeft===0)
        }
      }
      if(this.castTip){
        const follow=T.MathUtils.clamp((s.recovery-this.time)/.46,0,1)
        this.animate?.(dt,follow<1?'cast':'idle',.57+.43*follow,true)
      }
      if(this.time<=0)this.phase='chase'
    }
  }

  spawnFloorHazard(targetPos,color,radius,duration,damage){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity:.65,side:T.DoubleSide,depthWrite:false})
    const ring=new T.Mesh(hazardRingGeo,mat)
    ring.position.set(targetPos.x,.05,targetPos.z)
    ring.scale.setScalar(.35)
    this.root.add(ring)
    this.floorHazards.push({ring,mat,timer:duration,maxTimer:duration,radius,damage})
  }

  updateFloorHazards(dt,player,combat){
    for(let i=this.floorHazards.length-1;i>=0;i--){
      const hz=this.floorHazards[i]
      hz.timer-=dt
      const prog=1-hz.timer/hz.maxTimer
      hz.ring.scale.setScalar((.35+.65*prog)*(hz.radius/1.75))
      hz.mat.opacity=.35+.55*Math.sin(prog*Math.PI)
      if(hz.timer<=0){
        if(!combat.immune && !combat.isDashInvincible && Math.hypot(player.position.x-hz.ring.position.x,player.position.z-hz.ring.position.z)<hz.radius){
          combat.damagePlayer(hz.damage)
        }
        hz.ring.removeFromParent()
        hz.mat.dispose()
        this.floorHazards.splice(i,1)
      }
    }
  }

  dispose(){
    if(this.animate)this.mesh.traverse(node=>{if(node.isSkinnedMesh)node.skeleton.dispose()})
    if(this.marker)this.marker.removeFromParent()
    for(const hz of this.floorHazards){
      hz.ring.removeFromParent()
      hz.mat.dispose()
    }
    this.floorHazards.length=0
    this.mesh.removeFromParent()
  }
}