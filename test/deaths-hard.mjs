// Awkward deaths: at walls, in mid-dash, in mid-jump, in slow motion. Each block is a bug that once existed.
// node test/deaths-hard.mjs [part]   parts: float smooth slam land rest jump tiles
import * as THREE from 'three';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
import { TileField } from '../src/render/tilefield.js';
let seed = 7; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // same deaths every run
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, R = (a, b) => a + Math.random() * (b - a), id = n => DEATHS.findIndex(d => d.name === n);
const G = (p, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
const avatar = () => { const root = new THREE.Group(), body = G(root, 0, 1.16, 0), torso = G(body, 0, 0.1, 0), head = G(torso, 0, 0.86, 0), arm = s => { const u = G(torso, s * 0.37, 0.62, 0); return [u, G(u, 0, -0.38, 0)]; }, leg = s => { const u = G(body, s * 0.155, -0.06, 0), l = G(u, 0, -0.5, 0); return [u, l, G(l, 0, -0.47, 0)]; };
  const [lu, ll] = arm(-1), [ru, rl] = arm(1), [lt, ls, lf] = leg(-1), [rt, rs, rf] = leg(1); return { root, body, rig: { hips: body, chest: torso, head, lu, ll, ru, rl, lt, ls, lf, rt, rs, rf, hand: 0.35, top: 0.3 } }; };
/** Plays one scene; each(D, t, a) runs after every frame. */
function play(name, { x = 0, y = 0, z = 0, yaw = 0, v = 0, fps = 60 }, each) {
  const a = avatar(); a.root.position.set(x, y, z); a.root.rotation.y = yaw; const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } });
  const secs = D.start({ avatar: a, player: { x, y, z, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v } }, [], 'hearts', id(name)); for (let t = 0; t < secs; t += 1 / fps) { D.update(1 / fps); each(D, t, a); } return D;
}
const parts = {
  float() { let high = 0, out = 0; for (let i = 0; i < 70; i++) { let top = 0; play('Zero gravity', { x: (i % 2 ? 1 : -1) * R(6.5, 7.6), z: R(-12, 12), yaw: R(0, 6.28), v: 9 }, D => { for (const p of D.b.p) top = Math.max(top, p.y); }); high = Math.max(high, top); if (top > 10.5) out++; } ok(!out && high < 9, `Zero gravity beside a wall: ${out} of 70 reach the ceiling, highest ${high.toFixed(1)}`); },
  smooth() { for (const [n, a, b] of [['Eruption', 0.3, 1.8], ['Swept away', 0.25, 1.2]]) for (const fps of [60, 144]) { let still = 0, all = 0, last = null; const w = new THREE.Vector3(); play(n, { yaw: 1, v: 5, fps }, (D, t, A) => { A.rig.head.getWorldPosition(w); if (last && t > a && t < b) { all++; if (w.distanceTo(last) < 1e-5) still++; } last = w.clone(); }); ok(still === 0, `${n} at ${fps} fps: ${still} of ${all} slow-motion frames stand still`); } },
  slam() { let miss = 0; for (let i = 0; i < 90; i++) { const D = play('Wall slam', { x: R(-7, 7), z: R(-12, 12), yaw: R(0, 6.28), v: [0, 9, 27][i % 3] }, () => { }); if (!D.slammed) miss++; } ok(!miss, `Wall slam: ${miss} of 90 never hit the wall`); },
  land() { for (const n of ['Swept away', 'Timber', 'Zero gravity']) { let miss = 0; for (let i = 0; i < 30; i++) { const w = i % 3 === 0, D = play(n, { x: w ? 7.65 : R(-7, 7), z: R(-12, 12), yaw: w ? (i % 2) * Math.PI : R(0, 6.28), v: w ? 0 : [0, 9, 27][i % 3] }, () => { }); if (!D.landed) miss++; } ok(!miss, `${n}: ${miss} of 30 land without a thud`); } },
  rest() { for (const [i, d] of DEATHS.entries()) { let worst = 0; for (let k = 0; k < 6; k++) { const D = play(d.name, { x: R(-7.6, 7.6), z: R(-12.6, 12.6), yaw: R(0, 6.28), v: [0, 5, 9][k % 3] }, () => { }); for (let j = 0; j < 90; j++) { D.update(1 / 60); if (j > 60) worst = Math.max(worst, D.b.speed()); } } ok(worst < 1.2, `${d.name}: lies still at the end (${worst.toFixed(2)})`); } },
  jump() { for (const n of ['Timber', 'Taken']) { let last = null, worst = 0; play(n, { y: 2.1, v: 6 }, (D, t) => { const h = D.b.center(new THREE.Vector3()).y; if (last !== null && t < 0.5) worst = Math.max(worst, last - h); last = h; }); ok(worst < 0.25, `${n} in mid-jump: biggest drop in one frame ${worst.toFixed(2)}`); } },
  tiles() {
    const F = new TileField(), at = (x, z) => F.h[(z + 13) * 16 + x + 8], run = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) F.step(dt); };
    F.kick(0.5, 0.5, -5, 1); run(5); ok(at(0, 0) < -0.12, `a blow pushes the tile down: ${at(0, 0).toFixed(2)}`); let far = 0; for (let i = 0; i < 90; i++) { run(1); far = Math.max(far, Math.abs(at(4, 0))); } ok(far > 0.004, `the ripple reaches four tiles away: ${far.toFixed(3)}`);
    run(300); ok(Math.max(...F.h.map(Math.abs)) < 0.01, 'and then the floor is flat again'); for (let i = 0; i < 400; i++) { F.kick(R(-9, 9), R(-14, 14), R(-20, 20), 2); run(1, 0.05); } ok(F.h.every(h => h >= -0.5 && h <= 1.5), 'never too deep or too high, also at the edges and in a bad frame rate');
    for (const n of ['Eruption', 'Timber', 'Wall slam', 'Swept away', 'Zero gravity', 'Live wire', 'Taken', 'Blackout']) { let deep = 0, gap = -9; const D = play(n, { yaw: 1, v: 5 }, (D, t) => { deep = Math.min(deep, ...D.field.h); }); for (let i = 0; i < 14; i++) gap = Math.max(gap, D.field.height(D.b.p[i].x, D.b.p[i].z) - D.b.p[i].y); ok(deep < -0.08 && gap < 0, `${n}: tiles give way by ${(-deep).toFixed(2)}, the body lies on them`); }
  }
};
for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(parts)) parts[k]();
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
