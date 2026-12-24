// Every sound is synthesised live: hard techno that follows the stage, plus effects.
import { Ambience } from './ambience.js';
const ROOT = 43.65; // F1
const hz = n => ROOT * 2 ** (n / 12);
const BASS = [[0, 0, 0, 0], [0, 0, 3, 3], [0, 0, 0, -2], [5, 5, 3, 3], [0, 0, 1, 1]];
const LEAD = [
  [24, , , 24, , , 27, , 24, , , 31, , 29, 27, ],
  [36, , 24, , 27, , 24, 31, , 24, , 34, , 31, 29, 27],
  [24, 36, , 25, , 36, 24, , 28, , 24, 36, , 25, 24, ],
  [31, , 36, , 39, , 36, , 31, , 34, , 36, 34, 31, 29]];

export class Audio {
  constructor() { this.place = new Ambience(); this.ctx = null; this.bpm = 132; this.level = 0; this.song = 0; this.vol = { music: 0.7, sfx: 0.85 }; this.bars = new Float32Array(20); this.step = 0; this.next = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' }), g = (v = 1) => { const n = c.createGain(); n.gain.value = v; return n; };
    this.master = g(0.85); const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.12;
    this.master.connect(comp); comp.connect(c.destination);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; this.lp.Q.value = 2;
    this.music = g(this.vol.music); this.sfx = g(this.vol.sfx); this.drum = g(0.95); this.duck = g(1); this.syn = g(0.75);
    this.syn.connect(this.duck); this.duck.connect(this.lp); this.drum.connect(this.lp); this.lp.connect(this.music); this.music.connect(this.master); this.sfx.connect(this.master);
    // Shared echo and room.
    const d = c.createDelay(1); d.delayTime.value = 0.28; const fb = g(0.36), wet = g(0.3), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    d.connect(hp); hp.connect(fb); fb.connect(d); hp.connect(wet); wet.connect(this.lp); this.echo = d;
    const n = c.sampleRate * 1.5, buf = c.createBuffer(1, n, c.sampleRate), a = buf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; this.noise = buf;
    const s = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; s[i] = Math.tanh(x * 3.4); } this.curve = s;
    this.an = c.createAnalyser(); this.an.fftSize = 512; this.an.smoothingTimeConstant = 0.7; this.lp.connect(this.an); this.fft = new Uint8Array(256);
    this.next = c.currentTime + 0.08; this.step = 0; this.place.attach(c, this.sfx);
    c.resume?.();
  }
  volume(k, v) { this.vol[k] = v; if (this.ctx) this[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }
  /** The song position in beats, for keeping hazards locked to the kick drum. */
  beat() { if (!this.ctx || this.ctx.state !== 'running') return null; const sd = 15 / this.bpm; return (this.step - (this.next - this.ctx.currentTime) / sd) / 4; }
  tempo(b) { this.bpm = b; if (this.echo) this.echo.delayTime.setTargetAtTime(45 / b, this.ctx.currentTime, 0.05); }
  set(song, level) { this.song = song; this.level = level; }
  muffle(f, t = 0.08) { this.place.muffle(f, t); this.ctx && this.lp.frequency.setTargetAtTime(f, this.ctx.currentTime, t); }
  suspend(v) { if (this.ctx) v ? this.ctx.suspend() : this.ctx.resume(); }

  tick() {
    const c = this.ctx; if (!c || c.state !== 'running') return this.bars.forEach((_, i, a) => { a[i] *= 0.9; });
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.13) { this.play16(this.step, this.next); this.step++; this.next += 15 / this.bpm; }
    this.an.getByteFrequencyData(this.fft);
    for (let i = 0; i < 20; i++) { const b = Math.floor(1 + (i / 19) ** 2 * 110); this.bars[i] = (this.fft[b] / 255) ** 1.6; }
  }

  osc(type, f, t, len, vol, out, { f2, det = 0, a = 0.003, dist, lp, lp2, q = 1 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.detune.value = det; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + len); let n = o;
    if (lp) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = q; l.frequency.setValueAtTime(lp, t); l.frequency.exponentialRampToValueAtTime(lp2 || lp, t + len); n.connect(l); n = l; }
    if (dist) { const w = c.createWaveShaper(); w.curve = this.curve; n.connect(w); n = w; }
    n.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02); return g;
  }
  hiss(t, len, vol, out, type = 'highpass', f = 7000, f2, q = 0.7) {
    const c = this.ctx, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; l.type = type; l.Q.value = q; l.frequency.setValueAtTime(f, t); if (f2) l.frequency.exponentialRampToValueAtTime(f2, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(l); l.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + len + 0.02);
  }

  play16(i, t) {
    const s = i % 16, bar = Math.floor(i / 16), L = this.level, D = this.drum, S = this.syn, fill = bar % 8 === 7 && s >= 12;
    if (s % 4 === 0 && !(fill && s === 12 && L < 3)) {
      this.osc('sine', 190, t, 0.3, 0.95, D, { f2: 41, dist: true, a: 0.001 }); this.osc('sine', 52, t, 0.24, 0.42, D, { f2: 40 }); this.hiss(t, 0.02, 0.24, D, 'highpass', 3000);
      this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.25, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.17);
    }
    if (L >= 3 && s % 4 === 3 && bar % 2) this.osc('sine', 170, t, 0.16, 0.4, D, { f2: 44, dist: true, a: 0.001 });
    const b = BASS[this.song % BASS.length][bar % 4];
    if (s % 4 !== 0) this.osc('sawtooth', hz(b), t, 0.11, 0.42, S, { lp: 380 + L * 170 + (s % 4) * 90, lp2: 110, q: 6 });
    if (s % 4 === 2) this.hiss(t, 0.09, 0.19, D, 'highpass', 8000);
    if (L >= 1) this.hiss(t, 0.026, s % 2 ? 0.045 : 0.08, D, 'highpass', 10500);
    if (L >= 1 && s % 8 === 4) { this.hiss(t, 0.15, 0.3, D, 'bandpass', 1700, 1300, 1.1); this.hiss(t + 0.011, 0.1, 0.16, D, 'bandpass', 2300, 1800, 1); }
    if (fill && L >= 1) this.hiss(t, 0.07, 0.12 + (s - 12) * 0.07, D, 'bandpass', 1900, 1500, 1);
    const n = LEAD[this.song % LEAD.length][s];
    if (n !== undefined && (L >= 2 || (L >= 1 && bar % 4 >= 2) || bar % 8 >= 4)) {
      const cut = 600 + 500 * L + 700 * (0.5 + 0.5 * Math.sin(bar * 0.8 + s * 0.2)), v = L ? 0.12 : 0.07;
      const g = this.osc('sawtooth', hz(n + b), t, 0.15, v, S, { lp: cut * 2.4, lp2: cut * 0.4, q: 11, dist: L >= 2 }); g.connect(this.echo);
      if (L >= 3) this.osc('square', hz(n + b + 12), t, 0.1, 0.035, S, { lp: 4200, lp2: 900, q: 2 }).connect(this.echo);
    }
    if (s === 0 && bar % 2 === 0) for (const k of [24, 27, 31]) this.osc('sawtooth', hz(k + b), t, 60 / this.bpm * 3, 0.02 + (L === 0) * 0.018, S, { a: 0.1, lp: 900 + L * 300, lp2: 400, det: k * 0.6 - 16 });
    if (L >= 1 && s === 0 && bar % 8 === 0 && bar) this.hiss(t, 1.4, 0.13, D, 'highpass', 5000);
  }

  // ---- effects ----
  fx(name, a = 0) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + 0.002, X = this.sfx, o = (...z) => this.osc(...z), n = (...z) => this.hiss(...z);
    switch (name) {
      case 'airJump': o('triangle', 180, t, 0.3, 0.2, X, { f2: 760 }); o('sine', 70, t, 0.22, 0.32, X, { f2: 38 }); n(t, 0.26, 0.14, X, 'bandpass', 1500); break;
      case 'jump': o('sine', 240, t, 0.14, 0.16, X, { f2: 620 }); n(t, 0.08, 0.05, X, 'highpass', 3000); break;
      case 'land': o('sine', 130, t, 0.09, 0.2 * a, X, { f2: 60 }); n(t, 0.05, 0.08 * a, X, 'lowpass', 1200); break;
      case 'step': o('sine', 96 + Math.random() * 16, t, 0.06, 0.13 * a, X, { f2: 52 }); n(t, 0.035, 0.055 * a, X, 'lowpass', 1500 + Math.random() * 700); break;
      case 'splash': n(t, 0.5, 0.34 * a, X, 'lowpass', 2600, 420, 0.8); n(t + 0.05, 0.34, 0.16 * a, X, 'bandpass', 1500, 620, 1.6); [0.12, 0.2, 0.31].forEach((d, i) => o('sine', 420 + i * 170, t + d, 0.07, 0.05 * a, X, { f2: 900 + i * 190 })); break;
      case 'sizzle': n(t, 0.9, 0.26 * a, X, 'highpass', 2600, 6500, 0.6); n(t, 0.3, 0.3 * a, X, 'lowpass', 900, 200, 0.8); o('sine', 84, t, 0.24, 0.3 * a, X, { f2: 190, a: 0.02 }); [0.1, 0.19, 0.33, 0.52].forEach(d => n(t + d, 0.03, 0.2 * a, X, 'bandpass', 2400 + Math.random() * 2200, 0, 2)); break;
      case 'skid': n(t, 0.13, 0.075, X, 'bandpass', 2100, 1100, 3); n(t, 0.1, 0.05, X, 'lowpass', 700); break;
      case 'dash': n(t, 0.22, 0.3, X, 'bandpass', 900, 5200, 1.4); break;
      case 'over': o('triangle', hz(43 + a), t, 0.1, 0.13, X, { f2: hz(50 + a) }); break;
      case 'charge': o('sawtooth', 220, t, 0.32, 0.07, X, { f2: 880, lp: 2600 }); break;
      case 'take': { const k = [0, 3, 7, 10, 12, 15, 19, 22][Math.min(7, a)]; [0, 7, 12].forEach((v, i) => o('square', hz(36 + k + v), t + i * 0.045, 0.2, 0.09, X, { lp: 5200 })); o('sine', hz(48 + k), t, 0.4, 0.12, X); n(t, 0.12, 0.08, X); break; }
      case 'hit': o('sawtooth', 320, t, 0.45, 0.4, X, { f2: 38, dist: true }); n(t, 0.35, 0.42, X, 'lowpass', 3600, 200); o('square', 58, t, 0.3, 0.25, X, { f2: 30 }); break;
      case 'shieldBreak': [0, 5, 11, 17].forEach((v, i) => o('triangle', 1900 - v * 60, t + i * 0.03, 0.25, 0.12, X, { f2: 500 })); n(t, 0.4, 0.2, X, 'highpass', 5000); break;
      case 'meteor': o('sine', 110, t, 0.42, 0.5 * a, X, { f2: 28, dist: true }); n(t, 0.26, 0.3 * a, X, 'lowpass', 1800, 160); break;
      case 'shove': n(t, 0.14, 0.32, X, 'lowpass', 1500, 250); o('square', 150, t, 0.13, 0.2, X, { f2: 60 }); break;
      case 'power': [0, 4, 7, 12, 16].forEach((v, i) => o('triangle', hz(48 + v), t + i * 0.055, 0.26, 0.15, X)); break;
      case 'powerOn': [0, 7].forEach((v, i) => o('sine', hz(55 + v), t + i * 0.1, 0.2, 0.1, X)); break;
      case 'overdrive': o('sawtooth', 60, t, 1, 0.3, X, { f2: 480, lp: 500, lp2: 6000, dist: true }); n(t, 1, 0.2, X, 'bandpass', 300, 6000, 2); break;
      case 'overdriveEnd': o('sawtooth', 420, t, 0.5, 0.16, X, { f2: 60, lp: 2600 }); break;
      case 'freeze': [36, 43, 48, 55].forEach((v, i) => o('sine', hz(v + 24), t + i * 0.02, 0.9, 0.07, X)); n(t, 0.8, 0.1, X, 'highpass', 8000, 3000); break;
      case 'padLost': o('square', 200, t, 0.2, 0.12, X, { f2: 110, lp: 1500 }); o('square', 150, t + 0.12, 0.25, 0.12, X, { f2: 80, lp: 1200 }); break;
      case 'count': o('square', hz(36), t, 0.2, 0.2, X, { lp: 3600 }); o('sine', hz(48), t, 0.25, 0.15, X); break;
      case 'go': [48, 55, 60].forEach(v => o('sawtooth', hz(v), t, 0.6, 0.11, X, { lp: 6000, lp2: 900 })); n(t, 0.7, 0.24, X, 'highpass', 4000); break;
      case 'tick': o('square', hz(60), t, 0.06, 0.12, X); break;
      case 'bossHit': o('sawtooth', 700, t, 0.3, 0.26, X, { f2: 70, dist: true }); n(t, 0.2, 0.25, X, 'bandpass', 2600, 500, 1); break;
      case 'boom': o('sine', 95, t, 1.8, 0.8, X, { f2: 22, dist: true }); n(t, 1.8, 0.55, X, 'lowpass', 4200, 90); n(t + 0.1, 1.3, 0.3, X, 'highpass', 3000); break;
      case 'clear': [0, 4, 7, 12, 16, 19, 24].forEach((v, i) => o('square', hz(36 + v), t + i * 0.075, 0.45, 0.09, X, { lp: 4600 })); break;
      case 'dead': [12, 8, 5, 0].forEach((v, i) => o('sawtooth', hz(24 + v), t + i * 0.17, 0.5, 0.17, X, { lp: 1800, lp2: 300 })); o('sine', 120, t, 1.4, 0.45, X, { f2: 25 }); break;
      case 'blow': o('sine', 74, t, 1.5, 0.55 * a, X, { f2: 24, dist: true }); n(t, 0.07, 0.3 * a, X, 'lowpass', 5200, 300); [29.1, 29.5, 43.6].forEach(f => o('sawtooth', f * 2, t + 0.02, 1.9, 0.13 * a, X, { f2: f * 1.88, a: 0.05, lp: 900, lp2: 90, q: 3, dist: true })); if (a > 0.6) o('sine', 5150, t + 0.05, 2.6, 0.018, X, { a: 0.3 }); break;
      case 'gore': n(t, 0.16, 0.34 * a, X, 'lowpass', 1500, 260, 1.2); n(t + 0.02, 0.22, 0.2 * a, X, 'bandpass', 620, 210, 5); [0.03, 0.07, 0.12, 0.2, 0.27].forEach(d => o('sine', 150 + Math.random() * 260, t + d, 0.05, 0.09 * a, X, { f2: 70 + Math.random() * 60 })); if (a > 0.7) { n(t, 0.03, 0.3 * a, X, 'bandpass', 2300, 900, 3); n(t + 0.035, 0.025, 0.22 * a, X, 'bandpass', 1500, 700, 3); } break; // wet, and a crack when it is hard
      case 'drip': o('sine', 520 + Math.random() * 420, t, 0.06, 0.055 * a, X, { f2: 1300 + Math.random() * 500 }); n(t, 0.03, 0.03 * a, X, 'lowpass', 1600); break;
      case 'tile': n(t, 0.05, 0.22 * a, X, 'bandpass', 1500 + Math.random() * 900, 500, 2.4); o('triangle', 150 + Math.random() * 50, t, 0.13, 0.22 * a, X, { f2: 62 }); break;
      case 'heart': [0, 0.17].forEach((d, i) => { o('sine', 62 - i * 6, t + d, 0.24, (0.75 - i * 0.25) * a, X, { f2: 34, a: 0.012 }); n(t + d, 0.05, 0.1 * a, X, 'lowpass', 240); }); break;
      case 'ui': o('square', hz(48 + a), t, 0.05, 0.06, X, { lp: 3500 }); break;
    }
  }
}
