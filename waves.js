import * as T from 'three'
import {Enemy} from './enemies.js'

const DEFAULT_RECHARGE_WAVES=[
  [{type:'rusher'},{type:'rusher'},{type:'shooter'}],
  [{type:'rusher'},{type:'shooter'},{type:'brute'}]
]

function pickSpawnPoint(playerPos,taken,obstacles){
  for(let attempt=0;attempt<45;attempt++){
    const x=(Math.random()*2-1)*23
    const z=(Math.random()*2-1)*22
    if(Math.hypot(x-playerPos.x,z-playerPos.z)<7.5)continue
    if(Math.hypot(x-0,z-(-22))<5.5)continue // keep clear of altar channel spot
    if(obstacles.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+1.4))continue
    if(taken.some(p=>Math.hypot(x-p.x,z-p.z)<2.3))continue
    return {x,z}
  }
  return {x:(Math.random()<.5?-1:1)*12,z:4}
}

export class WaveSpawner{
  constructor(root,cfg,player,boss,solids=[],hazards=[]){
    this.root=root
    this.rechargeWaves=cfg.rechargeWaves??DEFAULT_RECHARGE_WAVES
    this.defaultRealm=cfg.wardenModels??'hell'
    this.player=player
    this.boss=boss
    this.obstacles=[...solids,...hazards.map(h=>({x:h.x,z:h.z,r:Math.max(h.rx,h.rz)}))]
    this.waveIndex=-1
    this.spawning=[]
    this.waveActive=false
    this.bossActive=true
    this.cleared=false
    this.boss.visible=true
  }

  get current(){return Math.max(1,this.waveIndex+1)}
  get total(){return this.rechargeWaves.length}

  spawnRechargeWave(index){
    this.waveIndex=index
    this.waveActive=true
    const list=this.rechargeWaves[index]??this.rechargeWaves[this.rechargeWaves.length-1]??[]
    const taken=[]
    list.forEach((entry,slotIndex)=>{
      const spec=typeof entry==='string'?{type:entry,realm:this.defaultRealm}:entry
      const type=spec.type??'rusher'
      const realm=spec.realm??this.defaultRealm
      const pt=pickSpawnPoint(this.player.position,taken,this.obstacles)
      taken.push(pt)
      const geo=new T.RingGeometry(.35,.80,24)
      geo.rotateX(-Math.PI/2)
      const color=realm==='heaven'?0x8beeff:realm==='earth'?0x8ce86b:0xff8c3a
      const ring=new T.Mesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false}))
      ring.position.set(pt.x,.035,pt.z)
      this.root.add(ring)
      this.spawning.push({type,realm,variant:slotIndex,slotIndex,pos:pt,timer:.65,ring})
    })
  }

  update(dt,enemies,bossAlive,onRechargeComplete){
    if(this.cleared)return

    for(let i=this.spawning.length-1;i>=0;i--){
      const s=this.spawning[i]
      s.timer-=dt
      s.ring.scale.setScalar(1+(.65-s.timer)*1.3)
      s.ring.material.opacity=Math.max(0,s.timer/.65)
      if(s.timer<=0){
        s.ring.removeFromParent()
        s.ring.geometry.dispose()
        s.ring.material.dispose()
        enemies.push(new Enemy(this.root,s.type,s.pos,s.realm,s.variant,s.slotIndex))
        this.spawning.splice(i,1)
      }
    }

    const anyEnemiesAlive=enemies.some(e=>e.alive)
    if(this.waveActive && !anyEnemiesAlive && this.spawning.length===0){
      this.waveActive=false
      onRechargeComplete?.()
    }

    if(!this.waveActive && !anyEnemiesAlive && this.spawning.length===0 && !bossAlive){
      this.cleared=true
    }
  }

  dispose(){
    for(const s of this.spawning){
      s.ring.removeFromParent()
      s.ring.geometry.dispose()
      s.ring.material.dispose()
    }
    this.spawning.length=0
  }
}