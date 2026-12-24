// The double jump: once per flight, never instead of a normal jump, and only for people.
import { World } from '../src/game/world.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
/** presses: times at which jump goes down. hold: seconds it stays down. */
function fly(presses, { fps = 120, hold = 0.2, mx = 0, until = 2.2 } = {}) {
  const w = new World({ mode: 'campaign', stage: 0, humans: 1, bots: 0 }); while (w.state !== 'play') w.step(1 / 60); w.drain(); w.patterns = []; const p = w.players[0], o = { top: 0, jumps: 0, air: 0, lands: 0, land: 0, x: 0 }; p.x = -6; p.z = 0; const x0 = p.x; let k = 0;
  for (let t = 0; t < until; t += 1 / fps) { w.patterns = []; p.input.mx = mx; p.input.held = presses.some(q => t >= q && t < q + hold); if (k < presses.length && t >= presses[k]) { p.input.jump = true; k++; } w.step(1 / fps); o.top = Math.max(o.top, p.y); for (const e of w.drain()) { if (e.type === 'jump') o.jumps++; if (e.type === 'airJump') o.air++; if (e.type === 'land') { o.lands++; o.land ||= t; o.x ||= p.x - x0; } } } return o;
}
const one = fly([0.1]), two = fly([0.1, 0.42]); console.log(`  single jump: ${one.top.toFixed(2)} high, ${(one.land - 0.1).toFixed(2)} s   double: ${two.top.toFixed(2)} high, ${(two.land - 0.1).toFixed(2)} s`);
ok(one.jumps === 1 && !one.air, 'one press, one jump'); ok(two.jumps === 1 && two.air === 1 && two.top > one.top * 1.6 && two.top < 6, 'a second press in the air jumps again, clearly higher'); ok(fly([0.1, 0.35, 0.6, 0.8]).air === 1, 'only once per flight'); const again = fly([0.1, 0.42, 1.6, 1.9], { until: 3.2 }); ok(again.jumps === 2 && again.air === 2, 'ready again after landing');
const late = fly([0.1, one.land - 0.05], { until: 1.6 }); ok(late.air === 0 && late.jumps === 2, 'a press just before landing is still a normal jump'); const f = [30, 60, 144].map(h => fly([0.1, 0.42], { fps: h }).top); ok(Math.max(...f) - Math.min(...f) < 0.6, `same height at 30, 60, 144 fps: ${f.map(v => v.toFixed(2))}`);
ok(fly([0.1, 0.42], { mx: 1 }).x > fly([0.1], { mx: 1 }).x * 1.3, 'carries you further');
{ const w = new World({ mode: 'versus', humans: 0, bots: 5, skill: 0.9 }); let n = 0, j = 0; for (let i = 0; i < 60 * 40; i++) { w.step(1 / 60); for (const e of w.drain()) { if (e.type === 'airJump') n++; if (e.type === 'jump') j++; } } ok(n === 0 && j > 10, `bots play as before: ${j} jumps, ${n} double jumps`); }
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
