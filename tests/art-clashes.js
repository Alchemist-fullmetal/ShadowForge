'use strict';
const assert=require('node:assert/strict');const {C,make,dt,D,fs,path,root}=require('./harness');
let cases=0,contact=0,attempts=0,clips=new Set(),maxStep=0,minTime=Infinity,maxTime=0,misses=[];
for(const left in D.fighters)for(const right in D.fighters)for(let seed=0;seed<16;seed++){
 const g=make({left,right,mode:'practice',seed});assert(C.rehearse(g));assert(!C.rehearse(g));
 const a=Array.from({length:5},(_,i)=>(seed+i)%4),b=Array.from({length:5},(_,i)=>(Math.floor(seed/4)+i*3)%4);g.clash.opponent=b;a.forEach(i=>C.choose(g,i));
 const expected=C.plan(a,b);let ticks=0;const seen=new Set();
 while(g.clash&&ticks++<700){const old=g.f.map(f=>f.x);C.tick(g,dt,[{},{}]);for(let i=0;i<2;i++)maxStep=Math.max(maxStep,Math.abs(g.f[i].x-old[i]));const c=g.clash;if(c?.current){const t=c.current;t.clips.forEach(x=>clips.add(x));if(t.landed&&!seen.has(c.beat)){seen.add(c.beat);if(t.ids.some(id=>id<2)){attempts++;if(t.actualContact)contact++;else misses.push({left,right,seed,beat:c.beat,ids:t.ids,clips:t.clips});}}}g.events.length=0;}
 assert.equal(g.clash,null);assert.equal(seen.size,5);assert(g.f.every(f=>f.hp>=1&&f.effect));assert.deepEqual(g.f.map(f=>f.effect.wins),expected.wins);minTime=Math.min(minTime,ticks*dt);maxTime=Math.max(maxTime,ticks*dt);cases++;
}
const duel=make({mode:'fight'});assert(!C.rehearse(duel));assert(maxStep<9);const r={cases,beats:cases*5,attempts,contact,misses:misses.length,missExamples:misses.slice(0,15),distinctClips:[...clips],maxRootStep:maxStep,minTime,maxTime,scope:'Deterministic engine and skeletal collision tests; not a visual assessment.'};fs.writeFileSync(path.join(root,'evidence/art-clashes.json'),JSON.stringify(r,null,2));console.log(JSON.stringify(r,null,2));
