'use strict';
class ArenaShadows {
  constructor(gl,compile,vertex){
    this.gl=gl;this.res=512;this.frame=0;
    this.texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT16,this.res,this.res,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_SHORT,null);
    for(const [p,v] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],
      [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,p,v);
    this.fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.texture,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    this.ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    if(!this.ready)return;
    const link=(v,f)=>{
      const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,v));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      return p;
    };
    this.depth=link(vertex,`#version 300 es
      precision highp float;
      void main(){}`);
    gl.uniformBlockBinding(this.depth,gl.getUniformBlockIndex(this.depth,'Skeleton'),0);
    this.du={};
    for(const name of ['place','sole','secondary','shadowBasisX','shadowBasisY','shadowBasisZ','mapPass'])this.du[name]=gl.getUniformLocation(this.depth,name);
    this.floor=link(`#version 300 es
      out vec2 uv;
      void main(){vec2 p=vec2(gl_VertexID%2,gl_VertexID/2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`,`#version 300 es
      precision highp float;
      in vec2 uv;out vec4 color;
      uniform sampler2D depthMap;
      uniform vec3 shadowBasisX,shadowBasisY,shadowBasisZ;
      uniform vec3 camera;uniform vec2 resolution;uniform float groundY;
      void main(){
        vec2 px=vec2(uv.x,1.-uv.y)*resolution;
        vec2 plot=(px-camera.yz)/camera.x;
        float z=(plot.y-groundY)/.40;
        if(z<-109.||z>560.)discard;
        vec3 point=vec3(plot.x-800.,groundY-650.,z);
        vec3 p=vec3(dot(point,shadowBasisX),dot(point,shadowBasisY),dot(point,shadowBasisZ))*.5+.5;
        if(any(lessThan(p.xy,vec2(.007)))||any(greaterThan(p.xy,vec2(.993))))discard;
        float shade=0.;
        for(int i=0;i<5;i++){
          float a=float(i)*1.256637;vec2 stepUV=vec2(cos(a),sin(a))*.0034;
          shade+=step(texture(depthMap,p.xy+stepUV).r+.0028,p.z);
        }
        color=vec4(.017,.027,.048,shade*.077*smoothstep(-109.,-55.,z));
      }`);
    this.fu={};
    for(const name of ['depthMap','camera','resolution','groundY','shadowBasisX','shadowBasisY','shadowBasisZ'])this.fu[name]=gl.getUniformLocation(this.floor,name);
    this.quad=gl.createVertexArray();
  }
  basis(sun){
    const l=[sun[0],-Math.max(.44,sun[1]),sun[2]||.38],len=Math.hypot(...l);
    l.forEach((n,i)=>l[i]=n/len);
    const d=Math.hypot(l[0],l[1]),x=[-l[1]/d,l[0]/d,0];
    const y=[l[1]*x[2]-l[2]*x[1],l[2]*x[0]-l[0]*x[2],l[0]*x[1]-l[1]*x[0]];
    return [x.map(n=>n/950),y.map(n=>n/674),l.map(n=>-n/920)];
  }
  uniforms(u){
    const gl=this.gl;['shadowBasisX','shadowBasisY','shadowBasisZ'].forEach((name,i)=>gl.uniform3fv(u[name],this.axes[i]));
  }
  draw(renderer,list,view,sun) {
    if(!this.ready)return;
    const gl=this.gl;
    if(this.frame++%2===0||!this.axes){
      this.axes=this.basis(sun);
      gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);gl.viewport(0,0,this.res,this.res);
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.useProgram(this.depth);
      gl.uniform1i(this.du.mapPass,1);this.uniforms(this.du);
      for(const f of list){
        renderer.poseUniforms(this.du,f);gl.bindVertexArray(renderer.mesh(f.id,true));
        gl.drawElements(gl.TRIANGLES,renderer.rigs[f.id].shadow.count,gl.UNSIGNED_INT,0);
        if(f.id==='phantom'&&renderer.swordVao){gl.bindVertexArray(renderer.swordVao);gl.drawElements(gl.TRIANGLES,renderer.swordCount,gl.UNSIGNED_SHORT,0);}
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    gl.viewport(0,0,view.w,view.h);
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.floor);this.uniforms(this.fu);gl.bindVertexArray(this.quad);
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.uniform1i(this.fu.depthMap,4);
    gl.uniform3f(this.fu.camera,view.k,view.x,view.y);gl.uniform2f(this.fu.resolution,view.w,view.h);
    gl.uniform1f(this.fu.groundY,ArenaData.floor);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);
  }
}
