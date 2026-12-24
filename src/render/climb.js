// Between two floors: out over the stones in the water, up the stairs, and in again one floor higher.
// The runners follow a list of steps (run, hop, stand, vault, wall, stairs, roll). Their legs, arms and weight come from the same
// code as in the game; this file moves them, turns them, films them and judges the three timed presses.
import * as THREE from 'three';
import { OUT, IN, QUAY, STEP_IN, PILLAR, SLAB, WATER, rampAt, stairAt, upAt, upRamp } from './route.js';

const G = 36, TAU = Math.PI * 2, HIGH = 1.35, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** A press counts from this long before the take-off until this long after it (seconds of the film, which runs slower just then). */
export const EARLY = .24, LATE = .08, SHOWN = .46;
const STUNTS = ['front', 'side', 'twist', 'back'];
export const NAMES = { front: 'Front flip', side: 'Aerial', twist: 'Full twist', back: 'Back flip', vault: 'Kong vault', wall: 'Wall run' };
const top = ([x, z, y]) => V(x, y, z);

/** The way out for a runner who starts at (x, z). wall: over the broken wall instead of the last stone. */
export function wayOut(x, z, wall) {
  const [a, b, c, d] = OUT.map(top), quay = V(wall ? .1 : 0, QUAY[2], QUAY[1] - .35), kerb = V(clamp(x * .25, -1.6, 1.2), .08, 13.62), far = Math.hypot(kerb.x - x, kerb.z - z);
  return [
    { do: 'run', from: V(x, 0, z), to: kerb, time: .28 + far / 8.6 },
    { do: 'hop', to: a, time: .40 }, { do: 'stand', time: .10 },
    { do: 'hop', to: b, time: .56, cue: 1 }, { do: 'stand', time: .13 },
    { do: 'vault', to: c, time: .60, cue: 2 }, { do: 'stand', time: .12 },
    ...(wall ? [{ do: 'hop', to: V(SLAB.x, 1.25, 22.55), time: .30, onWall: true }, { do: 'wall', to: V(SLAB.x, 1.45, 24.55), time: .34 }, { do: 'hop', to: quay, time: .52, cue: 3, offWall: true }]
      : [{ do: 'hop', to: d, time: .40 }, { do: 'stand', time: .11 }, { do: 'hop', to: quay, time: .54, cue: 3 }]),
    { do: 'stand', time: .10 }, { do: 'run', to: V(0, 0, 27.0), time: .16 }, { do: 'stairs', to: V(0, 0, 30.9), time: .74 }];
}
/** The way in, up through the low arch and over to the tiles, ending where the round starts. */
export function wayIn(x, z) {
  const [a, b, c, d] = IN.map(top), slab = V(STEP_IN[0], STEP_IN[2], STEP_IN[1] - .45), down = V(mix(-4.2, x, .25), 0, 11.6);
  return [{ do: 'up', from: V(STEP_IN[0], 0, 29.6), to: V(STEP_IN[0], 0, 27.0), time: .62 }, { do: 'run', to: slab, time: .22 },
    { do: 'hop', to: a, time: .38 }, { do: 'stand', time: .09 }, { do: 'hop', to: b, time: .38 }, { do: 'stand', time: .09 }, { do: 'hop', to: c, time: .38 }, { do: 'stand', time: .09 }, { do: 'hop', to: d, time: .37 }, { do: 'stand', time: .12 },
    { do: 'hop', to: down, time: .62, stunt: 'front', big: true }, { do: 'roll', to: V(mix(down.x, x, .5), 0, 9.0), time: .46 }, { do: 'run', to: V(x, 0, z), time: .52, stop: true }];
}

/** One person on the way. Works without graphics; p gets the numbers a player has (position over the present support, speed, ground). */
export class Runner {
  constructor(steps, wait = 0) { this.steps = steps; for (const s of steps) s.late = 0; this.i = 0; this.t = -wait; this.pos = (steps[0].from || V()).clone(); this.at = this.pos.clone(); this.base = steps[0].do === 'up' ? upRamp(this.pos.z) : 0; this.p = { x: this.pos.x, y: 0, z: this.pos.z, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, stun: 0, dashT: 0, inv: 0, shield: false }; this.rot = V(); this.mid = HIGH; this.tuck = 0; this.style = 0; this.good = 0; this.events = []; this.pressed = null; this.judged = false; this.done = false; this.go = V(0, 0, 1); this.act = null; this.shift = 0; this.p.yaw = steps[0].do === 'up' ? Math.PI : 0; }
  get step() { return this.steps[this.i]; }
  say(type, data = {}) { this.events.push({ type, x: this.at.x, y: this.at.y, z: this.at.z, ...data }); }
  /** Seconds until the next timed take-off, or null. */
  cue() { let s = -this.t; for (let k = this.i; k < Math.min(this.steps.length, this.i + 4); k++) { const q = this.steps[k]; if (q.cue && !q.asked) return { in: k === this.i ? -this.t : s, n: q.cue, step: q }; s += q.time; } return null; }
  press() { const c = this.cue(); if (!c || c.in > SHOWN) return; c.step.asked = true; c.step.good = c.in <= EARLY && c.in >= -LATE; this.say(c.step.good ? 'nice' : 'early', { n: c.n }); if (c.step.good) { this.good++; if (this.step === c.step) this.dress(c.step); } }
  /** The stunt for a hop that was pressed in time. */
  dress(s) { if (s.stunt) return; s.stunt = s.do === 'vault' ? 'front' : s.offWall ? 'back' : STUNTS[(Math.random() * 3) | 0]; s.late = Math.max(0, this.t); this.say('stunt', { name: s.stunt }); }
  begin() {
    const s = this.step, p = this.p; s.a = this.at.clone(); s.to = s.to || s.a.clone(); s.yaw0 = p.yaw;
    if (s.do === 'hop' || s.do === 'vault') {
      if (s.cue && s.good) this.dress(s); if (s.cue && s.asked && !s.good) s.bad = true; if (s.do === 'vault' && !s.stunt) s.hands = true;
      const h = s.do === 'vault' ? 1.25 : 0; s.vy = (s.to.y - s.a.y) / s.time + G * s.time / 2; if (h) { const need = Math.sqrt(2 * G * h); if (s.vy < need) { s.vy = need; } }
      s.g = 2 * (s.vy * s.time - (s.to.y - s.a.y)) / s.time ** 2; const nb = s.onWall ? s.a.y : s.to.y; this.shift += this.base - nb; this.base = nb; p.ground = false; this.say('off', { k: s.time });
    } else { p.ground = true; p.vy = 0; }
  }
  /** Moves dt seconds on. floor(x, z) = height of the tiles. */
  update(dt) {
    if (this.done) return; const p = this.p; this.shift = 0;
    if (this.t < 0) { this.t += dt; if (this.t < 0) { p.vx = p.vz = 0; return; } dt = this.t; this.t = 0; }
    if (!this.step.a) this.begin(); this.t += dt;
    while (this.t >= this.step.time) {
      const s = this.step; this.t -= s.time; this.finish(s); if (++this.i >= this.steps.length) { this.i--; this.t = s.time; this.done = true; p.vx = p.vz = 0; return; } this.begin();
    }
    const s = this.step, u = this.t / s.time, a = s.a, b = s.to; this.act = null; this.rot.set(0, 0, 0); this.tuck = 0; this.mid = HIGH; const old = this.at.clone(); let dir = null;
    if (s.do === 'run' || s.do === 'stairs' || s.do === 'up') {
      const first = this.i === 0 && s.do === 'run', k = first ? (u < .3 ? u * u / .6 / .85 : (u - .15) / .85) : s.stop ? 1 - (1 - u) ** 1.7 : u; this.at.lerpVectors(a, b, k); if (s.do === 'stairs') this.at.y = rampAt(this.at.z); else if (s.do === 'up') this.at.y = upRamp(this.at.z); this.base = s.do === 'run' ? mix(a.y, b.y, k > .97 ? 1 : 0) : this.at.y; if (s.do === 'run') this.at.y = this.base; p.y = 0;
    } else if (s.do === 'stand') { this.at.copy(a); const run = s.stumble ? 0 : Math.min(.22, s.time * 1.6); this.at.x += this.go.x * run * u; this.at.z += this.go.z * run * u; p.y = 0; if (s.stumble) { const k = Math.sin(Math.min(1, u * 1.15) * Math.PI); this.rot.set(.10 * k, 0, .24 * k * Math.sin(this.t * 9) * s.side); this.act = flail; } }
    else if (s.do === 'wall') { this.at.lerpVectors(a, b, u); this.at.y += .22 * Math.sin(u * Math.PI); this.base = this.at.y; p.y = 0; this.rot.z = 1.0; this.mid = 0; }
    else if (s.do === 'roll') { this.at.lerpVectors(a, b, u); p.y = .02; this.rot.x = TAU * (u < 1 ? ease(-.12, 1.02, u) : 1); this.mid = .60; this.tuck = Math.max(0, Math.sin(Math.PI * clamp(u * 1.02, 0, 1))) ** .4; this.act = ball; }
    else { // in the air
      this.at.lerpVectors(a, b, u); this.at.y = a.y + s.vy * this.t - s.g * this.t * this.t / 2; p.y = this.at.y - this.base; p.vy = s.vy - s.g * this.t;
      if (s.onWall) { this.rot.z = 1.0 * ease(.35, 1, u); this.mid = 0; } if (s.offWall && !s.stunt) { this.rot.z = 1.0 * (1 - ease(0, .4, u)); this.mid = 0; }
      if (s.offWall && s.stunt) this.mid = HIGH * ease(0, .45, u); if (s.hands) this.act = (P, N, w) => vault(P, N, u); if (s.bad) { this.act = flail; this.rot.x = .16 * Math.sin(u * Math.PI); }
      if (s.stunt) { const w = clamp((this.t - s.late) / (s.time * .94 - s.late), 0, 1), k = 1 - (1 - w) ** 1.45; const open = Math.max(0, Math.sin(Math.PI * w));
        if (s.stunt === 'front') { this.rot.x = TAU * k; this.tuck = open ** .7; } else if (s.stunt === 'back') { this.rot.x = -TAU * k; this.rot.z = s.offWall ? 1.0 * (1 - ease(0, .5, w)) : 0; this.tuck = open ** .7; }
        else if (s.stunt === 'twist') { this.rot.y = TAU * k; this.act = pencil; this.w = open; } else { this.rot.z = -TAU * k; this.act = star; this.w = open; } }
    }
    const dx = this.at.x - old.x, dz = this.at.z - old.z; if (dt > 1e-6) { p.vx = dx / dt; p.vz = dz / dt; const v = Math.hypot(p.vx, p.vz); if (v > 11) { p.vx *= 11 / v; p.vz *= 11 / v; } if (v > .5) { this.go = V(p.vx, 0, p.vz).normalize(); dir = Math.atan2(p.vx, p.vz); } }
    if (s.do === 'wall' || s.onWall || s.offWall && u < .3) dir = 0; if (s.stop && u > .72) dir = Math.PI; if (dir !== null) p.yaw += wrap(dir - p.yaw) * (1 - Math.exp(-dt * 11)); p.x = this.at.x; p.z = this.at.z;
  }
  finish(s) {
    this.at.copy(s.to); if (s.do === 'stairs') this.at.y = rampAt(s.to.z); if (s.do === 'up') this.at.y = upRamp(s.to.z); if (s.do === 'stand') { const run = s.stumble ? 0 : Math.min(.22, s.time * 1.6); this.at.copy(s.a).addScaledVector(this.go, run); } const p = this.p;
    if (s.do === 'hop' || s.do === 'vault') { this.base = s.to.y; p.y = 0; p.ground = true; const tiles = s.to.z < 13; this.say('land', { hard: s.vy, tiles, wall: s.onWall, stunt: s.stunt }); if (s.bad) { const n = this.steps[this.i + 1]; if (n && n.do === 'stand') { n.time = .62; n.stumble = true; n.side = Math.random() < .5 ? -1 : 1; this.say('splash', { y: WATER }); } } }
  }
  /** Height of the floor under the feet, seen from the present support. */
  floor(tile) { const s = this.step, b = this.base; if (s.do === 'stairs') return (x, z) => stairAt(z) - b; if (s.do === 'up') return (x, z) => upAt(z) - b; if (s.do === 'run' && this.at.z < 13.2) return (x, z) => z < 13 ? tile(x, z) - b : .08 - b; return () => 0; }
}
// Movements on top of the leap: P = the pose, N = the names of its numbers, w = how strongly.
const flail = (P, N, w, t) => { P[N.spX] -= .16; P[N.hdX] += .1; for (const i of [0, 1]) { P[N.uX0 + i] = -.9 + 1.0 * Math.sin(t * 15 + i * 2.6); P[N.uZ0 + i] = 1.25 + .35 * Math.cos(t * 15 + i * 2.6); P[N.fX0 + i] = -.45; } };
const pencil = (P, N, w) => { for (const i of [0, 1]) { P[N.uX0 + i] = mix(P[N.uX0 + i], -.7, w); P[N.uZ0 + i] = mix(P[N.uZ0 + i], .1, w); P[N.fX0 + i] = mix(P[N.fX0 + i], -2.1, w); P[N.uY0 + i] = mix(P[N.uY0 + i], -.8, w); P[N.tX0 + i] = mix(P[N.tX0 + i], i ? -.25 : -.05, w); P[N.sX0 + i] = mix(P[N.sX0 + i], i ? .5 : .15, w); } };
const star = (P, N, w) => { P[N.hipX] *= 1 - w; for (const i of [0, 1]) { P[N.uX0 + i] = mix(P[N.uX0 + i], -.2, w); P[N.uZ0 + i] = mix(P[N.uZ0 + i], 1.5, w); P[N.fX0 + i] = mix(P[N.fX0 + i], -.25, w); P[N.tX0 + i] = mix(P[N.tX0 + i], i ? .35 : -.75, w); P[N.sX0 + i] = mix(P[N.sX0 + i], .2, w); P[N.tZ0 + i] = mix(P[N.tZ0 + i], (i ? -1 : 1) * .45, w); } };
const ball = (P, N) => { P[N.hipX] = .5; P[N.spX] = .55; P[N.chX] = .45; P[N.hdX] = .55; for (const i of [0, 1]) { P[N.tX0 + i] = -2.2; P[N.sX0 + i] = 2.2; P[N.uX0 + i] = -1.2; P[N.uZ0 + i] = .3; P[N.fX0 + i] = -1.2; } };
/** Hands on the pillar, knees drawn through between the arms, legs shot out again. */
const vault = (P, N, u) => { const k = Math.sin(Math.PI * clamp(u * 1.05, 0, 1)), h = ease(.05, .3, u) * (1 - ease(.55, .8, u)), t = ease(.15, .45, u) * (1 - ease(.68, .95, u)); P[N.hipX] = mix(P[N.hipX], .95, h); P[N.spX] += .25 * k; P[N.hdX] -= .5 * h; for (const i of [0, 1]) { P[N.uX0 + i] = mix(P[N.uX0 + i], -1.45, h); P[N.uZ0 + i] = mix(P[N.uZ0 + i], .16, h); P[N.fX0 + i] = mix(P[N.fX0 + i], -.12, h); P[N.tX0 + i] = mix(P[N.tX0 + i], -2.15, t); P[N.sX0 + i] = mix(P[N.sX0 + i], 2.1, t); } };

/** Directs the whole film: runners, camera, timing. */
export class Climb {
  constructor({ fx, sound, feel, shake, wave }) { Object.assign(this, { fx, sound, feel, shake, wave }); this.on = false; this.camP = V(); this.camL = V(); this.fov = 50; this.cut = false; this.dark = 0; this.phase = ''; this.force = null; /* for tests: which way */ this.water = [.42, .62, .66]; this.follow = 9; this.roll = 0; this.t = 0; this.speed = 1; this.runners = []; }
  /** out: true = leaving over the water, false = arriving. people: [{ avatar, player, x, z }] with where they stand, or where they must end up. */
  start(out, people, calm) {
    this.stop(); this.on = true; this.phase = out ? 'out' : 'in'; this.calm = calm; this.t = 0; this.people = people; this.shotNo = -1; this.speed = 1; this.dark = out ? 0 : 1; this.wall = this.force ?? Math.random() < .5; this.over = false; this.roll = 0;
    this.runners = people.map((q, i) => new Runner(out ? wayOut(q.x, q.z, this.wall) : wayIn(q.x, q.z), i * .52)); for (const q of people) { q.avatar.mesh.frustumCulled = false; q.avatar.flip = 0; }
    this.side = Math.random() < .5 ? 1 : -1;
  }
  stop() { if (!this.on) return; this.on = false; this.phase = ''; this.dark = 0; for (const q of this.people) { const a = q.avatar; a.mesh.frustumCulled = true; a.act = null; a.flip = 0; a.root.rotation.set(0, a.root.rotation.y, 0); } this.runners = []; this.cut = false; }
  press(i) { this.runners[i]?.press(); }
  cue(i) { const c = this.runners[i]?.cue(); return c && c.in <= SHOWN && c.in > -LATE && this.phase === 'out' ? c : null; }
  get lead() { return this.runners[0]; }
  /** rdt: real seconds. floor(x, z): height of the tiles. */
  update(rdt, beat, tile) {
    if (!this.on) return; let want = 1; for (const [i] of this.runners.entries()) if (this.cue(i)) want = .46; const s = this.lead.step; if (want === 1 && s.stunt && !this.calm) want = .62;
    this.speed += (want - this.speed) * (1 - Math.exp(-rdt * 16)); const dt = rdt * this.speed; this.t += dt;
    this.runners.forEach((r, i) => {
      const { avatar: a, player: p } = this.people[i], idle = r.done; r.update(dt); Object.assign(p, { x: r.p.x, z: r.p.z, y: r.p.y, vx: r.p.vx, vy: r.p.vy, vz: r.p.vz, yaw: r.p.yaw, ground: r.p.ground, stun: 0, dashT: 0, inv: 0 });
      if (r.shift) a.phys.rebase(r.shift); a.act = r.act && ((P, N) => r.act(P, N, r.w ?? 1, this.t)); a.flip = r.tuck > 0 ? .5 / 1.05 : 0; a.curl = r.tuck; a.update(p, dt, { floor: r.floor(tile), beat, mood: 'play' }); a.flip = 0; this.set(a, r); if (!idle) for (const e of r.events) this.event(e, i); r.events.length = 0;
      for (const f of a.phys.taps) if (r.p.ground && r.step.do !== 'stand') this.sound('step', .8);
      if (r.step.do === 'wall' && Math.random() < dt * 50) this.fx.spark(r.at.x - .05, r.at.y + .1, r.at.z, -1.5 - Math.random(), Math.random(), Math.random() * 2, [.34, .33, .3], .07, .35, 8);
      p.y = r.at.y; // from here on the height in the room, for shadows, camera and the display
    });
    this.film(rdt); if (this.phase === 'out') { const z = this.lead.at.z; this.dark = ease(28.9, 30.5, z); this.over = this.lead.done; } else { this.dark = 1 - ease(.05, .55, this.t); this.over = this.runners.every(r => r.done); }
  }
  /** Puts the body where the runner is: turned about its middle for flips, about its soles on the wall. */
  set(a, r) {
    const o = a.root, R = o.rotation, k = a.look.tall, m = r.mid * k; R.order = 'YXZ'; R.set(r.rot.x, r.p.yaw + r.rot.y, r.rot.z); const up = V(0, 1, 0).applyEuler(R); o.position.set(r.at.x - up.x * m, (r.mid === .60 ? r.at.y : r.at.y + .03) + m - up.y * m, r.at.z - up.z * m);
    if (!r.mid) o.position.set(r.at.x, r.at.y + .03 * k, r.at.z);
  }
  event(e, i) {
    const DUST = [.34, .33, .3], drip = (n, k) => { for (let j = 0; j < n; j++) { const a = Math.random() * TAU, v = (1 + Math.random() * 2.4) * k; this.fx.spark(e.x + Math.cos(a) * .3, WATER + .05, e.z + Math.sin(a) * .3, Math.cos(a) * v, 2.5 + Math.random() * 4.5 * k, Math.sin(a) * v, this.water, .045 + Math.random() * .05, .7, 15); } };
    if (e.type === 'off') this.sound('jump'); else if (e.type === 'stunt') this.sound('airJump');
    else if (e.type === 'land') { const k = clamp(e.hard / 11, .3, 1.1); this.sound('land', k); this.feel('thud', i, k * .6); this.fx.burst(e.x, e.y + .08, e.z, DUST, 8 + 8 * k, 2.6, .08, 1.4); if (e.tiles) { this.shake(.35); this.sound('meteor', .5); this.wave(e.x, e.z, [.1, 1.2, .8], this.calm ? .6 : 1.6, 18); } else if (!e.wall) drip(this.calm ? 4 : 9, .55); }
    else if (e.type === 'splash') { this.sound(this.hot ? 'sizzle' : 'splash', 1); { const r = this.runners[i]; this.people[i].avatar.limp.hit(r.go.x, r.go.z, .55, false); } this.feel('thud', i, .8); drip(46, 1.15); }
    else if (e.type === 'nice') { this.sound('take', e.n + 1); this.feel('take', i, .6); this.nice?.(i, e.n, this.runners[i]); } else if (e.type === 'early') { this.sound('padLost'); this.miss?.(i); }
  }
  shot(n) { this.cut = this.shotNo !== n; if (this.cut) { this.shotNo = n; this.since = 0; } return this.cut; }
  film(rdt) {
    const r = this.lead, c = r.at, s = r.step, P = this.camP, L = this.camL, w = this.side, two = this.runners[1] && !this.runners[1].done ? 1.4 : 0; this.since = (this.since || 0) + rdt; this.cut = false; const u = () => this.since; this.roll = 0;
    if (this.phase === 'in') { // behind the runner, coming out of the dark, down to the camera of the game
      this.shot(20); let last = c.z; for (const o of this.runners) last = Math.max(last, o.at.z); this.tail = this.cut ? last - c.z : this.tail + (last - c.z - this.tail) * (1 - Math.exp(-rdt * 5)); // behind whoever comes last
      const k = ease(22, 9, c.z), q = ease(29.2, 25.5, c.z); const z = c.z + this.tail * .9 + mix(mix(2.6, 4.2, q), 6.7, k), free = ease(26.6, 24.6, z); /* straight through the arch first */ P.set(mix(mix(STEP_IN[0] + .15, c.x + 1.1, free), c.x * .84, k), mix(1.75 + c.y * .8 + q * .3 + free * .3, 5.25, k), z); L.set(mix(c.x + .5 * q, c.x * .93, k), mix(1.45 + c.y * .8, 1.05, k), c.z - mix(3, 3.4, k)); this.fov = mix(64, 60, k); this.follow = 10; return;
    }
    const mid = c.y + 1.2; // the middle of the person; the cameras keep it in the picture through every flip
    if (c.z < 13.3 && r.i === 0) { this.shot(0); P.set(c.x * .3 + 1.1 * w, 1.05, 18.6 - u() * .4); L.set(c.x, 1.25, c.z); this.fov = 44; this.follow = 12; } // from the water, low: the runner comes at you
    else if (r.i <= 4 && s.do !== 'vault') { this.shot(1); P.set(7.4 * w, 1.05 + u() * .2, 18.6 + (c.z - 17) * .35); L.set(c.x * .9, mix(1.25, mid, .75), c.z + .4); this.fov = 40 + two * 8; this.follow = 10; } // alongside, just above the water
    else if (r.i <= 6) { this.shot(2); P.set(-5.3, 1.35 - u() * .12, 23.6 - u() * .5); L.set(c.x, mix(1.4, mid, .85), c.z); this.fov = 45 + two * 6; this.follow = 11; } // from the far side, over the pillar
    else if (s.do !== 'stairs' || c.z < 27.9) { this.shot(3); P.set(-4.9 + u() * .3, 1.5 + u() * .1, 19.4 + u() * .7); L.set(mix(c.x, 0, .25), mix(1.6, mid, .8), c.z + .5); this.fov = 46 + two * 6; this.follow = 10; } // from behind: the last leap, with the tall arch in view
    else { this.shot(4); P.set(.9 * w, 5.5, 32.7); L.set(0, mid - .3, c.z - .2); this.fov = 50; this.follow = 14; } // from the top of the stairs, with the hall behind
  }
}
