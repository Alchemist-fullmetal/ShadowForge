'use strict';
const Motion = (() => {
  const D = typeof require === 'function' ? require('./roster.js') : ArenaData;
  const Rig = typeof require === 'function' ? require('./skeleton.js') : Skeleton;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function bytes(encoded) {
    const raw = atob(encoded), out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function floats(encoded) { return new Float32Array(bytes(encoded).buffer); }
  function prepare(data) {
    for (const [name, encoded] of Object.entries(globalThis.SWORD_SOCKETS)) data.phantom.clips[name].socket = floats(encoded);
    for (const model of Object.values(data)) for (const clip of Object.values(model.clips)) {
      if (!clip.samples) clip.samples = floats(clip.points);
    }
    return data;
  }
  function change(f, clip, loop = true, restart = false) {
    if (f.clip === clip && !restart) return;
    f.oldPoints.set(f.points);
    Rig.change(f);
    const prev = f.clip;
    f.clip = clip; f.phase = 0; f.loop = loop;
    // Context-aware blend durations: snappy for hits/quick jabs, silky for stance/locomotion/clash recovery
    const fast = ['hit', 'stagger', 'jab', 'cross', 'slash', 'roll'].includes(clip);
    const smooth = ['fightidle', 'idle', 'guard', 'walk', 'run', 'land'].includes(clip) || ['hit', 'stagger', 'roll'].includes(prev);
    f.fade = f.ready ? (fast ? .068 : smooth ? .145 : .110) : 0;
    f.fadeLength = f.fade;
  }
  function sample(f, data, dt) {
    const c = data[f.id].clips[f.clip];
    f.fade = Math.max(0, f.fade - dt);
    const phase = f.loop ? (f.phase % 1 + 1) % 1 : clamp(f.phase, 0, 1);
    const t = phase * (c.n - 1), a = Math.floor(t), b = Math.min(c.n - 1, a + 1);
    const mix = t - a, ratio = f.fadeLength ? f.fade / f.fadeLength : 0;
    const blend = ratio * ratio * (3 - 2 * ratio);
    const sample = {a, b, mix, blend, phase};
    Rig.sample(f,sample,dt,D.scale*D.fighters[f.id].scale);

    // Retarget the lower support ankle onto each fighter's sole plane; preserve airborne motion
    const grounded = !['air', 'jump', 'roll', 'death'].includes(f.clip) && f.y <= 1;
    f.sole = grounded ? clamp(Math.min(f.points[13], f.points[16]) - .075, -.055, .14) : 0;

    // Procedural Secondary Motion: weight transfer, anticipation dip, landing compression & hit recoil
    const breathing = ['fightidle', 'idle', 'guard'].includes(f.clip);
    const locomotion = f.clip === 'walk' || f.clip === 'run';
    const vx = dt > 0 && f.prevX !== undefined ? (f.x - f.prevX) / dt : 0;
    f.prevX = f.x;

    // Detect landing impulse for knee compression squash
    if (f.wasAir && f.y === 0) {
      f.landSquash = -0.055;
      f.visualYVel = 45;
    }
    f.wasAir = f.y > 0;

    let targetLean = 0, targetLift = 0;
    if (breathing) {
      targetLean = .018 * Math.sin(phase * 6.2831853);
      targetLift = .009 * Math.sin(phase * 6.2831853 + .8);
    } else if (locomotion) {
      targetLean = clamp((vx * f.dir) / 900, -.04, .052);
      targetLift = -.012 * Math.abs(Math.sin(phase * 6.2831853));
    } else if (f.attack) {
      const p = f.phase, open = f.attack.spec.open;
      // Anticipation pullback before strike, forward weight commitment on release!
      if (p < open) {
        targetLean = -.036 * Math.sin((p / Math.max(.05, open)) * Math.PI);
        targetLift = -.024 * Math.sin((p / Math.max(.05, open)) * Math.PI);
      } else {
        targetLean = .044 * (1 - (p - open) / Math.max(.1, 1 - open));
      }
    } else if (f.hit > 0) {
      targetLean = -.075 * clamp(f.hit / .2, 0, 1);
    } else if (f.guard) {
      targetLean = -.028;
      targetLift = -.018;
    }

    const resp = dt > 0 ? 1 - Math.exp(-15 * dt) : 1;
    f.landSquash = (f.landSquash || 0) * (dt > 0 ? Math.exp(-14 * dt) : 1);
    f.lean = (f.lean || 0) + (targetLean - (f.lean || 0)) * resp;
    f.lift = (f.lift || 0) + (targetLift + f.landSquash - (f.lift || 0)) * resp;

    f.visualX=0;
    f.visualY = clamp(-(f.landSquash || 0) * 70, 0, 6);

    // Clash planner and runtime must use the same pose-space projection.
    // Disable ordinary locomotion lean/landing offsets while choreography owns the root.
    if(f.inClash){f.lean=0;f.lift=0;f.landSquash=0;f.visualY=0;}
    f.sample = sample; f.ready = true;
  }
  function point(f, i) {return project(f,f.points,i*3);}
  function project(f,p,k) {
    const s = D.scale * D.fighters[f.id].scale;
    const h = Math.max(0, p[k + 1] - f.sole);
    return {
      x: f.x + (p[k + 2] * .985 + p[k] * .17 + (f.lean || 0) * h) * s * f.dir,
      y: D.floor - f.y + (f.visualY||0) - (p[k + 1] - f.sole + (f.lift || 0) * h) * s
    };
  }
  function blade(f) {
    const w=globalThis.FORGED_SWORD;
    const at=(d,side=0)=>project(f,f.grip.map((x,i)=>x+f.socket[i]*d+f.weaponSide[i]*side),0);
    const hand=at(0), tip=at(w.length), guard=at(w.guardDistance), base=at(w.bladeStartDistance), pommel=at(-w.pommelDistance);
    return {hand,tip,guard,base,pommel,guardEnds:[at(w.guardDistance,w.guardHalfWidth),at(w.guardDistance,-w.guardHalfWidth)],
      dx:(tip.x-hand.x)/(w.length*D.scale),dy:(tip.y-hand.y)/(w.length*D.scale)};
  }
  function distance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function separation(a, b, c, d) {
    const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
    return Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b));
  }
  function volumes(f) {
    if (!f.attack) return [];
    const kind = f.attack.spec.kind;
    if (kind === 'bolt') return [];
    if (kind === 'blade') { const { base, tip } = blade(f); return [[base, tip, 8]]; }
    return (kind === 'foot' ? [[10, 4], [11, 5]] : [[14, 2], [6, 3]]).map(([a, b]) => [point(f, a), point(f, b), kind === 'foot' ? 14 : 12]);
  }
  function body(f) { return [[point(f, 0), point(f, 7), 23], [point(f, 7), point(f, 1), 31], [point(f, 1), point(f, 10), 19], [point(f, 1), point(f, 11), 19]]; }
  function intersects(left, right) {
    for (const [a, b, r] of left) for (const [c, d, s] of right) {
      if(Math.max(a.x,b.x)+r+s<Math.min(c.x,d.x)||Math.max(c.x,d.x)+r+s<Math.min(a.x,b.x))continue;
      if (separation(a, b, c, d) > r + s) continue;
      const u = { x: b.x - a.x, y: b.y - a.y }, v = { x: d.x - c.x, y: d.y - c.y }, den = u.x * v.y - u.y * v.x;
      if (Math.abs(den) > 1e-8) {
        const t = ((c.x - a.x) * v.y - (c.y - a.y) * v.x) / den, q = ((c.x - a.x) * u.y - (c.y - a.y) * u.x) / den;
        if (t >= 0 && t <= 1 && q >= 0 && q <= 1) return { x: a.x + t * u.x, y: a.y + t * u.y };
      }
      const proj = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return { x: a.x + t * dx, y: a.y + t * dy }; };
      const pairs = [[a, proj(a, c, d)], [b, proj(b, c, d)], [proj(c, a, b), c], [proj(d, a, b), d]];
      pairs.sort((x, y) => Math.hypot(x[0].x - x[1].x, x[0].y - x[1].y) - Math.hypot(y[0].x - y[1].x, y[0].y - y[1].y));
      const [p, q] = pairs[0]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    }
    return null;
  }
  return { prepare, change, sample, point, blade, volumes, body, intersects, separation, clamp, floats, bytes };
})();
if (typeof module !== 'undefined') module.exports = Motion;
