// A living body that goes limp: the ragdoll of the death scenes, but with muscles that wake up again. After a blow the limbs fly, the
// body lands heavily and pulls itself together, while the player keeps control. The animation goes on underneath and is what the muscles
// aim for; what is shown is the animated pose, turned bone by bone to where the physical body really is.
import * as THREE from 'three';
import { Ragdoll } from './ragdoll.js';

const N = 14, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), many = () => Array.from({ length: N }, V);
const UPPER = [0, 1, 2, 3, 4, 5, 12, 13], LEGS = [8, 9, 10, 11];
const SLACK = 3.4, FIRM = 25; // how strongly a muscle pulls (radians per second): limp, awake
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, rnd = v => (Math.random() * 2 - 1) * v;
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), ct = V(), cs = V(), m4 = new THREE.Matrix4(), qa = Q(), qb = Q(), qc = Q(), qHip = Q(), qChest = Q(), qHead = Q(), qArm = Q();
/** Rotation whose +y runs along y and whose +x stays as close to x as it can. */
const basis = (out, y, x) => { v1.copy(y).normalize(); v2.copy(x).addScaledVector(v1, -x.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(1, 0, 0).addScaledVector(v1, -v1.x); v2.normalize(); return out.setFromRotationMatrix(m4.makeBasis(v2, v1, v3.crossVectors(v2, v1))); };

const HALL = { x: 8.6, z0: -13.3, z1: 13.6 }, OUTSIDE = { x: 99, z0: -99, z1: 99 }; // walls: round the tiles, and on the way over the water

export class Limp {
  /** a: the avatar, its bones still in the neutral pose. */
  constructor(a) {
    this.a = a; const r = this.rig = a.rig; this.T = many(); this.S = many(); this.at = V(); this.on = false; this.w = 0; this.t = 0; this.world = new Map(); this.bones = [r.hips, r.spine, r.chest, r.neck, r.head, r.lu, r.ll, r.ru, r.rl, r.lt, r.ls, r.rt, r.rs, r.lf, r.rf];
    const keep = r.all.map(o => o.quaternion.clone()); for (const o of r.all) o.quaternion.identity(); this.read(this.T); r.all.forEach((o, i) => o.quaternion.copy(keep[i]));
    const b = this.body = new Ragdoll(this.T, this.T, r.size, a.look.tall); b.balance = 1; b.rounds = 6; b.friction = .10; b.hold = h => this.hold(h); this.kU = this.kL = FIRM; this.floor = () => 0; b.ground = (x, z) => this.floor(x, z) + this.lift; this.lift = 0;
  }
  read(out) {
    const r = this.rig; this.a.root.updateWorldMatrix(true, true); const w = (i, o, y = 0) => o.localToWorld(out[i].set(0, y, 0));
    w(0, r.lu); w(1, r.ru); w(2, r.ll); w(3, r.rl); w(4, r.ll, -r.hand); w(5, r.rl, -r.hand); w(6, r.lt); w(7, r.rt); w(8, r.ls); w(9, r.rs); w(10, r.lf); w(11, r.rf); w(12, r.head); w(13, r.head, r.top);
  }
  /** A blow along (dx, dz), k = 1 full. legs: whether they give way too. */
  hit(dx, dz, k = 1, legs = true) { this.next = { dx, dz, k, legs }; }
  stop() { this.on = false; this.w = 0; this.next = null; }
  start({ dx, dz, k, legs }) {
    const b = this.body, { p, q } = b; if (!this.on) { for (let i = 0; i < N; i++) for (const s of [b.p, b.q, b.r, b.v]) s[i].copy(this.T[i]); b.acc = 0; for (const c of b.pairs || []) c.near = false; }
    const kick = (i, x, y, z) => { q[i].x -= x / 120; q[i].y -= y / 120; q[i].z -= z / 120; }, c = v4.addVectors(p[6], p[7]).multiplyScalar(.5), spin = (Math.random() < .5 ? -1 : 1) * (1.8 + Math.random() * 2) * k;
    for (const [i, f, r, u] of [[13, 5, .5, 0], [12, 4.4, 0, 0], [0, 3.6, 0, .4], [1, 3.6, 0, .4], [2, 2, 2, 2.4], [3, 2, 2, 2.4], [4, .5, 4, 4.5], [5, .5, 4, 4.5], [6, -.6, 0, 0], [7, -.6, 0, 0], ...(legs ? [[8, -2.2, 1.2, 1.8], [9, -2.2, 1.2, 1.8], [10, -4, 2, 1.5], [11, -4, 2, 1.5]] : [])]) kick(i, (dx * f + rnd(r)) * k + spin * (p[i].z - c.z), (u + rnd(r * .5)) * k, (dz * f + rnd(r)) * k - spin * (p[i].x - c.x));
    this.on = true; this.w = 1; this.t = 0; this.landed = -1; this.up = 0; this.legs = legs; this.leg = legs ? 0 : 1; this.k = k; this.fading = false;
  }
  /** One small step of the muscles, called by the physical body. */
  hold(h) {
    const { p, q } = this.body, T = this.T, pull = (i, w, ex, ey, ez) => { const s = w * w * h * h, d = Math.min(.5, 1.7 * w * h); q[i].x += (p[i].x - q[i].x) * d; q[i].y += (p[i].y - q[i].y) * d; q[i].z += (p[i].z - q[i].z) * d; p[i].x += ex * s; p[i].y += ey * s; p[i].z += ez * s; };
    for (const i of UPPER) pull(i, this.kU, T[i].x - p[i].x, T[i].y - p[i].y, T[i].z - p[i].z); for (const i of LEGS) pull(i, this.kL, T[i].x - p[i].x, T[i].y - p[i].y, T[i].z - p[i].z);
    // The hips stay where the player is; which way they lean is up to the legs' muscles.
    const w = Math.max(11, this.kL * 1.15), ex = (T[6].x + T[7].x - p[6].x - p[7].x) / 2, ey = (T[6].y + T[7].y - p[6].y - p[7].y) / 2, ez = (T[6].z + T[7].z - p[6].z - p[7].z) / 2; for (const i of [6, 7]) { pull(i, w, ex, ey, ez); const s = (this.kL * h) ** 2; p[i].x += (T[i].x - p[i].x - ex) * s; p[i].y += (T[i].y - p[i].y - ey) * s; p[i].z += (T[i].z - p[i].z - ez) * s; }
  }
  /** After the animated pose is on the bones. calm: the body has something else to do (a dance, a death scene): get out of the way quickly. */
  update(p, dt, floor, lift, calm) {
    if (!this.on && !this.next) return; const b = this.body, y = this.a.root.position; this.read(this.T); this.floor = floor; this.lift = lift; b.bound = p.z > 13.2 ? OUTSIDE : HALL;
    if (this.on) { const dx = y.x - this.at.x, dy = y.y - this.at.y, dz = y.z - this.at.z; if (Math.hypot(dx, dy, dz) > 1.4 + 45 * dt) { this.stop(); return; } for (let i = 0; i < N; i++) for (const s of [b.p, b.q, b.r, b.v]) { s[i].x += dx; s[i].y += dy; s[i].z += dz; } } // the body is carried along with the player
    this.at.copy(y); if (this.next) { this.start(this.next); this.next = null; this.vx = p.vx; this.vy = p.vy; this.vz = p.vz; this.ground = p.ground; }
    if (dt > 0) {
      this.t += dt; const push = (list, x, y, z) => { for (const i of list) { b.q[i].x -= x / 120; b.q[i].y -= y / 120; b.q[i].z -= z / 120; } };
      if (p.ground && !this.ground) { const v = clamp(this.vy, -13, 0) * .8; push(UPPER, 0, v, 0); push([6, 7], 0, v, 0); if (this.landed < 0) this.landed = this.t; } // the floor stops the feet, the rest wants to go on
      push(UPPER, clamp(this.vx - p.vx, -9, 9) * .3, 0, clamp(this.vz - p.vz, -9, 9) * .3); this.vx = p.vx; this.vy = p.vy; this.vz = p.vz; this.ground = p.ground; if (this.landed < 0 && (this.t > .95 || p.ground && this.t > .2)) this.landed = this.t;
      if (this.landed >= 0 && this.t > this.landed + .10 || calm) this.up = Math.min(1, this.up + dt / (calm ? .15 : .20 + .22 * this.k)); if (p.stun <= 0 || calm) this.leg = Math.min(1, this.leg + dt / .24);
      const u = ease(0, 1, this.up), l = ease(0, 1, this.leg); this.kU = SLACK + (FIRM - SLACK) * u; this.kL = SLACK + (FIRM - SLACK) * l; b.g = p.ground ? 22 * (1 - Math.max(u, l * .6)) : 3 * (1 - u); // falling, everything falls together
      b.step(dt); if (this.up >= 1 && this.leg >= 1) this.w -= dt / .22; if (this.w <= 0) { this.stop(); return; }
    }
    this.show(ease(0, 1, this.w));
  }
  /** Turns the bones from the animated joints T to the physical ones. */
  show(w) {
    const { T, S, rig: r, world } = this, v = this.body.v; for (let i = 0; i < N; i++) { S[i].lerpVectors(T[i], v[i], w); if (!Number.isFinite(S[i].x + S[i].y + S[i].z)) { this.stop(); return; } }
    for (const o of this.bones) { let q = world.get(o); if (!q) world.set(o, q = Q()); o.matrixWorld.decompose(v1, q, v2); }
    const turn = (out, a, b, c, d) => { basis(out, a, b); basis(qa, c, d); return out.multiply(qa.invert()); }, mid = (o, A, i, j) => o.addVectors(A[i], A[j]).multiplyScalar(.5), a1 = V.a ||= V(), a2 = V.b ||= V(), a3 = V.c ||= V(), a4 = V.d ||= V();
    mid(ct, T, 6, 7); mid(cs, S, 6, 7);
    turn(qHip, mid(a1, S, 0, 1).sub(cs), a2.subVectors(S[7], S[6]), mid(a3, T, 0, 1).sub(ct), a4.subVectors(T[7], T[6])); turn(qChest, a1.subVectors(S[12], cs), a2.subVectors(S[1], S[0]), a3.subVectors(T[12], ct), a4.subVectors(T[1], T[0])); turn(qHead, a1.subVectors(S[13], S[12]), a2.subVectors(S[1], S[0]), a3.subVectors(T[13], T[12]), a4.subVectors(T[1], T[0]));
    const put = (o, q) => { o.parent.updateWorldMatrix(true, false); o.parent.matrixWorld.decompose(v1, qa, v2); o.quaternion.copy(qa.invert()).multiply(q); o.updateWorldMatrix(false, false); };
    const h = r.hips; v4.setFromMatrixPosition(h.matrixWorld).sub(ct).applyQuaternion(qHip).add(cs); h.position.copy(h.parent.worldToLocal(v4)); put(h, qb.copy(qHip).multiply(world.get(h)));
    put(r.spine, qb.copy(qHip).slerp(qChest, .5).multiply(world.get(r.spine))); put(r.chest, qb.copy(qChest).multiply(world.get(r.chest))); put(r.neck, qb.copy(qChest).slerp(qHead, .5).multiply(world.get(r.neck))); put(r.head, qb.copy(qHead).multiply(world.get(r.head)));
    const limb = (up, low, i, m, e, from) => { a1.subVectors(T[m], T[i]).normalize().applyQuaternion(from); a2.subVectors(S[m], S[i]).normalize(); qArm.setFromUnitVectors(a1, a2).multiply(from); put(up, qb.copy(qArm).multiply(world.get(up))); a1.subVectors(T[e], T[m]).normalize().applyQuaternion(qArm); a2.subVectors(S[e], S[m]).normalize(); qc.setFromUnitVectors(a1, a2).multiply(qArm); put(low, qb.copy(qc).multiply(world.get(low))); };
    limb(r.lu, r.ll, 0, 2, 4, qChest); limb(r.ru, r.rl, 1, 3, 5, qChest); limb(r.lt, r.ls, 6, 8, 10, qHip); limb(r.rt, r.rs, 7, 9, 11, qHip);
    // Near the floor a shoe turns flat, as far as an ankle can: sole on the tile, never through it.
    for (const f of [r.lf, r.rf]) {
      f.updateWorldMatrix(false, false); f.matrixWorld.decompose(a1, qa, a2); const near = 1 - ease(.16, .42, a1.y - this.floor(a1.x, a1.z) - this.lift); if (near <= 0) continue; qb.copy(world.get(f)); const far = qa.angleTo(qb); qa.slerp(qb, near * Math.min(1, 1.1 / Math.max(far, 1e-4))); put(f, qb.copy(qa));
    }
    let up = 0; for (const f of [r.lf, r.rf]) for (const z of [.24, -.09]) { a2.set(0, -.16, z).applyMatrix4(f.matrixWorld); up = Math.max(up, this.floor(a2.x, a2.z) + this.lift - a2.y); } // whatever is still too low lifts the body
    if (up > 0) { h.position.y += Math.min(up, .3) / this.a.look.tall; h.updateWorldMatrix(false, true); }
  }
}
