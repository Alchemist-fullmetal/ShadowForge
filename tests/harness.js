'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const context={window:{}};
require('../assets/sockets.js');
require('../assets/joint-tracks.js');
require('../assets/forged-sword.js');
vm.runInNewContext(fs.readFileSync(path.join(root,'assets/models.js'),'utf8'),context);
const D=require('../js/roster.js'),M=require('../js/motion.js'),C=require('../js/resolver.js');
const data=M.prepare(context.window.FIGHTER_DATA), dt=1/120;
function make(opts={}){return C.create(data,opts);}
function duel(options,policies=['ai','ai']) {
  const g=make(options);let n=0;
  const strategy=(p,i)=>{
    if(p==='ai')return 'ai';
    const f=g.f[i],o=g.f[1-i],gap=Math.abs(o.x-f.x);
    return p==='guard'?{guard:true}:gap>110?{move:f.dir}:{key:'right'};
  };
  const sample=[],pick=C.rng(options.seed+10007);
  while(g.result===null && n++<36000) {
    if(g.clash?.phase==='select')for(let j=0;j<5;j++)C.choose(g,Math.floor(pick()*4));
    C.tick(g,dt,policies.map(strategy));g.events.length=0;
    if(n%120===0)sample.push(g.f.map(f=>f.stamina));
  }
  if(g.result===null)throw Error('Simulation watchdog');
  return {winner:g.result,seconds:+g.elapsed.toFixed(2),endHP:g.f.map(f=>f.hp),...g.stats,
    meanStamina:sample.length?sample.flat().reduce((a,b)=>a+b,0)/(2*sample.length):100};
}
module.exports={D,M,C,make,dt,duel,root,fs,path};
