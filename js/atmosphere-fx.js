'use strict';
class AtmosphereFX {
  constructor(gl,compile){
    this.gl=gl;this.particles=new Float32Array(288*9);this.cloth=new Float32Array(840);this.chains=new WeakMap();
    const link=(a,b)=>{
      const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,a));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,b));gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      return p;
    };
    this.spark=link(`#version 300 es
      precision highp float;layout(location=0) in vec4 motion;layout(location=1) in vec4 ink;layout(location=2) in float radius;
      uniform vec4 camera;uniform vec2 size;uniform float clock;uniform int air;uniform vec3 stage;
      out vec2 uv;out vec4 tint;
      float noise(float x){return fract(sin(x*158.72)*4519.37);}
      void main(){
        vec2 center,vel;float r;
        if(air==1){
          float i=float(gl_InstanceID)+2.,z=.26+.72*noise(i+34.);
          center=vec2(fract(noise(i)+clock*.013*z-camera.z/size.x*.055),fract(noise(i+9.)+clock*.051*z))*size;
          center.x+=sin(center.y*.016+clock*.72+i)*35.*z;
          vel=vec2(sin(clock*.8+i)*16.,22.);r=1.05+z*2.1;
          tint=vec4(stage,.11+z*.28);
        }else{
          center=motion.xy*camera.xy+camera.zw;vel=motion.zw;
          r=radius*camera.x;tint=ink;
        }
        vec2 n=normalize(vel+vec2(.001,.001));vec2 side=vec2(-n.y,n.x);
        uv=vec2(float(gl_VertexID%2)*2.-1.,float(gl_VertexID/2)*2.-1.);
        float ribbon=air==1?clamp(length(vel)*.07,1.,4.):clamp(length(vel)*.041,3.,31.)*camera.x;
        vec2 p=(center+n*uv.x*(r+ribbon)+side*uv.y*r*2.4)/size;
        gl_Position=vec4(p.x*2.-1.,1.-2.*p.y,0.,1.);
      }`,`#version 300 es
      precision mediump float;in vec2 uv;in vec4 tint;out vec4 color;
      void main(){
        float d=uv.x*uv.x*.88+uv.y*uv.y*2.9, halo=exp(-d*2.9),core=exp(-d*16.);
        float edge=(1.-smoothstep(.62,1.,abs(uv.x)))*(1.-smoothstep(.65,1.,abs(uv.y)));
        color=vec4(tint.rgb*(.36+core*.64)+core*.32,tint.a*(halo*.46+core*.62)*edge);
      }`);
    this.u={};
    for(const name of ['camera','size','clock','air','stage'])this.u[name]=gl.getUniformLocation(this.spark,name);
    this.sparkVAO=gl.createVertexArray();gl.bindVertexArray(this.sparkVAO);this.buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,this.particles.byteLength,gl.DYNAMIC_DRAW);
    for(const [i,n,at] of [[0,4,0],[1,4,16],[2,1,32]]){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,36,at);gl.vertexAttribDivisor(i,1);
    }
    this.fabric=link(`#version 300 es
      precision highp float;layout(location=0) in vec2 pos;layout(location=1) in vec3 tint;
      uniform vec4 view;uniform vec2 size;out vec3 col;
      void main(){vec2 p=(pos*view.xy+view.zw)/size;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);col=tint;}`,
      `#version 300 es
      precision mediump float;in vec3 col;out vec4 color;
      void main(){color=vec4(col,.94);}`);
    this.fabU=['view','size'].map(name=>gl.getUniformLocation(this.fabric,name));
    this.clothVAO=gl.createVertexArray();gl.bindVertexArray(this.clothVAO);this.fabricBuffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.fabricBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.cloth.byteLength,gl.DYNAMIC_DRAW);
    for(const [i,n,at] of [[0,2,0],[1,3,8]]){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,20,at);
    }
  }
  strands(f,dt,wind,time){
    const base={titan:[7,13,[.39,.23,.17]],phantom:[7,15,[.22,.32,.47]],viper:[0,10,[.15,.36,.31]],void:[7,16,[.30,.22,.42]]}[f.id];
    const [bone,size,color]=base,p=Motion.point(f,bone);
    const anchor={x:p.x-f.dir*(bone===0?6:12),y:p.y+(bone===0?-5:12)};
    let chain=this.chains.get(f);
    if(!chain||Math.hypot(chain[0].x-anchor.x,chain[0].y-anchor.y)>95){
      chain=Array.from({length:6},(_,i)=>({x:anchor.x-i*size*.84*f.dir,y:anchor.y+i*size*.47,dx:0,dy:0}));
      this.chains.set(f,chain);
    }
    chain[0].x=anchor.x;chain[0].y=anchor.y;
    for(let i=1;i<chain.length;i++){
      const q=chain[i],x=q.x,y=q.y;
      q.x+=q.dx*.91+(-f.dir*98+Math.sin(time*5-i*.55)*100+wind*170)*dt*dt;
      q.y+=q.dy*.91+(210+Math.sin(time*3+i)*28)*dt*dt;
      q.dx=q.x-x;q.dy=q.y-y;
    }
    for(let pass=0;pass<3;pass++)for(let i=1;i<chain.length;i++){
      const a=chain[i-1],q=chain[i],dx=q.x-a.x,dy=q.y-a.y,l=Math.hypot(dx,dy)||1,d=(l-size)/l;
      const move=i>1?.64:1;
      q.x-=dx*d*move;q.y-=dy*d*move;
      if(i>1){a.x+=dx*d*(1-move);a.y+=dy*d*(1-move);}
      q.y=Math.min(q.y,ArenaData.floor-3);
    }
    return {chain,color,width:bone===0?8:13};
  }
  fabricBeforeActors(list,view,scene,dt){
    const gl=this.gl;let cursor=0;
    for(const f of list){
      const {chain,color,width}=this.strands(f,Math.min(dt,.031),scene.windGust,scene.clock);
      const points=chain.map((p,i)=>{
        const prev=chain[Math.max(0,i-1)],next=chain[Math.min(chain.length-1,i+1)];
        const dx=next.x-prev.x,dy=next.y-prev.y,len=Math.hypot(dx,dy)||1,w=width*(1-.91*i/(chain.length-1));
        return [[p.x+dy/len*w*.52,p.y-dx/len*w*.52],[p.x-dy/len*w*.52,p.y+dx/len*w*.52]];
      });
      for(let i=1;i<points.length;i++){
        const alpha=.52+.48*(1-i/points.length);
        for(const [j,side] of [[i-1,0],[i-1,1],[i,0],[i,0],[i-1,1],[i,1]]){
          const coords=points[j][side];this.cloth[cursor++]=coords[0];this.cloth[cursor++]=coords[1];
          for(const c of color)this.cloth[cursor++]=c*alpha*(side?.21:.91);
        }
      }
    }
    gl.disable(gl.DEPTH_TEST);gl.useProgram(this.fabric);gl.bindVertexArray(this.clothVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.fabricBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.cloth,0,cursor);
    gl.uniform4f(this.fabU[0],view.k,view.k,view.x,view.y);gl.uniform2f(this.fabU[1],view.w,view.h);
    gl.drawArrays(gl.TRIANGLES,0,cursor/5);gl.enable(gl.DEPTH_TEST);
  }
  draw(v,scene,stage){
    const gl=this.gl;let n=0;
    for(const p of scene.particles){
      if(!p.active||p.kind===2||p.kind===3||n>=this.particles.length/9)continue;
      const col=scene.hexRgb(p.color);
      this.particles.set([p.x,p.y,p.vx,p.vy,col[0],col[1],col[2],p.life/p.maxLife,p.size],n++*9);
    }
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.spark);gl.bindVertexArray(this.sparkVAO);
    gl.uniform4f(this.u.camera,v.k,v.k,v.x,v.y);gl.uniform2f(this.u.size,v.w,v.h);
    gl.uniform1f(this.u.clock,scene.clock);gl.uniform3fv(this.u.stage,scene.hexRgb(stage.color));
    gl.uniform1i(this.u.air,1);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,Math.round(64*scene.quality));
    if(n){
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.particles,0,n*9);
      gl.uniform1i(this.u.air,0);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);
    }
    gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);
  }
}
