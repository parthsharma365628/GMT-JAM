import * as T from 'three'

const styles={
  ember:{
    start:.34,tip:1.58,rate:28,snow:false,
    edge:[1.0,.42,.06],core:[1.0,.92,.45],
    sparkEdge:[1.0,.45,.08],sparkCore:[1.0,.94,.42],
    light:0xff9436
  },
  cinder:{
    start:.42,tip:1.86,rate:42,snow:false,
    edge:[1.0,.06,.01],core:[1.0,.78,.24],
    sparkEdge:[1.0,.08,.01],sparkCore:[1.0,.84,.22],
    light:0xff5518
  },
  seraphRapier:{
    start:.33,tip:1.52,rate:32,snow:true,
    edge:[.05,.45,.96],core:[.86,.98,1.0],
    sparkEdge:[.08,.52,.92],sparkCore:[.88,.98,1.0],
    light:0x5ce6ff
  }
}

const capacity=64
const trailSegments=22, trailLife=.24

function createTrail(scene){
  const positions=new Float32Array(trailSegments*6)
  const coordinates=new Float32Array(trailSegments*4)
  const geometry=new T.BufferGeometry()
  const vertices=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(coordinates,2).setUsage(T.DynamicDrawUsage)
  const indices=[]
  for(let i=0;i<trailSegments-1;i++){
    const a=i*2
    indices.push(a,a+1,a+2,a+1,a+3,a+2)
  }
  geometry.setAttribute('position',vertices)
  geometry.setAttribute('uv',uv)
  geometry.setIndex(indices)
  geometry.setDrawRange(0,0)

  const edgeColor=new T.Color(1,.42,.06)
  const coreColor=new T.Color(1,.92,.45)
  const boost={value:1}

  const material=new T.ShaderMaterial({
    uniforms:{edgeColor:{value:edgeColor},coreColor:{value:coreColor},boost},
    transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 trailUv;
      void main(){
        trailUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader:`
      uniform vec3 edgeColor;
      uniform vec3 coreColor;
      uniform float boost;
      varying vec2 trailUv;
      void main(){
        float width=trailUv.x;
        float age=trailUv.y;
        float ripple=0.5+0.5*sin(age*37.0+width*19.0);
        float rim=smoothstep(0.62,0.95,width);
        vec3 tint=mix(edgeColor,coreColor,rim*0.9+ripple*0.1);
        float opacity=smoothstep(0.02,0.65,width)*(1.0-smoothstep(0.95,1.0,width));
        float alpha=opacity*pow(1.0-age,1.35)*(0.68+0.32*ripple)*boost;
        gl_FragColor=vec4(tint*alpha*1.35,alpha);
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=5
  scene.add(mesh)
  const samples=Array.from({length:trailSegments},()=>({age:trailLife,base:new T.Vector3(),tip:new T.Vector3()}))
  let next=0,previousProgress=0

  return (dt,mount,style,progress,changed,heavyBoost=1)=>{
    if(changed || (progress>0 && progress<previousProgress)){
      for(const sample of samples)sample.age=trailLife
    }
    previousProgress=progress
    for(const sample of samples)sample.age+=dt
    if(style && progress>.10 && progress<.88){
      const sample=samples[next]
      const previous=samples[(next+trailSegments-1)%trailSegments]
      const tipScale=style.tip*(heavyBoost>1?1.18:1.0)
      sample.base.set(0,tipScale*.36,0).applyMatrix4(mount.matrixWorld)
      sample.tip.set(0,tipScale*1.08,0).applyMatrix4(mount.matrixWorld)
      if(previous.age>=trailLife || previous.tip.distanceToSquared(sample.tip)>.0004){
        sample.age=0
        next=(next+1)%trailSegments
      }
    }
    let count=0
    for(let i=0;i<trailSegments;i++){
      const sample=samples[(next+i)%trailSegments]
      if(sample.age>=trailLife)continue
      sample.base.toArray(positions,count*6)
      sample.tip.toArray(positions,count*6+3)
      const age=sample.age/trailLife
      coordinates.set([0,age,1,age],count*4)
      count++
    }
    if(style){
      edgeColor.setRGB(...style.edge)
      coreColor.setRGB(...style.core)
      boost.value=heavyBoost
    }
    geometry.setDrawRange(0,Math.max(0,count-1)*6)
    vertices.needsUpdate=uv.needsUpdate=true
  }
}

export function createSwordEffects(scene,player,renderer){
  const trail=createTrail(scene)
  const positions=new Float32Array(capacity*3)
  const appearances=new Float32Array(capacity*3)
  const geometry=new T.BufferGeometry()
  const positionAttribute=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage)
  const appearanceAttribute=new T.BufferAttribute(appearances,3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',positionAttribute)
  geometry.setAttribute('appearance',appearanceAttribute)

  const sparkEdge=new T.Color(1,.45,.08)
  const sparkCore=new T.Color(1,.94,.42)
  const uniforms={
    viewportHeight:{value:1},
    snow:{value:false},
    sparkEdge:{value:sparkEdge},
    sparkCore:{value:sparkCore}
  }
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float viewportHeight;
      attribute vec3 appearance;
      varying vec2 fadeAndTint;
      void main(){
        vec4 viewPosition=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*viewPosition;
        gl_PointSize=clamp(appearance.x*viewportHeight*projectionMatrix[1][1]/(2.0*max(0.1,-viewPosition.z)),1.0,42.0);
        fadeAndTint=appearance.yz;
      }
    `,
    fragmentShader:`
      uniform bool snow;
      uniform vec3 sparkEdge;
      uniform vec3 sparkCore;
      varying vec2 fadeAndTint;
      void main(){
        vec2 p=gl_PointCoord-0.5;
        float radius=length(p);
        float halo=1.0-smoothstep(0.06,0.50,radius);
        float core=1.0-smoothstep(0.025,0.15,radius);
        vec3 color;
        float opacity;
        if(snow){
          float angle=atan(p.y,p.x+0.0001)+fadeAndTint.y*6.283;
          float arms=pow(abs(cos(angle*3.0)),9.0)*(1.0-smoothstep(0.15,0.42,radius));
          color=mix(sparkEdge,sparkCore,max(core,arms));
          opacity=halo*0.25+max(core,arms)*0.75;
        }else{
          color=mix(sparkEdge,sparkCore,mix(core,1.0,fadeAndTint.y*0.3));
          opacity=halo*halo*0.65+core*0.35;
        }
        float a=opacity*fadeAndTint.x;
        gl_FragColor=vec4(color*a*1.3,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const points=new T.Points(geometry,material)
  points.frustumCulled=false
  points.visible=false
  scene.add(points)
  const glow=new T.PointLight(0xff641c,0,3.6)
  scene.add(glow)

  // Charge-ready ring flare at the weapon tip when holding LMB past threshold
  const chargeRing=new T.Mesh(
    new T.RingGeometry(.18,.34,24),
    new T.MeshBasicMaterial({color:0xffe484,transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending})
  )
  chargeRing.visible=false
  scene.add(chargeRing)

  const particles=Array.from({length:capacity},()=>({
    position:new T.Vector3(),velocity:new T.Vector3(),age:0,life:0,size:0,tint:0
  }))
  let lastBlade,next=0,credit=0
  const jitter=range=>(Math.random()-.5)*range

  return (dt,attackProgress,info={})=>{
    const mount=player.userData.weapon
    const blade=mount?.children[0]
    const style=styles[blade?.userData.swordModel]??styles.ember
    const changed=blade!==lastBlade
    if(changed){
      for(const particle of particles)particle.life=0
      credit=0
      lastBlade=blade
    }

    const animState=info.state??(attackProgress>0?'attack':'idle')
    const action=info.action??''
    const empowered=Boolean(info.empowered)
    const isHeavy=action.startsWith('heavy_')||action.startsWith('special_')||action==='dash_strike'
    const isCharging=animState==='charge'
    const heavyBoost=empowered?1.45:isHeavy?1.25:1.0

    points.visible=Boolean(mount)
    glow.intensity=0
    chargeRing.visible=false
    if(!mount){
      geometry.setDrawRange(0,0)
      trail(dt,null,null,0,changed,1)
      return
    }

    uniforms.snow.value=style.snow
    sparkEdge.setRGB(...style.sparkEdge)
    sparkCore.setRGB(...style.sparkCore)
    uniforms.viewportHeight.value=renderer.domElement.height
    mount.updateWorldMatrix(true,false)

    const swingProg=player.visible && animState==='attack'?attackProgress:0
    trail(dt,mount,style,swingProg,changed,heavyBoost)

    if(player.visible){
      glow.color.setHex(style.light)
      glow.position.set(0,.95,0).applyMatrix4(mount.matrixWorld)
      glow.intensity=(isCharging?.8+attackProgress*1.8:empowered?1.9:isHeavy?1.6:.95)

      if(isCharging){
        chargeRing.visible=true
        chargeRing.position.set(0,style.tip*.85,0).applyMatrix4(mount.matrixWorld)
        chargeRing.quaternion.copy(player.quaternion)
        const ready=attackProgress>=.42
        chargeRing.material.color.setHex(ready?0xfff2a8:style.light)
        chargeRing.material.opacity=ready?.92:.45+attackProgress*.4
        chargeRing.scale.setScalar(ready?1.35+Math.sin(attackProgress*45)*.2:.55+attackProgress*.8)
      }

      const rateMult=isCharging?2.2:empowered?1.8:isHeavy?1.5:1.0
      credit+=dt*style.rate*rateMult
      while(credit>=1){
        credit--
        const particle=particles[next]
        next=(next+1)%capacity
        particle.position.set(jitter(.18),T.MathUtils.lerp(style.start,style.tip,Math.random()),jitter(.16))
          .applyMatrix4(mount.matrixWorld)
        particle.velocity.set(jitter(.62),style.snow?-.42+Math.random()*.27:.65+Math.random()*.62,jitter(.62))
        particle.age=0
        particle.life=.34+Math.random()*(style.snow?.58:.34)
        particle.size=((style.snow?.11:.15)+Math.random()*(style.snow?.11:.18))*(isHeavy||empowered?1.25:1.0)
        particle.tint=Math.random()
      }
    }

    let count=0
    for(const particle of particles){
      particle.age+=dt
      if(particle.age>=particle.life)continue
      particle.position.addScaledVector(particle.velocity,dt)
      const progress=particle.age/particle.life
      const offset=count++*3
      particle.position.toArray(positions,offset)
      appearances[offset]=particle.size*(1-progress*.5)
      appearances[offset+1]=Math.min(1,progress*12)*(1-progress)**1.3
      appearances[offset+2]=particle.tint
    }
    geometry.setDrawRange(0,count)
    positionAttribute.needsUpdate=appearanceAttribute.needsUpdate=true
  }
}