import * as T from 'three'

const sparkGeo=new T.BoxGeometry(.055,.055,.42)
const cutGeo=new T.PlaneGeometry(2.35,.22)
const ringGeo=new T.RingGeometry(.28,.55,24).rotateX(-Math.PI/2)

const PALETTES={
  light:{core:0xffe49e,rim:0xff9a3c},
  heavy:{core:0xffffff,rim:0xff5a1f},
  finisher:{core:0xfff4b8,rim:0xff3b1f},
  parry:{core:0xffffff,rim:0x5ceeff},
  break:{core:0xfff0a6,rim:0xffa822},
  detonate:{core:0xffffff,rim:0xff4d1a},
  hurt:{core:0xff4d4d,rim:0x990000}
}

// GPU-composited curved CRT TV bezel + static grain overlay (zero SVG filters, zero GPU readback)
function ensureCrtOverlay(){
  const oldSvg=document.getElementById('crt-barrel-svg')
  if(oldSvg)oldSvg.remove()
  const canvasEl=document.querySelector('canvas')
  if(canvasEl)canvasEl.style.filter='none'

  let crtEl=document.getElementById('dash-crt')
  if(!crtEl){
    const nc=document.createElement('canvas')
    nc.width=96;nc.height=96
    const nctx=nc.getContext('2d')
    const nimg=nctx.createImageData(96,96)
    for(let i=0;i<nimg.data.length;i+=4){
      const v=(Math.random()*255)|0
      nimg.data[i]=v;nimg.data[i+1]=v;nimg.data[i+2]=Math.min(255,v+24)
      nimg.data[i+3]=v>150?68:18
    }
    nctx.putImageData(nimg,0,0)
    const noiseUrl=nc.toDataURL()

    crtEl=document.createElement('div')
    crtEl.id='dash-crt'
    Object.assign(crtEl.style,{
      position:'fixed',
      inset:'-18px',
      pointerEvents:'none',
      zIndex:'4',
      opacity:'0',
      borderRadius:'64px',
      willChange:'opacity, transform',
      backgroundImage:`repeating-linear-gradient(0deg, rgba(0,0,0,0.26) 0px, rgba(0,0,0,0.26) 1px, transparent 1px, transparent 3px), url(${noiseUrl})`,
      backgroundSize:'100% 3px, 96px 96px',
      boxShadow:'inset 0 0 95px 28px rgba(0,0,0,0.92), inset 0 0 28px 6px rgba(110,243,255,0.28)',
      WebkitMaskImage:'radial-gradient(ellipse 76% 74% at 50% 50%, transparent 56%, rgba(0,0,0,0.65) 78%, #000 100%)',
      maskImage:'radial-gradient(ellipse 76% 74% at 50% 50%, transparent 56%, rgba(0,0,0,0.65) 78%, #000 100%)'
    })
    document.body.append(crtEl)
  }
  return crtEl
}

export function createCombatJuice(scene,camera){
  const root=new T.Group()
  scene.add(root)

  const speedEl=document.getElementById('speedlines')
  const flashEl=document.getElementById('flash')
  const streakEl=document.getElementById('streak')
  const crtEl=ensureCrtOverlay()

  const SPARK_COUNT=48
  const sparks=Array.from({length:SPARK_COUNT},()=>{
    const mat=new T.MeshBasicMaterial({color:0xffe49e,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false})
    const mesh=new T.Mesh(sparkGeo,mat)
    mesh.visible=false
    root.add(mesh)
    return {mesh,mat,vx:0,vy:0,vz:0,age:0,life:0,stretch:1}
  })
  let sparkCursor=0

  const CUT_COUNT=10
  const cuts=Array.from({length:CUT_COUNT},()=>{
    const mat=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
    const mesh=new T.Mesh(cutGeo,mat)
    mesh.visible=false
    root.add(mesh)
    return {mesh,mat,age:0,life:0,baseScale:1}
  })
  let cutCursor=0

  const RING_COUNT=10
  const rings=Array.from({length:RING_COUNT},()=>{
    const mat=new T.MeshBasicMaterial({color:0xff9a3c,transparent:true,opacity:0,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
    const mesh=new T.Mesh(ringGeo,mat)
    mesh.visible=false
    root.add(mesh)
    return {mesh,mat,age:0,life:0,maxScale:3}
  })
  let ringCursor=0

  const camKick=new T.Vector3()
  const camVel=new T.Vector3()
  let fovOffset=0, fovVel=0
  let flashAlpha=0, flashColor='255,220,160'
  let lineAlpha=0, lineSpin=0, lineColor='255,225,175'
  let crtBlend=0, staticTick=0
  let lastComboShown=0

  function triggerFlash(rgb,alpha){
    flashColor=rgb
    flashAlpha=Math.max(flashAlpha,alpha)
  }

  function triggerSpeedlines(rgb,alpha){
    lineColor=rgb
    lineAlpha=Math.max(lineAlpha,alpha)
  }

  function punchCamera(dirX,dirZ,kickStrength,fovPunch){
    camVel.x+=dirX*kickStrength
    camVel.z+=dirZ*kickStrength
    camVel.y-=Math.abs(kickStrength)*.22
    fovVel+=fovPunch
  }

  function spawnSpark(x,y,z,vx,vy,vz,color,life,stretch=1){
    const s=sparks[sparkCursor]
    sparkCursor=(sparkCursor+1)%SPARK_COUNT
    s.mesh.position.set(x,y,z)
    s.vx=vx;s.vy=vy;s.vz=vz
    s.age=0;s.life=life;s.stretch=stretch
    s.mat.color.setHex(color)
    s.mat.opacity=1
    s.mesh.visible=true
  }

  function spawnCut(x,y,z,angle,yaw,color,scale,life=.22){
    const c=cuts[cutCursor]
    cutCursor=(cutCursor+1)%CUT_COUNT
    c.mesh.position.set(x,y,z)
    c.mesh.rotation.set(0,yaw,angle)
    c.baseScale=scale
    c.age=0;c.life=life
    c.mat.color.setHex(color)
    c.mat.opacity=1
    c.mesh.scale.set(scale*.6,scale*1.5,1)
    c.mesh.visible=true
  }

  function spawnRing(x,z,color,maxScale,life=.32){
    const r=rings[ringCursor]
    ringCursor=(ringCursor+1)%RING_COUNT
    r.mesh.position.set(x,.08,z)
    r.maxScale=maxScale
    r.age=0;r.life=life
    r.mat.color.setHex(color)
    r.mat.opacity=.92
    r.mesh.scale.setScalar(.35)
    r.mesh.visible=true
  }

  function emit(ev){
    const pal=PALETTES[ev.type]??PALETTES.light
    const x=ev.x??0, y=ev.y??1.1, z=ev.z??0
    const dx=ev.dirX??0, dz=ev.dirZ??-1
    const yaw=Math.atan2(-dx,-dz)
    const slashRoll=ev.angle??.25

    if(ev.type==='light'){
      spawnCut(x,y,z,slashRoll,yaw,pal.core,.95,.18)
      spawnRing(x,z,pal.rim,1.6,.22)
      punchCamera(dx,dz,3.2,-6)
      triggerFlash('255,215,150',.08)
      for(let i=0;i<9;i++){
        const spread=(Math.random()-.5)*1.6
        const spd=6+Math.random()*8
        const ang=yaw+Math.PI*.5+spread
        spawnSpark(x,y,z,Math.sin(ang)*spd,2+Math.random()*5,Math.cos(ang)*spd,i%2?pal.core:pal.rim,.22+Math.random()*.12,1.1)
      }
    }else if(ev.type==='heavy'||ev.type==='finisher'||ev.type==='detonate'){
      const big=ev.type!=='heavy'
      spawnCut(x,y,z,slashRoll,yaw,pal.core,big?1.65:1.35,.26)
      if(big)spawnCut(x,y,z,-slashRoll+.6,yaw,pal.rim,1.35,.28)
      spawnRing(x,z,pal.rim,big?3.6:2.5,.32)
      punchCamera(dx,dz,big?8.5:6.0,big?-18:-12)
      triggerFlash('255,195,120',big?.24:.15)
      triggerSpeedlines('255,215,155',big?.45:.26)
      const count=big?20:14
      for(let i=0;i<count;i++){
        const ang=Math.random()*Math.PI*2
        const spd=7+Math.random()*12
        spawnSpark(x,y,z,Math.cos(ang)*spd,3+Math.random()*7,Math.sin(ang)*spd,i%2?pal.core:pal.rim,.28+Math.random()*.18,1.5)
      }
    }else if(ev.type==='parry'||ev.type==='break'){
      spawnCut(x,y,z,.78,yaw,pal.core,1.5,.28)
      spawnCut(x,y,z,-.78,yaw,pal.rim,1.5,.28)
      spawnRing(x,z,pal.rim,3.4,.34)
      punchCamera(-dx,-dz,7.5,-20)
      triggerFlash(ev.type==='parry'?'130,245,255':'255,220,110',.24)
      triggerSpeedlines(ev.type==='parry'?'140,245,255':'255,220,120',.45)
      for(let i=0;i<18;i++){
        const ang=Math.random()*Math.PI*2
        const spd=8+Math.random()*11
        spawnSpark(x,y,z,Math.cos(ang)*spd,2.5+Math.random()*6,Math.sin(ang)*spd,i%2?pal.core:pal.rim,.30+Math.random()*.16,1.4)
      }
    }else if(ev.type==='hurt'){
      spawnRing(x,z,pal.rim,2.8,.30)
      punchCamera(-dx,-dz,9.0,16)
      triggerFlash('255,45,45',.32)
      for(let i=0;i<14;i++){
        const ang=Math.random()*Math.PI*2
        const spd=5+Math.random()*9
        spawnSpark(x,y,z,Math.cos(ang)*spd,2+Math.random()*5,Math.sin(ang)*spd,pal.core,.26+Math.random()*.14,1.2)
      }
    }
  }

  function update(dt,rawDt,{active=false,dashing=false,phaseShift=false,combo=0,comboTimer=0,comboWindow=1}={}){
    for(const s of sparks){
      if(!s.mesh.visible)continue
      s.age+=dt
      if(s.age>=s.life){s.mesh.visible=false;continue}
      s.vy-=22*dt
      s.mesh.position.x+=s.vx*dt
      s.mesh.position.y=Math.max(.04,s.mesh.position.y+s.vy*dt)
      s.mesh.position.z+=s.vz*dt
      const t=1-s.age/s.life
      s.mat.opacity=t
      s.mesh.lookAt(s.mesh.position.x+s.vx,s.mesh.position.y+s.vy,s.mesh.position.z+s.vz)
      s.mesh.scale.set(t,t,s.stretch*(.4+t*1.4))
    }

    for(const c of cuts){
      if(!c.mesh.visible)continue
      c.age+=dt
      if(c.age>=c.life){c.mesh.visible=false;continue}
      const prog=c.age/c.life
      c.mat.opacity=1-prog*prog
      c.mesh.scale.set(c.baseScale*(.85+prog*.65),c.baseScale*(1.35-prog*1.15),1)
    }

    for(const r of rings){
      if(!r.mesh.visible)continue
      r.age+=dt
      if(r.age>=r.life){r.mesh.visible=false;continue}
      const prog=r.age/r.life
      const ease=1-(1-prog)*(1-prog)
      r.mat.opacity=(1-prog)*.9
      r.mesh.scale.setScalar(.35+ease*r.maxScale)
    }

    const kCam=110, dCam=14
    camVel.x+=(-kCam*camKick.x-dCam*camVel.x)*rawDt
    camVel.y+=(-kCam*camKick.y-dCam*camVel.y)*rawDt
    camVel.z+=(-kCam*camKick.z-dCam*camVel.z)*rawDt
    camKick.addScaledVector(camVel,rawDt)

    // Subtle camera zoom-in during dash (only -1.4° to -2.2° FOV), zooming smoothly back out on release
    const targetFov=phaseShift?-2.2:dashing?-1.4:0
    fovVel+=(140*(targetFov-fovOffset)-16*fovVel)*rawDt
    fovOffset+=fovVel*rawDt

    // Lightweight GPU-composited CRT bezel bend + edge static
    const targetCrt=active && (dashing || phaseShift)?(phaseShift?.88:.62):0
    crtBlend=T.MathUtils.damp(crtBlend,targetCrt,20,rawDt)
    if(crtEl){
      if(crtBlend>.01){
        staticTick=(staticTick+1)%8
        crtEl.style.opacity=crtBlend.toFixed(3)
        crtEl.style.backgroundPosition=`0 ${staticTick}px, ${(staticTick*29)%96}px ${(staticTick*47)%96}px`
        const bezelScale=1.03-crtBlend*.045
        crtEl.style.transform=`scale(${bezelScale.toFixed(4)})`
      }else{
        crtEl.style.opacity='0'
      }
    }

    if(active){
      if(speedEl){
        lineSpin=(lineSpin+rawDt*180)%360
        speedEl.style.opacity=lineAlpha.toFixed(3)
        speedEl.style.setProperty('--a',lineSpin.toFixed(1)+'deg')
        speedEl.style.setProperty('--c',lineColor)
      }
      if(flashEl){
        flashEl.style.background=flashAlpha>.005?`radial-gradient(circle at 50% 50%, rgba(${flashColor},${(flashAlpha*.40).toFixed(3)}) 0%, rgba(${flashColor},${flashAlpha.toFixed(3)}) 100%)`:'none'
      }
      if(streakEl){
        streakEl.hidden=combo<2
        if(combo>=2){
          const mult=1+Math.min(3,Math.floor(combo/4))
          streakEl.querySelector('b').textContent='×'+mult
          streakEl.querySelector('span').textContent=combo+' hit combo'
          streakEl.style.setProperty('--t',Math.max(0,Math.min(1,comboTimer/Math.max(.1,comboWindow))).toFixed(3))
          if(combo!==lastComboShown){
            lastComboShown=combo
            streakEl.classList.remove('bump');void streakEl.offsetWidth;streakEl.classList.add('bump')
          }
        }else{
          lastComboShown=0
        }
      }
    }
    flashAlpha=Math.max(0,flashAlpha-rawDt*2.4)
    lineAlpha=Math.max(0,lineAlpha-rawDt*2.8)
  }

  function applyCamera(camera,aimTarget){
    camera.position.add(camKick)
    aimTarget.addScaledVector(camKick,.45)
    camera.lookAt(aimTarget)
    const nextFov=56+fovOffset
    if(Math.abs(camera.fov-nextFov)>.02){
      camera.fov=nextFov
      camera.updateProjectionMatrix()
    }
  }

  function reset(){
    camKick.set(0,0,0);camVel.set(0,0,0)
    fovOffset=0;fovVel=0
    flashAlpha=0;lineAlpha=0;crtBlend=0;lastComboShown=0
    for(const s of sparks)s.mesh.visible=false
    for(const c of cuts)c.mesh.visible=false
    for(const r of rings)r.mesh.visible=false
    if(speedEl)speedEl.style.opacity='0'
    if(flashEl)flashEl.style.background='none'
    if(crtEl)crtEl.style.opacity='0'
    if(streakEl)streakEl.hidden=true
    if(camera.fov!==56){camera.fov=56;camera.updateProjectionMatrix()}
  }

  return {emit,update,applyCamera,reset}
}