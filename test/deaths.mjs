// Runs all nine burn-out scenes without graphics and checks that the physical body behaves.
import * as THREE from 'three';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('  FAIL', m); } };
const G = (p, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
const avatar = () => { const root = new THREE.Group(), body = G(root, 0, 1.16, 0), torso = G(body, 0, 0.1, 0), head = G(torso, 0, 0.86, 0), arm = s => { const u = G(torso, s * 0.37, 0.62, 0); return [u, G(u, 0, -0.38, 0)]; }, leg = s => { const u = G(body, s * 0.155, -0.06, 0), l = G(u, 0, -0.5, 0); return [u, l, G(l, 0, -0.47, 0)]; };
  const [lu, ll] = arm(-1), [ru, rl] = arm(1), [lt, ls, lf] = leg(-1), [rt, rs, rf] = leg(1); return { root, body, rig: { hips: body, chest: torso, head, lu, ll, ru, rl, lt, ls, lf, rt, rs, rf, hand: 0.35, top: 0.3 } }; };
const spots = [[0, 0, 0], [7.4, 12, 2], [-7.5, -12.4, 4], [6.9, -3, 1.2], [-2, 12.6, 3.1]];
DEATHS.forEach((d, k) => { let worst = 0, end = 0, low = 9, minY = 9, sag = 9, calm = 0;
  spots.forEach(([x, z, yaw], n) => {
    const a = avatar(); a.root.position.set(x, n % 2 ? 0.9 : 0, z); a.root.rotation.y = yaw; const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } });
    const secs = D.start({ avatar: a, player: { x, z, yaw, vx: 4, vz: -3 } }, [], 'hearts', k); let err = 0;
    for (let t = 0; t < secs + 1.5; t += 1 / 60) {
      D.update(1 / 60); const b = D.b; for (const p of b.p) { if (!Number.isFinite(p.x + p.y + p.z)) err++; else { ok(Math.abs(p.x) < 8.7 && p.z > -13.4 && p.z < 13.7, `${d.name} leaves the room`); minY = Math.min(minY, p.y - b.ground(p.x, p.z)); } }
      if (t > 0.1) for (const q of b.bones) if (q.s === 1) worst = Math.max(worst, Math.abs(b.p[q.a].distanceTo(b.p[q.b]) / q.len - 1));
      const c = D.camP; if (!Number.isFinite(c.x + c.y + c.z + D.fov)) err++; if (bad > 12) process.exit(1);
    }
    ok(!err, `${d.name} NaN at start ${n}`); end = Math.max(end, D.b.speed()); low = Math.min(low, 9 - D.c.y); ok(d.name === 'Embers' || D.c.y < 0.75, `${d.name} not lying down from start ${n}: hips at ${D.c.y.toFixed(2)}`);
    { const f = D.field; sag = Math.min(sag, ...f.h); calm = Math.max(calm, ...f.v.map(Math.abs)); } D.stop(); ok(Math.abs(a.body.position.y - 1.16) < 1e-6 && a.rig.lu.quaternion.angleTo(new THREE.Quaternion()) < 1e-6, `${d.name} restores the skeleton`);
  });
  if (d.name !== 'Embers') { ok(sag < -0.02 && sag > -0.5, `${d.name}: tiles under the body sag ${sag.toFixed(2)}`); ok(calm < 0.6, `${d.name}: tiles come to rest, still ${calm.toFixed(2)}`); }
  ok(worst < 0.3, `${d.name} stretches bones ${(worst * 100).toFixed(0)}%`); ok(minY > 0.05, `${d.name} sinks into the floor`); ok(end < 1.2, `${d.name} still jittering at the end: ${end.toFixed(2)}`);
  console.log(`  ${d.name.padEnd(13)} max stretch ${(worst * 100).toFixed(0)}%  final speed ${end.toFixed(2)}`); });
const D = new DeathDirector({ scene: new THREE.Scene(), fx: {}, wave() { } }), seen = Array.from({ length: 30 }, () => D.pick('hearts')); ok(DEATHS.length === 9 && new Set(seen.slice(0, 9)).size === 9 && new Set(seen.slice(9, 18)).size === 9 && seen.every((x, i) => !i || x !== seen[i - 1]), 'all nine before any repeats');
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
