import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import modelUrl from './main-character.glb?url'
import {createWardenSweep,fitWardenFist} from './warden-swing.js'

const X=new T.Vector3(1,0,0), Y=new T.Vector3(0,1,0), Z=new T.Vector3(0,0,1)
const turn=new T.Quaternion(), yawTurn=new T.Quaternion(), rollTurn=new T.Quaternion(), gripTurn=new T.Quaternion()
const bladeDirection=new T.Vector3(), restBladeDirection=new T.Vector3()
const handRotation=new T.Quaternion(), actorRotation=new T.Quaternion(), slashGrip=new T.Quaternion()
const bladeSide=new T.Vector3(), bladeFace=new T.Vector3()
const bladeBasis=new T.Matrix4(), faceGrip=new T.Quaternion()
const wristParentRotation=new T.Quaternion()

// 12-Principles Strike Curve:
// [0.00 - 0.22] Anticipation coil back (-0.45)
// [0.22 - 0.44] Explosive acceleration with overshoot (+1.14)
// [0.44 - 0.68] Follow-through recoil settle (+0.94)
// [0.68 - 1.00] Smooth recovery into combat guard (0.00)
function kineticCurve(progress,delay=0){
  const t=T.MathUtils.clamp((progress-delay)/Math.max(.05,1-delay),0,1)
  if(t<.22){
    const u=t/.22
    return -.45*Math.sin(u*Math.PI*.5)
  }
  if(t<.44){
    const u=(t-.22)/.22
    const ease=1-Math.pow(1-u,3)
    return -.45+1.59*ease
  }
  if(t<.68){
    const u=(t-.44)/.24
    return 1.14-.20*(u*u*(3-2*u))
  }
  const u=(t-.68)/.32
  return .94*(1-u*u*(3-2*u))
}

function lungeOffsetCurve(progress){
  const t=T.MathUtils.clamp(progress,0,1)
  if(t<.22){
    return .14*Math.sin((t/.22)*Math.PI*.5)
  }
  if(t<.46){
    const u=(t-.22)/.24
    const ease=1-Math.pow(1-u,3)
    return .14-.62*ease
  }
  if(t<.70){
    return -.48
  }
  const u=(t-.70)/.30
  return -.48*(1-u*u*(3-2*u))
}

// Zero-lag, single-draw-call InstancedMesh Sandevistan afterimage trail in electric yellow
function createSandevistanTrail(bones,grip,getHost){
  const getBone=name=>bones.getBoneByName(T.PropertyBinding.sanitizeNodeName('DEF-'+name))
  const spine=getBone('spine')
  const chest=getBone('spine.003')
  const head=getBone('spine.006')
  const uArmL=getBone('upper_arm.L'), fArmL=getBone('forearm.L'), handL=getBone('hand.L')
  const uArmR=getBone('upper_arm.R'), fArmR=getBone('forearm.R'), handR=getBone('hand.R')
  const thighL=getBone('thigh.L'), shinL=getBone('shin.L'), footL=getBone('foot.L')
  const thighR=getBone('thigh.R'), shinR=getBone('shin.R'), footR=getBone('foot.R')

  if(!spine||!chest||!uArmL||!uArmR||!thighL||!thighR)return null

  // Each entry defines a body segment [boneA, boneB, thicknessRadius]
  const segments=[
    [spine,chest,.16],
    [chest,head||chest,.13],
    [uArmL,fArmL,.068],
    [fArmL,handL,.056],
    [uArmR,fArmR,.068],
    [fArmR,handR,.056],
    [thighL,shinL,.092],
    [shinL,footL,.072],
    [thighR,shinR,.092],
    [shinR,footR,.072]
  ].filter(([a,b])=>a&&b)

  const HAS_BLADE=Boolean(grip)
  const SEGS_PER_GHOST=segments.length+(HAS_BLADE?1:0)
  const POOL_SIZE=6
  const TOTAL_INSTANCES=POOL_SIZE*SEGS_PER_GHOST
  const GHOST_LIFE=.32
  const SPAWN_INTERVAL=.058

  // Unit cylinder from y=0 to y=1 so scaling Y by segment length aligns joint-to-joint
  const segGeo=new T.CylinderGeometry(.72,1.0,1,8,1,false)
  segGeo.translate(0,.5,0)

  const segMat=new T.MeshBasicMaterial({
    color:0xffffff,
    transparent:true,
    opacity:.78,
    blending:T.AdditiveBlending,
    depthWrite:false
  })

  const instMesh=new T.InstancedMesh(segGeo,segMat,TOTAL_INSTANCES)
  instMesh.frustumCulled=false
  instMesh.renderOrder=4
  instMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)

  const zeroMat=new T.Matrix4().makeScale(0,0,0)
  const black=new T.Color(0x000000)
  for(let i=0;i<TOTAL_INSTANCES;i++){
    instMesh.setMatrixAt(i,zeroMat)
    instMesh.setColorAt(i,black)
  }
  instMesh.instanceMatrix.needsUpdate=true
  if(instMesh.instanceColor)instMesh.instanceColor.needsUpdate=true

  const ghosts=Array.from({length:POOL_SIZE},(_,idx)=>({
    base:idx*SEGS_PER_GHOST,
    age:GHOST_LIFE,
    active:false
  }))

  const pA=new T.Vector3(), pB=new T.Vector3(), dir=new T.Vector3()
  const quat=new T.Quaternion(), scale=new T.Vector3(), mat4=new T.Matrix4()
  const bladeQuat=new T.Quaternion()
  const cFresh=new T.Color(0xfff44f) // Electric Sandevistan Yellow
  const cMid=new T.Color(0xffbe0b)   // Rich Cyber Gold
  const cTail=new T.Color(0xff6d00)  // Warm Amber Fade
  const tmpCol=new T.Color()

  let cursor=0
  let timer=0
  let wasDashing=false

  function spawnSnapshot(){
    const host=getHost()
    if(!host)return
    if(instMesh.parent!==host)host.add(instMesh)

    const ghost=ghosts[cursor]
    cursor=(cursor+1)%POOL_SIZE
    ghost.age=0
    ghost.active=true

    let slot=ghost.base
    for(const [boneA,boneB,radius] of segments){
      boneA.getWorldPosition(pA)
      boneB.getWorldPosition(pB)
      dir.subVectors(pB,pA)
      const len=Math.max(.04,dir.length())
      dir.divideScalar(len)
      quat.setFromUnitVectors(Y,dir)
      scale.set(radius,len,radius)
      mat4.compose(pA,quat,scale)
      instMesh.setMatrixAt(slot,mat4)
      instMesh.setColorAt(slot,cFresh)
      slot++
    }

    if(HAS_BLADE){
      grip.getWorldPosition(pA)
      grip.getWorldQuaternion(bladeQuat)
      scale.set(.032,1.28,.075)
      mat4.compose(pA,bladeQuat,scale)
      instMesh.setMatrixAt(slot,mat4)
      instMesh.setColorAt(slot,cFresh)
    }

    instMesh.instanceMatrix.needsUpdate=true
    if(instMesh.instanceColor)instMesh.instanceColor.needsUpdate=true
  }

  return function updateTrail(dt,dashing){
    if(dashing){
      if(!wasDashing){
        timer=0
        spawnSnapshot()
      }else{
        timer+=dt
        if(timer>=SPAWN_INTERVAL){
          timer-=SPAWN_INTERVAL
          spawnSnapshot()
        }
      }
    }
    wasDashing=dashing

    let dirtyMatrix=false
    let dirtyColor=false
    for(const ghost of ghosts){
      if(!ghost.active)continue
      ghost.age+=dt
      if(ghost.age>=GHOST_LIFE){
        ghost.active=false
        for(let k=0;k<SEGS_PER_GHOST;k++){
          instMesh.setMatrixAt(ghost.base+k,zeroMat)
          instMesh.setColorAt(ghost.base+k,black)
        }
        dirtyMatrix=true
        dirtyColor=true
        continue
      }
      const life=ghost.age/GHOST_LIFE
      const fade=Math.pow(1-life,1.45)
      if(life<.45)tmpCol.copy(cFresh).lerp(cMid,life/.45)
      else tmpCol.copy(cMid).lerp(cTail,(life-.45)/.55)
      tmpCol.multiplyScalar(fade)

      for(let k=0;k<SEGS_PER_GHOST;k++){
        instMesh.setColorAt(ghost.base+k,tmpCol)
      }
      dirtyColor=true
    }
    if(dirtyMatrix)instMesh.instanceMatrix.needsUpdate=true
    if(dirtyColor && instMesh.instanceColor)instMesh.instanceColor.needsUpdate=true
  }
}

export function animateCharacter(player,{template=null,targetHeight=1.95,materialFor=null,crossGrip=true,wardenFist=false,weaponScale=crossGrip?.94:.75}={}){
  const placeholder=player.children.filter(child=>child!==player.userData.weapon)
  const visual=new T.Group()
  player.add(visual)
  let rig,phase=0

  function install(scene){
    let mesh
    scene.traverse(node=>{if(node.isSkinnedMesh)mesh=node})
    if(!mesh)throw new Error('Player model has no skinned mesh')
    scene.updateMatrixWorld(true)
    const bones=mesh.skeleton
    const getBone=name=>bones.getBoneByName(T.PropertyBinding.sanitizeNodeName('DEF-'+name))
    const joint=(name,required=true)=>{
      const bone=getBone(name)
      if(!bone){
        if(required)throw new Error('Missing player bone '+name)
        return null
      }
      const inverse=bone.parent.getWorldQuaternion(new T.Quaternion()).invert()
      return {
        bone,
        rest:bone.quaternion.clone(),
        inverse,
        x:X.clone().applyQuaternion(inverse),
        y:Y.clone().applyQuaternion(inverse),
        z:Z.clone().applyQuaternion(inverse)
      }
    }
    const legs=['L','R'].map(side=>['thigh','shin','foot'].map(name=>joint(name+'.'+side)))
    const arms=['L','R'].map(side=>['upper_arm','forearm'].map(name=>joint(name+'.'+side)))
    const shoulders=['L','R'].map(side=>joint('shoulder.'+side,false))
    const wrists=['L','R'].map(side=>joint('hand.'+side,false))
    const pelvis=joint('spine',false)
    const waist=joint('spine.001')
    const chest=joint('spine.003')
    const head=joint('spine.006',false)

    const foot=getBone('foot.L').getWorldPosition(new T.Vector3())
    const toe=getBone('toe.L').getWorldPosition(new T.Vector3())
    const forward=toe.z>foot.z?1:-1
    const location=bone=>bone.getWorldPosition(new T.Vector3())

    const runningArms=arms.map(([upper,lower],i)=>{
      const hand=getBone(i===0?'hand.L':'hand.R')
      const upperDirection=location(lower.bone).sub(location(upper.bone)).normalize()
      const forearmDirection=location(hand).sub(location(lower.bone)).normalize()
      const outward=Math.sign(location(upper.bone).x)
      const upperTarget=new T.Vector3(outward*.18,-1,0).normalize()
      const shoulderTurn=new T.Quaternion().setFromUnitVectors(upperDirection,upperTarget)
      const upperRest=upper.inverse.clone().multiply(shoulderTurn).multiply(upper.inverse.clone().invert()).multiply(upper.rest)
      const elbowDirection=forearmDirection.applyQuaternion(shoulderTurn)
      const elbowTarget=Y.clone().negate().applyAxisAngle(X,-1.05*forward)
      const elbowTurn=new T.Quaternion().setFromUnitVectors(elbowDirection,elbowTarget)
      const elbowParentInverse=lower.inverse.clone().multiply(shoulderTurn.clone().invert())
      const lowerRest=elbowParentInverse.clone().multiply(elbowTurn).multiply(elbowParentInverse.invert()).multiply(lower.rest)
      return {upperRest,lowerRest,outward}
    })

    const curlHand=(side,tightGrip)=>{
      const fingers=['f_index','f_middle','f_ring','f_pinky']
      const angles=tightGrip?[.85,1.05,.95]:[.45,.62,.55]
      for(const fname of fingers){
        for(let seg=1;seg<=3;seg++){
          const fj=joint(`${fname}.0${seg}.${side}`,false)
          if(fj){
            fj.bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(fj.x,angles[seg-1]*forward))
          }
        }
      }
      const thumb1=joint(`thumb.01.${side}`,false)
      const thumb2=joint(`thumb.02.${side}`,false)
      if(thumb1)thumb1.bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(thumb1.z,(side==='R'?-1:1)*(tightGrip?.55:.32)))
      if(thumb2)thumb2.bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(thumb2.x,(tightGrip?.65:.35)*forward))
    }
    curlHand('R',true)
    curlHand('L',false)

    const model=scene.children.find(child=>child.getObjectById(mesh.id))
    const bounds=new T.Box3().setFromObject(mesh,true)
    const height=bounds.max.y-bounds.min.y
    visual.rotation.y=forward===1?Math.PI:0
    visual.scale.setScalar(targetHeight/height)
    model.position.y-=bounds.min.y
    if(materialFor)mesh.material=materialFor(mesh.material)
    visual.add(model)

    const hand=getBone('hand.R')
    const weapon=player.userData.weapon
    const grip=new T.Group()
    hand.add(grip)
    grip.position.set(0,.075,0)
    const gripRest=new T.Quaternion()
    if(crossGrip){
      const index=getBone('f_index.01.R'), pinky=getBone('f_pinky.01.R')
      const across=index&&pinky?hand.worldToLocal(location(index)).sub(hand.worldToLocal(location(pinky))):X.clone()
      across.y=0
      if(across.lengthSq()<.000001)across.copy(X)
      gripRest.setFromUnitVectors(Y,across.normalize())
      grip.quaternion.copy(gripRest)
    }
    grip.add(weapon)
    weapon.position.set(0,0,0)
    weapon.scale.setScalar(weaponScale)
    weapon.rotation.set(0,0,0)
    player.userData.rigged=true

    let wardenSweep
    if(wardenFist){
      const across=fitWardenFist(hand,grip,getBone)
      const right=runningArms[1].outward*(forward===1?-1:1)
      wardenSweep=createWardenSweep(player,arms[1][0].bone,arms[1][1].bone,hand,across,right)
    }

    for(const piece of placeholder)piece.removeFromParent()
    const staff=Boolean(weapon.getObjectByName('spell-origin'))
    let updateSandevistan=null
    try{
      if(!template)updateSandevistan=createSandevistanTrail(bones,grip,()=>player.parent)
    }catch(e){
      console.warn('Sandevistan trail unavailable:',e)
    }
    rig={legs,arms,shoulders,wrists,runningArms,pelvis,waist,chest,head,forward,grip,gripRest,weapon,wardenSweep,staff,updateSandevistan}
  }

  if(template){
    try{install(clone(template))}
    catch(error){
      console.warn('Using fallback for the enemy model',error)
      return null
    }
  }else{
    new GLTFLoader().loadAsync(modelUrl).then(({scene})=>install(scene))
      .catch(error=>console.error('Could not load the player model',error))
  }

  return function update(dt,motion,progress=0,inCombat=false){
    if(!rig)return
    const {legs,arms,shoulders,wrists,runningArms,pelvis,waist,chest,head,forward,grip,gripRest,weapon,wardenSweep,staff,updateSandevistan}=rig
    const wardenWalk=motion==='warden_walk'
    const wardenSlam=motion==='warden_slam'
    const wardenAttack=wardenSlam||motion==='warden_swing'
    const dashing=motion==='dodge'||motion==='dash'
    const sprinting=motion==='run'
    const running=sprinting||motion==='walk'||wardenWalk||dashing
    const airborne=motion==='jump'||motion==='fall'
    const charging=motion.startsWith('charge_')
    const lightStrike=motion.startsWith('attack_')
    const heavyStrike=motion.startsWith('heavy_')
    const comboStrike=lightStrike||heavyStrike
    const striking=comboStrike||motion==='dash_strike'||motion.startsWith('special')
    const defeated=motion==='defeat'

    phase+=dt*(dashing?24.0:wardenWalk?5.8:sprinting?T.MathUtils.lerp(10,17,progress):running?10.5:3.4)
    const stride=running?Math.sin(phase)*(dashing?.98:wardenWalk?.53:sprinting?T.MathUtils.lerp(.62,.9,progress):.62):0
    const smooth=T.MathUtils.smoothstep

    // Kinetic chain wave: Pelvis -> Torso -> Shoulder/Arm -> Wrist/Blade (overlapping action)
    const kPelvis=striking?kineticCurve(progress,0):0
    const kTorso=striking?kineticCurve(progress,.04):0
    const kArm=striking?kineticCurve(progress,.08):0
    const kWrist=striking?kineticCurve(progress,.11):0
    const lungeZ=striking?lungeOffsetCurve(progress):0

    const casting=motion==='cast'
    const castDraw=casting?smooth(progress,0,.39)*(1-smooth(progress,.42,.57)):0
    const castRelease=casting?smooth(progress,.42,.57)*(1-smooth(progress,.66,1)):0
    const charge=wardenAttack?smooth(progress,0,.30)*(1-smooth(progress,.34,.48)):0
    const impact=wardenAttack?smooth(progress,.34,.48)*(1-smooth(progress,.57,.98)):0
    const chargeCoil=charging?smooth(progress,0,.65):0

    const horizontalSlash=motion==='attack_1'||motion==='attack_2'||motion==='heavy_2'
    const slashStart=.18, slashEnd=.56
    const sweep=horizontalSlash?smooth(progress,slashStart,slashEnd):0
    const slashWeight=horizontalSlash?smooth(progress,slashStart-.08,slashStart+.04)*(1-smooth(progress,slashEnd,.92)):0
    const defeatTuck=defeated?Math.sin(Math.PI*progress):0

    const blend=1-Math.exp(-dt*(wardenAttack||comboStrike||casting||charging?56:striking||dashing?40:24))
    const pose=(j,pitch=0,roll=0,yaw=0,rest=j?.rest)=>{
      if(!j)return
      const target=turn.setFromAxisAngle(j.x,pitch*forward).multiply(rest)
      if(yaw)target.premultiply(yawTurn.setFromAxisAngle(j.y,yaw*forward))
      if(roll)target.premultiply(rollTurn.setFromAxisAngle(j.z,roll))
      j.bone.quaternion.slerp(target,blend)
    }

    // --- LEGS ---
    for(let i=0;i<2;i++){
      const side=i===0?1:-1
      const leg=stride*side
      if(wardenWalk){
        pose(legs[i][0],-leg,-side*.045)
        pose(legs[i][1],.10+Math.max(0,-leg)*.95)
        pose(legs[i][2],-.10-Math.max(0,-leg)*.42)
      }else if(wardenAttack){
        pose(legs[i][0],i===0?-.2-.38*impact:.2+.14*impact,-side*.14)
        pose(legs[i][1],.20+.19*charge+.60*impact)
        pose(legs[i][2],-.12-.22*impact)
      }else if(dashing){
        pose(legs[i][0],-leg*1.12,-side*.06)
        pose(legs[i][1],Math.max(0,-leg)*1.48+.20)
        pose(legs[i][2],-Math.max(0,-leg)*.44)
      }else if(charging){
        const isLead=i===0
        pose(legs[i][0],(isLead?-.55:.45)*chargeCoil,-side*.16)
        pose(legs[i][1],(isLead?.72:.54)*chargeCoil)
        pose(legs[i][2],-.22*chargeCoil)
      }else if(motion==='special_slam'||motion==='heavy_3'){
        const air=Math.sin(Math.PI*progress)
        pose(legs[i][0],-.68*air,-side*.16)
        pose(legs[i][1],.98*air+.26)
        pose(legs[i][2],-.30*air)
      }else if(motion==='special_thrust'||motion==='heavy_1'||motion==='dash_strike'){
        const isLead=i===0
        const step=Math.max(0,kPelvis)
        const coil=Math.max(0,-kPelvis)
        pose(legs[i][0],(isLead?-.96*step-.35*coil:.78*step+.30*coil),-side*.13)
        pose(legs[i][1],(isLead?1.12*step+.48*coil:.48*step+.38*coil))
        pose(legs[i][2],(isLead?-.26*step:.36*step))
      }else if(striking){
        const isLead=i===0
        const step=Math.max(0,kPelvis)
        const coil=Math.max(0,-kPelvis)
        pose(legs[i][0],(isLead?-.46-.28*step-.22*coil:.34+.22*step+.18*coil),-side*.14)
        pose(legs[i][1],(isLead?.54+.32*step+.34*coil:.40+.20*step+.26*coil))
        pose(legs[i][2],-.18)
      }else if(!running && !airborne && !defeated && inCombat){
        const isLead=i===0
        pose(legs[i][0],isLead?-.30:.24,-side*.13)
        pose(legs[i][1],isLead?.42:.32)
        pose(legs[i][2],-.12)
      }else{
        pose(legs[i][0],-leg-(airborne?(i===0?.85:.42):.65*defeatTuck))
        pose(legs[i][1],Math.max(0,-leg)*1.2+(airborne?.8:1.25*defeatTuck))
        pose(legs[i][2],-Math.max(0,-leg)*.35)
      }
    }

    // --- ARMS & WRISTS ---
    let wristLPitch=0, wristLRoll=0, wristLYaw=0
    let wristRPitch=0, wristRRoll=0, wristRYaw=0
    for(let i=0;i<2;i++){
      const side=i===0?1:-1
      const isRight=i===1
      const {upperRest,lowerRest,outward}=runningArms[i]

      if(staff && (casting||isRight)){
        pose(shoulders[i],-.12*castDraw-.2*castRelease,0,.14*outward*castRelease)
        if(isRight){
          pose(arms[i][0],-.30-.98*castDraw-1.12*castRelease,outward*(.14+.22*castDraw),outward*.2,upperRest)
          pose(arms[i][1],.12-.25*castDraw+.56*castRelease,0,0,lowerRest)
        }else{
          pose(arms[i][0],-.30-.72*castDraw+.21*castRelease,.12,-outward*.35*castDraw,upperRest)
          pose(arms[i][1],.15-.28*castDraw+.19*castRelease,0,0,lowerRest)
        }
      }else if(wardenWalk){
        pose(shoulders[i],0,side*.04,0)
        pose(arms[i][0],stride*side*.45-.07,side*.095,0,upperRest)
        pose(arms[i][1],.46,0,0,lowerRest)
        if(isRight){wristRPitch=.28;wristRRoll=-.15}
      }else if(wardenAttack){
        if(wardenSlam){
          pose(shoulders[i],-.35*charge+.14*impact,0,0)
          pose(arms[i][0],-.16-2.35*charge-1.18*impact,side*(.10+.28*charge),-side*.23*charge,upperRest)
          pose(arms[i][1],.23-.36*charge+.57*impact,0,0,lowerRest)
          if(isRight){wristRPitch=.35+.65*impact;wristRRoll=-.1}
        }else if(isRight){
          pose(shoulders[i],-.12*charge-.28*impact,0,.34*charge-.45*impact)
          pose(arms[i][0],-.20,0,-.14,upperRest)
          pose(arms[i][1],.15,0,0,lowerRest)
          wristRPitch=.28;wristRRoll=-.12
        }else{
          pose(shoulders[i],.18*impact,0,-.16*charge)
          pose(arms[i][0],-.22-.38*charge+.56*impact,.12,0,upperRest)
          pose(arms[i][1],.15+.40*impact,0,0,lowerRest)
        }
      }else if(dashing){
        if(isRight){
          pose(shoulders[1],.24,0,.24)
          pose(arms[1][0],.78+.08*Math.sin(phase*2),0,-.22,upperRest)
          pose(arms[1][1],-.50,0,0,lowerRest)
          wristRPitch=.50;wristRRoll=-.22
        }else{
          pose(shoulders[0],-.14,0,-.18)
          pose(arms[0][0],-.38+stride*.30,0,.18,upperRest)
          pose(arms[0][1],-.34,0,0,lowerRest)
          wristLPitch=.18;wristLRoll=.15
        }
      }else if(running){
        pose(shoulders[i],0,0,0)
        pose(arms[i][0],stride*side*.8,0,0,upperRest)
        arms[i][1].bone.quaternion.slerp(lowerRest,blend)
      }else if(charging){
        if(motion==='charge_1'){
          if(isRight){
            pose(shoulders[1],.26*chargeCoil,0,.36*chargeCoil)
            pose(arms[1][0],.66*chargeCoil,0,.28*chargeCoil,upperRest)
            pose(arms[1][1],-.58*chargeCoil,0,0,lowerRest)
            wristRPitch=.60*chargeCoil
          }else{
            pose(shoulders[0],-.20*chargeCoil,0,-.24*chargeCoil)
            pose(arms[0][0],-.56*chargeCoil,0,.26*chargeCoil,upperRest)
            pose(arms[0][1],-.38*chargeCoil,0,0,lowerRest)
            wristLPitch=.26*chargeCoil
          }
        }else if(motion==='charge_2'){
          if(isRight){
            pose(shoulders[1],.18*chargeCoil,0,-.45*chargeCoil)
            pose(arms[1][0],-.40*chargeCoil,0,-.48*chargeCoil,upperRest)
            pose(arms[1][1],-.35*chargeCoil,0,0,lowerRest)
            wristRPitch=.38*chargeCoil;wristRRoll=-.38*chargeCoil
          }else{
            pose(shoulders[0],.14*chargeCoil,0,.26*chargeCoil)
            pose(arms[0][0],.36*chargeCoil,0,.30*chargeCoil,upperRest)
            pose(arms[0][1],-.44*chargeCoil,0,0,lowerRest)
          }
        }else{
          pose(shoulders[i],-.38*chargeCoil,0,0)
          pose(arms[i][0],-2.22*chargeCoil,0,-side*.24*chargeCoil,upperRest)
          pose(arms[i][1],-.18*chargeCoil,0,0,lowerRest)
          if(isRight){wristRPitch=.78*chargeCoil}
        }
      }else if(striking){
        if(motion==='special_spin'||motion==='heavy_2'){
          if(isRight){
            pose(shoulders[1],-.16,0,-.38)
            pose(arms[1][0],-1.20,0,-.54,upperRest)
            pose(arms[1][1],.28,0,0,lowerRest)
            wristRPitch=.78;wristRRoll=-.44
          }else{
            pose(shoulders[0],.16,0,.28)
            pose(arms[0][0],.36,0,.32,upperRest)
            pose(arms[0][1],-.48,0,0,lowerRest)
          }
        }else if(motion==='special_slam'||motion==='heavy_3'){
          pose(shoulders[i],-.34*kArm,0,0)
          pose(arms[i][0],-2.24*kArm,0,-side*.26*kArm,upperRest)
          pose(arms[i][1],.14*kArm,0,0,lowerRest)
          if(isRight){wristRPitch=1.02*kWrist;wristRRoll=0}
        }else if(motion==='special_thrust'||motion==='heavy_1'||motion==='dash_strike'){
          if(isRight){
            pose(shoulders[1],-.32*kArm,0,-.36*kArm)
            pose(arms[1][0],-1.52*kArm,0,-.22*kArm,upperRest)
            pose(arms[1][1],.46*kArm,0,0,lowerRest)
            wristRPitch=1.14*kWrist;wristRRoll=0
          }else{
            pose(shoulders[0],.26*kArm,0,.30*kArm)
            pose(arms[0][0],.84*kArm,0,.22*kArm,upperRest)
            pose(arms[0][1],-.34*kArm,0,0,lowerRest)
          }
        }else if(motion==='attack_1'){
          if(isRight){
            pose(shoulders[1],-.20*kArm,0,-.34*kArm)
            pose(arms[1][0],-1.36*kArm,0,outward*(.14+.98*sweep)*slashWeight,upperRest)
            pose(arms[1][1],.38*kArm,0,0,lowerRest)
            wristRPitch=.68*kWrist;wristRRoll=.26*kWrist
          }else{
            pose(shoulders[0],.18*kArm,0,.24*kArm)
            pose(arms[0][0],.52*kArm,0,.24*kArm,upperRest)
            pose(arms[0][1],-.40*kArm,0,0,lowerRest)
          }
        }else if(motion==='attack_2'){
          if(isRight){
            pose(shoulders[1],-.12*kArm,0,.38*kArm)
            pose(arms[1][0],-.94*kArm,0,outward*(.20+1.08*sweep)*slashWeight,upperRest)
            pose(arms[1][1],.32*kArm,0,0,lowerRest)
            wristRPitch=.42*kWrist;wristRRoll=-.58*kWrist;wristRYaw=.44*kWrist
          }else{
            pose(shoulders[0],-.14*kArm,0,-.22*kArm)
            pose(arms[0][0],-.32*kArm,0,.28*kArm,upperRest)
            pose(arms[0][1],-.44*kArm,0,0,lowerRest)
          }
        }else{
          if(isRight){
            pose(shoulders[1],-.30*kArm,0,-.24*kArm)
            pose(arms[1][0],-1.38*kArm,0,-.22*Math.max(0,kArm),upperRest)
            pose(arms[1][1],.62*kArm,0,0,lowerRest)
            wristRPitch=.92*kWrist;wristRRoll=.14*kWrist
          }else{
            pose(shoulders[0],.20*kArm,0,.26*kArm)
            pose(arms[0][0],.68*kArm,0,.22*kArm,upperRest)
            pose(arms[0][1],-.44*kArm,0,0,lowerRest)
          }
        }
      }else{
        const guard=inCombat && !airborne && !defeated
        const breath=Math.sin(phase)
        pose(shoulders[i],0,0,0)
        if(guard){
          if(isRight){
            pose(arms[1][0],-.16+.03*breath,0,-.12,upperRest)
            pose(arms[1][1],.08+.03*breath,0,0,lowerRest)
            wristRPitch=.26;wristRRoll=-.12
          }else{
            pose(arms[0][0],-.24-.03*breath,0,.22,upperRest)
            pose(arms[0][1],-.28-.03*breath,0,0,lowerRest)
            wristLPitch=.16;wristLRoll=.12
          }
        }else{
          pose(arms[i][0],(airborne?.45:0)+.03*breath,0,0,upperRest)
          pose(arms[i][1],(airborne?-.25:0),0,0,lowerRest)
        }
      }
    }
    pose(wrists[0],wristLPitch,wristLRoll,wristLYaw)
    pose(wrists[1],wristRPitch,wristRRoll,wristRYaw)

    // --- TORSO, PELVIS & HEAD ---
    let pelvisYaw=0, waistPitch=0, chestPitch=0, chestRoll=0, chestYaw=0
    if(casting){
      waistPitch=.06-.11*castDraw+.30*castRelease
      chestPitch=.07-.18*castDraw+.25*castRelease
      chestYaw=.21*castDraw-.28*castRelease
      pelvisYaw=chestYaw*.38
    }else if(wardenWalk){
      waistPitch=.13
      chestPitch=-.08
      chestRoll=-stride*.12
      chestYaw=-stride*.36
      pelvisYaw=stride*.22
    }else if(wardenAttack){
      waistPitch=.08-.15*charge+.36*impact
      chestPitch=.06-(wardenSlam?.30:.17)*charge+(wardenSlam?.54:.22)*impact
      chestYaw=wardenSlam?0:.52*charge-.73*impact
      pelvisYaw=chestYaw*.42
      chestRoll=wardenSlam?0:-.1*charge+.15*impact
    }else if(dashing){
      waistPitch=.34
      chestPitch=.44+.04*Math.cos(phase*2)
      chestYaw=-stride*.16
      pelvisYaw=stride*.12
      chestRoll=-stride*.09
    }else if(sprinting){
      waistPitch=T.MathUtils.lerp(.12,.28,progress)
    }else if(running){
      chestPitch=.08
      chestYaw=-stride*.14
      pelvisYaw=stride*.1
    }else if(airborne){
      chestPitch=.22
    }else if(defeated){
      chestPitch=.6*defeatTuck
    }else if(charging){
      if(motion==='charge_1'){
        pelvisYaw=.34*chargeCoil;chestYaw=.52*chargeCoil;chestPitch=.14*chargeCoil
      }else if(motion==='charge_2'){
        pelvisYaw=-.38*chargeCoil;chestYaw=-.58*chargeCoil;chestPitch=.20*chargeCoil
      }else{
        waistPitch=-.18*chargeCoil;chestPitch=-.32*chargeCoil
      }
    }else if(striking){
      if(motion==='special_spin'||motion==='heavy_2'){
        chestPitch=.28;chestRoll=-.18;chestYaw=-.30
      }else if(motion==='special_slam'||motion==='heavy_3'){
        waistPitch=.28*kTorso;chestPitch=.66*kTorso
      }else if(motion==='special_thrust'||motion==='heavy_1'||motion==='dash_strike'){
        pelvisYaw=-.46*kPelvis;chestYaw=-.66*kTorso;chestPitch=.56*kTorso
      }else if(motion==='attack_1'){
        pelvisYaw=-.32*kPelvis;chestYaw=-.50*kTorso;chestPitch=.22*kTorso;chestRoll=.18*kTorso
      }else if(motion==='attack_2'){
        pelvisYaw=.34*kPelvis;chestYaw=.54*kTorso;chestPitch=.18*kTorso;chestRoll=-.26*kTorso
      }else{
        pelvisYaw=-.26*kPelvis;chestYaw=-.42*kTorso;chestPitch=.54*kTorso;chestRoll=.15*kTorso
      }
    }else if(inCombat){
      const breath=Math.sin(phase)
      waistPitch=.06+.015*breath
      chestPitch=.08+.02*breath
      chestYaw=-.16
      pelvisYaw=-.12
    }

    pose(pelvis,0,0,pelvisYaw)
    pose(waist,waistPitch,0,pelvisYaw*.5)
    pose(chest,chestPitch,chestRoll,chestYaw)
    pose(head,-chestPitch*.60,-chestRoll*.55,-(chestYaw+pelvisYaw)*.75)

    const baseYaw=forward===1?Math.PI:0
    if(motion==='special_spin'||motion==='heavy_2'){
      const u=T.MathUtils.clamp(progress,0,1)
      visual.rotation.y=baseYaw+(u*u*(3-2*u))*Math.PI*2
    }else{
      visual.rotation.y=baseYaw
    }

    // --- ROOT MOTION & SQUASH/STRETCH ---
    let bob=running?.035*Math.cos(phase*2):.012*Math.sin(phase)
    let forwardPush=0
    if(dashing){
      bob=-.17+.05*Math.cos(phase*2)
      forwardPush=-.22
    }else if(wardenWalk){
      bob=.035-.15*Math.pow(Math.abs(Math.cos(phase)),6)
    }else if(wardenAttack){
      bob=-.04+.08*charge-(wardenSlam?.29:.15)*impact
    }else if(charging){
      bob-=.12*chargeCoil
      forwardPush=.16*chargeCoil
    }else if(defeated){
      bob-=.22*defeatTuck
    }else if(motion==='special_slam'||motion==='heavy_3'){
      const air=Math.sin(Math.PI*progress)
      bob+=.86*air-.20*Math.max(0,kPelvis)
      forwardPush=lungeZ*1.35
    }else if(motion==='special_thrust'||motion==='heavy_1'||motion==='dash_strike'){
      bob-=.14*Math.max(0,kPelvis)
      forwardPush=lungeZ*1.45
    }else if(striking){
      bob-=.11*Math.max(0,kPelvis)+.08*Math.max(0,-kPelvis)
      forwardPush=lungeZ
    }else if(inCombat && !running && !airborne){
      bob-=.04
    }

    visual.position.y=T.MathUtils.damp(visual.position.y,bob,26,dt)
    visual.position.z=T.MathUtils.damp(visual.position.z,forwardPush,26,dt)

    if(motion==='warden_swing')wardenSweep?.(progress)
    if(staff){
      const hand=grip.parent
      const right=runningArms[1].outward*(forward===1?-1:1)
      bladeDirection.set(right*(.12+.24*castDraw),1-.92*castRelease,-.14+.34*castDraw-.81*castRelease)
        .normalize().applyQuaternion(player.getWorldQuaternion(actorRotation))
      hand.getWorldQuaternion(handRotation)
      restBladeDirection.copy(Y).applyQuaternion(grip.quaternion).applyQuaternion(handRotation)
      hand.parent.getWorldQuaternion(wristParentRotation).invert()
      slashGrip.setFromUnitVectors(restBladeDirection,bladeDirection).multiply(handRotation).premultiply(wristParentRotation)
      hand.quaternion.slerp(slashGrip,casting&&progress===.57?1:blend)
    }

    if(crossGrip && !wardenFist){
      const turnThrough=wardenAttack?(wardenSlam?.30:.48)*(impact-.55*charge):
        comboStrike?(motion==='attack_2'?-.42:.42)*kWrist:0
      const gripTarget=gripTurn.setFromAxisAngle(Y,turnThrough).multiply(gripRest)
      const fittedBlade=weapon.children[0]?.userData.swordModel
      const overhead=fittedBlade&&(motion==='attack_3'||motion==='heavy_3'||motion==='special_slam'||motion==='charge_3'||wardenSlam)
      const thrusting=fittedBlade&&(motion==='heavy_1'||motion==='dash_strike'||motion==='special_thrust')
      const spinning=fittedBlade&&(motion==='special_spin'||motion==='heavy_2')
      const lift=wardenSlam?.31:.22, hit=wardenSlam?.48:.40
      const overheadWeight=motion==='charge_3'?chargeCoil:overhead?smooth(progress,.06,lift)*(1-smooth(progress,hit+.14,.95)):0
      const thrustWeight=thrusting?smooth(progress,.04,.16)*(1-smooth(progress,.74,.96)):0
      const spinWeight=spinning?smooth(progress,.06,.18)*(1-smooth(progress,.78,.96)):0
      const carryBlade=fittedBlade && inCombat && (motion==='idle'||running||motion==='charge_1'||motion==='charge_2')
      const guideWeight=Math.max(carryBlade?.86:0,slashWeight,overheadWeight,thrustWeight,spinWeight)

      if(guideWeight>0){
        const right=runningArms[1].outward*(forward===1?-1:1)
        if(thrustWeight>0){
          bladeDirection.set(0,.06,-1)
        }else if(spinWeight>0){
          bladeDirection.set(right,.04,-.18)
        }else if(overheadWeight>0 && !carryBlade){
          const pitch=motion==='charge_3'?1.38:T.MathUtils.lerp(1.38,-.88,smooth(progress,lift,hit+.09))
          bladeDirection.set(right*.24,Math.sin(pitch),-Math.cos(pitch))
        }else if(slashWeight>0){
          const angle=T.MathUtils.lerp(fittedBlade?.18:.04,1.62,sweep)
          const rise=motion==='attack_2'?T.MathUtils.lerp(-.32,.52,sweep):T.MathUtils.lerp(.30,-.20,sweep)
          bladeDirection.set(right*Math.sin(angle),rise,-Math.cos(angle))
        }else if(dashing){
          bladeDirection.set(right*.38,-.22,.90)
        }else{
          bladeDirection.set(-right*.26,.34,-.90)
        }
        bladeDirection.normalize()
        bladeDirection.applyQuaternion(player.getWorldQuaternion(actorRotation))
          .applyQuaternion(grip.parent.getWorldQuaternion(handRotation).invert())
        restBladeDirection.copy(Y).applyQuaternion(gripTarget)
        slashGrip.setFromUnitVectors(restBladeDirection,bladeDirection).multiply(gripTarget)
        if(fittedBlade){
          bladeFace.copy(Y).applyQuaternion(handRotation)
          bladeSide.crossVectors(bladeDirection,bladeFace)
          if(bladeSide.lengthSq()>.05){
            bladeSide.normalize()
            bladeFace.crossVectors(bladeSide,bladeDirection)
            bladeBasis.makeBasis(bladeSide,bladeDirection,bladeFace)
            slashGrip.slerp(faceGrip.setFromRotationMatrix(bladeBasis),.9)
          }
        }
        gripTarget.slerp(slashGrip,guideWeight)
      }
      grip.quaternion.slerp(gripTarget,blend)
    }

    updateSandevistan?.(dt,dashing)
  }
}