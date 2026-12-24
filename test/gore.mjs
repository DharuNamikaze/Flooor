// Blood without graphics: every scene bleeds as it should, nothing piles up or leaves the room, off means off, and a new round is clean. Run: node test/gore.mjs
import * as THREE from 'three';
import { Blood } from '../src/render/blood.js';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
import { Avatar, LOOKS } from '../src/render/avatar.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
const fake = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === 'capabilities' ? { getMaxAnisotropy: () => 1 } : fake, apply: () => null });
const stains = a => { const m = a.mesh.material, s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; m.onBeforeCompile(s, fake); return s.uniforms.uStain ? s.uniforms.uStain.value.filter(v => v.w > 0).length : 0; };
const run = (k, on, spot = [1, 1]) => {
  const scene = new THREE.Scene(), g = new Blood(scene), a = new Avatar(LOOKS[k % 5], fake), said = []; scene.add(a.root); g.on = on; g.reset(); a.root.position.set(spot[0], 0, spot[1]); a.update({ x: spot[0], z: spot[1], y: 0, vx: 3, vz: 2, yaw: 3, ground: true, stun: 0, dashT: 0, inv: 0 }, 1 / 60, { mood: 'play' }); scene.updateMatrixWorld(true);
  const D = new DeathDirector({ scene, gore: g, fx: { spark() { }, burst() { } }, sound: n => said.push(n), shake() { }, wave() { } }), len = D.start({ avatar: a, player: { x: spot[0], z: spot[1], yaw: 3, vx: 3, vz: 2 } }, [], 'hearts', k); let stamps = 0, soft = 0, most = 0, nan = 0, far = 0, soaked = 0;
  for (let t = 0; t < len; t += 1 / 60) { D.update(1 / 60); g.update(D.step * Math.max(0.05, D.speed), D.step); stamps += g.queue.length; soft += g.queue.filter(q => !q[7]).length; for (const q of g.queue) if (!q.every(Number.isFinite)) nan++; g.queue.length = 0; most = Math.max(most, g.live); soaked = Math.max(soaked, stains(a)); for (const p of g.p) if (p.life > 0) { if (!Number.isFinite(p.x + p.y + p.z)) nan++; if (Math.abs(p.x) > 9 || p.z < -14) far++; } }
  D.stop(); const left = stains(a), plain = !a.hurtOn; g.reset(); g.update(1 / 60); return { stamps, soft, most, nan, far, soaked, left, plain, marks: g.shown, live: g.live, said: said.filter(s => s === 'gore').length };
};
DEATHS.forEach((d, k) => {
  const r = run(k, true), w = d.wound, wet = !w || r.soaked === w.stain.length;
  ok(!r.nan && !r.far && r.stamps > 5 && r.most < 460 && wet && !r.left && r.plain && !r.live && !r.marks && (!w?.pool || r.soft > 15 && r.said > 0), `${d.name.padEnd(13)} marks on the floor ${r.stamps}, of the pool ${r.soft}, most drops ${r.most}, soaked places ${r.soaked}, clean afterwards`);
  const q = run(k, false); ok(!q.stamps && !q.most && !q.soaked && !q.said, `${''.padEnd(13)} blood off: nothing at all`);
});
for (const s of [[7.4, 12], [-7.4, -12.3]]) for (const k of [2, 6, 8]) { const r = run(k, true, s); ok(!r.nan && !r.far, `${DEATHS[k].name} in the corner ${s}`); }
{ const g = new Blood(new THREE.Scene()); g.jet(0, 1, 0, 0, 2, 0, 5000, 1, 0.02); g.lumps(0, 1, 0, 900); g.update(1 / 60); ok(g.live <= 460, 'a flood stays within the limit'); for (let i = 0; i < 600; i++) g.stamp(0, 0, 1); ok(g.queue.length <= 220, 'so do the marks'); g.jet(8.5, 2, 0, 20, 1, 0, 60, 0.1, 0.03); for (let i = 0; i < 60; i++) g.update(1 / 60); ok(g.shown > 0 && g.shown <= 28, `walls catch drops: ${g.shown}`);
  const t0 = performance.now(); for (let i = 0; i < 300; i++) { if (i % 20 === 0) g.jet(0, 3, 0, 0, 4, 0, 400, 1, 0.02); g.update(1 / 60); g.queue.length = 0; } const ms = (performance.now() - t0) / 300; ok(ms < 0.6, `cost with 400 drops in the air ${ms.toFixed(3)} ms a picture`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
