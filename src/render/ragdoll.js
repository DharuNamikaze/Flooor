// A physical body: 14 joints held together by bones, with gravity, friction, joint
// limits and muscles that can hold a pose and then give way. Used for the burn-out scenes.
import * as THREE from 'three';

export const J = { shL: 0, shR: 1, elL: 2, elR: 3, haL: 4, haR: 5, hiL: 6, hiR: 7, knL: 8, knR: 9, anL: 10, anR: 11, neck: 12, head: 13 };
const N = 14, H = 1 / 120, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Distance from each joint to the surface of the body. Two numbers: lying flat and lying on the side (ankle: lying and standing). */
const SIZE = { shoulder: [0.2, 0.2], hip: [0.2, 0.2], ankle: [0.13, 0.13], elbow: 0.11, palm: 0.1, knee: 0.14, neck: 0.15, head: [0.27, 0.27], trunk: [0.27, 0.27], belly: 0 };
const PART = ['shoulder', 'shoulder', 'elbow', 'elbow', 'palm', 'palm', 'hip', 'hip', 'knee', 'knee', 'ankle', 'ankle', 'neck', 'head'];
const BONES = [ // a, b, stiffness
  [0, 1, 1], [6, 7, 1], [0, 6, 0.9], [1, 7, 0.9], [0, 7, 0.9], [1, 6, 0.9], [0, 2, 1], [2, 4, 1], [1, 3, 1], [3, 5, 1], [6, 8, 1], [8, 10, 1], [7, 9, 1], [9, 11, 1],
  [12, 0, 1], [12, 1, 1], [12, 6, 0.8], [12, 7, 0.8], [12, 13, 1], [13, 0, 0.35], [13, 1, 0.35]];
const t1 = V(), t2 = V(), t3 = V(), mid = V(), X = V(), Y = V(), Z = V(), D = Array.from({ length: N }, () => V());

// Solid parts of the body as round bars: [from, to, thickness at both ends]. An end is a mix of joints; toe: that end is the tip of the foot.
const bar = (from, to, ra, rb, toe = 0) => ({ from, to, ra, rb, toe, a: V(), b: V(), d: V(), mid: V(), half: 0 });
const PARTS = s => { const o = {}; for (const i of [0, 1]) { const S = 'LR'[i];
  o['ua' + S] = bar([[i, .6], [2 + i, .4]], [[2 + i, 1]], s.ua, s.ua * .85); o['fa' + S] = bar([[2 + i, 1]], [[2 + i, -.27], [4 + i, 1.27]], s.fa, s.hand);
  o['el' + S] = bar([[i, .3], [2 + i, .7]], [[2 + i, 1]], s.ua * .8, s.ua * .8);
  o['th' + S] = bar([[6 + i, .62], [8 + i, .38]], [[8 + i, 1]], s.th, s.hem); o['sh' + S] = bar([[8 + i, 1]], [[10 + i, 1]], s.kn, s.an); o['ft' + S] = bar([[10 + i, 1]], [[10 + i, 1]], s.an, s.an * .85, 1); }
  o.trunk = bar([[6, .5], [7, .5]], [[0, .5], [1, .5]], 0, 0); o.head = bar([[12, .5], [13, .5]], [[13, 1]], s.skull * .8, s.skull); return o; };
const PAIRS = ['thL thR', 'thL shR', 'shL thR', 'shL shR', 'ftL shR', 'shL ftR', 'ftL thR', 'thL ftR', 'ftL ftR', 'ftL thL', 'ftR thR', 'faL thL', 'faL thR', 'faR thL', 'faR thR', 'faL shL', 'faL shR', 'faR shL', 'faR shR', 'faL ftL', 'faL ftR', 'faR ftL', 'faR ftR',
  'uaL ftL', 'uaL ftR', 'uaR ftL', 'uaR ftR', 'uaL thL', 'uaL thR', 'uaR thL', 'uaR thR', 'uaL shL', 'uaL shR', 'uaR shL', 'uaR shR', 'faL faR', 'faL uaR', 'uaL faR', 'faL head', 'faR head', 'shL head', 'shR head', 'ftL head', 'ftR head', 'elL trunk', 'elR trunk', 'faL trunk', 'faR trunk', 'shL trunk', 'shR trunk', 'ftL trunk', 'ftR trunk'];

const GRIP = 0.012, CALM = 0.35; // GRIP: how far the floor holds a joint back in one step. CALM: slower than this counts as lying still

export class Ragdoll {
  /** rest: joint positions (world) in a neutral standing pose, gives bone lengths. now: where the joints are right now. */
  constructor(rest, now, size = SIZE, scale = 1) {
    this.size = Object.fromEntries(Object.entries({ ...SIZE, ...size }).map(([k, v]) => [k, k === 'limb' ? v : Array.isArray(v) ? v.map(n => n * scale) : v * scale])); this.rad = PART.map(k => [].concat(this.size[k])[0]);
    this.p = now.map(v => v.clone()); this.q = now.map(v => v.clone()); this.r = now.map(v => v.clone()); this.v = now.map(v => v.clone()); // r: one step ago, v: what is drawn
    this.bones = BONES.map(([a, b, s]) => ({ a, b, s, len: rest[a].distanceTo(rest[b]) }));
    const d = (a, b) => rest[a].distanceTo(rest[b]), hip = t1.addVectors(rest[6], rest[7]).multiplyScalar(0.5);
    this.L = { shW: d(0, 1) / 2, hiW: d(6, 7) / 2, spine: (rest[0].y + rest[1].y) / 2 - hip.y, neck: rest[12].y - hip.y, head: d(12, 13), ua: d(0, 2), fa: d(2, 4), th: d(6, 8), sh: d(8, 10), hip: hip.y };
    this.g = 24; this.acc = 0; this.muscle = 0; this.balance = 0; this.stand = 0; this.goal = null; this.yaw = 0; this.friction = 0.16; this.bound = { x: 8.6, z0: -13.3, z1: 13.6 }; this.hits = [];
    if (this.size.limb) { const o = PARTS(Object.fromEntries(Object.entries(size.limb).map(([k, v]) => [k, v * scale]))); this.parts = Object.values(o); this.trunk = o.trunk; this.pairs = PAIRS.map(n => { const [a, b] = n.split(' ').map(k => o[k]); return { a, b, n: V(), push: V(), near: false, each: null, sum: 0, was: 0 }; }); this.foot = size.limb.foot * scale; }
    this.o = now.map(v => v.clone()); // where the joints would go if nothing held them
    this.ground = () => 0; this.drag = 0.0012; this.quiet = 0; this.down = 0; this.bed = 0; this.gRest = 0; this.rounds = 12; this.hold = null; // hold: muscles of a living body (limp.js)
  }
  center(out = V()) { return out.addVectors(this.p[6], this.p[7]).multiplyScalar(0.5); }
  /** Adds a velocity (units per second) to all joints, or only to those listed. */
  push(x, y, z, only = null, spin = 0) {
    this.quiet = this.down = 0;
    const c = this.center(t1.clone());
    for (let i = 0; i < N; i++) { if (only && !only.includes(i)) continue; const dy = this.p[i].y - c.y; this.q[i].x -= (x + spin * Math.sin(this.yaw) * dy) * H; this.q[i].y -= y * H; this.q[i].z -= (z + spin * Math.cos(this.yaw) * dy) * H; }
  }
  /** Rotation around the vertical axis. */
  twist(w) { this.quiet = this.down = 0; const c = this.center(t1.clone()); for (let i = 0; i < N; i++) { this.q[i].x -= w * (this.p[i].z - c.z) * H; this.q[i].z += w * (this.p[i].x - c.x) * H; } }
  still() { for (let i = 0; i < N; i++) this.q[i].copy(this.p[i]); }
  /** No joint may move faster than this. */
  calm(max) { for (let i = 0; i < N; i++) { const p = this.p[i], q = this.q[i], l = p.distanceTo(q); if (l > max * H) q.lerp(p, 1 - max * H / l); } }
  speed() { let s = 0; for (let i = 0; i < N; i++) s += this.p[i].distanceTo(this.q[i]); return s / N / H; }

  /** Joint angles to joint positions around the pelvis. Negative x swings a limb forward, knees bend with positive ls/rs. */
  shape(a) {
    const L = this.L, o = Array.from({ length: N }, () => V()), g = k => a[k] || 0, ex = V(1, 0, 0), ez = V(0, 0, 1);
    const spine = v => v.applyAxisAngle(ez, g('tz')).applyAxisAngle(ex, g('tx'));
    o[6].set(-L.hiW, 0, 0); o[7].set(L.hiW, 0, 0); o[0].copy(spine(V(-L.shW, L.spine, 0))); o[1].copy(spine(V(L.shW, L.spine, 0))); o[12].copy(spine(V(0, L.neck, 0)));
    o[13].copy(V(0, L.head, 0).applyAxisAngle(ez, g('hz')).applyAxisAngle(ex, g('hx') + g('tx'))).add(o[12]);
    const limb = (from, m, e, l1, l2, x, z, bend) => { o[m].copy(V(0, -l1, 0).applyAxisAngle(ez, z).applyAxisAngle(ex, x)).add(o[from]); o[e].copy(V(0, -l2, 0).applyAxisAngle(ez, z).applyAxisAngle(ex, x + bend)).add(o[m]); };
    limb(0, 2, 4, L.ua, L.fa, g('la') + g('tx'), -0.12 + g('lz'), g('lb')); limb(1, 3, 5, L.ua, L.fa, g('ra') + g('tx'), 0.12 + g('rz'), g('rb'));
    limb(6, 8, 10, L.th, L.sh, g('lt'), -0.04 + g('ltz'), g('ls')); limb(7, 9, 11, L.th, L.sh, g('rt'), 0.04 + g('rtz'), g('rs'));
    return o;
  }

  /** Nothing holds the body up any more. */
  get lying() { return !this.stand && !this.balance; }
  step(dt) {
    this.acc = Math.min(0.05, this.acc + dt); this.hits.length = 0;
    // At rest: lies perfectly still until something pushes it or the floor under it moves.
    if (this.quiet > 0.35) { const c = this.center(t1); if (this.lying && Math.abs(this.ground(c.x, c.z) - this.bed) < 0.012 && this.g === this.gRest) { this.acc = 0; for (let i = 0; i < N; i++) this.v[i].lerp(this.p[i], 0.5); return; } this.quiet = 0; }
    while (this.acc >= H) { this.acc -= H; for (let i = 0; i < N; i++) this.r[i].copy(this.p[i]); this.sub(); this.settle(); }
    if (this.lying && (this.low || this.down > 1) && this.speed() < CALM) { this.quiet += dt; const c = this.center(t1); this.bed = this.ground(c.x, c.z); this.gRest = this.g; if (this.quiet > 0.35) this.still(); } else this.quiet = 0;
    for (let i = 0; i < N; i++) this.v[i].lerpVectors(this.r[i], this.p[i], this.acc / H); // between two steps, so slow motion stays smooth
  }
  /** A limp body on the floor runs out of movement: a moment after its hips are down, everything slows to a stop. */
  settle() {
    const c = this.center(t1); this.down = this.lying && c.y - this.ground(c.x, c.z) < 0.7 ? this.down + H : 0; const up = (a, b) => Math.min(1, Math.max(0, (this.down - a) / (b - a))), k = up(0.35, 1.45) * 0.35 + up(1.4, 2.6) * 0.6; if (!k) return;
    for (let i = 0; i < N; i++) { this.p[i].lerp(this.r[i], k); this.q[i].lerp(this.p[i], k); }
  }
  /** Centre of the pelvis as drawn. */
  seen(out) { return out.addVectors(this.v[6], this.v[7]).multiplyScalar(0.5); }
  sub() {
    const { p, q, bones } = this, keep = 1 - this.drag;
    for (let i = 0; i < N; i++) { t1.subVectors(p[i], q[i]).multiplyScalar(keep); const m = t1.length(); if (m > 0.3) t1.multiplyScalar(0.3 / m); q[i].copy(p[i]); p[i].add(t1); p[i].y -= this.g * H * H; if (this.pairs) this.o[i].copy(p[i]); }
    if (this.goal && this.muscle > 0) this.flex(); this.hold?.(H); const n = this.rounds;
    for (let k = 0; k < n; k++) {
      for (const b of bones) { const A = p[b.a], B = p[b.b]; t1.subVectors(B, A); const d = t1.length() || 1e-6; t1.multiplyScalar((d - b.len) / d * 0.5 * b.s); A.add(t1); B.sub(t1); }
      this.limits(); if (k === n - 1 && this.pairs) this.dull(); this.collide(k === n - 1);
    }
  }
  /** Muscles pull towards the goal pose. balance 1 = around an upright body, 0 = around however the body lies now. */
  flex() {
    const { p, q, goal, muscle: m } = this; this.center(mid); this.frame();
    if (this.balance > 0) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), b = this.balance; X.lerp(t2.set(c, 0, -s), b).normalize(); Y.lerp(t2.set(0, 1, 0), b).normalize(); Z.crossVectors(X, Y).normalize(); Y.crossVectors(Z, X); }
    const up = this.L.hip * this.stand + this.ground(mid.x, mid.z), legs = this.stand > 0 && mid.y < up * 1.12; // legs only carry a body that has reached the floor
    if (legs) mid.y += (up - mid.y) * 0.5;
    const d = D; let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < N; i++) { const g = goal[i], v = d[i].copy(mid).addScaledVector(X, g.x).addScaledVector(Y, g.y).addScaledVector(Z, g.z).sub(p[i]).multiplyScalar(m); sx += v.x / N; sy += v.y / N; sz += v.z / N; }
    // Muscles also brake: without this a held pose would wobble like a spring.
    let wx = 0, wy = 0, wz = 0; for (let i = 0; i < N; i++) { wx += (p[i].x - q[i].x) / N; wy += (p[i].y - q[i].y) / N; wz += (p[i].z - q[i].z) / N; }
    const br = Math.min(0.35, m * 2.2) * (0.04 + 0.96 * Math.min(1, this.balance * 2)); // a tumbling body keeps its spin
    for (let i = 0; i < N; i++) { q[i].x += (p[i].x - q[i].x - wx) * br; q[i].y += (p[i].y - q[i].y - wy) * br; q[i].z += (p[i].z - q[i].z - wz) * br; }
    if (legs) for (let i = 0; i < N; i++) q[i].y += wy * 0.2;
    for (let i = 0; i < N; i++) { d[i].x -= sx; d[i].z -= sz; if (!legs) d[i].y -= sy; p[i].add(d[i]); q[i].addScaledVector(d[i], 0.9); }
  }
  /** Current axes of the trunk: X to the body's +x side, Y up the spine, Z out of the chest. */
  frame() { const p = this.p; Y.addVectors(p[0], p[1]).sub(p[6]).sub(p[7]).normalize(); X.subVectors(p[1], p[0]).add(t2.subVectors(p[7], p[6])).normalize(); Z.crossVectors(X, Y).normalize(); X.crossVectors(Y, Z); return { X, Y, Z }; }

  /** Knees and elbows only fold the right way, and never quite shut; feet and hands stay out of the trunk. */
  limits() {
    const { p } = this; this.frame(); let ox = 0, oy = 0, oz = 0; for (const v of p) { ox += v.x; oy += v.y; oz += v.z; }
    const hinge = (a, b, c, sign) => {
      t2.subVectors(p[c], p[a]); const l = t2.length() || 1e-6; t2.multiplyScalar(1 / l); t3.subVectors(p[b], p[a]); t3.addScaledVector(t2, -t3.dot(t2)); const out = t3.dot(Z) * sign;
      if (out < 0 && l > 0.2) { p[b].addScaledVector(Z, -out * sign * 0.4); p[a].addScaledVector(Z, out * sign * 0.12); p[c].addScaledVector(Z, out * sign * 0.12); }
      const min = (p[a].distanceTo(p[b]) + p[b].distanceTo(p[c])) * 0.42; if (l < min) { const k = (min - l) * 0.5; p[c].addScaledVector(t2, k); p[a].addScaledVector(t2, -k); }
    };
    hinge(6, 8, 10, 1); hinge(7, 9, 11, 1); hinge(0, 2, 4, -1); hinge(1, 3, 5, -1);
    const apart = (a, b, m) => { t2.subVectors(p[b], p[a]); const l = t2.length() || 1e-6; if (l < m) { t2.multiplyScalar((m - l) / l * 0.5); p[a].sub(t2); p[b].add(t2); } };
    apart(8, 9, 0.24); apart(10, 11, 0.22); this.center(mid);
    const [tw, td] = this.size.trunk;
    // Elbows, palms and the middle of the forearms stay outside the trunk, which is wider than it is deep.
    for (let i = 2; i < 8; i++) { const far = i > 5, a = far ? i - 4 : i; t2.copy(p[a]); if (far) t2.add(p[a + 2]).multiplyScalar(0.5); t2.sub(mid); const y = t2.dot(Y), k = Math.max(0, Math.min(this.L.spine, y)); t2.addScaledVector(Y, -k); const x = t2.dot(X) / tw, z = t2.dot(Z) / td, up = (y - k) / td, l = Math.sqrt(x * x + z * z + up * up) || 1e-6; if (l < 1) { const f = (1 - l) / l * (this.low ? 0.3 : 1); /* an arm caught under the body gives way */ p[a].addScaledVector(t2, f); if (far) p[a + 2].addScaledVector(t2, f); } }
    if (this.size.belly) this.real(); if (this.pairs) this.solid();
    // The neck gives, but does not fold flat. Thighs cannot swing far behind the back.
    t2.subVectors(p[13], p[12]); const up = t2.dot(Y); if (up < this.L.head * 0.35) p[13].addScaledVector(Y, (this.L.head * 0.35 - up) * 0.6);
    for (const [a, b] of [[6, 8], [7, 9]]) { t2.subVectors(p[b], p[a]); const back = -t2.dot(Z), lim = this.L.th * 0.5; if (back > lim) p[b].addScaledVector(Z, (back - lim) * 0.6); }
    // Joints only push against each other: the body as a whole must not gain any speed from them, in the air or on its feet
    // (a runner stopped in mid-stride used to glide away). Up and down, the floor carries whoever touches it.
    for (const v of p) { ox -= v.x; oy -= v.y; oz -= v.z; } if (this.low) oy = 0; for (const v of p) { v.x += ox / N; v.y += oy / N; v.z += oz / N; }
  }
  /** Extra limits of a body with real proportions: thighs stop at the belly, hands at the head, upper arms cannot point straight back. */
  real() {
    const { p, size, L } = this;
    for (let i = 0; i < 2; i++) {
      t2.subVectors(p[8 + i], t1.copy(mid).addScaledVector(Y, L.spine * 0.7)); const l = t2.length() || 1e-6; if (l < size.belly) { p[8 + i].addScaledVector(t2, (size.belly - l) / l * 0.7); }
      t2.subVectors(p[4 + i], p[13]); const h = t2.length() || 1e-6, m = size.head[0] + size.palm; if (h < m) p[4 + i].addScaledVector(t2, (m - h) / h);
      t2.subVectors(p[2 + i], p[i]); const back = -t2.dot(Z), lim = L.ua * 0.8; if (back > lim) p[2 + i].addScaledVector(Z, (back - lim) * 0.6);
    }
  }
  /** No part of the body goes through another: bars that overlap push each other out, on the side they came from. */
  solid() {
    const { p, q } = this, put = (e, o) => { o.set(0, 0, 0); for (const [i, w] of e) o.addScaledVector(p[i], w); };
    for (const o of this.parts) {
      put(o.from, o.a); if (o.toe) { const i = o.from[0][0]; t1.subVectors(p[i], p[i - 2]).normalize(); t2.crossVectors(t1, X).normalize(); o.a.addScaledVector(t1, this.foot * .25).addScaledVector(t2, -this.foot * .15); o.b.copy(o.a).addScaledVector(t2, this.foot * .95).addScaledVector(t1, this.foot * .35); } else put(o.to, o.b);
      o.d.subVectors(o.b, o.a); o.mid.addVectors(o.a, o.b).multiplyScalar(.5); o.half = o.d.length() / 2 + Math.max(o.ra, o.rb);
    }
    const [tw, td] = this.size.trunk, thin = this.size.palm; this.trunk.half += tw;
    for (const c of this.pairs) {
      const { a, b } = c; if (a.mid.distanceToSquared(b.mid) > (a.half + b.half + .1) ** 2) { c.near = false; continue; }
      // Closest points of the two bars, s along a and t along b.
      t1.subVectors(a.a, b.a); const A = a.d.lengthSq() || 1e-9, B = b.d.lengthSq() || 1e-9, C = a.d.dot(b.d), D1 = a.d.dot(t1), D2 = b.d.dot(t1), den = A * B - C * C; let s = den > 1e-7 ? (C * D2 - D1 * B) / den : .5; s = s < 0 ? 0 : s > 1 ? 1 : s; let t = (C * s + D2) / B; if (t < 0 || t > 1) { t = t < 0 ? 0 : 1; s = (C * t - D1) / A; s = s < 0 ? 0 : s > 1 ? 1 : s; }
      t1.addScaledVector(a.d, s).addScaledVector(b.d, -t); let d = t1.length(); if (d > 1e-5) t1.multiplyScalar(1 / d); else t1.copy(c.near ? c.n : Y);
      const rb = b === this.trunk ? Math.hypot(t1.dot(X) * (tw - thin), t1.dot(Z) * (td - thin), t1.dot(Y) * td * .6) : b.ra + (b.rb - b.ra) * t, r = a.ra + (a.rb - a.ra) * s + rb;
      if (c.near && d < r && t1.dot(c.n) < -.2) { t1.negate(); d = -d; } else c.n.copy(t1); // it slipped through in one step: back to the side it came from
      c.near = d < r * 1.4; let push = r - d; if (push <= 0) continue; push = Math.min(push, .05);
      const each = f => { for (const [i, w] of a.from) f(i, w * (1 - s)); for (const [i, w] of a.to) f(i, w * s); for (const [i, w] of b.from) f(i, -w * (1 - t)); for (const [i, w] of b.to) f(i, -w * t); };
      let sum = 0, now = 0; each((i, w) => { sum += w * w; now += w * ((this.o[i].x - q[i].x) * t1.x + (this.o[i].y - q[i].y) * t1.y + (this.o[i].z - q[i].z) * t1.z); });
      push *= .85 / sum; each((i, w) => { p[i].addScaledVector(t1, w * push); }); c.each = each; c.sum = sum; c.was = now; c.push.copy(t1);
    }
  }
  /** Flesh does not bounce: parts that met stop each other, but do not fly apart faster than they already did before. */
  dull() {
    const { p, q } = this;
    for (const c of this.pairs) { if (!c.each) continue; const n = c.push; let v = 0; c.each((i, w) => { v += w * ((p[i].x - q[i].x) * n.x + (p[i].y - q[i].y) * n.y + (p[i].z - q[i].z) * n.z); }); const k = (v - Math.max(0, c.was)) / c.sum; if (k > 0) c.each((i, w) => { q[i].addScaledVector(n, w * k); }); c.each = null; }
  }
  /** The body is flatter than it is wide, so how far a joint lies from the floor depends on which way it is turned. */
  sizes() {
    const { p, rad: r, size: s } = this, k = Math.abs(Z.y), mix = v => v[1] + (v[0] - v[1]) * k; r[0] = r[1] = mix(s.shoulder); r[6] = r[7] = mix(s.hip); r[13] = mix(s.head);
    for (let i = 10; i < 12; i++) { const u = Math.max(0, p[i - 2].y - p[i].y) / this.L.sh; r[i] = s.ankle[0] + (s.ankle[1] - s.ankle[0]) * Math.min(1, u * 1.15); }
  }
  collide(last) {
    const { p, q, rad, bound: b } = this; this.sizes(); this.low = false;
    for (let i = 0; i < N; i++) {
      const P = p[i], r = rad[i], y = this.ground(P.x, P.z) + r;
      if (P.y < y + 0.02) this.low = true;
      if (P.y < y && P.y > y - 1.2) { const v = (q[i].y - P.y) / H; P.y = y; if (last) { if (v > 3) this.hits.push({ i, v, x: P.x, y: P.y, z: P.z }); const f = this.friction; q[i].x += (P.x - q[i].x) * f; q[i].z += (P.z - q[i].z) * f; q[i].y = P.y - (q[i].y - P.y) * -0.12; if (q[i].y < P.y - 0.02) q[i].y = P.y; } }
      // Grip: a body lying on the floor is not moved by its own joints pushing against each other, it takes a real shove.
      if (last && this.lying && P.y < y + 0.02) { const dx = P.x - q[i].x, dz = P.z - q[i].z, l = Math.hypot(dx, dz) || 1e-6, k = Math.max(0, 1 - GRIP * Math.min(1, this.friction / 0.16) / l); P.x = q[i].x + dx * k; P.z = q[i].z + dz * k; }
      const wall = (k, lim, s) => { if ((P[k] - lim) * s > 0) { const v = Math.abs(P[k] - q[i][k]) / H; P[k] = lim; if (last) { if (v > 4) this.hits.push({ i, v, x: P.x, y: P.y, z: P.z, wall: true }); q[i][k] = P[k]; } } };
      if (P.y > 10.6) { P.y = 10.6; if (last && q[i].y < P.y) q[i].y = P.y; } // ceiling
      wall('x', b.x - r, 1); wall('x', -b.x + r, -1); wall('z', b.z1 - r, 1); wall('z', b.z0 + r, -1);
    }
  }
}

// ---------- between the character's skeleton and the physical body ----------
const Q = () => new THREE.Quaternion(), ID = Q(), DOWN = V(0, -1, 0), UP = V(0, 1, 0), AX = V(1, 0, 0), m4 = new THREE.Matrix4(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), hip = V(), sh = V(), hx = V(), sx = V(), from = V();
const qa = Q(), qb = Q(), qHip = Q(), qChest = Q(), qHead = Q(), qPar = Q(), qLimb = Q(), clamp = (v, a, b) => v < a ? a : v > b ? b : v, soft = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
/** Rotation whose +y runs along y and whose +x stays as close to x as it can. */
const basis = (out, y, x) => { v1.copy(y).normalize(); v2.copy(x).addScaledVector(v1, -x.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(1, 0, 0).addScaledVector(v1, -v1.x); v2.normalize(); return out.setFromRotationMatrix(m4.makeBasis(v2, v1, v3.crossVectors(v2, v1))); };
/** Where a bone starts, seen from its parent, which has already moved this frame. */
const spot = o => from.copy(o.position).applyMatrix4(o.parent.matrixWorld);
const LEGREF = 0.6; // thighs are compared with a slightly raised thigh, so the direction where the roll is undefined lies behind the back
/**
 * rig: { hips, chest, head, lu, ll, ru, rl, lt, ls, lf, rt, rs, rf } as bones whose limbs point down (-y) and face +z
 * when their rotation is zero, plus hand: distance from elbow to palm and top: distance from neck to the middle of the head.
 * L is the side at -x. Optional: spine, neck, tail, cl and cr (collar bones), lh and rh (hands), all (every bone, to restore),
 * base (hips position at rest), size (see SIZE), arm (angle of the modelled arms), finger, foot [height, heel, toe], scene(on), eyes(shut).
 * Nothing between root and hips may be rotated.
 */
export class Puppet {
  constructor(root, rig) {
    this.root = root; this.rig = rig; const nodes = rig.all || ['hips', 'chest', 'head', 'lu', 'll', 'lt', 'ls', 'lf', 'ru', 'rl', 'rt', 'rs', 'rf'].map(k => rig[k]);
    this.saved = [root, ...nodes].map(o => [o, o.position.clone(), o.rotation.clone()]);
    const now = this.read(); for (const o of nodes) o.quaternion.identity(); if (rig.base) rig.hips.position.copy(rig.base); root.position.set(0, 0, 0); root.quaternion.identity();
    const rest = this.read(); this.scale = rig.hips.getWorldScale(v1).y; this.body = new Ragdoll(rest, now, rig.size, this.scale);
    hip.addVectors(rest[6], rest[7]).multiplyScalar(0.5); sh.addVectors(rest[0], rest[1]).multiplyScalar(0.5); hx.subVectors(rest[7], rest[6]); sx.subVectors(rest[1], rest[0]);
    this.off = rig.hips.worldToLocal(hip.clone()); // where the middle between the hip joints is, and how the trunk's lines run in an upright body
    this.rHip = basis(Q(), v4.subVectors(sh, hip), hx).invert(); this.rChest = basis(Q(), v4.subVectors(rest[12], hip), sx).invert(); this.rHead = basis(Q(), v4.subVectors(rest[13], rest[12]), sx).invert();
    this.turn = 0; this.side = Math.random() < 0.5 ? -1 : 1; this.toe = [0, 0]; this.foot = (rig.foot || [0.13, 0.08, 0.25]).map(n => n * this.scale); this.fresh = true; this.apply(0);
  }
  read() {
    this.root.updateWorldMatrix(true, true); const w = (o, y = 0) => o.localToWorld(V(0, y, 0)), r = this.rig;
    return [w(r.lu), w(r.ru), w(r.ll), w(r.rl), w(r.ll, -r.hand), w(r.rl, -r.hand), w(r.lt), w(r.rt), w(r.ls), w(r.rs), w(r.lf), w(r.rf), w(r.head), w(r.head, r.top)];
  }
  /** Gives a bone a world rotation; par = world rotation of its parent. */
  put(o, par, world) { o.quaternion.copy(par).invert().multiply(world); o.updateWorldMatrix(false, false); }
  /**
   * Bends one arm or leg towards joints m (elbow, knee) and e (palm, ankle), always starting from where the bone really is.
   * The roll comes from the shortest swing out of the modelled pose plus a limited turn towards the way the joint folds:
   * no candy-wrapper twist at shoulder or hip. fold = +1 folds forwards (elbow), -1 backwards (knee). Leaves the lower bone's world rotation in qLimb.
   */
  limb(up, low, par, m, e, refA, refX, fold, most, loose) {
    qa.copy(par).invert(); v2.copy(m).sub(spot(up)).normalize().applyQuaternion(qa);
    qb.setFromAxisAngle(refA, refX); v1.copy(DOWN).applyQuaternion(qb); up.quaternion.setFromUnitVectors(v1, v2).multiply(qb); up.updateWorldMatrix(false, false);
    qLimb.copy(par).multiply(up.quaternion); v2.copy(e).sub(spot(low)).normalize().applyQuaternion(qa.copy(qLimb).invert());
    const bend = Math.hypot(v2.x, v2.z), a = Math.atan2(v2.x * fold, v2.z * fold), A = Math.abs(a), roll = Math.sign(a) * Math.min(A, most, (Math.PI - A) * most / (Math.PI - most)) * soft(0.12, 0.5, bend);
    qb.setFromAxisAngle(UP, roll + loose * (1 - soft(0.1, 0.6, bend))); up.quaternion.multiply(qb); up.updateWorldMatrix(false, false); qLimb.multiply(qb);
    v2.applyQuaternion(qb.invert()); low.quaternion.setFromUnitVectors(DOWN, v2); low.updateWorldMatrix(false, false); qLimb.multiply(low.quaternion);
  }
  /** Lets something long (hand, hair) lie on the floor instead of going through it. par: world rotation of the bone's parent, v1: its direction in the world. */
  lay(o, par, long, most, gap) {
    spot(o); const low = this.body.ground(from.x, from.z) + gap; if (from.y - low > -2) { const y = clamp((low - from.y) / long, -1, 0.95); if (v1.y < y) { const h = Math.hypot(v1.x, v1.z); if (h > 1e-3) { const k = Math.sqrt(1 - y * y) / h; v1.set(v1.x * k, y, v1.z * k); } } }
    o.quaternion.setFromUnitVectors(DOWN, v1.applyQuaternion(qa.copy(par).invert())); if (most) { const w = 2 * Math.acos(Math.min(1, Math.abs(o.quaternion.w))); if (w > most) o.quaternion.slerp(ID, 1 - most / w); } o.updateWorldMatrix(false, false);
  }
  /** Angle of an ankle: sole flat when standing, relaxed otherwise, and never with toe or heel in the floor. */
  ankle(f, i, dt) {
    const [h, heel, toe] = this.foot, a = spot(f), y = a.y - this.body.ground(a.x, a.z), up = v1.copy(UP).applyQuaternion(qLimb).y, out = v2.set(0, 0, 1).applyQuaternion(qLimb).y;
    const flat = soft(0.35, 0.65, up) * (1 - soft(h * 1.2, h * 2.6, y)), want = 0.42 + (clamp(Math.atan2(out, up), -0.6, 0.9) - 0.42) * flat; let best = want, cost = 1e9;
    if (y < 0.5 && y > -1) for (let k = -1; k < 13; k++) { const x = k < 0 ? want : -0.55 + k * 0.16, s = Math.sin(x), c = Math.cos(x), at = (py, pz) => Math.min(0, y + up * (py * c - pz * s) + out * (py * s + pz * c) - 0.012); const bad = (at(-h, toe) ** 2 + at(-h, -heel) ** 2 + at(-h * 0.35, toe) ** 2) * 60 + (x - want) ** 2 * 0.12; if (bad < cost) { cost = bad; best = x; } }
    this.toe[i] += (best - this.toe[i]) * (this.fresh ? 1 : 1 - Math.exp(-dt * 45)); f.rotation.set(this.toe[i], 0, 0);
  }
  /** Bones follow the physical body. dt: seconds of the scene since the last call. */
  apply(dt = 1 / 60) {
    const r = this.rig, p = this.body.v; hip.addVectors(p[6], p[7]).multiplyScalar(0.5); sh.addVectors(p[0], p[1]).multiplyScalar(0.5); hx.subVectors(p[7], p[6]); sx.subVectors(p[1], p[0]);
    basis(qHip, v4.subVectors(sh, hip), hx).multiply(this.rHip); basis(qChest, v4.subVectors(p[12], hip), sx).multiply(this.rChest); const lying = 1 - Math.abs(v4.copy(UP).applyQuaternion(qHip).y), face = v4.set(0, 0, 1).applyQuaternion(qChest).y;
    r.hips.quaternion.copy(qHip); r.hips.position.copy(r.hips.parent.worldToLocal(v4.copy(this.off).multiplyScalar(this.scale).applyQuaternion(qHip).negate().add(hip))); r.hips.updateWorldMatrix(false, false);
    qPar.copy(qHip); if (r.spine) { qb.copy(qHip).slerp(qChest, 0.5); this.put(r.spine, qPar, qb); qPar.copy(qb); } this.put(r.chest, qPar, qChest);
    // Head: the neck takes half of the bend. Lying on the face, the head turns to one side.
    const near = 1 - soft(0.35, 0.8, p[13].y - this.body.ground(p[13].x, p[13].z)), goal = this.side * near * lying * (face < 0 ? 1.15 * soft(0.05, 0.5, -face) : 0.35 * soft(0.2, 0.8, face)); this.turn += (goal - this.turn) * (1 - Math.exp(-dt * 7));
    basis(qHead, v4.subVectors(p[13], p[12]), sx).multiply(this.rHead).multiply(qb.setFromAxisAngle(UP, this.turn)); qPar.copy(qChest); if (r.neck) { qb.copy(qChest).slerp(qHead, 0.45); this.put(r.neck, qPar, qb); qPar.copy(qb); } this.put(r.head, qPar, qHead);
    if (r.tail) { v1.copy(DOWN).applyQuaternion(qHead).multiplyScalar(0.8); v1.y -= 0.6; v4.set(0, 0, 1).applyQuaternion(qHead); const f = v1.dot(v4); if (f > -0.1) v1.addScaledVector(v4, -0.1 - f); v1.normalize(); this.lay(r.tail, qHead, 0.42 * this.scale, 1.7, 0.12); }
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, c = i ? r.cr : r.cl, h = i ? r.rh : r.lh; qPar.copy(qChest);
      if (c) { v4.subVectors(p[2 + i], p[i]).normalize(); const lift = v4.dot(v1.copy(UP).applyQuaternion(qChest)); c.quaternion.setFromAxisAngle(v3.set(0, 0, 1), s * 0.38 * soft(-0.3, 1, lift)); c.updateWorldMatrix(false, false); qPar.multiply(c.quaternion); }
      this.limb(i ? r.ru : r.lu, i ? r.rl : r.ll, qPar, p[2 + i], p[4 + i], v3.set(0, 0, 1), s * (r.arm || 0), 1, 0.9, 0);
      if (h) { v1.set(-s * 0.16, -1, 0.12).normalize().applyQuaternion(qLimb); this.lay(h, qLimb, r.finger * this.scale, 1.15, 0.055); }
      this.limb(i ? r.rt : r.lt, i ? r.rs : r.ls, qHip, p[8 + i], p[10 + i], AX, -LEGREF, -1, 0.5, s * 0.32 * lying); this.ankle(i ? r.rf : r.lf, i, dt);
    }
    this.fresh = false;
  }
  /** Angles, not quaternions: read back from a quaternion, a body facing away comes out as half a turn around x and z, and turning y alone then puts it upside down. */
  restore() { for (const [o, p, r] of this.saved) { o.position.copy(p); o.rotation.copy(r); } }
}
