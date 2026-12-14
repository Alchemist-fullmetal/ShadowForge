'use strict';
const assert=require('node:assert/strict');
const {D,M,C,make,dt,root,fs,path}=require('./harness');
const cases=[];
const names=['sword_reverse','sword_cleave','head_recoil','spell_charge','elbow_rise','aerial_kick'];
const data=make().data;
for(const id in data)for(const name of names){const c=data[id].clips[name];assert(c&&c.samples.length===c.n*45);assert(fs.existsSync(path.join(root,c.sprite.file)));assert(c.samples.every(Number.isFinite));assert(new Set(c.samples).size>100);}
for(const id in D.fighters)for(const [first,second,expected] of [['left','up',id==='phantom'?'sword_reverse':'elbow_rise'],['up','down',id==='phantom'?'sword_cleave':'aerial_kick']]){
 for(const gap of [100,550]){
  const g=make({left:id,right:'titan',mode:'practice'});const [f,o]=g.f;f.x=650;o.x=650+gap;g.cooldown=999;f.chain=first;f.chainTime=.4;assert(C.attack(g,f,second));assert.equal(f.attack.name,expected);
  const ev=[];for(let i=0;i<180;i++){C.tick(g,dt,[{},{}]);ev.push(...g.events);g.events.length=0;}
  assert.equal(o.hp<100,gap===100);assert(ev.some(e=>e.type==='attack'&&e.move===expected));if(gap===100)assert(ev.some(e=>e.type==='hit'&&e.move===expected));
  cases.push({fighter:id,move:expected,gap,damage:100-o.hp});
 }
 // Actual first-attack input, followed by new direction on the last recovery frame.
 const g=make({left:id,right:'titan'});const [f,o]=g.f;o.x=1450;C.attack(g,f,first);const time=f.attack.time;
 for(let i=0;i<Math.ceil(time/dt)-2;i++)C.tick(g,dt,[{},{}]);C.attack(g,f,second);
 for(let i=0;i<20;i++){C.tick(g,dt,[{},{}]);if(f.attack?.name===expected)break;}
 assert.equal(f.attack?.name,expected,`buffered chain: ${id} ${expected}`);
}
const g=make({left:'void'});C.tick(g,dt,[{arm:true},{}]);assert.equal(g.f[0].clip,'spell_charge');assert(g.events.some(e=>e.type==='arm'));C.tick(g,dt,[{key:'right'},{}]);assert.equal(g.f[0].attack.name,'spell');assert(g.events.some(e=>e.type==='attack'&&e.empowered));
const r=make();C.resolve(r,r.f[0],r.f[1],{damage:12,heavy:false,spec:{kind:'hand'}},{x:r.f[1].x,y:450});assert.equal(r.f[1].clip,'head_recoil');
const report={newMotionTypes:names,newRigClips:24,totalRigClips:Object.values(data).reduce((n,m)=>n+Object.keys(m.clips).length,0),physicalContactCases:cases,bufferedCombos:8,chargeAndHeadReaction:'passed',scope:'Actual deterministic combat engine and decoded skeletal data; not visual browser verification.'};fs.writeFileSync(path.join(root,'evidence/forge-expansion.json'),JSON.stringify(report,null,2));console.log('PASS 24 new tracks/atlases, 16 range cases, 8 actual buffered combos, charge and recoil');
