// The living body: gives the posed person mass, muscles and real contact with the tiles. It sits between the blended
// pose (a flat list of numbers) and the bones, and never touches the rules: position, speed and timing come from the game.
// Trunk and arms hang on damped springs in small equal time steps; the feet are planted in the room and the legs solved to them.
import * as THREE from 'three';
import { J, LEG } from './human.js';

const TAU = Math.PI * 2, STEP = 1 / 120, G = 36, LAG = 12, HIP = J.hipY;
const T = J.thigh, S = (J.hipY - J.ankle) / Math.cos(LEG) - J.thigh, REACH = T + S - .006, FOLD = .50;
const BALL = .22, PIV = .06, UP = J.ankle - PIV, SKIN = .004;           // the foot rolls over its ball: BALL ahead of the ankle, UP below it
const SOLE = [[-.09, -.045, -.16], [-.09, .045, -.16], [.03, 0, -.16], [.12, 0, -.16], [.20, -.05, -.16], [.20, .05, -.16], [.30, 0, -.135]]; // ahead, sideways, up
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, soft = (v, m) => m * Math.tanh(v / m);

// Muscles: pose number, how quickly it follows (per second), damping, and the range of the joint.
const MUSCLE = [['y', 9, .9, -.8, .14], ['x', 6, 1, -.4, .4], ['z', 6, 1, -.4, .4], ['hipX', 8, .9, -.75, 1.05], ['hipY', 7, .9, -.5, .5], ['hipZ', 7, .9, -.35, .35],
  ['spX', 6, .75, -.45, .65], ['spY', 5.5, .8, -.4, .4], ['spZ', 6, .8, -.35, .35], ['chX', 5.5, .7, -.4, .55], ['chY', 5, .75, -.6, .6], ['chZ', 5.5, .8, -.35, .35],
  ['nkX', 5, .7, -.5, .5], ['hdX', 4.5, .6, -.75, .7], ['hdY', 4.5, .7, -1.1, 1.1], ['hdZ', 4.5, .6, -.45, .45],
  ...[0, 1].flatMap(i => [['cl' + i, 6, .8, -.15, .45], ['uX' + i, 4.6, .55, -2.9, 1.15], ['uY' + i, 5, .8, -1.4, 1.4], ['uZ' + i, 4, .5, -.12, 2.2], ['fX' + i, 4.6, .45, -2.5, -.03], ['fY' + i, 5, .8, -1.5, 1.5], ['haX' + i, 5, .35, -.9, .9]]),
  // Not part of the pose: hands sideways, ponytail in two axes.
  ['', 5, .35, -.35, .35], ['', 5, .35, -.35, .35], ['', 1.9, .24, -.2, 1.7], ['', 1.9, .24, -.9, .9]];
const M = MUSCLE.length, HAND = M - 4, TAIL = M - 2, K = Float64Array.from(MUSCLE, m => (m[1] * TAU) ** 2), C = Float64Array.from(MUSCLE, m => 2 * m[2] * m[1] * TAU), LO = Float64Array.from(MUSCLE, m => m[3]), HI = Float64Array.from(MUSCLE, m => m[4]);
export const LIMITS = Object.fromEntries(MUSCLE.filter(m => m[0]).map(m => [m[0], [m[3], m[4]]]));

// Body springs: lean of hips, back and head (two axes in the room each), crouch, back and head after a landing, chest turn, floor height, stagger.
const L1X = 0, L1Z = 1, L2X = 2, L2Z = 3, L3X = 4, L3Z = 5, DROP = 6, BACK = 7, NOD = 8, TURN = 9, FLOOR = 10, STX = 11, STZ = 12, B = 13;
const bk = [4.6, 4.6, 3.3, 3.3, 2.9, 2.9, 2.5, 3.2, 3, 3.6, 4, 1.7, 1.7].map(f => (f * TAU) ** 2), bc = [.62, .62, .5, .5, .55, .55, .52, .5, .6, .7, .85, .8, .8].map((z, i) => 2 * z * Math.sqrt(bk[i]));

const qHip = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), eu = new THREE.Euler(), m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), hp = new THREE.Vector3(), an = new THREE.Vector3(), u = new THREE.Vector3(), n = new THREE.Vector3(), kn = new THREE.Vector3();
const PLANT = 0, FREE = 1, PACE = 2, SKID = 3;                           // what a foot is doing: standing, swinging with the pose, taking its own step, sliding
const flat = () => 0;
const PUSH = u => u < .3 ? .74 + .26 * Math.sin(u / .3 * Math.PI / 2) : (1 - ease(.3, 1, u));

export class Physique {
  /** N: names of the pose numbers; count: how many; tall: size of the person; seed: makes idle movement differ. */
  constructor(N, count, tall, seed = 0) {
    this.N = N; this.tall = tall; this.raise = 0; this.seed = seed; this.idx = MUSCLE.map(m => m[0] ? N[m[0]] : -1); this.out = new Float32Array(count);
    this.x = new Float64Array(M); this.v = new Float64Array(M); this.t0 = new Float64Array(M); this.t1 = new Float64Array(M); this.b = new Float64Array(B); this.bv = new Float64Array(B);
    this.feet = [0, 1].map(i => ({ i, s: i ? -1 : 1, m: PLANT, x: 0, z: 0, age: 9, sy: 0, yaw: 0, a: 0, A: 0, tp: 0, r: 0, u: 0, D: 1, sx: 0, sz: 0, hold: 0, gap: 0, g: 0, y: 0, rest: 0, base: 0, ax: 0, az: 0, up: 0, bend: 0, px: 0, py: 0, pz: 0, pa: 0, clr: 0, thigh: new THREE.Quaternion(), shin: new THREE.Quaternion(), foot: new THREE.Quaternion() }));
    this.p = null; this.w = 0; this.legs = 0; this.time = seed; this.effort = 0; this.breath = seed; this.idle = 0; this.low = 0; this.cool = 0; this.brake = 0; this.lead = 0; this.push = 9; this.pushK = 0; this.taps = []; this.skids = false; this.dashed = 9; this.reel = 0; this.floor = flat; // feet that met the floor in this frame; whether braking began
  }

  reset(Q, p) {
    const { x, v, b, bv, idx } = this; v.fill(0); b.fill(0); bv.fill(0); this.p = p; this.lvx = this.vx = p.vx; this.lvz = this.vz = p.vz; this.yaw = p.yaw; b[TURN] = p.yaw;
    for (let i = 0; i < M; i++) x[i] = this.t0[i] = clamp(idx[i] < 0 ? 0 : Q[idx[i]], LO[i], HI[i]); x[TAIL] = this.t0[TAIL] = .1;
    this.grounded = p.ground; this.stun = p.stun; this.shield = p.shield; this.dash = p.dashT; this.brake = this.low = this.cool = this.reel = this.idle = 0; this.dashed = 9; this.keep(p);
    for (const f of this.feet) { this.want(f, Q, p, 0); this.aim(f, p, 0); f.x = f.wx; f.z = f.wz; f.a = f.tp = f.r = f.gap = f.hold = 0; f.yaw = p.yaw; f.age = 9; f.m = p.ground ? PLANT : FREE; f.g = f.base = this.floor(f.x, f.z); f.A = 0; f.y = f.g + J.ankle * this.tall; }
    b[FLOOR] = p.ground ? Math.min(this.feet[0].g, this.feet[1].g) : 0;
  }
  keep(p) { this.x0 = p.x; this.y0 = p.y; this.z0 = p.z; this.vy = p.vy; }
  /** The support under this person changes (from one stone to the next): all heights are counted from the new one, by d. */
  rebase(d) { for (const f of this.feet) for (const k of ['y', 'g', 'sy', 'rest', 'base']) f[k] += d; this.y0 += d; }
  /** A blow: the upper body whips along (dx, dz), hips and feet follow. */
  hit(dx, dz, k) { this.blow = { dx, dz, k, legs: false }; const v = this.bv, a = this.v; v[L1X] += dx * 4 * k; v[L1Z] += dz * 4 * k; v[L2X] += dx * 13 * k; v[L2Z] += dz * 13 * k; v[L3X] -= dx * 6 * k; v[L3Z] -= dz * 6 * k; v[STX] += dx * 3.4 * k; v[STZ] += dz * 3.4 * k; v[TURN] += (this.seed % 2 ? 7 : -7) * k; for (let i = 0; i < 2; i++) { a[16 + 7 * i + 3] += 6 * k; a[16 + 7 * i + 4] += 5 * k; } this.reel = .3; this.rx = dx * k; this.rz = dz * k; this.effort = Math.min(1, this.effort + .3 * k); }

  /** Q: the blended pose. st: the state it comes from. Returns the pose to show; call legsTo() after the bones have it. */
  step(Q, p, dt, st, av, floor) {
    const { N, out, x, v, t0, t1, b, bv, idx, feet } = this; this.floor = floor || flat; this.raise = av.root.position.y - p.y; // however high the person stands in its group
    const jump = this.p === p ? Math.hypot(p.x - this.x0, p.z - this.z0) : 99; if (jump > 1.2 + 45 * dt || !Number.isFinite(b[0] + x[0])) this.reset(Q, p); else if (!(dt > 0)) return out;
    const play = st !== 'dance' && st !== 'dead', sp = Math.hypot(p.vx, p.vz), tall = this.tall, on = p.ground && !(p.dashT > 0);
    this.w = clamp(this.w + (play ? dt : -dt) / .18, 0, 1); this.legs = clamp(this.legs + (st === 'dead' ? -dt : dt) / .15, 0, 1); if (jump > 90) { this.w = play ? 1 : 0; this.legs = st === 'dead' ? 0 : 1; }
    this.time += dt; this.cool -= dt; if (p.ground) this.reel -= dt; this.dashed = p.dashT > 0 ? 0 : this.dashed + dt;

    // ---- what just happened ----
    const touch = p.ground && !this.grounded, off = !p.ground && this.grounded, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
    if (touch) { // speed at the moment of contact, from the height that was left: the same at every frame rate
      const hard = Math.sqrt(Math.max(0, this.vy * this.vy + 2 * G * this.y0)), run = ease(2, 8, sp); bv[DROP] += Math.min(15, hard * (.35 + .65 * Math.min(1.1, hard / 12.6))) * mix(1, .55, run);
      if (sp > 3 && this.reel < 0) av.run = (.04 - this.lead * .5) * TAU; // the leg that lands carries on as the standing leg
    }
    this.push += dt; if (off && p.vy > 6 && !(p.stun > 0) && play) { this.push = clamp((12.6 - p.vy) / G, 0, dt); this.pushK = mix(1, .62, ease(2, 7, sp)); }
    if (off) { this.lead = av.lead ? 1 : 0; bv[DROP] = Math.min(bv[DROP], -1.4); this.effort = Math.min(1, this.effort + .1); }
    this.blow = null; if (p.stun > this.stun + .05) { const dx = p.vx - this.vx, dz = p.vz - this.vz, m = Math.hypot(dx, dz); if (m > 6) this.hit(dx / m, dz / m, 1); else this.hit(-sn, -cs, .85); this.blow.legs = true; }
    else if (this.shield && !p.shield) this.hit(-sn, -cs, .55);
    if (p.dashT > 0 && !(this.dash > 0)) { this.lead = av.lead ? 1 : 0; this.effort = Math.min(1, this.effort + .15); }
    this.effort += ((on && sp > 3 ? 1 : 0) - this.effort) * (1 - Math.exp(-dt / (sp > 3 ? 5 : 3.5)));

    // ---- springs ----
    let yaw = this.yaw + Math.atan2(Math.sin(p.yaw - this.yaw), Math.cos(p.yaw - this.yaw)); const yaw0 = this.yaw, r = ease(.6, 9, sp), k0 = Math.max(1, Math.ceil(dt / STEP - 1e-6)), h = dt / k0, vx0 = this.vx, vz0 = this.vz;
    for (let i = 0; i < M; i++) t1[i] = idx[i] < 0 ? 0 : Q[idx[i]];
    t1[TAIL] = .10 + r * .5 + Math.sin(av.run * 2) * .14 * r - out[N.hipX] * .5 + (p.ground ? 0 : clamp(-p.vy * .06, -.3, .9)); t1[TAIL + 1] = Math.sin(av.run) * .18 * r;
    const sup = !on || st === 'dead' ? 0 : !play ? Math.min(feet[0].g, feet[1].g) : feet[0].m && feet[1].m ? b[FLOOR] : feet[0].m ? feet[1].base : feet[1].m ? feet[0].base : Math.min(feet[0].base, feet[1].base) + .2 * Math.abs(feet[0].base - feet[1].base);
    for (let j = 1; j <= k0; j++) {
      const q = j / k0, vx = mix(vx0, p.vx, q), vz = mix(vz0, p.vz, q); this.lvx += (vx - this.lvx) * LAG * h; this.lvz += (vz - this.lvz) * LAG * h;
      const ax = (vx - this.lvx) * LAG, az = (vz - this.lvz) * LAG, a = Math.hypot(ax, az), lean = a > 1e-3 ? .47 * Math.tanh(a / G * .9) / a : 0, ty = mix(yaw0, yaw, q);
      this.pull(h, L1X, ax * lean); this.pull(h, L1Z, az * lean); this.pull(h, L2X, b[L1X]); this.pull(h, L2Z, b[L1Z]); this.pull(h, L3X, b[L2X]); this.pull(h, L3Z, b[L2Z]); this.pull(h, DROP, .13 * this.brake); this.pull(h, BACK, b[DROP]); this.pull(h, NOD, b[BACK]); this.pull(h, TURN, ty); this.pull(h, FLOOR, sup); this.pull(h, STX, 0); this.pull(h, STZ, 0);
      // Arms, hands and hair are left behind by the shoulders and overtake them when these stop.
      const cut = a > 45 ? 45 / a : 1, sy = Math.sin(ty), cy = Math.cos(ty), fw = (ax * sy + az * cy) * cut, sd = (ax * cy - az * sy) * cut;
      for (let i = 0; i < M; i++) { v[i] += ((mix(t0[i], t1[i], q) - x[i]) * K[i] - v[i] * C[i]) * h; }
      for (let i = 0; i < 2; i++) { const c = 16 + 7 * i, s = i ? -1 : 1; v[c + 1] += fw * 1.5 * h; v[c + 3] -= s * sd * 1.3 * h; v[c + 4] += fw * 1.1 * h; v[c + 6] += (fw * 1.6 - bv[DROP] * 5) * h; v[HAND + i] -= sd * 1.6 * h; }
      v[TAIL] += (fw * 1.7 + bv[DROP] * 3) * h; v[TAIL + 1] -= sd * 1.7 * h;
      for (let i = 0; i < M; i++) { x[i] += v[i] * h; if (x[i] < LO[i]) { x[i] = LO[i]; if (v[i] < 0) v[i] *= -.1; } else if (x[i] > HI[i]) { x[i] = HI[i]; if (v[i] > 0) v[i] *= -.1; } }
    }
    t0.set(t1); if (yaw > 9 || yaw < -9) { const c = TAU * Math.round(yaw / TAU); yaw -= c; b[TURN] -= c; }
    this.yaw = yaw; this.vx = p.vx; this.vz = p.vz; this.dash = p.dashT; this.stun = p.stun; this.shield = p.shield;

    // ---- put it together: hips lead, the back follows, the head stays level ----
    out.set(Q); for (let i = 0; i < HAND; i++) out[idx[i]] = x[i];
    let f1 = b[L1X] * sn + b[L1Z] * cs, f2 = b[L2X] * sn + b[L2Z] * cs, f3 = b[L3X] * sn + b[L3Z] * cs; const back = f1 < 0 ? .72 : 1; if (f1 < 0) f1 *= .8; if (f2 < 0) f2 *= .45; if (f3 < 0) f3 *= .45; // braking is done with the legs more than with the back
    const s1 = b[L1X] * cs - b[L1Z] * sn, s2 = b[L2X] * cs - b[L2Z] * sn, s3 = b[L3X] * cs - b[L3Z] * sn, tw = soft(b[TURN] - yaw, .62), d = b[DROP] < 0 ? Math.max(-.06, b[DROP]) : soft(b[DROP], .62), bend = clamp(b[BACK], -.12, .6), nod = clamp(b[NOD], -.12, .6);
    this.idle += ((on && sp < .5 && !(p.stun > 0) ? 1 : 0) - this.idle) * (1 - Math.exp(-dt * 3)); this.breath = (this.breath + dt * mix(1.6, 6.2, this.effort)) % (TAU * 8);
    const t = this.time, id = this.idle, w1 = (Math.sin(t * .61) + .5 * Math.sin(t * 1.37 + 1)) * .67 * id, w2 = (Math.sin(t * .83 + 2) + .6 * Math.sin(t * 2.1)) * .6 * id, br = Math.sin(this.breath) * mix(.010, .040, this.effort) * mix(.35, 1, id);
    const sgx = b[STX] * cs - b[STZ] * sn, sgz = b[STX] * sn + b[STZ] * cs;
    out[N.x] += s1 * .60 + .070 * w1 + soft(sgx, .2); out[N.z] += f1 * .60 * back - bend * .32 + .016 * w2 + soft(sgz, .2); out[N.y] += br * .1 - d;
    out[N.hipX] += f1 * .5 * back + bend * .5; out[N.hipZ] += -s1 * .5 - .050 * w1; out[N.spX] += f2 * .40 + bend * .5 - br * .3; out[N.spZ] += -s2 * .36 + .045 * w1; out[N.chX] += f2 * .34 + bend * .3 - br; out[N.chZ] += -s2 * .30 + .012 * w1;
    out[N.spY] += tw * .42; out[N.chY] += tw * .58; out[N.hdY] += tw * .12;
    out[N.nkX] += -(f1 * .2 + f3 * .34) - nod * .5; out[N.hdX] += -(f1 * .28 + f3 * .38) - nod * .72 + br * .9; out[N.hdZ] += s1 * .42 + s3 * .5 + .02 * w2;
    for (let i = 0; i < 2; i++) { out[N.uZ0 + i] += bend * 1.1 + br * .5; out[N.uX0 + i] += -bend * .55 - f2 * .25; out[N.fX0 + i] += -bend * .55; out[N.cl0 + i] += br * .9 + bend * .12; }
    { const over = out[N.hipX] + out[N.spX] + out[N.chX] - 1.12; if (over > 0) { out[N.spX] -= over * .5; out[N.chX] -= over * .5; } }
    for (let i = 0; i < HAND; i++) { const k = idx[i]; out[k] = clamp(out[k], LO[i], HI[i]); }
    // Push-off: the game lifts the body at full speed at once; the picture first sinks into the knees and then catches up, with the feet still on the floor.
    if (this.push < .13) { const u = this.push / .13, k = this.pushK * PUSH(u), l = this.pushK * Math.sin(Math.PI * Math.sqrt(u)); out[N.y] -= k * .37; out[N.hipX] += l * .28; out[N.spX] += l * .14; out[N.hdX] -= l * .30; }
    out[N.y] += b[FLOOR] / tall;
    if (this.w < 1) { const w = this.w * this.w * (3 - 2 * this.w); for (let i = 0; i < out.length; i++) out[i] = mix(Q[i] + (i === N.y ? b[FLOOR] / tall : 0), out[i], w); }

    // ---- feet ----
    const lm = Math.hypot(this.lvx, this.lvz), dot = lm > .01 ? (p.vx * this.lvx + p.vz * this.lvz) / lm : 0, reel = on && p.stun > 0 && play, was = this.brake;
    this.brake = on && play && dot > 0 && !reel ? ease(1.2, 2.4, lm - dot) * ease(9.4, 7.6, sp) : 0; if (this.brake > .5 && was <= .5) this.lead = feet[0].m === feet[1].m ? (feet[0].x - feet[1].x) * sn + (feet[0].z - feet[1].z) * cs > 0 ? 0 : 1 : feet[0].m ? 0 : 1;
    this.taps.length = 0; this.skids = this.brake > .5 && was <= .5 && sp > 4;
    const skid = this.brake > .3 && this.dashed < .3 && sp > 1.5, left = !p.ground ? (p.vy + Math.sqrt(p.vy * p.vy + 2 * G * p.y)) / G : 0, reach = p.ground ? 0 : p.vy < 0 && !(p.dashT > 0) ? ease(.13, .015, left) : 0;
    for (const f of feet) {
      const held = f.m === PLANT;
      this.want(f, Q, p, reel ? 1 : this.brake, skid, touch ? 1 : reach, sp); this.aim(f, p, reel ? .09 : .071 * this.brake); const o = feet[1 - f.i], down = f.clr < .02 || f.hold > 0 || this.brake > .5 || reel; f.hold -= dt;
      if (!play) { if (f.m !== FREE) this.lift(f, p); }
      else if (!on) { if (f.m !== FREE && !(f.m === PLANT && this.push < .055 && (this.pushK > .9 || f.i !== av.lead))) this.lift(f, p); }
      else if (touch) { if (sp <= 3 || f.i === this.lead || this.reel > 0) { f.m = PLANT; f.hold = .11; f.gap = 1; f.x = f.wx; f.z = f.wz; } }
      else if (skid) { if (f.m !== SKID) this.lift(f, p, SKID); }
      else if (f.m === SKID) { f.m = PLANT; f.gap = 1; }
      if (f.m === PLANT) {
        const e = Math.hypot(f.x - f.wx, f.z - f.wz), lim = reel ? .28 : this.brake > .5 ? .34 : sp < 2 ? .13 : .75;
        if (on && !touch) { if (!down) this.lift(f, p); else if (e > lim && f.hold <= 0 && (o.m === PLANT && this.cool <= 0 || e > lim * 2.6)) { f.m = PACE; f.u = 0; f.D = sp > 1.5 ? .12 : .23; f.sx = f.x; f.sz = f.z; } }
      } else if (f.m === PACE) {
        f.u += dt / f.D; if (f.clr > .06 && this.brake < .5 && !reel) this.lift(f, p); else if (f.u >= 1) { f.m = PLANT; f.x = f.wx; f.z = f.wz; f.gap = 1; this.cool = .09; } else { const k = ease(0, 1, f.u); f.x = mix(f.sx, f.wx, k); f.z = mix(f.sz, f.wz, k); }
      }
      if (f.m === FREE || f.m === SKID) {
        f.age += dt; const k = this.swing(f, p); f.x = mix(f.sx, f.wx, k); f.z = mix(f.sz, f.wz, k); if (on && play && f.m === FREE && down) { f.m = PLANT; f.gap = 1; }
      }
      if (f.m !== PLANT) f.off = (f.off || 0) + dt; else { if (!held && play && f.off > .1) this.taps.push(f); f.off = 0; }
      this.set(f, p, dt, on, sp);
    }
    this.solve(p, dt); this.grounded = p.ground; this.keep(p); return out;
  }

  pull(h, i, to) { const v = this.bv, b = this.b; v[i] += ((to - b[i]) * bk[i] - v[i] * bc[i]) * h; b[i] += v[i] * h; }
  /** The foot lets go: it starts from where it stands in the room and swings over into the pose. */
  lift(f, p, m = FREE) { f.m = m; f.age = 0; f.sx = f.x; f.sz = f.z; f.sy = f.y - (UP * Math.cos(f.A) + BALL * Math.sin(f.A)) * this.tall; }
  /** Where the pose wants foot i, in the body's own space: ball of the foot (px, py, pz), toe angle pa, clearance clr. */
  want(f, Q, p, stay, skid = false, reach = 0, sp = 0) {
    const N = this.N, i = f.i, s = f.s, t = -Q[N.tX0 + i] - Q[N.hipX], a = t - Q[N.sX0 + i], yd = T * Math.cos(t) + S * Math.cos(a); let pa = Q[N.aX0 + i] - t + Q[N.sX0 + i];
    const ay = HIP + Q[N.y] - yd, ca = Math.cos(pa), sa = Math.sin(pa); let x = Q[N.x] + s * J.hipX + Math.tan(clamp(Q[N.tZ0 + i] + Q[N.hipZ], -.7, .7)) * Math.max(.3, yd), y = ay - UP * ca - BALL * sa, z = Q[N.z] + T * Math.sin(t) + S * Math.sin(a) + BALL * ca - UP * sa;
    if (p.ground && sp > 3) x = mix(x, s * Math.min(.165, s * x), ease(3, 8, sp));       // runners set their feet close to one line
    f.clr = pa >= 0 ? y - PIV : ay - J.ankle * ca + .10 * sa;
    if (stay > 0) { const lead = i === this.lead; x = mix(x, s * .22, stay); z = mix(z, BALL + (skid ? lead ? .50 : -.12 : lead ? .24 : -.17), stay); y = mix(y, PIV, stay); pa = mix(pa, skid && lead ? -.12 : 0, stay); f.clr *= 1 - stay; }
    if (reach > 0) { // legs reach for the floor just before landing
      const run = ease(2, 5, sp), lead = i === this.lead, k = lead ? reach : reach * (1 - run); x = mix(x, s * mix(.23, .16, run), k); z = mix(z, BALL + mix(lead ? .07 : -.05, .36, run), k); y = mix(y, PIV, k); pa = mix(pa, .10, k);
    }
    if (this.reel > 0 && i !== this.lead) { const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), k = .34 * (p.ground ? 1 : reach); x += (this.rx * cs - this.rz * sn) * k; z += (this.rx * sn + this.rz * cs) * k; }
    f.px = x; f.py = y; f.pz = z; f.pa = pa;
  }
  /** The same place in the room, seen `ahead` seconds further on. */
  aim(f, p, ahead) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = this.tall; f.wx = p.x + p.vx * ahead + (f.px * c + f.pz * s) * k; f.wz = p.z + p.vz * ahead + (f.pz * c - f.px * s) * k; }

  /** Turns the sole to the tiles below it and finds its height. */
  set(f, p, dt, on, sp) {
    const k = this.tall, down = f.m === PLANT || f.m === SKID; let dy = p.yaw + f.s * .10 * (1 - ease(1, 5, sp)) - f.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); f.yaw += down ? dy - clamp(dy, -.6, .6) : dy * (1 - Math.exp(-dt * 24));
    if (Math.abs(f.yaw) > 9) f.yaw -= TAU * Math.round(f.yaw / TAU); { const e = Math.atan2(Math.sin(p.yaw - f.yaw), Math.cos(p.yaw - f.yaw)); f.yaw += e - clamp(e, -.75, .75); }
    const pace = f.m === PACE ? Math.sin(Math.PI * f.u) : 0, to = f.m === PACE ? .45 * pace * (1 - f.u) : f.pa; f.a += (to - f.a) * (1 - Math.exp(-dt * (down ? 55 : 60)));
    const s = Math.sin(f.yaw), c = Math.cos(f.yaw), F = this.floor, hb = F(f.x, f.z), hh = F(f.x - s * .30 * k, f.z - c * .30 * k), hl = F(f.x + c * .07, f.z - s * .07), hr = F(f.x - c * .07, f.z + s * .07), lie = clamp(1 - Math.abs(f.a) * 2.2, 0, 1) * (down ? 1 : .5), e = 1 - Math.exp(-dt * 32);
    f.tp += (clamp(Math.atan2(hh - hb, .30 * k), -.42, .42) * lie - f.tp) * e; f.r += (clamp(Math.atan2(hr - hl, .14), -.22, .22) * -lie - f.r) * e; f.A = f.a + f.tp; f.up = pace * (.06 + .13 * Math.min(1, Math.hypot(f.wx - f.sx, f.wz - f.sz)));
    f.g += (hb - f.g) * (1 - Math.exp(-dt * 45)); this.sole(f); f.base = f.rest - SKIN - (PIV + UP * Math.cos(f.A) + BALL * Math.sin(Math.max(0, f.A))) * k; // how high this foot really stands
    if (down) { if (f.gap === 1) f.gap = Math.max(0, f.y - f.rest); f.gap *= Math.exp(-dt * 60); f.y = f.rest + f.gap; f.g = hb; }
    else this.hang(f, p);
  }
  /** Height of a foot in the air: as posed above the tiles while running, as posed under the body in a jump. */
  hang(f, p) { const k = this.tall, y = p.y + (p.ground ? f.g : 0) + (f.m === PACE ? PIV + f.up : f.py) * k; f.y = Math.max(f.rest, (f.m === FREE ? mix(f.sy, y, this.swing(f, p)) : y) + (UP * Math.cos(f.A) + BALL * Math.sin(f.A)) * k); }
  swing(f, p) { return ease(0, p.ground ? .11 : .09, f.age); }
  /** Lowest height of the ankle at which no part of the sole is inside a tile. */
  sole(f) {
    const k = this.tall, s = Math.sin(f.yaw), c = Math.cos(f.yaw), ca = Math.cos(f.A), sa = Math.sin(f.A), sr = Math.sin(f.r), back = (BALL * ca - UP * sa) * k; let top = -9; const mx = f.x - s * back, mz = f.z - c * back, side = J.ankle * sr * k; f.ax = mx - c * side; f.az = mz + s * side; // tilting sideways turns about the sole, not the ankle
    for (let i = 0; i < 7; i++) { const o = SOLE[i], y = o[2] + o[1] * sr, z = (y * sa + o[0] * ca) * k; top = Math.max(top, this.floor(mx + s * z + c * o[1] * k, mz + c * z - s * o[1] * k) - (y * ca - o[0] * sa) * k); }
    f.rest = top + SKIN;
  }

  /** Two-bone legs from the moving hips to the feet. Out of reach: first the heel rises, then the hips sink. */
  solve(p, dt) {
    const { N, out, feet, tall } = this, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw); qHip.setFromEuler(eu.set(out[N.hipX], out[N.hipY], out[N.hipZ], 'XYZ')); X.set(1, 0, 0).applyQuaternion(qHip); Y.set(0, 1, 0).applyQuaternion(qHip); let need = 0;
    const hx = out[N.x] - .02 * Y.x, hy = J.hips + out[N.y] - .02 * Y.y, hz = out[N.z] - .02 * Y.z, y0 = p.y + this.raise;
    for (const f of feet) {
      const s = f.s * J.hipX, down = f.m === PLANT || f.m === SKID; f.hx = hx + X.x * s; f.hy = hy + X.y * s; f.hz = hz + X.z * s;
      for (let j = 0; j < 5; j++) {
        const rx = f.ax - p.x, rz = f.az - p.z; f.bx = (rx * cs - rz * sn) / tall; f.bz = (rx * sn + rz * cs) / tall; f.by = (f.y - y0) / tall; if (j === 4) break;
        const dx = f.hx - f.bx, dz = f.hz - f.bz, dy = f.hy - f.by, flat = Math.hypot(dx, dz), D = Math.hypot(flat, dy), e = f.yaw - p.yaw, tilt = Math.atan2(dx * Math.sin(e) + dz * Math.cos(e), dy) + Math.acos(clamp((S * S + D * D - T * T) / (2 * S * D), -1, 1)) - f.A; f.bend = -tilt; // how far the shin leans over the toes
        const far = down ? D - REACH : 0, over = Math.max(0, tilt - .72); if (far <= 0 && over < .01 || f.A > 1.25) break; f.A = Math.min(1.3, f.A + Math.max(far > 0 ? far * 2.2 + .02 : 0, over * .6)); if (down && f.a < f.A - f.tp) f.a = f.A - f.tp; this.sole(f); if (down) f.y = f.rest + f.gap; else this.hang(f, p);
      }
      if (down) { // a foot that is left too far behind lets go instead of dragging
        const l = Math.hypot(f.hx - f.bx, f.hz - f.bz), over = l > REACH ? 9 : f.hy - f.by - Math.sqrt(REACH * REACH - l * l); if (over > .10 || f.bend > 1.05) this.lift(f, p); else need = Math.max(need, over);
      }
    }
    this.low = Math.max(need, this.low * Math.exp(-dt * 13)); out[N.y] -= this.low;
    for (const f of feet) {
      f.hy -= this.low; an.set(f.bx, f.by, f.bz); hp.set(f.hx, f.hy, f.hz); u.subVectors(an, hp); const l = u.length() || 1e-6, D = clamp(l, FOLD, REACH + .003); u.multiplyScalar(1 / l); f.D0 = l;
      const e = f.yaw - p.yaw, half = Math.atan2(Math.sin(e), Math.cos(e)) * .6 + f.s * .05; X.set(Math.cos(half), 0, -Math.sin(half)); X.addScaledVector(u, -X.dot(u)).normalize(); n.crossVectors(u, X); an.copy(hp).addScaledVector(u, D);
      const c = clamp((T * T + D * D - S * S) / (2 * T * D), -1, 1); kn.copy(hp).addScaledVector(u, T * c).addScaledVector(n, T * Math.sqrt(1 - c * c));
      Y.subVectors(hp, kn).normalize(); Z.crossVectors(X, Y); qa.setFromRotationMatrix(m4.makeBasis(X, Y, Z)); f.thigh.copy(qHip).invert().multiply(qa); // hips to thigh
      Y.subVectors(kn, an).normalize(); Z.crossVectors(X, Y); qb.setFromRotationMatrix(m4.makeBasis(X, Y, Z)); f.shin.copy(qa).invert().multiply(qb);
      let A = f.A; if (f.m === FREE) A = clamp(A, Math.atan2(Y.z, Y.y) - .75, Math.atan2(Y.z, Y.y) + 1.05); f.foot.copy(qb).invert().multiply(qc.setFromEuler(eu.set(A, e, f.r, 'YXZ')));
    }
  }

  /** After the pose is on the bones: exact legs, loose hands, ponytail. */
  legsTo(b) {
    const k = this.legs * this.legs * (3 - 2 * this.legs), w = this.w, x = this.x; if (k > 0) for (const f of this.feet) { const i = f.i; (i ? b.thigh1 : b.thigh0).quaternion.slerp(f.thigh, k); (i ? b.shin1 : b.shin0).quaternion.slerp(f.shin, k); (i ? b.foot1 : b.foot0).quaternion.slerp(f.foot, k); }
    if (w > 0) { b.hand0.rotation.z += x[HAND] * w; b.hand1.rotation.z += x[HAND + 1] * w; b.tail.rotation.set(mix(b.tail.rotation.x, x[TAIL], w), 0, mix(b.tail.rotation.z, x[TAIL + 1], w)); }
  }
}
