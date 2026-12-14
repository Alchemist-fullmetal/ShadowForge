'use strict';
const assert=require('node:assert/strict');
const {C,D,M,make,dt,duel,root,fs,path}=require('./harness');
const names=[];
function check(name,fn){fn();names.push(name);console.log('PASS',name);}
function run(g,count,cmd=[{},{}]){for(let i=0;i<count;i++)C.tick(g,dt,cmd);}
function hit(g,extra={}){const [a,b]=g.f;C.resolve(g,a,b,{damage:20,heavy:false,...extra},{x:b.x,y:500});}
check('All fighter clips have finite animated landmarks',()=>{
  const g=make();for(const m of Object.values(g.data))for(const c of Object.values(m.clips)){
    assert.equal(c.samples.length,45*c.n);assert(c.samples.every(Number.isFinite));}
});
check('Movement, jump and grounded landing',()=>{
  const g=make();run(g,12,[{move:1},{}]);assert(g.f[0].x>530);run(g,1,[{jump:true},{}]);assert(g.f[0].y>0);run(g,130);assert.equal(g.f[0].y,0);
});
check('Single empowerment per accepted attack, no charge spent on arming',()=>{
  const g=make(),f=g.f[0];C.arm(f);C.arm(f);assert.equal(f.energy,45);C.attack(g,f,'right');assert(f.attack.powered);assert.equal(f.energy,19);
  run(g,140);C.attack(g,f,'right');assert(!f.attack.powered);assert.equal(f.attack.name,'jab');
});
check('Character-specific powers remain accessible',()=>{
  for(const id in D.fighters){const g=make({left:id}),f=g.f[0];C.arm(f);C.attack(g,f,'down');assert.equal(f.attack.name,D.fighters[id].power);}
});
check('Late directional input buffers a distinct combination',()=>{
  const g=make(),f=g.f[0];C.attack(g,f,'right');run(g,43);C.attack(g,f,'left');run(g,20);assert.equal(f.attack.name,'hook');
});
check('Zero stamina preserves basic combat with a damage and recovery cost',()=>{
  const a=make(),b=make();b.f[0].stamina=0;for(const g of [a,b])C.attack(g,g.f[0],'right');
  assert(b.f[0].attack.damage<a.f[0].attack.damage);assert(b.f[0].attack.time>a.f[0].attack.time);
});
check('Repetition decays, then expires after disengagement',()=>{
  const g=make(),f=g.f[0];C.attack(g,f,'right');const first=f.attack.damage;run(g,70);C.attack(g,f,'right');assert(f.attack.damage<first);run(g,390);assert.equal(f.history.length,0);assert(f.stamina>90);
});
check('Animated geometry hits in range and misses at distance',()=>{
  for(const [gap,expected] of [[102,true],[650,false]]){
    const g=make();g.f[1].x=g.f[0].x+gap;C.attack(g,g.f[0],'right');run(g,120);assert.equal(g.f[1].hp<100,expected);}
});
check('Disjoint animated segments and intersecting moving segments',()=>{
  const p=(x,y)=>({x,y});assert.equal(M.separation(p(0,0),p(2,2),p(2,0),p(0,2)),0);
  assert.equal(M.separation(p(0,0),p(1,0),p(3,0),p(4,0)),2);
});
check('Heavy perfect window is narrower, mistiming applies partial damage',()=>{
  for(const [t,heavy,damage] of [[.15,true,0],[.075,true,10],[.075,false,0],[.31,false,6]]){
    const g=make();g.f[1].evade=.39-t;hit(g,{heavy});assert.equal(100-g.f[1].hp,damage);}
});
check('Evasion direction responds to range and explicit movement',()=>{
  const g=make();run(g,1,[{dodge:true},{}]);assert.equal(g.f[0].evadeDir,1);
  g.f[1].x=g.f[0].x+140;run(g,60);run(g,1,[{dodge:true},{}]);assert.equal(g.f[0].evadeDir,-1);
});
check('Stress increases critical vulnerability and recedes out of guard',()=>{
  const g=make(),f=g.f[1];f.guard=true;hit(g,{heavy:true});const normal=100-f.hp;
  f.stress=80;f.hp=100;hit(g,{heavy:true});assert(100-f.hp>normal*3);run(g,180);assert(f.stress<90);
});
check('Collision starts a clash, range alone cannot trigger it',()=>{
  const g=make({left:'titan',right:'titan'});g.cooldown=0;g.f[1].x=g.f[0].x+162;
  run(g,30);assert(!g.clash);for(const f of g.f)C.attack(g,f,'right');run(g,34);assert.equal(g.clash?.phase,'select');
});
function clash(){
  const g=make({left:'titan',right:'titan'});g.cooldown=0;g.f[1].x=g.f[0].x+162;
  for(const f of g.f)C.attack(g,f,'right');
  for(let i=0;i<90&&!g.clash;i++)run(g,1);
  return g;
}
check('Four valid selections, five ordered beats, exactly ten seconds to choose',()=>{
  const g=clash();assert.equal(g.clash.remaining,10);C.choose(g,-1);C.choose(g,4);assert.equal(g.clash.cards.length,0);
  C.choose(g,2);run(g,1199);assert.equal(g.clash.phase,'select');run(g,2);assert.equal(g.clash.phase,'film');
  assert.deepEqual(g.clash.cards,[2,1,2,3,0]);
});
check('Cinematic resolution is deterministic and cannot KO either fighter',()=>{
  const g=clash();g.f.forEach(f=>f.hp=1);const picks=[0,1,2,3,1];picks.forEach(i=>C.choose(g,i));
  assert.deepEqual(g.clash.beats,C.plan(picks,g.clash.opponent).beats);run(g,650);assert(g.f.every(f=>f.hp===1&&f.effect));assert(g.cooldown>12);
});
check('Slot interpolation, duration bounds, linear decay and three-exchange expiry',()=>{
  const result=C.plan([0,1,1,2,3],[1,2,2,0,2]);const e=result.effects[0];
  assert.equal(e.duration,12);assert.equal(result.effects[1].duration,8);assert.equal(e.v[3],1.15/5);
  const g=make();g.f[0].effect=e;const before=C.modifiers(g.f[0]).off;e.time=6;assert.equal(C.modifiers(g.f[0]).off,before/2);
  for(let i=0;i<3;i++)hit(g);assert.equal(g.f[0].effect,null);
});
check('Pure profiles obey caps and timed effects expire while disengaged',()=>{
  for(let id=0;id<4;id++){const g=make();g.f[0].effect=C.plan(Array(5).fill(id),Array(5).fill(id)).effects[0];
    const m=C.modifiers(g.f[0]);assert(m.off<=.25&&m.def<=.25&&m.recover<=.35&&m.chip<=.35);run(g,975);assert(!g.f[0].effect);}
});
check('Seeded tactical duels reproduce byte-for-byte',()=>{
  const opts={seed:9217,left:'void',right:'viper'};assert.deepEqual(duel(opts),duel(opts));
});
check('All 1,024 five-slot profiles are normalized and deterministic under reversal',()=>{
  for(let n=0;n<1024;n++){
    const picks=Array.from({length:5},(_,i)=>(n>>(2*i))&3),opposite=picks.slice().reverse();
    const a=C.plan(picks,opposite),b=C.plan(opposite,picks);
    assert.deepEqual(a.wins,b.wins.slice().reverse());
    for(const e of a.effects){assert(Math.abs(e.v.reduce((s,x)=>s+x,0)-1)<1e-12);assert(e.duration>=8&&e.duration<=12);}
  }
});
check('Recovery beats a waiting guard and restores more stamina when depleted',()=>{
  const g=clash();g.clash.opponent=Array(5).fill(2);g.f[0].stamina=0;
  for(let i=0;i<5;i++)C.choose(g,3);run(g,650);
  assert(g.f[0].stamina>50);assert.equal(g.f[1].hp,100);assert.equal(g.f[0].effect.wins,5);
});
check('New clash replaces an older profile and simultaneous trades consume one exchange',()=>{
  const g=clash(),old=C.plan(Array(5).fill(1),Array(5).fill(2)).effects[0];
  g.f[0].effect=old;for(let i=0;i<5;i++)C.choose(g,2);run(g,650);
  assert.notEqual(g.f[0].effect,old);assert(g.f[0].effect.v[2]>.99);
  g.cooldown=20;g.f[0].x=700;g.f[1].x=804;for(const f of g.f)C.attack(g,f,'right');
  const before=g.stats.hits;while(g.stats.hits===before && g.f[0].attack)run(g,1);
  assert.equal(g.stats.hits-before,2);assert.equal(g.f[0].effect.exchanges,2);
});
check('Guard protection and chip mitigation cannot multiply on the same blocked hit',()=>{
  const g=make(),f=g.f[1];f.guard=true;f.effect=C.plan(Array(5).fill(2),Array(5).fill(0)).effects[0];
  hit(g,{damage:100});assert.equal(100-f.hp,Math.round(16*(1-.32)));
});
check('Clash intersection reports actual crossing point',()=>{
  const p=(x,y)=>({x,y});assert.deepEqual(M.intersects([[p(0,0),p(100,100),8]],[[p(0,100),p(100,0),8]]),p(50,50));
});
check('Incoming attack selects duck, retreat or leap by sampled trajectory',()=>{
  for(const [id,key,kind,clip] of [['titan','right','duck','crouch'],['phantom','right','retreat','roll'],['viper','down','leap','air']]){
    const g=make({right:id}),[f,o]=g.f;o.x=f.x+130;C.attack(g,o,key);
    const d=C.dodgeResponse(g,f,o);assert.equal(d.kind,kind);
    run(g,1,[{dodge:true},{}]);assert.equal(f.evadeKind,kind);assert.equal(f.clip,clip);
    if(kind==='leap')assert(f.y>0);
  }
});
check('Clash selection preserves actual collision pose and root coordinates',()=>{
  const g=clash(),c=g.clash;assert.deepEqual(c.origin.map(p=>p.x),g.f.map(f=>f.x));
  const poses=g.f.map(f=>[f.clip,f.phase,...f.points]);run(g,40);
  assert.deepEqual(g.f.map(f=>[f.clip,f.phase,...f.points]),poses);
});
check('Five contextual beats and continuous root motion through cinematic exit',()=>{
  const g=clash();g.clash.opponent=[0,0,2,1,3];[0,1,3,2,0].forEach(i=>C.choose(g,i));
  let previous=g.f.map(f=>f.x),largest=0,steps=0;const beats=new Set(),durations=new Set();
  while(g.clash&&steps++<650){
    run(g,1);if(g.clash?.current){beats.add(g.clash.beat);durations.add(g.clash.current.duration);}
    const next=g.f.map(f=>f.x);largest=Math.max(largest,...next.map((x,i)=>Math.abs(x-previous[i])));previous=next;
  }
  assert.equal(beats.size,5);assert(durations.size>1);assert.equal(g.clash,null);assert(steps*dt<5.4);assert(largest<9);
});
check('Physical evasion remains collision-dependent; zero stamina still permits a dodge',()=>{
  const g=make();g.f[0].stamina=0;run(g,1,[{dodge:true},{}]);assert(g.f[0].evade>0);assert(g.f[0].stamina>=0);
});
check('Normalized local tracks reconstruct source landmarks across all fighter clips',()=>{
  const g=make();
  let worst=0;
  for(const [id,model] of Object.entries(g.data)){
    const f=make({left:id}).f[0];
    for(const [clip,c] of Object.entries(model.clips))for(const i of [0,Math.floor(c.n/2),c.n-1]){
      f.rigPose=null;f.clip=clip;f.loop=false;f.phase=i/(c.n-1);f.fade=0;
      M.sample(f,g.data,0);
      f.points.forEach((x,z)=>worst=Math.max(worst,Math.abs(x-c.samples[i*45+z])));
    }
  }
  assert(worst<.000025,worst);
});
check('The rendered sword palette and collision tip share the exact grip transform',()=>{
  const g=make({left:'phantom'}),f=g.f[0], sword=globalThis.FORGED_SWORD;
  const rig=require('../js/skeleton.js');
  const b=rig.palette(f).subarray(sword.joint*16,sword.joint*16+16);
  const p=sword.origin.map((x,i)=>x+sword.axis[i]*sword.length);
  const tip=[0,1,2].map(i=>b[i]*p[0]+b[i+4]*p[1]+b[i+8]*p[2]+b[i+12]);
  const {tip:actual}=M.blade(f),scale=D.scale*D.fighters.phantom.scale;
  const h=Math.max(0,tip[1]-f.sole);
  assert(Math.abs(actual.x-(f.x+(tip[2]*.985+tip[0]*.17+(f.lean||0)*h)*scale*f.dir))<.001);
  assert(Math.abs(actual.y-(D.floor-f.y+(f.visualY||0)-(tip[1]-f.sole+(f.lift||0)*h)*scale))<.001);
});
fs.writeFileSync(path.join(root,'evidence','regression.json'),JSON.stringify({passed:names.length,tests:names},null,2));

