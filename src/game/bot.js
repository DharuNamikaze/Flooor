// Computer players. They read the floor a split second ahead, like a person would,
// and sometimes react too late, also like a person would.
import { HOT, WARN, ISLAND, PAD, PADHOT, W, L } from './patterns.js';

const safe = v => v === ISLAND || v === PAD || v === PADHOT;

export function think(p, w, dt) {
  const A = p.ai, I = p.input;
  I.held = true;
  A.t = (A.t ?? 0) - dt;
  if (A.t <= 0 || !w.pads.includes(A.pad) || A.pad.state !== 'on') {
    A.t = 0.35 + w.rnd() * 0.3;
    let best = null, bs = 1e9;
    for (const q of w.pads) {
      if (q.state !== 'on') continue;
      let s = Math.hypot(q.x - p.x, q.z - p.z);
      for (const o of w.players) if (o !== p && Math.hypot(q.x - o.x, q.z - o.z) < s - 2) s += w.race ? 5 : 12;
      if (s < bs) { bs = s; best = q; }
    }
    A.pad = best;
  }
  let tx = A.pad ? A.pad.x : 0, tz = A.pad ? A.pad.z : 0;

  // When most of the floor is about to burn, the nearest safe tile beats any pad.
  let bad = 0; const c = w.grid.c;
  for (let i = 0; i < c.length; i += 3) if (c[i] === WARN || c[i] === HOT) bad++;
  const here = w.level(p.x, p.z);
  // Amber means there is still time to grab a pad, so only bail out after a moment.
  const mostly = bad > c.length / 3 * 0.75;
  A.amber = mostly ? (A.amber ?? 0) + dt * w.worldScale : 0;
  if (mostly && A.amber > 1.1) {
    let bd = 1e9;
    for (let z = 0, i = 0; z < L; z++) for (let x = 0; x < W; x++, i++) if (safe(c[i])) {
      const wx = x - W / 2 + 0.5, wz = z - L / 2 + 0.5, d = Math.hypot(wx - p.x, wz - p.z);
      if (d < bd) { bd = d; tx = wx; tz = wz; }
    }
  }

  let dx = tx - p.x, dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.35) { dx = dz = 0; } else { dx /= d; dz /= d; }

  const ahead = 0.17, fx = p.x + p.vx * ahead, fz = p.z + p.vz * ahead;
  const soon = w.level(fx, fz, w.future), now = here === HOT && p.inv <= 0;
  const threat = soon === HOT || now;
  if (threat && !A.threat) A.miss = w.rnd() > w.skill;
  A.threat = threat;
  if (p.ground && threat && !A.miss && p.stun <= 0) I.jump = true;
  // Falling back into the red: air-dash clear of it.
  if (!p.ground && p.vy < -5 && p.y < 1.5 && w.level(p.x + p.vx * 0.12, p.z + p.vz * 0.12, w.future) === HOT && p.airDash && !A.miss) {
    if (d < 0.35) { dx = p.x > 0 ? -1 : 1; dz = 0; }
    I.dash = true;
  }
  if (p.ground && d > 9 && w.rnd() < dt * 0.8) I.dash = true;
  if (p.energy >= 100 && !w.race) I.power = true;
  I.mx = dx; I.mz = dz;
}
