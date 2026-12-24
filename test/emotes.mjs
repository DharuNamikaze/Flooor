// Victory emotes without graphics: every one comes up, nobody sinks into the floor or jumps from place to place, all end upright. Run: node test/emotes.mjs
import * as THREE from 'three';
import { Avatar, LOOKS } from '../src/render/avatar.js';
import { EMOTES } from '../src/render/emotes.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
let seed = 11; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fake = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === 'capabilities' ? { getMaxAnisotropy: () => 1 } : fake, apply: () => null });
const A = LOOKS.map(l => new Avatar(l, fake)), up = new THREE.Vector3(), hp = new THREE.Vector3(), man = () => ({ x: 1, y: 0, z: 2, vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: true, stun: 0, dashT: 0, inv: 0, shield: false });
// What makes each one what it is: [how far over the hips turn at most (1 upright, -1 upside down), how low they come].
const SHAPE = [[-1, .92], [-1, .65], [.73, 1.26], [-.14, .16], [.82, 1.0], [-1, .92], [.50, .73], [-.55, .19], [.70, .62]];
for (const [k, e] of EMOTES.entries()) {
  let sink = 0, jump = 0, fast = 0, slip = 0, drift = 0, nan = false, end = 1, high = 0, tilt = 1, lowest = 9;
  for (const [n, fps] of [[0, 60], [3, 60], [2, 30], [4, 144]]) {
    const a = A[n], p = man(), s = a.show; a.state = ''; s.stop(); s.force = k; s.last = -1; let o = null, t = 0, T = 0, ov = null;
    while (T < 1.6 + e.time * 1.1) { T += 1 / fps; a.update(p, 1 / fps, { mood: 'dance', beat: T * 2.2, face: .5 }); a.root.updateWorldMatrix(true, true); a.b.hips.getWorldPosition(hp); if (![...hp.toArray(), ...a.root.quaternion.toArray(), ...s.x].every(Number.isFinite)) nan = true;
      for (const c of s.touch) sink = Math.max(sink, -(c.w.y + s.y - c.r * a.look.tall)); high = Math.max(high, s.low);
      if (o) { const v = hp.clone().sub(o).multiplyScalar(fps); if (ov) { jump = Math.max(jump, v.distanceTo(o)); } if (process.env.WHERE && v.length() > 11) console.log(s.e.name, fps, s.t.toFixed(3), v.toArray().map(q => q.toFixed(1)).join(' '), 'fly', s.fly); fast = Math.max(fast, v.length()); if (ov) slip = Math.max(slip, v.clone().sub(ov).length() / Math.max(1, 60 / fps)); ov = v; } if (!s.intro && s.e.name === e.name) { tilt = Math.min(tilt, up.set(0, 1, 0).transformDirection(a.b.hips.matrixWorld).y); lowest = Math.min(lowest, hp.y / a.look.tall); } o = hp.clone(); drift = Math.max(drift, Math.hypot(hp.x - 1, hp.z - 2)); }
    p.vx = 0; for (let i = 0; i < 20; i++) a.update({ ...p, x: 5, z: 5 }, 1 / 60, { mood: 'play' }); a.root.updateWorldMatrix(true, true); end = Math.min(end, up.set(0, 1, 0).transformDirection(a.b.hips.matrixWorld).y); }
  ok(!nan && sink < .04 && fast < 16.5 && drift < 4.6 && end > .8 && Math.abs(tilt - SHAPE[k][0]) < .15 && Math.abs(lowest - SHAPE[k][1]) < .15, `${e.name.padEnd(14)} below the floor ${sink.toFixed(3)}  fastest ${fast.toFixed(1)}  sharpest ${slip.toFixed(1)}  travels ${drift.toFixed(1)}  jumps ${high.toFixed(1)}  upright afterwards ${end.toFixed(2)}  tilt ${tilt.toFixed(2)}  lowest hips ${lowest.toFixed(2)}`);
}
{ const s = A[0].show; s.force = null; s.bag = []; const seen = []; const n = EMOTES.length; for (let i = 0; i < n * 4; i++) seen.push(s.pick()); ok(n === 9 && [0, 1, 2, 3].every(i => new Set(seen.slice(i * n, i * n + n)).size === n) && seen.every((v, i) => !i || v !== seen[i - 1]), 'all nine come once before any comes back, never the same twice in a row'); }
{ const a = A[1], p = { ...man(), y: 1.5, vy: 2, ground: false }; a.show.stop(); a.update(p, 1 / 60, { mood: 'dance' }); ok(!a.show.on, 'a winner in mid-air lands first'); }
{ const a = A[2], p = man(); a.show.force = null; const t = performance.now(); for (let i = 0; i < 6000; i++) a.update(p, 1 / 60, { mood: 'dance', beat: i / 27 }); const ms = (performance.now() - t) / 6000; ok(ms < .3, `cost ${ms.toFixed(3)} ms per person and frame`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
