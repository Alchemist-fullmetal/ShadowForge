'use strict';
const assert=require('node:assert/strict'),{M,D,make,root,fs,path}=require('./harness'),R=require('../js/skeleton');
const s=globalThis.FORGED_SWORD,g=make({left:'phantom'}),f=g.f[0];
const v=M.floats(s.v);let min=Infinity,max=-Infinity;
for(let i=0;i<v.length;i+=3){const z=s.axis.reduce((a,x,j)=>a+x*(v[i+j]-s.origin[j]),0);min=Math.min(min,z);max=Math.max(max,z);}
assert(Math.abs(min+s.pommelDistance)<1e-5);assert(Math.abs(max-s.length)<1e-5);
assert(s.sourceLandmarks.tipY<s.sourceLandmarks.guardY&&s.sourceLandmarks.guardY<s.sourceLandmarks.gripY&&s.sourceLandmarks.gripY<s.sourceLandmarks.pommelY);
assert(s.bladeStartDistance>s.guardDistance&&s.length>s.bladeStartDistance);
let cases=0,worst=0,maxGripError=0;
function check(){
 const b=R.palette(f).subarray(s.joint*16,s.joint*16+16),w=M.blade(f);
 const transform=(d,side=0)=>{const p=s.origin.map((x,i)=>x+s.axis[i]*d+s.side[i]*side);const t=[0,1,2].map(i=>b[i]*p[0]+b[i+4]*p[1]+b[i+8]*p[2]+b[i+12]);const h=Math.max(0,t[1]-f.sole);return {x:f.x+(t[2]*.985+t[0]*.17+(f.lean||0)*h)*D.scale*f.dir,y:D.floor-f.y+(f.visualY||0)-(t[1]-f.sole+(f.lift||0)*h)*D.scale};};
 for(const [actual,d,side] of [[w.hand,0,0],[w.tip,s.length,0],[w.base,s.bladeStartDistance,0],[w.guard,s.guardDistance,0],[w.pommel,-s.pommelDistance,0],[w.guardEnds[0],s.guardDistance,s.guardHalfWidth]]){const e=transform(d,side);worst=Math.max(worst,Math.hypot(actual.x-e.x,actual.y-e.y));}
 for(let i=0;i<s.fingerIds.length;i++)for(let j=0;j<4;j++)maxGripError=Math.max(maxGripError,Math.abs(f.rigPose.local[s.fingerIds[i]*7+j]-s.fingerRotations[i][j]));
 f.attack={spec:D.moves.slash};const [base,tip]=M.volumes(f)[0];assert.deepEqual(base,w.base);assert.deepEqual(tip,w.tip);f.attack=null;cases++;
}
for(const dir of [1,-1])for(const [clip,c] of Object.entries(g.data.phantom.clips)){
 f.dir=dir;f.clip=clip;f.loop=false;f.fade=0;f.rigPose=null;
 for(let i=0;i<c.n;i++){f.phase=i/(c.n-1);M.sample(f,g.data,0);check();}
 // Verify an actual blended transition as well as unblended poses.
 M.change(f,'guard',true,true);for(let i=0;i<12;i++){f.phase=i/12;M.sample(f,g.data,1/120);check();}
}
assert(worst<.002,worst);assert(maxGripError<1e-6,maxGripError);
const report={clips:Object.keys(g.data.phantom.clips).length,facingDirections:2,poseChecks:cases,maxRenderedCollisionErrorPx:worst,maxFingerRotationError:maxGripError,sourceLandmarks:s.sourceLandmarks,meshAxisRange:[min,max],scope:'CPU checks against real baked geometry and the live engine skinning palette, not browser pixels.'};fs.writeFileSync(path.join(root,'evidence','sword-grip-tests.json'),JSON.stringify(report,null,2));console.log(report);
