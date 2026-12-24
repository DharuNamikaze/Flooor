// The main menu, the way console games did it around the turn of the century: a title screen that waits for Start, then plain big words
// with one cursor, and a tower of floors to climb. Pages are sections of #menu; the pictures behind them are set in main.js.
import { STAGES } from '../game/stages.js';
import { ZONES, zoneOf } from '../render/zones.js';

const $ = id => document.getElementById(id), PAGES = ['title', 'main', 'tower', 'options', 'controls'];
export const QUALITY = { auto: 'Auto', high: 'High', low: 'Low' };

export class Menu {
  /** save: the player's settings. on: { play(mode, floor), players(n), quality(name), guide(from), sound(k), focus(e), touch(), changed(page), peek(floor) } */
  constructor(save, on) {
    this.save = save; this.on = on; this.page = 'title'; this.at = ''; const box = this.box = $('menu'), go = (id, f) => { $(id).onclick = f; };
    go('m-start', () => this.show('main')); go('m-campaign', () => this.show('tower')); go('m-endless', () => on.play('endless')); go('m-versus', () => on.play('versus')); go('m-options', () => this.show('options')); go('m-controls', () => this.show('controls')); go('m-guide', e => on.guide(e.currentTarget));
    const turn = (id, f) => { const b = $(id); b.turn = d => { f(d); this.draw(); on.sound(3); }; b.onclick = () => b.turn(1); };
    turn('m-players', () => on.players(3 - save.players)); turn('m-quality', d => { const k = Object.keys(QUALITY); on.quality(k[(k.indexOf(save.quality) + d + k.length) % k.length]); });
    for (const b of box.querySelectorAll('.back')) b.onclick = () => this.back();
    // One cursor: the mouse moves it too.
    document.addEventListener('mouseover', e => { const p = e.target.closest?.('.panel'), r = p && !p.hasAttribute('data-try') && e.target.closest('button,label.row'), t = r && (r.matches('label') ? r.querySelector('input') : r); if (t && !t.disabled && t !== document.activeElement && !on.touch()) { t.focus({ preventScroll: true }); on.sound(0); } });
    box.addEventListener('focusin', e => { this.about(e.target); if (this.page === 'tower' && e.target.dataset.floor) on.peek(+e.target.dataset.floor); });
    const fill = e => { const t = e.target; if (t.type === 'range') t.style.setProperty('--v', (t.value - t.min) / (t.max - t.min)); }; box.addEventListener('input', fill); this.fill = () => { for (const t of box.querySelectorAll('input[type=range]')) fill({ target: t }); };
  }
  show(page) {
    const from = this.page; this.page = page; this.box.dataset.page = page; for (const p of PAGES) $('p-' + p).hidden = p !== page; this.draw(); this.on.sound(page === 'main' && from !== 'title' ? 0 : 5); this.on.changed(page, from);
    const first = page === 'main' ? { tower: 'm-campaign', options: 'm-options', controls: 'm-controls' }[from] || 'm-campaign' : page === 'title' ? 'm-start' : '', e = first ? $(first) : page === 'tower' ? $('floors').querySelector('button:not(:disabled)') : $('p-' + page).querySelector('button,input'); this.on.focus(e); this.about(e);
  }
  /** Returns false when there is nothing to go back to. */
  back() { if (this.page === 'title') return false; this.show(this.page === 'main' ? 'title' : 'main'); return true; }
  /** The line at the bottom says what the cursor is on. */
  about(e) {
    const s = this.save, n = Math.min(s.unlocked, STAGES.length), i = e?.dataset?.floor, t = { 'm-campaign': `Climb the tower. ${n} of ${STAGES.length} floors open.`, 'm-endless': s.endless ? `It only gets faster. Your record is wave ${s.endless}.` : 'It only gets faster.', 'm-versus': `Race four rivals for the pads.${s.versus ? ` You have won ${s.versus}.` : ''}`, 'm-players': s.players === 2 ? 'Two players, one screen.' : 'One player.', 'm-options': 'Sound, picture, vibration, less flashing.', 'm-controls': 'Which button does what.' }[e?.id];
    $('about').textContent = i !== undefined ? `${ZONES[zoneOf(+i)].name}. ${STAGES[i].hint}` : t || e?.closest?.('[data-about]')?.dataset.about || '';
  }
  draw() {
    const s = this.save; $('m-players').lastElementChild.textContent = s.players; $('m-quality').lastElementChild.textContent = QUALITY[s.quality]; this.fill();
    if (this.page !== 'tower') return; const keep = document.activeElement?.dataset?.floor;
    $('floors').replaceChildren(...STAGES.map((f, i) => { const b = document.createElement('button'), open = i < s.unlocked, put = (tag, text) => { const e = document.createElement(tag); e.textContent = text; b.append(e); }; b.disabled = !open; b.dataset.floor = i; b.style.setProperty('--z', ZONES[zoneOf(i)].tint); b.style.setProperty('--i', i); put('i', i + 1); put('b', open ? f.name : '?????'); put('em', s.best[i] || ''); b.setAttribute('aria-label', `Floor ${i + 1}, ${open ? f.name + (s.best[i] ? `, rank ${s.best[i]}` : '') : 'locked'}`); b.onclick = () => this.on.play('campaign', i); return b; }).reverse());
    if (keep) $('floors').querySelector(`[data-floor="${keep}"]`)?.focus();
  }
}
