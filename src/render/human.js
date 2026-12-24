// Builds realistic people in code. Each body part is a smooth distance field turned into triangles
// (surface nets) once at load, cut along garment edges, then bound to a small skeleton.
// Result: one skinned mesh per person. Sizes are in floor units: a person is 2.7 tall.
import * as THREE from 'three';
import { LAYER as T } from './cloth.js';

const { min, max, abs, sqrt, atan2, PI, sin, cos, hypot, sign } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };          // smoothstep, also works with a > b
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const bell = (x, c, w) => { const d = (x - c) / w; return Math.exp(-d * d); };
const len3 = (x, y, z) => sqrt(x * x + y * y + z * z);
const ell = (x, y, z, a, b, c) => { const p = x / a, q = y / b, r = z / c, k1 = sqrt(p * p + q * q + r * r), k2 = sqrt(p * p / a / a + q * q / b / b + r * r / c / c) || 1e-6; return k1 * (k1 - 1) / k2; };
const caps = (x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) => {                                              // rounded cone between two points
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az, h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return len3(px - dx * h, py - dy * h, pz - dz * h) - mix(ra, rb, h);
};
/** Smooth curve through [[t, v0, v1, ...], ...], returned as fast lookup f(t, column). */
function curve(keys, n = 80) {
  const a = keys[0][0], b = keys[keys.length - 1][0], C = keys[0].length - 1, d = new Float32Array((n + 1) * C), K = keys.length;
  for (let i = 0, k = 0; i <= n; i++) {
    const t = a + (b - a) * i / n; while (k < K - 2 && t > keys[k + 1][0]) k++;
    const p1 = keys[k], p2 = keys[k + 1], p0 = keys[k - 1] || p1, p3 = keys[k + 2] || p2, h = p2[0] - p1[0], u = (t - p1[0]) / h, u2 = u * u, u3 = u2 * u;
    for (let c = 0; c < C; c++) { const m1 = (p2[c + 1] - p0[c + 1]) / (p2[0] - p0[0]) * h, m2 = (p3[c + 1] - p1[c + 1]) / (p3[0] - p1[0]) * h; d[i * C + c] = (2 * u3 - 3 * u2 + 1) * p1[c + 1] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2[c + 1] + (u3 - u2) * m2; }
  }
  const s = n / (b - a); return (t, c = 0) => { const x = clamp((t - a) * s, 0, n - 1e-4), i = x | 0; return d[i * C + c] + (d[i * C + c + C] - d[i * C + c]) * (x - i); };
}

// ---------- skeleton (arms are modelled held out by ARM radians, so shoulders deform well both ways) ----------
export const ARM = 0.72, LEG = 0.03, J = { hips: 1.42, spine: 1.58, chest: 1.80, neck: 2.23, head: 2.34, shX: .246, shY: 2.130, upper: .455, fore: .41, hipX: .14, hipY: 1.40, thigh: .625, shin: .615, ankle: .16 };
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'tail', 'clav0', 'upper0', 'fore0', 'hand0', 'clav1', 'upper1', 'fore1', 'hand1', 'thigh0', 'shin0', 'foot0', 'thigh1', 'shin1', 'foot1',
  'lid0', 'lid1', 'eye0', 'eye1', 'brow0', 'brow1', 'jaw', 'lip0', 'lip1'];   // the face, moved by face.js: not part of the body, so not in byName
const [Hips, Spine, Chest, Neck, Head, Tail] = [0, 1, 2, 3, 4, 5], arm = s => s > 0 ? 6 : 10, leg = s => s > 0 ? 14 : 17, [Lid, Eye, Brow, Jaw, Lip] = [20, 22, 24, 26, 27];
const sA = sin(ARM), cA = cos(ARM), sL = sin(LEG), cL = cos(LEG), HEAD_Y = 2.488;

/** Fresh bones in the modelling pose. Side 0 is +x, side 1 is -x. */
export function makeBones() {
  const b = {}, add = (n, p, x, y, z, rz = 0) => { const o = b[n] = new THREE.Bone(); o.name = n; o.position.set(x, y, z); o.rotation.z = rz; if (p) b[p].add(o); };
  add('hips', null, 0, J.hips, 0); add('spine', 'hips', 0, J.spine - J.hips, 0); add('chest', 'spine', 0, J.chest - J.spine, 0); add('neck', 'chest', 0, J.neck - J.chest, -.035); add('head', 'neck', 0, J.head - J.neck, .01); add('tail', 'head', 0, .22, -.16);
  for (const [i, s] of [[0, 1], [1, -1]]) {
    add('clav' + i, 'chest', s * .05, .31, -.01); add('upper' + i, 'clav' + i, s * (J.shX - .05), J.shY - J.chest - .31, 0, s * ARM); add('fore' + i, 'upper' + i, 0, -J.upper, 0); add('hand' + i, 'fore' + i, 0, -J.fore, 0);
    add('thigh' + i, 'hips', s * J.hipX, J.hipY - J.hips, 0, s * LEG); add('shin' + i, 'thigh' + i, 0, -J.thigh, 0); add('foot' + i, 'shin' + i, 0, -(J.hipY - J.ankle) / cL + J.thigh, 0, -s * LEG);
  }
  const face = {}, put = (n, x, y, z) => { const o = face[n] = new THREE.Bone(); o.name = n; o.position.set(x, y - J.head, z + .025); b.head.add(o); }; put('jaw', 0, HEAD_Y - .035, .005);   // the head bone is at z = -.025
  for (const [i, s] of [[0, 1], [1, -1]]) { put('lid' + i, s * .0485, HEAD_Y, .0895); put('eye' + i, s * .0485, HEAD_Y, .0895); put('brow' + i, s * .046, HEAD_Y + .036, .105); put('lip' + i, s * .031, HEAD_Y - .0955, .108); }
  return { byName: b, face, list: BONES.map(n => b[n] || face[n]) };
}

// ---------- surface nets ----------
const range = (a, b, d) => { const n = Math.ceil((b - a) / d), o = []; for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; };
/** Grid lines with a different step per stretch: from, step, to, step, to... */
const grid = (...v) => { const o = [v[0]]; for (let i = 1; i < v.length; i += 2) o.push(...range(v[i - 1], v[i + 1], v[i]).slice(1)); return o; };

/** Triangles of the surface f = 0. Returns { p: xyz list, t: triangle indices }. */
function polygonise(f, X, Y, Z) {
  const nx = X.length, ny = Y.length, nz = Z.length, S = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), B = 4;
  // Whole blocks far from the surface are filled without evaluating every point.
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const i1 = min(nx, i0 + B), j1 = min(ny, j0 + B), k1 = min(nz, k0 + B), e = (A, a, b) => A[min(b, A.length - 1)] - A[a];
    const v = f((X[i0] + X[i1 - 1]) / 2, (Y[j0] + Y[j1 - 1]) / 2, (Z[k0] + Z[k1 - 1]) / 2), far = abs(v) > .85 * len3(e(X, i0, i1), e(Y, j0, j1), e(Z, k0, k1)) + .012;
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) S[id(i, j, k)] = far ? v : f(X[i], Y[j], Z[k]);
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), p = [], t = [], c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; const q = id(i, j, k); for (let e = 0; e < 8; e++) { c[e] = S[q + (e & 1) + (e >> 1 & 1) * nx + (e >> 2) * nx * ny]; if (c[e] < 0) m |= 1 << e; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let d = 1; d < 8; d <<= 1) { if (a & d) continue; const b = a | d; if ((c[a] < 0) === (c[b] < 0)) continue; const u = c[a] / (c[a] - c[b]); x += (a & 1) + (d === 1 ? u : 0); y += (a >> 1 & 1) + (d === 2 ? u : 0); z += (a >> 2) + (d === 4 ? u : 0); n++; }
    cell[q] = p.length / 3; p.push(mix(X[i], X[i + 1], x / n), mix(Y[j], Y[j + 1], y / n), mix(Z[k], Z[k + 1], z / n));
  }
  const D = (a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) [b, e] = [e, b]; if (D(a, d) < D(b, e)) t.push(a, b, d, a, d, e); else t.push(a, b, e, b, d, e); };
  const ox = 1, oy = nx, oz = nx * ny;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = id(i, j, k), s = S[q] < 0;
    if (s !== S[q + ox] < 0) quad(cell[q - oy - oz], cell[q - oz], cell[q], cell[q - oy], !s);
    if (s !== S[q + oy] < 0) quad(cell[q - ox - oz], cell[q - ox], cell[q], cell[q - oz], !s);
    if (s !== S[q + oz] < 0) quad(cell[q - ox - oy], cell[q - oy], cell[q], cell[q - ox], !s);
  }
  // Pull every point exactly onto the surface.
  const g = [0, 0, 0]; for (let i = 0; i < p.length; i += 3) { const d = clamp(f(p[i], p[i + 1], p[i + 2]), -.012, .012); grad(f, p[i], p[i + 1], p[i + 2], g, .004); p[i] -= g[0] * d; p[i + 1] -= g[1] * d; p[i + 2] -= g[2] * d; }
  return { p, t };
}
function grad(f, x, y, z, o, e) {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e), gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = len3(gx, gy, gz) || 1; o[0] = gx / l; o[1] = gy / l; o[2] = gz / l;
}
/** Cuts triangles along s = 0 and gives the s < 0 side the region name r. r = null only cuts. Nothing is cut where lim is clearly positive. */
function split(m, r, s, lim = null) {
  const p = m.p, n = p.length / 3, v = new Float32Array(n), cut = new Map(), t = [], R = []; for (let i = 0; i < n; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], d = lim && lim(x, y, z) > .03 ? 9 : s(x, y, z); v[i] = abs(d) < 1e-5 ? 0 : d; }
  const mid = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let i = cut.get(k); if (i === undefined) { const u = v[a] / (v[a] - v[b]); i = p.length / 3; for (let c = 0; c < 3; c++) p.push(mix(p[a * 3 + c], p[b * 3 + c], u)); cut.set(k, i); } return i; };
  for (let i = 0; i < m.t.length; i += 3) {
    let a = m.t[i], b = m.t[i + 1], c = m.t[i + 2]; const o = m.r[i / 3], A = v[a], B = v[b], C = v[c], neg = (A < 0) + (B < 0) + (C < 0), pos = (A > 0) + (B > 0) + (C > 0), g = r ?? o, put = (x, y, z, q) => { t.push(x, y, z); R.push(q); };
    if (!neg || !pos || max(A, B, C) === 9) { put(a, b, c, pos ? o : g); continue; }
    if (neg + pos === 2) { while (v[a] !== 0) [a, b, c] = [b, c, a]; const e = mid(b, c), q = v[b] < 0; put(a, b, e, q ? g : o); put(a, e, c, q ? o : g); continue; }   // one corner is already on the line
    const odd = neg === 1; while ((v[a] < 0) !== odd) [a, b, c] = [b, c, a]; const e = mid(a, b), f = mid(a, c); put(a, e, f, odd ? g : o); put(e, b, c, odd ? o : g); put(e, c, f, odd ? o : g);
  }
  m.t = t; m.r = R;
}
/** A band of half width w around s = 0, limited to where lim < 0. */
const band = (m, r, s, w, lim = null) => { split(m, null, (x, y, z) => s(x, y, z) - w, lim); split(m, null, (x, y, z) => s(x, y, z) + w, lim); split(m, r, lim ? (x, y, z) => max(abs(s(x, y, z)) - w, lim(x, y, z)) : (x, y, z) => abs(s(x, y, z)) - w); };

// ---------- garments and body as distance fields ----------
const noise3 = (x, y, z) => sin(x * 1.7 + sin(y * 1.3 + z)) * sin(y * 1.9 + sin(z * 1.1 + x * .7)) + .5 * sin(z * 2.3 + sin(x * 2.1 - y));
const torsoCurve = (L, g) => { // half width, half depth, centre z for each height; g = extra room of the garment
  const f = L.fem, b = L.bulk, w = (m, w) => mix(m, w, f) * b, k = 1 + (b - 1) * .6;
  return curve([[1.12, w(.255, .262) + g, .160 + g, -.005], [1.28, w(.266, .272) + g, .182 * k + g, -.015], [1.42, w(.262, .268) + g, .180 * k + g, -.018], [1.55, w(.246, .236) + g, .160 * k + g, -.004], [1.67, w(.238, .206) + g, .150 * k + g, .006], [1.82, w(.252, .216) + g, .163 * k + g, .008], [1.96, w(.272, .232) + g, mix(.180, .186, f) * k + g, mix(.004, .016, f)], [2.07, w(.262, .232) + g, .158 * k + g, -.012], [2.16, w(.222, .196) + g, .118 * k + g * .8, -.030], [2.23, .162 + g * .8, .086 + g * .6, -.036], [2.30, .088 + g * .4, .078 + g * .4, -.038], [2.36, .06, .06, -.038]]);
};
const loft = (C, x, y, z) => { // distance to an oval cross-section, slightly squared off like a rib cage
  const a = C(y, 0), b = C(y, 1), p = x / a, q = (z - C(y, 2)) / b, p2 = p * p, q2 = q * q, k1 = sqrt(p2 + q2) || 1e-6, l = k1 * .62 + .38 * sqrt(sqrt(p2 * p2 + q2 * q2)), k2 = sqrt(p2 / a / a + q2 / b / b) || 1e-6; return (l - 1) * k1 / k2;
};
const armT = (ax, y) => (ax - J.shX) * sA - (y - J.shY) * cA, armQ = (ax, y) => (ax - J.shX) * cA + (y - J.shY) * sA;      // along and across the arm
const legT = (ax, y) => (J.hipY - y) * cL + (ax - J.hipX) * sL, legQ = (ax, y) => (ax - J.hipX) * cL - (J.hipY - y) * sL;
const limb = (C, t, q, z) => { const c = clamp(t, 0, 9), r = C(c, 0), dz = z - C(c, 1), e = min(t, 0); return sqrt(q * q + dz * dz + e * e) - r; };

/** All shapes of one person. */
function shapes(L) {
  const b = L.bulk, hoodie = L.top === 'hoodie', long = hoodie || L.top === 'long', ga = hoodie ? .038 : .022, TC = torsoCurve(L, ga), PC = torsoCurve(L, .012), am = mix(b, .86 * b, L.fem), lg = mix(b, .97, L.fem);
  const skinArm = curve([[0, .092 * am, -.004], [.1, .090 * am, 0], [.22, .076 * am, .004], [.36, .064 * am, 0], [.455, .058 * am, -.006], [.55, .064 * am, .002], [.66, .056 * am, .003], [.78, .042, 0], [.87, .038, 0]]);
  const slv = hoodie ? curve([[0, .116 * am, -.004], [.12, .112 * am, 0], [.3, .098 * am, 0], [.455, .094 * am, -.005], [.6, .088 * am, 0], [.72, .084, 0], [.775, .078, 0], [.80, .060, 0], [.86, .053, 0]])
    : long ? curve([[0, .106 * am, -.004], [.12, .102 * am, 0], [.3, .084 * am, 0], [.455, .078 * am, -.005], [.6, .074 * am, 0], [.74, .062, 0], [.80, .055, 0], [.85, .051, 0]])
      : curve([[0, .108 * am, -.004], [.12, .110 * am, 0], [.24, .108 * am, -.002], [.30, .110 * am, -.004]]);
  const slvEnd = long ? .845 : .285, hem = hoodie ? 1.345 : 1.29;
  const topRaw = (x, y, z, more) => { // more = how far the cloth runs past its hems before it is tucked in
    const ax = abs(x), t = armT(ax, y), q = armQ(ax, y); let d = loft(TC, x, y, z);
    if (hoodie) d -= .016 * step(1.40, 1.46, y) * step(1.72, 1.50, y) + .002 * step(1.415, 1.385, y);                // blouses over the ribbed hem
    else d -= .016 * step(1.75, 1.36, y) + mix(.006, .020, L.fem) * bell(y, 1.64, .15);                               // hangs straight past the waist
    d = max(d, y - 2.34); const a = max(limb(slv, t, q, z), t - slvEnd - more * .5); if (a < .12) d = smin(d, a, long ? .085 : mix(.012, .085, step(slvEnd - .02, slvEnd - .14, t)));                                        // a short sleeve hangs free of the side at its end
    if (abs(d) < .05) { const w = bell(y, 1.62, .16) * .006 + bell(t, .455, .10) * step(.02, .0, a) * .007 + bell(t, .72, .07) * (long ? .004 : 0) + bell(q, -.06, .07) * bell(t, .10, .12) * .008; d += w * noise3(x * 9 + 3, y * 24 + ax * 18, z * 13); }
    return max(d, hemAt(z) - more - y);
  }, hemAt = z => hem + (hoodie ? 0 : .012 * z / .17), topAt = (x, y, z) => topRaw(x, y, z, 0), topCut = (x, y, z) => topRaw(x, y, z, .09);
  const seam = (x, y, z) => { const ax = abs(x), t = armT(ax, y); return max(max(limb(slv, t, armQ(ax, y), z), t - slvEnd - .045) - loft(TC, x, y, z) + .012, .02 - t); };          // where the sleeve is sewn on
  // Folded-down hood.
  const collar = hoodie ? (x, y, z) => {
    const zz = z + .035, a = atan2(abs(x), zz), bk = a / PI, R = curveHood(bk, 0), r = curveHood(bk, 1), yc = curveHood(bk, 2), rho = hypot(x, zz), d = hypot(rho - R, (y - yc) * .74) - r;
    const bag = ell(x, y - 2.09, z + .178, .150, .135, .052) + .006 * noise3(x * 16, y * 22, z * 9); return smin(d, bag, .05);
  } : () => 1;
  // Trousers
  const jog = L.bottom === 'joggers', shorts = L.bottom === 'shorts';
  const LC = shorts ? curve([[-.1, .128, 0], [.1, .152, 0], [.3, .149, .004], [.5, .150, .006], [.6, .152, .006]])
    : jog ? curve([[-.1, .132, 0], [.1, .146 * lg, 0], [.3, .134 * lg, .006], [.5, .112 * lg, .008], [.63, .106 * lg, .004], [.8, .102 * lg, -.012], [.98, .092, -.010], [1.07, .088, -.006], [1.105, .068, -.004], [1.2, .064, -.004]])
      : curve([[-.1, .130, 0], [.1, .144 * lg, 0], [.3, .132 * lg, .006], [.5, .112 * lg, .008], [.63, .104 * lg, .004], [.8, .101 * lg, -.012], [1.0, .092, -.012], [1.12, .092, -.010], [1.2, .098, .004]]);
  const legEnd = shorts ? .56 : jog ? 1.155 : 1.20;
  const pantsRaw = (x, y, z, more) => {
    const ax = abs(x), t = legT(ax, y), q = legQ(ax, y) - (shorts ? .036 * step(.05, .30, t) : 0); let l = max(limb(LC, t, q, z + .008), t - legEnd - more), d = max(loft(PC, x, y, z), 1.19 + .1 * (.2 - ax) - y);
    if (abs(l) < .05) { const k = bell(t, .64, .09) * .007 + step(.92, 1.10, t) * (shorts ? 0 : .007) + bell(t, .06, .10) * .005 + .0025; l += k * noise3(x * 8 + 1, y * 30 + z * 10, z * 12 + 2); }
    return max(smin(d, l, .07) + .014 * step(1.31, 1.40, y), y - 1.60);                                               // slimmer where the top covers them
  }, pantsAt = (x, y, z) => pantsRaw(x, y, z, 0), pantsCut = (x, y, z) => pantsRaw(x, y, z, .05);
  const legSkin = curve([[.3, .108 * lg, .004], [.5, .099 * lg, .008], [.6, .092 * lg, .012], [.68, .084 * lg, .004], [.80, .092 * lg, -.018], [.92, .078 * lg, -.016], [1.06, .054, -.008], [1.18, .050, -.004], [1.3, .054, -.004]]);
  const legAt = (x, y, z) => { const ax = abs(x), t = legT(ax, y), q = legQ(ax, y) - (shorts ? .034 * step(.64, .42, t) : 0); return max(limb(legSkin, t, q, z + .006), .34 - t, t - 1.24) - (y < .46 ? .004 : 0) - .002 * step(.46, .44, y); };
  const armAt = (x, y, z) => { const ax = abs(x), t = armT(ax, y), q = armQ(ax, y); return max(limb(skinArm, t, q, z * (1 + .22 * step(.6, .85, t))), .10 - t, t - .90); };
  return { seam, hoodie, long, jog, shorts, hem, slvEnd, legEnd, hemAt, topAt, topCut, pantsCut, collar, pantsAt, legAt, armAt, headAt: headShape(L), bodyArm: (ax, y, z) => limb(skinArm, armT(ax, y), armQ(ax, y), z), bodyTorso: torsoCurve(L, 0) };
}
const curveHood = curve([[0, .106, .029, 2.190], [.25, .118, .033, 2.212], [.5, .138, .042, 2.245], [.75, .142, .052, 2.262], [1, .140, .056, 2.255]]);

/** Head and neck. Local axes: origin between the eyes' height and the ear line, face towards +z. */
function headShape(L) {
  const f = L.fem, jw = L.jaw ?? mix(1, .88, f), nw = L.nose ?? 1, lp = L.lips ?? 1, nk = mix(.066, .053, f) * mix(1, L.bulk, .8);
  return (x, y0, z) => {
    const y = y0 - HEAD_Y, ax = abs(x);
    let d = ell(ax, y - .052, z + .022, .1155, .124, .150);                                                          // skull
    if (y > .13 || z < -.12 && y > -.05) return d;
    d = smin(d, ell(ax, y + .035, z - .028, .092 * mix(1, jw, .5), .115, .090), .05);                              // face
    d = smin(d, caps(ax, y, z, .076 * jw, -.080, .002, .021 * jw, -.136, .087, .027, .021), .060);                    // jaw line
    d = smin(d, len3(ax * mix(.85, 1.1, f), y + .1405, z - .0915) - .0205, .045);                                                     // chin
    d = smin(d, len3(ax - .063, y + .030, z - .066) - .029, .045);                                                   // cheekbones
    d = smin(d, caps(ax, y, z, .012, .026, .112, .066, .032, .090, .0165, .013), .024);                              // brow
    d = smax(d, -(len3(ax - .049, (y - .001) * 1.25, z - .134) - .0235), .024);                                      // eye sockets
    const ex = ax - .0485, ez = z - .0895, ball = len3(ex, y, ez), u = ex / .0245, k = 1 - u * u;                    // eyelids over the eyeball, then the opening
    d = smin(d, ball - .0232, .010); if (ball < .04 && ez > 0) d = smax(d, -max(y - .0080 * k - .0008 * u, -.0056 * k - y, .012 - ez), .003);
    if (z > .04) d = smin(d, ell(ax, y + .095, z - .072, .037, .040, .041), .045);                                   // mouth area
    if (z > .07) {
      d = smin(d, caps(ax, y, z, 0, .016, .1135, 0, -.050, .1385, .0092, .0118 * nw), .016);                         // nose
      d = smin(d, len3(ax, y + .0565, z - .1395) - .0145 * nw, .010); d = smin(d, len3(ax - .0165 * nw, y + .0630, z - .1235) - .0100 * nw, .010);
      d = smax(d, -(len3(ax - .0085 * nw, (y + .0735) * 1.1, z - .1325) - .0055), .005);
      const m = y + .0965 - .9 * ax * ax; d = smin(d, caps(ax, y, z, .0045, -.0885, .1195, .0300, -.0948, .1010, .0083 * lp, .0036), .007); d = smin(d, caps(ax, y, z, 0, -.1065, .1185, .0215, -.1022, .1060, .0104 * lp, .0046), .007);
      if (ax < .040) d = smax(d, -(hypot(m, (z - .1310 + 20 * ax * ax) * .8, max(0, ax - .027) * 1.5) - .0044), .004);                                      // the line between the lips
    }
    if (y < -.04) { const n = caps(ax, y, z * .96, 0, -.40, -.062, 0, -.08, -.028, nk * 1.10, nk), s = caps(ax, y, z, .012, -.285, .028, .062, -.07, -.028, .013, .012); d = smin(d, smin(n, s, .030), .035); d = smax(d, -.345 - y, .01); }
    return d;
  };
}

// Ear: a tilted shell with a rolled rim and a hollow. x outwards.
const earAt = (x, y0, z0) => { const y = y0 - HEAD_Y + .006, z = z0 + .020 + .16 * y, X = x - .1185 + .24 * (z0 + .010); let e = ell(X, y, z, .0115, .0345 - .1 * max(0, -y), .0210); const h = hypot(y * .60, z - .001) - .0110; e = smax(e, -max(-X + .0015, h * .8), .005); e = smin(e, ell(X - .001, y + .004, z - .014, .008, .009, .006), .005); return smin(e, ell(X + .012, y, z - .004, .012, .028, .013), .008); };

// Hand in arm space: t along the arm from the wrist, u away from the body (back of the hand), z forward (thumb side).
const handAt = (t, u, z) => {
  let d = caps(t, u, z, -.05, 0, 0, .03, 0, 0, .036, .034); { const x = abs(t - .078) - .048, y = abs(u + .002) - .004, w = abs(z) - .040; d = smin(d, len3(max(x, 0), max(y, 0), max(w, 0)) + min(max(x, y, w), 0) - .0165, .03); }
  for (let i = 0; i < 4; i++) { const w = .0465 - i * .0305, l = [.93, 1.04, 1, .82][i], r = i === 3 ? .0118 : .0135, c = .010 * i; d = min(d, smin(caps(t, u, z, .128, .001, w * .92, .128 + .055 * l, -.022 - c, w * .95, r + .001, r), caps(t, u, z, .128 + .055 * l, -.022 - c, w * .95, .128 + .072 * l, -.075 - c * .5, w * .88, r, r * .80), .010)); }
  const th = smin(caps(t, u, z, .02, -.010, .028, .078, -.026, .066, .021, .0165), caps(t, u, z, .078, -.026, .066, .128, -.044, .062, .0160, .0120), .010); return smin(d, th, .016);
};
// Trainer: x across (mirrored for the other foot), y up from the ground, z towards the toes; the ankle is at z = 0.
const shoeTop = curve([[-.13, .205], [-.10, .222], [-.05, .205], [.02, .200], [.08, .186], [.15, .150], [.22, .118], [.29, .098], [.34, .080]]);
const foot2 = (x, z) => { const h = clamp((z + .045) / .19, 0, 1); let d = hypot(x - .006 * h, z + .045 - .19 * h) - mix(.062, .078, h); return smin(d, hypot(x + .008, z - .245) - .073, .06); };
const shoeAt = (x, y, z) => {
  const f = foot2(x, z), rise = .030 * step(.16, .34, z) + .008 * step(-.04, -.12, z); let s = smax(f - .010 + .10 * max(0, .03 - y), max(y - .058 - rise * .8, rise - y), .012);
  const u = smax(f + .004 + .34 * max(0, y - .07) + .22 * max(0, y - .15), y - shoeTop(z), .035); s = smin(s, max(u, .03 - y), .006);
  const o = ell(x, y - .235, z + .020, .046, .055, .070); return smax(s, -o, .012);
};

// ---------- skin weights: a function of position only, so layers of clothing move together ----------
const lipLine = (x, Y) => Y + .0965 - .9 * x * x;                                                                      // 0 where the lips meet
/** Shares of the skin of the face. lower: on the lip line itself, this point belongs to the lower lip. */
function mimic(w, x, Y, z, lower, h) {
  const ax = abs(x), s = x < 0 ? 1 : 0, m = lipLine(x, Y); let j = 0, r = h;
  if (lower || m < -1e-4) j = mix(clamp(1 - ax * ax / .00092, 0, 1) ** .6, step(.088, .046, ax), step(0, .034, -m)) * step(.01, .07, z) * step(-.215, -.150, Y);
  const c = .85 * bell(ax, .031, .0135) * bell(Y, -.0955, .014) * step(.06, .09, z), k = .34 * bell(ax, .056, .022) * bell(Y, -.052, .022) * step(.02, .06, z), b = .95 * bell(ax, .046, .032) * bell(Y, .041, .0165) * step(.04, .08, z);
  const l = min(1, c + k) * r; w[Lip + s] += l; r -= l; const q = b * r; w[Brow + s] += q; r -= q; w[Jaw] += j * r; r -= j * r; w[Head] = r;
}
const wBuf = new Float64Array(BONES.length);
function weigh(G, x, y, z, kind) {
  const w = wBuf.fill(0), ax = abs(x), s = x < 0 ? -1 : 1, A = arm(s), B = leg(s);
  if (kind === 'head' || kind === 'lower' || kind === 'neck') { const h = step(2.27, 2.40, y - .25 * z), n = step(2.17, 2.27, y); w[Head] = h; w[Neck] = (1 - h) * n; w[Chest] = (1 - h) * (1 - n); if (z > 0) mimic(w, x, y - HEAD_Y, z, kind === 'lower', h); return w; }
  if (kind === 'eye' || kind === 'lid') { w[(kind === 'eye' ? Eye : Lid) + (s > 0 ? 0 : 1)] = 1; return w; }
  if (kind === 'hair') { w[Head] = 1; return w; }
  if (kind === 'tail') { const k = step(.0, .14, len3(x, y - 2.58, z + .16)); w[Tail] = k; w[Head] = 1 - k; return w; }
  if (kind === 'shoe') { w[B + 2] = 1; return w; }
  const lower = (part) => { const t = legT(ax, y), k = step(J.thigh - .085, J.thigh + .085, t), f = kind === 'legskin' ? step(1.17, 1.24, t) : step(1.16, 1.26, t) * .55; w[B] += part * (1 - k); w[B + 1] += part * k * (1 - f); w[B + 2] += part * k * f; };
  if (kind === 'legskin') { lower(1); return w; }
  if (kind === 'arm' || kind === 'hand') { const t = armT(ax, y), e = step(J.upper - .07, J.upper + .07, t), h = kind === 'hand' ? step(J.upper + J.fore - .04, J.upper + J.fore + .03, t) : step(J.upper + J.fore - .05, J.upper + J.fore + .05, t); w[A + 1] = 1 - e; w[A + 2] = e * (1 - h); w[A + 3] = e * h; return w; }
  let a = 0;
  if (ax > .1 && (y > 1.62 || ax > .42)) { const dT = loft(G.bodyTorso, x, y, z), dA = G.bodyArm(ax, y, z); a = step(-.075, .085, dT - dA); }
  if (a > 0) { const t = armT(ax, y), e = step(J.upper - .075, J.upper + .075, t); w[A + 1] = a * (1 - e); w[A + 2] = a * e; }
  const r = 1 - a, th = step(1.50, 1.22, y + .10 * z) * mix(.45, 1, step(0, .10, ax) * .5 + step(1.24, 1.12, y) * .5), b0 = r * th, b1 = r - b0;
  if (b0 > 0) { const c = step(-.035, .035, x), o = leg(-s), m = s > 0 ? c : 1 - c; lower(b0 * m); w[o] += b0 * (1 - m); }
  const sp = step(1.46, 1.68, y), ch = step(1.68, 1.94, y), cl = step(.10, .26, ax) * step(1.92, 2.12, y) * .8; w[Hips] += b1 * (1 - sp); w[Spine] += b1 * sp * (1 - ch); w[Chest] += b1 * ch * (1 - cl); w[A] += b1 * ch * cl;
  return w;
}

// ---------- assembling one person ----------
const CAP = 30000, BUF = { part: new Uint16Array(CAP), pos: new Float32Array(CAP * 3), nor: new Int8Array(CAP * 3), uv: new Float32Array(CAP * 2), col: new Float32Array(CAP * 3), aux: new Float32Array(CAP * 2), si: new Uint8Array(CAP * 4), sw: new Float32Array(CAP * 4) }, ITEM = { part: 1, pos: 3, nor: 3, uv: 2, col: 3, aux: 2, si: 4, sw: 4 };   // shared scratch space
class Builder {
  constructor(G) { this.G = G; this.idx = []; this.n = [0, 0, 0]; this.c = 0; this.parts = 0; this.part = 0; }
  /** Darkens creases, armpits and the inside of the legs. */
  occ(x, y, z, n) { let o = 0; for (const [h, k] of [[.035, .30], [.09, .34], [.18, .30]]) o += k * clamp(1 - this.G.solid(x + n[0] * h, y + n[1] * h, z + n[2] * h) / h, 0, 1.4); return 1 - .80 * clamp(o, 0, 1); }
  vert(x, y, z, n, u, v, layer, c, k, glow, kind, ao = 1) {
    const i = this.c++, a = i * 3, b2 = i * 2, d = i * 4, { part, pos, nor, uv, col, aux, si, sw } = BUF; k *= ao; part[i] = this.part;
    pos[a] = x; pos[a + 1] = y; pos[a + 2] = z; nor[a] = Math.round(n[0] * 127); nor[a + 1] = Math.round(n[1] * 127); nor[a + 2] = Math.round(n[2] * 127); uv[b2] = u; uv[b2 + 1] = v; col[a] = c[0] * k; col[a + 1] = c[1] * k; col[a + 2] = c[2] * k; aux[b2] = layer; aux[b2 + 1] = glow;
    const w = weigh(this.G, x, y, z, kind); si.fill(0, d, d + 4); sw.fill(0, d, d + 4);
    for (let b = 0; b < w.length; b++) if (w[b] > sw[d + 3]) { let j = d + 3; while (j > d && w[b] > sw[j - 1]) { sw[j] = sw[j - 1]; si[j] = si[j - 1]; j--; } sw[j] = w[b]; si[j] = b; }
    const s = sw[d] + sw[d + 1] + sw[d + 2] + sw[d + 3]; for (let j = 0; j < 4; j++) sw[d + j] /= s; return i;
  }
  /** Runs make() once ever, then copies its vertices for each person and only recolours them. colours() lists the palette in a fixed order. */
  stamp(key, colours, make) {
    let S = once[key]; const c0 = this.c, t0 = this.idx.length;
    if (!S) { const M = colours.map((_, i) => [i + 1, 1, 0]); make(M); S = once[key] = { n: this.c - c0, idx: this.idx.slice(t0).map(v => v - c0) }; for (const k in ITEM) S[k] = BUF[k].slice(c0 * ITEM[k], this.c * ITEM[k]); this.c = c0; this.idx.length = t0; }
    for (const k in ITEM) BUF[k].set(S[k], c0 * ITEM[k]); this.c += S.n; for (const v of S.idx) this.idx.push(v + c0);
    for (let i = 0; i < S.n; i++) { const k = S.col[i * 3 + 1], c = colours[Math.round(S.col[i * 3] / k) - 1]; for (let j = 0; j < 3; j++) BUF.col[(c0 + i) * 3 + j] = c[j] * k; }
  }
  /** Adds a cut mesh. paint(region, x, y, z, n) returns { u, v, layer, c, k, glow, kind }; hide(x, y, z) removes what clothing covers. */
  add(m, f, paint, { hide = null, eps = .006, map = null, ao = true, tuck = null } = {}) {
    const n = m.p.length / 3, N = new Float32Array(n * 3), AO = new Float32Array(n), cut = new Uint8Array(n), fixed = new Uint8Array(n), g = this.n, P = new Float32Array(m.p); if (tuck) m.t.forEach((v, i) => { if (m.r[i / 3 | 0] !== 'tuck') fixed[v] = 1; });
    for (let i = 0; i < n; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; grad(f, x, y, z, g, eps); if (map) { [x, y, z] = map(x, y, z); const q = map(g[0], g[1], g[2], true); g[0] = q[0]; g[1] = q[1]; g[2] = q[2]; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; }
      if (tuck) { const d = tuck(x, y, z); if (fixed[i]) fixed[i] = d > .012 ? 2 : 1; else if (d > .004) { const s = min(d * 1.3, .022); const sl = tuck(x, y, z, true) ? 1.6 * d : 0; x -= g[0] * s + sign(x) * sl * sA; y += (sl ? sl * cA : d * 1.6) - g[1] * s; z -= g[2] * s; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; g[0] = -g[0]; g[1] = -g[1]; g[2] = -g[2]; } }                 // past the hem: fold back inside, which gives a clean edge with thickness
      N[i * 3] = g[0]; N[i * 3 + 1] = g[1]; N[i * 3 + 2] = g[2]; cut[i] = hide && hide(x, y, z) ? 1 : 0; AO[i] = ao && !cut[i] ? this.occ(x, y, z, g) : 1;
    }
    const own = (this.parts += 2) * 64, nn = [0, 0, 0], rid = new Map(), made = new Map(), Q = [], V = [0, 0, 0], q3 = [null, null, null];
    for (let i = 0; i < m.t.length; i += 3) {
      const r = m.r[i / 3], a = m.t[i], b = m.t[i + 1], c = m.t[i + 2]; if (cut[a] && cut[b] && cut[c] || r === 'tuck' && max(fixed[a], fixed[b], fixed[c]) > 1) continue;                  // hidden, or a scrap that cannot be tucked
      let ri = rid.get(r); if (ri === undefined) rid.set(r, ri = rid.size); const base = ri * n;
      for (let j = 0; j < 3; j++) { const v = m.t[i + j]; q3[j] = Q[base + v]; if (!q3[j]) { nn[0] = N[v * 3]; nn[1] = N[v * 3 + 1]; nn[2] = N[v * 3 + 2]; q3[j] = Q[base + v] = paint(r, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], nn); } }
      if (q3[0].drop && q3[1].drop && q3[2].drop) continue;
      const wrap = max(q3[0].u, q3[1].u, q3[2].u) - min(q3[0].u, q3[1].u, q3[2].u) > .5;                               // the texture seam: repeat instead of running backwards
      for (let j = 0; j < 3; j++) { const v = m.t[i + j], q = q3[j], up = wrap && q.u < .5, key = (base + v) * 2 + (up ? 1 : 0); let id = made.get(key); if (id === undefined) { nn[0] = N[v * 3]; nn[1] = N[v * 3 + 1]; nn[2] = N[v * 3 + 2]; this.part = own - (r === 'tuck' ? 64 : 0) + min(ri, 15) * 4 + (up ? 2 : 0) + (q.u > .5 ? 1 : 0); id = this.vert(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], nn, q.u + (up ? 1 : 0), q.v, q.layer, q.c, q.k ?? 1, q.glow ?? 0, q.kind, AO[v]); made.set(key, id); } V[j] = id; }
      const A = a * 3, D = b * 3, E = c * 3, ux = P[D] - P[A], uy = P[D + 1] - P[A + 1], uz = P[D + 2] - P[A + 2], vx = P[E] - P[A], vy = P[E + 1] - P[A + 1], vz = P[E + 2] - P[A + 2];
      const face = (uy * vz - uz * vy) * (N[A] + N[D] + N[E]) + (uz * vx - ux * vz) * (N[A + 1] + N[D + 1] + N[E + 1]) + (ux * vy - uy * vx) * (N[A + 2] + N[D + 2] + N[E + 2]); if (face >= 0) this.idx.push(V[0], V[1], V[2]); else this.idx.push(V[0], V[2], V[1]);
    }
  }
  /** A tapered tube along points: hair locks, laces, cords. w = half width, h = half thickness, up(p) = outward direction. */
  tube(pts, w, h, up, sides, look) {
    this.part = this.parts * 64 + 63;
    const S = pts.length, ring = [], loop = len3(pts[0][0] - pts[S - 1][0], pts[0][1] - pts[S - 1][1], pts[0][2] - pts[S - 1][2]) < 1e-6; let t = [0, 0, 0];
    for (let i = 0; i < S; i++) {
      const a = pts[i ? i - 1 : loop ? S - 2 : 0], b = pts[i < S - 1 ? i + 1 : loop ? 1 : i], p = pts[i], l = len3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
      let o = up(p); const q = o[0] * t[0] + o[1] * t[1] + o[2] * t[2]; o = [o[0] - t[0] * q, o[1] - t[1] * q, o[2] - t[2] * q]; const m = len3(...o) || 1; o = [o[0] / m, o[1] / m, o[2] / m];
      const e = [t[1] * o[2] - t[2] * o[1], t[2] * o[0] - t[0] * o[2], t[0] * o[1] - t[1] * o[0]], k = i / (S - 1), W = w(k), H2 = h(k), row = [];
      for (let j = 0; j <= sides; j++) { const A = j / sides * 2 * PI, c = cos(A), s = sin(A), n = [e[0] * c * H2 + o[0] * s * W, e[1] * c * H2 + o[1] * s * W, e[2] * c * H2 + o[2] * s * W], nl = len3(...n) || 1, q = look(k, j / sides, s); row.push(this.vert(p[0] + e[0] * c * W + o[0] * s * H2, p[1] + e[1] * c * W + o[1] * s * H2, p[2] + e[2] * c * W + o[2] * s * H2, [n[0] / nl, n[1] / nl, n[2] / nl], q.u, q.v, q.layer, q.c, q.k ?? 1, q.glow ?? 0, q.kind)); }
      ring.push(row);
    }
    for (let i = 0; i < S - 1; i++) for (let j = 0; j < sides; j++) { const a = ring[i][j], b = ring[i][j + 1], c = ring[i + 1][j], d = ring[i + 1][j + 1]; this.idx.push(a, c, b, b, c, d); }
  }
  geometry() {
    const names = { pos: 'position', nor: 'normal', uv: 'uv', col: 'color', aux: 'aux', si: 'skinIndex', sw: 'skinWeight' };
    const make = (src, n, idx) => { const g = new THREE.BufferGeometry(); for (const k in names) g.setAttribute(names[k], new THREE.BufferAttribute(src[k].slice(0, n * ITEM[k]), ITEM[k], k === 'nor')); g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.35, 0), 2.6); return g; };
    const near = make(BUF, this.c, this.idx); near.userData.far = this.far(make); return near;
  }
  /** The same person with about a quarter of the triangles, for the game cameras: points in one small cell become one point. */
  far(make) {
    const [n, last] = this.whole, cells = new Map(), groups = new Map(), of = new Int32Array(n), at = [], out = Object.fromEntries(Object.entries(ITEM).map(([k, s]) => [k, []])), { part, pos, nor, uv, col, aux, si, sw } = BUF; let G = 0;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], s = y > 2.28 ? .024 : y < .46 ? .036 : abs(x) > .42 && y < 1.62 ? .030 : abs(x) > .33 && y > 1.5 ? .040 : .054, p = part[i];
      const cell = ((Math.floor(x / s) + 256) + 512 * ((Math.floor(y / s) + 8) + 512 * (Math.floor(z / s) + 256))) * 64 + (p >> 6); let c = cells.get(cell); if (!c) cells.set(cell, c = { n: 0, x: 0, y: 0, z: 0, i, id: cells.size }); c.n++; c.x += x; c.y += y; c.z += z;
      const key = c.id * 64 + (p & 63); let g = groups.get(key); if (g === undefined) { groups.set(key, g = G++); at.push({ c, i, n: 0, v: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }); } of[i] = g; const a = at[g], v = a.v; a.n++;
      for (let j = 0; j < 3; j++) { v[j] += nor[i * 3 + j]; v[3 + j] += col[i * 3 + j]; } v[6] += uv[i * 2]; v[7] += uv[i * 2 + 1]; v[8] = aux[i * 2]; v[9] += aux[i * 2 + 1];
    }
    for (const { c, i, n, v } of at) { let l = len3(v[0], v[1], v[2]); if (l < 30 * n) { for (let j = 0; j < 3; j++) v[j] = nor[i * 3 + j]; l = len3(v[0], v[1], v[2]); }                // opposite sides cancel out: keep one of them
       out.pos.push(c.x / c.n, c.y / c.n, c.z / c.n); for (let j = 0; j < 3; j++) { out.nor.push(Math.round(v[j] / l * 127)); out.col.push(v[3 + j] / n); } out.uv.push(v[6] / n, v[7] / n); out.aux.push(v[8], v[9] / n); for (let j = 0; j < 4; j++) { out.si.push(si[c.i * 4 + j]); out.sw.push(sw[c.i * 4 + j]); } }
    const idx = [], I = this.idx, cell = g => at[g].c; for (let i = 0; i < last; i += 3) { const a = of[I[i]], b = of[I[i + 1]], c = of[I[i + 2]]; if (cell(a) !== cell(b) && cell(b) !== cell(c) && cell(a) !== cell(c)) idx.push(a, b, c); }
    return make(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, new BUF[k].constructor(v)])), G, idx);
  }
}
const mesh = (f, X, Y, Z) => { const m = polygonise(f, X, Y, Z); m.r = new Array(m.t.length / 3).fill('main'); return m; };
const flipX = m => ({ p: m.p.map((v, i) => i % 3 ? v : -v), t: m.t.slice(), r: m.r.slice() });
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, tint = (c, r, g, b) => [c[0] * r, c[1] * g, c[2] * b], blend = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const once = {}; const cached = (k, f) => once[k] ||= f();                                                            // hands and shoes are the same shape for everyone
const faceU = t => { const s = abs(t) / PI, g = 1.9 * s / (1 + .9 * s); return .5 + .5 * g * sign(t); };

export function buildPerson(L) {
  const G = shapes(L), B = new Builder(G), C = Object.fromEntries(Object.entries(L.c).map(([k, v]) => [k, lin(v)])), rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(L.seed);
  G.solid = (x, y, z) => { let d = min(G.topAt(x, y, z), G.pantsAt(x, y, z)); if (y > 2.1) d = min(d, G.headAt(x, y, z), G.collar(x, y, z)); return d; };
  const at = (x, z) => atan2(x, z) / (2 * PI) + .5;

  // Top
  const topPaint = (r, x, y, z, n) => {
    const ax = abs(x), s = x < 0 ? -1 : 1, t = armT(ax, y); if (r === 'tuck') return { u: .3, v: .9, layer: T.plain, c: C.rib, k: .10, kind: 'top' };
    if (r === 'main' || r === 'back') return { u: at(x, z + .01), v: clamp((y - 1.27) / 1.08, .002, .998), layer: G.hoodie ? T.hoodie : T.tee, c: r === 'back' ? C.accent : C.top, glow: r === 'back' ? .30 : 0, kind: 'top' };
    if (r === 'chest') return { u: x * 2.5 + .5, v: z * 1.2 + .5, layer: T.skin, c: C.skin, k: .92, kind: 'neck' };
    if (r === 'hem') return { u: at(x, z) * 5, v: y * 2, layer: T.rib, c: C.rib, kind: 'top' };
    const u = atan2(armQ(ax, y), z) / (2 * PI) + .5; if (r === 'cuff') return { u, v: t * 2, layer: T.rib, c: C.rib, kind: 'top' };
    return { u, v: clamp(t / .86, 0, 1) * .93 + .02, layer: T.sleeve, c: r === 'stripe' ? C.accent : C.sleeve, glow: r === 'stripe' ? .30 : 0, kind: 'top' };
  };
  const top = mesh(G.topCut, range(-.93, .93, .055), range(G.hem - .12, 2.40, .057), range(-.36, .36, .053));
  const seam = G.seam;
  split(top, 'sleeve', seam);
  if (L.stripe === 'sleeve') band(top, 'stripe', (x, y, z) => z + .004, .017, (x, y, z) => max(seam(x, y, z) + .02, armT(abs(x), y) - (G.long ? .775 : .22), -armQ(abs(x), y)));
  if (L.stripe === 'band') band(top, 'stripe', (x, y) => armT(abs(x), y) - (G.long ? .25 : .225), .016, seam);
  if (L.back) { split(top, null, x => abs(x) - .16, (x, y, z) => max(z, abs(y - (G.hoodie ? 1.90 : 2.00)) - .06)); band(top, 'back', (x, y) => y - (G.hoodie ? 1.90 : 2.00), .019, (x, y, z) => max(z, abs(x) - .1601)); }
  // Height of the neckline around the neck: rests on the shoulders, evened out between front and back.
  const rest = a => { const x = sin(a) * .1085, z = -.028 + cos(a) * .1035; let lo = 2.12, hi = 2.36; for (let j = 0; j < 14; j++) { const y = (lo + hi) / 2; if (G.topAt(x, y, z) < 0) lo = y; else hi = y; } return lo + .003; }, ring = Array.from({ length: 22 }, (_, i) => rest(i / 11 * PI));
  const even = ring.map((v, i) => { let m = 0; for (let j = -3; j <= 3; j++) m += ring[(i + j + 22) % 22] / 7; return max(m, v - .006); }), collarY = a => { const u = (a / PI * 11 + 44) % 22, i = u | 0; return mix(even[i], even[(i + 1) % 22], u - i); };
  split(top, 'chest', (x, y, z) => max(hypot(x, z + .028) - .106, (G.hoodie ? 2.12 : collarY(atan2(x, z + .028)) - .004) - y));
  if (G.hoodie) { split(top, 'cuff', (x, y) => max(.785 - armT(abs(x), y), -.15 - armQ(abs(x), y))); split(top, 'hem', (x, y) => max(y - 1.405, abs(x) - .36)); }
  const past = (x, y, z, sleeve) => { const a = G.hemAt(z) - y, b = G.seam(x, y, z) < 0 ? armT(abs(x), y) - G.slvEnd : -1; return sleeve ? b > a : max(a, b); }; split(top, 'tuck', (x, y, z) => -past(x, y, z));
  B.add(top, G.topCut, topPaint, { hide: (x, y, z) => y > 2.26 && hypot(x, z + .035) < .07, tuck: past });
  if (!G.hoodie) { // ribbed collar, resting on the shoulders
    const p = [];
    for (let i = 0; i <= 22; i++) { const a = i / 22 * 2 * PI; p.push([sin(a) * .1085, collarY(a), -.028 + cos(a) * .1035]); } p[22] = p[0];
    B.tube(p, () => .0215, () => .0105, q => [q[0], .075, q[2] + .028], 7, (k, j) => ({ u: k * 6, v: j * .3, layer: T.rib, c: C.rib, k: j > .4 && j < .95 ? .75 : 1, kind: 'top' })); }
  const col = G.hoodie && mesh(G.collar, range(-.24, .24, .032), range(1.92, 2.36, .029), range(-.30, .18, .032));
  if (G.hoodie) split(col, 'lining', (x, y, z) => { const zz = z + .035, bk = atan2(abs(x), zz) / PI; return max(hypot(x, zz) - curveHood(bk, 0) + .002, curveHood(bk, 2) - .05 - y); });
  if (G.hoodie) B.add(col, G.collar, (r, x, y, z) => ({ u: at(x, z + .035), v: .5 + y * .2, layer: T.sleeve, c: r === 'lining' ? C.lining : C.top, glow: r === 'lining' ? .08 : 0, kind: 'top' }), { hide: (x, y, z) => G.topAt(x, y, z) < -.012 });
  if (G.hoodie) for (const s of [1, -1]) { const p = []; for (let i = 0; i < 7; i++) { const k = i / 6, y = 2.150 - k * .21, x = s * (.040 + .012 * k); let z = .30; for (let j = 0; j < 14; j++) z -= max(.0, min(G.topAt(x, y, z), G.collar(x, y, z)) - .004) * .8; p.push([x, y, z]); } B.tube(p, k => k > .9 ? .0075 : .0052, k => k > .9 ? .0075 : .0052, () => [0, 0, 1], 5, () => ({ u: .3, v: .6, layer: T.plain, c: C.cord, kind: 'top' })); }

  // Trousers
  const pLayer = L.bottom === 'jeans' ? T.denim : T.jogger, pants = mesh(G.pantsCut, range(-.41, .41, .051), range(J.hipY - G.legEnd - .10, 1.63, .061), range(-.29, .29, .050));
  split(pants, 'other', x => x); if (L.pantStripe) band(pants, 'pstripe', (x, y, z) => z + .008, .013, (x, y) => max(-legQ(abs(x), y), y - 1.5));
  if (G.jog) split(pants, 'pcuff', (x, y) => 1.083 - legT(abs(x), y));
  const over = (x, y, z, sleeve) => !sleeve && legT(abs(x), y) - G.legEnd; split(pants, 'tuck', (x, y) => -over(x, y));
  B.add(pants, G.pantsCut, (r, x, y, z, n) => {
    const ax = abs(x), q = legQ(ax, y), u = atan2(q, z + .008) / (2 * PI) + .5, v = (1.45 - y) / 1.31;
    if (r === 'tuck') return { u: .3, v: .9, layer: T.plain, c: C.pants, k: .08, kind: 'pants' }; if (r === 'pcuff') return { u, v: y * 2, layer: T.rib, c: C.pants, k: .95, kind: 'pants' };
    return { u, v: clamp(v, -.1, .995), layer: pLayer, c: r === 'pstripe' ? C.accent : C.pants, glow: r === 'pstripe' ? .3 : 0, kind: 'pants' };
  }, { hide: (x, y, z) => y > G.hem + .06, tuck: over });
  if (G.shorts) {
    const m = mesh(G.legAt, range(.02, .34, .040), range(.10, 1.10, .055), range(-.19, .17, .040)); split(m, 'sock', (x, y) => y - .45); band(m, 'band', (x, y) => y - .415, .011);
    for (const M of [m, flipX(m)]) B.add(M, G.legAt, (r, x, y, z) => r === 'main' ? { u: at((x - sign(x) * .16) * 1, z) * 2, v: y, layer: T.skin, c: C.skin, k: 1 - .10 * bell(y, .78, .05) * (z > 0 ? 1 : 0), kind: 'legskin' } : { u: at(x - sign(x) * .165, z) * 2, v: y * 2, layer: T.rib, c: r === 'band' ? C.accent : C.sock, kind: 'legskin' }, { hide: (x, y, z) => G.pantsAt(x, y, z) < (legT(abs(x), y) < G.legEnd - .06 ? .03 : -.02) || y < .15 });
  }

  if (!G.shorts) for (const s of [1, -1]) { const x = s * (J.hipX + (J.hipY - J.ankle) * sL / cL), p = [[x, .12, -.012], [x, .20, -.012], [x, .32, -.016]]; B.tube(p, () => .052, () => .054, () => [0, 0, 1], 9, (k, j) => ({ u: j * 2, v: k * .4, layer: T.rib, c: C.sock, k: 1 - .5 * k, kind: 'legskin' })); }

  // Bare arms, hands
  if (!G.long) {
    const m = mesh(G.armAt, range(.28, .92, .038), range(1.42, 2.16, .038), range(-.11, .11, .034)); if (L.wrist) band(m, 'wband', (x, y) => armT(abs(x), y) - .80, .025);
    for (const M of [m, flipX(m)]) B.add(M, G.armAt, (r, x, y, z) => { const t = armT(abs(x), y), u = atan2(armQ(abs(x), y), z) / (2 * PI) + .5; return r === 'wband' ? { u, v: t * 2, layer: T.rib, c: C.accent, glow: .4, kind: 'arm' } : { u, v: t * 1.2, layer: T.skin, c: tint(C.skin, 1, 1 - .05 * bell(t, .455, .05), 1 - .07 * bell(t, .455, .05)), k: 1.04, kind: 'arm' }; }, { hide: (x, y, z) => G.topAt(x, y, z) < -.02 });
  }
  const hand = cached('hand', () => mesh(handAt, range(-.03, .25, .025), range(-.135, .045, .0185), range(-.085, .105, .0175))), W = J.upper + J.fore, hs = mix(1.04, .92, L.fem) * mix(1, L.bulk, .4);
  for (const s of [1, -1]) B.add({ p: hand.p.slice(), t: hand.t, r: hand.r }, handAt, (r, x, y, z) => { const t = armT(abs(x), y) - W, q = armQ(abs(x), y), tip = step(.16, .20, t) * step(-.03, -.06, q); return { u: z * 2.5 + .5, v: t * 2 + q * 2.2, layer: T.skin, c: blend(tint(C.skin, 1.0, .93, .90), C.palm, step(.005, -.03, q) * .7), k: 1 - .12 * bell(t, .135, .012) + tip * .06, kind: 'hand' }; },
    { eps: .004, map: (t, u, z, dir) => { t *= dir ? 1 : hs; u *= dir ? 1 : hs; const x = t * sA + u * cA, y = -t * cA + u * sA; return dir ? [s * x, y, z] : [s * (J.shX + W * sA + x), J.shY - W * cA + y, z * hs]; } });

  // Shoes: soles, knit upper, coloured heel and side flash, laces
  const shoe = cached('shoe', () => {
    const m = mesh(shoeAt, range(-.13, .13, .035), range(-.03, .26, .030), range(-.19, .40, .042));
    split(m, 'toe', (x, y, z) => max(.262 + .10 * abs(x) - z, .03 - y)); split(m, 'heel', (x, y, z) => max(z + .078, .03 - y, y - .185)); for (const o of [.035, .080]) band(m, 'flash', (x, y, z) => z - o - .55 * (y - .1), .0105, (x, y) => max(.03 - y, y - .165, .03 - abs(x))); split(m, 'inside', (x, y, z) => ell(x, y - .235, z + .020, .048, .056, .072));
    const lift = z => .024 * step(.16, .34, z); split(m, 'mid', (x, y, z) => y - .060 - lift(z)); split(m, 'line', (x, y, z) => y - .046 - lift(z)); split(m, 'mid', (x, y, z) => y - .036 - lift(z)); split(m, 'grip', (x, y, z) => y - .013 - 1.2 * lift(z)); return m;
  }), ankleX = J.hipX + (J.hipY - J.ankle) * sL / cL;
  B.stamp('shoes', [C.sole, C.grip, C.shoe2, C.shoe, C.lace, [.015, .015, .017]], ([sole, grip, shoe2, upper, lace, dark]) => { for (const s of [1, -1]) {
    B.add({ p: shoe.p.slice(), t: shoe.t, r: shoe.r }, shoeAt, (r, x, y, z, n) => {
      const X = s * x - ankleX, plain = (c, v, glow = 0) => ({ u: X * 2, v, layer: T.plain, c, glow, kind: 'shoe' });
      return r === 'mid' ? plain(sole, .55) : r === 'grip' ? plain(grip, .8) : r === 'line' || r === 'heel' || r === 'flash' ? plain(shoe2, .5, .3) : r === 'inside' ? { ...plain(dark, .9), drop: y > .10 && y < .17 } : { u: z * 2, v: r === 'toe' ? .8 : y * 1.7 + X * .8, layer: T.shoe, c: upper, k: r === 'toe' ? .92 : 1, kind: 'shoe' };
    }, { eps: .004, map: (x, y, z, dir) => dir ? [s * x, y, z] : [s * (x + ankleX), y, z], ao: false });
    for (let i = 0; i < 5; i++) { const z0 = .095 + i * .031, p = []; for (let j = 0; j < 5; j++) { const x = (j / 4 - .5) * (.078 - i * .004), z = z0 + (j % 2 ? .006 : 0); let y = .30; for (let k = 0; k < 14; k++) y -= max(0, shoeAt(x, y, z) - .002) * .85; p.push([s * (x + ankleX), y, z]); } B.tube(p, () => .0072, () => .0042, () => [0, 1, 0], 4, () => ({ u: .4, v: .75, layer: T.plain, c: lace, kind: 'shoe' })); }
  } });

  // Head
  const E = HEAD_Y, hx = grid(-.15, .026, -.078, .0112, .078, .028, .15), hy = grid(2.15, .034, E - .112, .0112, E - .014, .0062, E + .016, .0125, E + .045, .030, 2.70), hz = grid(-.21, .038, .055, .0148, .188);
  const H = mesh(G.headAt, hx, hy, hz); split(H, 'lower', (x, y) => lipLine(x, y - HEAD_Y), (x, y, z) => max(abs(x) - .036, .07 - z)); const line = hairline(L), covered = L.hair !== 'none', lipC = blend(tint(C.skin, .86, .52, .50), [.33, .10, .09], .25 + .15 * L.fem);
  B.add(H, G.headAt, (r, x, y, z, n) => {
    const Y = y - HEAD_Y, ax = abs(x), th = atan2(x, z - .004), lip = z > .08 ? step(.0325, .025, ax) * step(.0165 - .30 * ax, .0125 - .30 * ax, abs(Y + .0972 - .5 * ax * ax)) : 0, warm = z > .02 ? bell(ax, .062, .030) * bell(Y, -.045, .035) * .5 + bell(ax, 0, .022) * bell(Y, -.057, .018) * .5 : ax > .118 ? .45 : 0;
    let c = tint(C.skin, 1 + .04 * warm, 1 - .13 * warm, 1 - .15 * warm); if (!L.fem && L.beard) c = tint(c, ...[.80, .84, .88].map(v => mix(1, v, L.beard * step(-.055, -.085, Y) * step(-.20, -.15, Y) * step(-.03, .02, z)))); c = blend(c, lipC, lip * .8);
    const sock = z > .06 ? bell(ax, .049, .026) * bell(Y, .004, .022) * .16 : 0, h = covered && (ax < .117 || Y > .045) ? step(-.022, .012, Y - line(abs(atan2(x, z + .022)))) : 0;
    return { u: faceU(th), v: clamp((Y + .33) / .55, .001, .999), layer: T.head, c: blend(c, C.hair, h * .9), k: 1 - sock, kind: r === 'lower' ? 'lower' : 'head' };
  }, { eps: .0035, hide: (x, y, z) => { const Y = y - HEAD_Y; return covered && Y > line(abs(atan2(x, z + .022))) + .045 || y < 2.30 && G.topAt(x, y, z) < -.03; } });
  B.stamp('ears', [tint(C.skin, 1.02, .93, .92)], ([skin]) => { const m = mesh(earAt, range(.086, .154, .0115), range(HEAD_Y - .065, HEAD_Y + .052, .0125), range(-.068, .026, .0112)); for (const M of [m, flipX(m)]) B.add(M, (x, y, z) => earAt(abs(x), y, z), (r, x, y, z) => ({ u: z * 2 + .5, v: y, layer: T.skin, c: skin, k: 1 - .55 * step(.014, .003, hypot((y - HEAD_Y + .006) * .6, z + .019)), kind: 'hair' }), { eps: .003, ao: false }); });
  eyes(B, C); hairdo(B, L, C, G, line, rnd); B.whole = [B.c, B.idx.length]; lids(B, C); mouth(B, C, G, lipC);     // the far copy does without the last two
  return B.geometry();
}

/** Height of the hairline above the eyes for an angle from the nose (0) to the back of the head (PI). */
const hairline = L => { const f = L.front ?? .100, k = curve([[0, f], [.45, f - .002], [.85, f - .022], [1.10, f - .055], [1.22, .012], [1.33, .0], [1.45, .038], [1.75, .042], [1.95, .0], [2.25, -.065], [2.7, L.nape ?? -.100], [PI, L.nape ?? -.105]]); return a => k(a); };

/** Upper eyelids: parts of a ball just inside the sculpted lids. Drawn shut, face.js turns them up out of sight. */
function lids(B, C) {
  const R = .0225, nx = 12, rows = [-.42, -.27, -.215, -.02, .22, .46, .70]; B.parts++; B.part = B.parts * 64 + 63;
  for (const s of [1, -1]) { let last = null; for (const [j, v] of rows.entries()) { const row = []; for (let i = 0; i <= nx; i++) { const u = (i / nx - .5) * 2.75, n = [sin(u) * cos(v), sin(v), cos(u) * cos(v)], lash = j < 2; row.push(B.vert(s * .0485 + n[0] * R, HEAD_Y + n[1] * R, .0895 + n[2] * R, n, .3, .5, T.plain, lash ? tint(C.skin, .10, .08, .08) : tint(C.skin, 1, .92, .90), lash ? 1 : mix(.73, .56, step(.10, .42, v)) * (1 - .22 * step(.7, 1.3, abs(u))), 0, 'lid')); }
    if (last) for (let i = 0; i < nx; i++) B.idx.push(last[i], last[i + 1], row[i], last[i + 1], row[i + 1], row[i]); last = row; } }
}
/** The inside of the mouth: a pocket from the edge of the upper lip to the edge of the lower one, folded flat while the mouth is shut, and the upper teeth. */
function mouth(B, C, G, lipC) {
  B.parts++; B.part = B.parts * 64 + 63; const nx = 12, X = .0295, onLip = x => { let z = .15; for (let i = 0; i < 24; i++) z -= G.headAt(x, HEAD_Y - .0965 + .9 * x * x, z) * .7; return z; }, dark = [.030, .008, .008], inner = tint(lipC, .55, .42, .42);
  const rows = [[0, 0, inner, 'head'], [.0025, -.005, tint(inner, .6, .5, .5), 'head'], [.006, -.020, dark, 'head'], [-.006, -.026, dark, 'lower'], [-.007, -.012, dark, 'lower'], [-.0025, -.005, tint(inner, .7, .6, .6), 'lower'], [0, 0, inner, 'lower']]; let last = null;
  const xs = Array.from({ length: nx + 1 }, (_, i) => (i / nx * 2 - 1) * X), zs = xs.map(onLip);
  for (const [dy, dz, c, kind] of rows) { const row = xs.map((x, i) => { const e = 1 - (x / X) ** 2; return B.vert(x, HEAD_Y - .0965 + .9 * x * x + dy * e, zs[i] + dz * e - .0004, [x * 8, 0, .97], .3, .4, T.plain, c, 1, 0, kind); }); if (last) for (let i = 0; i < nx; i++) B.idx.push(last[i], row[i], last[i + 1], last[i + 1], row[i], row[i + 1]); last = row; }
  const tx = [-.0225, -.0175, -.0125, -.0082, -.0040, 0, .0040, .0082, .0125, .0175, .0225]; last = null;
  for (const [y, k] of [[.0050, .55], [-.0010, .9], [-.0062, 1]]) { const row = tx.map((x, i) => B.vert(x, HEAD_Y - .0965 + .9 * x * x + y + (y < -.005 ? abs(x) * .06 : 0), onLip(x) - .0068, [x * 14, 0, .94], .3, .22, T.plain, [.36, .33, .28], k * (1 - 900 * x * x) * (i % 2 ? .93 : 1), 0, 'hair')); if (last) for (let i = 0; i < tx.length - 1; i++) B.idx.push(last[i], row[i], last[i + 1], last[i + 1], row[i], row[i + 1]); last = row; }
}

function eyes(B, C) {
  const ring = [[0, 'pupil'], [.17, 'pupil'], [.18, 'iris'], [.40, 'iris'], [.48, 'rim'], [.53, 'white'], [.85, 'white'], [1.35, 'white']], col = { pupil: [.004, .004, .004], iris: C.eye, rim: tint(C.eye, .3, .3, .3), white: [.44, .415, .39] }, R = .0207, S = 10;
  for (const s of [1, -1]) {
    const c = [s * .0485, HEAD_Y, .0895], put = (a, b, k) => { const n = [sin(a) * cos(b), sin(a) * sin(b), cos(a)]; const t = n[0] * .06 * s; return B.vert(c[0] + n[0] * R, c[1] + n[1] * R, c[2] + n[2] * R, n, .3, .13, T.plain, col[k], k === 'white' ? 1 - .45 * step(.2, .9, n[1] + .15) - .25 * step(.4, .95, abs(n[0])) + t : 1, 0, 'eye'); };
    const rows = ring.map(([a, k]) => Array.from({ length: S + 1 }, (_, j) => put(a, j / S * 2 * PI, k))); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < S; j++) { const [a, b, d, e] = [rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]]; B.idx.push(a, d, b, b, d, e); }
    // Window highlight, the thing that makes an eye look wet.
    const q = [-.30, .30], n0 = [q[0], q[1], .905], h = [0, 1, 2, 3, 4, 5].map(j => B.vert(c[0] + n0[0] * R + cos(j * 1.05) * .0021, c[1] + n0[1] * R + sin(j * 1.05) * .0021, c[2] + n0[2] * R + .0002, [0, 0, 1], .3, .3, T.plain, [1, 1, 1], 1, .22, 'hair')); for (let j = 1; j < 5; j++) B.idx.push(h[0], h[j], h[j + 1]);
  }
}

// ---------- hair ----------
function hairdo(B, L, C, G, line, rnd) {
  const cap = L.hair === 'cap', thick = { pony: .015, cap: .012, buns: .017, fade: .013, messy: .024 }[L.hair], skull = (x, y, z) => ell(abs(x), y - HEAD_Y - .052, z + .022, .1155, .124, .150);
  const over = (x, y, z) => y - HEAD_Y - line(abs(atan2(x, z + .022)));                                              // how far above the hairline
  const shell = (x, y, z) => {
    const o = over(x, y, z), Y = y - HEAD_Y; let t = thick * step(-.004, .045, o) * (cap ? step(.075, .045, Y) : 1);
    if (L.hair === 'fade') t = .003 + .022 * step(.062, .115, Y + .10 * z) * step(.115, .075, abs(x)) + .0035 * noise3(x * 90, y * 90, z * 90) * step(.08, .11, Y);
    else if (L.hair !== 'cap') t += .004 * noise3(x * 26 + 2, y * 9, z * 17) * step(0, .05, o); if (L.hair === 'messy') t += .010 * step(.06, .13, Y);
    return smax(skull(x, y, z) - .003 - t, -o * .75 - .002, .006);
  };
  const S = mesh(shell, range(-.17, .17, .030), range(HEAD_Y - .14, HEAD_Y + .25, .028), range(-.25, .16, .030)), root = blend(C.hair, C.skin, .22);
  const tone = (x, y, z) => blend(root, C.hair, step(0, .03, over(x, y, z)));
  B.add(S, shell, (r, x, y, z) => { // strands sweep back from the forehead (tied hair) or fall from the crown
    const Y = y - HEAD_Y; if (L.hair === 'pony' || L.hair === 'buns') { const a = atan2(Y - .06, abs(x) + .0001); return { u: .5 + (a / PI) * 1.0, v: (z + .2) * 1.6, layer: T.hair, c: tone(x, y, z), kind: 'hair' }; }
    if (L.hair === 'fade') return { u: x * 7 + z * 3, v: .82 + .1 * sin(y * 40), layer: T.plain, c: tone(x, y, z), k: mix(1.5, 1, step(.05, .11, Y)), kind: 'hair' };
    return { u: atan2(x, -z - .05) / (2 * PI) + .5, v: hypot(x, z + .05) * 1.7 + (.25 - Y), layer: T.hair, c: tone(x, y, z), kind: 'hair' };
  }, { eps: .005, hide: (x, y, z) => skull(x, y, z) < -.004 });
  const out = p => [p[0], p[1] - HEAD_Y - .05, p[2] + .02], on = (dx, dy, dz, r) => { const l = 1 / sqrt((dx / .1155) ** 2 + (dy / .124) ** 2 + (dz / .150) ** 2), n = len3(dx, dy, dz); return [dx * (l + r / n), HEAD_Y + .052 + dy * (l + r / n), -.022 + dz * (l + r / n)]; };
  const lock = (pts, w, kind, shade = 1) => { const u0 = rnd(), v0 = rnd(); B.tube(pts, k => w * (k < .15 ? .5 + 3.3 * k : 1.0) * max(.06, 1 - k * k * k), k => w * .42 * max(.08, 1 - k * k), out, 3, (k, j, s) => ({ u: u0 + j * .22, v: v0 + k * .4, layer: T.hair, c: C.hair, k: shade * (.62 + .38 * (s * .5 + .5)) * mix(.85, 1.12, k), kind })); };
  if (L.hair === 'pony') {
    const tie = [0, HEAD_Y + .085, -.178]; const ringPts = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * 2 * PI; ringPts.push([tie[0] + cos(a) * .024, tie[1] + sin(a) * .022 + .004, tie[2] - .006 - sin(a) * .010]); } B.tube(ringPts, () => .0085, () => .0085, () => [0, .4, -1], 5, () => ({ u: .3, v: .6, layer: T.plain, c: C.accent, glow: .15, kind: 'hair' }));
    for (let i = 0; i < 22; i++) { const a = i * 2.4, r = sqrt(i / 22), ox = cos(a) * r, oz = sin(a) * r, l = .40 + .10 * rnd(), p = []; for (let j = 0; j <= 6; j++) { const k = j / 6, fan = .014 + .050 * sin(min(1, k * 1.25) * PI * .62); p.push([ox * fan + .012 * sin(k * 4 + i) * k, tie[1] + .010 + .045 * sin(k * 2.6) - l * k * k * .95 - .06 * k, tie[2] - .012 - .095 * sin(min(1, k * 1.5) * 1.57) + .035 * k * k + oz * fan]); } lock(p, (i < 5 ? .040 : .028) + .008 * rnd(), 'tail', .85 + .3 * rnd()); }
  }
  if (L.hair === 'buns') for (const s of [1, -1]) {
    const c = [s * .078, HEAD_Y + .180, -.045]; for (let i = 0; i < 9; i++) { const p = [], tilt = i * .7, r = .046 - (i % 3) * .008; for (let j = 0; j <= 7; j++) { const a = j / 7 * 4.6 + i * 1.9, x = cos(a) * r, y = sin(a) * r * cos(tilt), z = sin(a) * r * sin(tilt); p.push([c[0] + x + s * .010, c[1] + y + .012, c[2] + z]); } const u0 = rnd(); B.tube(p, k => .023 * (1 - .5 * abs(2 * k - 1) ** 3), () => .014, q => [q[0] - c[0], q[1] - c[1], q[2] - c[2]], 5, (k, j, q) => ({ u: u0 + j * .25, v: k * .5, layer: T.hair, c: C.hair, k: .65 + .35 * (q * .5 + .5), kind: 'hair' })); }
    const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * 2 * PI; p.push([c[0] - s * .012 + cos(a) * .034, c[1] - .030 - s * cos(a) * .012 * s, c[2] + sin(a) * .034]); } B.tube(p, () => .007, () => .007, () => [s * .4, 1, 0], 5, () => ({ u: .3, v: .6, layer: T.plain, c: C.accent, glow: .15, kind: 'hair' }));
    for (let i = 0; i < 7; i++) { const q = []; const a0 = s * (.10 + i * .11); for (let j = 0; j <= 5; j++) { const k = j / 5, a = a0 + s * k * .22, e = mix(1.02, .33 - .05 * i * .5, k); q.push(on(sin(a) * cos(e), sin(e), cos(a) * cos(e), .012 + .014 * sin(k * PI) - .004 * k)); } lock(q, .015, 'hair', .85 + .3 * rnd()); }
    for (let i = 0; i < 3; i++) { const q = []; for (let j = 0; j <= 6; j++) { const k = j / 6; q.push([s * (.107 + .016 * sin(k * 3) + .003 * i), HEAD_Y + .085 - k * (.19 - .03 * i), .046 - i * .014 - k * .010]); } lock(q, .0095, 'hair', .9 + .2 * rnd()); }
  }
  if (L.hair === 'messy') for (let i = 0; i < 96; i++) { // tufts following a side parting
    const y = 1 - (i + .5) / 96 * .98, a = i * 2.39996, r = sqrt(1 - y * y), d = [cos(a) * r, y, sin(a) * r], part = d[0] > .25 ? 1 : -1, l = .55 + .35 * rnd(), lift = .012 + .018 * rnd() * step(.1, .8, y), p = [], sw = [part * .55 + (rnd() - .5) * .5, -.55 - .2 * rnd(), d[2] > .1 ? .75 : -.55 + (rnd() - .5) * .4];
    let ok = true; for (let j = 0; j <= 4; j++) { const k = j / 4 * l, q = [d[0] + sw[0] * k, d[1] + sw[1] * k, d[2] + sw[2] * k], n = len3(...q); p.push(on(q[0] / n, q[1] / n, q[2] / n, .020 + lift * sin(k / l * 2.6) + .010 * step(.1, .7, q[1] / n))); } const e = p[4]; if (over(...p[3]) < .012 || over(...e) < -.045 && e[2] > .02) ok = false; if (ok) lock(p, .017 + .007 * rnd(), 'hair', .8 + .4 * rnd());
  }
  if (cap) { // baseball cap: six panels, stitched, curved peak
    const rim = z => HEAD_Y + .050 + .16 * z, dome = (x, y, z) => { const u = atan2(x, z + .022), seam = .0016 * bell(abs(((u / PI * 3 + 6.5) % 1) - .5), 0, .05); let d = ell(abs(x), y - HEAD_Y - .052, z + .020, .1155 + .018, .124 + .013, .150 + .019) - .002 + seam; const Y = y - HEAD_Y; d = smin(d, len3(x, Y - .190, z + .02) - .009, .004); return smax(d, rim(z) - y, .008); };
    const m = mesh(dome, range(-.16, .16, .026), range(HEAD_Y + .02, HEAD_Y + .24, .026), range(-.21, .18, .026)); split(m, 'button', (x, y, z) => HEAD_Y + .1915 - y); split(m, 'logo', (x, y, z) => max(abs(x) - .030, abs(y - HEAD_Y - .125) - .016, -z)); split(m, 'inner', (x, y, z) => y - rim(z) - .003);
    B.add(m, dome, (r, x, y, z) => r === 'inner' ? { u: .4, v: .9, layer: T.plain, c: tint(C.cap, .3, .3, .3), kind: 'hair' } : { u: atan2(x, z) / (2 * PI) + .5, v: .30 + (y - HEAD_Y) * 1.0, layer: T.jogger, c: r === 'main' ? C.cap : C.accent, glow: r === 'main' ? 0 : .12, kind: 'hair' }, { hide: (x, y, z) => false });
    const rows = []; for (const [sd, dy] of [[1, .004], [-1, -.004]]) for (let j = 0; j <= 4; j++) { const o = j / 4, row = []; B.part = (B.parts + 1) * 64 + (sd > 0 ? 1 : 0); for (let i = 0; i <= 12; i++) { // peak: upper side, then underside
      const a = (i / 6 - 1) * 1.12, e = .108 * max(0, cos(a * 1.28)) ** .7 * (sd > 0 ? o : 1 - o), x = .131 * sin(a), z = -.020 + .164 * cos(a) + e, y = rim(-.02 + .164 * cos(a)) + .006 + dy - 1.0 * x * x - .10 * e - .9 * e * e, l = len3(3.2 * x, 1, .2);
      row.push(B.vert(x, y, z, [sd * 3.2 * x / l, sd / l, sd * .2 / l], x * 1.3 + .3, .3 + z, T.jogger, sd > 0 ? C.brim : tint(C.brim, .45, .45, .45), sd > 0 && j === 4 ? .8 : 1, 0, 'hair')); } rows.push(row); }
    for (let j = 0; j < 9; j++) for (let i = 0; i < 12; i++) { const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i], d = rows[j + 1][i + 1]; B.idx.push(a, c, b, b, c, d); }
  }
}
