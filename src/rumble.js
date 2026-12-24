// Controller vibration. The deep motor (left grip) carries weight, the light motor (right grip) carries detail.
import { listPads } from './ui/padnav.js';

// Each pattern is a list of steps: [deep 0..1, light 0..1, milliseconds].
const beat = k => [[0.7 * k, 0, 90], [0, 0, 130], [0.45 * k, 0, 90], [0, 0, 560]];
export const FEEL = {
  count: () => [[0.15, 0.2, 50]], go: () => [[0.5, 0.6, 150]], tick: () => [[0, 0.3, 45]],
  airJump: () => [[0.55, 0.25, 70], [0.1, 0.7, 90]],
  land: k => [[0.1 + 0.3 * k, 0.15, 45]], dash: () => [[0.25, 0.55, 80]], hop: () => [[0, 0.35, 45]],
  take: k => [[0.1, 0.4 + 0.4 * k, 65]], hit: () => [[1, 1, 190], [0.35, 0.5, 170]], shieldBreak: () => [[0.6, 1, 130], [0, 0.4, 110]],
  shove: () => [[0.4, 0.3, 80]], shoved: () => [[0.9, 0.6, 160]], power: () => [[0, 0.6, 80], [0, 0, 50], [0.1, 0.85, 120]],
  overdrive: () => [[0.1, 0.3, 120], [0.3, 0.6, 120], [0.65, 1, 240]], overdriveEnd: () => [[0, 0.35, 130]], phase: () => [[0.5, 0.3, 260]],
  thud: k => [[0.9 * k, 0.5 * k, 90 + 230 * k]], clear: () => [[0.2, 0.6, 90], [0, 0, 70], [0.2, 0.6, 90], [0, 0, 70], [0.4, 0.9, 240]], ko: () => [[1, 1, 420], [0.5, 0.6, 380], [0.2, 0.3, 380]],
  shock: () => Array.from({ length: 12 }, (_, i) => i % 2 ? [0.15, 0.95, 60] : [0.55, 0.5, 130]), pulse: k => beat(k).slice(0, 3), test: () => [[0.7, 0.7, 220]]
};

export class Rumble {
  /** pads(): the controllers in use, one per player, as { index } or null. */
  constructor(pads, now = () => performance.now()) { this.pads = pads; this.now = now; this.strength = 1; this.run = new Map(); }

  /** who: player number, or null for everybody. A weaker effect never cuts off a stronger one. */
  play(name, who = null, k = 1) {
    if (this.strength <= 0) return; const all = this.pads(), t = this.now();
    for (let i = 0; i < all.length; i++) {
      const g = all[i]; if (!g || (who !== null && who !== i)) continue;
      const steps = FEEL[name](Math.max(0, Math.min(1, k))), power = Math.max(...steps.map(s => Math.max(s[0], s[1] * 0.7))), cur = this.run.get(g.index);
      if (cur && cur.power > power + 0.01) continue;
      const r = { steps, i: -1, until: t, power }; this.run.set(g.index, r); this.next(g.index, r, t);
    }
  }
  /** Once per frame: moves patterns on to their next step. */
  tick() { if (!this.run.size) return; const t = this.now(); for (const [id, r] of this.run) if (t >= r.until) this.next(id, r, t); }
  next(id, r, t) {
    const s = r.steps[++r.i]; if (!s) { this.run.delete(id); return; }
    r.until = t + s[2]; r.power = Math.max(...r.steps.slice(r.i).map(q => Math.max(q[0], q[1] * 0.7)));
    this.send(id, s[0] * this.strength, s[1] * this.strength, s[2]);
  }
  stop() { if (!this.run.size) return; for (const id of this.run.keys()) this.send(id, 0, 0, 0); this.run.clear(); }

  send(id, deep, light, ms) {
    const g = listPads().find(p => p.index === id); if (!g) return; const v = g.vibrationActuator, old = g.hapticActuators?.[0], fine = p => p?.catch?.(() => { });
    try {
      if (v?.playEffect) { if (deep + light <= 0) fine(v.reset?.()); else fine(v.playEffect('dual-rumble', { startDelay: 0, duration: ms + 15, strongMagnitude: deep, weakMagnitude: light })); } // the extra moment hides the seam between steps
      else if (old?.pulse) fine(old.pulse(Math.max(deep, light * 0.7), ms));
    } catch { /* this controller cannot vibrate */ }
  }
}
