// Victory emotes: nine short stunts, all our own, written as a few key poses each. Between the keys every joint moves on a damped spring,
// the lowest part of the body always rests on the tiles, whatever touches the floor stays where it is, and jumps follow gravity.
// Drawing only: the rules never see any of it. avatar.js asks for the pose, puts it on the bones, then calls place().
import * as THREE from 'three';
import { ARM, J } from './human.js';

const TAU = Math.PI * 2, PI = Math.PI, G = 36, STEP = 1 / 120;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, tap = x => max(0, sin(x)), wrap = a => Math.atan2(sin(a), cos(a));

// ---------- the nine emotes ----------
// A key: [time, pose]. What a pose does not mention stays as in the key before. Side l is the person's left.
//   y, x, z: hips from standing. hip, sp, ch, hd: [forward, turn, sideways] of hips, back, chest, head. nk: neck.
//   la, ra: arm [forward -, out, elbow -, turn, shoulder up, forearm turn, wrist]. lh, rh: the hand at [x, y, z] beside the upright body, [guess] optional.
//   lf, rf: foot on the ground at [ahead, ankle height, toes down, sideways]. lt, rt: free leg [thigh forward -, knee, toes down, out].
//   r: the whole body [forward, turn, sideways] in radians, around the hips.
// air: [from, to] = off the ground. go(t): sliding speed [sideways, ahead]. more(P, t, s): movement on top; s.N = names, s.beat = the music. cue: [time, what, how hard].
const FIST = [-.25, .22, -.75, -.1, .02], UPV = [-.25, 2.62, -.25, 0, .35], FLAT = .16;
const READY = { y: -.05, x: 0, z: 0, hip: [.06, 0, 0], sp: [.03, 0, 0], ch: [.02, 0, 0], nk: 0, hd: [-.06, 0, 0], la: FIST, ra: FIST, lf: [.07, FLAT, 0, .21], rf: [-.06, FLAT, 0, -.21], r: [0, 0, 0] };
const TUCK = { hip: [.25, 0, 0], sp: [.42, 0, 0], ch: [.30, 0, 0], hd: [.25, 0, 0], lt: [-2.05, 2.25, .5, .10], rt: [-2.05, 2.25, .5, .10], la: [-1.15, .18, -1.05, -.2], ra: [-1.15, .18, -1.05, -.2] };
const SQUAT = { y: -.40, z: -.06, hip: [.62, 0, 0], sp: [.22, 0, 0], ch: [.10, 0, 0], nk: -.1, hd: [-.42, 0, 0], lf: [.05, FLAT, 0, .23], rf: [.0, FLAT, 0, -.23] };
const VICTORY = { y: -.03, z: 0, hip: [-.03, 0, 0], sp: [-.08, 0, 0], ch: [-.16, 0, 0], nk: -.05, hd: [-.22, 0, 0], la: UPV, ra: UPV, lf: [.04, FLAT, 0, .27], rf: [.02, FLAT, 0, -.27] };
const PUSHOFF = { y: .05, z: 0, hip: [-.02, 0, 0], sp: [-.06, 0, 0], ch: [-.12, 0, 0], hd: [-.10, 0, 0], lf: [-.02, .30, .75, .20], rf: [-.02, .30, .75, -.20] };
const HANDS_DOWN = { lh: [.27, 2.66, .22, -2.3, .5, -1.3], rh: [-.27, 2.66, .22, -2.3, .5, -1.3] };          // beside the head, for headstands
const LONG = { la: [-3.02, .60, -.06, 0, .32, 0, -.9], ra: [-3.02, .60, -.06, 0, .32, 0, -.9] };             // straight overhead, wrists bent: a handstand

const CROSSED = { y: -.05, z: 0, hip: [-.04, 0, .03], sp: [-.05, 0, 0], ch: [-.10, .10, 0], nk: 0, hd: [-.12, -.18, .10], lh: [-.17, 1.93, .25, -.8, .3, -2.0, .8], rh: [.17, 1.84, .27, -.8, .3, -2.0, .8], lf: [.12, FLAT, 0, .27], rf: [-.04, FLAT, 0, -.24] };
const BOW = { y: -.10, z: -.14, hip: [.95, 0, 0], sp: [.22, 0, 0], ch: [.10, 0, 0], nk: .1, hd: [.15, 0, 0], ra: [-.75, .05, -1.75, -.6], la: [.35, 1.45, -.35, 0, .1], lf: [.30, FLAT, 0, .14], rf: [-.12, FLAT, 0, -.2] };
const NUMBER_ONE = { y: -.06, z: 0, hip: [-.03, 0, -.06], sp: [-.05, 0, .05], ch: [-.10, .15, .05], nk: 0, hd: [-.30, .1, .08], la: [-2.95, .75, -.12, 0, .35], ra: [.15, .75, -1.9, .3], lf: [.10, FLAT, 0, .24], rf: [-.06, FLAT, 0, -.27] };

export const EMOTES = [
  { name: 'Sky flip', time: 3.7, air: [[.62, 1.32]], cue: [[1.32, 'land', .8], [2.05, 'yes', .5], [2.5, 'yes', .5]],
    keys: [[0, READY], [.40, { ...SQUAT, la: [1.0, .22, -.25], ra: [1.0, .22, -.25] }], [.60, { ...PUSHOFF, la: [-2.85, .6, -.2, 0, .3], ra: [-2.85, .6, -.2, 0, .3], r: [-.06, 0, 0] }], [.82, { ...TUCK, r: [-1.75, 0, 0] }], [1.08, { r: [-4.75, 0, 0] }],
      [1.24, { hip: [.18, 0, 0], sp: [.12, 0, 0], ch: [.05, 0, 0], hd: [.2, 0, 0], lt: [-.62, .62, .1, .12], rt: [-.62, .62, .1, .12], la: [-1.2, .75, -.3], ra: [-1.2, .75, -.3], r: [-6.0, 0, 0] }], [1.44, { ...SQUAT, y: -.52, la: [-1.25, .55, -.35], ra: [-1.25, .55, -.35], r: [-TAU, 0, 0] }],
      [1.85, VICTORY], [3.2, VICTORY], [3.7, READY]],
    more(P, t, s) { const k = ease(1.8, 2, t) * ease(3.3, 3, t), h = abs(sin((t - 1.85) * 7)); s.arm(P, 0, -.1 * k * h, 0, -1.2 * k * h); s.arm(P, 1, -.1 * k * h, 0, -1.2 * k * h); P[s.N.y] -= .10 * k * h; s.knees(P, .10 * k * h); } },

  { name: 'Drill head', time: 5.4, cue: [[1.05, 'dust', .3], [4.55, 'land', .6]],
    keys: [[0, READY], [.55, { y: -.78, z: -.12, hip: [1.45, 0, 0], sp: [.35, 0, 0], ch: [.2, 0, 0], nk: 0, hd: [.1, 0, 0], ...HANDS_DOWN, lf: [.02, .24, .5, .18], rf: [-.10, .24, .5, -.18] }],
      [.95, { hip: [.55, 0, 0], sp: [.10, 0, 0], ch: [.05, 0, 0], hd: [0, 0, 0], lt: [-1.55, 1.7, .6, .12], rt: [-1.55, 1.7, .6, .12], r: [2.45, 0, 0] }], [1.35, { hip: [.05, 0, 0], sp: [0, 0, 0], ch: [0, 0, 0], lt: [-.25, .25, .9, .35], rt: [.05, .35, .9, .35], r: [PI, .5, 0] }],
      [1.75, { lt: [-.35, .10, 1, .85], rt: [.25, .15, 1, .85], la: [-.9, 1.15, -1.25], ra: [-.9, 1.15, -1.25], r: [PI, 3.2, 0] }], [2.4, { lt: [-.1, 1.5, 1, .55], rt: [-.1, 1.5, 1, .55], r: [PI, 9.2, 0] }], [2.95, { lt: [.35, .10, 1, .9], rt: [-.35, .10, 1, .9], r: [PI, 14, 0] }],
      [3.55, { ...HANDS_DOWN, lt: [-.2, .4, .9, .3], rt: [-.2, .4, .9, .3], r: [PI, 18.2, 0] }], [3.95, { hip: [.55, 0, 0], sp: [.15, 0, 0], lt: [-1.6, 1.7, .5, .12], rt: [-1.6, 1.7, .5, .12], r: [2.5, 3 * TAU, 0] }],
      [4.35, { y: -.78, z: -.12, hip: [1.45, 0, 0], sp: [.35, 0, 0], ch: [.2, 0, 0], lf: [.02, .24, .5, .20], rf: [-.06, .24, .5, -.20], r: [0, 3 * TAU, 0] }], [4.80, CROSSED], [5.15, CROSSED], [5.4, READY]] },

  { name: 'Broken robot', time: 5.2, stiff: 2.2, cue: [[.5, 'servo', .4], [1.0, 'servo', .4], [1.5, 'servo', .4], [2.0, 'servo', .4], [2.5, 'servo', .4], [3.0, 'servo', .7], [4.35, 'land', .4]],
    keys: (() => { const k = [[0, READY]], hold = (t, p) => { const from = k.at(-1)[1]; k.push([t, from], [t + .12, { ...from, ...p }]); }, sq = { y: -.05, hip: [0, 0, 0], sp: [0, 0, 0], lf: [.0, FLAT, 0, .2], rf: [.0, FLAT, 0, -.2] };
      hold(.35, { ...sq, la: [0, 1.5, -1.57, 0], ra: [0, 1.5, -1.57, 0], hd: [0, 0, 0], ch: [0, 0, 0] }); hold(.85, { la: [-1.55, 1.5, -1.57, 0], ra: [1.15, 1.45, -1.57, 0], ch: [0, .45, 0], hd: [0, .7, 0] }); hold(1.35, { ra: [-1.55, 1.5, -1.57, 0], la: [1.15, 1.45, -1.57, 0], ch: [0, -.45, 0], hd: [0, -.7, 0] });
      hold(1.85, { la: [-1.57, .05, 0, 0], ra: [0, .10, -1.57, 0], ch: [0, 0, .18], hd: [0, 0, .32], rf: [.22, .40, .2, -.2] }); hold(2.35, { ra: [-1.57, .05, 0, 0], la: [0, .10, -1.57, 0], ch: [0, 0, -.18], hd: [0, 0, -.32], rf: [0, FLAT, 0, -.2], lf: [.22, .40, .2, .2] });
      k.push([2.85, k.at(-1)[1]], [3.10, { ...k.at(-1)[1], ...sq, y: -.16, z: -.10, hip: [.75, 0, .06], sp: [.45, 0, 0], ch: [.40, 0, .06], nk: .3, hd: [.55, 0, .15], la: [-1.75, .08, -.10, 0], ra: [-1.75, .08, -.10, 0] }]); k.push([4.15, k.at(-1)[1]], [4.32, { ...k.at(-1)[1], ...VICTORY }], [4.75, VICTORY], [5.2, READY]); return k; })(),
    more(P, t, s) { const N = s.N, off = ease(3.1, 3.2, t) * ease(4.1, 4.0, t), j = ease(3.7, 4.1, t) * off, e = Math.exp(-max(0, t - 3.1) * 1.6); // power cut: the arms swing out, then a shiver before the restart
      s.arm(P, 0, .5 * off * e * sin((t - 3.1) * 9), 0, 0); s.arm(P, 1, -.5 * off * e * sin((t - 3.1) * 9), 0, 0); P[N.chY] += j * .12 * sin(t * 61); P[N.hdZ] += j * .2 * sin(t * 53); P[N.hdY] += j * .2 * sin(t * 47); } },

  { name: 'Caterpillar', time: 5.4, go: t => [0, ease(1.35, 1.6, t) * ease(3.6, 3.3, t) * .75], cue: [[.95, 'dust', .5], [4.45, 'land', .5]],
    keys: [[0, READY], [.45, { y: -.80, z: -.10, hip: [1.40, 0, 0], sp: [.30, 0, 0], ch: [.15, 0, 0], nk: -.2, hd: [-.45, 0, 0], lh: [.27, 2.45, .62, -2, .3, -.6], rh: [-.27, 2.45, .62, -2, .3, -.6], lf: [.0, .26, .55, .16], rf: [-.05, .26, .55, -.16] }],
      [.80, { y: 0, z: 0, hip: [.10, 0, 0], sp: [.0, 0, 0], ch: [-.05, 0, 0], lh: [.30, 2.08, .74, -1.5, .2, -.4], rh: [-.30, 2.08, .74, -1.5, .2, -.4], lt: [-.05, .15, -.1, .06], rt: [-.05, .15, -.1, .06], r: [1.30, 0, 0] }], [1.15, { hip: [0, 0, 0], sp: [-.12, 0, 0], ch: [-.18, 0, 0], nk: -.25, hd: [-.45, 0, 0], lh: [.36, 2.02, .24, -.6, .6, -1.9], rh: [-.36, 2.02, .24, -.6, .6, -1.9], lt: [.05, .2, 1.1, .06], rt: [.05, .2, 1.1, .06], r: [PI / 2, 0, 0] }],
      [3.7, {}], [4.0, { hip: [.35, 0, 0], lh: [.30, 2.10, .72, -1.5, .2, -.4], rh: [-.30, 2.10, .72, -1.5, .2, -.4], lt: [-.4, .3, -.1, .1], rt: [-.4, .3, -.1, .1], r: [1.15, 0, 0] }], [4.35, { ...SQUAT, y: -.62, z: -.1, hip: [1.0, 0, 0], la: [-1.6, .3, -.3], ra: [-1.6, .3, -.3], r: [0, 0, 0] }], [4.75, NUMBER_ONE], [5.05, NUMBER_ONE], [5.4, READY]],
    more(P, t, s) { const N = s.N, k = ease(1.15, 1.6, t) * ease(3.75, 3.4, t), a = (t - 1.2) * TAU * 1.25; // one wave runs from the chest to the feet
      P[N.rx] += -.15 * k * sin(a); P[N.chX] += -.20 * k * sin(a + .4); P[N.spX] += -.24 * k * sin(a); P[N.hipX] += .10 * k * sin(a - .9); P[N.hdX] += -.25 * k * sin(a + .8);
      for (const i of [0, 1]) { P[N.tX0 + i] += k * (.20 - .30 * sin(a - .3)); P[N.sX0 + i] += k * (.40 - .45 * sin(a - .9)); s.arm(P, i, -.30 * k * tap(a), 0, 1.1 * k * tap(a)); } } },

  { name: 'Cyclone kick', time: 4.3, stiff: 1.6, air: [[.92, 1.56]], cue: [[1.22, 'whoosh', 1], [1.56, 'land', .6], [2.2, 'whoosh', .4], [2.5, 'whoosh', .4], [2.92, 'whoosh', .6]],
    keys: [[0, READY], [.40, { y: -.22, hip: [.10, -.3, 0], ch: [.05, -.5, 0], hd: [-.05, .5, 0], la: [-1.1, .3, -1.5], ra: [-.6, .3, -1.8], lf: [.30, FLAT, 0, .16], rf: [-.36, .20, .2, -.2], r: [0, -.25, 0] }], [.72, { ...SQUAT, y: -.40, ch: [.1, .3, 0], la: [.3, .8, -.6], ra: [-.3, 1.0, -.6], rf: [.22, FLAT, 0, -.16], lf: [-.20, .22, .4, .2], r: [0, .7, 0] }],
      [.92, { ...PUSHOFF, ch: [0, .3, 0], la: [-1.6, .5, -.8], ra: [-1.2, .7, -.8], lt: [-1.5, 1.6, .5, .1], rf: [0, .32, .8, -.12], r: [0, 2.0, 0] }], [1.12, { hip: [-.10, 0, .30], sp: [0, 0, .12], ch: [0, .3, .05], hd: [0, .6, -.25], lt: [-.9, 1.9, .6, .1], rt: [-1.8, 1.8, .4, .5], la: [-.5, 1.0, -1.2], ra: [-.2, .9, -.9], r: [0, 4.0, 0] }],
      [1.22, { hip: [-.25, 0, .42], rt: [-1.95, .03, -.2, .55], r: [0, 4.65, 0] }], [1.38, { r: [0, 5.55, 0] }], [1.50, { hip: [.05, 0, .08], ch: [.05, .1, 0], rt: [-.75, .9, .2, .3], lt: [-.35, .4, .4, .12], r: [0, 5.95, 0] }], [1.74, { y: -.44, z: 0, hip: [.30, -.2, 0], sp: [.10, 0, 0], ch: [.08, -.2, 0], hd: [-.2, .4, 0], la: [-1.35, .25, -1.55], ra: [-1.05, .25, -2.15], lf: [.34, FLAT, 0, .2], rf: [-.38, FLAT, .0, -.24], r: [0, TAU, 0] }],
      [2.08, { y: -.24, hip: [.1, -.2, 0] }], [2.22, { la: [-1.52, .08, -.08, -.3, .15], ch: [.08, -.6, 0], hd: [-.1, .6, 0] }], [2.38, { la: [-1.3, .25, -1.8] }], [2.52, { ra: [-1.52, .02, -.08, -.3, .15], ch: [.12, .55, 0], hip: [.1, .15, 0], hd: [-.1, -.5, 0] }], [2.72, { y: -.42, ra: [-.2, .3, -1.7], la: [-1.3, .25, -1.8], ch: [.2, -.5, 0], hd: [-.1, .4, 0], rf: [-.30, .20, .2, -.22] }],
      [2.95, { y: .02, hip: [-.05, .2, 0], ch: [-.15, .45, 0], hd: [-.25, -.2, 0], ra: [-2.7, .5, -.35, 0, .35], la: [-.3, .3, -1.8], rf: [-.14, .32, .8, -.2] }], [3.45, { ch: [-.12, .35, 0] }], [4.3, READY]] },

  { name: 'Upside bike', time: 6.3, go: t => [0, ease(1.6, 2, t) * ease(4.2, 3.8, t) * -.55], cue: [[.8, 'dust', .3], [5.05, 'land', .6]],
    keys: [[0, READY], [.35, { y: -.10, hip: [.1, 0, 0], ch: [-.05, 0, 0], ...LONG, lf: [.45, FLAT, -.05, .12], rf: [-.42, .26, .5, -.14], hd: [-.1, 0, 0] }], [.75, { y: -.42, hip: [1.45, 0, 0], sp: [.15, 0, 0], ch: [.05, 0, 0], hd: [-.35, 0, 0], lf: [.10, FLAT, 0, .12], rt: [.35, .1, .7, .05], r: [.45, 0, 0] }],
      [1.10, { y: 0, hip: [.20, 0, 0], sp: [0, 0, 0], ch: [0, 0, 0], hd: [-.45, 0, 0], lt: [-1.15, .5, .7, .06], rt: [.35, .15, .9, .06], r: [2.55, 0, 0] }], [1.5, { hip: [0, 0, 0], sp: [-.05, 0, 0], ch: [-.05, 0, 0], lt: [-.25, .5, .9, .08], rt: [.15, .5, .9, .08], r: [PI + .05, 0, 0] }],
      [4.2, { r: [PI + .05, 0, 0] }], [4.55, { hip: [.35, 0, 0], sp: [.1, 0, 0], lt: [-1.5, .35, .5, .08], rt: [-1.3, .35, .5, .08], r: [2.45, 0, 0] }], [4.95, { ...SQUAT, y: -.50, z: -.05, hip: [1.35, 0, 0], sp: [.3, 0, 0], la: [-2.2, .2, -.2], ra: [-2.2, .2, -.2], r: [0, 0, 0] }], [5.25, { y: -.04, hip: [0, 0, 0], sp: [0, 0, 0], ch: [0, 0, 0], hd: [0, 0, 0], ra: [-.75, .3, -1.2], la: [.1, 1.3, -.3] }], [5.55, BOW], [5.85, BOW], [6.3, READY]],
    more(P, t, s) { const N = s.N, k = ease(1.3, 1.8, t) * ease(4.35, 4.0, t), a = t * TAU * 1.5, b = t * TAU * 1.1; // legs pedal, hands take small steps
      for (const i of [0, 1]) { const q = a + i * PI, h = tap(b + i * PI); P[N.tX0 + i] += k * (-.62 + .62 * cos(q)); P[N.sX0 + i] += k * (.55 + .62 * sin(q)); P[N.aX0 + i] += -.3 * k * sin(q); s.arm(P, i, .22 * k * h, .05 * k * h, -.62 * k * h); }
      P[N.rz] += .075 * k * sin(b); P[N.spZ] -= .05 * k * sin(b); } },

  { name: 'Big ape', time: 5.0, air: [[2.98, 3.42]], cue: [[1.9, 'roar', 1], [3.42, 'slam', 1]],
    keys: [[0, READY], [.35, { y: -.34, z: -.04, hip: [.42, 0, 0], sp: [.22, 0, 0], ch: [.12, 0, 0], nk: -.1, hd: [-.30, 0, 0], lh: [.12, 2.10, .30, -.9, 1.0, -2.2], rh: [-.12, 2.10, .30, -.9, 1.0, -2.2], lf: [.05, FLAT, 0, .36], rf: [.05, FLAT, 0, -.36] }], [1.55, {}],
      [1.95, { y: -.22, hip: [.08, 0, 0], sp: [-.18, 0, 0], ch: [-.32, 0, 0], nk: -.2, hd: [-.50, 0, 0], la: [.35, 1.55, -.75, .3, .15], ra: [.35, 1.55, -.75, .3, .15] }], [2.55, {}], [2.82, { ...SQUAT, y: -.52, lf: [.05, FLAT, 0, .34], rf: [.05, FLAT, 0, -.34], la: [.7, .5, -.5], ra: [.7, .5, -.5] }],
      [2.98, { ...PUSHOFF, lf: [0, .3, .75, .3], rf: [0, .3, .75, -.3], la: [-2.9, .75, -.7, 0, .3], ra: [-2.9, .75, -.7, 0, .3] }], [3.22, { hip: [.1, 0, 0], sp: [-.1, 0, 0], ch: [-.15, 0, 0], lt: [-1.2, 1.7, .4, .35], rt: [-1.2, 1.7, .4, .35] }],
      [3.50, { y: -.74, z: -.18, hip: [1.05, 0, 0], sp: [.40, 0, 0], ch: [.22, 0, 0], nk: -.15, hd: [-.55, 0, 0], la: [-1.42, .22, -.50], ra: [-1.42, .22, -.50], lf: [.08, FLAT, 0, .36], rf: [.08, FLAT, 0, -.36] }], [3.80, {}],
      [4.15, { y: -.12, z: 0, hip: [0, 0, 0], sp: [-.05, 0, 0], ch: [-.18, .15, 0], nk: 0, hd: [-.05, .5, 0], la: [-1.45, 1.50, -2.0, 0, .12], ra: [-1.45, 1.50, -2.0, 0, .12], lf: [.0, FLAT, 0, .30], rf: [.0, FLAT, 0, -.30] }], [4.65, { hd: [-.05, -.5, 0], ch: [-.18, -.12, 0] }], [5.0, READY]],
    more(P, t, s) { const N = s.N, k = ease(.35, .5, t) * ease(1.6, 1.45, t), a = t * TAU * 2.9, r = ease(1.85, 1.95, t) * ease(2.6, 2.5, t); // fists on the chest in turns, then a roar that shakes the body
      s.arm(P, 0, -.42 * k * tap(a), .35 * k * tap(a), .55 * k * tap(a)); s.arm(P, 1, -.42 * k * tap(a + PI), .35 * k * tap(a + PI), .55 * k * tap(a + PI)); P[N.chY] += .10 * k * sin(a); P[N.hipZ] += .07 * k * sin(a * .5); P[N.hdY] += .14 * k * sin(a * .5) + r * .30 * sin((t - 1.9) * 6); P[N.chX] += r * .03 * sin(t * 57); P[N.hdX] += r * .04 * sin(t * 63); } },

  { name: 'Laughing fit', time: 6.0, air: [[4.66, 5.02]], cue: [[1.32, 'land', .5], [5.02, 'land', .8]],
    keys: [[0, READY], [.35, { y: -.10, hip: [-.05, 0, 0], ch: [-.15, 0, 0], hd: [-.35, 0, 0], rh: [-.05, 1.74, .33, -.5, .3, -1.7], la: [-1.45, .12, -.12, 0, .1], lf: [.05, FLAT, 0, .2] }], [.80, { y: -.22, z: -.10, hip: [.65, 0, 0], sp: [.35, 0, 0], ch: [.2, 0, 0], hd: [.1, 0, 0], lh: [.07, 1.78, .43, -.8, .4, -1.7], rh: [-.07, 1.70, .43, -.8, .4, -1.7] }],
      [1.25, { y: -.92, z: -.25, hip: [.55, 0, 0], sp: [.35, 0, 0], ch: [.2, 0, 0], hd: [.2, 0, 0], lf: [.30, FLAT, 0, .2], rf: [.34, FLAT, 0, -.2], r: [-.30, 0, 0] }], [1.65, { y: 0, z: 0, hip: [0, 0, 0], sp: [.15, 0, 0], ch: [.10, 0, 0], hd: [-.05, 0, 0], lt: [-1.7, 1.5, .3, .15], rt: [-1.45, 1.3, .3, .15], r: [-1.50, 0, 0] }], [3.75, { r: [-1.52, 0, 0] }],
      [4.22, { sp: [.45, 0, 0], ch: [.25, 0, 0], hip: [.1, 0, 0], hd: [.35, 0, 0], lt: [-2.35, .35, .3, .08], rt: [-2.35, .35, .3, .08], lh: [.27, 2.50, .10, -2.4, .6, -1.9], rh: [-.27, 2.50, .10, -2.4, .6, -1.9], r: [-2.25, 0, 0] }], [4.62, { sp: [-.25, 0, 0], ch: [-.25, 0, 0], hip: [-.1, 0, 0], hd: [-.1, 0, 0], lt: [-.15, .35, .3, .15], rt: [-.15, .35, .3, .15], la: [-2.7, .4, -.3], ra: [-2.7, .4, -.3], r: [-1.25, 0, 0] }],
      [4.96, { sp: [-.05, 0, 0], ch: [-.05, 0, 0], lt: [-.35, 1.05, .1, .18], rt: [-.35, 1.05, .1, .18], r: [-.28, 0, 0] }], [5.12, { ...SQUAT, y: -.50, la: [-1.5, .5, -.3], ra: [-1.5, .5, -.3], r: [0, 0, 0] }], [5.5, VICTORY], [5.65, VICTORY], [6.0, READY]],
    more(P, t, s) { const N = s.N, k = ease(.3, .5, t) * ease(4.0, 3.7, t), l = ease(1.6, 1.9, t) * ease(3.95, 3.6, t), a = t * TAU * 4.6, b = (t - 1.6) * 3.4; // giggles all along; on the back the legs kick and the body rolls
      P[N.chX] += .055 * k * sin(a); P[N.hdX] += .07 * k * sin(a + .6); P[N.cl0] += .10 * k * sin(a); P[N.cl1] += .10 * k * sin(a); P[N.hipY] += .52 * l * sin(b); P[N.hdY] += -.35 * l * sin(b);
      for (const i of [0, 1]) { const q = t * TAU * 1.9 + i * PI; P[N.tX0 + i] += .55 * l * sin(q); P[N.sX0 + i] += .55 * l * sin(q + 1.2); } } },

  { name: 'Rocket launch', time: 6.0, air: [[1.45, 2.36]], cue: [[.5, 'smoke', .4], [.8, 'smoke', .6], [1.1, 'smoke', .8], [1.45, 'blast', 1], [1.55, 'jet', 1], [1.65, 'jet', 1], [1.75, 'jet', 1], [2.36, 'slam', 1]],
    keys: [[0, READY], [.45, { ...SQUAT, y: -.42, hip: [.52, 0, 0], la: [.15, .10, -.05, 0, .1], ra: [.15, .10, -.05, 0, .1] }], [1.25, { y: -.62, hip: [.80, 0, 0], hd: [-.35, 0, 0], la: [.55, .14, -.05], ra: [.55, .14, -.05] }], [1.45, { ...PUSHOFF, lh: [.05, 3.0, .10, -3, .1, -.3], rh: [-.05, 3.0, .10, -3, .1, -.3] }],
      [1.62, { hip: [0, 0, 0], sp: [-.04, 0, 0], ch: [-.05, 0, 0], hd: [-.25, 0, 0], lt: [.03, .05, 1.0, .0], rt: [.03, .05, 1.0, .0], r: [0, 2.2, 0] }], [1.95, { r: [0, 9.2, 0] }], [2.18, { la: [-1.0, 1.1, -.4], ra: [.2, 1.3, -.4], lt: [-1.1, 1.3, .2, .2], rt: [-.3, 1.0, .5, .15], hd: [.1, 0, 0], r: [0, 2 * TAU - .4, 0] }],
      [2.44, { y: -.80, z: -.05, hip: [.75, 0, 0], sp: [.35, 0, 0], ch: [.20, -.15, 0], nk: .1, hd: [.35, 0, 0], lf: [.40, FLAT, 0, .26], rt: [-.15, 1.55, .15, .16], ra: [-1.30, .16, -.32], la: [.75, .95, -.35], r: [0, 2 * TAU, 0] }], [3.15, { hd: [.30, 0, 0] }], [3.7, { hd: [-.55, 0, 0], nk: -.2 }], [3.95, {}],
      [4.6, { y: -.04, z: 0, hip: [-.03, 0, 0], sp: [-.05, 0, 0], ch: [-.10, .12, 0], nk: 0, hd: [-.05, -.2, .06], ...{ lh: CROSSED.lh, rh: CROSSED.rh }, lf: [.10, FLAT, 0, .26], rf: [-.04, FLAT, 0, -.24] }], [5.5, {}], [6.0, READY]],
    more(P, t, s) { const N = s.N, k = ease(.3, 1.3, t) * (t < 1.42 ? 1 : 0); P[N.chZ] += .05 * k * sin(t * 71); P[N.hdZ] += .06 * k * sin(t * 83); P[N.x] += .016 * k * sin(t * 77); s.arm(P, 0, 0, .06 * k * sin(t * 67), 0); s.arm(P, 1, 0, .06 * k * sin(t * 74), 0); } }
];
/** Comes first: a jump with a raised fist that also turns the winner towards the camera. */
const YES = { name: 'Yes', time: 1.15, air: [[.30, .70]], cue: [[.70, 'land', .4]], keys: [[0, READY], [.20, { ...SQUAT, la: [.6, .25, -.8], ra: [.6, .25, -.8] }], [.32, { ...PUSHOFF, ra: [-2.85, .5, -.4, 0, .35], la: [-.4, .35, -1.7] }], [.50, { hip: [-.05, 0, 0], lt: [-.95, 1.7, .5, .1], rt: [-.25, 1.5, .7, .1] }], [.78, { ...SQUAT, y: -.30, ra: [-2.2, .2, -1.4], la: [-.5, .35, -1.5] }], [1.15, READY]] };

// ---------- from words to numbers ----------
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), va = V3(), vb = V3(), eu = new THREE.Euler(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), DOWN = V3(0, -1, 0), X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);
/** Shoulder, elbow and hand angles that bring the palm to a point beside the upright body, starting from a guess. */
function reach(to, side, [uX = -1, uZ = .3, fX = -1, ha = -.1] = []) {
  const s = side ? -1 : 1, a = [uX, uZ, fX, -.1], sh = V3(s * (J.shX - .05), J.shY - J.chest - .31, 0), base = V3(s * .05, J.chest + .31, -.01), goal = V3(...to), at = (q, o) => { qa.setFromEuler(eu.set(q[0], s * q[3], s * q[1], 'XYZ')); o.set(0, -J.fore - .10, 0).applyAxisAngle(X, q[2]); o.y -= J.upper; return o.applyQuaternion(qa).add(sh).applyAxisAngle(Z, s * clamp(-q[0] - 1.4, 0, 1.2) * .22).add(base); }, start = a.slice(), lo = [-3.4, -.35, -2.45, -1.5], hi = [1.2, 2.8, -.03, 1.5];
  for (let n = 0; n < 60; n++) for (let i = 0; i < 4; i++) { const cost = v => { const k = a[i]; a[i] = v; const c = at(a, va).distanceToSquared(goal) + .0004 * (a[0] - start[0]) ** 2 + .0004 * (a[1] - start[1]) ** 2 + .0008 * (a[3] - start[3]) ** 2; a[i] = k; return c; }; let h = .5 / (1 + n * .3), c = cost(a[i]); for (const d of [h, -h, h * .3, -h * .3]) { const v = clamp(a[i] + d, lo[i], hi[i]), q = cost(v); if (q < c) { c = q; a[i] = v; } } }
  return [a[0], a[1], a[2], a[3], .06, 0, ha];
}
const KEEP = ['y', 'x', 'z'], TRUNK = { hip: 'hip', sp: 'sp', ch: 'ch', hd: 'hd' };
/** Turns the keys of one emote into lists of numbers and the slopes of a smooth curve through them that never overshoots. */
function compile(e, N, M, av) {
  const T = [], K = []; let now = {}; if (!e.R) e.R = {};
  for (const [t, p] of e.keys) {
    const q = { ...now, ...p }; if (p === READY && now.r) q.r = now.r.map(v => TAU * Math.round(v / TAU)); /* after a flip, do not turn back */
    for (const [f, l, h, a] of [['lf', 'lt', 'lh', 'la'], ['rf', 'rt', 'rh', 'ra']]) { if (p[f]) delete q[l]; else if (p[l]) delete q[f]; if (p[h]) delete q[a]; else if (p[a]) delete q[h]; }
    now = q; const P = new Float64Array(M); for (const k of KEEP) P[N[k]] = q[k] || 0; for (const k in TRUNK) { const v = q[k] || [0, 0, 0]; P[N[k + 'X']] = v[0]; P[N[k + 'Y']] = v[1]; P[N[k + 'Z']] = v[2]; } P[N.nkX] = q.nk || 0; [P[N.rx], P[N.ry], P[N.rz]] = q.r;
    for (const i of [0, 1]) {
      const h = i ? q.rh : q.lh, key = h && i + ',' + h, a = h ? e.R[key] ||= reach(h.slice(0, 3), i, h.slice(3)) : i ? q.ra : q.la; P[N.uX0 + i] = a[0]; P[N.uZ0 + i] = a[1]; P[N.fX0 + i] = a[2]; P[N.uY0 + i] = a[3] || 0; P[N.cl0 + i] = a[4] || 0; P[N.fY0 + i] = a[5] || 0; P[N.haX0 + i] = a[6] ?? -.12;
      const f = i ? q.rf : q.lf, l = i ? q.rt : q.lt, s = i ? -1 : 1; if (f) { const keep = P[N.hipX]; P[N.hipX] += wrap(P[N.rx]); av.foot(P, i, ...f); P[N.hipX] = keep; } else { P[N.tX0 + i] = l[0]; P[N.sX0 + i] = l[1]; P[N.aX0 + i] = l[2]; P[N.tZ0 + i] = s * l[3]; }
    }
    T.push(t); K.push(P);
  }
  const n = T.length, D = K.map(() => new Float64Array(M)); for (let j = 0; j < M; j++) for (let i = 1; i < n - 1; i++) { const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i], a = (K[i][j] - K[i - 1][j]) / h0, b = (K[i + 1][j] - K[i][j]) / h1; D[i][j] = a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); }
  return { ...e, T, K, D };
}

// Points of the body that can touch the floor: bone, place on it, thickness, and whether it holds its place there.
const TOUCH = b => [...[0, 1].flatMap(i => { const s = i ? -1 : 1, u = b['upper' + i], f = b['fore' + i], h = b['hand' + i], t = b['shin' + i], a = b['foot' + i]; return [[u, V3(0, 0, 0), .115], [f, V3(0, 0, 0), .070], [h, V3(0, -.05, 0), .040], [h, V3(0, -.17, .01), .022], [t, V3(0, 0, .01), .088], [a, V3(0, -.155, -.08), .004], [a, V3(-s * .02, -.155, .19), .004], [a, V3(0, -.13, .30), .004], [b.hips, V3(s * .10, -.05, -.02), .175]]; }),
  [b.chest, V3(0, .05, .0), .185], [b.chest, V3(0, .28, -.02), .150], [b.head, V3(0, .20, -.02), .160], [b.head, V3(0, .06, .06), .085]];

const tuned = new Map();
export class Showman {
  /** av: the avatar (bones av.b, group av.root, foot()). N, count: names and number of the pose numbers. */
  constructor(av, N, count) {
    this.av = av; this.N = { ...N, rx: count, ry: count + 1, rz: count + 2 }; this.n = count; this.M = count + 3; this.P = new Float64Array(this.M); this.x = new Float64Array(count); this.v = new Float64Array(count); this.on = false; this.bag = []; this.last = -1; this.beat = 0; this.tempo = 2.2; this.calm = false; this.cue = null;
    this.touch = TOUCH(av.b).map(([bone, at, r]) => ({ bone, at, r, dx: 0, dz: 0, w: V3(), g: 0, c: 0 })); this.at = V3(); this.force = null;
    // Muscles: legs and trunk follow quickly, arms, hands and head swing after them.
    this.k = new Float64Array(count); this.c = new Float64Array(count); for (const name in N) { const [f, z] = /^[tsa]X|^tZ|^[xyz]$|^hip/.test(name) ? [8.5, .95] : /^(sp|ch)/.test(name) ? [6.5, .8] : /^(nk|hd)/.test(name) ? [5, .62] : /^ha/.test(name) ? [5, .4] : [5.4, .62]; this.k[N[name]] = (f * TAU) ** 2; this.c[N[name]] = 2 * z * f * TAU; }
  }
  /** Every emote once, in random order, before any comes back. */
  pick() {
    if (this.force != null) return this.force; if (!this.bag.length) { this.bag = EMOTES.map((_, i) => i); for (let i = this.bag.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } if (this.bag.at(-1) === this.last) this.bag.unshift(this.bag.pop()); }
    return this.last = this.bag.pop();
  }
  arm(P, i, x, z, f) { const N = this.N; P[N.uX0 + i] += x; P[N.uZ0 + i] += z; P[N.fX0 + i] = Math.min(-.02, P[N.fX0 + i] + f); }
  /** Bends both knees a little more with the feet flat: a bounce of depth d. */
  knees(P, d) { const N = this.N, a = Math.acos(1 - clamp(d / 1.24, 0, .4)); for (const i of [0, 1]) { P[N.tX0 + i] -= a; P[N.sX0 + i] += 2 * a; P[N.aX0 + i] -= a; } }

  play(e) { let m = tuned.get(e); if (!m) tuned.set(e, m = compile(e, this.N, this.M, this.av)); this.e = m; this.t = 0; this.fly = 0; this.side = m === tuned.get(YES) || Math.random() < .5 ? 1 : -1; const n = Math.max(1, Math.round(m.time * this.tempo)); this.rate = clamp(m.time * this.tempo / n, .92, 1.10); } // a whole number of beats
  start(p, face) { this.on = true; this.rounds = 0; // whole emotes seen so far
    this.yaw0 = wrap(p.yaw - face); this.face = face; this.hx = p.x; this.hz = p.z; this.tx = this.tz = 0; this.vx = p.vx || 0; this.vz = p.vz || 0; this.err = 0; this.y = null; this.fresh = true; this.v.fill(0); this.x.set(this.av.now); this.intro = true; for (const c of this.touch) c.g = null; this.play(YES); }
  stop() { this.on = false; }

  /** The numbers of emote e at time t. */
  read(t, P) {
    const { T, K, D, more } = this.e, M = this.M, N = this.N; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], u = clamp((t - T[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 1 - a, d = (u3 - u2) * h;
    for (let j = 0; j < M; j++) P[j] = a * K[i][j] + b * D[i][j] + c * K[i + 1][j] + d * D[i + 1][j]; more?.(P, t, this);
    if (this.side < 0) { for (const k of ['x', 'hipY', 'hipZ', 'spY', 'spZ', 'chY', 'chZ', 'hdY', 'hdZ', 'ry', 'rz']) P[N[k]] *= -1; for (const k of ['cl', 'uX', 'uY', 'uZ', 'fX', 'fY', 'haX', 'tX', 'tZ', 'sX', 'aX']) { const l = N[k + 0], q = P[l]; P[l] = P[l + 1]; P[l + 1] = q; if (k === 'tZ') { P[l] *= -1; P[l + 1] *= -1; } } }
  }

  /** Fills out with the pose for this frame. face: the way to the camera. */
  pose(out, p, dt, beat, face) {
    if (!this.on) this.start(p, face); this.dt = dt; const db = beat - this.beat; if (dt > 0 && db > 0 && db < .5) this.tempo += (clamp(db / dt, 1.4, 3.4) - this.tempo) * (1 - Math.exp(-dt * 4)); this.beat = beat;
    let e = this.e; const t0 = this.t; this.t += dt * this.rate; for (const [t, what, k] of e.cue || []) if (t0 < t && this.t >= t) this.cue?.(what, k, this);
    if (this.t >= e.time) { if (!this.intro) this.rounds++; this.intro = false; const left = this.t - e.time; this.play(EMOTES[this.pick()]); this.t = left; e = this.e; }
    this.read(this.t, this.P); const P = this.P, { x, v, k, c } = this, n = this.n, m = Math.max(1, Math.ceil(dt / STEP)), h = dt / m, q = e.stiff || 1;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { v[i] += ((P[i] - x[i]) * k[i] * q - v[i] * c[i] * Math.sqrt(q)) * h; x[i] += v[i] * h; }
    out.set(x);
  }

  /** Where the body is for the given root angles: fills the contact points and returns how high the root must be to stand on them. */
  measure(rx, ry, rz, floor, dt) {
    const r = this.av.root; r.rotation.order = 'YXZ'; r.rotation.set(rx, ry, rz); r.position.set(0, 0, 0); r.updateWorldMatrix(true, true); this.hip = this.av.b.hips.getWorldPosition(this.hip || V3()); let y = -9; const k = this.av.look.tall;
    for (const c of this.touch) { c.w.copy(c.at).applyMatrix4(c.bone.matrixWorld); const g = floor(this.hx + c.w.x - this.hip.x, this.hz + c.w.z - this.hip.z); c.g = c.g == null ? g : c.g + (g - c.g) * (1 - Math.exp(-dt * 26)); y = max(y, c.g - (c.w.y - c.r * k)); } return y;
  }

  /** After the pose is on the bones: turns and moves the whole body so that it stands, rolls or flies. */
  place(dt, floor) {
    const { P, N, av, e } = this, t = this.t, k = av.look.tall, yaw = this.face + (this.intro ? this.yaw0 * (1 - ease(.24, .72, t)) : 0); let ground = this.measure(P[N.rx], yaw + P[N.ry], P[N.rz], floor, dt), y = ground; const hy = this.hip.y;
    const a = e.air?.find(q => t >= q[0] && t < q[1]);
    if (a) { // free flight: the hips follow gravity from the push-off to the height they will land at
      if (!this.fly) { this.fly = 1; this.h0 = (this.y ?? ground) + (this.oldHip ?? hy); this.T = (a[1] - a[0]) / this.rate; this.h1 = this.landing(a[1], yaw, floor); this.measure(P[N.rx], yaw + P[N.ry], P[N.rz], floor, 0); this.err = 0; }
      const u = clamp((t - a[0]) / (a[1] - a[0]), 0, 1), H = mix(this.h0, this.h1, u) + G * this.T * this.T / 2 * u * (1 - u); y = max(ground, H - hy);
    } else if (this.fly) { this.fly = 0; this.err = (this.y + this.oldHip) - (ground + hy); this.err = clamp(this.err, 0, .25); }
    this.err *= Math.exp(-dt * 22); if (!a) y += this.err;
    // Whatever rests on the floor stays in its place; in the air the speed is kept.
    let sx = 0, sz = 0, w = 0; for (const c of this.touch) { const dx = c.w.x - this.hip.x, dz = c.w.z - this.hip.z; c.c = max(0, 1 - (y + c.w.y - c.r * k - c.g) / .045); if (!this.fresh && c.c > 0) { sx += c.c * (c.dx - dx); sz += c.c * (c.dz - dz); w += c.c; } c.dx = dx; c.dz = dz; }
    const go = e.go?.(t); if (dt > 0 && !this.fresh) {
      if (w > 0 && !a) { const q = 1 - Math.exp(-dt * 45), s = sin(yaw), c = cos(yaw), gx = go ? (go[0] * this.side * c + go[1] * s) : 0, gz = go ? (go[1] * c - go[0] * this.side * s) : 0, m = 5 * 1; this.vx += (clamp(sx / w / dt, -m, m) + gx - this.vx) * q; this.vz += (clamp(sz / w / dt, -m, m) + gz - this.vz) * q; } else { const f = Math.exp(-dt * 2); this.vx *= f; this.vz *= f; }
      this.hx = clamp(this.hx + this.vx * dt, -7, 7); this.hz = clamp(this.hz + this.vz * dt, -12, 12);
    }
    av.root.position.set(this.hx - this.hip.x, y, this.hz - this.hip.z); this.y = y; this.oldHip = hy; this.fresh = false; this.at.set(this.hx, y + hy, this.hz); this.low = max(0, y - ground); this.hair(dt);
  }
  /** Height of the hips when the pose of time t stands on the floor. */
  landing(t, yaw, floor) { const Q = this.Q ||= new Float64Array(this.M), F = this.F ||= new Float32Array(this.n), av = this.av, g = this.touch.map(c => c.g); this.read(t, Q); F.set(Q.subarray(0, this.n)); av.apply(F, STILL, 0); const y = this.measure(Q[this.N.rx], yaw + Q[this.N.ry], Q[this.N.rz], floor, 0) + this.hip.y; av.apply(this.shown, STILL, 0); this.touch.forEach((c, i) => { c.g = g[i]; }); return y; }
  /** A ponytail hangs down, whichever way up the head is. */
  hair(dt) { const { tail, head } = this.av.b; if (this.av.look.hair !== 'pony') return; head.getWorldQuaternion(qb); va.copy(DOWN).addScaledVector(vb.set(this.vx, 0, this.vz), -.06).normalize().applyQuaternion(qb.invert()); va.z = Math.min(va.z, -.10); va.normalize(); qc.setFromUnitVectors(DOWN, va); this.tq ||= new THREE.Quaternion(); this.tq.slerp(qc, 1 - Math.exp(-dt * 11)); tail.quaternion.copy(this.tq); }
}
const STILL = { vx: 0, vy: 0, vz: 0 };
