// The place: a sunken limestone hall, long abandoned and half under water. Cold daylight falls through five openings in the
// ceiling. Everything is built from blocks by limestone.js, once while loading. Same interface as the old room.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit, U, TUBE, WALL } from './light.js';
import { Mason, masonry, waterMap } from './limestone.js';
import { BUTTON_Z, MAX_HEARTS } from '../game/world.js';
import { OUT, IN, QUAY, STEP_IN, PILLAR, SLAB, ARCH, STAIR } from './route.js';
import { Zones } from './zones.js';

const X = 8.95, H = 11.4, Z0 = -14.4, Z1 = 27, POOL = 14.7;
export const KIND = { heart: { c: [3, 0.35, 0.9], css: '#ff5c9a', label: '+1 heart' }, shield: { c: [0.2, 1.7, 3], css: '#5fd0ff', label: 'Shield' }, freeze: { c: [1.7, 2.2, 2.6], css: '#dff4ff', label: 'Freeze' }, charge: { c: [1.6, 0.5, 3], css: '#b98cff', label: 'Full overdrive' } };
const FONT = '"Saira Extra Condensed", "Arial Narrow", sans-serif';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { c, g, t }; };
const fract = x => x - Math.floor(x), hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), s = v => v * v * (3 - 2 * v), f = s(x - i), g = s(y - j); return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g; };
const near = (d, k, r) => 1 - k * Math.exp(-Math.max(d, 0) / r);          // soft contact shadow: strength k, reach r

const TABLET = -9, HALF = 2.2, PANEL = [5.2, 9];                            // the carved tablet and the relief panels: centre z, half width, bottom and top
const LEVELS = [.45, 1.05, 1.7, 2.35, 3.2, 3.75, 4.6, 5.2, 6.1, 6.65, 7.55, 8.2, 9], PIER = [-12, -6, 0, 6, 12, 18, 24], RELIEF = [[1, -3, 0], [1, 9, 1], [-1, 3, 2], [-1, 9, 0]];

/** Layout of the hall as plain geometry, so it can also be checked without a graphics card. */
export function buildHall() {
  const out = {}, wallOf = s => ({ o: [s * X, 0, 0], u: [0, 0, 1], v: [0, 1, 0], n: [-s, 0, 0] });
  // Contact shadows, damp near the water, and large uneven stains.
  const shade = (x, y, z, o) => {
    const side = Math.abs(x) > 8.5, u = side ? z : x, n = noise(u * .5 + 9, y * .35), m = noise(u * 1.6, y * .5 + 40), run = noise(u * 2.3 + 5, y * .16);
    let k = near(H - y, .55, 1) * near(Math.min(z - Z0 - .6, Z1 - z), side ? .6 : 0, .9) * near(X - Math.abs(x), side ? 0 : .6, .8); if (side) for (const p of PIER) k *= near(Math.abs(z - p) - .55, .38, .22);
    k *= (.70 + .42 * n + .20 * m) * (1 - .30 * Math.max(0, run - .55) * Math.min(1, Math.max(0, y - 3) / 3)); const damp = Math.exp(-Math.max(0, y - .2 - .7 * n) * 1.5) * (z > 13.8 ? 1 : .8);
    o[0] = k * (1 - .56 * damp); o[1] = k * (1 - .44 * damp); o[2] = k * (1 - .47 * damp);
  };
  for (const s of [-1, 1]) {
    const M = new Mason(s > 0 ? 7 : 19), f = wallOf(s), panels = RELIEF.filter(r => r[0] === s), holes = PIER.map(z => [z - .5, z + .5, 0, 9]), box = (z0, z1, y0, y1, d0, d1, faces, opt) => M.block(s * (X - (d0 + d1) / 2), (y0 + y1) / 2, (z0 + z1) / 2, d1 - d0, y1 - y0, z1 - z0, faces, opt), front = s > 0 ? '-x' : '+x';
    for (const z of BUTTON_Z) holes.push([z - .68, z + .68, 1.05, 2.35]);
    for (const [, z] of panels) holes.push([z - HALF, z + HALF, ...PANEL]); if (s < 0) holes.push([TABLET - HALF, TABLET + HALF, ...PANEL]);
    M.courses(f, Z0, Z1 + .2, LEVELS, holes, { long: 3 });
    M.courses(f, Z0, Z1 + .2, [9.6, 10.5, H + .1], [], { long: 3.2, opt: { cell: 1 } });
    for (let z = Z0; z < Z1; z += 3.1) { box(z, Math.min(Z1, z + 3.1), .0, .45, -.1, .10 + .02 * M.rnd(), front + ' +y', { cell: 1.2, tint: .8 + .3 * M.rnd() }); // plinth, and a cornice of two steps
      box(z, z + 3.1, 9, 9.28, -.1, .16, front + ' -y', { cell: 1.2, tint: .9 + .3 * M.rnd() }); box(z - .8, z + 2.3, 9.28, 9.6, -.1, .32, front + ' -y +y', { cell: 1.2, tint: .9 + .3 * M.rnd() }); }
    for (const z of PIER) { let y = .45, k = 0; for (const h of [.6, 1.3, .85, 1.4, .6, 1.45, 1.55, .79]) { const cap = k === 7, base = k === 0, e = cap || base ? .10 : 0; if (y + h < 9.01) box(z - .55 - e, z + .55 + e, y, y + h, -.1, .20 + e * .7, front + ' +z -z' + (base ? ' +y' : cap ? ' -y' : ''), { rough: .55, tint: .85 + .35 * M.rnd(), gap: .05 }); y += h; k++; } }
    for (const z of BUTTON_Z) M.side(f, z - .68, z + .68, 1.05, 2.35, { back: .0, rough: .06, tint: 1.12, drop: .2, gap: .06, cell: .7 });                  // sawn block behind each medallion
    for (const [, z, kind] of panels) relief(M, s, z, kind); if (s < 0) tablet(M);
    out[s > 0 ? 'right' : 'left'] = M.geometry(shade);
  }
  // ---------- end wall frame, back wall with a dark doorway ----------
  {
    const M = new Mason(3), e = WALL.w / 2, zf = -13.62;
    for (const s of [-1, 1]) { let y = 0; for (const h of [1.5, 2.1, 1.7, 2.2, 1.6, 1.8]) { M.block(s * (e + .32), y + h / 2, zf - .35, .64, h, .9, (s > 0 ? '-x' : '+x') + ' +z', { rough: .5, tint: .9 + .3 * M.rnd() }); y += h; } }
    for (let i = 0; i < 6; i++) M.block(-7.5 + i * 3, 11.15, zf - .35, 3, .62, .9, '+z -y', { rough: .5, tint: .9 + .3 * M.rnd() });
    const f = { o: [0, 0, Z1], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, -1] }; M.courses(f, -X, X, [-.6, .45, 1.7, 3.2, 4.6, 6.1, 7.55, 9, 10.5, H], [[-2.2, 2.2, 0, 6.1], [ARCH.x - ARCH.half, ARCH.x + ARCH.half, -.6, ARCH.top]], { long: 3, opt: { cell: 1.3 } });
    for (const s of [-1, 1]) M.block(s * 2.15, 2.7, Z1 - .1, .8, 6.6, .7, '-z ' + (s > 0 ? '-x' : '+x'), { rough: .4, cell: 1.6 }); M.block(0, 6.45, Z1 - .15, 5.6, .9, .8, '-z -y', { rough: .4, cell: 1.4 });
    for (let i = 0; i < STAIR.n; i++) M.block(0, -.3 + i * .42, Z1 + .5 + i * .5, 4.4, .42, .55, '-z +y', { tint: Math.max(.10, .55 - .07 * i), cell: 1.8 });          // stairs up into the dark
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) M.block(s * 2.5, 1.6 + i * 2.6, Z1 + 2.6, .6, 2.6, 5.2, s > 0 ? '-x' : '+x', { rough: .4, tint: .34 - .07 * i, cell: 1.6 }); M.block(0, 6.9, Z1 + 2.6, 5, .6, 5.2, '-y', { rough: .3, tint: .2, cell: 1.8 });
    for (const [x0, x1, y0, y1] of [[-9.2, ARCH.x - ARCH.half, -1, 11.6], [ARCH.x - ARCH.half, ARCH.x + ARCH.half, ARCH.top, 11.6], [ARCH.x + ARCH.half, -2.2, -1, 11.6], [2.2, 9.2, -1, 11.6], [-2.2, 2.2, 6.1, 11.6]]) M.block((x0 + x1) / 2, (y0 + y1) / 2, Z1 + .3, x1 - x0, y1 - y0, .3, '+z', { rough: .1, tint: .10, cell: 4 }); // the same wall from behind, for the view down the stairs
    // The low arch: this is where you come up from the floor below.
    for (const s of [-1, 1]) M.block(ARCH.x + s * (ARCH.half + .16), 1.35, Z1 - .08, .62, 3.9, .62, '-z ' + (s > 0 ? '-x' : '+x'), { rough: .45, cell: 1.2, tint: 1.05 }); M.block(ARCH.x, ARCH.top + .32, Z1 - .12, 3.4, .7, .72, '-z -y', { rough: .45, cell: 1.2, tint: 1.08 });
    for (let i = 0; i < 6; i++) M.block(ARCH.x, -.55 - i * .36, Z1 + .3 + i * .5, 2.4, .38, .52, '-z +y', { tint: .5 - .07 * i, cell: 1.6 }); for (const s of [-1, 1]) M.block(ARCH.x + s * 1.4, .6, Z1 + 1.7, .5, 5.4, 3.4, s > 0 ? '-x' : '+x', { rough: .4, tint: .26, cell: 1.6 });
    out.ends = M.geometry(shade);
  }
  // ---------- floor surround and the drowned part behind it ----------
  {
    const M = new Mason(5), low = (x, y, z, o) => { const w = y < -.02 ? .35 : 1, n = noise(x * .9 + 3, z * .9); o[0] = w * (.62 + .5 * n); o[1] = w * (.68 + .5 * n); o[2] = w * (.66 + .5 * n); };
    const kerb = (x0, x1, z0, z1, faces) => M.block((x0 + x1) / 2, -.16, (z0 + z1) / 2, x1 - x0, .48, z1 - z0, faces, { rough: .3, tint: .8 + .35 * M.rnd(), cell: 1 });
    for (let z = -13.15; z < 13; z += 2.19) for (const s of [-1, 1]) kerb(Math.min(s * 8.18, s * 8.66), Math.max(s * 8.18, s * 8.66), z, z + 2.19, '+y -x +x');
    for (let i = 0; i < 7; i++) { kerb(-8.95 + i * 2.557, -8.95 + (i + 1) * 2.557, 13.15, 13.95, '+y -z +z'); kerb(-8.95 + i * 2.557, -8.95 + (i + 1) * 2.557, -13.95, -13.15, '+y +z'); }
    for (let i = 0; i < 6; i++) M.block(-7.46 + i * 2.98, -.42, 14.32, 2.98, .5, .75, '+y +z', { rough: .45, tint: .7 + .3 * M.rnd(), cell: 1.2 });       // a step down to the water
    for (const [x, y, z, w, h, d, t, p] of [[-6.2, -.1, 17.4, 2.2, .9, 1.2, .5, .18], [-7.6, .05, 19.2, 1.3, .8, 1, -.3, -.3], [6.9, -.2, 16.2, 1.7, .8, 1.1, -.7, .12], [4.6, -.3, 19.8, 2.4, .8, 1.2, .25, -.1], [7.7, .3, 18.2, 1, 1.1, .9, .2, .5]]) M.block(x, y, z, w, h, d, '+x -x +y +z -z', { rough: .8, cell: .7 }, t, p); // fallen blocks
    // The way over the water: stones to jump on, a slab before each arch, a fallen pillar and a piece of wall that still stands.
    const all = '+x -x +y +z -z'; for (const [x, z, top, w, d, turn] of [...OUT, ...IN]) { M.block(x, top - .5, z, w, 1, d, all, { rough: .75, tint: 1.0 + .25 * M.rnd(), cell: .6 }, turn); M.block(x + .5 * M.rnd() - .25, top - .95, z + .4 * M.rnd() - .2, w * 1.25, .8, d * 1.2, all, { rough: .9, tint: .7, cell: .8 }, turn + .5); }
    for (const [x, z, top, w, d] of [QUAY, STEP_IN]) for (let i = 0, n = Math.round(w / 1.45); i < n; i++) M.block(x - w / 2 + (i + .5) * w / n, top - .32, z, w / n, .64, d, all, { rough: .4, tint: .9 + .3 * M.rnd(), cell: 1 });
    { const P = PILLAR, n = 4; for (let i = 0; i < n; i++) { const u = (i + .5) / n - .5; M.block(P.x + Math.cos(P.turn) * u * P.long, P.top - P.thick / 2 - .05 * (i % 2), P.z - Math.sin(P.turn) * u * P.long, P.long / n, P.thick, P.thick * (i % 2 ? .94 : 1), all, { rough: .5, tint: .95 + .3 * M.rnd(), cell: .8 }, P.turn + (i === 3 ? .12 : 0)); } M.block(P.x - 1.5, -.25, P.z + .1, .9, .9, 1.1, all, { rough: .9, tint: .8, cell: .7 }, .4); M.block(P.x + 1.6, -.2, P.z - .1, .8, .9, 1, all, { rough: .9, tint: .8, cell: .7 }, -.3); }
    { const s = SLAB, d = (s.z1 - s.z0) / 2, h = [.95, 1.15, 1.0, .95]; let y = -.7; for (let j = 0; j < 4; j++) { for (let i = 0; i < 2; i++) { if (j === 3 && i === 0) continue; const top = y + h[j]; M.block(s.x + s.thick / 2, (y + top) / 2, s.z0 + (i + .5) * d, s.thick, h[j], d, all, { rough: .28, tint: .92 + .3 * M.rnd(), cell: .8 }); } y += h[j]; } }
    out.base = M.geometry(low);
  }
  // ---------- ceiling: stone slabs with five openings, resting on oak beams ----------
  {
    const M = new Mason(11), B = new Mason(13), f = { o: [0, H, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] }, beams = []; for (let z = TUBE.z0 - TUBE.step / 4; z < Z1; z += TUBE.step / 2) beams.push(z);
    const up = (x, y, z, o) => { let k = near(X - Math.abs(x), .6, 1) * (.65 + .5 * noise(x * .6, z * .5 + 7)); for (const b of beams) k *= near(Math.abs(z - b) - .3, .5, .35); o[0] = k; o[1] = k * .98; o[2] = k * .94; };
    const rows = [Z0 - .2, ...beams, Z1 + .2]; for (let i = 0; i + 1 < rows.length; i++) { const a = rows[i], b = rows[i + 1], c = (a + b) / 2, t = Math.round((c - TUBE.z0) / TUBE.step), open = Math.abs(c - TUBE.z0 - t * TUBE.step) < .4 && t >= 0 && t < TUBE.n;
      if (!open) M.courses(f, -9.1, 9.1, [a, c, b], [], { long: 3.4, opt: { cell: 1.4 } });
      else { const x = t % 2 ? TUBE.x : -TUBE.x, h = [[x - TUBE.len / 2, x + TUBE.len / 2, c - TUBE.wide / 2, c + TUBE.wide / 2]]; M.courses(f, -9.1, 9.1, [a, c - TUBE.wide / 2, c + TUBE.wide / 2, b], h, { long: 3.2, opt: { cell: 1.3 } }); } }
    out.ceiling = M.geometry(up);
    for (const z of beams) { B.block(0, 10.86, z, 18.3, .66, .52, '-y +z -z', { rough: .12, cell: 2.3, gap: .07, tint: .8 + .4 * B.rnd() }); for (const s of [-1, 1]) B.block(s * 8.55, 10.4, z, .9, .34, .46, '-y +z -z ' + (s > 0 ? '-x' : '+x'), { rough: .1, gap: .07 }); }
    for (const x of [-7.2, -.2, 7.2]) B.block(x, 11.28, (Z0 + Z1) / 2, .34, .26, Z1 - Z0, '-y +x -x', { rough: .1, cell: 6, gap: .05 });
    out.beams = B.geometry((x, y, z, o) => { o[0] = o[1] = o[2] = near(X - Math.abs(x), .6, 1) * (y > 11 ? .5 : 1); });
  }
  return out;
}

/** Worn carvings of plain geometry, made up for this hall: 0 = three broken rings, 1 = tide marks, 2 = nested tilted squares. */
function relief(M, s, zc, kind) {
  const y = (PANEL[0] + PANEL[1]) / 2, hh = (PANEL[1] - PANEL[0]) / 2, f = { o: [s * X, y, zc], u: [0, 0, 1], v: [0, 1, 0], n: [-s, 0, 0] }, frame = { rough: .35, tint: 1.05, drop: .2 };
  M.side(f, -HALF, HALF, hh - .32, hh, { ...frame, back: -.03 }); M.side(f, -HALF, HALF, -hh, -hh + .32, { ...frame, back: -.03 }); for (const e of [-1, 1]) M.side(f, Math.min(e * HALF, e * (HALF - .32)), Math.max(e * HALF, e * (HALF - .32)), -hh + .32, hh - .32, { ...frame, back: -.03 });
  for (const e of [-1, 0]) M.side(f, e * (HALF - .32), (e + 1) * (HALF - .32), -hh + .32, hh - .32, { back: .17, rough: .5, drop: .05, tint: .62, cell: .7 });
  const bar = (cx, cy, w, h, a, d = .13) => { const c = Math.cos(a), k = Math.sin(a), depth = .17 - d; M.side({ o: [s * (X + depth), y + cy, zc + cx], u: [0, k, c], v: [0, c, -k], n: [-s, 0, 0] }, -w / 2, w / 2, -h / 2, h / 2, { rough: .22 + .2 * M.rnd(), drop: d + .02, gap: .05, tint: 1.02 + .2 * M.rnd(), joint: .45, cell: 1.2, back: M.rnd() < .12 ? .06 : 0 }); };
  if (kind === 0) for (const [r, n, skip, t] of [[1.32, 20, [3, 4, 13], .22], [.90, 14, [8, 9], .20], [.50, 8, [1], .20]]) for (let i = 0; i < n; i++) { if (skip.includes(i)) continue; const a = i / n * Math.PI * 2; bar(Math.cos(a) * r, Math.sin(a) * r * .98, t, r * 6.283 / n * .97, a); }
  else if (kind === 1) for (let i = 0; i < 13; i++) { const x = (i - 6) * .27, h = .45 + 1.05 * (.5 + .5 * Math.sin(i * .95 + .4)) + .35 * (i % 3 === 0); bar(x, -1.36 + h / 2 + .06, .17, h, 0); bar(x, 1.18 - .30 * Math.abs(Math.sin(i * .48)), .17, .24, 0, .09); }
  else for (const [r, a, t] of [[1.18, .0, .17], [.84, .39, .16], [.52, .785, .15]]) { for (let i = 0; i < 4; i++) { const q = a + i * Math.PI / 2; bar(Math.cos(q) * r, Math.sin(q) * r, t, r * 2 + t * .4, q); } if (r < .6) bar(0, 0, .42, .42, a, .15); }
}
/** The score tablet: one dark sawn slab in a heavy frame. The glowing figures are drawn on top of it. */
function tablet(M) {
  const y = (PANEL[0] + PANEL[1]) / 2, hh = (PANEL[1] - PANEL[0]) / 2, f = { o: [-X, y, TABLET], u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0] };
  for (const v of [-hh, hh - .3]) M.side(f, -HALF, HALF, v, v + .3, { back: -.10, rough: .35, drop: .3, tint: 1.1 }); for (const u of [-HALF, HALF - .3]) M.side(f, u, u + .3, -hh + .3, hh - .3, { back: -.10, rough: .35, drop: .3, tint: 1.1 });
  M.side(f, -HALF + .3, HALF - .3, -hh + .3, hh - .3, { back: .05, rough: .05, drop: .06, tint: .30, cell: 1.2 });
}

/** A round carved stone with glass set into it. aIn = 1 where it can glow. Lies flat, looks up; radius about .46. */
function medallion() {
  const P = [[.0, .13, 1], [.07, .125, 1], [.125, .095, 1], [.135, .05, 0], [.165, .095, 0], [.225, .09, 0], [.24, .045, 1], [.285, .045, 1], [.30, .10, 0], [.345, .105, 0], [.40, .10, 2], [.43, .06, 0], [.47, .0, 0]], n = 40, p = [], c = [], g = [], t = [], ix = [];
  P.forEach(([r, h, k], j) => { for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, notch = (j === 9 || j === 10) && i % 5 === 0, y = notch ? h - .05 : h, glow = k === 1 || notch ? 1 : 0; p.push(Math.cos(a) * r, y, Math.sin(a) * r); g.push(glow); t.push(Math.cos(a) * r / 4 + .3, Math.sin(a) * r / 4 + .3); const v = glow ? .5 : h < .055 ? .5 : 1.5; c.push(v, v, v); if (j && i < n) { const q = (j - 1) * (n + 1) + i, w = q + n + 1; ix.push(q, q + 1, w, q + 1, w + 1, w); } } });
  const G = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', p, 3], ['color', c, 3], ['aIn', g, 1], ['uv', t, 2]]) G.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); G.setIndex(ix); G.computeVertexNormals(); return G;
}

export class Room {
  constructor(scene, renderer) {
    this.scene = scene; const still = (o, name) => { if (name) o.name = name; o.updateMatrix(); o.matrixAutoUpdate = false; scene.add(o); return o; };
    const G = buildHall(), stone = masonry(renderer); this.parts = [];
    for (const k of ['left', 'right', 'ends', 'base', 'ceiling']) this.parts.push(still(new THREE.Mesh(G[k], stone), 'stone-' + k)); this.parts.push(still(new THREE.Mesh(G.beams, masonry(renderer, 'wood')), 'beams'));
    const dark = new THREE.PlaneGeometry(16, 26), du = dark.attributes.uv; for (let i = 0; i < 4; i++) du.setY(i, 1 - du.getY(i)); dark.rotateX(-Math.PI / 2); dark.translate(0, -1.3, 0); // the bed under the slabs, faintly lit by them
    still(new THREE.Mesh(dark, new THREE.MeshBasicMaterial({ map: U.uFloorTex.value, color: new THREE.Color(.05, .05, .05) })), 'ground');

    // ---------- openings to the sky ----------
    // Position and size are in light.js, because the light in the hall and the reflections in the floor use the same numbers.
    this.tubeMat = new THREE.MeshBasicMaterial({ vertexColors: true }); const sky = [], paint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const beam = [], w = TUBE.len, d = TUBE.wide, top = H + .75;
    for (let i = 0; i < TUBE.n; i++) {
      const x = i % 2 ? TUBE.x : -TUBE.x, z = TUBE.z0 + i * TUBE.step, lid = new THREE.PlaneGeometry(w, d); lid.rotateX(Math.PI / 2); lid.translate(x, top, z); sky.push(paint(lid, () => [1.5, 1.95, 2.1]));
      for (const [a, b, r] of [[0, -d / 2, 0], [0, d / 2, Math.PI], [-w / 2, 0, Math.PI / 2], [w / 2, 0, -Math.PI / 2]]) { const g = new THREE.PlaneGeometry(a ? d : w, top - H + .12, a ? 3 : 6, 2); g.rotateY(r); g.translate(x + a, (top + H - .12) / 2, z + b); sky.push(paint(g, (px, y, pz) => { const k = (.10 + .55 * ((y - H) / .75) ** 2) * (.75 + .5 * noise(px * 3 + 2, pz * 3 + y * 4)); return [k * .78, k * .96, k]; })); }
      // Shaft of light: one sheet that always turns to the camera (in the shader below), so it is drawn once and not five times over.
      { const g = new THREE.PlaneGeometry(1, 1), at = new Float32Array(8).map((_, q) => q % 2 ? z : x); g.setAttribute('at', new THREE.BufferAttribute(at, 2)); beam.push(g); }
    }
    still(new THREE.Mesh(mergeGeometries(sky), this.tubeMat));
    this.shafts = still(new THREE.Mesh(mergeGeometries(beam), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTube: U.uTube, uTime: U.uTime, uShaft: U.uShaft },
      vertexShader: `attribute vec2 at; varying vec2 u; varying float n; varying vec3 p; void main(){ u=uv; vec2 d=normalize(at-cameraPosition.xz+1e-4), r=vec2(-d.y,d.x); float w=dot(abs(r),vec2(${(w / 2).toFixed(2)},${(d / 2).toFixed(2)}))*mix(1.75,1.1,uv.y);
        p=vec3(at.x,mix(2.8,${H.toFixed(1)},uv.y),at.y); p.xz+=r*w*position.x*2.; vec4 m=viewMatrix*vec4(p,1.); n=smoothstep(1.5,5.,-m.z); gl_Position=projectionMatrix*m; }`,
      fragmentShader: 'varying vec2 u; varying float n; varying vec3 p; uniform float uTube,uTime; uniform vec3 uShaft; void main(){ float x=u.x*2.-1., e=1.-abs(x); e*=e*(3.-2.*e); float q=x*(1.+.5*(1.-u.y)), s=.74+.26*sin(q*9.+p.z*.7+uTime*.35)*sin(q*4.3-uTime*.21); gl_FragColor=vec4(uShaft*(.13*e*s*n*u.y*(.35+.65*u.y)*uTube),1.); }' })));
    this.shafts.renderOrder = 2; this.shafts.name = 'shafts'; this.shafts.frustumCulled = false;

    // ---------- water: two narrow channels along the walls and the flooded end ----------
    const pool = [[-8.83, 0, .36, 27.3, -.12], [8.83, 0, .36, 27.3, -.12], [0, (POOL + Z1 + 4) / 2 - .4, 18.4, Z1 + 4 - POOL + .8, -.34]].map(([x, z, a, b, y]) => { const g = new THREE.PlaneGeometry(a, b); g.rotateX(-Math.PI / 2); g.translate(x, y, z); return g; }), n1 = v => v.toFixed(2);
    still(new THREE.Mesh(mergeGeometries(pool), new THREE.ShaderMaterial({ uniforms: { uWater: { value: waterMap(renderer) }, uWallTex: U.uWallTex, uFloorTex: U.uFloorTex, uTime: U.uTime, uTube: U.uTube, uZone: U.uZone, uSky: U.uSky, uDeep: U.uDeep },
      vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */`varying vec3 p; uniform sampler2D uWater,uWallTex,uFloorTex; uniform float uTime,uTube,uZone; uniform vec3 uSky,uDeep;
        float h1(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
        void main(){
        if(uZone>2.5){ // lava: a dark crust that drifts and tears open, glowing in the cracks
          vec2 f=p.xz*.105+uTime*vec2(.0021,.0046), w=(texture2D(uWater,f*.7+uTime*.0012).gb-.5)*.30; vec4 k=texture2D(uWater,f+w), j=texture2D(uWater,f*2.7-w*.6+.4); float o=k.r+.42*j.r, hot=smoothstep(.50,1.12,o), beat=.85+.15*sin(uTime*.9+p.x*.4+p.z*.6);
          vec3 c=vec3(.016,.010,.008)*(.5+1.2*j.g)+vec3(1.7,.24,.014)*hot*beat+vec3(1.3,.80,.12)*pow(hot,4.)*beat; gl_FragColor=vec4(c,1.); return; }
        vec4 a=texture2D(uWater,p.xz*.21+uTime*vec2(.013,.019)), b=texture2D(uWater,p.xz*.37-uTime*vec2(.021,.011)+.3); vec2 s=(a.gb+b.gb-1.)*.16; float weed=0.;
        if(uZone>1.5) for(int i=0;i<2;i++){ vec2 q=p.xz*(1.3+float(i)*.5)+float(i)*7.3, c=floor(q), d=fract(q)-.5; float r=h1(c), t=uTime*(.9+.4*r)+r*9., n=floor(t); t-=n; d+=(vec2(h1(c+n),h1(c+n+5.))-.5)*.5; float l=length(d); s+=d/(l+.01)*sin((l-t*.42)*46.)*exp(-abs(l-t*.42)*22.)*(1.-t)*.55; } // rings of the rain
        else if(uZone>.5) weed=.92*smoothstep(.60,.70,texture2D(uWater,p.xz*.037+uTime*.0009).g+.22*texture2D(uWater,p.xz*.43).r+.012*abs(p.x)); // duckweed
        vec3 V=normalize(p-cameraPosition), N=normalize(vec3(s.x,1.,s.y)), R=reflect(V,N); float F=.03+.97*pow(1.-max(dot(-V,N),0.),5.);
        vec2 c=clamp(p.xz/vec2(16.,26.)+.5,.03,.97), o=(p.xz/vec2(16.,26.)+.5-c)*vec2(16.,26.); vec3 near=texture2D(uFloorTex,c).rgb*exp(-length(o)*.7);
        vec3 col=uDeep*(.4+.6*uTube)+near*vec3(.10,.15,.14)*(.6+a.r+b.r), refl=vec3(.010,.013,.014)*uSky*uTube; col+=uDeep*(a.r+b.r)*(a.r+b.r)*.9*uTube;
        if(R.z>0.){ float t=min((27.-p.z)/max(R.z,1e-3),(8.95-p.x*sign(R.x))/max(abs(R.x),1e-3)), y=t*R.y; refl+=vec3(.040,.047,.047)*uSky*uTube*(.25+.75*smoothstep(0.,7.,y))*step(y,11.4)*(abs(p.x+R.x*t)<1.9&&R.z*t>26.8-p.z&&y<6.1?.12:1.); } // the stone behind the pool, and its doorway
        if(R.z<-.02){ vec3 h=p+R*((${n1(WALL.z)}-p.z)/R.z); vec2 uv=vec2(h.x/${n1(WALL.w)}+.5,(${n1(WALL.y0 + WALL.h)}-h.y)/${n1(WALL.h)}), m=smoothstep(vec2(0.),vec2(.03),uv)*smoothstep(vec2(1.),vec2(.97),uv); refl+=textureLod(uWallTex,uv,0.).rgb*(m.x*m.y); }
        if(R.y>.05){ vec2 h=p.xz+R.xz*(${n1(TUBE.y)}/R.y); float i=clamp(floor((h.y-(${n1(TUBE.z0)}))/${n1(TUBE.step)}+.5),0.,${n1(TUBE.n - 1)}); vec2 q=abs(h-vec2(mod(i,2.)<.5?-${n1(TUBE.x)}:${n1(TUBE.x)},${n1(TUBE.z0)}+i*${n1(TUBE.step)})); refl+=vec3(1.05,1.42,1.55)*uSky*uTube*smoothstep(${n1(TUBE.len / 2 + .3)},${n1(TUBE.len / 2 - .3)},q.x)*smoothstep(${n1(TUBE.wide / 2 + .25)},${n1(TUBE.wide / 2 - .25)},q.y); }
        if(weed>0.) col=mix(col,vec3(.013,.030,.004)*(.35+1.5*a.g*a.g+b.r*.4)*uSky*uTube+near*vec3(.10,.16,.05),weed); gl_FragColor=vec4(col+refl*F*(1.-weed*.9),1.); }` })), 'water');
    this.zones = new Zones(scene);

    // ---------- carved medallions: the wall buttons ----------
    const list = [-1, 1].flatMap(side => BUTTON_Z.map(z => ({ side, z }))), disc = medallion();
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); disc.setAttribute('aGlow', this.glow);
    const inlay = masonry(renderer), base = inlay.onBeforeCompile;
    inlay.onBeforeCompile = (s, r) => { base(s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; attribute float aIn; varying vec4 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow=vec4(aGlow,aIn);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vGlow;').replace('#include <opaque_fragment>', 'outgoingLight=outgoingLight*(1.-.6*smoothstep(.4,.6,vGlow.a))+vGlow.rgb*(smoothstep(.3,.7,vGlow.a)*(.35+.65*ndv)+.05);\n#include <opaque_fragment>'); };
    inlay.customProgramCacheKey = () => 'led-inlay';
    this.domes = new THREE.InstancedMesh(disc, inlay, list.length); this.domes.frustumCulled = false; still(this.domes, 'medallions');
    this.buttons = list; this.lit = null; list.forEach((b, i) => this.setDome(i, null));
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(.75, .045, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.halo.rotation.y = Math.PI / 2; this.halo.visible = false;
    this.halo2 = new THREE.Mesh(new THREE.CircleGeometry(1.25, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false })); this.halo2.visible = false; scene.add(this.halo, this.halo2);

    // ---------- glowing figures in the tablet ----------
    const screen = (w, h, cw, ch, y, gain) => { const c = canvas(cw, ch), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: c.t, transparent: true, depthWrite: false, color: new THREE.Color(gain, gain, gain) })); m.position.set(-X - .025, y, TABLET); m.rotation.y = Math.PI / 2; still(m); return c; };
    this.hearts = screen(3.5, .5, 560, 80, 8.37, 1.35); this.screen = screen(3.5, 2.55, 528, 384, 6.8, .95); this.last = ''; this.lastH = '';
  }

  /** Turns the hall into zone k of the tower (zones.js), at once. people: [key lamp, sky lamp], which get the zone's colours. */
  theme(k, now = true, people = null) { this.zones.set(k); if (people) { people[0].color.copy(this.zones.z.key); people[1].color.copy(this.zones.z.top); people[1].groundColor.copy(this.zones.z.ground); } }
  /** One medallion: idle (colour null) or lit and pushed out. */
  setDome(i, c) {
    const b = this.buttons[i], g = this.glow.array, m = this.domes.instanceMatrix.array, o = i * 16, k = c ? 1.3 : 1.08;
    // Local up points into the hall.
    m.fill(0, o, o + 16); m[o + 1] = k; m[o + 4] = -b.side * (c ? 1.5 : 1); m[o + 10] = b.side * k; m[o + 12] = b.side * (X + .015); m[o + 13] = 1.7; m[o + 14] = b.z; m[o + 15] = 1; this.domes.instanceMatrix.needsUpdate = true;
    for (let j = 0; j < 3; j++) g[i * 3 + j] = c ? c[j] : [.030, .075, .080][j]; this.glow.needsUpdate = true;
  }

  /** Redraws the tablet, only when something on it changed. */
  screens({ time, top, bottom, hearts, alarm, versus }) {
    const key = [time, top, bottom, alarm].join('|');
    if (key !== this.last) {
      this.last = key; const { g, t } = this.screen, main = alarm ? '#ff6a4a' : '#d6fbff', soft = alarm ? '#ff8f78' : '#7fd6de'; g.clearRect(0, 0, 528, 384); g.textAlign = 'center'; g.textBaseline = 'middle';
      const cut = (s, y, font, c, d) => { g.font = font; g.fillStyle = 'rgba(0,0,0,.85)'; g.fillText(s, 264 - d, y - d, 500); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillText(s, 264 + d, y + d, 500); g.fillStyle = c; g.fillText(s, 264, y, 500); }; // cut into the stone: dark upper lip, pale lower lip, light inside
      cut(top, 48, `700 58px ${FONT}`, soft, 2); cut(time, 194, `800 236px ${FONT}`, main, 4); cut(bottom, 342, `600 54px ${FONT}`, soft, 2); t.needsUpdate = true;
    }
    const hk = hearts + '|' + versus;
    if (hk !== this.lastH) {
      this.lastH = hk; const { g, t } = this.hearts, P = [[.5, .95], [.06, .47], [.06, .24], [.27, .06], [.5, .26], [.73, .06], [.94, .24], [.94, .47]]; g.clearRect(0, 0, 560, 80);
      for (let i = 0; i < MAX_HEARTS; i++) { const on = versus || i < hearts; for (const [d, c] of [[-2.5, '#000'], [0, on ? '#ff3a2c' : '#241c1c']]) { g.beginPath(); P.forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](i * 80 + 9 + x * 62 + d, 9 + y * 62 + d)); g.closePath(); g.fillStyle = c; g.fill(); } }
      t.needsUpdate = true;
    }
  }

  update(t, button, flicker) {
    this.zones.update(t, this.calm); U.uTube.value = flicker; const y = U.uSky.value, z = this.zones.z.haze; this.tubeMat.color.setRGB(y.x * flicker, y.y * flicker, y.z * flicker);
    // Haze takes the average colour of the floor.
    const h = U.uHaze.value.setScalar(0); for (const v of U.uFL.value) h.add(v); h.multiplyScalar(.0060 / U.uFL.value.length); h.x += z.r * flicker; h.y += z.g * flicker; h.z += z.b * flicker;
    const i = button ? this.buttons.findIndex(b => b.side === button.side && b.z === button.z) : -1;
    if (this.lit !== null && this.lit !== i) { this.setDome(this.lit, null); this.lit = null; }
    this.halo.visible = this.halo2.visible = i >= 0; if (i < 0) return;
    const k = KIND[button.kind].c, s = .8 + .5 * Math.sin(t * 9), x = button.side * (X - .35), r = 1 + (t * 1.4 % 1) * .9;
    this.lit = i; this.setDome(i, [k[0] * s, k[1] * s, k[2] * s]); this.halo.material.color.setRGB(...k); this.halo2.material.color.setRGB(...k);
    this.halo.position.set(x, 1.7, button.z); this.halo.scale.setScalar(r);
    this.halo2.position.set(button.side * (X - .2), 1.7, button.z); this.halo2.rotation.y = -button.side * Math.PI / 2;
  }
}
