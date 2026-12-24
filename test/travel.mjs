// Killed in full run, in many running poses: nobody may be carried across the hall. Real skeleton; distances in tiles.
import * as THREE from 'three';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
import { makeBones } from '../src/render/human.js';
import { rigOf } from '../src/render/bodylink.js';
let bad = 0, seed = 11; const rand = Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const LOOKS = [{ top: 'hoodie', tall: 1, bulk: 1, hair: 'pony' }, { top: 'tee', tall: 1.04, bulk: 1.08 }, { top: 'x', tall: .96, bulk: .94 }];
const mk = look => { const root = new THREE.Group(), body = new THREE.Group(), { byName } = makeBones(); body.scale.setScalar(look.tall); root.add(body); body.add(byName.hips); return { root, body, rig: rigOf(byName, look), look }; };
const THROWN = ['Live wire', 'Eruption', 'Wall slam', 'Zero gravity']; // these hit the floor or a wall at speed and may skid
// How far each scene may carry a runner before the body is down: thrown ones fly, the others fall where they are. The wall is 8.6 away, and a runner also drifts along it.
const MOST = { 'Live wire': 11, Eruption: 8, 'Wall slam': 9.5, 'Swept away': 6, 'Zero gravity': 6, Taken: 12, Timber: 2.5, Blackout: 2.5, Embers: 0.8 };
for (const [k, d] of DEATHS.entries()) { const all = []; let worst = 0, after = 0, who = '';
  for (let n = 0; n < 36; n++) { const a = mk(LOOKS[n % 3]); seed = 11 + k * 1009 + n * 97; /* making objects uses random numbers too: the number of bones must not change the falls */ const yaw = rand() * 6.28, r = a.rig, v = [0, 7, 9][n % 3 ? 1 + n % 2 : 0], s = Math.sin(n * 0.9), run = v ? 1 : 0.1; a.root.position.set(0, 0, 0); a.root.rotation.y = yaw;
    r.lt.rotation.x = -s * run; r.rt.rotation.x = s * run; r.ls.rotation.x = (0.3 + Math.max(0, -s)) * run; r.rs.rotation.x = (0.3 + Math.max(0, s)) * run; r.lu.rotation.x = s * 0.8 * run; r.ru.rotation.x = -s * 0.8 * run; r.ll.rotation.x = r.rl.rotation.x = -1.2 * run; r.chest.rotation.x = 0.2 * run; r.chest.rotation.y = s * 0.25 * run;
    const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } }), secs = D.start({ avatar: a, player: { x: 0, y: 0, z: 0, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v } }, [], 'hearts', k), c = new THREE.Vector3(), at = D.b.center(new THREE.Vector3()); let l = null;
    for (let t = 0; t < secs; t += 1 / 60) { D.update(1 / 60); if (!l && D.landed) l = D.b.center(new THREE.Vector3()); }
    D.b.center(c); const e = l || c, far = Math.hypot(e.x - at.x, e.z - at.z); all.push(far); if (far > worst) { worst = far; who = `v${v}`; } after = Math.max(after, Math.hypot(c.x - e.x, c.z - e.z)); }
  all.sort((a, b) => a - b); const ok = worst < MOST[d.name] && after < (THROWN.includes(d.name) ? 4.5 : 2); if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${d.name.padEnd(13)} carried ${all[18].toFixed(1)} usually, ${worst.toFixed(1)} at most (${who}), after landing ${after.toFixed(1)}`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
