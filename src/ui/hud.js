// DOM overlay: score, hearts, clock, announcements, menus.
import { MAX_HEARTS } from '../game/world.js';
import { LOOKS } from '../render/avatar.js';
const $ = id => document.getElementById(id);
const HEART = '<svg viewBox="0 0 7 6" aria-hidden="true"><path d="M1 0h2v1h1V0h2v1h1v2H6v1H5v1H4v1H3V5H2V4H1V3H0V1h1z"/></svg>';
const set = (el, k, v) => { if (el['_' + k] !== v) { el['_' + k] = v; k === 'text' ? el.textContent = v : k === 'x' ? el.style.transform = `scaleX(${v})` : el.classList.toggle(k, v); } };

export class Hud {
  constructor() {
    $('hearts').innerHTML = HEART.repeat(MAX_HEARTS); this.pops = Array.from({ length: 14 }, () => { const b = document.createElement('b'); b.style.opacity = 0; $('pops').append(b); return { b, t: 0 }; });
    this.callT = 0;
  }
  setup(w, humans) {
    this.w = w; const race = w.race; $('hud').hidden = false; $('hearts').hidden = race; $('clock').hidden = !w.def.time; $('boss').hidden = !w.boss; if (w.boss) $('boss').firstElementChild.textContent = w.def.name;
    $('goal').innerHTML = w.def.goal && !w.boss ? '<i></i>'.repeat(w.def.goal) : w.mode === 'endless' ? '<b></b>' : '';
    const list = w.players.filter(p => race || !p.bot);
    $('table').className = race ? 'race' : ''; $('table').innerHTML = list.map(p => `<li style="--c:${LOOKS[p.id].color}"><span></span><b></b><em></em></li>`).join('');
    [...$('table').children].forEach((li, i) => { li.firstElementChild.textContent = name(list[i], humans); });
    this.rows = list.map((p, i) => ({ p, li: $('table').children[i], shown: p.score }));
    $('energy').innerHTML = w.players.filter(p => !p.bot).map(() => '<div class="en"><span></span><i><u></u></i></div>').join('');
    this.en = w.players.filter(p => !p.bot).map((p, i) => ({ p, el: $('energy').children[i], i }));
    this.callT = 0; $('call').className = 'out'; this.pops.forEach(p => { p.t = 0; p.b.style.opacity = 0; });
  }
  /** Which button starts overdrive for player i. Set by main.js when the input device changes. */
  overKey(i) { return i ? '/' : 'Q'; }
  update(dt, project) {
    const w = this.w; if (!w) return;
    if (!w.race) [...$('hearts').children].forEach((s, i) => set(s, 'off', i >= w.hearts));
    if (w.def.time) { const c = $('clock'); set(c, 'text', String(Math.ceil(w.time))); set(c, 'low', w.time <= 10 && w.state === 'play'); }
    if (w.boss) set($('boss').querySelector('u'), 'x', w.boss.hp / w.boss.max);
    else if (w.def.goal) [...$('goal').children].forEach((s, i) => set(s, 'on', i < w.taken));
    else if (w.mode === 'endless') set($('goal').firstElementChild, 'text', 'Wave ' + Math.max(1, w.wave));
    const order = w.race ? [...this.rows].sort((a, b) => b.p.score - a.p.score) : this.rows;
    for (const r of this.rows) {
      r.shown += (r.p.score - r.shown) * Math.min(1, dt * 12); if (Math.abs(r.shown - r.p.score) < 1) r.shown = r.p.score;
      const [, b, em] = r.li.children, m = w.mult(r.p); set(b, 'text', Math.round(r.shown).toLocaleString('en-US')); set(em, 'text', m > 1 ? 'x' + m : '');
      if (w.race) { const o = order.indexOf(r); if (r.o !== o) { r.o = o; r.li.style.order = o; } }
    }
    for (const e of this.en) { const on = w.overdrive > 0 && w.overOwner === e.p.id; set(e.el.querySelector('u'), 'x', (on ? w.overdrive / 4.5 : e.p.energy / 100).toFixed(3)); const full = e.p.energy >= 100; set(e.el, 'full', full); set(e.el.firstElementChild, 'text', on ? 'Double points' : full ? 'Overdrive: press ' + this.overKey(e.i) : ''); }
    if (this.callT > 0 && (this.callT -= dt) <= 0) $('call').className = 'out';
    for (const p of this.pops) if (p.t > 0) { p.t -= dt; const s = project(p.x, p.y + (1 - p.t) * 1.6, p.z); p.b.style.opacity = s.off ? 0 : Math.min(1, p.t * 2.5); p.b.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-50%) scale(${(1 + Math.max(0, p.t - 0.85) * 5).toFixed(2)})`; }
  }
  call(big, small = '', t = 1.2, color = '') { const c = $('call'); c.firstElementChild.textContent = big; c.firstElementChild.style.color = color; c.lastElementChild.textContent = small; c.className = ''; void c.offsetWidth; c.className = 'in'; this.callT = t; }
  pop(x, y, z, text, color) { const p = this.pops.reduce((a, o) => o.t < a.t ? o : a); Object.assign(p, { x, y, z, t: 1 }); p.b.textContent = text; p.b.style.color = color; }
  heart(i) { const s = $('hearts').children[i]; if (s) { s.classList.remove('pop'); void s.getBoundingClientRect(); s.classList.add('pop'); } }

  /** Pause, results and game-over card. acts: [label, fn][] */
  sheet({ title, text = '', rows = [], acts, side = false }) {
    const s = $('sheet'); s.hidden = false; s.className = 'panel' + (side ? ' side' : ''); s.querySelector('h2').textContent = title; s.querySelector('p').textContent = text;
    const dl = s.querySelector('dl'); dl.replaceChildren(...rows.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
    s.querySelector('.acts').replaceChildren(...acts.map(([l, f]) => { const b = document.createElement('button'); b.textContent = l; b.onclick = f; return b; }));
    s.querySelector('.acts button').focus({ preventScroll: true });
  }
  closeSheet() { $('sheet').hidden = true; }
  hide() { $('hud').hidden = true; this.w = null; }
}
export const name = (p, humans) => p.bot ? LOOKS[p.id].name : humans === 1 ? 'You' : 'Player ' + (p.id + 1);
