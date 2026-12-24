// Pixel art for the 20 x 12 LED wall: title, countdown, sun wheel, bosses, messages.
import { WALL } from './light.js';
const C = WALL.cols, R = WALL.rows;
const F3 = { A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '111101101101111', P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '111100111001111', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001011001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001010010', 8: '111101111101111', 9: '111101111001111', '!': '010010010000010', '+': '000010111010000', ' ': '000000000000000' };
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];

export class WallArt {
  constructor(panel) { this.p = panel; this.flash = 0; this.flashC = [1, 1, 1]; this.msg = null; this.dead = 0; this.hurt = 0; this.waves = []; this.bleed = 0; }
  px(x, y, r, g, b) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= C || y >= R) return; const i = (y * C + x) * 3, G = this.p.goal; G[i] = r; G[i + 1] = g; G[i + 2] = b; }
  text(s, y, col, x = null, tone = null) {
    x ??= Math.floor((C - (s.length * 4 - 1)) / 2);
    for (const ch of s) {
      const f = F3[ch] || F3[' '];
      for (let i = 0; i < 15; i++) if (f[i] === '1') { const X = x + i % 3, Y = y + Math.floor(i / 3), k = tone ? tone(X, Y) : 1; this.px(X, Y, col[0] * k, col[1] * k, col[2] * k); }
      x += 4;
    }
  }
  big(n, col) { // digits at double size
    const f = F3[n] || F3[' '], x0 = 7;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 6; x++) if (f[Math.floor(y / 2) * 3 + Math.floor(x / 2)] === '1') this.px(x0 + x, 1 + y, ...col);
  }
  say(s, col, t = 1.1, s2 = null) { this.msg = { s, s2, col, t }; }
  hitFlash(col, k = 1) { this.flash = k; this.flashC = col; }

  draw(dt, st) {
    const { t, beat, mode, level = 0, look = 0, lookY = 0, boss, count, bars } = st, G = this.p.goal, pulse = 1 - (beat % 1);
    this.flash = Math.max(0, this.flash - dt * 3.2); this.hurt = Math.max(0, this.hurt - dt * 2.5); this.dead = Math.max(0, this.dead - dt);
    // Idle backlight with an equaliser rising from the bottom.
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const b = 0.034 + 0.009 * Math.sin(x * 0.7 + y * 0.9 + t * 1.3);
      const h = bars ? bars[x] * 6 : 0, on = R - y <= h ? 0.16 * (1 - (R - y) / 9) : 0;
      this.px(x, y, b * 0.8 + on * (0.2 + level), b + on * (0.9 - level * 0.7), b * 0.95 + on * 0.8);
    }
    if (mode === 'title') {
      const sweep = (t * 9) % 40 - 8, tone = (X, Y) => 1 + 2.2 * Math.exp(-((X + Y * 0.6 - sweep) ** 2) / 5);
      this.text('FLOOR', 0, [0.5, 0.66, 0.58], 0, tone);
      this.text('SHOCK', 6, [1.9, 0.015, 0.008], 0, tone);
      if (Math.sin(t * 2.1) > 0.97) for (let i = 0; i < 4; i++) this.px(Math.random() * C, Math.random() * R, 2, 2, 2);
    } else if (count) {
      this.big(count, [0.55 + pulse * 0.7, 0.75 + pulse * 0.7, 0.65 + pulse * 0.7]);
    } else if (this.msg) {
      const m = this.msg, k = 0.5 + pulse * 0.4, col = m.col.map(c => c * k);
      if (m.s2) { this.text(m.s, 0, col); this.text(m.s2, 7, col); } else this.text(m.s, 3, col);
      if ((m.t -= dt) <= 0) this.msg = null;
    } else if (boss) this.boss(boss, t, pulse, look, lookY);
    else this.sun(beat, pulse);
    if (this.bleed > 0) for (let x = 0; x < C; x++) { // burn-out scenes: the letters run down the wall
      const n = Math.sin(x * 78.2) * 43.7, k = n - Math.floor(n), end = Math.max(0, this.bleed - k * 1.6) * (1.1 + 2.3 * k); let y = R - 1; while (y >= 0 && G[(y * C + x) * 3] < 0.4) y--;
      for (let j = 1; y >= 0 && j <= end && y + j < R; j++) this.px(x, y + j, (0.75 - 0.06 * j) * Math.min(1, end - j + 0.4) + 0.05, 0.004, 0.003);
    }
    for (const w of this.waves) {
      w.r += dt * 22; w.a -= dt * 2;
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) { const d = Math.hypot(x - w.x, y - w.y); if (Math.abs(d - w.r) < 1.3) { const i = (y * C + x) * 3; for (let c = 0; c < 3; c++) G[i + c] += w.c[c] * Math.max(0, w.a); } }
    }
    this.waves = this.waves.filter(w => w.a > 0);
    if (this.flash > 0) for (let i = 0; i < C * R * 3; i++) G[i] += this.flashC[i % 3] * this.flash;
    if (this.dead > 0) for (let i = 0; i < C * R; i++) { const on = Math.random() > this.dead * 0.9 ? 0.4 : 0; for (let c = 0; c < 3; c++) G[i * 3 + c] *= this.dead > 0.8 ? 0 : on; }
    this.p.update(dt, 45, 16);
  }
  /** The hall's own sign while nothing else is shown: a stone sun wheel that moves on one notch with every beat, its gem beating along. */
  sun(beat, pulse) {
    const k = Math.min(1, (beat % 1) * 3), turn = (Math.floor(beat) + k * k * (3 - 2 * k)) * Math.PI / 8, hot = 0.8 + pulse * 0.45;
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const dx = x - (C - 1) / 2, dy = y - (R - 1) / 2, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (r < 1.5) this.px(x, y, 0.1, 1.25 * hot, 1.05 * hot); else if (r < 2.4) this.px(x, y, 0.02, 0.05 + 0.2 * pulse, 0.05 + 0.18 * pulse);
      else if (r < 3.5) this.px(x, y, 1.15 * hot, 0.5 * hot, 0.05);
      else if (r < 6) { const s = Math.cos(a * 8 - turn * 8 / 2); if (s > 0.1) { const e = (1.25 - r * 0.14) * hot; this.px(x, y, 0.95 * e, 0.36 * e, 0.03); } }
      else { const s = (Math.abs(dx) + Math.abs(dy) * 0.7 - beat * 2) % 4, on = (s + 4) % 4 < 1.3 ? 0.55 : 0.12; this.px(x, y, 0.3 * on, 0.42 * on, 1.0 * on); } // ripples run outwards
    }
  }
  heartBreak() { this.msg = null; this.flash = 1; this.flashC = [3, 0.03, 0.02]; }

  boss(b, t, pulse, look, lookY) {
    const rage = 1 - b.hp / b.max, hurt = this.hurt > 0, sh = hurt ? (Math.random() * 3 - 1) | 0 : 0;
    const red = hurt ? [1.1, 1, 0.9] : [1.7 + rage + pulse * 0.5, 0.012 + 0.05 * (1 - rage), 0.006];
    if (b.id === 'core') { // one giant eye
      const cx = 9.5 + sh, cy = 5.5, ix = cx + look * 3, iy = cy + lookY * 1.2;
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
        const e = ((x - cx) / 9.4) ** 2 + ((y - cy) / 5.6) ** 2, d = Math.hypot(x - ix, y - iy);
        if (e < 1) { if (d < 1.2) this.px(x, y, 0, 0, 0); else if (d < 3.1) this.px(x, y, ...red); else this.px(x, y, 0.9, 0.62 - rage * 0.5, 0.5 - rage * 0.45); }
        else if (e < 1.45) this.px(x, y, red[0] * 0.55, red[1] * 0.4, 0.02);
      }
      if (t % 3.7 < 0.13) for (let y = 0; y < R; y++) if (Math.abs(y - 5.5) > 1) for (let x = 0; x < C; x++) this.px(x, y, red[0] * 0.3, 0.02, 0.01);
      return;
    }
    const L = Math.round(look * 1.2);
    for (const s of [0, 1]) for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) {
      const X = (s ? 12 : 3) + x + sh, inner = s ? x : 4 - x; // angry brow slopes towards the middle
      if (y === 0 && inner < 2) continue;
      const pupil = Math.abs(x - 2 - L) < 1 && y >= 1 + (lookY > 0.2 ? 1 : 0) && y <= 2 + (lookY > 0.2 ? 1 : 0);
      this.px(X, 1 + y, ...(pupil ? [0, 0, 0] : red));
    }
    const open = 1 + Math.round(pulse * 2 + rage);
    for (let x = 0; x < 14; x++) {
      const tooth = x % 2;
      this.px(3 + x + sh, 7, ...red);
      for (let y = 0; y < open; y++) this.px(3 + x + sh, 8 + y, ...(tooth && y < 1 ? [1.4, 1.4, 1.3] : [0.35, 0, 0]));
      this.px(3 + x + sh, 8 + open, ...(tooth ? red : [1.4, 1.4, 1.3]));
    }
  }
}
export { HEART };
