'use strict';
const Skeleton = (() => {
  const models=globalThis.JOINT_TRACKS;
  const absolute=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  function decode(s){
    const raw=atob(s),a=new Uint8Array(raw.length);
    for(let i=0;i<a.length;i++)a[i]=raw.charCodeAt(i);
    return new Float32Array(a.buffer);
  }
  function track(id,clip){
    const data=models[id],cached=data.decoded??=Object.create(null);
    return cached[clip]??=decode(data.clips[clip]);
  }
  function change(f){
    const a=f.rigPose;
    if(a){a.old.set(a.local);a.oldVelocity.set(a.velocity);}
  }
  function normalize(q,i){
    const a=q[i],b=q[i+1],c=q[i+2],d=q[i+3];
    const l=1/(Math.sqrt(a*a+b*b+c*c+d*d)||1);
    for(let k=0;k<4;k++)q[i+k]*=l;
  }
  function qmul(out,i,a,j,b,k){
    const x=a[j],y=a[j+1],z=a[j+2],w=a[j+3],u=b[k],v=b[k+1],r=b[k+2],s=b[k+3];
    out[i]=w*u+x*s+y*r-z*v;out[i+1]=w*v-x*r+y*s+z*u;
    out[i+2]=w*r+x*v-y*u+z*s;out[i+3]=w*s-x*u-y*v-z*r;
  }
  function axis(q,i,x,y,z){
    const a=q[i],b=q[i+1],c=q[i+2],w=q[i+3];
    const u=2*(b*z-c*y),v=2*(c*x-a*z),r=2*(a*y-b*x);
    return [x+w*u+b*r-c*v,y+w*v+c*u-a*r,z+w*r+a*v-b*u];
  }
  function joint(local,world,i,parent){
    if(parent<0){for(let k=0;k<7;k++)world[i+k]=local[i+k];return;}
    qmul(world,i,world,parent,local,i);
    const a=world[parent],b=world[parent+1],c=world[parent+2],q=world[parent+3];
    const x=local[i+4],y=local[i+5],z=local[i+6];
    const u=2*(b*z-c*y),v=2*(c*x-a*z),r=2*(a*y-b*x);
    world[i+4]=world[parent+4]+x+q*u+b*r-c*v;
    world[i+5]=world[parent+5]+y+q*v+c*u-a*r;
    world[i+6]=world[parent+6]+z+q*r+a*v-b*u;
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const minus=(a,b)=>a.map((x,i)=>x-b[i]);
  const norm=(a)=>{const s=Math.hypot(...a)||1;return a.map(x=>x/s);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const get=(w,j)=>Array.from(w.subarray(j*7+4,j*7+7));
  function turn(w,i,before,after){
    const a=norm(before),b=norm(after),q=[...cross(a,b),1+dot(a,b)];
    normalize(q,0);if(Math.abs(q[3])>1e-6)qmul(w,i*7,q,0,w,i*7);
  }
  function lockFeet(f,m,dt,scale){
    if(!dt||f.y>1||f.evade||f.attack||f.inClash||!['walk','run','guard','block','fightidle','idle'].includes(f.clip)){
      f.feet=null;return;
    }
    const w=f.rigPose.world, ankles=m.feet.map(foot=>get(w,foot.foot));
    const low=Math.min(ankles[0][1],ankles[1][1]);
    f.feet??=[{},{}];
    m.feet.forEach(({thigh,calf,foot,ball},i)=>{
      const a=get(w,thigh),k=get(w,calf),e=ankles[i],state=f.feet[i];
      const planted=e[1]<low+(state.active?.041:.022);
      const planeWorld=f.x+(e[2]*.985+e[0]*.17)*f.dir*scale;
      if(!planted){state.active=false;return;}
      if(!state.active||state.dir!==f.dir||Math.abs(state.x-planeWorld)>42){
        state.active=true;state.x=planeWorld;state.dir=f.dir;state.age=0;
      }
      state.age+=dt;
      const dx=absolute((state.x-planeWorld)*f.dir/scale,-.132,.132)*Math.min(1,state.age*22);
      const goal=[e[0]+dx*.17,Math.min(e[1],low+.012),e[2]+dx*.985];
      const l1=Math.hypot(...minus(k,a)),l2=Math.hypot(...minus(e,k)),v=minus(goal,a);
      const dir=norm(v),d=absolute(Math.hypot(...v),Math.abs(l1-l2)+.0005,l1+l2-.0005);
      const along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along));
      const side=minus(k,a),s=dot(dir,side);
      const bend=norm(side.map((n,i)=>n-dir[i]*s));
      const knee=a.map((n,i)=>n+dir[i]*along+bend[i]*height),tip=a.map((n,i)=>n+dir[i]*d);
      turn(w,thigh,minus(k,a),minus(knee,a));turn(w,calf,minus(e,k),minus(tip,knee));
      w.set(knee,calf*7+4);w.set(tip,foot*7+4);
      const toe=get(w,ball);w.set(toe.map((n,i)=>n+tip[i]-e[i]),ball*7+4);
    });
  }
  function sample(f,{a,b,mix,blend},dt,scale){
    const m=models[f.id],count=m.parent.length,width=count*7;
    const x=f.rigPose??={local:new Float32Array(width),old:new Float32Array(width),world:new Float32Array(width),
      velocity:new Float32Array(width),oldVelocity:new Float32Array(width),palette:new Float32Array(count*16),ready:false};
    const frames=track(f.id,f.clip),first=a*width,last=b*width;
    const elapsed=Math.max(0,(f.fadeLength||0)-(f.fade||0)),transition=x.ready&&blend>0;
    for(let i=0;i<width;i+=7){
      let sign=0;
      for(let k=0;k<4;k++)sign+=frames[first+i+k]*frames[last+i+k];
      const bSign=sign<0?-1:1;
      let oldSign=0;
      if(transition)for(let k=0;k<4;k++)oldSign+=frames[first+i+k]*x.old[i+k];
      for(let k=0;k<7;k++){
        const index=i+k,from=frames[first+index],to=frames[last+index]*(k<4?bSign:1),prior=x.local[index];
        let current=from+(to-from)*mix;
        if(transition){
          const carried=x.old[index]+absolute(x.oldVelocity[index]*elapsed,-.052,.052);
          current+=((k<4&&oldSign<0?-carried:carried)-current)*blend;
        }
        x.local[index]=current;
        x.velocity[index]=dt?absolute((current-prior)/dt,-6,6):0;
      }
      normalize(x.local,i);
    }
    // Keep the right fingers wrapped around the hilt in every Phantom clip.
    // The wrist and all arm joints retain their authored animation.
    if(f.id==='phantom'){
      const sword=globalThis.FORGED_SWORD;
      for(let i=0;i<sword.fingerIds.length;i++){
        const offset=sword.fingerIds[i]*7;
        x.local.set(sword.fingerRotations[i],offset);
        x.velocity.fill(0,offset,offset+4);
      }
    }
    for(const i of m.order)joint(x.local,x.world,i*7,m.parent[i]*7);
    lockFeet(f,m,dt,scale);
    for(let i=0;i<m.mark.length;i++){
      const at=m.mark[i]*7+4;
      f.points[i*3]=x.world[at];f.points[i*3+1]=x.world[at+1];f.points[i*3+2]=x.world[at+2];
    }
    if(f.id==='phantom'){
      const weapon=globalThis.FORGED_SWORD;
      m.bind??=decode(m.inv);
      const inv=m.bind,slot=weapon.joint*16,q=weapon.joint*7;
      const convert=(v,w)=>[0,1,2].map(i=>inv[slot+i]*v[0]+inv[slot+4+i]*v[1]+inv[slot+8+i]*v[2]+inv[slot+12+i]*w);
      m.weaponTip??=convert(weapon.axis,0);m.weaponGrip??=convert(weapon.origin,1);m.weaponSide??=convert(weapon.side,0);
      f.socket=axis(x.world,q,...m.weaponTip);
      f.grip=axis(x.world,q,...m.weaponGrip).map((v,i)=>v+x.world[q+4+i]);
      f.weaponSide=axis(x.world,q,...m.weaponSide);
    }
    x.ready=true;x.dirty=true;
  }
  function palette(f){
    const m=models[f.id],x=f.rigPose;
    if(!x.dirty)return x.palette;
    const inv=m.bind??=decode(m.inv),out=x.palette,w=x.world;
    for(let bone=0;bone<m.parent.length;bone++){
      const i=bone*7,j=bone*16,xx=w[i],yy=w[i+1],zz=w[i+2],qw=w[i+3];
      const x2=xx+xx,y2=yy+yy,z2=zz+zz;
      const a=1-yy*y2-zz*z2,b=xx*y2+qw*z2,c=xx*z2-qw*y2;
      const d=xx*y2-qw*z2,e=1-xx*x2-zz*z2,g=yy*z2+qw*x2;
      const h=xx*z2+qw*y2,k=yy*z2-qw*x2,l=1-xx*x2-yy*y2;
      for(let u=0;u<4;u++){
        const n=j+u*4,p=inv[n],q=inv[n+1],r=inv[n+2],s=inv[n+3];
        out[n]=a*p+d*q+h*r+w[i+4]*s;out[n+1]=b*p+e*q+k*r+w[i+5]*s;
        out[n+2]=c*p+g*q+l*r+w[i+6]*s;out[n+3]=s;
      }
    }
    x.dirty=false;return out;
  }
  return {sample,change,palette};
})();
if(typeof module!=='undefined')module.exports=Skeleton;
