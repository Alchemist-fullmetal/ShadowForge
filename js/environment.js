'use strict';
class ArenaEnvironment {
  constructor() {
    this.fog = this.texture(384, 96, (c, w, h) => {
      const rand = Combat.rng(112);
      for (let i = 0; i < 36; i++) {
        const x = rand() * w, y = (.25 + rand() * .5) * h;
        c.save(); c.translate(x, y); c.scale(28 + rand() * 70, 7 + rand() * 18);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, '#cdd9ff22'); g.addColorStop(1, '#cdd9ff00');
        c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
      }
      c.globalCompositeOperation = 'destination-in';
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#fff0'); g.addColorStop(.2, '#fff'); g.addColorStop(.8, '#fff'); g.addColorStop(1, '#fff0');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    this.rocks = {};
    for (const id of Object.keys(ArenaData.stages)) {
      this.rocks[id] = this.texture(512, 64, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, ArenaData.stages[id].color + '00');
        g.addColorStop(1, ArenaData.stages[id].color + '1c');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
    }
  }
  texture(w, h, paint) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    paint(cv.getContext('2d'), w, h); return cv;
  }
  lamp(c, x, y, r, color, strength) {
    c.save(); c.globalCompositeOperation = 'screen';
    c.globalAlpha = Math.max(0, Math.min(1, strength));
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(.28, color + '55'); g.addColorStop(1, color + '00');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
  }
  nearHorizon(c, key, v, cam, time) {
    const k = v.k * .74, x = v.w / 2 + (800 - cam) * k, y = v.y + 721 * v.k;
    c.drawImage(this.rocks[key], x - 1024 * k, y - 64 * k, 2048 * k, 64 * k);
    c.save(); c.translate(x, y); c.scale(k, k);
    if (key === 'mere') {
      for (const xx of [-520, -240, 260, 560]) {
        c.strokeStyle = '#c8acfa';
        for (let j = 0; j < 2; j++) {
          const u = (time * .42 + j / 2) % 1;
          c.globalAlpha = .20 * (1 - u);
          c.beginPath(); c.ellipse(xx, -6 - u * 10, 14 + u * 55, 2 + u * 3, 0, 0, Math.PI * 2); c.stroke();
        }
        c.globalAlpha = 1;
      }
    } else if (key === 'yard') {
      const a = ((time * 92) % 2440) - 1220;
      c.save(); c.globalAlpha = .38; c.fillStyle = '#17252b'; c.fillRect(a, -310, 420, 24);
      for (let j = 0; j < 9; j++) {
        c.fillStyle = j % 3 ? '#a2c5ab' : '#f0d3a1'; c.fillRect(a + 12 + j * 44, -304, 29, 9);
      }
      c.restore();
      for (const xx of [-650, 630]) this.lamp(c, xx, -230, 140, '#eac481', .22 + .05 * Math.sin(time * 3 + xx));
    } else if (key === 'rift') {
      for (const xx of [-680, 640]) this.lamp(c, xx, -54, 98, '#a39ade', .2 + .09 * Math.sin(time * 1.4 + xx));
    } else {
      for (const xx of [-720, 660]) this.lamp(c, xx, -95, 110, '#d0e4ef', .16 + .05 * Math.sin(time * 1.7 + xx));
    }
    c.restore();
  }
  atmosphere(c, key, v, cam, time, foreground = false) {
    const count = foreground ? 2 : 3, w = v.w * (foreground ? .58 : .68), span = v.w + w * 2;
    c.save();
    for (let i = 0; i < count; i++) {
      const x = ((time * (foreground ? 22 : 11) * (key === 'abbey' ? 1 : -1) + i * span / count + (800 - cam) * .4 + span * 10000) % span) - w;
      const y = v.y + (foreground ? 780 : 675 - i * 24) * v.k + Math.sin(time * .5 + i) * 10 * v.k;
      c.globalAlpha = foreground ? .36 : key === 'rift' ? .68 : .48;
      c.drawImage(this.fog, x, y - 35 * v.k, w, (foreground ? 65 : 100) * v.k);
    }
    c.restore();
  }
  cast(c, f, sun) {
    const ankles = [Motion.point(f, 4), Motion.point(f, 5)], a = Math.max(.34, sun[1]);
    const opacity = Math.max(.22, 1 - f.y / 340);
    const points = Array.from({ length: 15 }, (_, i) => {
      const p = Motion.point(f, i), h = Math.max(0, ArenaData.floor - p.y);
      return { x: p.x - sun[0] / a * h * .58, y: ArenaData.floor + h * .12 };
    });
    const links = [[0, 7], [7, 1], [7, 6], [6, 3], [7, 14], [14, 2], [1, 10], [10, 4], [1, 11], [11, 5]];
    c.save(); c.lineCap = 'round'; c.globalAlpha = opacity * .34;
    c.beginPath();
    for (const [i, j] of links) { const p = points[i], q = points[j]; c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); }
    c.lineWidth = 18; c.strokeStyle = 'rgba(7,10,16,0.62)'; c.stroke();
    c.restore();
    return ankles;
  }
}

class StageGL {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.textures = new Map();
    this.fbo = null;
    this.fboTex = null;
    this.fboW = 0;
    this.fboH = 0;
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
      if (gl && typeof gl.createShader === 'function') {
        this.gl = gl;
        this.setup();
      }
    } catch (_) {
      this.gl = null;
    }
    if (canvas.addEventListener) canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; });
  }

  compile(type, src) {
    const gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }

  program(vsSrc, fsSrc) {
    const gl = this.gl, p = gl.createProgram();
    gl.attachShader(p, this.compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, this.compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }

  setup() {
    const gl = this.gl;
    // Unit quad [0,0]..[1,1]
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // 1. Sprite / Parallax / Wind-Sway / Emissive Shader
    const spriteVS = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 uv;
    uniform vec4 rect;      // x, y, w, h in clip-aligned pixels (top-left origin)
    uniform vec2 res;       // viewport w, h
    uniform vec2 pivot;     // rotation pivot in normalized [0..1]
    uniform float rot;      // radians
    uniform vec4 wind;      // amp, freq, time, phase
    uniform float flipX;
    out vec2 vUv;
    void main() {
      vec2 p = (uv - pivot) * rect.zw;
      float c = cos(rot), s = sin(rot);
      vec2 r = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + pivot * rect.zw;
      // Anchor bottom roots (uv.y == 1) while top canopy sways in wind
      float flex = pow(max(0.0, 1.0 - uv.y), 1.65);
      r.x += sin(wind.z * wind.y + wind.w + uv.y * 2.4) * wind.x * flex;
      vec2 px = rect.xy + r;
      vec2 ndc = vec2((px.x / res.x) * 2.0 - 1.0, 1.0 - (px.y / res.y) * 2.0);
      gl_Position = vec4(ndc, 0.0, 1.0);
      vUv = vec2(flipX > 0.5 ? 1.0 - uv.x : uv.x, uv.y);
    }`;
    const spriteFS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D tex;
    uniform vec4 tint;      // rgb, alpha
    uniform vec3 fogColor;
    uniform float fogAmt;
    uniform vec3 rimColor;
    uniform float rimAmt;
    uniform float glowMask; // >0 boosts emissive bright parts (lantern core, runes)
    out vec4 outCol;
    void main() {
      vec4 t = texture(tex, vUv);
      if (t.a < 0.015) discard;
      vec3 col = t.rgb * tint.rgb;
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      if (glowMask > 0.0) {
        float core = smoothstep(0.45, 0.92, lum);
        col += rimColor * core * glowMask;
      }
      // Subtle edge rim response from combat flashes
      col += rimColor * rimAmt * (0.25 + 0.75 * smoothstep(0.15, 0.8, lum)) * (1.0 - vUv.y * 0.5);
      col = mix(col, fogColor, fogAmt * (0.3 + 0.7 * vUv.y));
      outCol = vec4(col, t.a * tint.a);
    }`;
    this.spriteProg = this.program(spriteVS, spriteFS);
    this.su = {};
    for (const k of ['rect', 'res', 'pivot', 'rot', 'wind', 'flipX', 'tex', 'tint', 'fogColor', 'fogAmt', 'rimColor', 'rimAmt', 'glowMask']) {
      this.su[k] = gl.getUniformLocation(this.spriteProg, k);
    }

    // 2. Atmosphere / Sky Scattering / Lake Water Reflection / Fog / God-Rays Shader
    const atmoVS = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 uv;
    uniform vec4 rect;
    uniform vec2 res;
    out vec2 vUv;
    void main() {
      vec2 px = rect.xy + uv * rect.zw;
      gl_Position = vec4((px.x / res.x) * 2.0 - 1.0, 1.0 - (px.y / res.y) * 2.0, 0.0, 1.0);
      vUv = uv;
    }`;
    const atmoFS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform int mode;       // 0=godrays+fog, 1=mere water reflection, 2=yard viaduct+train, 3=rift volcanic glow
    uniform float time;
    uniform float cam;
    uniform vec3 stageColor;
    uniform vec3 sunPos;    // normalized screen x,y + intensity
    uniform vec4 ripples[4]; // x_norm, time_age, strength, unused
    uniform vec4 lights[4];  // x_norm, y_norm, strength, radius
    uniform vec3 lightCols[4];
    out vec4 outCol;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
      return v;
    }
    void main() {
      if (mode == 0) {
        // Volumetric diagonal god-rays + drifting multi-octave mist
        vec2 dir = normalize(vec2(sunPos.x - 0.5, -0.85));
        float rayCoord = dot(vUv - vec2(sunPos.x, 0.0), vec2(-dir.y, dir.x));
        float rays = pow(0.5 + 0.5 * sin(rayCoord * 24.0 + time * 0.25), 3.0) * 0.65
                   + pow(0.5 + 0.5 * sin(rayCoord * 11.0 - time * 0.14), 2.0) * 0.35;
        float distFall = exp(-length(vUv - vec2(sunPos.x, 0.1)) * 1.45);
        float mist = fbm(vec2(vUv.x * 3.8 + time * 0.035 + cam * 0.0004, vUv.y * 2.5 - time * 0.015));
        float lowMist = smoothstep(0.28, 0.96, vUv.y) * mist;
        vec3 col = stageColor * (rays * distFall * 0.19 * sunPos.z + lowMist * 0.32);
        float alpha = clamp(rays * distFall * 0.18 + lowMist * 0.42, 0.0, 0.58);
        outCol = vec4(col, alpha);
      } else if (mode == 1) {
        // Vesper Mere animated lake surface + ripples + lantern reflection
        float wave = sin(vUv.x * 54.0 + time * 1.8 + vUv.y * 22.0) * 0.004 * (0.3 + vUv.y);
        float rippleBoost = 0.0;
        for (int i = 0; i < 4; i++) {
          if (ripples[i].z > 0.01) {
            float d = length(vec2((vUv.x - ripples[i].x) * 3.8, vUv.y - 0.65));
            float ring = sin((d - ripples[i].y * 0.45) * 48.0) * exp(-abs(d - ripples[i].y * 0.45) * 14.0);
            rippleBoost += ring * ripples[i].z * 0.18;
          }
        }
        float horizonFade = smoothstep(0.0, 0.26, vUv.y);
        vec3 waterCol = mix(vec3(0.14, 0.12, 0.25), vec3(0.06, 0.06, 0.13), vUv.y);
        // Specular streak shimmer from moon & lanterns
        float streak = fbm(vec2((vUv.x + wave) * 16.0 + time * 0.18, vUv.y * 28.0));
        waterCol += stageColor * pow(streak, 2.2) * 0.24 * (1.0 - vUv.y * 0.45);
        for (int i = 0; i < 4; i++) {
          float dx = abs(vUv.x - lights[i].x + wave * 3.0);
          float refl = exp(-dx * 28.0) * lights[i].z * (0.35 + 0.65 * pow(streak, 1.4));
          waterCol += lightCols[i] * refl * 0.55;
        }
        waterCol += stageColor * max(0.0, rippleBoost);
        outCol = vec4(waterCol, horizonFade * 0.78);
      } else if (mode == 2) {
        // Last Platform: distant misty silhouette trestle & softly glowing passing train
        float bridgeBand = smoothstep(0.47, 0.49, vUv.y) * (1.0 - smoothstep(0.57, 0.59, vUv.y));
        float pillar = smoothstep(0.84, 0.87, fract(vUv.x * 6.0 + cam * 0.0002));
        float underArch = smoothstep(0.57, 0.59, vUv.y) * pillar;
        float trainX = fract(vUv.x - time * 0.065);
        float carBody = smoothstep(0.14, 0.15, trainX) * (1.0 - smoothstep(0.50, 0.51, trainX))
                      * smoothstep(0.36, 0.38, vUv.y) * (1.0 - smoothstep(0.47, 0.49, vUv.y));
        float win = smoothstep(0.25, 0.36, fract(trainX * 64.0)) * (1.0 - smoothstep(0.72, 0.82, fract(trainX * 64.0)))
                  * smoothstep(0.40, 0.415, vUv.y) * (1.0 - smoothstep(0.44, 0.455, vUv.y));
        float mistFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
        vec3 col = vec3(0.06, 0.11, 0.11) * max(bridgeBand, max(underArch, carBody));
        col += vec3(0.95, 0.76, 0.44) * win * carBody * 0.45;
        float a = max(bridgeBand, max(underArch * 0.65, carBody)) * 0.46 * mistFade;
        outCol = vec4(col, a);
      } else {
        // Rift volcanic ember glow
        float pulse = 0.75 + 0.25 * sin(time * 1.4) * sin(time * 0.63 + vUv.x * 4.0);
        float glow = exp(-abs(vUv.y - 0.85) * 4.5) * fbm(vec2(vUv.x * 5.0, time * 0.12));
        outCol = vec4(vec3(0.42, 0.28, 0.65) * glow * pulse, glow * 0.48);
      }
    }`;
    this.atmoProg = this.program(atmoVS, atmoFS);
    this.au = {};
    for (const k of ['rect', 'res', 'mode', 'time', 'cam', 'stageColor', 'sunPos', 'ripples', 'lights', 'lightCols']) {
      this.au[k] = gl.getUniformLocation(this.atmoProg, k);
    }

    // 3. 2.5D Perspective Floor Shader (Specular Puddle/Ice Reflections + Dynamic Point Lights + Projected Shadows)
    const floorVS = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 uv;
    uniform vec4 rect;
    uniform vec2 res;
    uniform vec2 uvScroll; // x offset in texture space, uv scale
    out vec2 vUv;
    out vec2 vScreen;
    void main() {
      vec2 px = rect.xy + uv * rect.zw;
      gl_Position = vec4((px.x / res.x) * 2.0 - 1.0, 1.0 - (px.y / res.y) * 2.0, 0.0, 1.0);
      vUv = vec2(uv.x * uvScroll.y + uvScroll.x, uv.y);
      vScreen = px;
    }`;
    const floorFS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec2 vScreen;
    uniform sampler2D tex;
    uniform sampler2D specTex;
    uniform vec3 stageColor;
    uniform vec4 lights[6];     // screen_x, screen_y, strength, radius_px
    uniform vec3 lightCols[6];
    uniform vec4 fighters[2];   // screen_x, screen_y_feet, scale, alpha
    uniform vec3 sunDir;
    uniform float viewK;
    out vec4 outCol;
    void main() {
      vec4 base = texture(tex, vUv);
      if (base.a < 0.01) discard;
      float spec = texture(specTex, vUv).r;
      vec3 col = base.rgb;

      // Ambient specular sky/horizon bounce on wet puddles / ice / obsidian
      col += stageColor * spec * (0.08 + 0.16 * (1.0 - vUv.y));

      // Dynamic point light propagation + specular floor reflection
      for (int i = 0; i < 6; i++) {
        if (lights[i].z <= 0.002) continue;
        vec2 d = vScreen - lights[i].xy;
        // Perspective-squashed ellipse distance along the floor plane
        vec2 ell = vec2(d.x, d.y * 2.45);
        float r = max(12.0, lights[i].w);
        float atten = exp(-dot(ell, ell) / (r * r));
        // Diffuse floor illumination
        col += lightCols[i] * lights[i].z * atten * (0.28 + 0.55 * spec);
        // Planar glossy streak reflection below light source
        float streakX = exp(-abs(d.x) / (18.0 * viewK + r * 0.14));
        float streakY = smoothstep(-8.0, 180.0 * viewK, d.y) * exp(-max(0.0, d.y) / (190.0 * viewK));
        col += lightCols[i] * lights[i].z * spec * streakX * streakY * 0.55;
      }

      // Soft contact AO & projected directional shadows + faint wet reflection of fighters
      float shadow = 0.0;
      for (int i = 0; i < 2; i++) {
        if (fighters[i].w <= 0.01) continue;
        vec2 fpos = fighters[i].xy;
        float sc = fighters[i].z;
        // Grounded contact shadow ellipse at feet
        vec2 dc = (vScreen - fpos) / vec2(68.0 * sc, 10.5 * sc);
        shadow = max(shadow, exp(-dot(dc, dc) * 1.45) * 0.68 * fighters[i].w);
        // Directional projected body shadow along sun vector
        vec2 projTip = fpos + vec2(-sunDir.x / max(0.32, sunDir.y) * 95.0 * sc, 18.0 * sc);
        vec2 pa = vScreen - fpos, ba = projTip - fpos;
        float h = clamp(dot(pa, ba) / max(1.0, dot(ba, ba)), 0.0, 1.0);
        vec2 distP = (pa - ba * h) / vec2(28.0 * sc, 11.0 * sc);
        shadow = max(shadow, exp(-dot(distP, distP) * 1.5) * 0.36 * fighters[i].w * (1.0 - h * 0.45));
        // Wet floor reflection tint darkening in puddle below fighter
        float refDist = abs(vScreen.x - fpos.x) / (36.0 * sc);
        float refY = smoothstep(0.0, 16.0 * sc, vScreen.y - fpos.y) * exp(-max(0.0, vScreen.y - fpos.y) / (110.0 * sc));
        col *= 1.0 - spec * exp(-refDist * refDist) * refY * 0.35 * fighters[i].w;
      }
      col *= (1.0 - shadow * 0.72);
      outCol = vec4(col, base.a);
    }`;
    this.floorProg = this.program(floorVS, floorFS);
    this.fu = {};
    for (const k of ['rect', 'res', 'uvScroll', 'tex', 'specTex', 'stageColor', 'lights', 'lightCols', 'fighters', 'sunDir', 'viewK']) {
      this.fu[k] = gl.getUniformLocation(this.floorProg, k);
    }

    // 4. Post-Process Composite (Radial Shockwave Refraction + Vignette + Impact Bloom)
    const postVS = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 uv;
    out vec2 vUv;
    void main() {
      gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
      vUv = vec2(uv.x, 1.0 - uv.y);
    }`;
    const postFS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D sceneTex;
    uniform vec2 res;
    uniform vec4 shock;     // center_x_norm, center_y_norm, radius_norm, strength
    uniform float flash;
    uniform vec3 flashCol;
    out vec4 outCol;
    void main() {
      vec2 uv = vUv;
      float disp = 0.0;
      if (shock.w > 0.002) {
        vec2 aspect = vec2(res.x / max(1.0, res.y), 1.0);
        vec2 d = (uv - shock.xy) * aspect;
        float dist = length(d);
        float ring = exp(-pow((dist - shock.z) / max(0.015, 0.055), 2.0));
        vec2 dir = dist > 0.0001 ? d / dist : vec2(0.0);
        disp = ring * shock.w;
        uv -= (dir / aspect) * disp * 0.032;
      }
      // Subtle chromatic aberration on strong shockwave
      vec3 col;
      if (disp > 0.01) {
        float ca = disp * 0.006;
        col.r = texture(sceneTex, uv + vec2(ca, 0.0)).r;
        col.g = texture(sceneTex, uv).g;
        col.b = texture(sceneTex, uv - vec2(ca, 0.0)).b;
      } else {
        col = texture(sceneTex, uv).rgb;
      }
      // Subtle cinematic vignette framing the stage
      float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.34;
      col *= vig;
      col += flashCol * flash * 0.14;
      outCol = vec4(col, 1.0);
    }`;
    this.postProg = this.program(postVS, postFS);
    this.pu = {};
    for (const k of ['sceneTex', 'res', 'shock', 'flash', 'flashCol']) {
      this.pu[k] = gl.getUniformLocation(this.postProg, k);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  ensureFBO(w, h) {
    const gl = this.gl;
    if (this.fbo && this.fboW === w && this.fboH === h) return;
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.fboTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fboW = w;
    this.fboH = h;
  }

  getTex(img, repeatX = false) {
    if (!img || !img.naturalWidth) return null;
    if (this.textures.has(img)) return this.textures.get(img);
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeatX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(img, tex);
    return tex;
  }

  drawSprite(tex, rect, res, opts = {}) {
    if (!tex) return;
    const gl = this.gl, u = this.su;
    gl.useProgram(this.spriteProg);
    gl.bindVertexArray(this.quadVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u.tex, 0);
    gl.uniform4f(u.rect, rect[0], rect[1], rect[2], rect[3]);
    gl.uniform2f(u.res, res[0], res[1]);
    gl.uniform2f(u.pivot, opts.px ?? 0.5, opts.py ?? 0.5);
    gl.uniform1f(u.rot, opts.rot ?? 0);
    gl.uniform4f(u.wind, opts.windAmp ?? 0, opts.windFreq ?? 1.5, opts.time ?? 0, opts.windPhase ?? 0);
    gl.uniform1f(u.flipX, opts.flip ? 1 : 0);
    const t = opts.tint || [1, 1, 1, 1];
    gl.uniform4f(u.tint, t[0], t[1], t[2], t[3]);
    const fc = opts.fogColor || [0.1, 0.1, 0.15];
    gl.uniform3f(u.fogColor, fc[0], fc[1], fc[2]);
    gl.uniform1f(u.fogAmt, opts.fogAmt ?? 0);
    const rc = opts.rimColor || [1, 1, 1];
    gl.uniform3f(u.rimColor, rc[0], rc[1], rc[2]);
    gl.uniform1f(u.rimAmt, opts.rimAmt ?? 0);
    gl.uniform1f(u.glowMask, opts.glow ?? 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
