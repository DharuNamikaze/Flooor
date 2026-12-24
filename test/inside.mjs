// In the burn-out scenes no arm or leg goes through another part of the body. Uses the real people: points of their surface against the volume of every other body part.
// node test/inside.mjs [scene name] [-v]
import * as THREE from 'three';
import { Avatar, LOOKS } from '../src/render/avatar.js';
import { DeathDirector, DEATHS } from '../src/render/deaths.js';
let seed = 7; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fake = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k === 'capabilities' ? { getMaxAnisotropy: () => 1 } : fake, apply: () => null });
const only = process.argv.slice(2).find(a => a !== '-v'), loud = process.argv.includes('-v'), LEN = { upper: .455, fore: .41, hand: .2, thigh: .625, shin: .60 }, KINDS = Object.keys(LEN).concat('foot');
const v = new THREE.Vector3(), w = new THREE.Vector3();
/** Points and thickness of every limb of one person, seen from its own bone. */
function measure(a) {
  const m = a.mesh, g = m.geometry, p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, S = m.skeleton, parts = {};
  for (let i = 0; i < p.count; i++) {
    let k = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j; const n = S.bones[si.getComponent(i, k)].name, kind = n.slice(0, -1); if (n !== 'chest' && n !== 'hips' && n !== 'spine' && n !== 'head' && !KINDS.includes(kind)) continue;
    v.fromBufferAttribute(p, i).applyMatrix4(m.bindMatrix).applyMatrix4(S.boneInverses[si.getComponent(i, k)]); const o = parts[n] ||= { bone: S.bones[si.getComponent(i, k)], kind, n, pts: [], bins: [[], [], [], [], [], []] }; o.pts.push([i, -v.y / (LEN[kind] || 1), v.x, v.y, v.z]);
    if (LEN[kind]) o.bins[Math.max(0, Math.min(5, Math.floor(-v.y / LEN[kind] * 6)))].push(Math.hypot(v.x, v.z)); else o.bins[0].push(0);
  }
  for (const o of Object.values(parts)) { o.r = o.bins.map(b => b.length ? b.sort((x, y) => x - y)[b.length >> 1] * .92 : 0); for (let i = 0; i < 6; i++) if (!o.r[i]) o.r[i] = o.r[i - 1] || o.r[i + 1] || .05; const q = o.pts, lim = j => { const s = q.map(e => e[j]).sort((x, y) => x - y); return [s[s.length * .04 | 0], s[s.length * .96 | 0]]; }; o.box = [lim(2), lim(3), lim(4)]; }
  return parts;
}
/** How deep a point (seen from the part's bone) is inside the part. */
function depth(o, q) {
  if (LEN[o.kind]) { const L = LEN[o.kind], u = -q.y / L * 6 - .5, i = Math.max(0, Math.min(4, Math.floor(u))), f = Math.max(0, Math.min(1, u - i)); if (q.y > 0 || q.y < -L) return 0; return o.r[i] + (o.r[i + 1] - o.r[i]) * f - Math.hypot(q.x, q.z); }
  const e = o.box.map(([a, b], j) => { const c = (a + b) / 2, h = (b - a) / 2 * .92; return [(q.getComponent(j) - c) / h, h]; }), l = o.n === 'head' ? Math.hypot(e[0][0], e[1][0], e[2][0]) : Math.max(Math.hypot(e[0][0], e[2][0]), Math.abs(e[1][0])); return (1 - l) * Math.min(e[0][1], e[2][1]);
}
const side = n => /\d$/.test(n) ? n.at(-1) : '', trunk = n => /^(hips|spine|chest)$/.test(n);
/** Which part of A may never be in B: from how far along A and B on. Neighbours at a joint always share some room. */
function rule(A, B) {
  if (A === B || !LEN[A.kind] && A.kind !== 'foot') return null; const same = side(A.n) === side(B.n) && side(B.n), leg = k => /thigh|shin|foot/.test(k);
  if (B.n === 'head') return A.kind === 'upper' ? null : [0, 0]; if (trunk(B.n)) return A.kind === 'upper' ? [.6, 0] : A.kind === 'thigh' ? [.72, 0] : [0, 0];
  if (same && !(leg(A.kind) !== leg(B.kind))) { const pair = A.kind + B.kind; return pair === 'footthigh' ? [0, 0] : null; }
  if (A.kind === 'thigh' && B.kind === 'thigh') return [.45, .4]; return [0, 0];
}
const cast = LOOKS.map(l => { const a = new Avatar(l, fake); a.parts = Object.values(measure(a)); a.pairs = a.parts.flatMap(A => a.parts.map(B => [A, B, rule(A, B)]).filter(x => x[2])); return a; });
let bad = 0;
/** Deepest place where a part of this person is inside another part, as it stands now. */
function look(a) {
  a.root.updateWorldMatrix(true, true); let deep = 0, who = '';
  for (const o of a.parts) { o.inv ||= new THREE.Matrix4(); o.inv.copy(o.bone.matrixWorld).invert(); o.at ||= new THREE.Vector3(); o.at.set(0, o.kind === 'foot' ? 0 : LEN[o.kind] ? -LEN[o.kind] / 2 : (o.box[1][0] + o.box[1][1]) / 2, 0).applyMatrix4(o.bone.matrixWorld); o.big = LEN[o.kind] ? LEN[o.kind] / 2 + .16 : .42; }
  for (const [A, B, [fa, fb]] of a.pairs) { if (A.at.distanceTo(B.at) > A.big + B.big) continue; for (let i = 0; i < A.pts.length; i += 3) { const q = A.pts[i]; if (q[1] < fa) continue; w.set(q[2], q[3], q[4]).applyMatrix4(A.bone.matrixWorld).applyMatrix4(B.inv); if (fb && -w.y / LEN[B.kind] < fb) continue; const z = depth(B, w); if (z > deep) { deep = z; who = A.n + ' in ' + B.n; } } }
  return [deep, who];
}
if (!only || only === 'living') for (const [name, sp, vy] of [['standing', 0, 0], ['running', 6, 0], ['sprinting', 9, 0], ['dashing', 24, 0], ['jumping', 7, 9]]) {
  let hit = 0, n = 0, worst = 0, what = '', sum = {}; for (const a of cast) { const p = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: sp, vy, ground: !vy, stun: 0, dashT: sp > 20 ? .15 : 0, inv: 0 }; a.root.rotation.set(0, 0, 0); a.state = '';
    for (let i = 0; i < 150; i++) { p.z += p.vz / 60; if (vy) { p.vy -= 24 / 60; p.y += p.vy / 60; if (p.y <= 0) { p.y = 0; p.vy = i % 40 ? 0 : vy; p.ground = !p.vy; } else p.ground = false; } if (sp > 20) { const on = i % 60 < 11; p.dashT = on ? (11 - i % 60) / 60 : 0; p.vz = on ? 24 : 8; } a.update(p, 1 / 60, { mood: 'play', beat: i / 30 }); if (i < 30 || i % 2) continue; n++; const [d, who] = look(a); if (d > .05) { hit++; sum[who] = (sum[who] || 0) + 1; } if (d > worst) { worst = d; what = who + ', ' + a.look.name; } } }
  const share = hit / n, ok = share < .02 && worst < .12; if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(13)} ${(share * 100).toFixed(1).padStart(5)}% of the pictures show a part inside another, deepest ${worst.toFixed(2)} (${what})`); if (loud) console.log('        ', Object.entries(sum).sort((x, y) => y[1] - x[1]).slice(0, 9).map(e => e.join(' ')).join(', '));
}
for (const [k, d] of DEATHS.entries()) {
  if (only && d.name !== only) continue; let frames = 0, hit = 0, worst = 0, what = '', sum = {};
  for (let n = 0; n < 10; n++) {
    const a = cast[n % 5], yaw = n * .8, sp = [0, 6, 9, 14][n % 4], p = { x: n % 4 * 2 - 3, y: 0, z: n - 4, yaw, vx: Math.sin(yaw) * sp, vz: Math.cos(yaw) * sp, vy: 0, ground: true, stun: 0, dashT: 0, inv: 0 };
    a.root.rotation.set(0, 0, 0); a.state = ''; for (let i = 0; i < 20 + n * 5; i++) a.update(p, 1 / 60, { mood: 'play', beat: i / 30 }); a.root.position.set(p.x, 0, p.z);
    const D = new DeathDirector({ scene: new THREE.Scene(), fx: { spark() { }, burst() { } }, sound() { }, shake() { }, wave() { } }), secs = D.start({ avatar: a, player: p }, [], 'hearts', k); let f = 0;
    for (let t = 0; t < secs; t += 1 / 60) { D.update(1 / 60); if (f++ % 4) continue; frames++; const [deep, who] = look(a);
      if (deep > .05) { hit++; sum[who] = (sum[who] || 0) + 1; } if (deep > worst) { worst = deep; what = `${who}, ${a.look.name} v${sp} at ${t.toFixed(1)} s`; } }
    D.stop?.(); a.root.updateWorldMatrix(true, true);
  }
  const share = hit / frames, ok = share < .02 && worst < .12; if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${d.name.padEnd(13)} ${(share * 100).toFixed(1).padStart(5)}% of the pictures show a part inside another, deepest ${worst.toFixed(2)} (${what})`); if (loud) console.log('        ', Object.entries(sum).sort((x, y) => y[1] - x[1]).slice(0, 9).map(e => e.join(' ')).join(', '));
}
console.log(bad ? bad + ' failures' : 'all passed'); process.exit(bad ? 1 : 0);
