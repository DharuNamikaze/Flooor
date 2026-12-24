// The tower: one hall, four places. Every zone is the same stone with other weather: daylight, haze and water colours, what grows or
// glows on the stone (limestone.js), what falls or rises through the air, and a few hanging things. All of it is built once while
// loading; changing zone only sets numbers and shows other objects.
import * as THREE from 'three';
import { U, TUBE, LIGHT_GLSL } from './light.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
/** first, last: stage numbers from 0. sky: factor for the daylight. haze: colour of the air. deep, net: water. shaft: beams of light. key, top, ground: lamps on the people. dark: tint of the shadows. splash: drops when a foot slips off a stone. */
export const ZONES = [
  { name: 'The cistern', first: 0, last: 2, tint: '#7fd6de', sky: C(1, 1, 1), haze: C(.0030, .0050, .0055), deep: C(.0035, .010, .0105), net: C(.30, .55, .58), shaft: C(.50, .80, .92), key: C(.788, .888, .905), top: C(.624, .745, .776), ground: C(.0144, .0194, .0232), dark: C(.93, 1, 1.09), splash: [.42, .62, .66] },
  { name: 'The overgrown ruins', first: 3, last: 4, tint: '#b9d46a', sky: C(1.50, 1.24, .62), haze: C(.0062, .0068, .0022), deep: C(.006, .014, .004), net: C(.62, .60, .20), shaft: C(1.10, .98, .42), key: C(1.0, .90, .60), top: C(.78, .78, .50), ground: C(.020, .030, .010), dark: C(.98, 1.03, .93), splash: [.44, .52, .22] },
  { name: 'The storm hall', first: 5, last: 7, tint: '#8fb0e0', sky: C(.50, .66, 1.0), haze: C(.0034, .0050, .0088), deep: C(.003, .006, .011), net: C(.10, .16, .26), shaft: C(.26, .40, .66), key: C(.62, .76, 1.0), top: C(.48, .60, .84), ground: C(.012, .017, .030), dark: C(.88, .98, 1.17), splash: [.40, .54, .80] },
  { name: 'The burning summit', first: 8, last: 9, tint: '#ff9a4a', sky: C(1.05, .60, .34), haze: C(.0125, .0050, .0016), deep: C(.02, .008, .004), net: C(.55, .24, .06), shaft: C(.95, .42, .16), key: C(1.0, .74, .50), top: C(.72, .50, .38), ground: C(.085, .030, .010), dark: C(1.08, .97, .90), splash: [3.2, 1.0, .18] }
];
/** Zone of a campaign floor. */
export const zoneOf = stage => Math.max(0, ZONES.findIndex(z => stage >= z.first && stage <= z.last));
/** Zone of any game: endless burns, versus is fought in the storm, the menu shows the cistern. */
export const zoneFor = (mode, stage = 0) => mode === 'campaign' ? zoneOf(stage) : mode === 'endless' ? 3 : mode === 'versus' ? 2 : 0;

/** Brightness of distant lightning at time t: one soft swell every 9 to 15 seconds. */
export function lightning(t) {
  const n = Math.floor(t / 12), r = (x => x - Math.floor(x))(Math.sin(n * 127.1 + 4.7) * 43758.5453), u = t - n * 12 - 3 - r * 6; // 3 to 9 seconds into each span of 12
  return u < 0 || u > 1.4 ? 0 : (1 - Math.exp(-u * 14)) * Math.exp(-u * 3.6) * (.8 + .2 * Math.cos(u * 17));
}

// ---------- hanging things ----------
const X = 8.95;
/** Small helper: collects triangles with colour, how freely each corner swings (x sway, y phase) and how much it glows by itself. */
class Heap {
  constructor(seed) { this.s = seed; this.p = []; this.n = []; this.c = []; this.w = []; this.i = []; }
  rnd() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  at(p, n, c, sway = 0, phase = 0, glow = 0) { this.p.push(...p); this.n.push(...n); this.c.push(...c); this.w.push(sway, phase, glow); return this.p.length / 3 - 1; }
  /** A leaf folded along its middle: base point, direction of the tip, side direction, outward normal. */
  leaf(b, d, s, n, size, c, sway, phase) {
    const m = (k, w, o) => [0, 1, 2].map(q => b[q] + d[q] * size * k + s[q] * size * w + n[q] * size * o), dk = c.map(v => v * .62), a = this.at(m(0, 0, 0), n, dk, sway, phase), t = this.at(m(1.15, 0, -.10), n, c, sway, phase), nl = n.map((v, q) => v * .9 - s[q] * .45), nr = n.map((v, q) => v * .9 + s[q] * .45);
    const l = this.at(m(.42, -.46, .16), nl, c.map(v => v * 1.15), sway, phase), r = this.at(m(.42, .46, .16), nr, c.map(v => v * .9), sway, phase); this.i.push(a, r, t, a, t, l);
  }
  /** A flat cord through points. */
  cord(pts, width, side, n, c, sway, phase) { let a = -1, b = -1; pts.forEach((p, k) => { const w = width * (1 - .7 * k / pts.length) / 2, x = this.at(p.map((v, q) => v - side[q] * w), n, c, sway(k), phase), y = this.at(p.map((v, q) => v + side[q] * w), n, c, sway(k), phase); if (k) this.i.push(a, b, y, a, y, x); a = x; b = y; }); }
  add(g, m, c, sway, phase, glow = 0) { const f = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); const p = v.toArray(); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.at(p, v.toArray(), c, typeof sway === 'function' ? sway(p) : sway, phase, glow); } for (const k of g.index.array) this.i.push(f + k); }
  geometry() { const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['swing', this.w, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.setIndex(this.i); return g; }
}
const GREEN = [[.050, .105, .016], [.075, .130, .020], [.110, .150, .026], [.034, .078, .018]], AUTUMN = [.21, .13, .025];

function vines() {
  const H = new Heap(41), pick = () => H.rnd() < .05 ? AUTUMN : GREEN[H.rnd() * 4 | 0].map(v => v * (.75 + .5 * H.rnd()));
  // Ivy on the side walls: grows down from the cornice in crooked lines, leaves left and right.
  for (const s of [-1, 1]) for (let k = 0; k < 30; k++) {
    let z = -13.6 + (k + H.rnd()) * 1.32, y = 9.25, a = (H.rnd() - .5) * .5; const tablet = s < 0 && z > -11.6 && z < -6.4, long = tablet ? .5 : 1.8 + 6.2 * H.rnd() ** 1.2, pts = [], ph = H.rnd() * 6; let d = 0;
    while (d < long) { const x = s * (X - .17 - (y > 8.95 ? .22 : 0) - .05 * H.rnd()); pts.push([x, y, z]); a += (H.rnd() - .5) * .7 - a * .22; const st = .25; y -= st * Math.cos(a); z += st * Math.sin(a); d += st;
      for (let j = 0; j < 2; j++) { const q = (H.rnd() - .5) * 2.6 + (j ? .9 : -.9), tip = [0, -Math.cos(q), Math.sin(q)], side = [0, Math.sin(q), Math.cos(q)]; H.leaf([x - s * .03, y, z + (j ? .05 : -.05)], tip, side, [-s, .25, 0], (.25 + .19 * H.rnd()) * (1 - .4 * d / long), pick(), .012 + .02 * H.rnd(), ph + d); } }
    H.cord(pts, .05, [0, 0, 1], [-s, 0, 0], [.040, .034, .018], () => 0, 0);
  }
  // Ferns and grass on the kerb, below the medallions and clear of the tiles.
  for (const s of [-1, 1]) for (let k = 0; k < 24; k++) { const z = -13 + (k + H.rnd()) * 1.11, x = s * (8.72 + .12 * H.rnd()), ph = H.rnd() * 6, big = .8 + .7 * H.rnd() ** 2, n = 5 + H.rnd() * 3 | 0;
    for (let f = 0; f < n; f++) { const g = (f / n - .5) * 2.9 + (H.rnd() - .5) * .4, out = .15 + .3 * H.rnd(), len = big * (.6 + .5 * H.rnd()), c = GREEN[H.rnd() * 3 | 0].map((v, q) => v * (q ? 1 : .6) * (1 + .5 * H.rnd())), pts = []; let last = null;
      for (let j = 0; j <= 3; j++) { const t = j / 3, r = len * t * (.55 + .2 * t); pts.push([x - s * r * out, .06 + len * (t - .52 * t * t) * 1.15, z + Math.sin(g) * r]); if (j) { const d = pts[j].map((v, q) => v - last[q]), l = Math.hypot(...d), u = d.map(v => v / l); for (const e of [-1, 1]) H.leaf(pts[j], [u[0] * .5, u[1] * .5 + .1, u[2] * .5 + e * .8], [-s * .6, .5, 0], [-s * .5, .85, 0], len * .46 * (1.05 - t * .65), c, .05 * t, ph); } last = pts[j]; }
      H.cord(pts, .03, [0, 0, 1], [-s * .4, .8, 0], c.map(v => v * .7), j => .05 * j / 3, ph); } }
  // Lianas and roots from the edges of the openings: these swing.
  for (let i = 0; i < TUBE.n; i++) for (let k = 0; k < 13; k++) {
    const ox = i % 2 ? TUBE.x : -TUBE.x, oz = TUBE.z0 + i * TUBE.step, e = H.rnd() * 4 | 0, x = ox + (e < 2 ? (H.rnd() - .5) * TUBE.len : (e - 2.5) * 2 * TUBE.len / 2), z = oz + (e < 2 ? (e - .5) * TUBE.wide : (H.rnd() - .5) * TUBE.wide), long = 1 + 3.1 * H.rnd() ** 1.4, ph = H.rnd() * 6, root = H.rnd() < .3, pts = [], n = Math.ceil(long / .32);
    for (let j = 0; j <= n; j++) { const t = j / n, y = 11.95 - t * long, sw = .10 * long * t * t; pts.push([x + Math.sin(j * .9 + ph) * .03, y, z + Math.cos(j * .7 + ph) * .03]);
      if (!root && j > 2) for (let q = 0; q < 2; q++) { const g = H.rnd() * 6.28, dx = Math.cos(g), dz = Math.sin(g); H.leaf(pts[j], [dx * .75, -.65, dz * .75], [-dz, 0, dx], [dx * .5, .8, dz * .5], .16 + .13 * H.rnd(), pick(), sw, ph); } }
    H.cord(pts, root ? .07 : .035, [1, 0, 0], [0, 0, 1], root ? [.075, .055, .032] : [.045, .048, .018], j => .10 * long * (j / n) ** 2, ph);
  }
  return H.geometry();
}
/** A chain straight down from (x, y, z). */
function chain(H, x, y, z, n, ph, c = [.050, .052, .058]) { const g = new THREE.TorusGeometry(.085, .024, 4, 8), m = new THREE.Matrix4(), top = y; for (let k = 0; k < n; k++) { m.makeRotationY(k % 2 ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeScale(1, 1.55, 1)).setPosition(x, y - .13 - k * .205, z); H.add(g, m, c.map(v => v * (.8 + .5 * H.rnd())), p => .035 * (top - p[1]) ** 1.5 / 2, ph); } return y - n * .205; }
/** Torn cloths and chains in the wind. */
function cloths() {
  const H = new Heap(5);
  for (const [s, z, w, l] of [[1, -9, 1.9, 6.6], [1, 3, 1.9, 5.9], [-1, -3, 1.9, 6.3], [-1, 9, 1.9, 6.0], [1, 14.8, 1.8, 5.8], [-1, 15, 1.8, 6.4]]) {
    const nx = 8, ny = 16, first = H.p.length / 3, ph = H.rnd() * 6, tears = Array.from({ length: nx + 1 }, () => 1 - .24 * H.rnd());
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, t = j / ny, y = 9 - t * l * tears[i] * (j === ny && i % 2 ? .955 : 1), fold = Math.sin(u * 19 + ph) * .05 * (.4 + t), edge = Math.abs(u - .5) > .40, ring = j === 2 || j === 3 || j === 11, k = .62 + .32 * H.rnd() + .35 * Math.sin(u * 19 + ph);
      H.at([s * (X - .42 + fold), y, z + (u - .5) * w * (1 - .05 * t)], [-s, 0, Math.cos(u * 19 + ph) * .5], (edge || ring ? [.24, .25, .27] : [.030, .058, .125]).map(v => v * k), .30 * t * t + .02 * t, ph + u * 1.6); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = first + j * (nx + 1) + i; H.i.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
    const rod = new THREE.CylinderGeometry(.045, .045, w + .5, 6); H.add(rod, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(s * (X - .42), 9.02, z), [.05, .05, .055], 0, 0);
  }
  for (const [x, z, n] of [[-6.4, -10.7, 13], [6.1, -7.3, 9], [-5.6, 3.3, 15], [5.4, 6.7, 11], [6.9, -3.8, 17], [-7.0, -3.7, 8]]) chain(H, x, 10.6, z, n, H.rnd() * 6);
  return H.geometry();
}
/** Iron fire bowls on chains. */
function bowls() {
  const H = new Heap(23), iron = [.030, .026, .025], bowl = new THREE.SphereGeometry(.62, 14, 5, 0, 6.2832, Math.PI * .56, Math.PI * .44), rim = new THREE.TorusGeometry(.61, .05, 5, 16).rotateX(Math.PI / 2);
  for (const [x, z, n] of [[-6.6, -10.4, 12], [6.6, -7, 14], [-6.6, -.2, 15], [6.6, 3.4, 13], [-6.4, 10.4, 12], [6.4, 17.4, 13]]) {
    const ph = H.rnd() * 6, y = chain(H, x, 10.6, z, n, ph, iron), low = 10.6 - y + .9, sw = .035 * low ** 1.5 / 2, m = new THREE.Matrix4().setPosition(x, y - .45, z); H.add(bowl, m, iron, sw, ph); H.add(rim, m.clone().setPosition(x, y - .53, z), iron.map(v => v * 1.6), sw, ph);
    for (let k = 0; k < 3; k++) { const a = k * 2.094, bar = new THREE.CylinderGeometry(.018, .018, .84, 4), from = new THREE.Vector3(x, y + .05, z), to = new THREE.Vector3(x + Math.cos(a) * .6, y - .52, z + Math.sin(a) * .6), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()); H.add(bar, new THREE.Matrix4().compose(from.add(to).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1)), iron, sw, ph); }
    for (let k = 0; k < 11; k++) { const a = H.rnd() * 6.28, r = .42 * Math.sqrt(H.rnd()), g = new THREE.IcosahedronGeometry(.10 + .08 * H.rnd(), 0); g.setIndex([...Array(g.attributes.position.count).keys()]); H.add(g, new THREE.Matrix4().setPosition(x + Math.cos(a) * r, y - .52 + .08 * H.rnd(), z + Math.sin(a) * r), [2.6, .78, .10], sw, ph, 1); }
    for (let k = 0; k < 9; k++) { const a = k * .7 + H.rnd(), r = .34 * H.rnd(), h = .55 + .55 * H.rnd(), b = [x + Math.cos(a) * r, y - .46, z + Math.sin(a) * r], w = .15 + .08 * H.rnd(), c = Math.cos(a), d = Math.sin(a), hot = [3.0, 1.25, .22], i = H.at([b[0] - d * w, b[1], b[2] + c * w], [0, 1, 0], hot, sw, ph + k, 1), j = H.at([b[0] + d * w, b[1], b[2] - c * w], [0, 1, 0], hot, sw, ph + k, 1), t = H.at([b[0], b[1] + h, b[2]], [0, 1, 0], [1.6, .28, .02], sw + .16, ph + k, 2), u = H.at([b[0] - d * w * 1.1, b[1] + h * .4, b[2] + c * w * 1.1], [0, 1, 0], [2.6, .85, .10], sw + .05, ph + k, 1.4), v = H.at([b[0] + d * w * 1.1, b[1] + h * .4, b[2] - c * w * 1.1], [0, 1, 0], [2.6, .85, .10], sw + .05, ph + k, 1.4); H.i.push(i, j, v, i, v, u, u, v, t); }
  }
  return H.geometry();
}
/** Layout of all hanging things, also usable without a graphics card. Index = zone. */
export const buildProps = () => [null, vines(), cloths(), bowls()];

const VERT = /* glsl */`attribute vec3 color, swing; varying vec3 vC, vL, vH, vN, vP; varying float vG; uniform float uTime, uTube, uWind; uniform vec3 uSky, uHaze, uFL[24], uWL[8];
void main(){ vec3 p=position, n=normal; float t=uTime;
  float a=t*1.25+swing.y, s=swing.x*uWind; p.x+=s*(sin(a)+.5*sin(a*2.3+p.y)); p.z+=s*(cos(a*.83+1.)+.4*sin(a*1.9+p.y*1.4)); if(swing.z>1.) p.y+=.13*sin(t*13.+swing.y*7.)+.09*sin(t*21.+swing.y*3.);
  // Light: the nearest part of the floor, the end wall, and the daylight from above.
  int c=int(clamp(floor(p.x*.25+2.),0.,3.)), r=int(clamp(floor(p.z/4.3333+3.),0.,5.)); vec3 fl=uFL[r*4+c]*.7+(uFL[r*4+1]+uFL[r*4+2])*.25;
  vL=fl*(1.9/(1.+.16*p.y*p.y))+(uWL[0]+uWL[1]+uWL[2]+uWL[3])*(.55*exp(-max(p.z+13.,0.)*.16)); vC=color; vG=swing.z; vN=n; vP=p;
  vec4 v=modelViewMatrix*vec4(p,1.); vH=uHaze*(1.-exp(v.z*.04)); gl_Position=projectionMatrix*v; }`;
const FRAG = /* glsl */`varying vec3 vC, vL, vH, vN, vP; varying float vG; uniform float uTube; uniform vec3 uSky;
void main(){ if(vG>.5){ gl_FragColor=vec4(vC,1.); return; } vec3 n=normalize(vN), V=normalize(cameraPosition-vP); if(dot(n,V)<0.) n=-n; float d=clamp(n.y*.5+.5,0.,1.);
  // Leaves and cloth let some light through.
  gl_FragColor=vec4(vC*(vL*(1.1-.7*d)+vec3(.86,1.,.96)*uSky*(uTube*(.10+.85*d*d)*(.25+.75*smoothstep(0.,10.,vP.y))))+vH,1.); }`;

// ---------- in the air: leaves, rain, embers ----------
const AIR_N = [0, 34, 470, 170];
const AIR_V = /* glsl */`attribute vec4 seed; varying vec2 q; varying vec4 col; varying float kind; uniform float uTime, uZone, uTube; uniform vec3 uSky;
const float N=${TUBE.n}.;
void main(){ q=position.xy*2.; vec4 s=seed; float t; vec3 c; vec4 m; kind=uZone; float i=floor(fract(s.w*97.3)*N); vec2 o=vec2(mod(i,2.)<.5?-${TUBE.x}:${TUBE.x},${TUBE.z0.toFixed(1)}+i*${TUBE.step.toFixed(1)});
  if(uZone<1.5){ // a leaf rocks down
    t=fract(s.z+uTime*(.045+.03*s.x)); float a=uTime*(1.1+s.y)+s.w*40.; c=vec3(o.x+(s.x-.5)*3.+sin(a)*.55,11.6*(1.-t),o.y+(s.y-.5)*1.3+cos(a*.7)*.45);
    vec3 u=normalize(vec3(cos(a),.45*sin(a),sin(a*.6))), v=normalize(cross(u,vec3(.3*sin(a),1.,.2))); c+=(u*position.x+v*position.y)*(.13+.10*s.y); col=vec4(mix(vec3(.10,.14,.02),vec3(.34,.20,.03),s.w)*(uSky*uTube*(.5+.4*abs(v.y))),1.)*smoothstep(0.,.04,t)*smoothstep(1.,.97,t); m=viewMatrix*vec4(c,1.); }
  else if(uZone<2.5){
    if(s.w<.76){ // a drop: a thin streak that is never thinner than a pixel, so it does not flicker
      float k=1.55+.35*s.z; t=fract(uTime*k+s.z*7.); vec2 g=(s.xy-.5)*vec2(3.3,1.4); float y=mix(11.6,-.1,t); c=vec3(o.x+g.x+(11.6-y)*.045,y,o.y+g.y); vec4 a=viewMatrix*vec4(c,1.), b=viewMatrix*vec4(c+vec3(-.03,.62,0.),1.); float w=max(.010,-a.z*.0015); m=mix(a,b,position.y+.5); m.x+=position.x*w*2.; col=vec4(vec3(.42,.52,.66)*(uSky*uTube*.80*min(1.,.010/w*1.6)*step(.05,y)),0.); }
    else { // and its splash on the tiles or the water
      t=uTime*2.6+s.z*9.; float n=floor(t); t-=n; vec2 g=fract(s.xy*7.13+n*vec2(.6180,.7548))-.5; c=vec3(o.x+.5+g.x*3.3,o.y>14.?-.32:.075,o.y+g.y*1.4)+vec3(position.x,0.,-position.y)*(.04+.20*t); m=viewMatrix*vec4(c,1.); col=vec4(vec3(.42,.52,.66)*uSky*uTube*(.55*(1.-t)),0.); kind=2.6; } }
  else { // an ember climbs, wavering
    float k=.05+.06*s.y; t=fract(s.z+uTime*k); float a=uTime*(.6+s.x)+s.w*50.; vec2 g=s.w<.45?vec2(sign(s.x-.5)*8.75,mix(-13.,13.,fract(s.x*31.))):vec2(s.x*2.-1.,s.y*2.-1.)*vec2(8.6,14.); c=vec3(g.x-sign(g.x)*t*1.6+sin(a)*.35,-.1+t*9.5,g.y+cos(a*.8)*.35);
    m=viewMatrix*vec4(c,1.); float w=max(.017+.020*s.y,-m.z*.0016)*smoothstep(1.,4.,-m.z); m.xy+=position.xy*w*2.; col=vec4(vec3(3.4,1.15,.16)*(smoothstep(0.,.03,t)*(1.-t)*(.55+.45*sin(a*7.))),0.); }
  gl_Position=projectionMatrix*m; }`;
const AIR_F = /* glsl */`varying vec2 q; varying vec4 col; varying float kind;
void main(){ float a; if(kind<1.5) a=smoothstep(.05,.0,abs(q.y)-.52*(1.-q.x*q.x)); else if(kind<2.55) a=(1.-abs(q.x))*(1.-q.y*q.y); else if(kind<2.9){ float r=length(q); a=smoothstep(.22,.0,abs(r-.74)); } else a=max(0.,1.-dot(q,q)); if(a<=0.) discard; gl_FragColor=col*a; }`;

/** Hanging things and what is in the air. */
export class Zones {
  constructor(scene) {
    const add = (o, name) => { o.name = name; o.matrixAutoUpdate = false; o.frustumCulled = false; scene.add(o); return o; }, wind = this.wind = { value: 1 };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uTube: U.uTube, uSky: U.uSky, uHaze: U.uHaze, uFL: U.uFL, uWL: U.uWL, uWind: wind } });
    this.props = buildProps().map((g, i) => g && add(new THREE.Mesh(g, mat), 'zone-props-' + i));
    const quad = new THREE.InstancedBufferGeometry(), n = Math.max(...AIR_N), s = new Float32Array(n * 4); quad.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < n * 4; i++) s[i] = (x => x - Math.floor(x))(Math.sin(i * 78.233 + 1.3) * 43758.5453); quad.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); quad.instanceCount = 1;
    this.air = add(new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: AIR_V, fragmentShader: AIR_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uTube: U.uTube, uSky: U.uSky, uZone: U.uZone } })), 'zone-air'); this.air.renderOrder = 3;
    this.k = 0; this.set(0);
  }
  set(k) {
    const z = this.z = ZONES[k]; this.k = k; U.uZone.value = k; U.uSky.value.set(z.sky.r, z.sky.g, z.sky.b); U.uNet.value.set(z.net.r, z.net.g, z.net.b); U.uDeep.value.set(z.deep.r, z.deep.g, z.deep.b); U.uShaft.value.set(z.shaft.r, z.shaft.g, z.shaft.b); U.uDark.value.set(z.dark.r, z.dark.g, z.dark.b);
    this.wind.value = k === 2 ? 1.25 : .5; this.props.forEach((p, i) => { if (p) p.visible = i === k; }); this.air.visible = AIR_N[k] > 0; this.air.geometry.instanceCount = AIR_N[k] || 1;
  }
  /** Once per frame. calm: no lightning. */
  update(t, calm) { if (this.k !== 2) return; const s = this.z.sky, f = calm ? 0 : lightning(t) * 1.5; U.uSky.value.set(s.r * (1 + f), s.g * (1 + f), s.b * (1 + f * .9)); }
}
