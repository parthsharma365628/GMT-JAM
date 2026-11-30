import {attachWeaponModel} from './weapon-models.js'
import {sword,greatsword,rapier} from './world.js'

// Core 3-weapon arsenal: each weapon has 3 Light moves (tap LMB), 3 Charged Heavy moves (hold LMB),
// a Dash-Strike, and an independent-cooldown RMB Special.
export const WEAPONS=[
  {
    id:'ember_blade',
    name:'Ember Blade',
    unlockType:'starter',
    price:0,
    element:'solar',
    role:'Duelist · Detonator',
    color:'#ffb347',
    desc:'Swift balanced blade. Deflects fireballs and detonates Burning enemies.',
    armorBreak:1.0,
    lightCombo:[
      {anim:'attack_1',dur:.36,dmg:10,range:3.1,arc:.15,winStart:.10,winEnd:.26,step:4.5,kb:3.0,stop:.04,shake:.16},
      {anim:'attack_2',dur:.36,dmg:12,range:3.2,arc:.15,winStart:.10,winEnd:.26,step:5.0,kb:3.5,stop:.04,shake:.18},
      {anim:'attack_3',dur:.48,dmg:18,range:3.5,arc:-.15,winStart:.14,winEnd:.34,step:7.0,kb:11.0,stop:.07,shake:.32,detonate:true}
    ],
    heavyCombo:[
      {anim:'heavy_1',dur:.52,dmg:20,range:3.8,arc:.32,winStart:.16,winEnd:.36,step:9.5,kb:8.0,stop:.065,shake:.28,armorDmg:18},
      {anim:'heavy_2',dur:.54,dmg:24,range:3.6,arc:-.35,winStart:.16,winEnd:.38,step:5.5,kb:10.0,stop:.075,shake:.34,armorDmg:22},
      {anim:'heavy_3',dur:.64,dmg:32,range:4.0,arc:-.25,winStart:.20,winEnd:.44,step:8.0,kb:16.0,stop:.095,shake:.46,armorDmg:30,detonate:true}
    ],
    dashStrike:{anim:'dash_strike',dur:.34,dmg:15,range:3.8,arc:.15,winStart:.05,winEnd:.26,step:9.0,kb:7.5,stop:.055,shake:.26},
    special:{
      anim:'special_spin',dur:.54,dmg:22,range:3.6,arc:-1.1,winStart:.12,winEnd:.42,step:3.5,kb:11.0,stop:.07,shake:.34,
      cd:2.0,deflect:true,detonate:true,proj:{speed:19,dmg:16,life:.70,color:0xffd470}
    },
    createMesh:parent=>{
      if(!attachWeaponModel(parent,'ember'))sword(parent,0,0,0)
    }
  },
  {
    id:'cinder_greatsword',
    name:'Cinder Greatsword',
    unlockType:'box',
    price:0,
    element:'fire',
    role:'Bruiser · Burn & Shatter',
    color:'#ff5a36',
    desc:'Lucky Box drop. Ignites enemies, shatters Brittle targets, and cracks Obsidian Armor.',
    armorBreak:2.2,
    lightCombo:[
      {anim:'attack_1',dur:.48,dmg:16,range:3.5,arc:0,winStart:.14,winEnd:.34,step:4.0,kb:6.0,stop:.055,shake:.24,armorDmg:14},
      {anim:'attack_2',dur:.50,dmg:19,range:3.6,arc:-.1,winStart:.14,winEnd:.36,step:4.5,kb:7.5,stop:.06,shake:.28,armorDmg:16},
      {anim:'attack_3',dur:.62,dmg:28,range:4.1,arc:-.35,winStart:.20,winEnd:.44,step:7.0,kb:17.0,stop:.095,shake:.48,armorDmg:26,shatter:true}
    ],
    heavyCombo:[
      {anim:'heavy_1',dur:.64,dmg:28,range:4.2,arc:-.25,winStart:.22,winEnd:.46,step:6.5,kb:14.0,stop:.09,shake:.42,armorDmg:34,shatter:true},
      {anim:'heavy_2',dur:.68,dmg:34,range:4.3,arc:-1.1,winStart:.22,winEnd:.50,step:4.5,kb:16.0,stop:.10,shake:.48,armorDmg:38,shatter:true},
      {anim:'heavy_3',dur:.78,dmg:44,range:4.6,arc:-.45,winStart:.28,winEnd:.56,step:8.5,kb:24.0,stop:.12,shake:.60,armorDmg:50,shatter:true,slamRing:true}
    ],
    dashStrike:{anim:'dash_strike',dur:.42,dmg:22,range:4.1,arc:.05,winStart:.08,winEnd:.32,step:8.5,kb:11.0,stop:.07,shake:.34,armorDmg:20},
    special:{
      anim:'special_slam',dur:.66,dmg:38,range:4.8,arc:-1.1,winStart:.26,winEnd:.52,step:6.5,kb:22.0,stop:.11,shake:.56,
      cd:2.4,deflect:true,armorDmg:45,shatter:true,slamRing:true
    },
    createMesh:parent=>{
      if(!attachWeaponModel(parent,'cinder'))greatsword(parent)
    }
  },
  {
    id:'seraph_rapier',
    name:'Seraph Rapier',
    unlockType:'shop',
    price:250,
    element:'ice',
    role:'Assassin · Chill & Crit',
    color:'#6ef3ff',
    desc:'Shop exclusive. Rapid fencing thrusts that Chill enemies, making them Brittle (+50% heavy dmg).',
    armorBreak:.75,
    lightCombo:[
      {anim:'attack_1',dur:.28,dmg:8,range:3.4,arc:.35,winStart:.07,winEnd:.20,step:5.5,kb:2.0,stop:.025,shake:.10},
      {anim:'attack_2',dur:.28,dmg:9,range:3.5,arc:.35,winStart:.07,winEnd:.20,step:6.0,kb:2.5,stop:.025,shake:.12},
      {anim:'attack_3',dur:.38,dmg:15,range:3.9,arc:.22,winStart:.10,winEnd:.27,step:9.0,kb:9.0,stop:.05,shake:.26}
    ],
    heavyCombo:[
      {anim:'heavy_1',dur:.42,dmg:18,range:4.4,arc:.36,winStart:.12,winEnd:.30,step:12.5,kb:7.0,stop:.055,shake:.24,armorDmg:15},
      {anim:'heavy_2',dur:.46,dmg:22,range:3.8,arc:-.25,winStart:.14,winEnd:.34,step:6.5,kb:9.0,stop:.06,shake:.28,armorDmg:18},
      {anim:'heavy_3',dur:.54,dmg:30,range:4.7,arc:.32,winStart:.16,winEnd:.40,step:14.0,kb:13.0,stop:.085,shake:.38,armorDmg:25}
    ],
    dashStrike:{anim:'dash_strike',dur:.28,dmg:20,range:4.5,arc:.3,winStart:.04,winEnd:.22,step:12.0,kb:8.0,stop:.06,shake:.30},
    special:{
      anim:'special_thrust',dur:.42,dmg:28,range:5.2,arc:.35,winStart:.08,winEnd:.32,step:15.0,kb:13.0,stop:.08,shake:.38,
      cd:1.8,deflect:true,armorDmg:22
    },
    createMesh:parent=>{
      if(!attachWeaponModel(parent,'seraphRapier'))rapier(parent)
    }
  }
]

// Reclaiming a Guardian's fallen sword grants a permanent run-wide passive blessing
// that empowers all three weapons rather than adding redundant sword clones to the wheel.
export const GUARDIAN_BLESSINGS={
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
    id:'seraphic_wrath',
    name:'Seraphic Wrath',
    sword:'Crownblade of Heaven',
    color:'#ffd35e',
    desc:'Thermal Detonations and Brittle Shatters deal +35% bonus damage and strike a wider radius.'
  }
}