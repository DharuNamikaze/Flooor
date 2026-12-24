// After a death scene the next round starts with the person upright, whichever way they faced when they died.
import * as THREE from 'three';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
import { makeBones } from '../src/render/human.js';
import { rigOf } from '../src/render/bodylink.js';
let bad = 0; const look = { top: 'hoodie', tall: 1, bulk: 1, hair: 'pony' }, up = new THREE.Vector3();
for (const [k, d] of DEATHS.entries()) { let worst = 1; for (let n = 0; n < 12; n++) {
  const root = new THREE.Group(), body = new THREE.Group(), { byName } = makeBones(), yaw = n * 0.55 - 3; root.add(body); body.add(byName.hips); root.rotation.y = yaw; root.updateMatrixWorld(true);
  const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } });
  D.start({ avatar: { root, body, rig: rigOf(byName, look), look }, player: { x: 0, y: 0, z: 0, yaw, vx: 0, vz: 0 } }, [], 'hearts', k); for (let i = 0; i < 40; i++) D.update(1 / 60); D.stop();
  root.rotation.x = 0; root.rotation.y = yaw + 1; root.updateMatrixWorld(true); worst = Math.min(worst, up.set(0, 1, 0).transformDirection(byName.hips.matrixWorld).y); }
  if (worst < 0.99) bad++; console.log(`  ${worst < 0.99 ? 'FAIL' : 'ok  '} ${d.name.padEnd(13)} upright ${worst.toFixed(2)} (1 = standing, -1 = on the head)`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
