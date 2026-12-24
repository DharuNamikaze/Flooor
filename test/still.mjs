// A dead body lies still. Uses the real skeleton and body size of the characters (the other tests use a simple figure).
import * as THREE from 'three';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
import { makeBones } from '../src/render/human.js';
import { rigOf } from '../src/render/bodylink.js';
let bad = 0;
let seed = 7; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const mk = look => { const root = new THREE.Group(), body = new THREE.Group(), { byName } = makeBones(); body.scale.setScalar(look.tall); root.add(body); body.add(byName.hips); return { root, body, rig: rigOf(byName, look), look }; };
for (const [k, d] of DEATHS.entries()) { if (d.name === 'Embers') continue; let far = 0, turn = 0, who = ''; for (let n = 0; n < 8; n++) { const look = [{ top: 'hoodie', tall: 1, bulk: 1, hair: 'pony' }, { top: 'tee', tall: 1.04, bulk: 1.08 }, { top: 'x', tall: .96, bulk: .94 }][n % 3], a = mk(look), yaw = n * 0.8; a.root.position.set(n % 4 * 2 - 3, 0, n - 4); a.root.rotation.y = yaw;
    const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } }), v = [0, 6, 9][n % 3], secs = D.start({ avatar: a, player: { x: a.root.position.x, y: 0, z: a.root.position.z, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v } }, [], 'hearts', k);
    let c0, y0; const ang = () => { const p = D.b.p, dx = p[13].x - p[6].x, dz = p[13].z - p[6].z; return Math.atan2(dx, dz); }; for (let t = 0; t < secs + 6; t += 1 / 60) { D.update(1 / 60); if (!c0 && t > secs - 1) { c0 = D.b.center(new THREE.Vector3()); y0 = ang(); } }
    const c = D.b.center(new THREE.Vector3()), s = Math.hypot(c.x - c0.x, c.z - c0.z); if (s > far) { far = s; who = look.top + ' v' + v; } let da = Math.abs(ang() - y0); if (da > Math.PI) da = 2 * Math.PI - da; turn = Math.max(turn, da); }
  const ok = far < 0.12 && turn < 0.12; if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${d.name.padEnd(13)} slides ${far.toFixed(2)} in 7 s (${who}), turns ${(turn * 57.3).toFixed(0)} deg`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
