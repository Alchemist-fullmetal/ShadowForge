'use strict';
class Scenery {
  constructor() {
    const landEl = document.querySelector('#land');
    this.fx = document.querySelector('#fx').getContext('2d');
    this.stageGL = typeof StageGL === 'function' ? new StageGL(landEl) : null;
    this.back = this.stageGL && this.stageGL.gl ? null : landEl.getContext('2d');
    this.environment = new ArenaEnvironment();
    this.refract = this.environment.texture(176, 106, () => {}).getContext('2d');

    this.plates = {}; this.ground = {}; this.spec = {};
    this.farPlates = {}; this.midLeft = {}; this.midRight = {};
    this.propTex = {}; this.fgTex = {};
    this.clock = 0; this.cam = 800; this.zoom = 1;
    this.quality = 1; this.camTilt = 0; this.camKickX = 0; this.camKickY = 0; this.camZoomKick = 0;
    this.windGust = 0;
    this.scaleTier=.84;this.scaleWait=0;this.frameAverage=16.7;

    const pack = globalThis.ARENA_PACK || {};
    const loadTex = (name, repeatX = false) => {
      const im = new Image();
      const src = pack[name] || ('assets/arenas/' + name + '.webp');
      if (pack[name]) im.onload = () => { if (this.stageGL && this.stageGL.gl) this.stageGL.getTex(im, repeatX); };
      im.src = src;
      return im;
    };
    const fgSuffix = { mere: '-fg-reeds', yard: '-fg-girder', rift: '-fg-float', abbey: '-fg-graves' };
    for (const key in ArenaData.stages) {
      for (const [bank, suffix, rep] of [
        [this.plates, '', false], [this.farPlates, '-far', false], [this.midLeft, '-mid-left', false],
        [this.midRight, '-mid-right', false], [this.propTex, '-prop', false],
        [this.ground, '-ground', true], [this.spec, '-spec', true]
      ]) {
        bank[key] = loadTex(key + suffix, rep);
      }
      this.fgTex[key] = loadTex(key + fgSuffix[key], false);
    }

    // Pre-allocated particle pool (zero per-frame allocation)
    this.maxParticles = 260;
    this.particles = Array.from({ length: this.maxParticles }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
      size: 2, color: '#fff', kind: 0, turb: 0, bounce: 0, spin: 0
    }));
    this.particleCount = 0;
    this.marks = []; this.labels = []; this.waves = [];
    this.ripples = Array.from({ length: 4 }, () => ({ x: 0.5, age: 10, strength: 0 }));
    this.rippleCursor = 0;

    // Pre-baked glow sprite stamps for fast #fx compositing (eliminates per-frame createRadialGradient)
    this.glowStamps = {};
    for (const [k, col] of [['gold', '#ffcf78'], ['mere', '#bdafff'], ['yard', '#f0c473'], ['rift', '#c0b2f8'], ['abbey', '#d8ecff'], ['bolt', '#d4a6ff'], ['guard', '#9ee2f5'], ['crimson', '#ff6d64']]) {
      this.glowStamps[k] = this.environment.texture(64, 64, (c, w, h) => {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.24, col + 'cc');
        g.addColorStop(0.6, col + '38');
        g.addColorStop(1, col + '00');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
    }

    const rand = Combat.rng(681);
    this.air = Array.from({ length: 96 }, () => ({
      x: rand(), y: rand(), z: .25 + rand() * .85, phase: rand() * 7, drift: (rand() - .5) * .6
    }));
    this.reset();
  }

  hexRgb(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  }

  reset() {
    for (const p of this.particles) p.active = false;
    this.particleCount = 0;
    this.labels.length = 0; this.marks.length = 0; this.waves.length = 0;
    for (const r of this.ripples) { r.strength = 0; r.age = 10; }
    this.light = null; this.trails = new WeakMap();
    this.props = [
      { x: 382, swing: 0, vel: 0, glow: 0 },
      { x: 1218, swing: 0, vel: 0, glow: 0 }
    ];
    this.shake = 0; this.cam = 800; this.zoom = 1;
    this.camTilt = 0; this.camKickX = 0; this.camKickY = 0; this.camZoomKick = 0;
    this.windGust = 0;
  }

  resize() {
    const target = (this.stageGL && this.stageGL.canvas) || (this.back && this.back.canvas);
    const rect = target.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 1.5, 1920 / (rect.width || 1));
    this.w = Math.max(1, Math.round(rect.width * dpr));
    this.h = Math.max(1, Math.round(rect.height * dpr));
    for (const c of document.querySelectorAll('#stage canvas')) {
      if (c.width !== this.w || c.height !== this.h) { c.width = this.w; c.height = this.h; }
    }
  }

  adaptQuality(frameMs) {
    if (!Number.isFinite(frameMs)) return;
    if (frameMs > 18.5) this.quality = Math.max(0.55, this.quality - 0.04);
    else if (frameMs < 15.2) this.quality = Math.min(1.0, this.quality + 0.02);
    this.frameAverage+=(Math.min(frameMs,75)-this.frameAverage)*.04;
    if(++this.scaleWait>=60){
      this.scaleWait=0;
      this.scaleTier=this.frameAverage>22?.68:this.frameAverage<15?.94:.84;
    }
  }

  spawnParticle(x, y, vx, vy, life, color, size, kind = 0, turb = 0, bounce = 0.25) {
    const cap = Math.floor(this.maxParticles * this.quality);
    for (let i = 0; i < cap; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
        p.life = life; p.maxLife = life; p.color = color; p.size = size;
        p.kind = kind; p.turb = turb; p.bounce = bounce; p.spin = (Math.random() - .5) * 8;
        return;
      }
    }
  }

  pushRipple(worldX, strength = 1) {
    const r = this.ripples[this.rippleCursor++ % 4];
    r.x = Motion.clamp(worldX / ArenaData.W, 0.05, 0.95);
    r.age = 0; r.strength = strength;
  }

  event(e, g) {
    if (['hit', 'graze', 'breach', 'guard', 'bind', 'clash', 'clashHit', 'step', 'land', 'slip'].includes(e.type)) {
      const floor = ['step', 'land'].includes(e.type);
      const p = e.p || (e.f ? { x: e.f.x, y: ArenaData.floor - 3 } : { x: (g.f[0].x + g.f[1].x) / 2, y: ArenaData.floor - 140 });
      const stage = ArenaData.stages[g.arena];
      const isGuard = e.type === 'guard', isClash = e.type === 'bind' || e.type === 'clash';
      const isCrit = e.critical || e.type === 'breach';
      const color = floor ? stage.color : isGuard ? '#9ee2f5' : isCrit ? '#ff7c68' : isClash ? '#ffe099' : '#ffcc78';

      if (floor) {
        if (g.arena === 'mere') this.pushRipple(p.x, e.type === 'land' ? 1.0 : 0.45);
        const count = e.type === 'land' ? 11 : 4;
        for (let i = 0; i < count; i++) {
          const spread = (Math.random() - .5) * 180;
          const vy = -(25 + Math.random() * (e.type === 'land' ? 115 : 65));
          const kind = g.arena === 'abbey' ? 2 : g.arena === 'mere' ? 3 : 0;
          this.spawnParticle(p.x + (Math.random() - .5) * 18, p.y, spread, vy, .35 + Math.random() * .28, stage.color, 1.4 + Math.random() * 2.2, kind, 24, .18);
        }
        this.marks.push({ x: p.x, y: p.y + 3, life: g.arena === 'abbey' ? 5.2 : 1.35 });
        if (this.marks.length > 48) this.marks.shift();
      } else if (e.type === 'slip') {
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * Math.PI * 2, spd = 50 + Math.random() * 140;
          this.spawnParticle(p.x, p.y, Math.cos(a) * spd, Math.sin(a) * spd - 40, .32 + Math.random() * .2, '#b6f2e2', 1.6, 2, 40, 0);
        }
      } else {
        const dirSign = e.from ? e.from.dir : 0;
        const count = isClash ? 34 : e.heavy || isCrit ? 26 : 16;
        for (let i = 0; i < count; i++) {
          const cone = dirSign ? (Math.random() - .5) * 2.1 + (dirSign > 0 ? 0 : Math.PI) : Math.random() * Math.PI * 2;
          const spd = (isClash ? 120 : 85) + Math.random() * (e.heavy || isClash ? 390 : 250);
          const vx = Math.cos(cone) * spd + dirSign * 65;
          const vy = Math.sin(cone) * spd - (isClash ? 40 : 60);
          this.spawnParticle(p.x, p.y, vx, vy, .24 + Math.random() * .28, i % 4 === 0 ? '#fff5df' : color, 1.3 + Math.random() * 2.3, 1, 35, .42);
        }
        // Arena-material shock debris
        if (e.heavy || isClash || isCrit) {
          this.windGust = Math.max(this.windGust, isClash ? 1.0 : .75);
          if (g.arena === 'mere') this.pushRipple(p.x, 1.2);
          for (const prop of this.props) {
            const dist = Math.abs(prop.x - p.x);
            if (dist < 420) {
              const kick = (1 - dist / 420) * (e.heavy || isClash ? 3.2 : 1.6);
              prop.vel += Math.sign(prop.x - p.x || 1) * kick;
              prop.glow = Math.max(prop.glow, 0.7 * (1 - dist / 420));
            }
          }
          for (let i = 0; i < 6; i++) {
            this.spawnParticle(p.x + (Math.random() - .5) * 40, ArenaData.floor - 4, (Math.random() - .5) * 210, -70 - Math.random() * 140, .45 + Math.random() * .35, stage.color, 2.4, g.arena === 'abbey' ? 2 : 0, 15, .35);
          }
        }
        const imp = isCrit ? 11.5 : isClash ? 9.5 : e.heavy ? 8.2 : 3.6;
        this.shake = Math.max(this.shake, imp);
        this.camKickX += (dirSign || (Math.random() > .5 ? 1 : -1)) * (e.heavy || isCrit ? 16 : 6);
        this.camKickY += (Math.random() - .5) * (e.heavy ? 10 : 4);
        this.camZoomKick = Math.max(this.camZoomKick, isClash ? .055 : e.heavy || isCrit ? .035 : .012);
        this.camTilt = (dirSign || 0) * (e.heavy || isClash ? .012 : .004);
        this.light = { x: p.x, y: p.y, color, strength: isClash ? .92 : e.heavy || isCrit ? .78 : .42 };
        if (e.heavy || e.cinematic || isClash || isCrit) {
          this.waves.push({ x: p.x, y: p.y, life: 0, max: e.cinematic || isClash ? .34 : .24, color, strong: isCrit || isClash || e.heavy });
        }
      }
      if (e.amount) {
        const detail = e.type === 'guard' ? 'Guard' : e.type === 'graze' ? 'Graze' : e.type === 'breach' ? 'BREACH' : e.critical ? 'CRIT' : e.streak > 1 ? e.streak + ' HITS' : '';
        this.labels.push({ x: p.x, y: p.y - 32, text: (detail ? detail + '  ·  ' : '') + e.amount, life: .62, critical: e.critical || e.type === 'breach' });
      }
    }
  }

  transform(ctx, v) { ctx.setTransform(v.k, 0, 0, v.k, v.x, v.y); }

  view(g, dt) {
    const list = g.mode === 'lab' ? [g.f[0]] : g.f;
    const clashFilm = g.clash?.phase === 'film' && !g.clash.exit;
    const mid = clashFilm && g.clash.current?.actualContact
      ? list.reduce((a, f) => a + f.x, 0) / list.length * .65 + g.clash.current.actualContact.x * .35
      : list.reduce((a, f) => a + f.x, 0) / list.length;
    const gap = g.mode === 'lab' ? 500 : Math.abs(g.f[0].x - g.f[1].x);
    const beat = clashFilm ? g.clash.current : null;
    const progress = beat ? Math.min(1,beat.t/beat.duration) : 0;
    const accent = beat && beat.ids.includes(1) ? 45*Math.sin(Math.PI*progress) : 0;
    const desired = Math.min(this.w / (Math.max(gap + 420, clashFilm ? 760-accent : 1080)), this.h / (clashFilm ? 590-accent*.5 : 850));
    const k0 = Math.max(.05, Math.min(this.w / 1200, this.h / 850));
    const z = desired / k0;
    this.zoom += (z - this.zoom) * (1 - Math.exp(-4.2 * dt));
    this.cam += (mid - this.cam) * (1 - Math.exp(-4.6 * dt));
    this.shake *= Math.exp(-11 * dt);
    this.camKickX *= Math.exp(-15 * dt);
    this.camKickY *= Math.exp(-15 * dt);
    this.camZoomKick *= Math.exp(-12 * dt);
    this.camTilt *= Math.exp(-10 * dt);
    this.windGust *= Math.exp(-2.8 * dt);
    this.lift = (this.lift ?? .835) + ((clashFilm ? .795 : .835) - (this.lift ?? .835)) * (1 - Math.exp(-5 * dt));
    const k = k0 * this.zoom * (1 + this.camZoomKick);
    return {
      w: this.w, h: this.h, k,
      x: this.w * .5 - this.cam * k + (Math.sin(this.clock * 87) * this.shake + this.camKickX) * k,
      y: this.h * this.lift - ArenaData.floor * k + (Math.cos(this.clock * 67) * this.shake * .4 + this.camKickY) * k
    };
  }

  activeLights(g, stage) {
    const propCols = { mere: [0.74, 0.56, 1.0], yard: [1.0, 0.74, 0.36], rift: [0.76, 0.62, 1.0], abbey: [0.78, 0.90, 1.0] };
    const pc = propCols[g.arena] || [1, 0.85, 0.6];
    const list = [];
    for (const p of this.props) {
      const flicker = 0.84 + 0.16 * Math.sin(this.clock * 7.5 + p.x) * Math.sin(this.clock * 3.9);
      list.push({ x: p.x + Math.sin(p.swing) * 14, y: 655, col: pc, str: (0.48 + p.glow * 0.65) * flicker, r: 220 });
    }
    if (this.light) {
      list.push({ x: this.light.x, y: this.light.y, col: this.hexRgb(this.light.color), str: this.light.strength * 1.15, r: 260 });
    }
    for (const b of g.bolts) {
      list.push({ x: b.p.x, y: b.p.y, col: [0.83, 0.65, 1.0], str: 0.78, r: 190 });
    }
    for (const f of (g.mode === 'lab' ? [g.f[0]] : g.f)) {
      if (f.armed || f.attack?.powered) {
        const hp = Motion.point(f, 3);
        list.push({ x: hp.x, y: hp.y, col: [1.0, 0.76, 0.34], str: 0.62, r: 145 });
      }
    }
    return list;
  }

  backdrop(g, v, dt) {
    this.clock += dt;
    const stage = ArenaData.stages[g.arena];
    // Update spring-damper prop physics & water ripples
    for (const p of this.props) {
      p.glow = Math.max(0, p.glow - dt);
      const target = { x: p.x, y: 668 };
      for (const f of (g.mode === 'lab' ? [] : g.f)) {
        if (Combat.active(f) && p.glow === 0 && Motion.intersects(Motion.volumes(f), [[target, { x: p.x, y: 704 }, 24]])) {
          p.glow = 1.8; p.vel += f.dir * 6.5;
          this.event({ type: 'bind', p: target }, g);
          if (this.onProp) this.onProp(g.arena, p.x);
        }
      }
      // Pendulum spring return
      const accel = -26.0 * p.swing - 3.6 * p.vel + Math.sin(this.clock * 1.9 + p.x) * (0.35 + this.windGust * 2.2);
      p.vel += accel * dt;
      p.swing = Motion.clamp(p.swing + p.vel * dt, -0.55, 0.55);
    }
    for (const r of this.ripples) {
      if (r.strength > 0.005) { r.age += dt; r.strength *= Math.exp(-1.5 * dt); }
    }
    if (this.light) {
      this.light.strength *= Math.exp(-8.5 * dt);
      if (this.light.strength < 0.008) this.light = null;
    }

    if (this.stageGL && this.stageGL.gl) {
      this.backdropGL(g, v, dt, stage);
      return;
    }

    // Canvas 2D fallback path (for Node render-smoke.js and --software mode)
    const ctx = this.back, im = this.plates[g.arena], ground = this.ground[g.arena];
    const { w, h, k } = v, edge = 718 * k + v.y;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#181c28'; ctx.fillRect(0, 0, w, h);
    const far = this.farPlates[g.arena];
    const bg = far.naturalWidth ? far : im;
    if (bg.naturalWidth) {
      const z = Math.max((w + 70) / bg.width, (edge + 45 * k) / bg.height), iw = bg.width * z, ih = bg.height * z;
      const par = Motion.clamp((800 - this.cam) * k * .12, -(iw - w) / 2, (iw - w) / 2);
      ctx.drawImage(bg, (w - iw) / 2 + par, edge - ih + 38 * k, iw, ih);
    }
    const midL = this.midLeft[g.arena], midR = this.midRight[g.arena];
    if (midL.naturalWidth && midR.naturalWidth) {
      const parM = (800 - this.cam) * k * .32;
      const drawMid = (sp, cx, hb) => {
        const sh = hb * k, sw = sp.width * sh / sp.height;
        ctx.drawImage(sp, v.w / 2 + (cx - 800) * k + parM - sw / 2, edge - sh + 28 * k, sw, sh);
      };
      drawMid(midL, 260, g.arena === 'yard' ? 490 : 455);
      drawMid(midR, 1340, g.arena === 'yard' ? 370 : 460);
    }
    this.environment.nearHorizon(ctx, g.arena, v, this.cam, this.clock);
    this.environment.atmosphere(ctx, g.arena, v, this.cam, this.clock);
    if (ground.naturalWidth) {
      const gw = Math.max(w + 300 * k, 1950 * k), gx = (w - gw) / 2 + Motion.clamp((800 - this.cam) * k * .95, -(gw - w) / 2, (gw - w) / 2);
      ctx.drawImage(ground, gx, edge - 8 * k, gw, Math.max(h - edge + 10 * k, 270 * k));
    }
    this.transform(ctx, v);
    for (const prop of this.props) this.drawProp2D(ctx, prop, g.arena);
    for (const mark of this.marks) {
      mark.life -= dt;
      ctx.fillStyle = g.arena === 'abbey' ? 'rgba(48,63,82,.25)' : 'rgba(205,197,226,.13)';
      ctx.globalAlpha = Math.min(1, mark.life); ctx.beginPath(); ctx.ellipse(mark.x, mark.y, 12, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    }
    this.marks = this.marks.filter(m => m.life > 0); ctx.globalAlpha = 1;
    if (this.light) this.environment.lamp(ctx, this.light.x, this.light.y, 200, this.light.color, this.light.strength * .36);
    for (const f of g.mode === 'lab' ? [g.f[0]] : g.f) {
      const ankles = this.environment.cast(ctx, f, stage.sun);
      const fade = Math.max(.24, 1 - f.y / 450);
      const oval = (x, y, rx, ry, a) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        grad.addColorStop(0, 'rgba(4,7,12,' + a + ')'); grad.addColorStop(1, 'rgba(4,7,12,0)');
        ctx.fillStyle = grad; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
      };
      oval(f.x - stage.sun[0] * 50, 758, 92, 11, fade * .64);
      for (const p of ankles) oval(p.x, ArenaData.floor, 28, 4.5, fade * Math.max(0, 1 - (ArenaData.floor - p.y) / 80) * .85);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const shock = this.waves.at(-1);
    if (shock && shock.life < .15) this.distort(ctx, v, shock);
  }

  backdropGL(g, v, dt, stage) {
    const S = this.stageGL, gl = S.gl, { w, h, k } = v, edge = 716 * k + v.y;
    const res = [w, h], stCol = this.hexRgb(stage.color);
    const rw=Math.max(1,Math.round(w*this.scaleTier)),rh=Math.max(1,Math.round(h*this.scaleTier));
    S.ensureFBO(rw, rh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.fbo);
    gl.viewport(0, 0, rw, rh);
    gl.clearColor(0.06, 0.07, 0.11, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const lights = this.activeLights(g, stage);
    const lightVecs = new Float32Array(24), lightCols = new Float32Array(18);
    for (let i = 0; i < 6; i++) {
      const L = lights[i];
      if (L) {
        lightVecs[i * 4] = v.x + L.x * k; lightVecs[i * 4 + 1] = v.y + L.y * k;
        lightVecs[i * 4 + 2] = L.str; lightVecs[i * 4 + 3] = L.r * k;
        lightCols[i * 3] = L.col[0]; lightCols[i * 3 + 1] = L.col[1]; lightCols[i * 3 + 2] = L.col[2];
      }
    }
    const impactBoost = this.light ? this.light.strength * 0.45 : 0;
    const impactCol = this.light ? this.hexRgb(this.light.color) : stCol;

    // 1. Far Sky Plate
    const farImg = this.farPlates[g.arena];
    const farTex = S.getTex(farImg);
    if (farTex) {
      const z = Math.max((w + 90 * k) / farImg.width, (edge + 45 * k) / farImg.height);
      const iw = farImg.width * z, ih = farImg.height * z;
      const par = Motion.clamp((800 - this.cam) * k * 0.11, -(iw - w) / 2, (iw - w) / 2);
      S.drawSprite(farTex, [(w - iw) / 2 + par, edge - ih + 38 * k, iw, ih], res, {
        fogColor: stCol, fogAmt: 0.04, rimColor: impactCol, rimAmt: impactBoost * 0.18
      });
    }

    // 2. Volumetric God-Rays & Atmospheric Scattering
    gl.useProgram(S.atmoProg);
    gl.bindVertexArray(S.quadVao);
    gl.uniform2f(S.au.res, w, h);
    gl.uniform1f(S.au.time, this.clock);
    gl.uniform1f(S.au.cam, this.cam);
    gl.uniform3f(S.au.stageColor, stCol[0], stCol[1], stCol[2]);
    gl.uniform3f(S.au.sunPos, 0.5 - stage.sun[0] * 0.35, 0.1, 1.0 + impactBoost);

    // Arena-specific deep animated layer (Mere lake water, Yard distant viaduct train, Rift volcano glow)
    if (g.arena === 'mere' || g.arena === 'yard' || g.arena === 'rift') {
      const mode = g.arena === 'mere' ? 1 : g.arena === 'yard' ? 2 : 3;
      const bandTop = g.arena === 'mere' ? edge - 185 * k : g.arena === 'yard' ? edge - 310 * k : edge - 240 * k;
      const bandH = edge - bandTop + 14 * k;
      gl.uniform1i(S.au.mode, mode);
      gl.uniform4f(S.au.rect, 0, bandTop, w, bandH);
      const rip = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        rip[i * 4] = this.ripples[i].x; rip[i * 4 + 1] = this.ripples[i].age; rip[i * 4 + 2] = this.ripples[i].strength;
      }
      gl.uniform4fv(S.au.ripples, rip);
      const al = new Float32Array(16), ac = new Float32Array(12);
      for (let i = 0; i < 4; i++) {
        const L = lights[i];
        if (L) {
          al[i * 4] = (v.x + L.x * k) / w; al[i * 4 + 1] = (v.y + L.y * k) / h; al[i * 4 + 2] = L.str; al[i * 4 + 3] = L.r;
          ac[i * 3] = L.col[0]; ac[i * 3 + 1] = L.col[1]; ac[i * 3 + 2] = L.col[2];
        }
      }
      gl.uniform4fv(S.au.lights, al); gl.uniform3fv(S.au.lightCols, ac);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // God-rays + scrolling mist behind midground
    gl.uniform1i(S.au.mode, 0);
    gl.uniform4f(S.au.rect, 0, 0, w, edge + 20 * k);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3. Midground Architecture & Wind-Swaying Trees
    const midL = this.midLeft[g.arena], midR = this.midRight[g.arena];
    const texL = S.getTex(midL), texR = S.getTex(midR);
    const parMid = (800 - this.cam) * k * 0.34;
    const windBase = (g.arena === 'abbey' ? 9.5 : g.arena === 'mere' ? 7.0 : 3.5) + this.windGust * 14.0;
    const drawMid = (tex, img, worldX, heightWorld, yDrop = 26) => {
      if (!tex) return;
      const sh = heightWorld * k, sw = img.width * sh / img.height;
      const sx = w * 0.5 + (worldX - 800) * k + parMid - sw * 0.5;
      const sy = edge - sh + yDrop * k;
      S.drawSprite(tex, [sx, sy, sw, sh], res, {
        windAmp: (g.arena === 'yard' && worldX < 800 ? 0.5 : windBase) * k,
        windFreq: 1.5, time: this.clock, windPhase: worldX * 0.01,
        fogColor: stCol, fogAmt: g.arena === 'abbey' ? 0.22 : 0.14,
        rimColor: impactCol, rimAmt: impactBoost * 0.55
      });
    };
    if (g.arena === 'mere') {
      drawMid(texL, midL, 240, 485, 22); drawMid(texR, midR, 1360, 500, 22);
    } else if (g.arena === 'yard') {
      drawMid(texL, midL, 220, 505, 16); drawMid(texR, midR, 1330, 380, 14);
    } else if (g.arena === 'rift') {
      drawMid(texL, midL, 250, 485, 22); drawMid(texR, midR, 1350, 485, 22);
    } else {
      drawMid(texL, midL, 190, 465, 18); drawMid(texR, midR, 1390, 435, 18);
    }

    // 4. 2.5D Perspective Stage Deck (Specular Reflections + Dynamic Lights + Projected Shadows)
    const gImg = this.ground[g.arena], sImg = this.spec[g.arena];
    const gTex = S.getTex(gImg, true), sTex = S.getTex(sImg, true);
    if (gTex && sTex) {
      const floorH = Math.max(h - edge + 24 * k, 275 * k);
      const tileW = 1920 * k;
      // Exact 1:1 lock with world camera v.x so fighter feet never slide relative to floor grain!
      const worldCenterScreenX = v.x + 800 * k;
      const uvOffset = ((w * 0.5 - worldCenterScreenX) / tileW);
      const uvScale = w / tileW;
      gl.useProgram(S.floorProg);
      gl.bindVertexArray(S.quadVao);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gTex); gl.uniform1i(S.fu.tex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sTex); gl.uniform1i(S.fu.specTex, 1);
      gl.uniform4f(S.fu.rect, 0, edge - 14 * k, w, floorH);
      gl.uniform2f(S.fu.res, w, h);
      gl.uniform2f(S.fu.uvScroll, uvOffset, uvScale);
      gl.uniform3f(S.fu.stageColor, stCol[0], stCol[1], stCol[2]);
      gl.uniform4fv(S.fu.lights, lightVecs);
      gl.uniform3fv(S.fu.lightCols, lightCols);
      const fList = g.mode === 'lab' ? [g.f[0]] : g.f;
      const fVec = new Float32Array(8);
      for (let i = 0; i < 2; i++) {
        const f = fList[i];
        if (f) {
          fVec[i * 4] = v.x + (f.x + (f.visualX || 0)) * k;
          fVec[i * 4 + 1] = v.y + ArenaData.floor * k;
          fVec[i * 4 + 2] = k * ArenaData.fighters[f.id].scale;
          fVec[i * 4 + 3] = Math.max(0.22, 1 - f.y / 380);
        }
      }
      gl.uniform4fv(S.fu.fighters, fVec);
      gl.uniform3f(S.fu.sunDir, stage.sun[0], stage.sun[1], stage.sun[2]);
      gl.uniform1f(S.fu.viewK, k);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 5. Interactive Stage Props (with pendulum swing & emissive bloom)
    const pImg = this.propTex[g.arena], pTex = S.getTex(pImg);
    if (pTex) {
      const targetH = ({ mere: 112, yard: 315, rift: 185, abbey: 245 })[g.arena];
      for (let i = 0; i < this.props.length; i++) {
        const prop = this.props[i], ph = targetH * k, pw = pImg.width * ph / pImg.height;
        const px = v.x + prop.x * k, pyBase = v.y + 716 * k;
        if (g.arena === 'mere') {
          // Subtle timber bracket post supporting the hanging lantern
          const postW = 7 * k, postH = 122 * k;
          const postX = px + (i === 0 ? -24 : 24) * k;
          S.drawSprite(pTex, [postX - postW * 0.5, pyBase - postH, postW, postH], res, {
            tint: [0.12, 0.10, 0.18, 0.95], fogColor: stCol, fogAmt: 0.1
          });
          S.drawSprite(pTex, [px - pw * 0.5, pyBase - 120 * k, pw, ph], res, {
            px: 0.5, py: 0.15, rot: prop.swing * 0.45, flip: i === 1,
            glow: 0.55 + prop.glow * 0.7, rimColor: stCol, rimAmt: impactBoost * 0.4
          });
        } else {
          S.drawSprite(pTex, [px - pw * 0.5, pyBase - ph + 4 * k, pw, ph], res, {
            px: 0.5, py: 1.0, rot: prop.swing * (g.arena === 'rift' ? 0.14 : 0.22), flip: i === 1 && g.arena !== 'yard',
            glow: 0.45 + prop.glow * 0.65, rimColor: stCol, rimAmt: impactBoost * 0.45
          });
        }
      }
    }

    // 6. Post-Process Composite to Screen (Radial Shockwave Refraction + Vignette + Impact Flash)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(S.postProg);
    gl.bindVertexArray(S.quadVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.fboTex); gl.uniform1i(S.pu.sceneTex, 0);
    gl.uniform2f(S.pu.res, w, h);
    const shock = this.waves.at(-1);
    if (shock && shock.life < 0.20) {
      const q = shock.life / 0.20;
      const sx = (v.x + shock.x * k) / w, sy = 1.0 - (v.y + shock.y * k) / h;
      gl.uniform4f(S.pu.shock, sx, sy, 0.03 + q * 0.18, (1 - q) * (shock.strong ? 1.0 : 0.55));
    } else {
      gl.uniform4f(S.pu.shock, 0.5, 0.5, 0, 0);
    }
    gl.uniform1f(S.pu.flash, this.light ? this.light.strength * 0.4 : 0);
    gl.uniform3f(S.pu.flashCol, impactCol[0], impactCol[1], impactCol[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  distort(c, v, shock) {
    const t = shock.life / .15, rx = (56 + t * 58) * v.k, ry = rx * .59;
    if (rx < 8) return;
    const x = v.x + shock.x * v.k, y = v.y + shock.y * v.k, patch = this.refract, w = patch.canvas.width, h = patch.canvas.height;
    patch.clearRect(0, 0, w, h);
    patch.drawImage(c.canvas, x - rx - 8, y - ry - 8, (rx + 8) * 2, (ry + 8) * 2, 0, 0, w, h);
    c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, -.1, 0, Math.PI * 2); c.clip();
    c.globalAlpha = .67 * (1 - t);
    for (let i = 0; i < 8; i++) {
      const q = i / 7, shift = Math.sin(q * Math.PI) * (q < .49 ? -1 : 1) * 7 * (1 - t) * v.k;
      c.drawImage(patch.canvas, 0, i * h / 8, w, h / 8, x - rx - 8 + shift, y - ry - 8 + i * (ry + 8) / 4, (rx + 8) * 2, (ry + 8) / 4 + 1);
    }
    c.restore();
  }

  drawProp2D(c, p, key) {
    const img = this.propTex[key];
    if (img && img.naturalWidth) {
      const targetH = ({ mere: 112, yard: 315, rift: 185, abbey: 245 })[key];
      const pw = img.width * targetH / img.height;
      c.save(); c.translate(p.x, 716);
      c.fillStyle = 'rgba(7,11,16,.38)'; c.beginPath(); c.ellipse(4, 0, 26, 4, 0, 0, Math.PI * 2); c.fill();
      c.rotate(p.swing * .25);
      c.drawImage(img, -pw / 2, key === 'mere' ? -120 : -targetH, pw, targetH);
      c.restore();
      return;
    }
    c.save(); c.translate(p.x, 716);
    c.fillStyle = 'rgba(7,11,16,.40)'; c.beginPath(); c.ellipse(8, 0, 29, 4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#313038'; c.fillRect(-5, -109, 9, 109);
    c.restore();
  }

  stamp(c, key, x, y, r, alpha) {
    const s = this.glowStamps[key] || this.glowStamps.gold;
    if (!s || alpha <= 0.01) return;
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(s, x - r, y - r, r * 2, r * 2);
  }

  foreground(g, v, dt, debug, bones, hasWeaponGL = false) {
    const c = this.fx, stage = ArenaData.stages[g.arena];
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, v.w, v.h);

    // Subtle additive prop bloom halos on #fx (lightweight baked stamp)
    c.save();
    c.globalCompositeOperation = 'screen';
    const stampKey = g.arena;
    for (const p of this.props) {
      const py = g.arena === 'yard' ? 445 : g.arena === 'abbey' ? 545 : g.arena === 'rift' ? 600 : 645;
      const sx = v.x + (p.x + Math.sin(p.swing) * 16) * v.k, sy = v.y + py * v.k;
      const flicker = .82 + .18 * Math.sin(this.clock * 8 + p.x);
      this.stamp(c, stampKey, sx, sy, (68 + p.glow * 46) * v.k, (.24 + p.glow * .32) * flicker);
    }
    c.restore();

    if (!this.stageGL || !this.stageGL.gl) {
      this.environment.atmosphere(c, g.arena, v, this.cam, this.clock, true);
    }

    this.transform(c, v);
    const fList = g.mode === 'lab' ? [g.f[0]] : g.f;
    for (const f of fList) {
      // Weapon / limb motion trails for ALL fighters during active attacks or clash film!
      const bladeHit = f.id === 'phantom';
      const activeMelee = (Combat.active(f) && f.attack.spec.kind !== 'bolt') ||
        (g.clash?.phase === 'film' && !g.clash.exit && ArenaData.moves[f.clip]);
      if (bladeHit) {
        const { base:hand, tip, dx, dy } = Motion.blade(f);
        this.drawTrail(c, f, hand, tip, activeMelee, dt, f.attack?.powered ? '#ffcf78' : stage.color, true);
        if (!hasWeaponGL) {
          c.save(); c.translate(hand.x, hand.y); c.rotate(Math.atan2(dy, dx)); c.scale(Math.hypot(dx, dy), 1);
          const steel = c.createLinearGradient(0, -6, 0, 6);
          steel.addColorStop(0, '#c8d6e4'); steel.addColorStop(.31, '#5b7086'); steel.addColorStop(.47, '#253747'); steel.addColorStop(1, '#151923');
          c.fillStyle = steel; c.beginPath(); c.moveTo(4, -4); c.lineTo(94, -3); c.lineTo(110, 0); c.lineTo(93, 4); c.lineTo(4, 5); c.fill();
          c.fillStyle = '#bbaa8b'; c.fillRect(1, -12, 4, 25); c.fillStyle = '#21222b'; c.fillRect(-19, -3.4, 22, 6.8);
          c.restore();
        }
      } else {
        const limbIdx = f.attack?.spec.kind === 'foot' || ['kick', 'roundkick'].includes(f.clip) ? 5 : 3;
        const pTip = Motion.point(f, limbIdx), pRoot = Motion.point(f, limbIdx === 5 ? 11 : 6);
        this.drawTrail(c, f, pRoot, pTip, activeMelee, dt, f.attack?.powered ? '#ffcf78' : ArenaData.fighters[f.id].color, false);
      }

      if (f.armed || f.attack?.powered) {
        const p = Motion.point(f, 3);
        c.save(); c.globalCompositeOperation = 'screen';
        this.stamp(c, 'gold', p.x, p.y, (32 + 6 * Math.sin(this.clock * 14)), .62);
        c.restore();
      }
      if (debug || bones) {
        const path = (a, b, color, size) => { c.strokeStyle = color; c.lineWidth = size; c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
        if (bones) for (const [a, b] of [[0, 7], [7, 1], [7, 8], [8, 6], [6, 3], [7, 9], [9, 14], [14, 2], [1, 12], [12, 10], [10, 4], [1, 13], [13, 11], [11, 5]]) path(Motion.point(f, a), Motion.point(f, b), '#9cf2df', 2);
        if (debug) { for (const [a, b, r] of Motion.body(f)) path(a, b, '#8ee5d52b', 2 * r); if (Combat.active(f)) for (const [a, b, r] of Motion.volumes(f)) path(a, b, '#ffb47799', 2 * r); }
      }
    }

    // Shockwave rings
    for (const w of this.waves) {
      w.life += dt; const q = Math.min(1, w.life / w.max), rx = 18 + q * (w.strong ? 165 : 120);
      c.save(); c.translate(w.x, w.y); c.rotate(-.18); c.scale(1, .60);
      c.globalAlpha = .48 * (1 - q) ** 2; c.lineWidth = 5.5 * (1 - q) + .8; c.strokeStyle = w.color;
      c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.stroke();
      c.globalAlpha = .25 * (1 - q); c.lineWidth = 1.4; c.beginPath(); c.arc(0, 0, rx * 1.24, .35, 5.9); c.stroke();
      c.restore();
    }
    this.waves = this.waves.filter(w => w.life < w.max);

    // Void arcane bolts
    for (const b of g.bolts) {
      const { x, y } = b.p;
      c.save(); c.globalCompositeOperation = 'screen';
      for (let j = 0; j < 3; j++) {
        c.strokeStyle = ['#9d74f599', '#d2a0efcc', '#fff0ffdd'][j]; c.lineWidth = 4.5 - j;
        c.beginPath(); c.moveTo(x, y + j - 1);
        c.quadraticCurveTo(x - b.dir * 48, y + Math.sin(this.clock * 44 + j * 2) * 22, x - b.dir * (115 + j * 14), y + j * 3);
        c.stroke();
      }
      this.stamp(c, 'bolt', x, y, 42, 0.92);
      c.restore();
    }

    // Pooled physics particles (turbulence, gravity, floor collision bounce/splash)
    c.lineCap = 'round';
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      const grav = p.kind === 2 ? 120 : p.kind === 3 ? 310 : 490;
      p.vx += Math.sin(this.clock * 11 + i) * p.turb * dt;
      p.vy += grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y > ArenaData.floor && p.vy > 0 && p.bounce > 0) {
        p.y = ArenaData.floor; p.vy = -p.vy * p.bounce; p.vx *= 0.72;
      }
      if(hasWeaponGL && p.kind!==2 && p.kind!==3)continue;
      c.globalAlpha = Motion.clamp((p.life / p.maxLife) * 1.4, 0, 1);
      if (p.kind === 2 || p.kind === 3) {
        c.fillStyle = p.color; c.beginPath(); c.ellipse(p.x, p.y, p.size * 1.6, p.size * .9, 0, 0, Math.PI * 2); c.fill();
      } else {
        c.strokeStyle = p.color; c.lineWidth = p.size;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .030, p.y - p.vy * .030); c.stroke();
      }
    }
    c.globalAlpha = 1;

    // Damage / Tactical Labels
    c.font = '600 15px Segoe UI, sans-serif'; c.textAlign = 'center';
    for (const label of this.labels) {
      label.life -= dt; label.y -= dt * 38;
      c.globalAlpha = Motion.clamp(label.life * 4, 0, 1);
      c.strokeStyle = '#12141e'; c.fillStyle = label.critical ? '#ff9f86' : '#ffe8b9';
      c.lineWidth = 3.5; c.strokeText(label.text, label.x, label.y); c.fillText(label.text, label.x, label.y);
    }
    this.labels = this.labels.filter(label => label.life > 0);
    c.globalAlpha = 1;

    // Screen-space foreground parallax props & atmospheric drift
    c.setTransform(1, 0, 0, 1, 0, 0);
    const fg = this.fgTex[g.arena];
    const parFG = Motion.clamp((800 - this.cam) * v.k * 0.48, -110 * v.k, 110 * v.k);
    if (fg && fg.naturalWidth) {
      if (g.arena === 'mere') {
        const rh = 195 * v.k, rw = fg.width * rh / fg.height;
        const sway = Math.sin(this.clock * 1.6) * (6 + this.windGust * 14) * v.k;
        c.globalAlpha = 0.92;
        c.drawImage(fg, 16 * v.k + parFG * .5 + sway * .4, v.h - rh + 16 * v.k, rw, rh);
        c.save(); c.translate(v.w - 16 * v.k + parFG * .5 + sway * .4, v.h - rh + 16 * v.k); c.scale(-1, 1);
        c.drawImage(fg, -rw, 0, rw, rh); c.restore();
      } else if (g.arena === 'yard') {
        const gh = 165 * v.k, gw = fg.width * gh / fg.height;
        const sway = Math.sin(this.clock * 1.1) * (4 + this.windGust * 10) * v.k;
        c.globalAlpha = 0.88;
        c.drawImage(fg, v.w * .74 - gw * .5 + parFG * .6 + sway, -14 * v.k, gw, gh);
      } else if (g.arena === 'rift') {
        const fh = 155 * v.k, fw = fg.width * fh / fg.height;
        const floatY = Math.sin(this.clock * 1.4) * 9 * v.k;
        c.globalAlpha = 0.82;
        c.drawImage(fg, -28 * v.k + parFG * .5, v.h - fh + 22 * v.k + floatY, fw, fh);
      } else {
        const gh = 150 * v.k, gw = fg.width * gh / fg.height;
        c.globalAlpha = 0.86;
        c.drawImage(fg, v.w - gw + 25 * v.k + parFG * .55, v.h - gh + 18 * v.k, gw, gh);
      }
    }

    // Ambient depth-layered motes / embers / ash / snowfall (adaptive count)
    const airCount = Math.floor(this.air.length * this.quality);
    const fxType = stage.fx;
    c.fillStyle = fxType === 'cinders' ? '#ffd080' : stage.color;
    for (let i = 0; i < airCount; i++) {
      const a = this.air[i], windDir = fxType === 'cinders' ? -1 : 1;
      const gust = (fxType === 'snow' || fxType === 'ash' ? 1 : 0.4) * this.windGust * 0.08;
      const xx = ((a.x + Math.sin(this.clock * .24 + a.phase) * .028 + this.clock * (.012 * a.drift + gust) + (800 - this.cam) / 6000 * a.z + 10) % 1) * v.w;
      const yy = ((a.y + this.clock * .028 * a.z * windDir + 100) % 1) * v.h;
      c.globalAlpha = (.22 + .18 * Math.sin(a.phase + this.clock * 1.4)) * a.z;
      const rad = Math.max(.7, a.z * v.k * 2.1);
      c.beginPath(); c.ellipse(xx, yy, rad * (fxType === 'ash' ? 2.2 : 1), rad, .29, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
  }

  drawTrail(c, f, hand, tip, striking, dt, color, isBlade) {
    if (!this.trails.has(f)) this.trails.set(f, []);
    const trail = this.trails.get(f), maxAge = isBlade ? .16 : .12;
    for (const t of trail) t.age += dt;
    while (trail.length && (trail[0].age > maxAge || trail.length > 14)) trail.shift();
    const last = trail.at(-1);
    if (striking && (!last || Math.hypot(tip.x - last.tip.x, tip.y - last.tip.y) > 3)) {
      trail.push({ hand: { x: hand.x, y: hand.y }, tip: { x: tip.x, y: tip.y }, age: 0 });
    }
    if (trail.length < 2) return;
    c.save(); c.globalCompositeOperation = 'screen';
    const innerFrac = isBlade ? .52 : .68;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i], fade = Math.max(0, 1 - a.age / maxAge);
      c.globalAlpha = fade * (isBlade ? .36 : .22);
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(a.tip.x, a.tip.y);
      c.lineTo(b.tip.x, b.tip.y);
      c.lineTo(b.tip.x * innerFrac + b.hand.x * (1 - innerFrac), b.tip.y * innerFrac + b.hand.y * (1 - innerFrac));
      c.lineTo(a.tip.x * innerFrac + a.hand.x * (1 - innerFrac), a.tip.y * innerFrac + a.hand.y * (1 - innerFrac));
      c.closePath(); c.fill();
      c.globalAlpha = fade * (isBlade ? .78 : .45);
      c.strokeStyle = '#f2f8ff'; c.lineWidth = isBlade ? 2.1 : 1.4;
      c.beginPath(); c.moveTo(a.tip.x, a.tip.y); c.lineTo(b.tip.x, b.tip.y); c.stroke();
    }
    c.restore();
  }
}
