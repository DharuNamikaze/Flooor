// The living body without graphics: weight, feet on the tiles, springs, joints, frame rates and cost. Run: node test/physique.mjs
import * as THREE from 'three';
import { World, W, L } from '../src/game/world.js';
import { Avatar, LOOKS } from '../src/render/avatar.js';
import { LIMITS } from '../src/render/physique.js';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('  FAIL', m); } }, f3 = v => v.toFixed(3), show = process.argv[2];
const stub = new Proxy({ capabilities: { getMaxAnisotropy: () => 4 } }, { get: (o, k) => k in o ? o[k] : () => null, set: () => true });
const who = [LOOKS[0], LOOKS[3]].map(l => new Avatar(l, stub)), scene = new THREE.Scene(); who.forEach(a => { scene.add(a.root); a.limp.update = () => { }; }); // here only the animation; the limp body has its own test

// Moves: at(t) returns what the player presses; when: things that happen once.
const run = (x, z) => ({ mx: x, mz: z }), still = run(0, 0);
const MOVES = {
  stand: { secs: 4, at: () => still },
  start: { secs: 1.2, at: t => t < .3 ? still : run(0, -1) },
  stop: { secs: 2.6, at: t => t < 1 ? run(0, -1) : still },
  hairpin: { secs: 2, at: t => t < 1 ? run(0, -1) : run(0, 1) },
  curve: { secs: 2, at: t => run(Math.sin(t * 2.4), -Math.cos(t * 2.4)) },
  hop: { secs: 2.6, at: t => ({ ...still, jump: t > .5 && t < .54, held: false }) },
  leap: { secs: 2.8, at: t => ({ ...still, jump: t > .5 && t < .54, held: true }) },
  hurdle: { secs: 2, at: t => ({ ...run(0, -1), jump: t > .7 && t < .74, held: true }) },
  drop: { secs: 2.8, at: () => still, when: [[.5, p => { p.y = 4; p.vy = 0; p.ground = false; }]] },
  dash: { secs: 2.4, at: t => ({ ...(t < .9 ? run(0, -1) : still), dash: t > .75 && t < .79 }) },
  hit: { secs: 3, at: t => t < .6 ? run(0, -1) : still, when: [[.6, (p, w) => { w.hurt(p); w.hearts = 5; }]] },
  shove: { secs: 3, race: true, at: () => still, when: [[.6, p => { p.stun = .5; p.vx = 13; p.vz = 7; p.vy = 6; p.ground = false; p.inv = .7; }]] },
  shield: { secs: 3, at: t => t < .6 ? run(0, -1) : still, when: [[.3, p => { p.shield = true; }], [.6, (p, w) => w.hurt(p)]] },
  tiles: { secs: 4, bounce: true, at: t => t < 1.5 ? still : t < 2.8 ? run(.5, -.85) : still }
};
const pts = [[-.09, -.045], [-.09, .045], [.03, 0], [.12, 0], [.20, -.05], [.20, .05], [.30, 0]], v = new THREE.Vector3();
function play(name, fps, { a = who[0], hiccup = false } = {}) {
  const mv = MOVES[name], w = new World({ seed: 1, mode: mv.race ? 'versus' : 'campaign' }); while (w.state === 'ready') w.step(1 / 90); w.patterns = []; w.pads = []; w.direct = () => { }; w.stepButton = () => { };
  const p = w.players[0]; Object.assign(p, { x: 0, z: 6, vx: 0, vz: 0, y: 0, vy: 0, yaw: Math.PI, ground: true }); a.state = ''; a.run = 0; a.t = 1; a.w = 1; a.phys.time = 11; a.phys.breath = 0; a.phys.effort = 0; a.phys.p = null;
  let t = 0; const cell = (x, z) => mv.bounce ? .15 + .15 * Math.sin(t * 7 + Math.floor(x) * 2.1 + Math.floor(z) * 1.3) : 0, at = (x, z) => cell(x, z);
  const out = { t: [], q: [], nan: 0, over: '', sink: 0, float: 0, slip: 0, steps: 0, moved: 0, knee: 0, hipLow: 9, jerk: 0, foot: [] }, done = new Set(), last = [null, null], since = [0, 0]; let old = null, jumped = false;
  const G = a.phys;
  for (let k = 0; t < mv.secs; k++) {
    const dt = hiccup && Math.abs(t - .95) < .5 / fps ? .1 : 1 / fps; const I = mv.at(t); p.input.mx = I.mx; p.input.mz = I.mz; p.input.held = !!I.held; if (I.jump && !jumped) { p.input.jump = true; jumped = true; } if (I.dash && !jumped) { p.input.dash = true; jumped = true; }
    (mv.when || []).forEach(([s, fn], i) => { if (t >= s - 1e-6 && !done.has(i)) { done.add(i); fn(p, w); } });
    const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) w.step(dt / n); t += dt;
    a.update(p, dt, { beat: t * 2, mood: 'play', floor: at }); scene.updateMatrixWorld(true);
    const o = G.out, N = G.N; for (const q of o) if (!Number.isFinite(q)) out.nan++; for (const b of Object.values(a.b)) if (!Number.isFinite(b.quaternion.x + b.quaternion.w + b.position.y)) out.nan++;
    for (const [n, [lo, hi]] of Object.entries(LIMITS)) if (n !== 'y' && (o[N[n]] < lo - 1e-5 || o[N[n]] > hi + 1e-5)) out.over = n;
    for (let i = 0; i < 2; i++) {
      const b = a.b['foot' + i], f = G.feet[i], stance = f.m === 0; let low = 9;
      for (const [z, x] of pts) { v.set(x, -.16 + (z > .25 ? .025 : 0), z).applyMatrix4(b.matrixWorld); const gx = v.x - Math.floor(v.x), gz = v.z - Math.floor(v.z), gap = mv.bounce && (gx < .05 || gx > .95 || gz < .05 || gz > .95); const c = v.y - at(v.x, v.z); if (!gap && -c > out.sink) { out.sink = -c; out.sinkAt = t; } low = Math.min(low, c); }
      since[i] = stance && p.ground ? since[i] + dt : 0; if (since[i] > .05) { if (low > out.float) { out.float = low; out.floatAt = t; } }
      v.set(0, -.10, .22).applyMatrix4(b.matrixWorld); if (stance && last[i] && last[i].on) { const s = Math.hypot(v.x - last[i].x, v.z - last[i].z); if (s > out.slip) { out.slip = s; out.slipAt = t; } } last[i] = { on: stance, x: v.x, z: v.z };
      const kn = 2 * Math.acos(Math.min(1, Math.abs(a.b['shin' + i].quaternion.w))); out.knee = Math.max(out.knee, kn); if (a.b['shin' + i].quaternion.x < -.01) out.over = 'knee' + i; const an = 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w))); if (an > 1.35) { out.over = 'ankle' + i + ' ' + f3(an) + ' at ' + f3(t); } const th = 2 * Math.acos(Math.min(1, Math.abs(a.b['thigh' + i].quaternion.w))); if (th > 2.3) out.over = 'thigh' + i + ' ' + f3(th);
    }
    const now = a.b.hips.position.y; out.t.push(t); out.q.push([p.y + now, o[N.hipX] + o[N.spX] + o[N.chX], o[N.uX0], o[N.fX1], G.x[G.x.length - 2], a.b.shin0.quaternion.x, o[N.x], o[N.z]]); if (p.ground) out.hipLow = Math.min(out.hipLow, now);
    const rot = Object.values(a.b).map(b => b.quaternion.clone()); if (old && dt < .05) rot.forEach((q, i) => { const s = q.angleTo(old[i]) / dt; if (s > out.jerk) { out.jerk = s; out.jerkAt = Object.keys(a.b)[i] + ' at ' + f3(t); } }); old = rot;
  }
  let e = 0; for (const s of G.bv) e += Math.abs(s); out.rest = e; return out;
}
const at = (o, t, k) => { let i = o.t.findIndex(s => s >= t); if (i < 1) i = 1; const u = (t - o.t[i - 1]) / (o.t[i] - o.t[i - 1]); return o.q[i - 1][k] + (o.q[i][k] - o.q[i - 1][k]) * u; };

for (const name of Object.keys(MOVES)) {
  if (show && show !== name) continue; const R = [30, 60, 144].map(f => play(name, f)); R.push(play(name, 60, { a: who[1], hiccup: true }));
  R.forEach((o, i) => { const tag = `${name} ${['30 fps', '60 fps', '144 fps', '60 fps with a 100 ms hiccup'][i]}`; ok(!o.nan, tag + ' not a number'); ok(!o.over, `${tag} joint out of range: ${o.over}`); ok(o.sink < .03, `${tag} foot sinks ${f3(o.sink)} at ${f3(o.sinkAt || 0)}`); ok(o.float < .02, `${tag} standing foot floats ${f3(o.float)} at ${f3(o.floatAt || 0)}`); ok(o.slip < .02, `${tag} standing foot slides ${f3(o.slip)} at ${f3(o.slipAt || 0)}`); if (!['start', 'curve', 'hairpin', 'hurdle'].includes(name)) ok(o.rest < 1.2, `${tag} still swinging at the end ${f3(o.rest)}`); });
  // Same motion at every frame rate: trunk lean and hip height compared through the whole move, small shifts in time allowed.
  let dh = 0, dl = 0; const end = MOVES[name].secs - .15; for (let t = .1; t < end; t += .02) for (const o of [R[0], R[2]]) { let h = 9, l = 9; for (let s = -.034; s <= .035; s += .0085) { h = Math.min(h, Math.abs(at(o, t + s, 0) - at(R[1], t, 0))); l = Math.min(l, Math.abs(at(o, t + s, 1) - at(R[1], t, 1))); } dh = Math.max(dh, h); dl = Math.max(dl, l); }
  ok(dh < (MOVES[name].bounce ? .12 : .08), `${name} hip height differs between frame rates by ${f3(dh)}`); ok(dl < .09, `${name} trunk differs between frame rates by ${f3(dl)}`);
  const c = R[1], lean = c.q.map(q => q[1]); console.log(`  ${name.padEnd(8)} sink ${f3(Math.max(...R.map(o => o.sink)))}  float ${f3(Math.max(...R.map(o => o.float)))}  slip ${f3(Math.max(...R.map(o => o.slip)))}  knee ${c.knee.toFixed(2)}  hips low ${c.hipLow.toFixed(2)}  trunk ${Math.min(...lean).toFixed(2)}..${Math.max(...lean).toFixed(2)}  rates differ ${f3(dh)}/${f3(dl)}  fastest ${c.jerk.toFixed(0)}/s ${c.jerkAt}`);
}
if (!show) {
  const low = n => play(n, 60).hipLow; const a = low('hop'), b = low('leap'), c = low('drop'); console.log(`  hips at the lowest point after a hop ${a.toFixed(2)}, a leap ${b.toFixed(2)}, a drop ${c.toFixed(2)}`); ok(a > b + .02 && b > c + .02, 'a bigger fall must look heavier');
  // Paused, dancing, burned out, new game: no jumps, no leftovers.
  const A = who[0], G = A.phys, w = new World({ seed: 2 }), p = w.players[0]; for (let i = 0; i < 60; i++) { p.vz = -9; p.z -= .15 * (i < 40); A.update(p, 1 / 60, {}); } const was = [...G.out], q = A.b.shin0.quaternion.clone(); for (let i = 0; i < 9; i++) A.update(p, 0, {}); ok(was.every((s, i) => s === G.out[i]) && A.b.shin0.quaternion.angleTo(q) < 1e-6, 'a paused body moves');
  for (const mood of ['dance', 'dead']) { p.vx = p.vz = 0; for (let i = 0; i < 40; i++) A.update(p, 1 / 60, { mood, beat: i / 30 }); ok(G.w === 0 && [...G.out].every((s, i) => i === G.N.y || Math.abs(s - A.now[i]) < 1e-6), mood + ' is not left alone'); }
  p.x = 7; p.z = -12; A.update(p, 1 / 60, {}); ok(G.bv.every(s => Math.abs(s) < 1e-6) && Math.abs(G.feet[0].x - 7) < .6, 'a teleport leaves springs swinging');
  // Cost of the layer alone, and memory it leaves behind.
  const flat = () => .1, time = () => { const st = 'ground', Q = A.now, N = 4000; let s = performance.now(); for (let i = 0; i < N; i++) { p.z -= .01 * (i % 200 < 100 ? 1 : -1); p.vz = i % 200 < 100 ? -6 : 6; G.step(Q, p, 1 / 60, st, A, flat); G.legsTo(A.b); } return (performance.now() - s) / N; }; time(); let ms = 9; for (let i = 0; i < 12; i++) ms = Math.min(ms, time()); // best of twelve: other programs only make it slower
  console.log(`  cost ${(ms * 1000).toFixed(1)} microseconds per person per frame`); ok(ms < .03, 'too slow');
}
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
