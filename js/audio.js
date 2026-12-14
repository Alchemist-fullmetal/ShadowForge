'use strict';
class ArenaAudio {
  constructor(){this.on=false;this.ctx=null;this.buffers=new Map();this.voices=new Set();this.ambient=null;this.stage=null;this.paused=false;this.volume=.72;this.step=0;this.variantStep=0;this.next=0;this.counts={};}
  init(){
    if(this.ctx)return true;
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
    try{const c=this.ctx=new AC();
      this.master=c.createGain();this.master.gain.value=0;
      this.compressor=c.createDynamicsCompressor();this.compressor.threshold.value=-12;this.compressor.knee.value=12;this.compressor.ratio.value=6;this.compressor.attack.value=.003;this.compressor.release.value=.16;
      this.fx=c.createGain();this.amb=c.createGain();this.score=c.createGain();
      this.fx.connect(this.master);this.amb.connect(this.master);this.score.connect(this.master);this.master.connect(this.compressor).connect(c.destination);
      this.amb.gain.value=.22;this.score.gain.value=.22;
      return true;
    }catch(e){this.ctx=null;return false;}
  }
  setEnabled(on){if(!this.init())return false;this.on=!!on;if(on)this.ctx.resume().catch(()=>{});else this.stopStage();this.updateGain();return this.on;}
  toggle(){return this.setEnabled(!this.on);}
  setVolume(v){this.volume=Math.max(0,Math.min(1,Number(v)||0));this.updateGain();}
  updateGain(){if(this.ctx)this.master.gain.setTargetAtTime(this.on&&!this.paused?this.volume:0,this.ctx.currentTime,.025);}
  pause(on){this.paused=!!on;this.updateGain();}
  sample(name){
    if(this.buffers.has(name))return this.buffers.get(name);
    const raw=window.ARENA_PCM?.[name];if(!raw)return null;
    const bytes=atob(raw),b=this.ctx.createBuffer(1,bytes.length/2,window.ARENA_PCM_RATE),a=b.getChannelData(0);
    for(let i=0;i<a.length;i++){const v=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);a[i]=(v>=32768?v-65536:v)/32768;}
    this.buffers.set(name,b);return b;
  }
  play(name,vol=.5,pan=0,rate=1,delay=0,bus=this.fx){
    if(!this.on||this.paused||!this.ctx)return;
    const b=this.sample(name);if(!b)return;
    const c=this.ctx;if(this.voices.size>=32){const oldest=this.voices.values().next().value;this.voices.delete(oldest);try{oldest.stop();}catch{}}
    const o=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner?c.createStereoPanner():c.createGain();
    o.buffer=b;o.playbackRate.value=rate;g.gain.value=vol;if(p.pan)p.pan.value=Math.max(-1,Math.min(1,pan));
    o.connect(g).connect(p).connect(bus);this.voices.add(o);
    o.onended=()=>{this.voices.delete(o);o.disconnect();g.disconnect();p.disconnect();};
    o.start(c.currentTime+delay);this.counts[name]=(this.counts[name]||0)+1;
  }
  variant(name,vol,pan){this.play(name+(this.variantStep++%3),vol,pan,.96+Math.random()*.08);}
  tone(hz,end,dur,vol,type='sine',pan=0,delay=0,bus=this.fx){
    if(!this.on||this.paused||!this.ctx)return;
    const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain(),p=c.createStereoPanner?c.createStereoPanner():c.createGain();
    o.type=type;o.frequency.setValueAtTime(Math.max(20,hz),t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+dur);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,vol),t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    if(p.pan)p.pan.value=pan;o.connect(g).connect(p).connect(bus);o.onended=()=>{o.disconnect();g.disconnect();p.disconnect();};o.start(t);o.stop(t+dur+.01);
  }
  captureStream(){if(!this.ctx)return null;if(!this.capture){this.capture=this.ctx.createMediaStreamDestination();this.compressor.connect(this.capture);}return this.capture.stream;}
  setStage(id){
    if(this.stage===id&&this.ambient)return;
    this.stopStage();this.stage=id;if(!this.ctx||!this.on)return;
    const b=this.sample(id+'_ambient');if(!b)return;const o=this.ctx.createBufferSource();o.buffer=b;o.loop=true;o.connect(this.amb);o.start();this.ambient=o;
  }
  stopStage(){if(this.ambient){try{this.ambient.stop();}catch{}this.ambient.disconnect();this.ambient=null;}this.stage=null;}
  event(e,arena,cam=800){
    if(!this.on||this.paused)return;
    const p=Math.max(-.9,Math.min(.9,((e.p?.x??e.f?.x??cam)-cam)/760)),v=e.heavy||e.critical;
    switch(e.type){
      case 'step':this.variant(arena+'_step',.24,p);break;
      case 'land':this.play(arena+'_land',.62,p);break;
      case 'jump':this.variant('whoosh',.24,p);break;
      case 'attack':
        if(e.move==='elbow_rise')this.play('elbowSwing',.50,p);
        else if(e.move==='aerial_kick')this.play('aerialSweep',.57,p);
        else if(e.move==='sword_reverse'||e.move==='sword_cleave')this.play('reverseWhistle',.62,p);
        else if(e.kind==='blade')this.variant('slash',v?.66:.46,p);
        else if(e.kind==='bolt')this.play('charge',.32,p,1.18);
        else this.variant('whoosh',v?.51:.30,p);
        if(e.empowered)this.play('charge',.36,p,1.28);break;
      case 'bolt':this.play('bolt',.72,p);break;
      case 'arm':this.play('charge',.45,p);break;
      case 'guard':this.play(e.kind==='blade'?'steel':'block',.67,p);break;
      case 'slip':case 'dodge':this.play('evade',.38,p);break;
      case 'clashHit':case 'hit':case 'graze':case 'breach':
        if(e.type==='breach')this.play('breach',.8,p);
        else if(e.kind==='blade'){this.play(v?'steelHeavy':'steel',.57,p);this.variant(v?'heavy':'punch',.35,p);}
        else if(e.kind==='bolt')this.play('magicHit',.78,p);
        else if(e.move==='elbow_rise')this.play('elbowImpact',.76,p);
        else if(e.move==='aerial_kick')this.play('aerialImpact',.82,p);
        else if(e.kind==='foot')this.play('kick',v?.85:.56,p);
        else this.variant(v?'heavy':'punch',e.type==='graze'?.38:.73,p);
        break;
      case 'clash':this.play(e.kind==='hand'?'unarmedBind':'clash',.8,p);break;
      case 'bind':this.play(e.kind==='blade'?(v?'steelHeavy':'steel'):'block',.79,p);if(v)this.variant('heavy',.43,p);break;
      case 'beat':if(e.style==='reset')this.play('evade',.17,p,.88);else if(e.ids?.includes(1))this.tone(86,42,.24,.13,'sine',p);break;
      case 'filmSwing':this.variant(e.kind==='blade'?'slash':'whoosh',e.heavy?.63:.40,p);break;
      case 'filmReset':this.play('evade',.22,p,.95);break;
      case 'choose':this.play('select',.38,p);break;
      case 'reveal':this.play('reveal',.72,p);break;
      case 'release':this.play('release',.52,p);break;
      case 'round':this.play('round',.55,p);break;
      case 'end':this.play('end',.78,p);break;
      case 'prop':this.play(arena==='yard'||arena==='abbey'?'steel':'block',.20,p,1.4);break;
    }
  }
  music(stage,mute){
    if(!this.on||this.paused||mute)return;
    const now=this.ctx.currentTime;if(now<this.next)return;this.next=now+.48;
    const seq=[1,0,1.5,1.2,1,0,1.333,1.5,1.125,0,1.5,1.333,1,0,1.5,2],s=this.step++,n=seq[s%seq.length];
    if(n)this.tone(stage.root*n,stage.root*n*.998,.58,.15,'sine',(s%4-1.5)*.18,0,this.score);
    if(s%4===0)this.tone(65,28,.24,.18,'sine',0,0,this.score);
  }
}
if(typeof module!=='undefined')module.exports=ArenaAudio;
