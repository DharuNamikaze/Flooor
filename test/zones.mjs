// The tower's four places: every floor belongs to one, lightning stays soft and rare, nothing hanging hides the tiles. Run: node test/zones.mjs
import { ZONES, zoneOf, zoneFor, lightning, buildProps } from '../src/render/zones.js';
import { STAGES } from '../src/game/stages.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
ok(STAGES.every((_, i) => ZONES.filter(z => i >= z.first && i <= z.last).length === 1), 'every floor belongs to exactly one zone'); ok(STAGES.map((_, i) => zoneOf(i)).join('') === '0001122233', 'floors 1-3, 4-5, 6-8, 9-10');
ok(['attract', 'endless', 'versus', 'campaign'].every(m => ZONES[zoneFor(m)]), 'every game mode has a zone');
let on = false, n = 0, last = -99, gap = 99, rise = 0, top = 0, prev = 0; for (let t = 0; t < 3600; t += 1 / 60) { const f = lightning(t); rise = Math.max(rise, f - prev); prev = f; top = Math.max(top, f); if (f > .05 && !on) { gap = Math.min(gap, t - last); last = t; on = true; n++; } if (f < .01) on = false; }
ok(gap > 5 && n > 200 && top <= 1, `lightning: ${n} an hour, never closer than ${gap.toFixed(1)} s, brightest ${top.toFixed(2)}`); ok(rise < .3, `and it swells over several pictures (${rise.toFixed(2)} at most per picture)`);
buildProps().forEach((g, k) => { if (!g) return; const p = g.attributes.position.array, i = g.index.array; let nan = 0, low = 0, max = 0; for (const v of p) if (!Number.isFinite(v)) nan++; for (const v of i) max = Math.max(max, v);
  for (let j = 0; j < p.length; j += 3) if (Math.abs(p[j]) < 8 && Math.abs(p[j + 2]) < 13 && p[j + 1] < 6.4) low++; ok(!nan && max < p.length / 3, `${ZONES[k].name}: ${p.length / 3} corners, ${i.length / 3} triangles, all valid`); ok(!low, `${ZONES[k].name}: nothing hangs over the tiles below 6.4 (${low})`); });
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
