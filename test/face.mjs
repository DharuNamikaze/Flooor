// Faces: living people blink and calm down again; the dead never blink and end with their eyes shut.
import { makeBones } from '../src/render/human.js';
import { Face, FACES } from '../src/render/face.js';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${n} ${x}`); }, dt = 1 / 60;
const P = o => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ground: true, stun: 0, dashT: 0, inv: 0, ...o }), clean = f => Object.values(f.b).every(b => [...b.position.toArray(), b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w].every(Number.isFinite));
const count = (f, step, secs) => { let n = 0, was = false; for (let t = 0; t < secs; t += dt) { step(); const s = f.lids() > .95; if (s && !was) n++; was = s; } return n; };
const { face, byName, list } = makeBones(); ok('face bones stay out of the body', !Object.keys(face).some(k => byName[k]) && list.every(Boolean) && list.length === Object.keys(byName).length + Object.keys(face).length);
const f = new Face(face), n = count(f, () => f.update(P(), dt, 'play', true), 120); ok('blinks while standing', n > 15 && n < 90, `${n} in 2 minutes`);
const near = (name, tol = .03) => FACES[name].every((v, i) => Math.abs(v - f.v[i]) < tol);
for (const [name, p, mood, sad, danger] of [['pain', P({ stun: 1 }), 'play'], ['effort', P({ vz: 9 }), 'play'], ['leap', P({ ground: false, vy: 5 }), 'play'], ['alarm', P(), 'play', false, true], ['smile', P(), 'dance'], ['sad', P(), 'play', true]]) {
  for (let i = 0; i < 120; i++) f.update(p, dt, mood, true, sad, danger); const there = near(name); for (let i = 0; i < 120; i++) f.update(P(), dt, 'play', true); ok(`${name} shows and goes away again`, there && near('calm') && clean(f)); }
{ f.update(P({ inv: 1.5 }), dt, 'play', true); ok('a hit hurts', f.name === 'pain'); for (let i = 0; i < 90; i++) f.update(P({ inv: 1.4 - i * dt }), dt, 'play', true); ok('and passes', f.name === 'calm'); }
{ const v = f.v.slice(); f.update(P({ stun: 1 }), dt, 'play', false); ok('nothing is worked out while nobody sees it', v.every((x, i) => x === f.v[i])); }
f.scene(true); let b = count(f, () => f.dying(dt), 3); ok('no blinking in a death scene', b === 0); f.close(true); let last = 0, back = 0; for (let t = 0; t < 4; t += dt) { f.dying(dt); back = Math.max(back, last - f.lids()); last = f.lids(); } ok('eyes shut slowly and stay shut', last > .99 && back < 1e-6, last.toFixed(3));
for (let i = 0; i < 60; i++) f.dying(0); ok('a held picture changes nothing', f.lids() === last && clean(f)); f.scene(false); for (let i = 0; i < 60; i++) f.update(P(), dt, 'play', true); ok('alive again next round', f.v[0] < .1 && !f.dead);
for (const d of [0, .5, 5]) f.update(P(), d, 'play', true); ok('long and empty frames are safe', clean(f) && f.v.every(Number.isFinite));
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
