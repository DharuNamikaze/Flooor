// A panel of physical LED tiles: used for the floor and for the end wall.
import * as THREE from 'three';
import { U, WALL, TUBE } from './light.js';
import { glassMaps } from './limestone.js'; // stone hook
import { SHADE, FLOOR_SHADE, PEOPLE } from './shadow.js'; // shadow hook
import { MIRROR, MIRROR_GLSL } from './mirror.js'; // mirror hook
import { GORE, GORE_GLSL } from './blood.js';
import { W, L } from '../game/patterns.js';

const VERT = /* glsl */`
attribute vec2 aCell; uniform sampler2D uState; uniform vec2 uGrid; uniform float uSize, uGap, uDepth, uReflect; uniform vec4 uWho[${PEOPLE}]; uniform float uMirY; // shadow hook, mirror hook
varying vec3 vC, vWP, vN; varying vec4 vUvG, vK, vMir; flat varying int vWho; // mirror hook, shadow hook
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec4 s = texelFetch(uState, ivec2(aCell), 0);
  // No two plates are alike: own brightness, a slightly warm or cold tint, own patch and direction of dirt.
  float a = h1(aCell+3.1), b = h1(aCell+17.7), c = h1(aCell+41.3), t = c*6.2832;
  vC = s.rgb*(.91+.15*a)*(1.+vec3(.05,0.,-.05)*(b-.5));
  vUvG = vec4(position.xy+.5, mat2(cos(t),sin(t),-sin(t),cos(t))*position.xy*.42+vec2(b*7.3,a*5.9));
  vec3 p = vec3((aCell.x-(uGrid.x-1.)*.5)*uSize, -(aCell.y-(uGrid.y-1.)*.5)*uSize, s.a)
         + position*vec3(uSize-uGap, uSize-uGap, uDepth);
  vec4 w = modelMatrix*vec4(p,1.); vWP = w.xyz; vN = mat3(modelMatrix)*normal;
  // Is anybody close enough to this tile to darken it? Decided once per corner, so empty tiles skip the work.
  // shadow hook: one bit per person whose shadow can reach this tile
  vWho = 0; vec2 m = w.xz-position.xy*vec2(1.,-1.)*uSize;
  if(uReflect>.5) for(int i=0;i<${PEOPLE};i++) if(uWho[i].w>0. && distance(m,uWho[i].xy)<uWho[i].z+.7) vWho |= 1<<i;
  vK = vec4(.35+.65*fract(b*13.7+a), 0., -position.z*uDepth, c);
  vMir = projectionMatrix*viewMatrix*vec4(w.x,2.*uMirY-w.y,w.z,1.); // mirror hook: where this point's mirror image is on the screen
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const FRAG = /* glsl */`
uniform float uReflect, uTube, uScene; uniform vec3 uSky; uniform sampler2D uWallTex, uFloorTex, uTile, uGrime;
${FLOOR_SHADE}
${MIRROR_GLSL}
${GORE_GLSL}
varying vec3 vC, vWP, vN; varying vec4 vUvG, vK, vMir; flat varying int vWho; // mirror hook, shadow hook
void main(){
  bool isFloor = uReflect > .5;
  if((isFloor ? vN.y : vN.z) < .5){
    // Side of a tile: the rim of the acrylic glows, below it is the black frame.
    float k = smoothstep(.10,.02,vK.z);
    gl_FragColor = vec4(vC*(.34*k+.035)+vec3(.0035)*(1.-k),1.); return;
  }
  vec4 T = texture2D(uTile, vUvG.xy), G = texture2D(uGrime, vUvG.zw);
  float wear = vK.x*(isFloor ? 1. : .4), dust = G.r*wear, scuff = G.g*wear, plate = smoothstep(.4,.6,T.g);
  vec2 n2 = T.ba-.5+(G.ba-.5)*(.16*wear*wear*plate), gore = vec2(0.);
  if(isFloor && uGore>.5){ gore = bloodAt(vWP, uGrime, n2); dust *= 1.-gore.x; scuff *= 1.-gore.x; }
  vec3 N = normalize(isFloor ? vec3(n2.x, .5, -n2.y) : vec3(n2*.5, .5)), V = normalize(vWP-cameraPosition), R = reflect(V, N);
  // Light through the frosted plate, dimmed a little by what lies on it.
  vec3 col = vC*(T.r*1.25*(1.-.20*dust-.55*scuff));
  // shadow hook: strong on idle tiles, weak on coloured ones, so red, green, amber and blue never look like something else
  float lamp = 1., hi = max(vC.r,max(vC.g,vC.b)), sat = smoothstep(.35,.75,(hi-min(vC.r,min(vC.g,vC.b)))/(hi+1e-4))*(1.-.75*uScene);
  if(vWho != 0){ float open = 1.; for(int i=0;i<${PEOPLE};i++) if(((vWho>>i)&1)==1){ vec2 b = bodyShade(vWP,i); open *= 1.-b.x; lamp *= 1.-b.y; }
    col *= (1.-(1.-open)*mix(.92,.42,sat))*(1.-(1.-lamp)*mix(.85,.10,sat)); }
  // Room light on frame, plate and dust.
  col += vec3(.0052,.0060,.0058)*uSky*(.35+T.g*1.3+dust*2.6)*(.25+.75*uTube*lamp)*max(N.y+(isFloor ? 0. : .55),0.);
  // Blood lets a little red through where it is thin, and shines: a smooth film instead of a frosted plate.
  if(gore.x>0.) col = mix(col, col*mix(vec3(.45,.010,.008),vec3(.20,.002,.002),gore.y)+vec3(.24,.0030,.0025)*(.45+.55*lamp)*mix(1.,.62,gore.y), gore.x);
  // Mirror image, broken up by dust and scratches: LED wall and ceiling tubes in the floor, the floor in the LED wall.
  float F = .04+.72*pow(max(0.,1.-max(dot(-V,N),0.)),4.); F *= mix(T.g*(1.-.55*dust-.6*scuff),.8,gore.x);
  vec3 refl = vec3(0.);
  if(isFloor){
    if(R.z < -.01){
      vec3 h = vWP+R*((${WALL.z.toFixed(1)}-vWP.z)/R.z);
      vec2 uv = vec2(h.x/${WALL.w.toFixed(2)}+.5, (${(WALL.y0 + WALL.h).toFixed(2)}-h.y)/${WALL.h.toFixed(2)});
      vec2 m = smoothstep(vec2(-.04),vec2(.04),uv)*smoothstep(vec2(1.04),vec2(.96),uv);
      vec2 g = uv*vec2(${WALL.cols}.,${WALL.rows}.)-.5, f = fract(g); uv = (floor(g)+f*f*(3.-2.*f)+.5)/vec2(${WALL.cols}.,${WALL.rows}.); // rounder than plain filtering
      refl = textureLod(uWallTex, uv, 0.).rgb*(m.x*m.y);
    }
    if(R.y > .05){
      vec2 h = vWP.xz+R.xz*((${TUBE.y}-vWP.y)/R.y); float i = clamp(floor((h.y-(${TUBE.z0.toFixed(1)}))/${TUBE.step.toFixed(1)}+.5),0.,${TUBE.n - 1}.);
      vec2 q = abs(h-vec2(mod(i,2.)<.5 ? -${TUBE.x} : ${TUBE.x}, ${TUBE.z0.toFixed(1)}+i*${TUBE.step.toFixed(1)})); float w = .22+.8*dust; // stone hook: a rectangle of sky
      refl += vec3(1.05,1.42,1.55)*uSky*uTube*(smoothstep(${(TUBE.wide / 2).toFixed(2)}+w,${(TUBE.wide / 2).toFixed(2)}-w,q.y)*smoothstep(${(TUBE.len / 2 + 0.35).toFixed(2)},${(TUBE.len / 2 - 0.35).toFixed(2)},q.x)*.62+.035*exp(-dot(q,q)*.12));
    }
  } else if(R.y < -.02){
    vec2 h = vWP.xz+R.xz*(vWP.y/-R.y), o = max(abs(h)-vec2(7.5,12.5),0.);
    refl = textureLod(uFloorTex, h/vec2(${W}.,${L}.)+.5, 0.).rgb*(exp(-(o.x+o.y)*.8)*smoothstep(.02,.15,-R.y));
  }
  // mirror hook: people stand in front of the wall and the openings, so they hide those reflections too
  float step1 = abs(vWP.y-uMirY); // a tile far above or below the mirror height shows no people
  if(isFloor && uMirOn > .5 && step1 < .55){ vec4 who = people(vWP, vMir, V, n2, clamp(.10+.75*dust+.8*scuff,0.,1.))*smoothstep(.55,.25,step1); refl *= 1.-min(who.a,1.); col = col*(1.-.42*min(who.a,1.)*T.g*(1.-.85*sat))+who.rgb*(F*1.6+.34*T.g*(1.-.6*dust)); }
  if(gore.x>0.) refl = mix(refl, vec3(1.,.10,.08)*dot(refl,vec3(.4,.5,.1)), gore.x*.86); // what blood mirrors is red too
  gl_FragColor = vec4(col+refl*F,1.);
}`;
const toHalf = (() => { const f = new Float32Array(1), b = new Int32Array(f.buffer); return v => { f[0] = v; const x = b[0], e = (x >> 13) & 0x3ffff; return e < 0x1c400 ? 0 : (x >>> 16 & 0x8000) | (e - 0x1c000); }; })(); // small, normal numbers only

export class Panel {
  constructor(cols, rows, size, gap, depth, reflect, renderer) {
    this.cols = cols; this.rows = rows; const n = cols * rows;
    this.rgb = new Float32Array(n * 3);      // what is shown right now
    this.goal = new Float32Array(n * 3);     // what it is heading for
    this.h = new Float32Array(n); this.hv = new Float32Array(n); this.hGoal = new Float32Array(n);
    this.data = new Uint16Array(n * 4);
    this.tex = new THREE.DataTexture(this.data, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0, -0.5);
    const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; ig.attributes = { ...g.attributes };
    const cell = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { cell[i * 2] = i % cols; cell[i * 2 + 1] = Math.floor(i / cols); }
    ig.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); ig.instanceCount = n;
    this.feet = Array.from({ length: 6 }, () => new THREE.Vector4()); // shadow hook: main.js still fills this, shaders use shadow.js now
    const maps = glassMaps(renderer); /* stone hook */ this.blocks = new Map();
    this.mesh = new THREE.Mesh(ig, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uState: { value: this.tex }, uGrid: { value: new THREE.Vector2(cols, rows) }, uSize: { value: size }, uGap: { value: gap * 0.35 }, uDepth: { value: depth },
        uReflect: { value: reflect ? 1 : 0 }, uWallTex: U.uWallTex, uFloorTex: U.uFloorTex, uTube: U.uTube, uSky: U.uSky, uTile: { value: maps.tile }, uGrime: { value: maps.grime }, ...SHADE, ...MIRROR, ...GORE } // shadow hook, mirror hook
    }));
    this.mesh.frustumCulled = false;
  }
  /** Eases towards the goal colours: quick to light up, slower to fade, which leaves a trail. */
  update(dt, up = 42, down = 12) {
    const a = 1 - Math.exp(-dt * up), b = 1 - Math.exp(-dt * down), { rgb, goal, h, hv, hGoal, data } = this;
    const s = Math.min(dt, 1 / 30);
    for (let i = 0, j = 0, k = 0; i < h.length; i++, j += 3, k += 4) {
      // One rate for all three channels, so red fades through dark red and never through pink.
      const r = rgb[j], g = rgb[j + 1], l = rgb[j + 2], R = goal[j], G = goal[j + 1], B = goal[j + 2];
      const q = Math.max(R, G, B) >= Math.max(r, g, l) ? a : b;
      data[k] = toHalf(Math.min(60, rgb[j] = r + (R - r) * q)); data[k + 1] = toHalf(Math.min(60, rgb[j + 1] = g + (G - g) * q)); data[k + 2] = toHalf(Math.min(60, rgb[j + 2] = l + (B - l) * q));
      hv[i] += ((hGoal[i] - h[i]) * 420 - hv[i] * 17) * s; h[i] += hv[i] * s;
      data[k + 3] = toHalf(h[i]);
    }
    this.tex.needsUpdate = true;
  }
  /** Average colour per coarse block, used as light sources. */
  average(out, bc, br, gain = 1) {
    const { cols, rows, rgb } = this, n = cols * rows, id = bc * 100 + br; let b = this.blocks.get(id);
    if (!b) { // which block each tile belongs to never changes: work it out once
      b = { of: new Uint8Array(n), n: new Float32Array(bc * br) }; this.blocks.set(id, b);
      for (let i = 0; i < n; i++) b.n[b.of[i] = Math.floor(Math.floor(i / cols) * br / rows) * bc + Math.floor((i % cols) * bc / cols)]++;
    }
    for (const v of out) v.set(0, 0, 0);
    for (let i = 0, j = 0; i < n; i++, j += 3) { const o = out[b.of[i]]; o.x += rgb[j]; o.y += rgb[j + 1]; o.z += rgb[j + 2]; }
    for (let i = 0; i < out.length; i++) out[i].multiplyScalar(gain / b.n[i]);
  }
}
