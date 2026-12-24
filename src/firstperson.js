// First person: where the player looks, and how the head moves on top of a running body.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = Math.PI * 2;
export const PITCH0 = -0.16;                       // the natural gaze: a little down, at the tiles ahead
/** Stick to turning speed: fine near the middle, fast at the edge. */
export const curve = v => { const a = clamp((Math.abs(v) - 0.12) / 0.86, 0, 1); return Math.sign(v) * (0.55 * a + 0.45 * a * a * a); };
/** A damped spring: x is pulled to goal. Exact enough at any frame rate because it runs in small steps. */
class Spring {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(goal, dt) { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; }
  reset() { this.x = this.v = 0; }
}

export class FirstPerson {
  constructor() {
    this.dip = new Spring(170, 15); this.leanX = new Spring(90, 14); this.leanZ = new Spring(90, 14); this.kickP = new Spring(150, 13); this.kickR = new Spring(150, 13); this.duck = new Spring(220, 26); this.bank = new Spring(70, 13);
    this.x = this.y = this.z = this.ex = this.ez = 0; this.ey = 2.36; this.reset();
  }
  reset() {
    this.yaw = 0; this.pitch = PITCH0; this.hold = 0; this.spin = 0; this.body = Math.PI; this.t = 0; this.effort = 0; this.vy = 0; this.ground = true; this.pvx = this.pvz = 0; this.oldYaw = 0; this.roll = this.nod = this.swing = 0; this.gait = 0; this.phase = 0;
    for (const s of [this.dip, this.leanX, this.leanZ, this.kickP, this.kickR, this.duck, this.bank]) s.reset();
  }
  /** Turns round on the spot, quickly but not in one frame. */
  about() { if (Math.abs(this.spin) < 0.2) this.spin = Math.PI; }

  /**
   * r: { x (steering), lookX, lookY, turn (arrow keys), stick (controller or touch in use) }; mouse: { x, y } in pixels.
   * speed: look speed from the settings. easy: running sideways also turns the view a little.
   */
  turn(r, mouse, dt, speed = 1, easy = true) {
    this.yaw -= clamp(mouse.x, -200, 200) * 0.0024 * speed; this.pitch -= clamp(mouse.y, -200, 200) * 0.002 * speed;
    const x = curve(r.lookX || 0), y = curve(r.lookY || 0);
    // Holding the stick at the edge speeds up, so a full turn is quick while small corrections stay exact.
    this.hold = Math.abs(x) > 0.75 ? Math.min(1, this.hold + dt * 3.2) : Math.max(0, this.hold - dt * 8);
    this.yaw -= x * (3.3 + 2.3 * this.hold) * speed * dt; this.pitch -= y * 2.3 * speed * dt;
    this.keys = (this.keys || 0) + ((r.turn || 0) - (this.keys || 0)) * (1 - Math.exp(-dt * 14)); this.yaw -= this.keys * 2.9 * speed * dt;
    if (easy && r.stick && Math.abs(x) < 0.05 && !this.spin) this.yaw -= curve(r.x || 0) * 1.55 * dt;
    // With a stick the gaze drifts back to the floor ahead once it is let go. A mouse stays where it is put.
    if (r.stick && Math.abs(y) < 0.02) this.pitch += (PITCH0 - this.pitch) * (1 - Math.exp(-dt * 1.6));
    if (this.spin) { const s = Math.min(this.spin, Math.max(2.5, this.spin * 13) * dt); this.yaw += s; this.spin -= s; if (this.spin < 1e-3) this.spin = 0; }
    this.pitch = clamp(this.pitch, -1.25, 0.8);
  }
  /** The head is knocked about: strength 0..1, side -1..1 (where the blow came from). */
  jolt(k, side = 0) { this.kickP.v += 2.6 * k; this.kickR.v += (side || (this.t * 7 % 2 < 1 ? 1 : -1)) * 3.2 * k; }

  /** The push of a double jump: the head drops, then rises with it. */
  leap() { this.dip.v -= 1.6; this.kickP.v -= 1.5; }

  /** p: the player. run: running phase of the body, one full stride per turn. shake: 0..1. calm: less movement. Sets x, y, z, roll, nod, swing (added to pitch and yaw) and body (which way the own body faces). */
  eyes(p, run, dt, shake, calm) {
    const m = calm ? 0.25 : 1, sp = Math.hypot(p.vx, p.vz), s = Math.sin(this.yaw), c = Math.cos(this.yaw), go = clamp(sp / 9, 0, 1.2); this.t += dt;
    if (dt > 0) {
      // Weight: the head lags behind a start, a stop and a change of direction.
      const ax = clamp((p.vx - this.pvx) / dt, -90, 90), az = clamp((p.vz - this.pvz) / dt, -90, 90); this.pvx = p.vx; this.pvz = p.vz;
      const side = ax * c - az * s, ahead = -ax * s - az * c; this.leanZ.step(clamp(side * 0.0011, -0.07, 0.07), dt); this.leanX.step(clamp(ahead * 0.0009, -0.05, 0.05), dt);
      const rate = clamp((this.yaw - this.oldYaw) / dt, -7, 7); this.oldYaw = this.yaw; this.bank.step(clamp(rate * go * 0.012 - (p.vx * c - p.vz * s) * 0.0028, -0.075, 0.075), dt);
      // Knees soak up a landing: how far the head drops depends on how hard it was.
      if (p.ground && !this.ground) this.dip.v -= clamp(-this.vy * 0.42, 0.8, 7); if (!p.ground && this.ground) this.dip.v += 0.7; this.ground = p.ground; this.vy = p.vy;
      this.dip.step(0, dt); this.duck.step(p.dashT > 0 ? 1 : 0, dt); this.kickP.step(0, dt); this.kickR.step(0, dt);
      this.effort += ((sp > 4 ? 1 : 0) - this.effort) * (1 - Math.exp(-dt * (sp > 4 ? 0.5 : 0.22))); this.gait += ((p.ground && p.dashT <= 0 ? go : 0) - this.gait) * (1 - Math.exp(-dt * 10)); this.phase += dt * (1.5 + 2.2 * this.effort);
      // The own body faces the way you look, turned partly towards the way you run.
      const face = this.yaw + Math.PI; let d = sp > 1 ? Math.atan2(p.vx, p.vz) - face : 0; d -= TAU * Math.round(d / TAU); if (Math.abs(d) > 1.75) d -= Math.sign(d) * Math.PI; let e = face + clamp(d, -0.7, 0.7) - this.body; e -= TAU * Math.round(e / TAU); this.body += e * (1 - Math.exp(-dt * 13));
    }
    const g = this.gait, step = Math.cos(run * 2), stride = Math.sin(run), breath = Math.sin(this.phase) * (0.006 + 0.014 * this.effort) * (1 - 0.6 * Math.min(1, g));
    const across = stride * 0.045 * g * m, q = shake * shake * m, n = (a, b) => Math.sin(this.t * a + b) * 0.6 + Math.sin(this.t * a * 1.7 + b * 3) * 0.4;
    this.y = p.y + 2.36 + clamp(this.dip.x, -0.5, 0.12) * (calm ? 0.5 : 1) - 0.34 * this.duck.x + (-0.052 * step * g + breath) * m;
    const f = 0.2; this.x = p.x + Math.sin(this.body) * f + across * c; this.z = p.z + Math.cos(this.body) * f - across * s;
    this.ex = this.x - p.x; this.ey = this.y - p.y; this.ez = this.z - p.z; // the eyes, seen from the feet
    this.nod = (this.leanX.x + this.kickP.x * 0.34 + breath * 0.35 + 0.0055 * step * g) * m + clamp(this.dip.x, -0.5, 0.1) * 0.16 * m + n(31, 1) * 0.03 * q;
    this.swing = (-0.006 * stride * g) * m + n(27, 4) * 0.026 * q;
    this.roll = (this.leanZ.x + this.bank.x + this.kickR.x * 0.22 + 0.0065 * stride * g) * m + n(23, 2) * 0.045 * q;
  }
}
