import * as T from 'three'
import {box,sword} from './world.js'

// Custom weapons for From Hell to Heaven. main.js imports WEAPONS and adds them
// to the built-in catalog (Ember Blade, Cinder Greatsword, Seraph Rapier).
// Combat numbers follow the format in Integration_guide.md. Tweak freely.
//
// Converted from the standalone sword.js / spear.js prototypes:
//   sword.js  damage 25, 400 ms cooldown -> quick 3-hit combo, finisher deals 25
//   spear.js  damage 35, 0.8 s cooldown  -> slower, longer-reach combo, finisher deals 35

// Spear model: grip at the origin, shaft and tip along +Y (same as the sword helpers in world.js).
function spearMesh(parent){
  const g=new T.Group()
  parent.add(g)
  box(g,0,.55,0,.09,2.0,.09,0x8a5a2b)       // wooden shaft
  box(g,0,1.62,0,.16,.1,.16,0x4a4a52)        // collar under the head
  const tip=new T.Mesh(
    new T.ConeGeometry(.12,.55,4),
    new T.MeshStandardMaterial({color:0xd9e2ec,metalness:.5,roughness:.35,flatShading:true})
  )
  tip.position.set(0,1.95,0)
  g.add(tip)
  box(g,0,-.5,0,.13,.14,.13,0x4a4a52)        // butt cap
  return g
}

export const WEAPONS=[
  {
    id:'hero_blade',name:"Hero's Blade",unlockType:'box',price:0,
    desc:'Lucky Box drop · Fast, even swings.',
    combo:[
      {anim:'attack_1',dur:.36,dmg:14,range:3.2,arc:.15,winStart:.10,winEnd:.26,step:4.5,kb:3.0,stop:.045,shake:.18},
      {anim:'attack_2',dur:.36,dmg:16,range:3.3,arc:.15,winStart:.10,winEnd:.26,step:5.0,kb:3.5,stop:.045,shake:.20},
      {anim:'attack_3',dur:.52,dmg:25,range:3.6,arc:-.2,winStart:.16,winEnd:.36,step:7.5,kb:12.0,stop:.08,shake:.40}
    ],
    dashStrike:{anim:'dash_strike',dur:.34,dmg:18,range:3.8,arc:.15,winStart:.05,winEnd:.26,step:9.0,kb:7.5,stop:.06,shake:.28},
    special:{anim:'special_spin',dur:.54,dmg:24,range:3.5,arc:-1.1,winStart:.12,winEnd:.42,step:3.5,kb:11.0,stop:.07,shake:.34,cd:2.0,deflect:true},
    createMesh:parent=>{sword(parent,0,0,0,0xc0c0c0,0x4a6fa5)}
  },
  {
    id:'iron_spear',name:'Iron Spear',unlockType:'shop',price:200,
    desc:'Shop exclusive · Long reach, slow heavy thrusts.',
    combo:[
      {anim:'attack_1',dur:.50,dmg:20,range:4.2,arc:.4,winStart:.14,winEnd:.30,step:5.5,kb:5.0,stop:.05,shake:.20},
      {anim:'attack_2',dur:.50,dmg:22,range:4.3,arc:.4,winStart:.14,winEnd:.30,step:6.0,kb:5.5,stop:.05,shake:.22},
      {anim:'attack_3',dur:.66,dmg:35,range:4.8,arc:.3,winStart:.20,winEnd:.40,step:9.0,kb:15.0,stop:.09,shake:.44}
    ],
    dashStrike:{anim:'dash_strike',dur:.40,dmg:26,range:4.8,arc:.35,winStart:.06,winEnd:.30,step:10.5,kb:9.0,stop:.07,shake:.30},
    special:{anim:'special_thrust',dur:.56,dmg:40,range:5.2,arc:.35,winStart:.12,winEnd:.40,step:13.0,kb:16.0,stop:.09,shake:.40,cd:1.6,deflect:true},
    createMesh:spearMesh
  }
]
