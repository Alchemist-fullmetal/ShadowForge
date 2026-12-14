'use strict';
const Combat = (() => {
  const D=typeof require==='function'?require('./roster.js'):ArenaData;
  const M=typeof require==='function'?require('./motion.js'):Motion;
  const cap=(n,max=100)=>M.clamp(n,0,max);
  function rng(seed) {
    let x=seed>>>0;
    return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296;};
  }
  // Rows and columns follow the four displayed selections. Equal choices bind.
  const matrix=[[0,1,-1,1],[-1,0,1,1],[1,-1,0,-1],[-1,-1,1,0]];
  function imprint(cards,wins) {
    const v=[0,0,0,0];
    cards.forEach((id,i)=>v[id]+=D.slots[i]/5);
    const duration=8+.8*wins;
    return {v,wins,time:duration,duration,exchanges:3};
  }
  function plan(left,right) {
    const beats=left.map((id,i)=>matrix[id][right[i]]);
    const wins=[beats.filter(x=>x>0).length,beats.filter(x=>x<0).length];
    return {beats,wins,effects:[imprint(left,wins[0]),imprint(right,wins[1])]};
  }
  function modifiers(f) {
    const e=f.effect, t=e?e.time/e.duration:0;
    const [s,c,g,r]=e?e.v:[0,0,0,0];
    return {off:t*(.15*s-.15*g-.15*r),def:0,recover:t*.35*r,chip:t*(.32*g-.15*s),
      cost:t*.20*c,stress:t*(.25*s-.25*g),commit:0,
      crit:t*.15*c,stressDealt:t*.20*c,heavyStress:t*.20*g,decay:t*.30*r,
      forward:t*.10*r,cancel:t*.12*s,whiff:t*.04*c};
  }
  function actor(id,x,dir,data) {
    const f={id,x,dir,y:0,vy:0,hp:100,stamina:100,energy:45,stress:0,guard:false,armed:false,
      hit:0,evade:0,evadeDir:dir,evadeLength:.39,attack:null,pending:null,chain:null,chainTime:0,history:[],
      quiet:2,flash:0,effect:null,clip:D.fighters[id].stance,stance:D.fighters[id].stance,
      phase:0,fade:0,loop:true,points:new Float32Array(45),oldPoints:new Float32Array(45),sole:0,
      brain:{delay:0,move:0,guard:0},stepTime:0,streak:0,streakTime:0};
    M.sample(f,data,0);return f;
  }
  function create(data,{left='titan',right='phantom',mode='fight',arena='mere',seed=1,level='normal',repeatPenalty=.16}={}) {
    return {data,f:[actor(left,530,1,data),actor(right,1070,-1,data)],mode,arena,level,random:rng(seed),
      seed,time:99,elapsed:0,events:[],bolts:[],clash:null,cooldown:2,result:null,stop:0,repeatPenalty,
      stats:{hits:0,guards:0,perfect:0,graze:0,clashes:0,starts:0,whiffs:0}};
  }
  function emit(g,type,extra={}) {g.events.push({type,...extra});}
  function arm(f) {if(f.energy>=26) f.armed=true;}
  function inputMove(f,key) {
    const d=D.fighters[f.id];
    if(f.armed && f.energy>=26) return d.power;
    if(f.chainTime>0 && f.chain==='left' && key==='up') return f.id==='phantom'?'sword_reverse':'elbow_rise';
    if(f.chainTime>0 && f.chain==='up' && key==='down') return f.id==='phantom'?'sword_cleave':'aerial_kick';
    if(f.chainTime>0 && f.chain==='down' && key==='up') return d.heavy;
    if(f.chainTime>0 && f.chain==='right' && key==='left') return f.id==='phantom'?'combo':'hook';
    return {right:d.light,left:f.id==='phantom'?'slash':'cross',up:d.heavy,down:'kick'}[key];
  }
  function attack(g,f,key) {
    if(!['left','right','up','down'].includes(key))return false;
    if(f.attack || f.hit>0 || f.evade>0) {f.pending={key,ttl:.22};return false;}
    let name=inputMove(f,key), base=D.moves[name], mod=modifiers(f);
    const powered=f.armed&&f.energy>=26;
    const repeats=f.history.filter(h=>h.name===name).length;
    const fatigue=1-f.stamina/100;
    const cost=base.cost*(1+.30*fatigue+.12*repeats+mod.cost)*(f.id==='titan'?.90:1);
    const effort=Math.min(1,f.stamina/cost);
    const time=base.time*(1+.18*fatigue+.13*(1-effort)+mod.commit+
      g.repeatPenalty*repeats*(.25+.75*fatigue));
    const powerScale=powered?(f.id==='viper'?1.75:1.2):1;
    const damage=base.damage*powerScale*(1-.31*(1-effort))/
      (1+g.repeatPenalty*repeats);
    f.stamina=cap(f.stamina-cost);if(powered)f.energy-=26;
    f.armed=false;f.guard=false;f.quiet=0;f.chain=key;f.chainTime=time+.46;
    f.attack={name,spec:base,time,t:0,damage,powered,heavy:powered||base.heavy,spent:false,prev:[],dir:f.dir};
    f.history.push({name,ttl:2.65});f.pending=null;
    M.change(f,name,false,true);g.stats.starts++;emit(g,'attack',{f,kind:base.kind,heavy:f.attack.heavy,empowered:powered,move:name});
    return true;
  }
  function dodgeResponse(g,f,o,cmd={}){
    const gap=Math.abs(o.x-f.x),a=o.attack;
    if(a&&!a.spent&&gap<310&&o.phase<a.spec.close){
      const spec=a.spec;
      if(spec.kind==='blade'||spec.kind==='bolt')return {kind:'retreat',clip:'roll',dir:-f.dir};
      const probe={...o,points:new Float32Array(45),oldPoints:new Float32Array(45),fade:0,fadeLength:0,phase:Math.max(o.phase,(spec.open+spec.close)/2),loop:false};
      M.sample(probe,g.data,0);
      const joint=spec.kind==='foot'?[4,5]:[2,3];
      const height=Math.min(...joint.map(j=>M.point(probe,j).y));
      const waist=M.point(f,1).y;
      if(spec.kind==='foot'&&height>waist+12)return {kind:'leap',clip:'air',dir:-f.dir};
      if(spec.kind==='hand'&&height<waist-12)return {kind:'duck',clip:'crouch',dir:-f.dir};
      return {kind:'retreat',clip:'roll',dir:-f.dir};
    }
    return {kind:'retreat',clip:'roll',dir:cmd.move||(gap<340?-f.dir:f.dir)};
  }
  const actorState=(f,cmd)=>{
    if(f.attack)return 'action.attack';
    if(f.hit>0)return 'action.reaction';
    if(f.evade>0)return 'action.evade';
    if(f.y>0)return 'motion.air';
    if(cmd.dodge)return 'action.evadeStart';
    if(cmd.jump)return 'motion.launch';
    if(cmd.guard)return 'motion.ground.guard';
    if(cmd.move)return 'motion.ground.travel';
    return 'motion.ground.stance';
  };
  function tickActor(g,f,cmd,dt) {
    const mod=modifiers(f), d=D.fighters[f.id];
    if(f.effect){f.effect.time-=dt;if(f.effect.time<=0)f.effect=null;}
    f.hit=cap(f.hit-dt);f.flash=cap(f.flash-dt);f.evade=cap(f.evade-dt);
    f.chainTime=cap(f.chainTime-dt);f.streakTime=cap(f.streakTime-dt);f.quiet+=dt;
    f.history=f.history.filter(h=>(h.ttl-=dt)>0);
    if(f.pending && (f.pending.ttl-=dt)<=0)f.pending=null;
    if(cmd.arm){const was=f.armed;arm(f);if(f.armed&&!was)emit(g,'arm',{f});}
    if(cmd.key)attack(g,f,cmd.key);
    else if(f.pending && !f.attack && !f.evade && !f.hit)attack(g,f,f.pending.key);
    f.guard=false;
    if(f.y || f.vy){f.y+=f.vy*dt;f.vy-=1040*dt;if(f.y<=0){f.y=f.vy=0;emit(g,'land',{f});}}
    const state=actorState(f,cmd);
    if(state==='action.attack') {
      const a=f.attack,prior=cap((a.t/a.time-.12)/.46,1);
      a.t+=dt;f.phase=cap(a.t/a.time,1);
      const next=cap((f.phase-.12)/.46,1);
      f.x+=a.dir*a.spec.step*(smooth(next)-smooth(prior));
      if(a.t>=a.time-(a.spent?a.time*(1-a.spec.close)*mod.cancel:0)+(a.spent?0:mod.whiff)){if(!a.spent)g.stats.whiffs++;f.attack=null;M.change(f,f.stance);}
    } else if(state==='action.reaction') {f.phase+=dt*1.7;}
    else if(state==='action.evade') {
      f.phase=1-f.evade/f.evadeLength;
      const progress=f.phase, velocity=(f.evadeKind==='duck'?72:f.evadeKind==='leap'?115:345)*(.74+.26*f.stamina/100);
      f.x+=f.evadeDir*velocity*Math.sin(Math.PI*progress)*1.57*D.stages[g.arena].grip*dt;
    } else if(state==='action.evadeStart') {
      const rival=g.f[0]===f?g.f[1]:g.f[0];
      const response=dodgeResponse(g,f,rival,cmd);
      f.evadeDir=response.dir;f.evadeKind=response.kind;
      f.evadeLength=.39;f.evade=f.evadeLength;f.stamina=cap(f.stamina-13);f.quiet=0;
      if(response.kind==='leap'){f.y=1;f.vy=235;}
      M.change(f,response.clip,false,true);emit(g,'step',{f});
    } else if(state==='motion.launch') {
      f.vy=440;f.y=1;M.change(f,'air');emit(g,'jump',{f});
    } else {
      f.guard=state==='motion.ground.guard';
      const foe=g.f[0]===f?g.f[1]:g.f[0];
      f.cover=f.guard && foe.attack?.spec.kind==='foot'?'low':f.guard && foe.attack?.heavy?'high':'center';
      const coverClip=f.cover==='low'?'crouch':f.id==='phantom'&&f.cover!=='high'?'guard':'block';
      const clip=f.guard?coverClip:state==='motion.air'?'air':state==='motion.ground.travel'?'walk':f.id==='void'&&f.armed?'spell_charge':f.stance;
      M.change(f,clip,clip!=='spell_charge'&&(!f.guard||f.id==='phantom'));
      const length=g.data[f.id].clips[clip].duration;
      f.phase+=dt/length*(cmd.move&&cmd.move!==f.dir?-.95:1);
      if(f.guard && f.id!=='phantom')f.phase=Math.min(f.phase,.49);
      if(cmd.move && !f.guard) {
        f.x+=cmd.move*d.speed*(f.y?.72:1)*(cmd.move===f.dir?1-mod.forward:1)*D.stages[g.arena].grip*dt;
        f.stepTime+=dt;if(!f.y && f.stepTime>.34){f.stepTime=0;emit(g,'step',{f});}
      }
    }
    f.stress=cap(f.stress+(f.guard?8:-12*(1+mod.decay))*dt);
    if(!f.attack&&!f.evade&&f.quiet>.34)f.stamina=cap(f.stamina+dt*(f.guard?4:20)*(1+mod.recover));
    f.energy=cap(f.energy+dt*(f.guard?.65:2.4)*(1+mod.recover));
    f.x=M.clamp(f.x,85,D.W-85);M.sample(f,g.data,dt);
  }
  function active(f) {
    const a=f.attack;
    return a && !a.spent && f.phase>=a.spec.open && f.phase<=a.spec.close;
  }
  function consume(f) {if(f.effect && --f.effect.exchanges<=0)f.effect=null;}
  function resolve(g,f,o,a,p,deferExchange=false) {
    const atk=modifiers(f),def=modifiers(o);
    let scale=1,kind='hit';
    if(o.evade>0) {
      const t=o.evadeLength-o.evade, lo=a.heavy?.105:.065,hi=a.heavy?.185:.255;
      if(t>=lo && t<=hi){g.stats.perfect++;emit(g,'slip',{f:o,p});return;}
      scale=a.heavy?.48:.32;kind='graze';g.stats.graze++;
    } else if(o.guard && (f.x-o.x)*o.dir>=0) {
      const crack=o.stress>=72 && (a.heavy || o.stamina<14);
      scale=crack?.82:.16*(1-def.chip);kind=crack?'breach':'guard';
      o.stress=cap(o.stress+(a.heavy?20:13)*M.clamp(1+def.stress+(a.heavy?def.heavyStress:0)+atk.stressDealt,.65,1.5));
      o.stamina=cap(o.stamina-(a.heavy?13:7));g.stats.guards++;
    }
    const protection=kind==='guard'?1:1-def.def;
    const critChance=kind==='hit'?Math.min(.35,Math.max(0,o.stress-35)*.004+atk.crit):0;
    const critical=critChance>0&&g.random()<critChance;
    const amount=Math.max(1,Math.round(a.damage*scale*(1+atk.off)*protection*(critical?1.45:1)));
    o.hp=cap(o.hp-amount);o.energy=cap(o.energy+(kind==='guard'?2:5));f.energy=cap(f.energy+3);
    o.flash=.105;o.quiet=0;
    // A depleted flurry can still deal damage. Weak contact cannot repeatedly reset a committed action.
    if(kind==='breach'||(kind==='hit' && a.damage>=6.5)) {
      o.attack=null;o.pending=null;o.hit=a.heavy?.24:.135;
      M.change(o,a.heavy?'stagger':(p.y<M.point(o,7).y?'head_recoil':'hit'),false,true);
      o.x=M.clamp(o.x+f.dir*(a.heavy?27:14),85,D.W-85);
    }
    g.stop=Math.max(g.stop,kind==='guard'?.025:a.heavy?.055:.033);
    f.streak=kind==='guard'?0:f.streakTime>0?f.streak+1:1;
    f.streakTime=1.25;o.streakTime=0;
    g.stats.hits++;emit(g,kind,{f:o,from:f,p,amount,streak:f.streak,heavy:a.heavy,critical,kind:a.spec?.kind||"hand",move:a.name});
    if(!deferExchange){consume(f);consume(o);}
    return true;
  }
  const smooth=t=>{t=cap(t,1);return t*t*(3-2*t);};
  function beginClash(g,contact) {
    const opponent=Array.from({length:5},()=>Math.floor(g.random()*4));
    g.clash={phase:'select',remaining:10,cards:[],opponent,beat:-1,t:0,origin:g.f.map(f=>({x:f.x,y:f.y,clip:f.clip,phase:f.phase})),contact};
    g.stats.clashes++;g.bolts=[];g.stop=0;
    for(const f of g.f){f.attack=f.pending=null;f.guard=false;f.inClash=true;f.evade=f.hit=f.vy=0;}
    emit(g,'clash',{p:contact,kind:g.f.every(f=>f.id==='phantom')?'blade':'hand'});
  }
  function choose(g,id) {
    const c=g.clash;if(!c||c.phase!=='select'||!Number.isInteger(id)||id<0||id>3)return false;
    c.cards.push(id);emit(g,'choose',{id});
    if(c.cards.length===5) {
      Object.assign(c,plan(c.cards,c.opponent));c.phase='film';c.t=0;
      c.sign=g.f[0].dir;emit(g,'reveal');
    }
    return true;
  }
  function clashClip(f,id,otherId,beat){
    // Alternate compatible existing motions, not independent random attacks.
    if(id===0)return beat%2===0?D.fighters[f.id].light:f.id==='phantom'?'sword_reverse':'cross';
    if(id===1)return beat%2===0?D.fighters[f.id].heavy:f.id==='phantom'?'sword_cleave':f.id==='viper'?'aerial_kick':'elbow_rise';
    if(id===2)return f.id==='phantom'?'guard':'block';
    return otherId<2?(f.id==='phantom'?'guard':'fightidle'):f.id==='void'?'spell_charge':f.stance;
  }
  function probe(g,f,clip,phase,x){
    const p={...f,x,y:0,clip,phase,loop:false,fade:0,fadeLength:0,points:new Float32Array(45),oldPoints:new Float32Array(45),socket:null,rigPose:null,ready:false,feet:null};
    if(D.moves[clip])p.attack={spec:D.moves[clip]};else p.attack=null;
    M.sample(p,g.data,0);return p;
  }
  function clashVolumes(f,id){
    if(id<2)return M.volumes(f);
    if(id===2)return [[M.point(f,6),M.point(f,3),15],[M.point(f,14),M.point(f,2),15],...M.body(f)];
    return M.body(f);
  }
  function beginBeat(g,c){
    c.beat++;const ids=[c.cards[c.beat],c.opponent[c.beat]],outcome=c.beats[c.beat];
    const mixedBlade=g.f.filter(f=>f.id==='phantom').length===1;
    // A mixed weapon/unarmed mutual strike needs the compatible base contact arcs.
    const variantBeat=mixedBlade&&ids[0]===0&&ids[1]===0?0:c.beat;
    let clips=g.f.map((f,i)=>clashClip(f,ids[i],ids[1-i],variantBeat));
    const origin=g.f.map(f=>({x:f.x,y:f.y})),mid=M.clamp((origin[0].x+origin[1].x)/2,175,D.W-175);
    // Dense contextual contact planning: sample 5 phases along active attack arc and plausible spacing
    const phaseChoices=(pair,dense=false)=>pair.map((clip,i)=>{
      const a=D.moves[clip];
      if(ids[i]<2&&a)return Array.from({length:dense?11:5},(_,j)=>a.open+(a.close-a.open)*j/(dense?10:4));
      return ids[i]===2?[.28,.40,.52]:[.40,.58,.72];
    });
    const moving=ids.some(x=>x<2), winner=outcome>0?0:1;
    let best={cost:Infinity,gap:150,phases:[0,0],p:null};
    const sign=c.sign,oldGap=Math.abs(origin[0].x-origin[1].x);
    function search(pair,dense=false,penalty=0){
    const samples=phaseChoices(pair,dense).map((choices,i)=>choices.map(phase=>probe(g,g.f[i],pair[i],phase,0)));
    const gaps=dense?Array.from({length:31},(_,i)=>62+i*6):[62,74,86,98,110,122,134,146,158,170,182,194,206,218];
    for(const left of samples[0])for(const right of samples[1])for(const gap of gaps){
      left.x=mid-sign*gap/2;right.x=mid+sign*gap/2;const probes=[left,right];
      let a,b;
      if(ids[0]<2&&ids[1]<2&&outcome===0){a=clashVolumes(probes[0],ids[0]);b=clashVolumes(probes[1],ids[1]);}
      else {const i=ids[winner]<2?winner:ids[0]<2?0:1;a=clashVolumes(probes[i],ids[i]);b=ids[1-i]===2?clashVolumes(probes[1-i],2):M.body(probes[1-i]);}
      const p=moving?M.intersects(a,b):null;
      let dist=0;if(moving){dist=Infinity;for(const [u,v,r] of a)for(const [w,z,s] of b)dist=Math.min(dist,M.separation(u,v,w,z)-r-s);if(!Number.isFinite(dist))dist=200;}
      const headGap=Math.hypot(M.point(left,0).x-M.point(right,0).x,M.point(left,0).y-M.point(right,0).y);
      const torsoGap=Math.hypot(M.point(left,7).x-M.point(right,7).x,M.point(left,7).y-M.point(right,7).y);
      const cost=penalty+Math.max(0,dist)*40+Math.max(0,dist+6)*5+Math.abs(gap-oldGap)*.12+Math.abs(gap-145)*.10+Math.max(0,48-headGap)*1.8+Math.max(0,55-torsoGap)*1.2;
      if(cost<best.cost)best={cost,gap,phases:[left.phase,right.phase],p,clips:pair};
    }}
    search(clips);
    // The corrected blade has a different sweep. If the first pose pair does not
    // meet, search finer timing, then compatible sword arcs rather than inflating hitboxes.
    if(moving&&!best.p){
      search(clips,true);
      if(!best.p){
        const options=clips.map((clip,i)=>g.f[i].id==='phantom'&&ids[i]<2?[clip,...(ids[i]===0?['slash','sword_reverse']:['combo','sword_cleave','dash']).filter(k=>k!==clip)]:[clip]);
        for(const a of options[0])for(const b of options[1])if(a!==clips[0]||b!==clips[1])search([a,b],true,5);
      }
    }
    clips=best.clips||clips;
    if(!moving)best.gap=M.clamp(oldGap+10,98,204);
    const target=[mid-sign*best.gap/2,mid+sign*best.gap/2];
    const duration=.72+(ids.includes(1)?.16:0)+(ids.every(x=>x>=2)?.08:0)+(c.beat===4?.18:0);
    c.current={ids,outcome,clips,origin,target,phases:best.phases,duration,t:0,landed:false,p:best.p};
    g.f.forEach((f,i)=>{M.change(f,clips[i],false,true);f.fade=f.fadeLength=.16;});emit(g,'beat',{beat:c.beat,ids});
  }
  function advanceClash(g,dt) {
    const c=g.clash;
    if(c.phase==='select') {
      c.remaining-=dt;
      if(c.remaining<=0)while(c.phase==='select')choose(g,c.cards.length%4);
      return;
    }
    if(c.exit){
      c.exit.t+=dt;const u=smooth(c.exit.t/.24);
      g.f.forEach((f,i)=>{f.x=c.exit.origin[i]+(c.exit.target[i]-c.exit.origin[i])*u;f.phase+=dt*.6;M.sample(f,g.data,dt);});
      if(c.exit.t>=.24){for(let i=0;i<2;i++){const f=g.f[i];f.effect=c.effects[i];f.quiet=0;f.inClash=false;}g.clash=null;g.cooldown=14;emit(g,'after',{wins:c.wins});}
      return;
    }
    if(!c.current)beginBeat(g,c);
    const b=c.current;b.t+=dt;c.t+=dt;
    const t=cap(b.t/b.duration,1),contact=.56,holdEnd=contact+(b.ids.includes(1)?.10:.065);
    if(t>=.24&&!b.swung){b.swung=true;const i=b.ids[0]<2?0:b.ids[1]<2?1:-1;if(i>=0)emit(g,'filmSwing',{f:g.f[i],kind:D.moves[b.clips[i]]?.kind,heavy:b.ids.includes(1)});else emit(g,'filmReset');}
    // Coiled anticipation -> explosive lunge -> contact recoil curve
    const coil=t<.18?Math.sin((t/.18)*Math.PI):0;
    const lungeU=t<=.16?0:smooth((t-.16)/(contact-.16));
    const recoil=smooth((t-holdEnd)/(1-holdEnd));
    for(let i=0;i<2;i++){
      const f=g.f[i],id=b.ids[i],win=i===0?b.outcome:-b.outcome;
      const pull=-f.dir*(id<2?7:3)*coil;
      const follow=win<0?-f.dir*(b.ids[1-i]===1?19:13)*recoil:win>0&&id<2?f.dir*5*recoil:-f.dir*4*recoil;
      const desiredX=b.origin[i].x+(b.target[i]-b.origin[i].x)*lungeU+pull+follow;
      // Smooth continuous displacement (bounded step ensures zero artificial teleportation)
      f.x=f.x+M.clamp(desiredX-f.x,-7.5,7.5);
      f.y=b.origin[i].y*(1-lungeU);
      if(b.landed&&t>holdEnd&&win<0&&b.ids[1-i]<2&&id!==2){
        const rClip=b.ids[1-i]===1?'stagger':'hit';
        if(f.clip!==rClip)M.change(f,rClip,false,true);
        f.phase=recoil*.82;
      } else {
        f.phase=t<=contact?b.phases[i]*smooth(t/contact):b.phases[i]+(1-b.phases[i])*recoil;
      }
      M.sample(f,g.data,dt);
    }
    if(t>=contact&&!b.landed){
      b.landed=true;const winner=b.outcome>0?0:1,ids=b.ids;
      if(b.outcome&&ids[winner]!==3){const loser=g.f[1-winner];loser.hp=Math.max(1,loser.hp-2);loser.flash=.14;}
      ids.forEach((id,i)=>{const f=g.f[i];if(id===3){const safe=ids[1-i]>=2;f.stamina=cap(f.stamina+(100-f.stamina)*(safe?.19:.075));f.stress=cap(f.stress-(safe?8:3));}else if(id===1)f.stamina=cap(f.stamina-3);});
      if(ids.some(id=>id<2)){
        const shapes=g.f.map((f,i)=>clashVolumes({...f,attack:D.moves[b.clips[i]]?{spec:D.moves[b.clips[i]]}:null},ids[i]));
        let p=null;
        if(ids[0]<2&&ids[1]<2&&b.outcome===0)p=M.intersects(shapes[0],shapes[1]);
        else{const i=ids[winner]<2?winner:ids[0]<2?0:1;p=M.intersects(shapes[i],ids[1-i]===2?shapes[1-i]:M.body(g.f[1-i]));}
        b.actualContact=p;
        if(p)emit(g,'bind',{p,cinematic:true,heavy:ids.includes(1),critical:b.outcome!==0&&ids[winner]===1,kind:ids.every((id,i)=>id<2&&D.moves[b.clips[i]]?.kind==='blade')?'blade':'hand'});
      } else {
        const midP={x:(g.f[0].x+g.f[1].x)/2,y:D.floor-135};
        b.actualContact=midP;
        emit(g,ids.includes(3)?'slip':'guard',{p:midP,cinematic:true});
      }
    }
    if(t>=1){
      if(c.beat<4)c.current=null;
      else {
        const mid=M.clamp((g.f[0].x+g.f[1].x)/2,196,D.W-196);
        c.exit={t:0,origin:g.f.map(f=>f.x),target:[mid-c.sign*111,mid+c.sign*111]};
        for(const f of g.f){f.y=f.vy=0;M.change(f,f.stance,true,true);f.fade=f.fadeLength=.22;}
        emit(g,'release');
      }
    }
  }
  function ai(g,index,dt) {
    const f=g.f[index],o=g.f[1-index],b=f.brain,level=g.level,random=g.random;
    b.delay-=dt;b.guard=Math.max(0,b.guard-dt);
    const cmd={move:b.move,guard:b.guard>0};
    if(b.delay>0 || g.clash)return cmd;
    const interval=level==='hard'?.15:level==='easy'?.37:.23;
    b.delay=interval+random()*.13;
    const gap=Math.abs(o.x-f.x), reach=({phantom:178,titan:94,viper:103,void:119})[f.id], threat=o.attack && gap<reach+90;
    b.move=0;
    if(threat && !f.attack && !g.cooldown && f.stamina>32 && !o.attack.spent &&
       o.phase<o.attack.spec.open && gap<reach+45 && random()<(level==='easy'?.13:.52)){
      cmd.key='right';b.guard=0;
    } else if(threat && !f.attack && random()<(level==='hard'?.7:level==='easy'?.24:.5)) {
      if(f.stress>57 || random()<.24){cmd.dodge=true;b.move=-f.dir;}
      else b.guard=.22+random()*.23;
    } else if(gap>reach+13 && !(f.id==='void'&&f.energy>=26&&gap<560&&random()<.23))b.move=f.dir;
    else if(f.stamina<24 && gap<reach+32 && random()<.55)b.move=-f.dir;
    else if(!f.attack && !f.hit && !b.guard) {
      cmd.arm=f.energy>=26 && (o.stress>62 || random()<.19);
      const dice=random();
      cmd.key=o.guard&&o.stress>56?'up':dice<.34?'right':dice<.54?'left':dice<.78?'down':'up';
      if(f.history.filter(h=>h.name===inputMove(f,cmd.key)).length>1)cmd.key=cmd.key==='down'?'right':'down';
    }
    cmd.move=b.move;cmd.guard=b.guard>0;return cmd;
  }
  function tick(g,dt,commands) {
    if(g.result!==null)return;
    if(g.clash){advanceClash(g,dt);return;}
    if(g.stop>0){g.stop-=dt;return;}
    g.elapsed+=dt;g.cooldown=Math.max(0,g.cooldown-dt);
    const [l,r]=g.f;
    if(!l.attack&&!l.evade)l.dir=r.x>=l.x?1:-1;
    if(!r.attack&&!r.evade)r.dir=l.x>=r.x?1:-1;
    const cmd=commands.map((x,i)=>x==='ai'?ai(g,i,dt):x||{});
    g.f.forEach((f,i)=>tickActor(g,f,cmd[i],dt));
    const gap=Math.abs(l.x-r.x);
    if(gap<66 && Math.abs(l.y-r.y)<130){
      const sign=l.x<=r.x?1:-1,mid=M.clamp((l.x+r.x)/2,118,D.W-118);
      l.x=mid-sign*33;r.x=mid+sign*33;
    }
    const zones=g.f.map(f=>{
      if(!active(f))return [];
      const cur=M.volumes(f),prev=f.attack.prev;
      const sweeps=cur.flatMap(([a,b,r],i)=>prev[i]?[[prev[i][1],b,r]]:[]);
      f.attack.prev=cur;return cur.concat(sweeps);
    });
    const clashContact=!g.cooldown&&M.intersects(zones[0],zones[1]);if(clashContact){beginClash(g,clashContact);return;}
    const hits=[];
    g.f.forEach((f,i)=>{
      if(!active(f))return;
      const a=f.attack,o=g.f[1-i];
      if(a.spec.kind==='bolt'){
        g.bolts.push({p:M.point(f,3),dir:f.dir,f,a,ttl:1.35});a.spent=true;emit(g,'bolt',{f,p:M.point(f,3)});return;
      }
      const p=M.intersects(zones[i],M.body(o));
      if(p){a.spent=true;hits.push([f,o,a,p]);}
    });
    for(const b of g.bolts){
      const start=b.p;b.p={x:start.x+b.dir*720*dt,y:start.y};b.ttl-=dt;
      const o=b.f===l?r:l;
      if(M.intersects([[start,b.p,18]],M.body(o))){hits.push([b.f,o,b.a,b.p]);b.ttl=0;}
    }
    g.bolts=g.bolts.filter(b=>b.ttl>0);
    let confirmed=false;
    for(const h of hits)if(resolve(g,...h,true))confirmed=true;
    if(confirmed){consume(l);consume(r);}
    if(g.mode==='practice'){for(const f of g.f)if(!f.hp)f.hp=100;}
    else {
      g.time=Math.max(0,g.time-dt);
      if(!l.hp||!r.hp||!g.time){g.result=l.hp===r.hp?2:l.hp>r.hp?0:1;emit(g,'end');}
    }
  }
  function rehearse(g){if(g.mode!=='practice'||g.clash||g.result!==null)return false;const mid=D.W/2;g.f.forEach((f,i)=>{f.x=mid+(i?1:-1)*75;f.y=0;f.dir=i?-1:1;M.change(f,f.stance,true,true);M.sample(f,g.data,0);});beginClash(g,{x:mid,y:D.floor-140});return true;}
  return {create,tick,attack,resolve,choose,arm,modifiers,plan,ai,rng,active,dodgeResponse,rehearse};
})();
if(typeof module!=='undefined')module.exports=Combat;
