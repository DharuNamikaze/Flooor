// The way between two floors, without graphics: nobody falls into the water, sinks into a stone or jumps from place to place, every press is judged fairly.
// node test/climb.mjs
import * as THREE from 'three';
import { Avatar, LOOKS } from '../src/render/avatar.js';
import { Climb, Runner, wayOut, wayIn, EARLY, SHOWN } from '../src/render/climb.js';
import { OUT, IN, QUAY, PILLAR } from '../src/render/route.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
let seed = 5; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fake = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === 'capabilities' ? { getMaxAnisotropy: () => 1 } : fake, apply: () => null });
const A = LOOKS.slice(0, 2).map(l => new Avatar(l, fake)), man = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, stun: 0, dashT: 0, inv: 0, shield: false }), w = new THREE.Vector3(), quiet = () => { };
const film = () => new Climb({ fx: { spark() { }, burst() { } }, sound: quiet, feel: quiet, shake: quiet, wave: quiet });
/** Runs a film; press: 'good', 'early', 'none'. */
function run(out, x, z, press, fps, two, wall) {
  const C = film(), people = A.slice(0, two ? 2 : 1).map((avatar, i) => ({ avatar, player: man(), x: x + i * 2, z })); C.start(out, people, false); if (wall !== undefined) { C.wall = wall; if (out) C.runners = people.map((q, i) => new Runner(wayOut(q.x, q.z, wall), i * .52)); }
  let t = 0, far = 0, sink = 0, nan = 0, last = null, cams = 0, inside = 0, under = 0, where = '', deep = ''; while (!C.over && t < 30) { t += 1 / fps; for (const i of people.keys()) { const c = C.cue(i); if (c && !c.step.tried) { if (press === 'good' && c.in < EARLY * .6 || press === 'early' && c.in > EARLY + .02) { c.step.tried = true; C.press(i); } } }
    C.update(1 / fps, t * 2, () => 0); const r = C.lead, a = people[0].avatar; a.root.updateWorldMatrix(true, true); a.b.hips.getWorldPosition(w); if (![...w.toArray(), ...C.camP.toArray(), ...C.camL.toArray()].every(Number.isFinite)) { if (!nan++) console.log('   NaN at', r.step.do, r.i, r.t, r.tuck, r.rot.toArray(), r.at.toArray(), C.camP.toArray()); }
    if (last) { const v = w.distanceTo(last) * Math.min(60, fps); if (v > far) { far = v; where = `${r.step.do} ${r.i} ${(r.t / r.step.time).toFixed(2)}`; } } last = w.clone(); let low = 9; for (const i of [0, 1]) { const f = a.b['foot' + i]; f.getWorldPosition(w); low = Math.min(low, w.y - .16); } if (r.p.ground && r.step.do !== 'wall' && C.dark < .5) { if (r.base - low > sink) { sink = r.base - low; deep = `${r.step.do} ${r.i} ${(r.t / r.step.time).toFixed(2)}`; } } if (C.camP.y < -.2) under++;
    if (Math.abs(C.camP.x) > 8.6) cams++; }
  const res = { t, far, sink, nan, cams, under, where, deep, over: C.over, good: C.runners[0].good, end: C.lead.at.clone() }; C.stop(); return res;
}
for (const [n, out, ...a] of [['out over the stones', true, 0, 6, 'none', 60, false, false], ['out over the wall', true, -5, 2, 'none', 60, false, true], ['out from the far corner', true, 7.4, -12.4, 'none', 60, false, false], ['out, all pressed in time', true, 2, 8, 'good', 60, false, false], ['out, all in time, wall', true, 2, 8, 'good', 60, false, true], ['out, all too early', true, 0, 9, 'early', 60, false, false], ['two at once', true, -2, 6, 'good', 60, true, true], ['at 25 pictures a second', true, 0, 6, 'good', 25, false, true], ['at 144', true, 0, 6, 'good', 144, false, false], ['in', false, 0, 6, 'none', 60, false], ['in, two', false, -2.5, 6, 'none', 60, true]]) {
  const r = run(out, ...a); ok(r.over && !r.nan && r.t < 12 && r.far < 24 && r.sink < .2 && !r.cams && !r.under, `${n.padEnd(25)} ${r.t.toFixed(1)} s, fastest ${r.far.toFixed(0)} per s, feet at most ${Math.max(0, r.sink).toFixed(2)} in the stone (${r.where}; ${r.deep}; ${r.nan} ${r.cams} ${r.under})${a[2] === 'good' ? `, ${r.good} of 3 in time` : ''}`);
  if (a[2] === 'good') ok(r.good === 3, '   every press in time counts'); if (a[2] === 'early') ok(r.good === 0, '   a press too early does not'); if (!out) ok(Math.hypot(r.end.x - a[0], r.end.z - a[1]) < .02, '   ends where the round starts');
}
{ let miss = 0; for (const wall of [false, true]) { const r = new Runner(wayOut(0, 6, wall)); while (!r.done) { r.update(1 / 120); for (const e of r.events) if (e.type === 'land' && !e.wall) { const on = [...OUT, ...IN, QUAY].some(([x, z, , w, d]) => Math.abs(e.x - x) < w / 2 && Math.abs(e.z - z) < d / 2); if (!on) miss++; } r.events.length = 0; } } ok(!miss, 'every landing is on a stone'); }
{ const r = new Runner(wayOut(0, 6, false)); let c = 9; while (!r.done) { r.update(1 / 120); if (r.step.do === 'vault' && Math.abs(r.at.z - PILLAR.z) < PILLAR.thick / 2) c = Math.min(c, r.at.y - PILLAR.top); } ok(c > .05, `clears the pillar by ${c.toFixed(2)}`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
