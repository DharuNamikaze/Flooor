// The floor as a physical thing during burn-out scenes: 16 x 26 loose tiles on springs. A body knocks them down where
// it hits, they sag under its weight, pass the shock on to their neighbours and bounce back, and the body rides on them.
import { W, L } from '../game/patterns.js';

const H = 1 / 120, N = W * L, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const SPRING = 90, DAMP = 3.4, PASS = 230, LOW = -0.5, HIGH = 1.5; // PASS: how strongly a tile drags its neighbours, gives the speed of the ripple

export class TileField {
  constructor() { this.h = new Float32Array(N); this.v = new Float32Array(N); this.k = Float32Array.from({ length: N }, (_, i) => SPRING * (0.8 + 0.45 * ((i * 7919 % 101) / 101))); this.acc = 0; } // no two tiles are equally stiff
  reset() { this.h.fill(0); this.v.fill(0); this.acc = 0; }
  /** Height under a point. Blends across the seams, so limbs do not catch on edges. */
  height(x, z) {
    const u = clamp(x + W / 2 - 0.5, 0, W - 1.001), w = clamp(z + L / 2 - 0.5, 0, L - 1.001), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, n = j * W + i, h = this.h;
    return (h[n] * (1 - a) + h[n + 1] * a) * (1 - b) + (h[n + W] * (1 - a) + h[n + W + 1] * a) * b;
  }
  /** Changes the speed of the tiles around a point: negative = knocked down, positive = thrown up. */
  kick(x, z, speed, r = 1.2) {
    const cx = x + W / 2 - 0.5, cz = z + L / 2 - 0.5, R = Math.ceil(r * 2);
    for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(L - 1, cz + R); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(W - 1, cx + R); i++) { const d2 = ((i - cx) ** 2 + (j - cz) ** 2) / (r * r), n = j * W + i; this.v[n] = clamp(this.v[n] + speed * Math.exp(-d2 * 1.3), -7, 17); }
  }
  /** What a body does to the floor: the blows of this step, then its weight. */
  load(body, dt) {
    let hard = 0; for (const h of body.hits) if (!h.wall && h.y < 1) { hard = Math.max(hard, h.v); this.kick(h.x, h.z, -Math.min(4.5, h.v * 0.32), 0.9); }
    for (let i = 0; i < body.p.length; i++) { const p = body.p[i]; if (Math.abs(p.x) > W / 2 || Math.abs(p.z) > L / 2) continue; const r = body.rad ? body.rad[i] : 0.15; if (p.y - r < this.height(p.x, p.z) + 0.05 && p.y > -0.6) this.kick(p.x, p.z, -9 * dt, 0.62); }
    return hard;
  }
  step(dt) {
    this.acc = Math.min(0.05, this.acc + dt); const { h, v, k } = this;
    while (this.acc >= H) {
      this.acc -= H;
      for (let j = 0, i = 0; j < L; j++) for (let x = 0; x < W; x++, i++) { const c = h[i], pull = (x ? h[i - 1] : c) + (x < W - 1 ? h[i + 1] : c) + (j ? h[i - W] : c) + (j < L - 1 ? h[i + W] : c) - 4 * c; v[i] += (-k[i] * c - DAMP * v[i] + PASS * pull) * H; }
      for (let i = 0; i < N; i++) { h[i] += v[i] * H; if (h[i] < LOW) { h[i] = LOW; if (v[i] < 0) v[i] *= -0.3; } else if (h[i] > HIGH) { h[i] = HIGH; if (v[i] > 0) v[i] = 0; } }
    }
  }
}
