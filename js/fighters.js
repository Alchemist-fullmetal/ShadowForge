'use strict';
class FighterRenderer {
  constructor(canvas, fallback, rigs, data) {
    this.canvas = canvas; this.flat = fallback.getContext('2d'); this.data = data;
    this.rigs = rigs; this.meshes = new Map(); this.textures = new Map(); this.motion = new WeakMap();
    this.swordVao = null; this.swordCount = 0;
    try {
      this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
      if (this.gl) this.setup();
    } catch (e) { console.warn('Sprite fallback:', e.message); this.gl = null; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; });
  }

  setup() {
    const gl = this.gl;
    const shader = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 pos;
    layout(location=1) in vec3 norm;
    layout(location=2) in vec4 joints;
    layout(location=3) in vec4 weights;
    layout(location=4) in vec3 surfaceColor;
    layout(std140) uniform Skeleton { mat4 palette[65]; };
    uniform vec4 place;      // x, floor-y, dir, scale
    uniform vec4 view;       // k, k, ox, oy
    uniform vec2 size;
    uniform float sole;
    uniform vec2 secondary;  // lean, lift
    uniform float zBias;
    uniform bool mapPass;
    uniform vec3 shadowBasisX,shadowBasisY,shadowBasisZ;
    out vec3 pigment;
    out vec3 normal;
    out vec3 worldPos;
    out float height;
    out vec3 localBind;
    mat4 joint(int j) { return palette[j]; }
    void main() {
      vec4 w = weights / max(dot(weights, vec4(1.0)), 0.00001);
      mat4 skin = w.x * joint(int(joints.x)) + w.y * joint(int(joints.y)) + w.z * joint(int(joints.z)) + w.w * joint(int(joints.w));
      vec3 p = (skin * vec4(pos, 1.0)).xyz;
      float h = max(0.0, p.y - sole);
      float lateral = (p.z * 0.985 + p.x * 0.17 + secondary.x * h) * place.z;
      float wx = place.x + lateral * place.w;
      float wy = place.y - (p.y - sole + secondary.y * h) * place.w;
      vec2 screen = (vec2(wx, wy) * view.xy + view.zw) / size;
      float zDepth = clamp((p.x * 0.985 - p.z * 0.17) * 0.28 + zBias, -0.95, 0.95);
      gl_Position = vec4(screen.x * 2.0 - 1.0, 1.0 - screen.y * 2.0, zDepth, 1.0);
      vec3 n = mat3(skin) * norm;
      normal = vec3((n.z * 0.985 + n.x * 0.17) * place.z, n.y, -n.x * 0.985 + n.z * 0.17);
      worldPos = vec3(wx, wy, (p.x * 0.985 - p.z * 0.17) * place.w);
      if(mapPass){
        vec3 r=worldPos-vec3(800.,650.,0.);
        gl_Position=vec4(dot(r,shadowBasisX),dot(r,shadowBasisY),dot(r,shadowBasisZ),1.);
      }
      pigment=surfaceColor;
      height = p.y;
      localBind = pos;
    }`;

    const frag = `#version 300 es
    precision highp float;
    in vec3 normal;
    in vec3 worldPos;
    in float height;
    in vec3 localBind;
    in vec3 pigment;
    uniform vec3 trim;
    uniform float cinematic;
    uniform vec3 lightColor;
    uniform vec3 stageColor;
    uniform vec3 sun;
    uniform float flash;
    uniform float armed;
    uniform float stress;
    uniform float isWeapon;
    uniform float bladeActive;
    uniform vec3 impactColor;
    uniform vec2 localLight;
    uniform vec4 pointLights[6]; // world_x, world_y, strength, radius
    uniform vec3 pointCols[6];
    out vec4 color;
    void main() {
      vec3 n = normalize(normal);
      // Subtle micro-grain weave modulation on shadow silhouettes
      float grain = sin(localBind.x * 65.0) * sin(localBind.y * 65.0) * 0.04;
      n = normalize(n + vec3(grain, grain * 0.5, 0.0));
      vec3 sunDir = normalize(sun);
      vec3 viewDir = vec3(0.0, 0.0, 1.0);
      float lit = max(dot(n, sunDir), 0.0);
      float hemi = n.y * 0.5 + 0.5;
      float rim = pow(clamp(1.0 - abs(n.z), 0.0, 1.0), isWeapon > 0.5 ? 1.8 : 2.35);
      vec3 halfSun = normalize(sunDir + viewDir);
      float spec = pow(max(dot(n, halfSun), 0.0), isWeapon > 0.5 ? 42.0 : 18.0);

      float band=.075+.24*smoothstep(.17,.22,lit)+.34*smoothstep(.54,.58,lit)+.26*smoothstep(.83,.90,lit);
      float belt=(1.-smoothstep(.007,.022,abs(localBind.y-.98)));
      float cloth=.5+.5*sin(localBind.y*84.+localBind.z*19.);
      float torso=smoothstep(.72,.91,height)*(1.-smoothstep(1.25,1.45,height));
      float seam=belt*.38+torso*.12*smoothstep(.9,1.,cloth);
      float fold=clamp(length(fwidth(n))*.32,0.,.65);
      float occ=mix(.72,1.,smoothstep(.08,.9,height))*(1.-fold*.40);
      vec3 baseInk=vec3(.017,.026,.048)+trim*(.012+seam*.22);
      vec3 col=(baseInk+lightColor*(.138*band+.018*hemi)+stageColor*(.022*(1.-hemi)))*occ;
      float contour=smoothstep(.68,.95,rim)*(.25+.75*smoothstep(.06,.52,lit+max(0.,n.y)*.28));
      col+=mix(trim,lightColor,.58)*(rim*(.085+.19*band)+contour*.23+spec*.07);
      col+=trim*seam*(.16+.32*band);
      if(isWeapon>.5){
        vec3 steel=pow(clamp(pigment,.02,1.),vec3(.78));
        col=steel*(.13+.54*band)+lightColor*(spec*.7+rim*.22);
      }
      col*=1.+cinematic*.085;

      // Dynamic multi-source stage & combat point light propagation
      for (int i = 0; i < 6; i++) {
        if (pointLights[i].z <= 0.005) continue;
        vec3 lp = vec3(pointLights[i].xy, 40.0);
        vec3 toL = lp - worldPos;
        float dist = length(toL);
        float atten = exp(-dist / max(40.0, pointLights[i].w * 0.75)) * pointLights[i].z;
        vec3 ld = toL / max(1.0, dist);
        float ndl = max(dot(n, ld), 0.0);
        float lRim = rim * (0.35 + 0.65 * ndl);
        float lSpec = pow(max(dot(n, normalize(ld + viewDir)), 0.0), isWeapon > 0.5 ? 36.0 : 14.0);
        col += pointCols[i] * atten * (0.16 * ndl + 0.34 * lRim + 0.22 * lSpec);
      }

      // Impact flash focused along silhouette & impact vector (preserves shadow depth!)
      float hitSide = 0.35 + 0.65 * max(n.x * localLight.x, 0.0);
      col += impactColor * localLight.y * (0.14 + 0.56 * rim) * hitSide;
      col += mix(lightColor, vec3(1.0, 0.94, 0.85), 0.55) * flash * (0.045 + 0.52 * rim);

      // Empowered energy rim + guard-stress crimson edge pulse
      if (armed > 0.01) {
        col += vec3(1.0, 0.78, 0.34) * armed * (0.12 + 0.52 * rim);
      }
      if (stress > 0.55) {
        float warn = (stress - 0.55) / 0.45;
        col += vec3(1.0, 0.36, 0.24) * warn * (0.08 + 0.38 * rim);
      }
      if (isWeapon > 0.5 && bladeActive > 0.01) {
        col += mix(stageColor, vec3(0.95, 0.98, 1.0), 0.45) * bladeActive * (0.22 + 0.65 * rim);
      }
      color = vec4(col, 1.0);
    }`;

    const pr = gl.createProgram();
    gl.attachShader(pr, shader(gl.VERTEX_SHADER, vertex));
    gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
    this.program=pr;gl.useProgram(pr);
    this.u = {};
    for (const name of ['place', 'view', 'size', 'sole', 'lightColor', 'stageColor', 'sun', 'flash', 'armed', 'stress', 'isWeapon', 'bladeActive', 'impactColor', 'localLight', 'secondary', 'zBias', 'pointLights', 'pointCols', 'trim', 'cinematic']) {
      this.u[name] = gl.getUniformLocation(pr, name);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniformBlockBinding(pr, gl.getUniformBlockIndex(pr, 'Skeleton'), 0);
    this.bones = gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.bones);
    gl.bufferData(gl.UNIFORM_BUFFER, 65 * 64, gl.DYNAMIC_DRAW);
    this.buildSword();
    this.shadowMap=new ArenaShadows(gl,shader,vertex);
    this.effects=new AtmosphereFX(gl,shader);
  }

  buildSword() {
    const gl=this.gl,s=globalThis.FORGED_SWORD;
    const verts=Motion.bytes(s.v),nVerts=verts.byteLength/12;
    const joints=new Uint8Array(nVerts*4),weights=new Float32Array(nVerts*4);
    for(let i=0;i<nVerts;i++){joints[i*4]=s.joint;weights[i*4]=1;}
    this.swordVao=gl.createVertexArray();gl.bindVertexArray(this.swordVao);
    for(const [i,arr,n,type,normalized] of [[0,verts,3,gl.FLOAT,false],[1,Motion.bytes(s.n),3,gl.FLOAT,false],
      [2,joints,4,gl.UNSIGNED_BYTE,false],[3,weights,4,gl.FLOAT,false],[4,Motion.bytes(s.c),3,gl.UNSIGNED_BYTE,true]]){
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,normalized,0,0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,Motion.bytes(s.i),gl.STATIC_DRAW);this.swordCount=s.count;
  }

  mesh(id,shadow=false) {
    const key=shadow?id+'-shadow':id;
    if (this.meshes.has(key)) return this.meshes.get(key);
    const gl = this.gl, m = shadow?this.rigs[id].shadow:this.rigs[id], vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const decode = Motion.bytes;
    for (const [i, key, n, type] of [[0, 'v', 3, gl.FLOAT], [1, 'n', 3, gl.FLOAT], [2, 'j', 4, gl.UNSIGNED_BYTE], [3, 'w', 4, gl.FLOAT]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, decode(m[key]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, decode(m.i), gl.STATIC_DRAW);
    this.meshes.set(key, vao); return vao;
  }

  poseUniforms(u,f){
    const gl=this.gl;
    gl.bufferSubData(gl.UNIFORM_BUFFER,0,Skeleton.palette(f));
    gl.uniform4f(u.place,f.x,ArenaData.floor-f.y+(f.visualY||0),f.dir,ArenaData.scale*ArenaData.fighters[f.id].scale);
    gl.uniform2f(u.secondary,f.lean||0,f.lift||0);gl.uniform1f(u.sole,f.sole);
  }

  draw(list, view, stage, impact, sceneLights = [], cinematic=0, scene=null, dt=0) {
    const gl = this.gl, c = this.flat;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    if (gl) {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.shadowMap.draw(this,list,view,stage.sun);
      if(scene)this.effects.fabricBeforeActors(list,view,scene,dt);
      gl.useProgram(this.program);
      gl.uniform1f(this.u.cinematic,cinematic);
      gl.uniform4f(this.u.view, view.k, view.k, view.x, view.y);
      gl.uniform2f(this.u.size, view.w, view.h);
      gl.uniform3fv(this.u.lightColor, stage.light);
      const sc = [1, 3, 5].map(i => parseInt(stage.color.slice(i, i + 2), 16) / 255);
      gl.uniform3fv(this.u.stageColor, sc);
      gl.uniform3fv(this.u.sun, stage.sun);
      const pl = new Float32Array(24), pc = new Float32Array(18);
      for (let i = 0; i < 6; i++) {
        const L = sceneLights[i];
        if (L) {
          pl[i * 4] = L.x; pl[i * 4 + 1] = L.y; pl[i * 4 + 2] = L.str; pl[i * 4 + 3] = L.r;
          pc[i * 3] = L.col[0]; pc[i * 3 + 1] = L.col[1]; pc[i * 3 + 2] = L.col[2];
        }
      }
      gl.uniform4fv(this.u.pointLights, pl);
      gl.uniform3fv(this.u.pointCols, pc);
    }

    for (let idx = 0; idx < list.length; idx++) {
      const f = list[idx];
      if (!gl) { this.sprite(f, view); continue; }
      gl.bindVertexArray(this.mesh(f.id));
      this.poseUniforms(this.u,f);
      const trim={titan:[.93,.58,.30],phantom:[.37,.69,1],viper:[.48,.89,.73],void:[.70,.42,1]}[f.id];
      gl.uniform3fv(this.u.trim,trim);
      gl.uniform1f(this.u.flash, Math.min(1.5, f.flash * 8));
      gl.uniform1f(this.u.armed, f.armed || f.attack?.powered ? 1.0 : 0.0);
      gl.uniform1f(this.u.stress, (f.stress || 0) / 100);
      gl.uniform1f(this.u.isWeapon, 0.0);
      gl.uniform1f(this.u.bladeActive, 0.0);
      // True depth-aware compositing: small zBias gives foreground attacker subtle precedence without clearing depth buffer!
      const zBias = list.length > 1 ? (f.attack ? -0.025 : idx === 0 ? -0.01 : 0.015) : 0.0;
      gl.uniform1f(this.u.zBias, zBias);
      const dx = impact ? impact.x - f.x : 0, color = impact?.color || stage.color;
      const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
      gl.uniform3fv(this.u.impactColor, rgb);
      gl.uniform2f(this.u.localLight, Math.sign(dx) * f.dir, impact ? impact.strength * Math.exp(-Math.abs(dx) / 210) : 0);
      gl.drawElements(gl.TRIANGLES, this.rigs[f.id].count, gl.UNSIGNED_INT, 0);

      // Draw bone-attached 3D longsword in the exact same skinning space!
      if (f.id === 'phantom' && this.swordVao) {
        gl.bindVertexArray(this.swordVao);
        gl.uniform1f(this.u.isWeapon, 1.0);
        const activeBlade = (f.attack && f.phase >= f.attack.spec.open && f.phase <= f.attack.spec.close) || f.armed ? 1.0 : 0.15;
        gl.uniform1f(this.u.bladeActive, activeBlade);
        gl.drawElements(gl.TRIANGLES, this.swordCount, gl.UNSIGNED_SHORT, 0);
      }
    }
  }

  sprite(f, v) {
    const c = this.flat;
    const draw = (clip, phase, opacity) => {
      const s = this.data[f.id].clips[clip].sprite;
      if (!this.textures.has(s.file)) { const im = new Image(); im.src = s.file; this.textures.set(s.file, im); }
      const im = this.textures.get(s.file); if (!im.naturalWidth) return;
      const n = Math.round(phase * (s.n - 1)), scale = ArenaData.scale * ArenaData.fighters[f.id].scale / s.scale;
      c.save(); c.setTransform(v.k, 0, 0, v.k, v.x, v.y);
      c.translate(f.x + (f.visualX || 0), ArenaData.floor - f.y + (f.visualY || 0) + f.sole * s.scale * scale);
      c.scale(f.dir * scale, scale); c.transform(1, 0, -(f.lean || 0), 1 + (f.lift || 0), 0, 0);
      c.globalAlpha = opacity; c.imageSmoothingQuality = 'high';
      c.drawImage(im, n % s.cols * s.w, Math.floor(n / s.cols) * s.h, s.w, s.h, -s.ox, -s.oy, s.w, s.h);
      c.restore();
    };
    // Legacy sprite sheets contain the body only. Draw the weapon from the
    // same current rig landmarks as WebGL, so fallback never uses the old reversed blade.
    if(f.id==='phantom'){
      const w=Motion.blade(f);c.save();c.setTransform(v.k,0,0,v.k,v.x,v.y);
      const line=(a,b,width,color)=>{c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.lineWidth=width;c.strokeStyle=color;c.lineCap='round';c.stroke();};
      line(w.pommel,w.guard,5.5,'#62513b');
      line(w.guardEnds[0],w.guardEnds[1],4.5,'#9e8963');
      const dx=w.tip.x-w.base.x,dy=w.tip.y-w.base.y,len=Math.hypot(dx,dy)||1;
      const width=Math.min(8,len*.13),nx=-dy/len*width,ny=dx/len*width;
      c.beginPath();c.moveTo(w.base.x+nx,w.base.y+ny);c.lineTo(w.tip.x,w.tip.y);c.lineTo(w.base.x-nx,w.base.y-ny);c.closePath();c.fillStyle='#a6aeb4';c.fill();
      line(w.base,w.tip,1.4,'#d8d8d2');c.restore();
    }
    if (f.lastSprite && f.lastSprite.clip !== f.clip) f.fadeSprite = f.lastSprite;
    if (f.fade && f.fadeSprite) draw(f.fadeSprite.clip, f.fadeSprite.phase, f.sample.blend);
    draw(f.clip, f.sample.phase, f.fadeSprite ? 1 - f.sample.blend : 1);
    f.lastSprite = { clip: f.clip, phase: f.sample.phase };
  }
}
