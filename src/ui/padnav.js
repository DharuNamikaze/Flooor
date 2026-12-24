// Drives every menu with a game controller: d-pad or stick to move, bottom button to
// choose, right button to go back, Start to pause or continue.

/** Reads one controller into plain directions and buttons, including older ones that report the d-pad as an axis. */
export function readPad(g) {
  const b = n => !!g.buttons[n]?.pressed; let x = g.axes[0] || 0, y = g.axes[1] || 0;
  if (Math.hypot(x, y) < 0.22) x = y = 0;
  x += b(15) - b(14); y += b(13) - b(12);
  const hat = g.axes[9];
  if (g.mapping !== 'standard' && g.buttons.length < 16 && hat !== undefined && hat >= -1.01 && hat <= 1.01) {
    const a = Math.round((hat + 1) * 3.5) * Math.PI / 4; x += Math.round(Math.sin(a)); y -= Math.round(Math.cos(a));
  }
  // Right stick. Controllers that do not follow the standard layout report its up and down on another axis.
  const odd = g.mapping !== 'standard' && g.axes.length >= 6, rx = g.axes[2] || 0, ry = g.axes[odd ? 5 : 3] || 0;
  return { x, y, b, rx: Math.abs(rx) > 1 ? 0 : rx, ry: Math.abs(ry) > 1 || (odd && Math.abs(ry) > 0.99 && !rx) ? 0 : ry };
}
export const listPads = () => [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected && p.buttons.length > 3);

/** What the buttons are called on the controller in the player's hands. */
export function padNames(g) {
  const id = (g?.id || '').toLowerCase();
  if (/054c|dualsense|dualshock|playstation|^wireless controller/.test(id)) return { a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle', start: 'Options', view: /0ce6|dualsense/.test(id) ? 'Create' : 'Share', lb: 'L1', rb: 'R1', rt: 'R2' };
  if (/057e|nintendo|switch|joy-con|^pro controller/.test(id)) return { a: 'B', b: 'A', x: 'Y', y: 'X', start: 'Plus', view: 'Minus', lb: 'L', rb: 'R', rt: 'ZR' };
  return { a: 'A', b: 'B', x: 'X', y: 'Y', start: 'Menu', view: 'View', lb: 'LB', rb: 'RB', rt: 'RT' };
}

const LIST = 'button:not(:disabled),input:not(:disabled)';

export class PadNav {
  /**
   * panel(): the open menu element, or null while playing. back(): what the back button does there.
   * start(): what Start does there. used(pad): called when a controller is touched. sound(): tick for moving.
   */
  constructor({ panel, back, start, used, sound }) { Object.assign(this, { panel, back, start, used, sound }); this.prev = new Map(); this.active = null; this.last = null; this.opened = 0; }

  /** Call once per frame, always: also while playing, so a button held across a change of screen never counts twice. */
  poll(now) {
    const box = this.panel(); if (box !== this.last) { this.last = box; this.opened = now; }
    for (const g of listPads()) {
      const p = readPad(g), q = this.prev.get(g.index) || { d: '', t: 0, a: true, b: true, s: true, any: true };
      const d = Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.55 ? '' : Math.abs(p.x) > Math.abs(p.y) ? (p.x > 0 ? 'right' : 'left') : p.y > 0 ? 'down' : 'up';
      const any = !!d || g.buttons.some(b => b.pressed), n = { d, t: q.t, a: p.b(0), b: p.b(1), s: p.b(9), any };
      this.prev.set(g.index, n);
      if (any) { const fresh = !q.any || this.active !== g.index; this.active = g.index; if (fresh) this.used(g); }
      if (!box) continue;
      if (d && (d !== q.d || now >= q.t)) { n.t = now + (d !== q.d ? 380 : 105); this.move(box, d); }
      if (now - this.opened < 350) continue; // do not let a last-second jump press a button on the results card
      if (n.a && !q.a) this.press(box); else if (n.b && !q.b) { this.back(box); return; } else if (n.s && !q.s) { this.start(box); return; }
      if (this.panel() !== box) return;
    }
  }
  items(box) { return [...box.querySelectorAll(LIST)].filter(e => e.checkVisibility ? e.checkVisibility() : e.offsetParent); }
  focus(e) { if (!e) return; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }

  press(box) {
    if (box.hasAttribute('data-try')) return; // every button is only being tried out here
    const e = document.activeElement; if (!box.contains(e) || !e.matches(LIST)) return this.focus(this.items(box)[0]);
    if (e.type !== 'range') e.click();
  }
  move(box, d) {
    const all = this.items(box), cur = document.activeElement; if (!all.length) return;
    if (!all.includes(cur)) { this.focus(all[0]); this.sound(); return; }
    if (cur.turn && (d === 'left' || d === 'right')) { cur.turn(d === 'left' ? -1 : 1); return; } if (cur.type === 'checkbox' && (d === 'left' || d === 'right')) { cur.click(); return; }
    if (cur.type === 'range' && (d === 'left' || d === 'right')) { d === 'left' ? cur.stepDown() : cur.stepUp(); cur.dispatchEvent(new Event('input', { bubbles: true })); return; }
    // Nearest item in that direction; staying in line counts more than being close.
    const side = d === 'left' || d === 'right', sign = d === 'right' || d === 'down' ? 1 : -1, c = cur.getBoundingClientRect(), mid = r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2], [cx, cy] = mid(c);
    let best = null, bs = 1e9, wrap = null, ws = 1e9;
    for (const e of all) {
      if (e === cur) continue; const r = e.getBoundingClientRect(), [x, y] = mid(r), along = (side ? x - cx : y - cy) * sign;
      const off = side ? Math.max(0, r.top - c.bottom, c.top - r.bottom) + Math.abs(y - cy) * 0.5 : Math.max(0, r.left - c.right, c.left - r.right) + Math.abs(x - cx) * 0.02;
      if (side && Math.abs(y - cy) > (r.height + c.height) / 2) continue; // left and right never leave the row
      const s = Math.abs(along) + off * 2;
      if (along > 4) { if (s < bs) { bs = s; best = e; } } else if (!side && along + off * 0.01 < ws) { ws = along + off * 0.01; wrap = e; }
    }
    if (best || wrap) { this.focus(best || wrap); this.sound(); }
  }
}
