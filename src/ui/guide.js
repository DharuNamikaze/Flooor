// The controller guide: a drawing with every control named. Buttons light up when pressed, so it is also a test.
import { listPads, padNames, readPad } from './padnav.js';

const what = (n, solo = true) => [ // [buttons, name, what it does, label x, y, anchor, line]
  { b: [], stick: 0, k: 'Left stick', t: 'Run', at: [208, 196, 'end'], line: 'M218 190 H300' },
  { b: [12, 13, 14, 15], k: 'D-pad', t: 'Run', at: [208, 296, 'end'], line: 'M218 290 H372' },
  { b: [4], k: n.lb, t: 'Change camera', at: [208, 100, 'end'], line: 'M218 94 H286' },
  { b: [8], k: n.view, t: 'Change camera', at: [400, -8, 'middle'], line: 'M412 20 V178' },
  { b: [9], k: n.start, t: 'Pause', at: [500, -8, 'middle'], line: 'M488 20 V178' },
  { b: [5, 7], k: `${n.rb} or ${n.rt}`, t: 'Dash', at: [692, 84, 'start'], line: 'M682 78 H614' },
  { b: [3], k: n.y, t: 'Overdrive, when full', at: [692, 144, 'start'], line: 'M682 138 L600 160 H580' },
  { b: [1, 2], k: `${n.x} or ${n.b}`, t: 'Dash, also in mid-air', at: [692, 206, 'start'], line: 'M682 200 H616' },
  { b: [0], k: n.a, t: 'Jump. Again in mid-air: double jump', at: [692, 262, 'start'], line: 'M682 256 L600 240 H580' },
  { b: [], stick: 2, k: 'Right stick', t: 'Look around, in first person', at: [692, 326, 'start'], line: 'M682 320 L560 300 H546' },
  { b: [11], k: 'Press right stick', t: 'Turn right round, in first person', at: [692, 376, 'start'], line: 'M682 370 L540 320' }
];
const MARK = { Cross: '\u2715', Circle: '\u25CB', Square: '\u25A1', Triangle: '\u25B3' }, esc = s => String(s).replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;');

export class Guide {
  constructor(box) { this.box = box; this.svg = box.querySelector('svg'); this.said = box.querySelector('.said'); this.dl = box.querySelector('dl'); this.id = null; this.draw(null); }
  get open() { return !this.box.hidden; }
  draw(g) {
    const n = padNames(g), list = this.list = what(n), key = JSON.stringify(n); if (key === this.id) return; this.id = key;
    const face = (i, x, y, name) => `<g data-b="${i}"><circle cx="${x}" cy="${y}" r="18"/><text x="${x}" y="${y + 7}" text-anchor="middle">${esc(MARK[name] || name)}</text></g>`;
    this.svg.innerHTML = `<g class="lines">${list.map(o => `<path d="${o.line}"/>`).join('')}</g>
      <g class="pad"><g data-b="6"><rect x="300" y="40" width="82" height="34" rx="14"/></g><g data-b="7"><rect x="518" y="40" width="82" height="34" rx="14"/></g><g data-b="4"><rect x="288" y="80" width="104" height="26" rx="12"/></g><g data-b="5"><rect x="508" y="80" width="104" height="26" rx="12"/></g>
      <path class="shell" d="M322 104 C288 108 270 138 258 186 C244 244 232 316 240 362 C246 398 284 404 306 376 C326 350 340 330 368 330 H532 C560 330 574 350 594 376 C616 404 654 398 660 362 C668 316 656 244 642 186 C630 138 612 108 578 104 C552 101 540 116 516 116 H384 C360 116 348 101 322 104 Z"/>
      <g data-b="8"><circle cx="412" cy="190" r="11"/></g><g data-b="9"><circle cx="488" cy="190" r="11"/></g>
      <g data-b="10" data-s="0"><circle class="well" cx="338" cy="190" r="37"/><circle class="nub" cx="338" cy="190" r="25"/></g><g data-b="11" data-s="2"><circle class="well" cx="508" cy="284" r="37"/><circle class="nub" cx="508" cy="284" r="25"/></g>
      <g data-b="12"><path d="M382 246 h22 v26 h-22z"/></g><g data-b="13"><path d="M382 296 h22 v26 h-22z"/></g><g data-b="14"><path d="M355 273 h26 v22 h-26z"/></g><g data-b="15"><path d="M405 273 h26 v22 h-26z"/></g><path class="mid" d="M382 273 h22 v22 h-22z"/>
      ${face(3, 562, 156, n.y)}${face(2, 528, 190, n.x)}${face(1, 596, 190, n.b)}${face(0, 562, 224, n.a)}</g>
      <g class="names">${list.map((o, i) => `<g data-i="${i}"><text x="${o.at[0]}" y="${o.at[1] - 3}" text-anchor="${o.at[2]}"><tspan class="k">${esc(o.k)}</tspan><tspan class="t" x="${o.at[0]}" dy="21">${esc(o.t)}</tspan></text></g>`).join('')}</g>`;
    this.dl.replaceChildren(...list.flatMap(o => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = o.k; d.textContent = o.t; return [t, d]; }));
    this.parts = [...this.svg.querySelectorAll('[data-b]')]; this.names = [...this.svg.querySelectorAll('[data-i]')]; this.nubs = [...this.svg.querySelectorAll('[data-s] .nub')];
  }
  show() { this.box.hidden = false; this.said.textContent = ''; this.was = ''; this.tick(true); this.box.querySelector('button').focus({ preventScroll: true }); }
  hide() { this.box.hidden = true; }
  /** Once per frame while open: shows what is being pressed. */
  tick(first = false) {
    const pads = listPads(), g = pads.find(p => p.buttons.some(b => b.pressed)) || pads.find(p => p.index === this.use) || pads[0] || null; if (g) this.use = g.index; this.draw(g);
    if (first || !g) { if (!g) this.said.textContent = 'This is a sample controller. Plug yours in and press a button to see it light up here.'; else this.said.textContent = 'Press any button to see what it does.'; }
    const on = i => !!g?.buttons[i]?.pressed, ax = i => g ? Math.max(-1, Math.min(1, g.axes[i] || 0)) : 0, ry = g ? readPad(g).ry : 0;
    const now = g ? g.buttons.map((b, i) => b.pressed ? i : -1).filter(i => i >= 0) : [], key = now.join() + ax(0).toFixed(1) + ax(1).toFixed(1) + ax(2).toFixed(1) + ry.toFixed(1); if (key === this.was) return; this.was = key;
    for (const p of this.parts) p.classList.toggle('on', on(+p.dataset.b));
    this.names.forEach((e, i) => { const o = this.list[i]; e.classList.toggle('on', o.b.some(on) || (o.stick !== undefined && Math.hypot(ax(o.stick), o.stick ? ry : ax(1)) > 0.3)); });
    this.nubs[0]?.setAttribute('transform', `translate(${ax(0) * 11} ${ax(1) * 11})`); this.nubs[1]?.setAttribute('transform', `translate(${ax(2) * 11} ${ry * 11})`);
    if (now.length && !first) { const o = this.list.find(o => o.b.includes(now[0])); this.said.textContent = o ? `${o.k}: ${o.t.charAt(0).toLowerCase() + o.t.slice(1)}` : `Button ${now[0] + 1} on your controller is not used in this game.`; }
  }
}
