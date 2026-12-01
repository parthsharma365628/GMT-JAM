class SoundEngine{
  constructor(){
    this.ctx=null
    this.muted=localStorage.getItem('gmt-jam.mute')==='1'
    this.noiseBuffer=null
    this.windGain=null
    this.windFilter=null
    this.lastDashSfx=0
  }

  ensure(){
    if(this.muted)return null
    if(!this.ctx){
      const AC=window.AudioContext||window.webkitAudioContext
      if(!AC)return null
      this.ctx=new AC()
      this.buildNoise()
      this.buildWind()
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{})
    return this.ctx
  }

  buildNoise(){
    const ctx=this.ctx
    const len=ctx.sampleRate*1.5
    const buf=ctx.createBuffer(1,len,ctx.sampleRate)
    const data=buf.getChannelData(0)
    for(let i=0;i<len;i++)data[i]=Math.random()*2-1
    this.noiseBuffer=buf
  }

  buildWind(){
    const ctx=this.ctx
    if(!ctx||!this.noiseBuffer)return
    const src=ctx.createBufferSource()
    src.buffer=this.noiseBuffer
    src.loop=true

    const filter=ctx.createBiquadFilter()
    filter.type='bandpass'
    filter.frequency.value=320
    filter.Q.value=2.4

    const gain=ctx.createGain()
    gain.gain.value=0

    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start()

    this.windFilter=filter
    this.windGain=gain
  }

  toggleMute(){
    this.muted=!this.muted
    localStorage.setItem('gmt-jam.mute',this.muted?'1':'0')
    if(this.muted && this.windGain && this.ctx){
      this.windGain.gain.setTargetAtTime(0,this.ctx.currentTime,.03)
    }
    return this.muted
  }

  tone(freq,endFreq,dur,type='sine',vol=.14,delay=0){
    const ctx=this.ensure()
    if(!ctx)return
    const t=ctx.currentTime+delay
    const osc=ctx.createOscillator()
    const gain=ctx.createGain()
    osc.type=type
    osc.frequency.setValueAtTime(Math.max(20,freq),t)
    if(endFreq && endFreq!==freq){
      osc.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),t+dur)
    }
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.linearRampToValueAtTime(vol,t+Math.min(.015,dur*.25))
    gain.gain.exponentialRampToValueAtTime(.0001,t+dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t+dur+.02)
  }

  noise(dur,filterType='bandpass',startFreq=900,endFreq=300,vol=.16,q=1.4,delay=0){
    const ctx=this.ensure()
    if(!ctx||!this.noiseBuffer)return
    const t=ctx.currentTime+delay
    const src=ctx.createBufferSource()
    src.buffer=this.noiseBuffer

    const filter=ctx.createBiquadFilter()
    filter.type=filterType
    filter.Q.value=q
    filter.frequency.setValueAtTime(Math.max(40,startFreq),t)
    if(endFreq && endFreq!==startFreq){
      filter.frequency.exponentialRampToValueAtTime(Math.max(40,endFreq),t+dur)
    }

    const gain=ctx.createGain()
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.linearRampToValueAtTime(vol,t+Math.min(.012,dur*.2))
    gain.gain.exponentialRampToValueAtTime(.0001,t+dur)

    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(t)
    src.stop(t+dur+.02)
  }

  // --- RUNNER SFX ---
  wind(amount=0){
    if(this.muted||!this.ctx||!this.windGain)return
    const t=this.ctx.currentTime
    const clamped=Math.max(0,Math.min(1,amount))
    this.windGain.gain.setTargetAtTime(clamped*.055,t,.08)
    if(this.windFilter){
      this.windFilter.frequency.setTargetAtTime(260+clamped*520,t,.08)
    }
  }

  jump(){
    this.tone(190,460,.16,'sine',.13)
    this.noise(.11,'highpass',700,1400,.06,.9)
  }

  land(impact=1){
    const mag=Math.min(1.4,Math.max(.4,impact))
    this.tone(115*mag,42,.15,'triangle',.16*mag)
    this.noise(.10,'lowpass',420,120,.10*mag,1.0)
  }

  coin(streak=1){
    const pitch=580+Math.min(14,streak)*28
    this.tone(pitch,pitch*1.48,.14,'sine',.12)
    this.tone(pitch*1.5,pitch*2,.12,'triangle',.07,.045)
  }

  chest(){
    this.tone(440,660,.16,'triangle',.14,0)
    this.tone(660,880,.18,'triangle',.14,.08)
    this.tone(880,1320,.26,'sine',.15,.16)
  }

  milestone(){
    this.tone(392,523,.18,'triangle',.12,0)
    this.tone(523,784,.28,'sine',.13,.10)
  }

  tier(mult=2){
    const base=440+mult*55
    this.tone(base,base*1.25,.14,'sawtooth',.08,0)
    this.tone(base*1.25,base*1.5,.20,'triangle',.11,.07)
  }

  close(){
    this.noise(.16,'bandpass',1600,650,.11,2.2)
    this.tone(680,920,.11,'sine',.08)
  }

  death(){
    this.tone(240,55,.42,'sawtooth',.16,0)
    this.noise(.36,'lowpass',550,90,.16,1.1)
  }

  // --- DUNGEON COMBAT & BOSS SFX ---
  slash(heavy=false){
    if(heavy){
      this.noise(.24,'bandpass',980,210,.22,1.6)
      this.tone(175,68,.22,'sawtooth',.12)
    }else{
      this.noise(.14,'bandpass',1450,380,.16,1.8)
      this.tone(260,115,.12,'triangle',.09)
    }
  }

  hit(heavy=false,armored=false){
    if(armored){
      this.tone(520,190,.14,'square',.13)
      this.noise(.11,'bandpass',2200,800,.14,3.0)
      return
    }
    if(heavy){
      this.tone(130,38,.26,'sawtooth',.20)
      this.tone(95,32,.30,'sine',.22)
      this.noise(.18,'lowpass',900,160,.20,1.1)
    }else{
      this.tone(190,62,.14,'triangle',.15)
      this.noise(.10,'bandpass',1100,260,.14,1.3)
    }
  }

  parry(){
    this.tone(1180,1760,.26,'sine',.18,0)
    this.tone(1760,2340,.34,'triangle',.14,.03)
    this.tone(120,44,.28,'sine',.20,0)
    this.noise(.16,'highpass',2400,1200,.14,2.5)
  }

  dash(){
    const ctx=this.ensure()
    if(!ctx)return
    if(ctx.currentTime-this.lastDashSfx<.24)return
    this.lastDashSfx=ctx.currentTime
    this.tone(220,580,.20,'sine',.11)
    this.noise(.22,'bandpass',650,1900,.11,2.4)
  }

  special(){
    this.tone(280,740,.28,'sawtooth',.13,0)
    this.tone(420,960,.32,'sine',.14,.05)
    this.noise(.26,'bandpass',1500,450,.18,1.5)
  }

  potion(){
    this.tone(420,630,.14,'sine',.13,0)
    this.tone(630,840,.18,'sine',.14,.08)
    this.tone(840,1050,.22,'triangle',.12,.16)
  }

  equip(){
    this.tone(520,780,.11,'triangle',.11,0)
    this.noise(.09,'highpass',1800,900,.09,2.2)
  }

  bossWarn(){
    this.tone(330,495,.22,'sawtooth',.12,0)
    this.tone(495,660,.26,'sine',.13,.12)
  }

  bossSlam(){
    this.tone(98,28,.45,'sawtooth',.24,0)
    this.tone(72,24,.50,'sine',.26,0)
    this.noise(.38,'lowpass',480,75,.24,1.0)
  }

  meteor(){
    this.tone(140,34,.38,'triangle',.20,0)
    this.noise(.32,'lowpass',620,110,.20,1.2)
  }

  revive(){
    // Deep demonic Pact with the Devil chord + rising abyssal roar
    this.tone(75,42,.95,'sawtooth',.22,0)
    this.tone(112,63,.95,'sawtooth',.18,.08)
    this.tone(220,440,.85,'triangle',.14,.25)
    this.noise(.90,'bandpass',240,980,.22,1.6,.05)
  }

  portal(){
    this.tone(320,640,.30,'sine',.12,0)
    this.tone(480,960,.36,'triangle',.11,.10)
  }
}

export const sfx=new SoundEngine()