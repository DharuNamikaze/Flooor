// Plays the whole game without graphics. Run: npm test   (or: node test/sim.mjs campaign)
import { World } from '../src/game/world.js';
import { STAGES, mixWave } from '../src/game/stages.js';
import { Grid, createPattern, W, L, HOT, WARN, ISLAND } from '../src/game/patterns.js';

const only = process.argv[2]; let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('  FAIL', m); } };
const DT = 1 / 90;

const suites = {
  rules() {
    const mk = o => { const w = new World({ seed: 1, ...o }); while (w.state === 'ready') w.step(DT); w.patterns = []; w.drain(); return w; };
    const run = (w, s) => { for (let t = 0; t < s; t += DT) w.step(DT); };
    let w = mk(), p = w.players[0];
    // jump: height and air time
    p.input.jump = p.input.held = true; let top = 0, air = 0;
    do { w.step(DT); top = Math.max(top, p.y); air += DT; } while (!p.ground);
    ok(top > 1.8 && top < 2.6, 'jump height ' + top); ok(air > 0.62 && air < 0.78, 'air time ' + air);
    // short hop is shorter
    p.input.jump = true; p.input.held = false; let t2 = 0; do { w.step(DT); t2 = Math.max(t2, p.y); } while (!p.ground);
    ok(t2 < top * 0.75, 'short hop ' + t2);
    // red burns, grants a grace period, never twice in a row
    const burn = { t: 9, lead: 0, paint: G => G.each(() => HOT) };
    w = mk(); p = w.players[0]; w.pads = []; w.patterns = [burn]; w.step(DT);
    ok(w.hearts === 4, 'one heart lost'); run(w, 1); ok(w.hearts === 4, 'grace period');
    run(w, 9); ok(w.state === 'dead', 'dies at zero hearts'); ok(w.hearts === 0, 'hearts end at 0, got ' + w.hearts);
    // amber never burns
    w = mk(); w.patterns = [{ t: 9, lead: 0, paint: G => G.each(() => WARN) }]; run(w, 1); ok(w.hearts === 5, 'amber is harmless');
    // pads are safe inside red, and can be taken there
    w = mk(); p = w.players[0]; const q = w.pads[0]; p.x = q.x; p.z = q.z; w.patterns = [burn]; run(w, 0.44);
    ok(w.hearts === 5 && !w.taken, 'pad is safe'); run(w, 0.1); ok(w.taken === 1 && w.pads.some(x => x.state === 'on'), 'pad taken and replaced');
    // shield
    w = mk(); w.players[0].shield = true; w.pads = []; w.patterns = [burn]; w.step(DT); ok(w.hearts === 5 && !w.players[0].shield, 'shield absorbs');
    // freeze stops hazards, overdrive slows them
    w = mk(); w.freeze = 3; const b0 = w.beat; run(w, 1); ok(w.beat === b0, 'freeze stops beat');
    w = mk(); w.players[0].energy = 100; w.players[0].input.power = true; w.step(DT); ok(w.overdrive > 4, 'overdrive starts'); const b1 = w.beat; run(w, 1);
    ok(Math.abs((w.beat - b1) / (w.bpm / 60) - 0.35) < 0.03, 'overdrive slows to 35%'); run(w, 4); ok(w.overdrive === 0, 'overdrive ends');
    // clock
    w = mk(); w.time = 0.5; run(w, 1); ok(w.state === 'dead', 'clock runs out');
    // stays on the floor whatever the input
    w = mk(); p = w.players[0]; for (let i = 0; i < 4000; i++) { p.input.mx = Math.sin(i / 50); p.input.mz = Math.cos(i / 31); p.input.dash = i % 60 === 0; p.input.jump = i % 47 === 0; w.step(DT); ok(Math.abs(p.x) <= W / 2 && Math.abs(p.z) <= L / 2 && p.y >= 0 && Number.isFinite(p.x + p.y + p.z), 'in bounds'); }
    // co-op: two pads for two players
    w = mk({ humans: 2 }); ok(w.pads.length === 2, 'co-op has two pads');
    // shove
    w = mk({ mode: 'versus', humans: 1, bots: 1 }); const [a, b] = w.players; w.skill = 1; b.x = a.x; b.z = a.z - 1.5; a.dx = 0; a.dz = -1; a.input.dash = true; let hit = false;
    for (let i = 0; i < 15; i++) { w.step(DT); hit ||= w.drain().some(e => e.type === 'shove'); } ok(hit, 'dash shoves rivals');
    // same wall button both ways of dying at once cannot double-finish
    w = mk(); w.finish('clear'); w.finish('dead'); ok(w.state === 'clear', 'finish only once');
  },

  // How long does each hazard keep a single tile red, compared with the time a jump gives you?
  fairness() {
    const all = new Map();
    STAGES.forEach((s, i) => s.phases.forEach(ph => ph.forEach(q => all.set(JSON.stringify(q) + s.bpm, [q, s.bpm, 'stage ' + (i + 1)]))));
    let seed = 1; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 1; n < 14; n++) for (let k = 0; k < 8; k++) for (const q of mixWave(n, r)) all.set(JSON.stringify(q) + n, [q, Math.min(186, 138 + (n - 1) * 5), 'wave ' + n]);
    for (const [q, bpm, where] of all.values()) {
      if (['snake', 'flood', 'crusher'].includes(q.type)) continue; // dodged by running, not by jumping
      const p = createPattern(q), G = new Grid(), run = new Float32Array(W * L), dt = 1 / 60, hist = {}; let n = 0;
      const w = { players: [], bpm, emit() {} };
      for (let t = 0; t < 40; t += dt) {
        p.t += dt * bpm / 60; p.update?.(p.t, w); G.clear(); G.lead = p.t < p.lead; p.paint(G, p.t);
        for (let i = 0; i < run.length; i++) if (G.c[i] === HOT) run[i] += dt; else if (run[i]) { const k = run[i] > 0.62 ? 'long' : 'ok'; hist[k] = (hist[k] || 0) + 1; n++; run[i] = 0; }
      }
      const share = (hist.long || 0) / Math.max(1, n);
      ok(n > 0, `${where} ${q.type} never burns`);
      ok(share < 0.16, `${where} ${JSON.stringify(q)}: ${(share * 100).toFixed(0)}% of passes outlast a jump`);
    }
    // floods always leave islands
    const f = createPattern({ type: 'flood' }), G = new Grid();
    for (let t = 0; t < 200; t += 0.1) { G.clear(); f.paint(G, t); if (G.c.includes(HOT)) ok(G.c.filter(c => c === ISLAND).length >= 32, 'islands at ' + t); }
  },

  // A good (not perfect) player must be able to finish every stage.
  campaign() {
    STAGES.forEach((s, i) => {
      let wins = 0, hits = 0, left = 0, N = 14;
      for (let k = 0; k < N; k++) {
        const w = new World({ stage: i, humans: 0, bots: 1, seed: 100 + k, skill: 0.94 });
        for (let t = 0; t < 200 && w.state !== 'clear' && w.state !== 'dead'; t += DT) { w.step(DT); w.drain(); }
        ok(w.state === 'clear' || w.state === 'dead', `stage ${i + 1} never ended`);
        if (w.state === 'clear') { wins++; left += w.time; } hits += w.hitsTaken;
      }
      console.log(`  stage ${String(i + 1).padStart(2)} ${s.name.padEnd(16)} bot wins ${wins}/${N}  hits ${(hits / N).toFixed(1)}  time left ${(left / Math.max(1, wins)).toFixed(0)}s`);
      ok(wins >= 3, `stage ${i + 1} looks unwinnable`);
    });
  },

  endless() {
    const waves = [];
    for (let k = 0; k < 12; k++) {
      const w = new World({ mode: 'endless', humans: 0, bots: 1, seed: k, skill: 0.94 });
      for (let t = 0; t < 400 && w.state !== 'dead'; t += DT) { w.step(DT); w.drain(); }
      waves.push(w.wave);
    }
    console.log('  waves reached', waves.join(' ')); ok(Math.max(...waves) >= 4, 'endless is too brutal'); ok(waves.every(x => x >= 1), 'x');
  },

  versus() {
    for (let k = 0; k < 6; k++) {
      const w = new World({ mode: 'versus', humans: 0, bots: 4, seed: k, skill: 0.85 });
      for (let t = 0; t < 120 && w.state !== 'over'; t += DT) { w.step(DT); w.drain(); }
      ok(w.state === 'over', 'versus ends'); console.log('  scores', w.players.map(p => p.score).join(' '), ' pads', w.players.map(p => p.pads).join(' '));
    }
  }
};
for (const [n, f] of Object.entries(suites)) if (!only || only === n) { console.log(n); f(); }
console.log(bad ? `${bad} failures` : 'all passed'); process.exit(bad ? 1 : 0);
