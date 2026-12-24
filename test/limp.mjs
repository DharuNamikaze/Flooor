// A living body that is hit goes limp and gets up again: it stays with the player, never tears, never sinks, never jumps, and ends exactly in the animated pose. Run: node test/limp.mjs
import * as THREE from 'three';
import { Avatar, LOOKS } from '../src/render/avatar.js';
let seed = 5; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fake = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === 'capabilities' ? { getMaxAnisotropy: () => 1 } : fake, apply: () => null });
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); }; const J = () => Array.from({ length: 14 }, () => new THREE.Vector3());
const cast = LOOKS.map(l => new Avatar(l, fake)); let spent = 0, frames = 0;
/** kind: burn (thrown up by a red tile), race (longer stun), shove, shield. Same forces as in world.js. */
function round(a, kind, sp, hz) {
  const dt = 1 / hz, p = { x: -3, y: 0, z: -12, vx: 0, vy: 0, vz: sp, yaw: 0, ground: true, stun: 0, dashT: 0, inv: 0, shield: kind === 'shield' }, now = J(), old = J(), r = { off: 0, tear: 0, low: 9, jump: 0, end: -1, bend: 0, last: 0 }; a.limp.stop(); const len = [[0, 2], [2, 4], [6, 8], [8, 10], [1, 3], [3, 5], [7, 9], [9, 11]]; let L = null, had = false;
  for (let i = 0; i < 2.6 * hz; i++) {
    const t = i * dt; if (t >= .5 && !had) { had = true; p.ground = false; p.vy = kind === 'shield' ? 9 : kind === 'shove' ? 6 : 9.5; if (kind === 'shield') { p.shield = false; p.inv = 1.2; } else { p.inv = 1.5; p.stun = kind === 'burn' ? .18 : .5; } if (kind === 'shove') { p.vx = 15; p.vz = 0; } }
    p.stun = Math.max(0, p.stun - dt); p.inv = Math.max(0, p.inv - dt); const k = 1 - Math.exp(-dt * (p.stun > 0 ? 2.5 : 14)); p.vx += (0 - p.vx) * k; p.vz += ((p.stun > 0 ? 0 : sp) - p.vz) * k; if (!p.ground) { p.vy -= 36 * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.ground = true; } } p.x += p.vx * dt; p.z += p.vz * dt;
    const s = performance.now(); a.update(p, dt, { floor: () => 0 }); if (a.limp.on) { spent += performance.now() - s; frames++; } a.limp.read(now); L ||= len.map(([x, y]) => now[x].distanceTo(now[y]));
    len.forEach(([x, y], j) => { r.tear = Math.max(r.tear, Math.abs(now[x].distanceTo(now[y]) - L[j])); }); const cx = (now[6].x + now[7].x) / 2, cz = (now[6].z + now[7].z) / 2; r.off = Math.max(r.off, Math.hypot(cx - p.x, cz - p.z)); if (a.limp.on) for (const f of [a.b.foot0, a.b.foot1]) for (const z of [.24, -.09]) r.shoe = Math.min(r.shoe ?? 9, new THREE.Vector3(0, -.16, z).applyMatrix4(f.matrixWorld).y); for (const v of now) { r.low = Math.min(r.low, v.y); if (!Number.isFinite(v.x)) r.nan = true; }
    if (i > 2) for (let j = 0; j < 14; j++) r.jump = Math.max(r.jump, now[j].distanceTo(old[j]) / dt - Math.hypot(p.vx, p.vy, p.vz)); now.forEach((v, j) => old[j].copy(v)); if (had && r.end < 0 && !a.limp.on && t > .6) r.end = t - .5; r.bend = Math.max(r.bend, a.limp.on ? a.limp.T.reduce((m, v, j) => Math.max(m, v.distanceTo(now[j])), 0) : 0);
  }
  return r;
}
for (const kind of ['burn', 'race', 'shove', 'shield']) {
  const R = cast.flatMap(a => [0, 9.6].map(sp => round(a, kind, sp, 60))), m = f => Math.max(...R.map(f)), lo = Math.min(...R.map(r => r.low));
  ok(!R.some(r => r.nan) && m(r => r.tear) < .012, `${kind}: whole (longest stretch ${m(r => r.tear).toFixed(3)})`); ok(m(r => r.off) < .75 && lo > -.03, `     stays with the player (hips at most ${m(r => r.off).toFixed(2)} away), lowest joint ${lo.toFixed(2)} above the floor`); ok(Math.min(...R.map(r => r.shoe)) > -.03, `     shoes stay on the tiles (${Math.min(...R.map(r => r.shoe)).toFixed(3)})`); ok(m(r => r.jump) < 28, `     no jerks (fastest joint ${m(r => r.jump).toFixed(1)})`);
  ok(m(r => r.bend) > (kind === 'shield' ? .15 : .35), `     and it shows (${Math.min(...R.map(r => r.bend)).toFixed(2)} to ${m(r => r.bend).toFixed(2)} away from the animation)`); ok(R.every(r => r.end > .5 && r.end < 1.9), `     awake again after ${Math.min(...R.map(r => r.end)).toFixed(2)} to ${m(r => r.end).toFixed(2)} s`);
}
for (const hz of [24, 30, 120, 144]) { const R = cast.slice(0, 3).map(a => round(a, 'race', 6, hz)); ok(R.every(r => !r.nan && r.tear < .012 && r.off < .8 && r.low > -.03 && r.end > .5 && r.end < 1.9), `the same at ${hz} pictures a second (stretch ${Math.max(...R.map(r => r.tear)).toFixed(3)}, off ${Math.max(...R.map(r => r.off)).toFixed(2)}, low ${Math.min(...R.map(r => r.low)).toFixed(2)})`); }
console.log(`  one limp body: ${(spent / frames).toFixed(2)} ms a picture, animation included`); console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
