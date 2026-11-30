import * as T from 'three'

const DURATION=5
const BURN_DAMAGE=1.5
const WEAPON_ELEMENTS={
  ember_blade:'solar',
  cinder_greatsword:'fire',
  seraph_rapier:'ice'
}

const sparkGeo=new T.OctahedronGeometry(1)
const blastGeo=new T.RingGeometry(.4,1.2,28).rotateX(-Math.PI/2)
const fireMat=new T.MeshBasicMaterial({color:0xff681a,transparent:true,opacity:.88,depthWrite:false})
const iceMat=new T.MeshBasicMaterial({color:0x8beeff,transparent:true,opacity:.9,depthWrite:false})

function createAura(root,element){
  const group=new T.Group()
  group.visible=false
  const mat=element==='fire'?fireMat:iceMat
  for(let i=0;i<7;i++)group.add(new T.Mesh(sparkGeo,mat))
  root.add(group)
  return group
}

export class HitElements{
  constructor(root){
    this.root=root
    this.targets=new Map()
    this.blasts=[]
  }

  has(target,element){
    return Boolean(this.targets.get(target)?.has(element))
  }

  isBrittle(target){
    return this.has(target,'ice')
  }

  isBurning(target){
    return this.has(target,'fire')
  }

  applyStatus(target,element){
    if(element!=='fire' && element!=='ice')return
    let effects=this.targets.get(target)
    if(!effects){
      effects=new Map()
      this.targets.set(target,effects)
    }
    const current=effects.get(element)
    if(current){
      current.remaining=DURATION
    }else{
      effects.set(element,{
        remaining:DURATION,
        age:0,
        nextTick:1,
        visual:createAura(this.root,element)
      })
    }
  }

  // Evaluates elemental priming & cross-weapon detonations on hit.
  // Returns { bonusDmg, detonated, shattered }
  onHit(target,weaponId,move={},blessings=new Set()){
    const element=WEAPON_ELEMENTS[weaponId]
    const wrathScale=blessings.has('seraphic_wrath')?1.35:1.0
    let bonusDmg=0
    let detonated=false
    let shattered=false

    // 1. Brittle Shatter: hitting a Chilled enemy with a shatter move or Greatsword deals +50% damage
    if(this.isBrittle(target) && (move.shatter || weaponId==='cinder_greatsword')){
      shattered=true
      bonusDmg+=Math.round((move.dmg??12)*.5*wrathScale)
      this.spawnBlast(target.position,0x8beeff,2.2)
    }

    // 2. Thermal Detonation: hitting a Burning enemy with Ember Blade finisher/special or Solar move explodes
    if(this.isBurning(target) && (move.detonate || element==='solar')){
      detonated=true
      this.clearStatus(target,'fire')
      this.spawnBlast(target.position,0xff9436,blessings.has('seraphic_wrath')?4.4:3.4)
    }

    // 3. Apply new element status (Fire or Ice; Hellfire Conduit also ignites on Heavy finishers)
    if(element==='fire' || element==='ice'){
      this.applyStatus(target,element)
    }else if(blessings.has('hellfire_conduit') && move.detonate){
      this.applyStatus(target,'fire')
    }

    return {bonusDmg,detonated,shattered}
  }

  clearStatus(target,element){
    const effects=this.targets.get(target)
    if(!effects)return
    const eff=effects.get(element)
    if(eff){
      eff.visual.removeFromParent()
      effects.delete(element)
    }
    if(effects.size===0)this.targets.delete(target)
  }

  spawnBlast(pos,color,maxRadius=3.4){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity:.92,side:T.DoubleSide,depthWrite:false})
    const mesh=new T.Mesh(blastGeo,mat)
    mesh.position.set(pos.x,.12,pos.z)
    this.root.add(mesh)
    this.blasts.push({mesh,mat,age:0,life:.32,maxRadius})
  }

  // Backward-compatible alias
  hit(target,weaponId){
    const element=WEAPON_ELEMENTS[weaponId]
    if(element==='fire' || element==='ice')this.applyStatus(target,element)
  }

  speed(target){
    return this.isBrittle(target)?.65:1
  }

  update(dt,burn,isAlive){
    for(const [target,effects] of this.targets){
      for(const [element,effect] of effects){
        if(isAlive(target)){
          const step=Math.min(effect.remaining,dt)
          effect.remaining-=step
          effect.age+=step
          if(element==='fire' && effect.age+1e-6>=effect.nextTick){
            effect.nextTick++
            burn(target,BURN_DAMAGE)
          }
        }
        if(effect.remaining<=0 || !isAlive(target)){
          effect.visual.removeFromParent()
          effects.delete(element)
          continue
        }
        const burning=element==='fire'
        effect.visual.visible=true
        effect.visual.position.copy(target.position)
        const radius=target.radius??.85
        effect.visual.children.forEach((piece,i)=>{
          const phase=(effect.age*(burning?1.35:.8)+i/7)%1
          const angle=i*2.4+effect.age*(burning?1.7:-1.1)
          const reach=radius*(.72+phase*.42)
          piece.position.set(
            Math.cos(angle)*reach,
            burning?.14+1.55*phase:1.2-phase,
            Math.sin(angle)*reach
          )
          const size=(.055+Math.sin(phase*Math.PI)*.1)*(radius+.45)
          piece.scale.set(size,size*(burning?1.85:.66),size)
          piece.rotation.set(phase*3,angle,phase*2)
        })
      }
      if(effects.size===0)this.targets.delete(target)
    }

    for(let i=this.blasts.length-1;i>=0;i--){
      const b=this.blasts[i]
      b.age+=dt
      const t=Math.min(1,b.age/b.life)
      b.mesh.scale.setScalar(.4+t*b.maxRadius)
      b.mat.opacity=(1-t)*.9
      if(b.age>=b.life){
        b.mesh.removeFromParent()
        b.mat.dispose()
        this.blasts.splice(i,1)
      }
    }
  }

  dispose(){
    for(const effects of this.targets.values()){
      for(const effect of effects.values())effect.visual.removeFromParent()
    }
    this.targets.clear()
    for(const b of this.blasts){
      b.mesh.removeFromParent()
      b.mat.dispose()
    }
    this.blasts.length=0
  }
}