// Moves a face: blinking, glances and expressions. human.js binds the skin around eyes, brows and mouth to nine small bones;
// this file only decides where they go. A face nobody can see (far away, hidden, behind your own eyes) costs one comparison.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rnd = (a, b) => a + Math.random() * (b - a);
/** lid 0 open .. 1 shut, brow up/down, tilt: inner ends up (+) or down (-), jaw 0 shut .. 1 wide, smile: corners up (+) or down (-), wide: corners apart. */
const KEYS = ['lid', 'brow', 'tilt', 'jaw', 'smile', 'wide'], N = KEYS.length, LID = 0, JAW = 3;
export const FACES = {
  calm: [.06, 0, 0, 0, .10, 0], effort: [.26, -.70, -.45, .34, -.05, .50], leap: [0, .55, .10, .42, .10, .10], alarm: [0, .95, .65, .62, -.35, .05],
  pain: [.74, -.75, .15, .44, -.60, .95], smile: [.20, .25, .05, .22, 1, .75], proud: [.10, .15, 0, 0, .60, .30], sad: [.30, .10, .95, 0, -.80, -.10], slack: [.62, .05, .15, .15, -.45, -.20]
};
export class Face {
  constructor(bones) {
    this.b = bones; this.at = {}; for (const k in bones) this.at[k] = bones[k].position.clone();
    this.v = Float32Array.from(FACES.calm); this.name = 'calm'; this.mood = 'calm'; this.blink = 0; this.next = rnd(.5, 4); this.again = false;
    this.gx = 0; this.gy = 0; this.tx = 0; this.ty = 0; this.look = rnd(.3, 2); this.hurt = 0; this.dead = false; this.shut = false; this.t = rnd(0, 9); this.place();
  }
  /** What the person feels, from what they are doing. sad: the round is over and somebody else won. */
  feel(p, mood, sad, danger) {
    if (mood === 'dead') return 'slack'; if (mood === 'dance') return 'smile'; if (sad) return 'sad'; if (p.stun > 0 || this.hurt > 0) return 'pain'; if (p.dashT > 0) return 'effort';
    if (!p.ground) return p.vy > -4 ? 'leap' : 'effort'; if (danger) return 'alarm'; return p.vx * p.vx + p.vz * p.vz > 30 ? 'effort' : 'calm';
  }
  update(p, dt, mood, seen, sad = false, danger = false) {
    if (p.inv > (this.inv || 0) + .3 && mood === 'play') this.hurt = p.stun > 0 ? .95 : .45; this.inv = p.inv; this.hurt = Math.max(0, this.hurt - dt); if (!seen) { this.away = true; return; }
    this.shut = this.dead = mood === 'dead'; this.name = this.feel(p, mood, sad, danger); if (this.away) { this.away = false; this.v.set(FACES[this.name]); } this.step(dt); // back in view: no leftovers from before
  }
  /** Death scenes: pain at the blow, then the face goes slack. Nobody blinks here; close() shuts the eyes for good. */
  scene(on) { this.dead = on; this.shut = false; this.age = 0; this.blink = 0; this.name = on ? 'pain' : 'calm'; if (!on) { this.v.set(FACES.calm); this.place(); } }
  close(shut) { this.shut = shut; }
  dying(dt) { this.age += dt; this.name = this.shut ? 'slack' : this.age < .9 ? 'pain' : 'alarm'; this.step(dt); }
  step(dt) {
    this.t += dt; const F = FACES[this.name], v = this.v, quick = this.name === 'pain' || this.name === 'alarm' ? 16 : this.name === 'smile' ? 6 : 8;
    for (let i = 0; i < N; i++) { const slow = this.shut ? i === LID ? 4.5 : 2.2 : quick; v[i] += ((this.shut && i === LID ? 1 : F[i]) - v[i]) * (1 - Math.exp(-dt * slow)); }
    if (this.dead) { this.blink = 0; this.tx = this.ty = 0; } else {
      if (this.blink > 0) { this.blink -= dt; if (this.blink <= 0) { this.blink = 0; if (this.again) { this.again = false; this.next = .12; } } }
      else if ((this.next -= dt) <= 0) { this.blink = BLINK; this.next = rnd(1.8, 5.5); this.again = Math.random() < .15; }
      if ((this.look -= dt) <= 0) { const big = Math.random() < .3, r = this.name === 'calm' || this.name === 'proud' ? 1 : .45; this.tx = r * rnd(-1, 1) * (big ? .24 : .09); this.ty = r * rnd(-1, .7) * (big ? .10 : .05); this.look = big ? rnd(.4, 1.1) : rnd(.7, 2.6); if (big && Math.random() < .4) this.next = Math.min(this.next, .02); }
    }
    const g = 1 - Math.exp(-dt * 38); this.gx += (this.tx - this.gx) * g; this.gy += (this.ty - this.gy) * g; this.place(); // eyes jump, they do not glide
  }
  /** How far the lids are down, blink included: shuts in a third of the time, opens in the rest. */
  lids() { const k = 1 - this.blink / BLINK, b = this.blink > 0 ? k < .35 ? k / .35 : 1 - (k - .35) / .65 : 0; return clamp(Math.max(this.v[LID], b * b * (3 - 2 * b)), 0, 1); }
  place() {
    const v = this.v, b = this.b, at = this.at, lid = this.lids(), [, brow, tilt, jaw, smile, wide] = v, breath = this.name === 'effort' ? .10 * Math.sin(this.t * 9) : 0;
    b.jaw.rotation.x = clamp(jaw + breath, 0, 1) * .30;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, L = b['lid' + i], E = b['eye' + i], B = b['brow' + i], M = b['lip' + i];
      L.rotation.x = LIFT * (lid - 1) + this.gy * .5 * (1 - lid); E.rotation.set(-this.gy, this.gx, 0);
      B.position.set(at['brow' + i].x - s * .002 * Math.max(0, -brow), at['brow' + i].y + .0105 * brow - .003 * Math.max(0, lid - .6), at['brow' + i].z); B.rotation.z = -s * .42 * tilt;
      M.position.set(at['lip' + i].x + s * (.0075 * wide + .002 * smile), at['lip' + i].y + .0105 * smile, at['lip' + i].z - .006 * Math.max(0, wide) - .003 * Math.max(0, smile));
    }
  }
  /** For tests and pictures: one expression, at once. */
  show(name, lid = 0) { this.name = name; this.v.set(FACES[name]); this.blink = 0; this.gx = this.gy = this.tx = this.ty = 0; if (lid) this.v[LID] = lid; this.place(); }
}
const BLINK = .17, LIFT = .79;
export { KEYS, JAW };
