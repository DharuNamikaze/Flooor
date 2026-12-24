// Keyboard, gamepads and touch, merged into one input per player.
import { listPads, readPad } from './ui/padnav.js';
const down = new Set(), hit = new Set();
const MOVE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
const P1 = { up: 'KeyW', dn: 'KeyS', lt: 'KeyA', rt: 'KeyD', jump: ['Space'], dash: ['ShiftLeft'], power: ['KeyQ', 'KeyE'] };
const P2 = { up: 'ArrowUp', dn: 'ArrowDown', lt: 'ArrowLeft', rt: 'ArrowRight', jump: ['Enter', 'Numpad0', 'NumpadEnter'], dash: ['ShiftRight', 'NumpadDecimal'], power: ['Slash', 'NumpadAdd'] };

export class Input {
  constructor({ playing, onKey, onTouch }) {
    this.prev = [{}, {}]; this.pads = [null, null]; this.padAt = [-1e9, -1e9]; // each player's controller, and when it was last touched
    this.look = { x: 0, y: 0 }; this.touch = { on: false, x: 0, y: 0, id: null, jump: false, held: false, dash: false, power: false };
    addEventListener('keydown', e => {
      if (playing() && (MOVE.includes(e.code) || e.code === 'Slash' || e.code === 'Enter')) e.preventDefault();
      if (e.repeat) return; if (e.ctrlKey || e.metaKey || e.altKey) return;
      down.add(e.code); hit.add(e.code); onKey(e);
    });
    addEventListener('keyup', e => down.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('mousemove', e => { this.look.x += e.movementX || 0; this.look.y += e.movementY || 0; });
    // Touch: left side is a floating stick, buttons are on the right.
    const T = this.touch, stick = document.getElementById('stick'), knob = stick.firstElementChild, pad = document.getElementById('touch');
    let ox = 0, oy = 0;
    if (matchMedia('(pointer:coarse)').matches) { T.on = true; document.body.classList.add('touch'); }
    addEventListener('touchstart', () => { if (!T.on) { T.on = true; document.body.classList.add('touch'); onTouch(); } }, { passive: true });
    pad.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || T.id !== null || e.pointerType === 'mouse') return;
      T.id = e.pointerId; ox = e.clientX; oy = e.clientY; stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; stick.style.bottom = 'auto'; stick.classList.add('on'); try { pad.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    });
    pad.addEventListener('pointermove', e => {
      if (e.pointerId !== T.id) return; let x = (e.clientX - ox) / 48, y = (e.clientY - oy) / 48; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      T.x = x; T.y = y; knob.style.transform = `translate(${x * 34}px,${y * 34}px)`;
    });
    const end = e => { if (e.pointerId !== T.id) return; T.id = null; T.x = T.y = 0; knob.style.transform = ''; stick.classList.remove('on'); };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    for (const k of ['jump', 'dash', 'power']) {
      const b = document.getElementById('t-' + k);
      b.addEventListener('pointerdown', e => { e.preventDefault(); T[k] = true; if (k === 'jump') T.held = true; });
      if (k === 'jump') for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { T.held = false; });
    }
  }
  clear() { down.clear(); hit.clear(); const T = this.touch; T.jump = T.dash = T.power = T.held = false; T.x = T.y = 0; }
  /** Buttons already held (say, the one that closed a menu) do nothing until released. */
  prime() { for (const q of this.prev) q.j = q.d = q.p = q.s = q.v = q.r = true; }
  is(c) { return down.has(c); }
  takeLook() { const l = { ...this.look }; this.look.x = this.look.y = 0; return l; }

  /** Returns [{x, y, jump, held, dash, power}, ...]; also reports the gamepad Start button. */
  read(humans, fpv) {
    const pads = listPads(), out = [];
    this.start = this.view = false; this.pads[0] = this.pads[1] = null;
    for (let i = 0; i < humans; i++) {
      const K = i ? P2 : P1, any = (l, s) => l.some(c => s.has(c)), solo = humans === 1 && !fpv, r = { turn: 0, lookX: 0, lookY: 0, stick: false, about: fpv && hit.has('KeyR') };
      const ax = (a, b, c, d) => (down.has(b) || (solo && down.has(d)) ? 1 : 0) - (down.has(a) || (solo && down.has(c)) ? 1 : 0);
      r.x = ax(K.lt, K.rt, 'ArrowLeft', 'ArrowRight'); r.y = ax(K.up, K.dn, 'ArrowUp', 'ArrowDown');
      r.jump = any(K.jump, hit); r.held = any(K.jump, down);
      r.dash = any(K.dash, hit) || (humans === 1 && hit.has('ShiftRight')); r.power = any(K.power, hit);
      if (fpv) r.turn = (down.has('ArrowRight') ? 1 : 0) - (down.has('ArrowLeft') ? 1 : 0);
      const g = humans === 1 ? pads.find(p => p.index === this.padIndex) || pads[0] : pads.length > 1 ? pads[i] : i === 1 ? pads[0] : null;
      if (g) {
        this.pads[i] = g; if (g.buttons.some(b => b.pressed) || Math.hypot(g.axes[0], g.axes[1]) > 0.25) this.padAt[i] = performance.now();
        const { x, y, b, rx, ry } = readPad(g), q = this.prev[i], e = (k, v) => { const f = v && !q[k]; q[k] = v; return f; };
        if (x || y) { r.x = x; r.y = y; r.stick = true; }
        if (e('j', b(0))) r.jump = true; r.held ||= b(0);
        if (e('d', b(2) || b(1) || b(7) || b(5))) r.dash = true; if (e('p', b(3))) r.power = true; if (e('s', b(9))) this.start = true; if (e('v', b(8) || b(4))) this.view = true;
        if (fpv) { r.lookX = rx; r.lookY = ry; if (Math.hypot(rx, ry) > 0.12) r.stick = true; if (e('r', b(11))) r.about = true; }
      }
      if (i === 0 && this.touch.on) { const T = this.touch; if (T.id !== null) { r.x = T.x; r.y = T.y; r.stick = true; } r.jump ||= T.jump; r.held ||= T.held; r.dash ||= T.dash; r.power ||= T.power; T.jump = T.dash = T.power = false; }
      out.push(r);
    }
    hit.clear(); return out;
  }
}
