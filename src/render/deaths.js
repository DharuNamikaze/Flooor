// Nine burn-out scenes, picked at random without repeats. Each one drives the physical body,
// the camera, the speed of time, the lights, the floor and the blood (blood.js; only in the endless mode, and only while the option Blood is on).
// Filmed like cinema: every scene is cut into shots, blows freeze the picture for an instant, a hard light from behind
// draws the outline of the body, and time picks up speed again only slowly.
import * as THREE from 'three';
import { Puppet, J } from './ragdoll.js';
import { TileField } from './tilefield.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, rnd = (a, b) => a + Math.random() * (b - a);
const RED = [2.6, 0.14, 0.05], HOT = [2.8, 1.1, 0.25], ARC = [1.2, 2, 3.2], DUST = [0.32, 0.31, 0.29], WHITE = [2, 2.1, 2.1], MOTE = [0.5, 0.56, 0.6];
/** Places on the standing body where blood soaks through: x, y, z, size. */
const FACE = [0, 2.395, 0.125, 0.085], BROW = [0.05, 2.57, 0.10, 0.07], CHEST = [0.05, 1.93, 0.15, 0.20], BELLY = [-0.07, 1.62, 0.15, 0.20], SIDE = [0.17, 1.74, 0.03, 0.21], BACK = [0.04, 1.98, -0.15, 0.26], KNEES = [0.14, 0.72, 0.06, 0.20], THIGH = [-0.15, 1.10, 0.09, 0.20], NAPE = [0, 2.44, -0.12, 0.13];
const LIMP = { tx: 0.25, hx: 0.5, la: -0.15, ra: -0.15, lb: -0.3, rb: -0.3, lt: -0.3, ls: 0.6, rt: -0.25, rs: 0.5 };
const STIFF = { la: -0.1, ra: -0.1, lz: -0.05, rz: 0.05, hx: -0.1 };
const ARCH = { tx: -0.5, hx: -0.6, la: 0.5, ra: 0.5, lz: -1.1, rz: 1.1, lb: -0.25, rb: -0.25, lt: 0.35, ls: 0.5, rt: 0.15, rs: 0.75 };
const SHOCK = { tx: -0.28, hx: -0.45, la: 0.15, ra: 0.15, lz: -0.55, rz: 0.55, lb: -0.9, rb: -0.9, lt: 0.05, rt: -0.05, ls: 0.1, rs: 0.1 };
const FLAIL = { tx: 0.3, hx: -0.2, la: -2.2, ra: -1.4, lz: -0.6, rz: 0.8, lb: -0.4, rb: -0.7, lt: -0.9, ls: 0.8, rt: 0.25, rs: 0.9 };
const mixPose = (a, b, k) => { const o = {}; for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) o[n] = (a[n] || 0) * (1 - k) + (b[n] || 0) * k; return o; };

/*
 * wound: { j: joint that bleeds, pool: how large the pool gets, land: how hard it splashes on landing, stain: soaked places, from: second when it starts, trail: drops per second on the way }
 * A scene has: time (seconds until the results card), out (when the eyes close, unless a hard landing comes first), start(s), tick(s, t, dt), cam(s, t) and optionally tile(s, o, x, z, t).
 * cam works in shots: s.shot(number, angle around the body, distance) cuts when the number changes, s.u = seconds since the cut,
 * then s.lens / s.low / s.top / s.wide place the camera. H = how many units of height fill the picture, so framing holds near walls too.
 * s.b = the body, s.c = its centre, s.at(t, fn) runs fn once at time t, s.f = the way the player was facing.
 */
export const DEATHS = [
  {
    name: 'Blackout', time: 5.8, out: 0.35, wound: { j: J.head, pool: 0.8, land: 0.45, stain: [NAPE, FACE], from: 0.9 }, // the power goes, and so do you
    start(s) { s.pose(LIMP, 0.1); s.b.balance = 0.4; },
    tick(s, t) {
      s.light = t < 0.12 ? 1 : t < 0.2 ? 0.1 : t < 0.32 ? 0.8 : t < 0.42 ? 0 : t < 0.5 ? 0.35 : 0.015; s.scale = t < 0.5 ? 0.35 : 0.8;
      s.at(0.4, () => { s.b.muscle = 0.012; s.b.balance = 0; s.b.push(s.f.x * 1.2, 0, s.f.z * 1.2, [J.shL, J.shR, J.neck, J.head]); s.sound('overdriveEnd'); });
    },
    cam(s, t) {
      if (t < 0.5) { s.shot(0, s.yaw, 7); s.lens(1.5, 7, 0.05, -0.12, 1); }
      else if (t < 2.3) { s.shot(1, s.yaw + 1.1, 6); s.low(3.7 - s.u * 0.35, 6, 0.5); }
      else { s.shot(2, s.yaw, 3); s.top(4.2, 8.6, 3.2, 0.7); }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.home.x, z - s.home.z), k = t > 0.42 ? 0.02 : 0.8, on = d < 1.7 ? 0.5 + 0.12 * Math.sin(t * 6) : 0; o[0] = o[0] * k + on * 1.5; o[1] = o[1] * k + on * 0.02; o[2] = o[2] * k + on * 0.015; }
  },
  {
    name: 'Live wire', time: 5.9, out: 1.15, wound: { j: J.neck, pool: 0.7, land: 0.6, stain: [FACE, CHEST], from: 1.15, trail: 26 }, // the floor short-circuits through your sneakers
    start(s) { s.pose(SHOCK, 0.4); s.b.balance = 0.9; s.b.stand = 1.02; s.sound('shieldBreak'); },
    tick(s, t, dt) {
      const on = t < 1.15; s.scale = on ? 0.85 : t < 1.5 ? 0.3 : 1; s.light = on ? (Math.random() < 0.5 ? 1.5 : 0.3) : t < 2.2 ? 0.25 + 0.5 * (Math.random() < 0.3) : 0.6;
      if (on) {
        for (let i = 0; i < 14; i++) if (Math.random() < 0.6) { s.b.p[i].x += rnd(-1, 1) * 0.022; s.b.p[i].z += rnd(-1, 1) * 0.022; }
        for (let i = 0; i < 3; i++) { const j = s.b.p[(Math.random() * 14) | 0]; s.fx.spark(j.x + rnd(-0.2, 0.2), j.y, j.z + rnd(-0.2, 0.2), rnd(-6, 6), rnd(0, 6), rnd(-6, 6), ARC, 0.07, 0.25, 6); }
        if (Math.random() < dt * 9) s.sound('bossHit');
      }
      s.at(1.15, () => { s.b.stand = 0; s.b.balance = 0; s.b.muscle = 0.01; s.b.push(-s.f.x * 7, 6.5, -s.f.z * 7, null, -1.6); s.burst(ARC, 60, 12); s.field.kick(s.c.x, s.c.z, 7, 1.6); s.wave(ARC, 2); s.sound('boom'); s.shake(0.9); s.flash = 0.7; s.hit(1); s.gush(J.neck, 40, 5, 0.8); s.lumps(J.haR, 3); });
      if (t > 1.3) s.land(() => { s.sound('meteor'); s.shake(0.6); s.burst(ARC, 24, 6, 3); s.burst(DUST, 24, 5, 2); });
      if (t > 2.4 && t < 3.6 && Math.random() < dt * 5) { s.b.push(rnd(-1, 1), 1.2, rnd(-1, 1), [J.haL, J.haR, J.anL][(Math.random() * 3) | 0] === J.haL ? [J.haL, J.elL] : [J.haR, J.anL]); s.sound('charge'); }
    },
    cam(s, t) {
      if (t < 1.15) { s.shot(0, s.yaw + 0.25, 6); s.lens(3.7 - t * 1.3, 6, -0.7, 0.35); s.roll = 0.1 * Math.sin(t * 9); }
      else if (!s.landed) { s.shot(1, s.yaw + 1.57, 7); s.lens(4.4, 7, -0.5, 0); s.roll = -0.08; }
      else if (s.since < 1.7) { s.shot(2, s.yaw + 2.4, 5.5); s.low(2.7 - s.u * 0.25, 5.5, 0.45); }
      else { s.shot(3, s.yaw + 1, 3); s.top(4.4, 7.6, 2.6, -0.5); }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.home.x, z - s.home.z), a = Math.atan2(z - s.home.z, x - s.home.x), k = t < 1.3 && Math.sin(a * 5 + Math.floor(t * (s.calm ? 2 : 24)) * 2.1) > 0.86 && d < 8 ? 1.4 * (1 - d / 8) : 0; o[0] = o[0] * 0.35 + k * 0.5; o[1] = o[1] * 0.35 + k * 0.9; o[2] = o[2] * 0.35 + k * 1.5; }
  },
  {
    name: 'Eruption', time: 6.2, wound: { j: J.hiR, pool: 1.25, land: 1, stain: [THIGH, KNEES, BELLY, FACE, SIDE], from: 0.02, trail: 90 }, // the tile under you goes off, bullet time follows
    start(s) { s.pose(FLAIL, 0.05); s.b.balance = 0; s.b.push(-s.f.x * 3, 13.5, -s.f.z * 3, null, -0.9); s.b.twist(rnd(-1.5, 1.5)); s.burst(HOT, 70, 13, 14); s.field.kick(s.home.x, s.home.z, 15, 1.5); s.wave(RED, 2.4); s.sound('boom'); s.shake(1); s.flash = 0.9; s.gush(J.knL, 70, 9, 0.7, 5); s.gush(J.hiR, 50, 7, 0.9, 6); s.lumps(J.knR, 9); s.lens(0.8); },
    tick(s, t) { s.scale = t < 0.22 ? 0.9 : t < 1.9 ? 0.16 : 1; s.light = 0.75; s.b.muscle = t < 1.9 ? 0.03 : 0.004; if (t > 1.9) s.land(() => { s.sound('meteor'); s.shake(0.9); s.burst(DUST, 44, 7, 2.5); s.burst(HOT, 24, 7, 4); }); if (s.landed) s.b.calm(6); /* the sunken tiles would throw it up again */ s.at(0.5, () => s.sound('overdrive')); if (t > 0.2 && t < 2.2 && Math.random() < 0.5) s.fx.spark(s.c.x + rnd(-3, 3), s.c.y + rnd(-2, 2), s.c.z + rnd(-3, 3), 0, 1, 0, HOT, 0.08, 1.1, 1); },
    cam(s, t) {
      if (t < 0.2) { s.shot(0, s.yaw + 0.4, 8); s.low(6.4, 8, 0.45); }
      else if (t < 1.2) { s.shot(1, s.a0, 5.4); s.lens(4.2 - s.u * 0.5, 5.4, -1, 0, 0, s.u * 0.95); s.roll = 0.14 - s.u * 0.2; }
      else if (t < 1.9) { s.shot(2, s.yaw + 0.3, 6); s.lens(1.7, 6, -0.2, 0, 1, s.u * 0.2); }
      else if (!s.landed) { s.shot(3, s.yaw + 1.3, 6.5); s.low(5.4, 6.5, 0.45); }
      else if (s.since < 1.6) { s.shot(4, s.yaw + 1.7, 5); s.low(2.5 + s.u * 0.2, 5, 0.42); }
      else { s.shot(5, s.a0, 3); s.top(4.4, 8.8, 2.8, 0.6); }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.home.x, z - s.home.z), h = Math.max(0, 1 - d / 2.2) * Math.exp(-t * 1.6); o[0] = o[0] * 0.5 + h * 3; o[1] = o[1] * 0.4 + h * 0.5; o[2] *= 0.4; }
  },
  {
    name: 'Timber', time: 5.5, out: 0.4, wound: { j: J.head, pool: 1, land: 0.8, stain: [FACE, BROW, CHEST], from: 1 }, // out cold on your feet, straight down like a plank
    start(s) { s.pose(STIFF, 0.35); s.b.balance = 0; },
    tick(s, t) {
      s.scale = t < 0.7 ? 0.6 : t < 1.25 ? 0.45 : 1; s.light = 0.55; if (t < 0.6) { s.b.balance = 1; s.b.stand = 1; }
      s.at(0.6, () => { s.b.balance = 0; s.b.stand = 0; s.b.push(s.f.x * 1.7, 0, s.f.z * 1.7, [J.head, J.neck, J.shL, J.shR]); });
      s.land(() => { s.b.muscle = 0.006; s.shake(0.8); s.burst(DUST, 46, 6, 2); s.wave([0.5, 0.45, 0.4], 1.6); s.sound('meteor'); });
    },
    cam(s, t) {
      if (t < 0.65) { s.shot(0, s.yaw, 6.5); s.lens(1.6 - t * 0.3, 6.5, -0.05, -0.12, 1); }
      else if (!s.landed) { s.shot(1, s.yaw + 0.25, 6.5); s.low(4.2, 6.5, 0.42); }
      else if (s.since < 1.7) { s.shot(2, s.yaw + 0.5, 5.5); s.low(1.9 + s.u * 0.12, 5.5, 0.42, 1); }
      else { s.shot(3, s.yaw, 3); s.top(4, 8.2, 2.8, -0.8); }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.c.x, z - s.c.z), g = Math.max(0, 1 - d / 3.4) * (0.55 + 0.1 * Math.sin(t * 5)); o[0] = o[0] * 0.22 + g * 0.8; o[1] = o[1] * 0.22 + g * 0.012; o[2] = o[2] * 0.22 + g * 0.012; }
  },
  {
    name: 'Taken', time: 7.2, out: 4.6, wound: { j: J.hiL, pool: 0.3, land: 0.55, stain: [KNEES, THIGH, BELLY, FACE], from: 0.7, trail: 0 }, // something under the tiles has her by the ankles
    start(s) {
      // Which way it drags: backwards if there is room, else the nearest direction with a long way to go.
      let best = -1; for (let i = 0; i < 16; i++) { const a = s.yaw + Math.PI + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.4, x = Math.sin(a), z = Math.cos(a), far = Math.min(x > 1e-3 ? (7 - s.home.x) / x : x < -1e-3 ? (-7 - s.home.x) / x : 99, z > 1e-3 ? (12 - s.home.z) / z : z < -1e-3 ? (-12 - s.home.z) / z : 99), k = Math.min(far, 9) - i * 0.35; if (k > best) { best = k; s.way = a; s.reach = clamp(far, 3, 9); } }
      s.d = { x: Math.sin(s.way), z: Math.cos(s.way) }; s.under = { x: s.home.x + s.d.x * 6, z: s.home.z + s.d.z * 6 }; s.b.balance = 0.9; s.b.stand = 1; s.pose({ hx: 0.35, tx: 0.05, la: -0.2, ra: -0.2, lb: -0.5, rb: -0.5 }, 0.2);
    },
    tick(s, t, dt) {
      s.brake(t); const { d, b, under: u } = s, foot = b.p[J.anL], gone = t > 4.55;
      const v = t < 0.78 ? 0 : t < 1.0 ? 7 : t < 1.5 ? 0 : t < 2.0 ? 3.4 : t < 2.55 ? 0 : t < 3.1 ? 4 : t < 3.55 ? 0 : 11, went = (s.c.x - s.home.x) * d.x + (s.c.z - s.home.z) * d.z, pull = gone || went > s.reach ? 0 : v; // three jerks with a pause between them, then all at once
      s.scale = t < 0.78 ? 0.8 : t < 1.05 ? 0.6 : 0.95; s.light = gone ? t < 5.05 ? 0 : t < 5.12 || t > 5.2 ? 0.45 : 0.05 : pull ? s.calm ? 0.45 : Math.random() < 0.5 ? 0.7 : 0.15 : 0.5;
      // The bulge under the tiles: it comes closer, then runs along under the ankles.
      const k = ease(t / 0.75); if (t < 0.78) { u.x = s.home.x + d.x * 6 * (1 - k); u.z = s.home.z + d.z * 6 * (1 - k); } else { u.x = foot.x + d.x * 0.5; u.z = foot.z + d.z * 0.5; }
      if (!gone && (t < 0.78 || pull)) s.field.kick(clamp(u.x, -7.5, 7.5), clamp(u.z, -12.5, 12.5), 85 * dt, 0.9); if (t < 0.78 && Math.random() < dt * 14) s.sound('tile', 0.5 + t);
      if (t < 0.78) s.set({ hx: 0.35 - 0.5 * k, tx: 0.05, la: -0.2 - 0.5 * k, ra: -0.2 - 0.5 * k, lb: -0.7, rb: -0.7 });
      s.at(0.78, () => { b.stand = 0; b.balance = 0; b.push(d.x * 2, 1, d.z * 2, [J.knL, J.knR]); b.push(-d.x * 2.4, 0, -d.z * 2.4, [J.head, J.neck, J.shL, J.shR]); s.sound('dash'); s.sound('shove'); s.shake(0.6); s.gush(J.anL, 34, 4, 0.8, 3); s.gush(J.anR, 34, 4, 0.8, 3); s.squelch(0.8); s.hit(0.6); });
      if (!s.down && t > 0.9 && b.p[J.shL].y - b.ground(b.p[J.shL].x, b.p[J.shL].z) < 0.5) { s.down = t; s.sound('meteor'); s.shake(0.7); s.burst(DUST, 30, 5, 2); s.field.kick(s.c.x, s.c.z, -3, 1.5); s.hit(0.5); }
      for (const at of [1.5, 2.55, 3.55]) s.at(at, () => { s.sound('dash'); s.sound('skid'); s.shake(at > 3 ? 0.7 : 0.35); s.feel?.('thud', at > 3 ? 1 : 0.5); s.gush(J.anR, at > 3 ? 40 : 16, 3.5, 0.9, 3); s.squelch(at > 3 ? 1 : 0.5); if (at > 3) s.sound('dead'); });
      // She claws at the floor: one arm after the other reaches ahead.
      if (t > 0.95 && !gone) { const w = Math.sin(t * 9); s.set({ tx: -0.12, hx: -0.55, la: -2.7 + 0.45 * w, ra: -2.7 - 0.45 * w, lb: -0.35 - 0.35 * w, rb: -0.35 + 0.35 * w, lt: 0.1, rt: 0, ls: 0.15, rs: 0.1 }); b.muscle = pull ? 0.02 : 0.05; }
      b.friction = pull ? 0.02 : 0.16; const off = (s.c.x - s.home.x) * d.z - (s.c.z - s.home.z) * d.x, vx = d.x * pull - d.z * off * 2.5, vz = d.z * pull + d.x * off * 2.5; // always along the same line
      if (pull) for (const [j, k] of [[J.anL, 0.4], [J.anR, 0.4], [J.knL, 0.2], [J.knR, 0.2], [J.hiL, 0.1], [J.hiR, 0.1]]) { const p = b.p[j], q = b.q[j], low = k > 0.3 && p.y - b.ground(p.x, p.z) < 0.42; b.push((vx - (p.x - q.x) * 120) * k, low ? 1 : 0, (vz - (p.z - q.z) * 120) * k, [j]); }
      if (s.gore?.on && t > 1 && !gone && (s.claw = (s.claw || 0) + Math.hypot(s.vel.x, s.vel.z) * dt) > 0.16) { s.claw = 0; const a = Math.atan2(d.z, d.x); for (const j of [J.haL, J.haR]) { const p = b.p[j]; if (p.y - b.ground(p.x, p.z) < 0.25) for (const o of [-0.045, 0, 0.045]) s.gore.stamp(p.x - d.z * o, p.z + d.x * o, 0.045, { soft: true, much: 0.8, angle: a, long: 3.4 }); } for (const j of [J.hiR, J.knL, J.knR, J.anL]) { const p = b.p[j]; s.gore.stamp(p.x + rnd(-0.08, 0.08), p.z + rnd(-0.08, 0.08), rnd(0.13, 0.22), { soft: true, much: rnd(0.4, 0.75), angle: a, long: 1.8 }); } }
      s.at(4.55, () => { s.gone = true; s.star.avatar.body.visible = false; b.still(); b.muscle = 0; s.sound('overdriveEnd'); }); s.at(4.75, () => { s.sound('boom'); s.shake(0.5); s.squelch(1); }); s.at(5.05, () => s.sound('charge'));
    },
    cam(s, t) {
      const { home: h, d } = s, far = Math.min(s.reach, 7);
      if (t < 0.78) { s.shot(0, s.way + Math.PI, 6); s.low(3.5 - t * 0.5, 6, 0.42); }                              // the bulge comes up behind her
      else if (t < 1.5) { s.shot(1, s.way + 1.57, 6); s.low(3.4, 6, 0.42); s.roll = 0.05; }
      else if (t < 2.55) { s.shot(2, s.way + Math.PI, 4); s.lens(2.1, 3.4, 0, 0, 1); s.camP.y = 0.5; s.follow = 4; s.roll = -0.06; } // face to face, she is pulled away from the lens
      else if (t < 3.5) { s.shot(3, s.way, 3); s.top(4.6, 6.2, 1, 0.3); }
      else { s.shot(4, s.way, 3); s.free = true; const k = ease(s.u / 3.4); s.fixed(clamp(h.x - d.x * 1.6, -8, 8), 1.1 + 2.6 * k, clamp(h.z - d.z * 1.6, -12.4, 20)); s.aim(h.x + d.x * far * 0.62, 0.2, h.z + d.z * far * 0.62); s.fov = 52 - 8 * k; s.blur = 0.3; } // along the trail, into the dark
    },
    tile(s, o, x, z, t) {
      if (s.gore?.on) { const e = Math.hypot(x - s.under.x, z - s.under.z), g = s.gone ? 0 : Math.exp(-e * e * 0.9), a = (x - s.home.x) * s.d.x + (z - s.home.z) * s.d.z, c = Math.abs((x - s.home.x) * s.d.z - (z - s.home.z) * s.d.x), l = t > 5.2 && c < 1.6 && a > -1.4 && a < s.reach + 1.2 ? 0.10 * ease((t - 5.2) * 2) : 0; o[0] = o[0] * 0.14 + g * 1.5 + l; o[1] = o[1] * 0.14 + g * 0.02 + l * 0.9; o[2] = o[2] * 0.14 + g * 0.015 + l * 0.85; return; } // the blood shows the way
      const e = Math.hypot(x - s.under.x, z - s.under.z), g = s.gone ? 0 : Math.exp(-e * e * 0.9); let l = 0;
      // Where it went: a furrow of sunken tiles, and a glow that runs along it into the dark, fainter every time.
      if (t > 1.5) { const a = (x - s.home.x) * s.d.x + (z - s.home.z) * s.d.z, c = Math.abs((x - s.home.x) * s.d.z - (z - s.home.z) * s.d.x), been = (s.c.x - s.home.x) * s.d.x + (s.c.z - s.home.z) * s.d.z, k = clamp(1.25 - c, 0, 1) * clamp(a + 1.2, 0, 1) * clamp(been + (s.gone ? 1.4 : -1.1) - a, 0, 1); o[3] -= 0.2 * k; if (s.gone && t > 5.05) { const w = a + 1 - ((t - 5.05) * 7.5) % 12; l = k * (0.16 + 0.9 * Math.exp(-w * w * 0.5)) * clamp(1.6 - (t - 5.05) * 0.5, 0.3, 1); } }
      o[0] = o[0] * 0.14 + g * 1.5 + l * 1.5; o[1] = o[1] * 0.14 + g * 0.02 + l * 0.02; o[2] = o[2] * 0.14 + g * 0.015 + l * 0.015;
    }
  },
  {
    name: 'Embers', time: 5.8, out: 1.6, wound: null, // burned away from the ground up
    start(s) { s.b.balance = 0.9; s.b.stand = 1; s.pose({ hx: 0.55, tx: 0.1, la: -0.75, ra: -0.75, lb: -0.95, rb: -0.95 }, 0.12); s.sound('charge'); },
    tick(s, t, dt) {
      s.brake(t); s.scale = 0.8; s.light = 0.45; const k = clamp((t - 0.7) / 2.8, 0, 1); s.cut = k <= 0 ? -30 : -0.1 + k * 2.75;
      if (t > 1.5) s.set(mixPose({ hx: 0.55, tx: 0.1, la: -0.75, ra: -0.75, lb: -0.95, rb: -0.95 }, { ...ARCH, lt: 0, ls: 0, rt: 0, rs: 0 }, ease((t - 1.5) / 0.9)));
      if (k > 0 && k < 1) for (let i = 0; i < 9; i++) { const a = rnd(0, 6.28), r = rnd(0.05, 0.42); s.fx.spark(s.c.x + Math.cos(a) * r, s.cut + rnd(-0.1, 0.1), s.c.z + Math.sin(a) * r, rnd(-0.6, 1.8), rnd(1, 3.6), rnd(-1, 1), Math.random() < 0.25 ? HOT : Math.random() < 0.6 ? [1.6, 0.35, 0.05] : [0.12, 0.11, 0.1], rnd(0.03, 0.1), rnd(0.7, 1.7), -1.5); }
      if (k > 0 && k < 1 && Math.random() < dt * 6) s.sound('land'); s.at(0.75, () => s.gush(J.head, 14, 2.4, 0.4, 0.8, s.f)); s.at(3.5, () => { s.sound('freeze'); s.wave(HOT, 1.2); s.star.avatar.body.visible = false; s.b.muscle = 0; s.b.stand = 0; });
    },
    cam(s, t) {
      if (t < 1.05) { s.shot(0, s.yaw + 0.3, 6); s.lens(2.3 - t * 0.3, 6, 0.1, -0.25, 1); }
      else if (t < 2.1) { s.shot(1, s.a0, 6); s.low(4.3, 6, 0.5, 0, s.u * 0.22); }
      else if (t < 3.3) { s.shot(2, s.yaw - 0.4, 5.5); s.lens(2.3, 5.5, -0.2, -0.15, 1, s.u * 0.12); }
      else { s.shot(3, s.yaw, 7); const k = ease(s.u / 2.6); s.fixed(s.home.x + Math.sin(s.va) * s.room(s.va, 7), 1, s.home.z + Math.cos(s.va) * s.room(s.va, 7)); s.aim(s.home.x, 1.5 + k * 0.5, s.home.z); s.fov = 40 + k * 10; s.blur = 0.4; }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.home.x, z - s.home.z), g = Math.max(0, 1 - d / 3) * (0.8 + 0.3 * Math.sin(t * 17 + x * 3)) * clamp(t * 2, 0, 1) * clamp((4.2 - t), 0, 1); o[0] = o[0] * 0.3 + g * 1.7; o[1] = o[1] * 0.3 + g * 0.36; o[2] = o[2] * 0.3 + g * 0.02; }
  },
  {
    name: 'Wall slam', time: 5.9, wound: { j: J.neck, pool: 1.1, land: 0.5, stain: [NAPE, BACK, FACE, SIDE], from: 0.6, trail: 10 }, // the floor bucks and throws you across the room
    start(s) { s.side = s.home.x > 0 ? 1 : -1; const d = 8.4 - Math.abs(s.home.x); s.pose(FLAIL, 0.03); s.b.push(s.side * (7.4 + d * 0.92) - s.star.player.vx * 0.3, 8, rnd(-1, 1), null, 0.6); s.wave(RED, 2.2); s.sound('dash'); s.sound('hit'); s.shake(0.6); },
    tick(s, t) {
      s.scale = s.slammed ? (t - s.slammed < 0.5 ? 0.25 : 1) : 0.62; s.light = s.slammed && t - s.slammed < 0.7 ? 0.2 + 0.8 * (Math.random() < 0.4) : 0.6;
      if (!s.slammed && (s.b.hits.some(h => h.wall && Math.abs(h.x) > 7.5) || [0, 1, 6, 7, 12, 13].some(i => s.b.p[i].x * s.side > 8.15))) { s.slammed = t; s.b.muscle = 0.005; s.shake(1); s.flash = 0.35; s.sound('boom'); s.fx.burst(s.side * 8.3, s.c.y + 0.4, s.c.z, DUST, 60, 6, 0.16, 4); s.fx.burst(s.side * 8.3, s.c.y + 0.4, s.c.z, HOT, 26, 7, 0.08, 5); s.stick = s.c.y; s.b.friction = 0.3; s.hit(1); s.squelch( 1); const g = s.gore, h = s.b.p[J.neck]; if (g?.on) { g.onWall(s.side, h.z, h.y, 0.85, 1); g.onWall(s.side, h.z + rnd(-0.5, 0.5), h.y + 0.35, 0.5); g.jet(s.side * 8.4, h.y, h.z, -s.side * 5, 2.4, 0, 80, 0.75, 0.024); g.lumps(s.side * 8.3, h.y, h.z, 5, 3, 3); g.mist(s.side * 8.4, h.y, h.z, 5, 0.6); g.splash(0.8); } }
      if (s.slammed && t - s.slammed > 0.9) s.land(() => { s.sound('meteor'); s.shake(0.4); s.burst(DUST, 26, 4, 1.5); });
      if (s.landed) s.b.calm(6); // folded up at the foot of the wall, a body could spring back into the hall
      if (s.slammed && t - s.slammed < 0.85) { const k = 1 - (t - s.slammed) / 0.85; if (s.gore?.on && t > (s.rub || 0)) { s.rub = t + 0.11; const h = s.b.p[J.neck]; s.gore.onWall(s.side, h.z, h.y - 0.1, 0.42, 0.6); } for (let i = 0; i < 14; i++) { s.b.q[i].y -= s.b.g * 0.88 * k * s.dt / 120; } s.b.push(s.side * 0.25, 0, 0, [J.shL, J.shR, J.neck, J.hiL, J.hiR]); }
    },
    cam(s, t) {
      if (!s.slammed) { s.shot(0, 0, 7.5); s.lens(5.4, 7.5, -0.4, 0.1); s.follow = 18; s.roll = -s.side * 0.07; }
      else if (t - s.slammed < 0.95) { s.shot(1, -s.side * 1.1, 6.5); s.lens(3.5 - s.u * 0.5, 6.5, -0.5, 0.1); s.roll = s.side * 0.12; }
      else if (s.since < 0.9 || !s.landed) { s.shot(2, -s.side * 0.6, 6); s.low(3.3, 6, 0.42); }
      else { s.shot(3, -s.side * 1.57, 8); s.low(3.6 + ease(s.u / 2.6) * 2.6, 8, 0.5 + ease(s.u / 2.6) * 0.9); }
    },
    tile(s, o, x, z, t) { const w = (x - s.home.x) * s.side - t * 15, h = Math.abs(z - s.home.z) < 4 ? Math.exp(-w * w * 0.5) * 0.9 : 0; o[0] = o[0] * 0.5 + h * 1.8; o[1] *= 0.5; o[2] *= 0.5; o[3] += h * 0.8; }
  },
  {
    name: 'Swept away', time: 5.9, wound: { j: J.neck, pool: 0.9, land: 0.85, stain: [NAPE, BACK, FACE], from: 0.9 }, // your feet leave before you do
    start(s) { s.pose({ ...ARCH, tx: -0.1 }, 0.02); const k = 8.5; s.b.push(s.r.x * k, 2, s.r.z * k, [J.anL, J.anR, J.knL, J.knR]); s.b.push(-s.r.x * 3.4, 6.6, -s.r.z * 3.4, [J.shL, J.shR, J.neck, J.head, J.haL, J.haR, J.elL, J.elR]); s.b.push(0, 5.2, 0, [J.hiL, J.hiR]); s.sound('dash'); s.wave(RED, 1.6); s.b.friction = 0.05; },
    tick(s, t) { s.scale = t < 0.18 ? 0.8 : t < 1.7 && !s.down ? 0.2 : 1; s.light = 0.7; s.land(() => { s.down = t; s.b.muscle = 0.004; s.shake(0.85); s.sound('meteor'); s.burst(DUST, 40, 6, 2); s.burst(RED, 20, 6, 3); s.b.push(s.r.x * 4.2, 1.4, s.r.z * 4.2); s.b.friction = 0.09; }); if (s.down && t - s.down > 0.5) s.b.friction = 0.24; },
    cam(s, t) {
      if (t < 0.2) { s.shot(0, s.yaw + 0.3, 6); s.low(2.1, 6, 0.42); s.camL.y = 0.5; }
      else if (!s.down) { s.shot(1, s.yaw, 5.4); s.lens(4.1 - s.u * 0.4, 5.4, -0.55, 0, 0, s.u * 0.45); s.roll = 0.16 - s.u * 0.12; }
      else if (s.since < 1.7) { s.shot(2, s.yaw + 0.2, 5.5); s.low(2.6, 5.5, 0.42); s.follow = 14; }
      else { s.shot(3, s.yaw + 1.2, 3); s.top(4.2, 8, 2.8, 0.7); }
    },
    tile(s, o, x, z, t) { const u = (x - s.home.x) * s.r.x + (z - s.home.z) * s.r.z - t * 9 + 2, h = Math.abs(u) < 1 ? 1 : 0; o[0] = o[0] * 0.5 + h * 1.8; o[1] *= 0.5 - 0.3 * h; o[2] *= 0.5 - 0.3 * h; }
  },
  {
    name: 'Zero gravity', time: 6.9, wound: { j: J.shL, pool: 1.3, land: 1.1, stain: [FACE, CHEST, BELLY, SIDE], from: 0.2 }, // everything floats, then it doesn't
    start(s) { s.b.g = -1.4; s.b.drag = 0.012; s.pose(ARCH, 0.012); s.b.balance = 0.25; s.b.push(0, 2.6, 0); s.b.twist(0.35); s.sound('overdrive'); },
    tick(s, t, dt) {
      const up = t < 2.75; s.scale = up ? 0.9 : t < 2.95 ? 0.2 : 1; s.light = up ? 0.35 + 0.15 * Math.sin(t * 9) : 0.8; if (up && s.c.y > 5) s.b.g = 0.6;
      if (s.gore?.on) { s.gore.g = up ? -0.25 : 24; if (up && t > 0.35 && Math.random() < dt * 34) { const p = s.b.p[[J.shL, J.head, J.haR, J.hiL][(Math.random() * 4) | 0]]; s.gore.add(p.x + rnd(-0.12, 0.12), p.y, p.z + rnd(-0.12, 0.12), rnd(-0.7, 0.7), rnd(-0.1, 0.8), rnd(-0.7, 0.7), rnd(0.02, 0.075)); } }
      if (up && Math.random() < 0.5) s.fx.spark(s.c.x + rnd(-3, 3), 0.1, s.c.z + rnd(-3, 3), 0, rnd(0.6, 2), 0, Math.random() < 0.3 ? RED : [0.5, 0.55, 0.52], rnd(0.04, 0.12), 1.6, -0.8);
      s.at(2.75, () => { s.b.g = 46; s.b.drag = 0.001; s.b.muscle = 0.006; s.b.balance = 0; s.sound('overdriveEnd'); s.flash = 0.25; });
      if (!up) s.land(() => { s.b.g = 24; s.shake(1); s.sound('boom'); s.wave(RED, 2.6); s.burst(DUST, 60, 9, 4); s.burst(RED, 30, 10, 6); s.dent = t; s.field.kick(s.c.x, s.c.z, -7, 2.6); });
    },
    cam(s, t) {
      if (t < 1.25) { s.shot(0, s.yaw + 0.35, 6.5); s.low(5, 6.5, 0.42); }
      else if (t < 2.2) { s.shot(1, s.a0, 5.5); s.lens(3.7, 5.5, 0.9, 0, 0, s.u * 0.35); s.roll = -0.18 + s.u * 0.1; }
      else if (t < 2.78) { s.shot(2, s.yaw + 0.2, 5.5); s.lens(2.4, 5.5, 0, 0, 0.7); s.roll = 0.1; }
      else if (!s.landed) { s.shot(3, s.yaw + 1.2, 7); s.low(6, 7, 0.42); }
      else if (s.since < 1.4) { s.shot(4, s.yaw + 0.8, 5.5); s.low(2.9, 5.5, 0.42); }
      else { s.shot(5, s.a0, 3); s.top(4.2, 9, 2.8, 0.5); }
    },
    tile(s, o, x, z, t) { const d = Math.hypot(x - s.home.x, z - s.home.z), n = Math.sin(x * 12.9 + z * 78.2) * 0.5 + 0.5; if (t < 2.75) o[3] += Math.max(0, 1 - d / 6) * ease(t / 1.6) * (0.35 + n * 1.1) + 0.05 * Math.sin(t * 3 + n * 9); else if (s.dent) o[3] -= Math.max(0, 1 - d / 2.4) * 0.35; const k = 0.4 + (t < 2.75 ? 0.35 * Math.max(0, 1 - d / 5) : 0); o[0] = o[0] * k + (s.dent && d < 3 ? 0.5 * (1 - d / 3) : 0); o[1] *= k; o[2] *= k; }
  }
];
/** Running out of time is quieter than burning: only scenes that need no explosion. */
const CALM = ['Blackout', 'Timber', 'Taken', 'Embers', 'Zero gravity'];

export class DeathDirector {
  constructor({ scene, fx, sound, shake, wave, feel, gore = null }) {
    Object.assign(this, { fx, gore, dread: 0, throb: 0, sound, shake, feel, wave: (c, a) => wave(this.c.x, this.c.z, c, a) }); this.bag = []; this.on = false; this.others = []; this.c = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.camP = new THREE.Vector3(); this.camL = new THREE.Vector3(); this.field = new TileField(); this.onTiles = (x, z) => this.field.height(x, z); this.clack = 0; this.aimAt = new THREE.Vector3(); this.old = new THREE.Vector3();
    // One beam of light from the ceiling, and the pool it makes on the floor. Both only glow: two draws, no real light.
    this.lit = { c: { value: new THREE.Color(0.8, 0.95, 1.1) }, k: { value: 0 }, t: { value: 0 } }; const glow = (g, f) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...this.lit, soft: { value: 1 } }, vertexShader: 'varying vec3 p,n,e; void main(){p=position; n=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.); e=-m.xyz; gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 p,n,e; uniform vec3 c; uniform float k,t,soft; void main(){' + f + '}' })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; };
    this.beam = glow(new THREE.CylinderGeometry(0.45, 2, 11, 28, 1, true).translate(0, 5.5, 0), 'float a=atan(p.z,p.x), f=pow(abs(dot(normalize(n),normalize(e))),2.4), s=.72+.28*sin(a*9.+t*.35)*sin(a*5.-t*.22); gl_FragColor=vec4(c*k*f*s*(.05+.11*smoothstep(0.,11.,p.y))*smoothstep(0.,1.2,p.y+.3),1.);');
    this.pool = glow(new THREE.CircleGeometry(2.6, 32).rotateX(-Math.PI / 2).translate(0, 0.075, 0), 'float d=length(p.xz); gl_FragColor=vec4(c*k*soft*.16*smoothstep(2.5,.6,d),1.);');
  }
  pick(cause) {
    if (this.force != null) return this.force; // tests
    // every scene once before any comes back
    if (!this.bag.length) { this.bag = DEATHS.map((_, i) => i); for (let i = this.bag.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } if (this.bag.at(-1) === this.lastPick) this.bag.unshift(this.bag.pop()); }
    let k = this.bag.length - 1; if (cause === 'time') while (k > 0 && !CALM.includes(DEATHS[this.bag[k]].name)) k--;
    return this.lastPick = this.bag.splice(k, 1)[0];
  }
  /** star: { avatar, player } the camera follows; extras: other fallen players. which forces one scene (tests). Returns seconds until the results card. */
  start(star, extras, cause, which = null) {
    this.stop(); let n = which ?? this.pick(cause);
    const d = this.def = DEATHS[n], p = star.player; for (const e of [star, ...extras]) if (e.avatar.shield) e.avatar.shield.visible = false; this.on = true; this.t = 0; this.real = 0; this.done = new Set(); this.star = star; star.avatar.body.visible = true; star.avatar.scene?.(true);
    this.puppet = new Puppet(star.avatar.root, star.avatar.rig); const b = this.b = this.puppet.body; b.yaw = p.yaw; this.cause = cause;
    Object.assign(this, { yaw: p.yaw, scale: 1, light: 1, flash: 0, fov: 50, follow: 10, roll: 0, blur: 0.4, free: false, no: -1, u: 0, from: 0, va: 0, since: 0, landT: 0, hold: 0, ink: 0, ramp: 1, rampT: 1, speed: 1, step: 0, pulse: 1, gap: 0.85, noir: 1, cut: -30, slammed: 0, down: 0, dent: 0, side: 1, landed: false, first: true, dt: 0, dread: 0, throb: 0, rub: 0, fell: 0, claw: 0, gone: false, drop: 0, blot: 0, wet: 0, wetNo: 0 });
    if (this.gore) { this.gore.g = 20; this.gore.ground = (x, z) => this.b.ground(x, z); }
    this.f = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)); this.r = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)); this.a0 = p.yaw + 0.6;
    b.center(this.c); this.vel.set(p.vx, 0, p.vz); this.home = { x: this.c.x, z: this.c.z };
    this.field.reset(); this.clack = 0; b.ground = this.onTiles;
    b.push(p.vx * 0.3, 0, p.vz * 0.3); d.start(this);
    this.extras = extras; this.others = extras.map(e => { e.avatar.scene?.(true); const q = new Puppet(e.avatar.root, e.avatar.rig); e.avatar.body.visible = true; q.body.yaw = e.player.yaw; q.body.ground = this.onTiles; q.body.goal = q.body.shape(LIMP); q.body.muscle = 0.01; q.body.push(rnd(-1, 1), 0, rnd(-1, 1), [J.head, J.neck, J.shL, J.shR]); return q; });
    this.lit.c.value.setRGB(...(d.beam || [0.8, 0.95, 1.1])); this.hit(d.name === 'Eruption' || cause === 'hearts' ? 0.8 : 0.4); return d.time;
  }
  stop() { if (!this.on) return; this.on = false; this.beam.visible = this.pool.visible = false; this.puppet.restore(); this.others.forEach(o => o.restore()); this.others = []; for (const e of [this.star, ...this.extras]) e.avatar.scene?.(false); }
  // ---- helpers the scenes use ----
  pose(a, m) { this.b.goal = this.b.shape(a); this.b.muscle = m; }
  set(a) { this.b.goal = this.b.shape(a); }
  at(t, fn) { if (this.t >= t && !this.done.has(t)) { this.done.add(t); fn(); } }
  /** Runs fn the first time the trunk or head hits the floor hard, or the body is simply down. */
  land(fn) { if (!this.landed && (this.t > 0.3 && this.c.y < 0.58 || this.b.hits.some(h => !h.wall && (h.i < 2 || h.i > 11 || h.i === 6 || h.i === 7)))) { this.landed = true; this.landT = this.t; this.field.kick(this.c.x, this.c.z, -3.5, 1.7); fn(); this.spill(this.def.wound?.land); this.hit(0.7); } }
  /** A blow: the picture stands still for an instant, then time runs up to speed again. k = 0..1 how hard. */
  hit(k) { this.hold = 0.05 + 0.09 * k; this.ink = this.calm ? 0 : this.hold; this.ramp = 0; this.rampT = 0.25 + 0.75 * k; this.sound('blow', k); if (this.t > 0) this.feel?.('thud', k); }
  // ---- blood; every one of these does nothing when it is turned off ----
  /** Blood out of a joint. v: speed, wide: 0 a jet, 1 all around, dir: which way (else away from the middle of the body). */
  gush(j, n, v, wide = 0.5, up = 2, dir = null) {
    const g = this.gore; if (!g?.on) return; const p = this.b.p[j], x = dir ? dir.x * v : (p.x - this.c.x) * v + this.vel.x * 0.25, z = dir ? dir.z * v : (p.z - this.c.z) * v + this.vel.z * 0.25;
    g.jet(p.x, p.y, p.z, x, up, z, n, wide * v / Math.max(1, Math.hypot(x, up, z)), 0.021); if (n > 20) g.mist(p.x, p.y, p.z, 2 + (n >> 4), 0.42);
  }
  lumps(j, n) { const p = this.b.p[j]; this.gore?.lumps(p.x, p.y, p.z, n, 4.5, 7); }
  lens(k) { this.gore?.splash(k); }
  squelch(k) { if (this.gore?.on) this.sound('gore', k); }
  /** The body meets the floor: a splat under the wound, a flat ring of drops, mist, a wet sound. k: how hard. */
  spill(k) {
    const g = this.gore, w = this.def.wound; if (!g?.on || !w || !k) return; const p = this.b.p[w.j], a0 = Math.atan2(this.vel.z, this.vel.x);
    g.stamp(p.x, p.z, 0.55 + 0.75 * k, { much: 1, angle: a0, long: 1.25 }); g.stamp(this.c.x, this.c.z, 0.4 + 0.6 * k, { much: 0.9 }); const n = Math.round(18 + 46 * k);
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(1.5, 3 + 4.5 * k); g.add(p.x + Math.cos(a) * 0.15, Math.max(0.12, p.y), p.z + Math.sin(a) * 0.15, Math.cos(a) * v + this.vel.x * 0.2, rnd(0.8, 2 + 3.4 * k), Math.sin(a) * v + this.vel.z * 0.2, rnd(0.006, 0.014 + 0.012 * k)); }
    g.mist(p.x, 0.35, p.z, 2 + Math.round(4 * k), 0.5); if (k > 0.7) g.lumps(p.x, 0.3, p.z, Math.round(4 * k), 3.5, 4); if (this.camP.distanceTo(p) < 4.5 || k > 0.7) g.splash(0.45 + 0.4 * k); this.squelch( k);
  }
  /** What goes on by itself: clothes soak, drops fall on the way, a sliding body smears, a lying one makes a pool. */
  bleed(dt) {
    const g = this.gore, w = this.def.wound; if (!g?.on || !w) return; const t = this.t - (w.from || 0), p = this.b.p[w.j]; if (t < 0 || this.gone) return;
    this.wet = Math.min(1, this.wet + dt * 0.45); this.star.avatar.stain?.(w.stain, 0.25 + 0.75 * ease(this.wet));
    if (w.trail && !this.landed && Math.random() < dt * w.trail) g.add(p.x + rnd(-0.08, 0.08), p.y, p.z + rnd(-0.08, 0.08), this.vel.x * 0.5 + rnd(-0.5, 0.5), this.vel.y * 0.5, this.vel.z * 0.5 + rnd(-0.5, 0.5), rnd(0.007, 0.02));
    const v = Math.hypot(this.vel.x, this.vel.z), low = p.y - this.b.ground(p.x, p.z) < 0.42;
    if (low && v > 0.7 && (this.drop += v * dt) > 0.13) { this.drop = 0; for (const j of [w.j, J.hiL]) { const q = this.b.p[j]; g.stamp(q.x + rnd(-0.05, 0.05), q.z + rnd(-0.05, 0.05), rnd(0.14, 0.24), { soft: true, much: rnd(0.25, 0.5), angle: Math.atan2(this.vel.z, this.vel.x), long: 2 }); } }
    if (!this.fell && (this.landed || this.t > 0.4 && this.c.y < 0.62)) { this.fell = this.t; if (!this.landed) this.spill(w.land); } // some bodies sink down without a blow
    if (!this.fell || !w.pool) return; const lain = this.t - this.fell;
    // The pool: soft blobs that add up, thrown a little further out each time, more to one side than to the other.
    if (lain > 0.3 && (this.blot += dt) > 0.07) { this.blot = 0; const far = w.pool * 0.85 * (1 - Math.exp(-(lain - 0.25) * 0.8)), a = rnd(0, 6.283), r = far * Math.sqrt(Math.random()); g.stamp(p.x + Math.cos(a) * r + this.r.x * far * 0.35, p.z + Math.sin(a) * r + this.r.z * far * 0.35, rnd(0.24, 0.42), { soft: true, much: 0.26 }); }
    if (lain > 1.2 && Math.random() < dt * 1.6) this.sound('drip', 0.8);
  }
  burst(c, n, sp, up = 8) { this.fx.burst(this.c.x, Math.max(0.15, this.c.y - 0.6), this.c.z, c, n, sp, 0.12, up); }
  pos(x, y, z) { this.camP.set(this.c.x + x, this.c.y + y, this.c.z + z); }
  fixed(x, y, z) { this.camP.set(x, y, z); }
  look(x, y, z) { this.camL.set(this.c.x + x, this.c.y + y, this.c.z + z); }
  aim(x, y, z) { this.camL.set(x, y, z); }

  /** Feet that run into a scene which is played standing still come to rest first. */
  brake(t) { if (t > 0.9) return; for (let i = 0; i < 14; i++) { const p = this.b.p[i], q = this.b.q[i]; q.x += (p.x - q.x) * 0.16; q.z += (p.z - q.z) * 0.16; } this.home.x = this.c.x; this.home.z = this.c.z; }
  // ---- camera ----
  /** Next shot: a cut, seen from around the given angle (0 = +z), turned aside if a wall is in the way of the wanted distance. */
  shot(i, angle, dist) { if (i !== this.no) { this.no = i; this.from = this.t; this.first = true; this.roll = 0; this.free = false; this.follow = 10; let best = -1e9; for (const o of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.2, -2.2]) { const k = this.room(angle + o, dist) - Math.abs(o) * 1.3; if (k > best) { best = k; this.va = angle + o; } } } this.u = this.t - this.from; }
  /** How far the camera can go from the body in that direction, at most want. */
  room(a, want) { const x = Math.sin(a), z = Math.cos(a), c = this.c, far = (d, p, lo, hi) => d > 1e-3 ? (hi - p) / d : d < -1e-3 ? (lo - p) / d : 99; return Math.max(2.7, Math.min(want, far(x, c.x, -8, 8), far(z, c.z, -12.4, 23))); }
  /** H units of height fill the picture. up = camera above the target, y = aim above it, head 1 = the face, 0 = the hips. */
  lens(H, dist, up, y = 0, head = 0, turn = 0) { const a = this.va + turn, d = this.room(a, dist), h = this.target(head); this.camP.set(h.x + Math.sin(a) * d, h.y + up, h.z + Math.cos(a) * d); this.camL.set(h.x, h.y + y, h.z); this.fov = clamp(Math.atan(H / 2 / d) * 114.6, 12, 78); this.blur = clamp(2.6 / H, 0.3, 1); }
  /** The same with the camera close to the floor. */
  low(H, dist, height, head = 0, turn = 0) { this.lens(H, dist, 0, 0, head, turn); this.camP.y = height; }
  /** Straight down from above, rising from a to b units. */
  top(a, b, secs, spin) { const k = ease(this.u / secs), w = this.va + spin * k; this.camP.set(this.c.x + Math.sin(w) * 0.8, Math.max(0, this.c.y) + a + (b - a) * k, this.c.z + Math.cos(w) * 0.8); this.camL.copy(this.c); this.fov = 46; this.blur = 0.45; }
  /** The whole dark hall with one small figure in it. */
  wide(a, b, secs) { const k = ease(this.u / secs), c = this.c, z = c.z > 0 ? -1 : 1; this.camP.set(c.x > 0 ? -7.4 : 7.4, 5.4 + k, c.z + z * 9); this.camL.copy(c); const d = this.camP.distanceTo(c); this.fov = clamp(Math.atan((a + (b - a) * k) / 2 / d) * 114.6, 20, 70); this.blur = 0.35; }
  target(head) { return this.aimAt.copy(this.c).lerp(this.b.v[J.head], head); }

  /** real: seconds. Scripts run in real time too, except while a blow holds the picture; slow motion only slows the physics. */
  update(real) {
    if (!this.on) return; const rdt = this.step = this.hold > 0 ? 0 : real; this.hold = Math.max(0, this.hold - real); this.ink = Math.max(0, this.ink - real); this.flash = Math.max(0, this.flash - real * 4); const d = this.def;
    this.t += rdt; this.ramp = Math.min(1, this.ramp + rdt / this.rampT);
    if (rdt > 0) {
      const old = this.old.copy(this.c); this.dt = rdt * this.scale * (0.2 + 0.8 * ease(this.ramp)); d.tick(this, this.t, this.dt); this.speed = this.scale * (0.2 + 0.8 * ease(this.ramp)); 
      // Tiles first, with the blows of the step before, so the body always meets them where they are now.
      let hard = this.field.load(this.b, this.dt); for (const o of this.others) hard = Math.max(hard, this.field.load(o.body, this.dt)); this.field.step(this.dt); if (hard > 5 && this.t > this.clack) { this.clack = this.t + 0.09; this.sound('tile', Math.min(1, hard / 16)); }
      if (!this.gone) this.b.step(this.dt); this.b.seen(this.c); if (this.dt > 0) this.vel.lerp(old.subVectors(this.c, old).divideScalar(this.dt), 0.3);
      this.puppet.apply(this.dt); for (const o of this.others) { o.body.step(this.dt); o.apply(this.dt); }
      this.star.avatar.burn?.(this.cut); if (d.out != null && this.t >= d.out || this.landed || this.slammed) this.star.avatar.eyes?.(true);
      this.star.avatar.face?.dying(rdt); for (const e of this.extras) { if (this.t > 0.6) e.avatar.eyes?.(true); e.avatar.face?.dying(rdt); }
      // The heart, slower and fainter every time, and dust hanging in the beam.
      if (this.t > this.pulse && this.t < d.time) { const k = clamp(1.15 - this.t / d.time, 0.2, 1); this.sound('heart', k); this.feel?.('pulse', k); this.pulse = this.t + this.gap; this.gap *= 1.2; this.throb = k; }
      this.throb *= Math.exp(-rdt * 5); this.dread = this.gore?.on ? ease((this.t - 0.3) / d.time) : 0; this.bleed(this.dt);
      if (this.gore?.on) for (const o of this.others) if (this.t > 1.6 && this.t < 5 && Math.random() < this.dt * 7) { const p = o.body.p[J.neck], a = rnd(0, 6.283), r = 0.32 * Math.random() * ease((this.t - 1.6) / 3); this.gore.stamp(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, rnd(0.18, 0.28), { soft: true, much: 0.24 }); }
      if (this.t > 0.5 && Math.random() < 0.35) this.fx.spark(this.c.x + rnd(-1.3, 1.3), rnd(0.3, 5), this.c.z + rnd(-1.3, 1.3), rnd(-0.1, 0.1), rnd(-0.12, 0.1), rnd(-0.1, 0.1), MOTE, rnd(0.012, 0.03), 2.4, 0);
    }
    this.since = this.landed ? this.t - this.landT : 0; d.cam(this, this.t); if (!this.free) this.keepInside(this.camP);
    if (!this.calm) { const w = this.t * 1.1, a = 0.012 * Math.min(6, this.camP.distanceTo(this.camL)); this.camP.x += Math.sin(w * 1.3) * a * 0.5; this.camP.y += Math.sin(w * 1.9 + 1) * a * 0.4; this.camL.y += Math.sin(w * 1.1 + 2) * a * 0.3; } // somebody is holding this camera
    const on = clamp((this.t - 0.25) / 0.7, 0, 1) * clamp(1 - (this.c.y - 1.5) * 0.8, 0, 1) * (d.name === 'Blackout' ? 1.3 : 1) * (this.gone ? 0 : 1); this.lit.k.value = on; this.pool.material.uniforms.soft.value = this.gore?.on ? 0.1 : 1; // white light on top would bleach the blood
    this.lit.t.value = this.t; for (const m of [this.beam, this.pool]) { m.visible = on > 0.01; m.position.set(this.c.x, 0, this.c.z); }
  }
  keepInside(v) { v.x = clamp(v.x, -8.2, 8.2); v.z = clamp(v.z, -12.6, 24); v.y = clamp(v.y, 0.4 + clamp((v.z - 13) / 2.4, 0, 1) * 0.95, 9.6); // above the fallen stones past the front edge, and never inside the body
    const dx = v.x - this.c.x, dz = v.z - this.c.z, l = Math.hypot(dx, dz); if (l < 2.6 && Math.abs(v.y - this.c.y) < 2.4) { const k = l > 0.1 ? 2.6 / l : 0; v.x = clamp(this.c.x + (k ? dx * k : 2.6 * (this.c.x > 0 ? -1 : 1)), -8.2, 8.2); v.z = clamp(this.c.z + dz * (k || 1), -12.6, 24); if (Math.hypot(v.x - this.c.x, v.z - this.c.z) < 2) v.y = Math.max(v.y, this.c.y + 2.4); } }
  /** o = [r, g, b, height] of one tile, changed in place. Returns false when the default red flood should show. */
  tile(o, x, z) { if (!this.on || !this.def.tile) return false; this.def.tile(this, o, x, z, this.t); return true; }
  /** What the physics does to tile n: its height, and a glow where it is pressed or shaken. */
  react(o, n) { const h = this.field.h[n], g = Math.min(1.5, Math.abs(this.field.v[n]) * 0.2 + Math.max(0, -h) * 1.6) * (this.calm ? 0.4 : 1); o[3] += h; o[0] += g * 1.25; o[1] += g * 0.12; o[2] += g * 0.05; }
}
