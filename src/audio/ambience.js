// The sound of the place: rain on water in the storm hall, lava in the burning summit, thunder after the lightning. Each is worked out
// once by the browser itself, beside the game (OfflineAudioContext), and then only played back, so it costs next to nothing.
import { lightning } from '../render/zones.js';

const LEN = 6, RATE = 32000, RAIN = 2, FIRE = 3, SPAN = 12, TAU = Math.PI * 2;
/** Loudness of the two loops, and of thunder, which goes through the rain's volume so that it fades with the storm. */
export const LOUD = { [RAIN]: .5, [FIRE]: .62, thunder: 4.4 };
/** Seconds from a flash to its thunder, and how strong it arrives: far away is late, soft and dull. */
export const thunderOf = n => { const r = (x => x - Math.floor(x))(Math.sin(n * 311.7 + 1.9) * 43758.5453); return { wait: .7 + 2.1 * r, power: 1 - .55 * r, take: ((n % 3) + 3) % 3 }; };

const noiseOf = (c, len, ch = 2) => { const b = c.createBuffer(ch, len * RATE, RATE); for (let k = 0; k < ch; k++) { const a = b.getChannelData(k); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; } return b; };
const kit = (c, noise) => {
  const gain = (v, out) => { const g = c.createGain(); g.gain.value = v; g.connect(out); return g; }, filter = (type, f, q, out) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(out); return n; };
  const wind = (out, at = 0) => { const s = c.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(out); s.start(0, at); return s; };
  const swell = (param, depth, rounds, phase = 0) => { const o = c.createOscillator(), g = c.createGain(); o.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, Math.sin(phase)]), new Float32Array([0, Math.cos(phase)]))); o.frequency.value = rounds / LEN; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); };
  const pan = (v, out) => { const p = c.createStereoPanner(); p.pan.value = v; p.connect(out); return p; };
  /** One short tone or puff of noise with a soft start. */
  const blip = (t, len, vol, f, f2, side, a = .004) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + len); o.connect(g); g.connect(pan(side, c.destination)); o.start(t); o.stop(t + len); };
  const puff = (t, len, vol, type, f, q, side, a = .001) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = noise; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + len); s.connect(filter(type, f, q, g)); g.connect(pan(side, c.destination)); s.start(t, Math.random() * (LEN - len - .1)); s.stop(t + len); };
  return { gain, filter, wind, swell, blip, puff };
};
/** Everything repeats after LEN seconds and is rendered twice; the second round, with all echoes of the first in it, loops without a seam. */
const twice = f => { f(0); f(LEN); };
const R = (a, b) => a + Math.random() * (b - a);

const RECIPE = {
  [RAIN](c, k) {
    const out = c.destination, body = k.gain(.30, out); k.swell(body.gain, .06, 1); k.swell(body.gain, .03, 3, 1); k.wind(k.filter('highpass', 900, .5, k.filter('lowpass', 6200, .4, body))); // the rain itself
    const pool = k.gain(.42, out); k.swell(pool.gain, .08, 2, 2); k.wind(k.filter('bandpass', 420, .7, pool), 2.3);                                                                             // on the water
    for (let i = 0; i < 46; i++) { const t = R(0, LEN - .3), f = R(700, 2100), v = R(.012, .05), s = R(-.9, .9); twice(o => k.blip(t + o, R(.03, .07), v, f, f * 1.5, s)); }                    // drops into the pool
    for (let i = 0; i < 26; i++) { const t = R(0, LEN - .3), f = R(2200, 5200), s = R(-1, 1), v = R(.05, .16); twice(o => k.puff(t + o, .022, v, 'bandpass', f, 2.5, s)); }                      // and onto stone
  },
  [FIRE](c, k) {
    const out = c.destination, deep = k.gain(1.5, out); k.swell(deep.gain, .4, 1); k.swell(deep.gain, .25, 2, 1.4); k.wind(k.filter('lowpass', 150, .8, k.filter('highpass', 34, .5, deep)));   // the slow flow
    const breath = k.gain(.10, out); k.swell(breath.gain, .05, 1, 2.6); k.swell(breath.gain, .03, 5); k.wind(k.filter('bandpass', 700, .5, breath), 3.1);                                      // fire bowls
    for (let i = 0; i < 15; i++) { const t = R(0, LEN - .5), f = R(62, 125), v = R(.12, .34), s = R(-.8, .8), l = R(.10, .24); twice(o => { k.blip(t + o, l, v, f, f * R(1.9, 2.6), s, .02); k.puff(t + o + l * .8, .07, v * .5, 'lowpass', 900, .7, s, .006); }); } // bubbles that burst
    for (let i = 0; i < 44; i++) { const t = R(0, LEN - .3), f = R(1500, 4800), s = R(-1, 1), v = R(.05, .30) ** 1.2; twice(o => k.puff(t + o, R(.008, .03), v, 'bandpass', f, 1.6, s)); }        // crackling crust
  }
};
/** Three claps of thunder: a tearing start and a long roll that comes back from the walls. */
const THUNDER = 6, roll = (c, k, i) => {
  const out = c.destination, sum = c.createGain(), low = k.filter('lowpass', 240 + 90 * i, .6, sum), mid = k.filter('bandpass', 420 + 160 * i, .6, k.gain(.5, sum)); sum.connect(out); const g = c.createGain(); g.connect(low); g.connect(mid); k.wind(g, i);
  const e = g.gain; e.setValueAtTime(0, 0); let t = .02; e.linearRampToValueAtTime(1.5, t + .09); t += .09; for (let v = 1.5; t < THUNDER - .9; v *= .8) { const d = R(.14, .42); e.linearRampToValueAtTime(v * R(.25, .55), t += d); e.linearRampToValueAtTime(v * R(.7, 1), t += R(.08, .22)); } e.linearRampToValueAtTime(0, THUNDER - .05);
  for (let j = 0; j < 5; j++) k.puff(.02 + j * R(.03, .07), .16, .30 - j * .04, 'bandpass', 1500 - j * 170, .6, R(-.5, .5), .004);
};
const render = async (len, make) => { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new C(2, len * RATE, RATE); noiseOf.last ??= noiseOf(c, LEN); make(c, kit(c, noiseOf.last)); return c.startRendering(); };
/** Same recipes for tests: the finished loop or thunder as an AudioBuffer. */
export const bake = what => what === 'thunder' ? Promise.all([0, 1, 2].map(i => render(THUNDER, (c, k) => roll(c, k, i)))) : render(LEN * 2, (c, k) => RECIPE[what](c, k));

export class Ambience {
  constructor() { this.zone = 0; this.done = {}; this.now = null; this.seen = -1; this.k = 1; this.claps = 0; }
  /** out: where it is heard, already under the volume of the effects. */
  attach(ctx, out) { this.ctx = ctx; this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = this.cut ?? 18000; this.lp.Q.value = .4; this.bus = ctx.createGain(); this.bus.gain.value = this.k; this.bus.connect(this.lp); this.lp.connect(out); this.set(this.zone); }
  get(what) { return this.done[what] ??= bake(what).catch(() => null); }
  /** The place changed: fade the old loop out, the new one in. */
  set(zone) {
    this.zone = zone; if (!this.ctx || this.now?.zone === zone) return; const c = this.ctx, old = this.now; this.now = { zone };
    if (old?.src) { old.g.gain.cancelScheduledValues(c.currentTime); old.g.gain.setTargetAtTime(0, c.currentTime, .3); old.src.stop(c.currentTime + 2); }
    if (!RECIPE[zone]) return; const me = this.now; if (zone === RAIN) this.get('thunder');
    this.get(zone).then(b => { if (!b || this.now !== me) return; me.src = c.createBufferSource(); me.src.buffer = b; me.src.loop = true; me.src.loopStart = LEN; me.src.loopEnd = LEN * 2; me.g = c.createGain(); me.g.gain.value = 0; me.g.gain.setTargetAtTime(LOUD[zone], c.currentTime, .5); me.src.connect(me.g); me.g.connect(this.bus); me.src.start(0, LEN + Math.random() * LEN); });
  }
  /** Under a menu or in a death scene the place sounds muffled too, but it stays there. */
  muffle(f, t) { this.cut = Math.min(18000, Math.max(480, f * 1.5)); if (this.ctx) this.lp.frequency.setTargetAtTime(this.cut, this.ctx.currentTime, t); }
  /** Once per picture. t: the clock the lightning runs on. near: 1 in play, more while there is time to listen. calm: no flash, so only a far, soft roll. */
  tick(t, near, calm) {
    const c = this.ctx; if (!c || c.state !== 'running') return; if (Math.abs(near - this.k) > .01) { this.k = near; this.bus.gain.setTargetAtTime(near, c.currentTime, .5); }
    if (this.zone !== RAIN) return; const n = Math.floor(t / SPAN); if (n === this.seen || lightning(t) <= 0) return; this.seen = n; this.claps++;
    const { wait, power, take } = thunderOf(n), at = c.currentTime + wait; this.get('thunder').then(b => { const to = this.now?.g; if (!b || !to || this.now.zone !== RAIN) return; const s = c.createBufferSource(), g = c.createGain(), l = c.createBiquadFilter(), p = c.createStereoPanner(), k = calm ? .35 : power; s.buffer = b[take]; s.playbackRate.value = .8 + .3 * power; l.type = 'lowpass'; l.frequency.value = 500 + 5200 * k * k; g.gain.value = LOUD.thunder * k; p.pan.value = Math.sin(n * 2.4) * .5; s.connect(l); l.connect(g); g.connect(p); p.connect(to); s.start(Math.max(at, c.currentTime)); });
  }
}
