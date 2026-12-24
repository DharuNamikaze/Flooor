// Blood: drops that fly, land and leave marks. Three draws at most, and nothing at all while the room is clean.
//  - drops, mist and lumps: one instanced draw, simulated here
//  - the floor: a picture of the whole floor seen from above (one number per spot: how much blood). Marks are painted into it
//    only when something lands; the tile shader (panel.js) reads it, so blood follows the tiles up and down and stops at their seams
//  - the walls: a few flat marks that run down
import * as THREE from 'three';
import { W, L } from '../game/patterns.js';
import { WALL } from './light.js';

const N = 460, STAMPS = 220, MARKS = 28, DOT = 64, SIDE = 8.88, FACE = 8.79, BACK = WALL.z + 0.05; // DOT: pixels per tile. FACE: just in front of the uneven stone
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** For the tile shader. uGore: 0 = the floor is clean, the shader skips everything. */
export const GORE = { uBlood: { value: null }, uGore: { value: 0 } };
/** The blood on one tile spot: bends the surface normal and hands back x = covered 0..1, y = how thick. */
export const GORE_GLSL = /* glsl */`
uniform sampler2D uBlood; uniform float uGore;
vec2 bloodAt(vec3 p, sampler2D noise, inout vec2 slope){
  vec2 q=p.xz/vec2(${W}.,${L}.)+.5, e=vec2(1.3/${W * DOT}.,1.3/${L * DOT}.); float b=texture2D(uBlood,q).r; if(b<.03) return vec2(0.);
  float n=texture2D(noise,p.xz*.37).b-.5+(texture2D(noise,p.xz*1.7).b-.5)*.5, m=smoothstep(.27,.36,b+n*.22);
  if(m<.01) return vec2(0.);
  float x=texture2D(uBlood,q+vec2(e.x,0.)).r-texture2D(uBlood,q-vec2(e.x,0.)).r, y=texture2D(uBlood,q+vec2(0.,e.y)).r-texture2D(uBlood,q-vec2(0.,e.y)).r;
  slope=mix(slope,vec2(-x,y)*.55*smoothstep(1.,.5,b),m); return vec2(m,smoothstep(.32,.85,b));
}`;

const inst = (n, names, buf) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); names.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = 0; return g; };
const buffer = (n, s) => new THREE.InstancedInterleavedBuffer(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage);

export class Blood {
  constructor(scene, renderer = null) {
    this.on = true; this.g = 20; this.ground = () => 0; this.lens = 0; this.seed = 0; this.t = 0; this.wipe = true; this.lamp = { value: 1 }; this.streak = { value: 1 };
    this.p = Array.from({ length: N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, kind: 0, spin: 0, lie: false })); this.i = 0; this.live = 0;
    // ---- drops ----
    this.buf = buffer(N, 8); const solid = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    this.drops = new THREE.Mesh(inst(N, ['aP', 'aV'], this.buf), new THREE.ShaderMaterial({ ...solid, uniforms: { lamp: this.lamp, streak: this.streak },
      vertexShader: `attribute vec4 aP,aV; uniform float streak; varying vec2 q; varying vec3 k; void main(){
        // kind: 0..1 drop (the rest is its random number), 1..2 lump, 2..3 mist (the rest is how old it is)
        vec4 m=viewMatrix*vec4(aP.xyz,1.); q=position.xy; k=vec3(floor(aV.w),fract(aV.w),0.); vec2 v=(viewMatrix*vec4(aV.xyz,0.)).xy; float s=length(v), w=max(aP.w,-m.z*.0011), l=w; vec2 t=vec2(1.,0.);
        if(k.x<.5){ if(s>.01) t=v/s; l=w+min(s*.015*max(streak,.35),.30); w*=inversesqrt(l/max(w,1e-4))*.55+.45; k.z=l/w; } else if(k.x<1.5){ float a=k.y*40.; t=vec2(cos(a),sin(a)); k.z=1.; }
        m.xy+=t*q.x*l+vec2(-t.y,t.x)*q.y*w; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform float lamp; varying vec2 q; varying vec3 k; void main(){
        if(k.x>1.5){ float d=max(0.,1.-dot(q,q)), a=d*d*(1.-k.y)*.5; a*=.6+.4*sin(q.x*5.+q.y*7.+k.y*3.); gl_FragColor=vec4(vec3(.085,.0025,.002)*(.35+.65*lamp)*a,a*.8); return; }
        float r=length(q); if(k.x>.5) r+=.16*sin(atan(q.y,q.x)*3.+k.y*20.)+.10*sin(atan(q.y,q.x)*7.+k.y*50.); else r*=1.+.35*smoothstep(.2,-1.,q.x)*step(1.3,k.z)*abs(q.y); // drops taper towards the tail
        float a=1.-smoothstep(.80,.98,r); if(a<.01) discard; vec3 n=vec3(q,sqrt(max(0.,1.-min(1.,r*r))));
        float hi=pow(max(dot(n,normalize(vec3(-.35,.72,.60))),0.),k.x>.5?18.:34.), rim=pow(1.-n.z,2.);
        vec3 c=(k.x>.5?mix(vec3(.075,.004,.004),vec3(.21,.018,.014),smoothstep(-.4,.9,n.y+sin(q.x*9.+k.y*9.)*.3)):vec3(.19,.003,.002)*(.55+.45*n.y)+vec3(.30,.006,.004)*rim)*(.35+.9*lamp)+vec3(1.,.90,.86)*hi*(.25+.6*lamp);
        gl_FragColor=vec4(c*a,a); }`
    }));
    // ---- marks on the walls ----
    this.marks = buffer(MARKS, 8); this.mark = 0; this.shown = 0;
    this.walls = new THREE.Mesh(inst(MARKS, ['aP', 'aV'], this.marks), new THREE.ShaderMaterial({ ...solid, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60, uniforms: { lamp: this.lamp, now: { value: 0 } },
      vertexShader: `attribute vec4 aP,aV; uniform float now; varying vec2 q; varying vec4 k; void main(){ // aV: which wall, random number, when, smear
        q=position.xy*vec2(1.25,1.); float s=aP.w; k=vec4(aV.y,max(0.,now-aV.z),aV.w,s); q.y=q.y*1.9-.65; vec3 p=aP.xyz; float u=q.x*s, w=q.y*s; p.y+=w; if(abs(aV.x)>.5) p.z+=u; else p.x+=u; vec4 e=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*e; e.xyz*=1.-min(.6,.42/max(.5,-e.z)); vec4 n=projectionMatrix*e; gl_Position.z=n.z/n.w*gl_Position.w; }`, // depth of a point a little nearer: the uneven stone does not cut it, people in front of it do
      fragmentShader: `uniform float lamp; varying vec2 q; varying vec4 k; float h(float n){ return fract(sin(n*91.7+k.x*37.)*4373.7); }
        void main(){ float a=atan(q.y,q.x), s=k.x*6.28, r=length(q*vec2(1.,q.y>0.?1./(1.+k.z*1.2):1.)), e=.40+.07*sin(a*3.+s)+.05*sin(a*8.+s*3.)+.30*pow(abs(sin(a*6.5+s*2.)),14.)+.16*pow(abs(sin(a*4.+s*5.)),20.);
          float b=smoothstep(e,e-.13,r);
          for(int i=0;i<9;i++){ float f=float(i), t=h(f)*6.28, d=.55+.42*h(f+9.); vec2 o=q-vec2(cos(t),sin(t))*d; b=max(b,smoothstep(1.,.55,length(o)/(.022+.055*h(f+20.)))); }
          for(int i=0;i<7;i++){ float f=float(i), x=(h(f+30.)-.5)*.72, len=(.25+1.35*h(f+40.))*(1.-exp(-k.y*(.25+.5*h(f+50.)))), w=.016+.020*h(f+60.), y0=-.18, y=y0-q.y, dx=abs(q.x-x-.012*sin(q.y*9.+f)); // it runs down, slower and slower, a bead at the end
            if(y>0.&&y<len+.05) b=max(b,smoothstep(1.,.5,dx/(w*(.75+.8*smoothstep(len-.10,len,y))))*smoothstep(len+.05,len+.02,y)); }
          if(b<.02) discard; float thick=smoothstep(.45,.1,r); vec3 c=mix(vec3(.26,.006,.005),vec3(.115,.002,.002),thick)*(.45+.7*lamp); c+=vec3(.16,.10,.10)*lamp*pow(max(0.,sin(q.x*17.+s)*sin(q.y*13.+s*2.)),12.)*thick;
          b*=.93; gl_FragColor=vec4(c*b,b); }`
    }));
    for (const m of [this.drops, this.walls]) { m.frustumCulled = m.matrixAutoUpdate = m.visible = false; scene.add(m); } this.drops.renderOrder = 3; this.walls.renderOrder = 1;
    // ---- the picture of the floor ----
    this.queue = []; if (!renderer) return;
    this.rt = new THREE.WebGLRenderTarget(W * DOT, L * DOT, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false }); GORE.uBlood.value = this.rt.texture;
    this.stamps = buffer(STAMPS, 8); this.brush = new THREE.Mesh(inst(STAMPS, ['aP', 'aV'], this.stamps), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 aP,aV; varying vec2 q; varying vec3 k; void main(){ q=position.xy; k=vec3(aV.y,aV.z,aV.w); vec2 t=vec2(cos(aP.w),sin(aP.w)), p=aP.xy+t*q.x*aP.z*aV.x+vec2(-t.y,t.x)*q.y*aP.z; gl_Position=vec4(p/vec2(${W / 2}.,${L / 2}.),0.,1.); }`,
      fragmentShader: `varying vec2 q; varying vec3 k; float h(float n){ return fract(sin(n*91.7+k.y*37.)*4373.7); } // k: how much, random number, splat or soft
        void main(){ float r=length(q), b; if(k.z<.5){ b=max(0.,1.-r*r); b*=b; } else {
          float a=atan(q.y,q.x), s=k.y*6.28, e=.36+.06*sin(a*3.+s)+.05*sin(a*7.+s*3.)+.34*pow(abs(sin(a*5.5+s*2.)),16.)+.2*pow(abs(sin(a*4.+s*5.)),24.); b=smoothstep(e+.05,e-.22,r);
          for(int i=0;i<12;i++){ float f=float(i), t=h(f)*6.28, d=.45+.5*h(f+9.), w=.02+.06*h(f+20.); vec2 o=q-vec2(cos(t),sin(t))*d; b=max(b,smoothstep(1.2,.4,length(o)/w)); } }
        gl_FragColor=vec4(b*k.x,0.,0.,1.); }`
    })); this.brush.frustumCulled = this.brush.matrixAutoUpdate = false; this.cam = new THREE.Camera(); this.old = new THREE.Color();
  }
  /** A clean room. */
  reset() { for (const p of this.p) p.life = 0; this.queue.length = 0; this.wipe = true; this.mark = this.shown = 0; this.lens = 0; this.g = 20; this.live = 0; this.ground = () => 0; GORE.uGore.value = 0; this.drops.visible = this.walls.visible = false; }

  add(x, y, z, vx, vy, vz, size, kind = 0, life = 7) { const p = this.p[this.i]; this.i = (this.i + 1) % N; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.size = size; p.kind = kind; p.life = p.max = life; p.spin = Math.random(); p.lie = false; this.live ||= 1; }
  /** A jet of drops: from a point, along a direction (its length is the speed), spread 0 = a line, 1 = all around. */
  jet(x, y, z, dx, dy, dz, n, spread = 0.35, size = 0.018) {
    if (!this.on) return; const v = Math.hypot(dx, dy, dz) || 1;
    for (let i = 0; i < n; i++) { const k = rnd(0.3, 1.05), a = Math.random() * 6.283, u = rnd(-1, 1), c = Math.sqrt(1 - u * u) * spread * v; this.add(x + rnd(-0.05, 0.05), y + rnd(-0.05, 0.05), z + rnd(-0.05, 0.05), dx * k + Math.cos(a) * c, dy * k + u * spread * v, dz * k + Math.sin(a) * c, size * (Math.random() < 0.18 ? rnd(1.1, 1.9) : rnd(0.3, 1))); }
  }
  /** A red cloud that hangs in the air for a moment. */
  mist(x, y, z, n, r = 0.4) { if (this.on) for (let i = 0; i < n; i++) this.add(x + rnd(-r, r) * 0.5, y + rnd(-r, r) * 0.5, z + rnd(-r, r) * 0.5, rnd(-1, 1) * r * 2.4, rnd(0, 1) * r * 2.6, rnd(-1, 1) * r * 2.4, rnd(0.6, 1.2) * r, 2, rnd(0.5, 1.1)); }
  /** Dark wet lumps that bounce and stay where they stop. */
  lumps(x, y, z, n, v = 5, up = 6) { if (this.on) for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = v * rnd(0.3, 1); this.add(x, y, z, Math.cos(a) * s, up * rnd(0.4, 1), Math.sin(a) * s, rnd(0.022, 0.05), 1, 60); } }
  /** A mark on the floor. long: stretched along the angle. soft: a blob that adds up into a pool; else a splat with spikes. */
  stamp(x, z, r, { much = 0.8, angle = Math.random() * 6.283, long = 1, soft = false } = {}) { if (this.on && this.queue.length < STAMPS && Math.abs(x) < W / 2 + 0.3 && Math.abs(z) < L / 2 + 0.3) this.queue.push([x, z, r, angle, long, much, Math.random(), soft ? 0 : 1]); }
  /** A mark on a wall. wall: -1 left, 1 right, 0 the end wall; at: position along it. */
  onWall(wall, at, y, r, smear = 0) { if (!this.on || y < 0.35 || y > 9.5 || (wall ? Math.abs(at) > 13 : Math.abs(at) > 8.4)) return; const j = this.mark % MARKS; this.mark++; this.marks.array.set([wall ? wall * FACE : at, y, wall ? at : BACK, r, wall, Math.random(), this.t, smear], j * 8); this.marks.needsUpdate = true; this.shown = Math.min(MARKS, this.mark); }
  /** Drops on the lens. */
  splash(k) { if (this.on) { if (this.lens < 0.15) this.seed = Math.random() * 50; this.lens = Math.max(this.lens, k); } }

  /** dt: seconds of the picture (slow motion included), real: seconds of the player. */
  update(dt, real = dt) {
    this.t += dt; this.lens = Math.max(0, this.lens - real * 0.34); if (this.lens < 0.02) this.lens = 0;
    const B = this.buf.array; let n = 0;
    for (const p of this.p) {
      if (p.life <= 0) continue; if ((p.life -= dt) <= 0) continue;
      if (p.kind === 2) { const f = Math.exp(-dt * 2.6); p.vx *= f; p.vy *= f; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.x = clamp(p.x, -SIDE, SIDE); p.z = Math.max(p.z, BACK); p.size += dt * 0.35; }
      else if (p.lie) p.y = this.ground(p.x, p.z) + p.size * 0.5;
      else {
        p.vy -= this.g * dt; if (this.g < 5) { const f = Math.exp(-dt * 0.9); p.vx *= f; p.vy *= f; p.vz *= f; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const v = Math.hypot(p.vx, p.vz), side = Math.abs(p.x) > SIDE ? Math.sign(p.x) : 0;
        if (side || p.z < BACK) { if (p.kind === 0) { if (p.size > 0.013 && this.mark < MARKS) this.onWall(side, side ? p.z : p.x, p.y, p.size * rnd(5, 10)); p.life = 0; continue; } if (side) { p.x = side * SIDE; p.vx *= -0.3; } else { p.z = BACK; p.vz *= -0.3; } }
        const g = this.ground(clamp(p.x, -W / 2, W / 2), clamp(p.z, -L / 2, L / 2)); if (p.y < -20) { p.life = 0; continue; }
        if (p.y < g + p.size * 0.5 && p.vy <= 0 && p.y > g - 1.5) {
          const hard = clamp(-p.vy / 9, 0.3, 1.5), long = clamp(1 + v / Math.max(2, -p.vy) * 0.9, 1, 3.2), angle = Math.atan2(p.vz, p.vx);
          if (p.kind === 0) { this.stamp(p.x, p.z, p.size * (2.8 + 2.4 * hard) * (p.size > 0.017 ? 1.9 : 1), { much: 0.95, angle, long, soft: p.size <= 0.017 }); p.life = 0; continue; }
          this.stamp(p.x, p.z, 0.13, { angle, long }); if (-p.vy < 2.5) { p.lie = true; p.vx = p.vy = p.vz = 0; } else { p.y = g + p.size * 0.5; p.vy *= -0.32; p.vx *= 0.5; p.vz *= 0.5; }
        }
      }
      const j = n++ * 8; B[j] = p.x; B[j + 1] = p.y; B[j + 2] = p.z; B[j + 3] = p.size; B[j + 4] = p.vx; B[j + 5] = p.vy; B[j + 6] = p.vz; B[j + 7] = p.kind + Math.min(0.999, p.kind === 2 ? 1 - p.life / p.max : p.spin);
    }
    this.live = n; this.drops.visible = n > 0; this.drops.geometry.instanceCount = n; if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * 8); this.buf.needsUpdate = true; }
    this.walls.visible = this.shown > 0; this.walls.geometry.instanceCount = this.shown; this.walls.material.uniforms.now.value = this.t;
  }
  /** Paints what has landed since the last picture. Call once per drawn frame, before the scene. */
  paint(r) {
    const n = this.queue.length; if (!this.rt || !this.wipe && !n) return;
    const old = r.getRenderTarget(), auto = r.autoClear, a = r.getClearAlpha(); r.setRenderTarget(this.rt); r.autoClear = false;
    if (this.wipe) { r.getClearColor(this.old); r.setClearColor(0, 1); r.clear(true, false, false); r.setClearColor(this.old, a); this.wipe = false; }
    if (n) { this.queue.forEach(([x, z, s, w, l, m, d, k], i) => this.stamps.array.set([x, z, s, w, l, m, d, k], i * 8)); this.stamps.needsUpdate = true; this.brush.geometry.instanceCount = n; r.render(this.brush, this.cam); this.queue.length = 0; GORE.uGore.value = 1; }
    r.setRenderTarget(old); r.autoClear = auto;
  }
  /** For the hidden first frame that makes the graphics driver build every shader. */
  warm(n) { this.drops.geometry.instanceCount = this.walls.geometry.instanceCount = n; if (n) this.queue.push([99, 99, 0.1, 0, 1, 0, 0, 0]); else GORE.uGore.value = 0; }
}
