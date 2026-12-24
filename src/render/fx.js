// Embers, falling crates, light haze, energy bolts, dust. Only what is alive is simulated and uploaded.
import * as THREE from 'three';
import { W, L } from '../game/patterns.js';
import { U, WALL } from './light.js';
import { bakeTexture } from './bake.js';

const N = 900, S = 12, add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const CLEAR = [0.1, 1.5, 1.1], LOW = [1.7, 1.1, 0.1], OPEN = [0.08, 1.5, 0.3], DEBRIS = [[2.6, 0.1, 0.05], [2.6, 1.3, 0.3], [1.6, 1.8, 1.8]];

// Heavy steel crate with glowing red slots. rgb: paint and steel (square root of the real value), a: glow.
const CRATE = /* glsl */`
float bx(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec4 tex(vec2 uv){
  vec2 p=uv-.5, q=abs(p); float n=fbm(uv,8.,5), fine=vnoise(uv*128.,128.), sc=scratches(uv,9.,.6,.0011);
  float frame=smoothstep(.372,.38,max(q.x,q.y)), dg=min(abs(p.x-p.y),abs(p.x+p.y))*.7071, brace=(1.-smoothstep(.036,.042,dg))*(1.-frame);
  float hub=1.-smoothstep(.0,.008,bx(p,vec2(.15),.02));
  vec3 c=mix(vec3(.030,.032,.036),vec3(.062,.060,.060),n);
  c*=.72+.28*smoothstep(.0,.03,abs(fract(uv.y*9.)-.5)-.06);                                     // corrugated sheet
  vec3 steel=mix(vec3(.10,.10,.105),vec3(.19,.185,.18),n)*(.86+.28*fine);
  c=mix(c,steel,max(max(frame,brace),hub));
  float hz=step(.5,fract((uv.x+uv.y)*11.)); c=mix(c,mix(vec3(.018),vec3(.42,.25,.02),hz)*(.6+.6*n),frame*smoothstep(.405,.409,q.y)*(1.-smoothstep(.468,.472,q.y))*(1.-smoothstep(.34,.345,q.x)));
  float ao=1.-.6*(1.-frame)*smoothstep(.31,.375,max(q.x,q.y)); ao*=1.-.5*(1.-max(max(brace,frame),hub))*(1.-smoothstep(.04,.085,dg)); c*=ao;
  c+=vec3(.30,.28,.26)*frame*(1.-smoothstep(.0,.012,.5-max(q.x,q.y)))*(.35+.65*n);              // worn bright edges
  c=mix(c,vec3(.34,.32,.30),sc*.45);
  vec2 b=q-vec2(.436); float bolt=1.-smoothstep(.020,.024,length(b)); c=mix(c,vec3(.27)*(.6+.8*smoothstep(.02,-.02,b.y+b.x)),bolt);
  float rust=smoothstep(.6,.78,fbm(uv+.37,5.,5)); c=mix(c,c*vec3(1.1,.55,.34),rust*.65);
  float slots=0.; for(int i=-1;i<=1;i++) slots=max(slots,1.-smoothstep(-.004,.004,bx(p-vec2(0.,float(i)*.072),vec2(.108,.02),.012)));
  float strip=(1.-smoothstep(.0,.006,abs(max(q.x,q.y)-.366)-.0065))*(1.-smoothstep(.30,.31,min(q.x,q.y)));
  float glow=max(slots,strip); c*=1.-.8*glow; return vec4(sqrt(c),glow);
}`;

export class Fx {
  constructor(scene, floor, renderer) {
    // ---- embers: camera-facing streaks stretched along their motion; big ones are tumbling tile chips ----
    this.p = Array.from({ length: N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, b: 0, size: 0, grav: 0, spin: 0 })); this.i = 0; this.top = 0; this.grain = 1; // size of all sparks: smaller when a death scene brings the camera close
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * S), S).setUsage(THREE.DynamicDrawUsage);
    ['aP', 'aV', 'aC'].forEach((n, i) => sg.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4))); sg.instanceCount = 0;
    // Premultiplied: embers only add light (alpha 0), chips are solid (alpha 1).
    this.vox = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aP,aV,aC; varying vec2 q; varying vec4 c; varying float chip;
        void main(){ vec4 m=viewMatrix*vec4(aP.xyz,1.); q=position.xy; c=aC; chip=step(aC.w,-.5); vec3 v=(viewMatrix*vec4(aV.xyz,0.)).xyz;
          float s=length(v.xy), w=max(aP.w*.29,-m.z*.0018); vec2 t=s>.01?v.xy/s:vec2(1.,0.), n=vec2(-t.y,t.x);
          float l=w+min(s*.022,.9)*.5;
          if(chip>.5){ float a=aV.w*2.6, f=cos(aV.w*4.3); t=vec2(cos(a),sin(a)); n=vec2(-t.y,t.x)*(.12+.88*abs(f)); w=l=aP.w*.45; chip=f>0.?1.:2.; }
          else m.xy-=t*(l-w); // the head stays where the ember is, the tail trails behind
          m.xy+=t*q.x*l+n*q.y*w; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `varying vec2 q; varying vec4 c; varying float chip;
        void main(){ if(chip>.5){ // a torn-off LED tile: glowing lens in a black tray, bare tray from behind; it dies out while it falls
            float e=max(abs(q.x),abs(q.y)), lens=1.-smoothstep(.72,.8,e); vec3 tray=vec3(.045,.05,.052)*(.6+.8*smoothstep(.86,.94,e));
            gl_FragColor=vec4(chip>1.5?tray*(.7+.3*lens)+c.rgb*.02:mix(tray+c.rgb*.05,c.rgb*(1.1-.5*dot(q,q))+.02,lens),1.); return; }
          float tail=smoothstep(-1.,.75,q.x)*(1.-smoothstep(.7,1.,q.x)), y=1.-q.y*q.y, core=y*y*y*tail; float hot=max(c.r,max(c.g,c.b));
          gl_FragColor=vec4(c.rgb*core*2.6+vec3(1.,.82,.6)*hot*core*core*core*c.a,0.); }`
    }));
    this.vox.frustumCulled = this.vox.matrixAutoUpdate = this.vox.visible = false; scene.add(this.vox);

    // ---- heat haze around burning areas: only on the outer border, so no glass walls between tiles ----
    const cp = [], cn = [], ci = []; [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([x, z], k) => { for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { cp.push(x * 0.5 + z * s * 0.5, y, z * 0.5 - x * s * 0.5); cn.push(x, z); } ci.push(...[0, 1, 2, 0, 2, 3].map(i => i + k * 4)); });
    const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); ig.setAttribute('aSide', new THREE.Float32BufferAttribute(cn, 2)); ig.setIndex(ci);
    const cell = new Float32Array(W * L * 2); for (let i = 0; i < W * L; i++) { cell[i * 2] = i % W; cell[i * 2 + 1] = Math.floor(i / W); }
    ig.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); ig.instanceCount = W * L;
    this.curtain = new THREE.Mesh(ig, new THREE.ShaderMaterial({
      ...add, side: THREE.DoubleSide, uniforms: { s: { value: floor.tex }, uTime: U.uTime, uPulse: U.uPulse },
      vertexShader: `attribute vec2 aCell,aSide; uniform sampler2D s; uniform float uPulse; varying vec3 c; varying vec2 q,ends;
        float hot(vec4 t){ return clamp((t.r-t.g*2.2-.5)*.5,0.,1.); }
        vec4 at(vec2 n){ return n.x<0.||n.y<0.||n.x>${W - 0.5}||n.y>${L - 0.5}?vec4(0.):texelFetch(s,ivec2(n),0); }
        float open(vec2 n){ vec4 t=at(n); return clamp(1.-hot(t)-max(max(t.g,t.b)-.3,0.)*4.,0.,1.); } // no red haze towards a pad: it would turn the green yellow
        void main(){ vec4 t=texelFetch(s,ivec2(aCell),0); float h=hot(t); if(h>.02) h*=open(aCell+aSide); if(h<.02){ gl_Position=vec4(0.,0.,-9.,1.); return; }
          vec2 a=vec2(aSide.y,-aSide.x), l=aCell-a, r=aCell+a; ends=clamp(vec2(hot(at(l))*open(l+aSide),hot(at(r))*open(r+aSide))/h,0.,1.); // where the border turns a corner the haze thins out
          c=vec3(1.7,.05,.03)*h; q=vec2(dot(position.xz,a)*2.,position.y); vec3 p=position*vec3(1.,.6+.6*h+.25*uPulse,1.); p.x+=aCell.x-${W / 2 - 0.5}; p.z+=aCell.y-${L / 2 - 0.5}; p.y+=t.a; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'varying vec3 c; varying vec2 q,ends; void main(){ vec2 e=1.-(1.-ends)*smoothstep(0.,1.,vec2(-q.x,q.x)); float a=max(0.,1.-q.y); gl_FragColor=vec4(c*a*a*a*.3*e.x*e.y,1.); }'
    }));
    this.curtain.frustumCulled = this.curtain.matrixAutoUpdate = false; scene.add(this.curtain);

    // ---- pad light: a real little volume of haze, marched in five steps, so it has no walls and no edges ----
    const vg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const haze = () => { const m = new THREE.Mesh(vg, new THREE.ShaderMaterial({
      ...add, side: THREE.BackSide, uniforms: { c: { value: new THREE.Color() }, k: { value: 1 }, pw: { value: 1.7 }, uTime: U.uTime, f: U.uFloorTex },
      vertexShader: 'varying vec3 p; flat varying vec3 ro,sc,o; void main(){ p=position; o=modelMatrix[3].xyz; sc=vec3(modelMatrix[0].x,modelMatrix[1].y,modelMatrix[2].z); ro=(cameraPosition-modelMatrix[3].xyz)/sc; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 p; flat varying vec3 ro,sc,o; uniform vec3 c; uniform float k,pw,uTime; uniform sampler2D f;
        void main(){ vec3 d=p-ro; d+=vec3(lessThan(abs(d),vec3(1e-5)))*1e-5; vec3 a=(vec3(-.5,0.,-.5)-ro)/d, b=(vec3(.5,1.,.5)-ro)/d, lo=min(a,b); float t=clamp(max(lo.x,max(lo.y,lo.z)),0.,1.), dt=(1.-t)*.2, s=0.; t+=dt*.5;
          for(int i=0;i<5;i++){ vec3 q=ro+d*t; float e=max(1.-4.*dot(q.xz,q.xz),0.); s+=e*e*1.5*pow(max(0.,1.-q.y),pw)*(.8+.2*sin(q.y*11.-uTime*2.6+q.x*7.+q.z*5.)); t+=dt; }
          float len=length(d*sc)*dt, a2=k*s*len/(1.+len*.9);
          // Green light over a red or amber tile would look like a different warning colour, so thin the haze where such a tile lies behind it.
          if(d.y<0.){ vec2 h=(ro+d*(ro.y/-d.y)).xz*sc.xz+o.xz; vec2 uv=h/vec2(16.,26.)+.5; if(all(lessThan(abs(uv-.5),vec2(.5)))){ vec3 b=texture2D(f,uv).rgb; a2*=1.-.85*smoothstep(.12,.6,b.r-b.g*.5-b.b*.3); } }
          gl_FragColor=vec4(c*a2,1.); }`
    })); m.visible = false; scene.add(m); return m; };
    this.pillars = Array.from({ length: 8 }, haze);
    this.beams = Array.from({ length: 8 }, () => { const m = haze(); m.life = 0; m.material.uniforms.pw.value = 0.6; return m; });

    // ---- falling crates: one instanced draw, lit by the floor under them ----
    this.meteors = Array.from({ length: 18 }, () => ({ life: 0, max: 1, y: 99, d: null }));
    const cg = new THREE.InstancedBufferGeometry(), bg = new THREE.BoxGeometry(1, 1, 1); cg.index = bg.index; cg.attributes = { ...bg.attributes }; cg.instanceCount = 0;
    this.crate2 = new THREE.InstancedBufferAttribute(new Float32Array(18 * 2), 2).setUsage(THREE.DynamicDrawUsage); this.crate = new THREE.InstancedBufferAttribute(new Float32Array(18 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    cg.setAttribute('aP', this.crate); cg.setAttribute('aR', this.crate2);
    this.crates = new THREE.Mesh(cg, new THREE.ShaderMaterial({
      uniforms: { t: { value: renderer ? bakeTexture(renderer, { size: 512, glsl: CRATE }) : null }, f: U.uFloorTex, uPulse: U.uPulse },
      vertexShader: `attribute vec4 aP; attribute vec2 aR; uniform sampler2D f; varying vec2 u; varying vec3 n,w,g; varying float heat;
        void main(){ float a=aR.x, b=aR.y; mat3 m=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a))*mat3(1.,0.,0.,0.,cos(b),sin(b),0.,-sin(b),cos(b));
          u=uv; n=m*normal; w=m*position*aP.w+aP.xyz; heat=smoothstep(11.,1.,aP.y);
          g=texture2D(f,clamp(vec2(aP.x/${W}.+.5,aP.z/${L}.+.5),.03,.97)).rgb*exp(-max(w.y,0.)*.28); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform sampler2D t; uniform float uPulse; varying vec2 u; varying vec3 n,w,g; varying float heat;
        void main(){ vec4 a=texture2D(t,u); vec3 c=a.rgb*a.rgb, N=normalize(n), v=normalize(cameraPosition-w);
          vec3 h=normalize(v+vec3(0.,1.,.25)); float sp=pow(max(dot(N,h),0.),24.);
          vec3 e=vec3(.95,1.,.98)*(.16+1.5*max(N.y,0.)+.42*max(N.z,0.)*(.6+.4*N.x))+g*(1.6-1.2*N.y)+vec3(1.1,.06,.03)*(.35+.5*heat)*(.6+.4*sqrt(a.r));
          c=c*e*.8+sp*c*4.; // the red term in e is its own glow spilling over the steel, so it always reads as danger
          c+=vec3(3.4,.1,.04)*a.a*(.75+.35*uPulse+.5*heat); gl_FragColor=vec4(c,1.); }`
    }));
    this.crates.frustumCulled = this.crates.matrixAutoUpdate = this.crates.visible = false; scene.add(this.crates);

    this.bolts = [];
    this.arrow = [0, 1].map(() => {
      const s = new THREE.Shape(); s.moveTo(0, 0.5); s.lineTo(0.42, -0.2); s.lineTo(0.2, -0.2); s.lineTo(0, 0.14); s.lineTo(-0.2, -0.2); s.lineTo(-0.42, -0.2); s.closePath();
      const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); // lies flat, points to +z
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, forceSinglePass: true, color: new THREE.Color(0.3, 2.4, 0.7), depthTest: false, transparent: true })); m.renderOrder = 5; m.visible = false; scene.add(m); return m;
    });

    // ---- dust: brightest right under the tube lights and close to lit tiles; a few motes drift out of focus near the lens ----
    const dn = 420, dp = new Float32Array(dn * 3); for (let i = 0; i < dn; i++) { dp[i * 3] = (Math.random() - 0.5) * 17; dp[i * 3 + 1] = Math.random() * 10; dp[i * 3 + 2] = (Math.random() - 0.5) * 30; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ ...add, uniforms: { uTime: U.uTime, f: U.uFloorTex },
      vertexShader: `uniform float uTime; uniform sampler2D f; varying vec3 c; void main(){ vec3 p=position; float r=fract(p.x*7.); p.y=mod(p.y+uTime*(.05+r*.1)+sin(uTime*.4+p.x*3.)*.2,10.); p.x+=sin(uTime*.23+p.z)*.6; p.z+=sin(uTime*.17+p.y)*.4;
        float i=clamp(floor((p.z+12.5)/7.),0.,4.); vec2 q=vec2(p.x-(mod(i,2.)<.5?-3.6:3.6),p.z+9.-i*7.); q.x*=.55; float down=10.-p.y, beam=exp(-dot(q,q)/(.7+down*down*.09))*exp(-down*.17);
        vec3 g=texture2D(f,clamp(vec2(p.x/16.+.5,p.z/26.+.5),.02,.98)).rgb; vec4 m=viewMatrix*vec4(p,1.); float z=max(-m.z,.3), blur=smoothstep(4.5,1.,z), s=clamp((10.+12.*r)/z,1.3,3.4)+blur*13.;
        c=(vec3(.8,.9,.86)*beam*1.2+(g+.05)*exp(-p.y*.3)*.42)*(.35+.65*r)*mix(1.,.07,blur); gl_PointSize=s; gl_Position=projectionMatrix*m; }`,
      fragmentShader: 'varying vec3 c; void main(){ vec2 d=gl_PointCoord-.5; float a=max(0.,1.-4.*dot(d,d)); gl_FragColor=vec4(c*a*(.4+a),1.); }' }));
    this.dust.frustumCulled = this.dust.matrixAutoUpdate = false; scene.add(this.dust);
  }

  spark(x, y, z, vx, vy, vz, c, size = 0.12, life = 0.7, grav = 18) {
    const p = this.p[this.i]; if (++this.i > this.top) this.top = this.i; if (this.i >= N) this.i = 0;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.r = c[0]; p.g = c[1]; p.b = c[2]; p.size = size; p.life = p.max = life; p.grav = grav; p.spin = Math.random() * 6;
  }
  burst(x, y, z, c, n = 24, sp = 7, size = 0.14, up = 6) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = sp * (0.3 + Math.random() * 0.7); this.spark(x, y, z, Math.cos(a) * s, up * (0.3 + Math.random()), Math.sin(a) * s, c, Math.min(0.19, size * (0.5 + Math.random())), 0.45 + Math.random() * 0.6); } }
  beam(x, z, c) { const b = this.beams.reduce((a, o) => o.life < a.life ? o : a); b.life = 1; b.position.set(x, 0.1, z); b.material.uniforms.c.value.setRGB(...c); }
  meteor(d) { const m = this.meteors.reduce((a, o) => o.life < a.life ? o : a); m.life = m.max = d.dur; m.y = 11; m.d = d; }
  bolt(x, z, tx, ty, done) { this.bolts.push({ x, z, tx, ty, t: 0, done }); }
  /** The boss wall blows apart: tumbling tile chips and a shower of embers. */
  shatter() { for (let i = 0; i < 520; i++) { const x = (Math.random() - 0.5) * WALL.w, y = WALL.y0 + Math.random() * WALL.h, k = Math.random(); this.spark(x, y, WALL.z + 0.4, (Math.random() - 0.5) * 12, Math.random() * 9 - 1, 5 + Math.random() * 20, DEBRIS[k < 0.6 ? 0 : k < 0.85 ? 1 : 2], i % 2 ? 0.1 + Math.random() * 0.08 : 0.25 + Math.random() * 0.45, 1.4 + Math.random() * 1.5, 14); } }
  /** For the hidden first frame that makes the graphics driver build every shader. */
  warm(n) { this.vox.geometry.instanceCount = this.crates.geometry.instanceCount = n; }
  reset() { for (const m of this.meteors) m.life = 0; this.crates.visible = false; this.bolts = []; }

  update(dt, wdt, world, t, onLand) {
    // Embers: skip dead ones, pack live ones to the front of the buffer, upload only that part.
    const B = this.buf.array; let n = 0, last = 0;
    for (let i = 0; i < this.top; i++) {
      const p = this.p[i]; if (p.life <= 0) continue; if ((p.life -= dt) <= 0) continue; last = i + 1;
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.06 && p.vy < 0) { p.y = 0.06; p.vy *= -0.42; p.vx *= 0.7; p.vz *= 0.7; }
      if (p.x > 8.7 || p.x < -8.7) { p.x = p.x > 0 ? 8.7 : -8.7; p.vx *= -0.5; }
      const k = p.life / p.max, j = n++ * S, f = (p.size > 0.2 ? k * k * k : k) * (0.8 + 0.2 * Math.sin(t * 40 + p.spin * 9)); // embers flicker while they cool
      B[j] = p.x; B[j + 1] = p.y; B[j + 2] = p.z; B[j + 3] = p.size * Math.min(1, k * 2.2) * this.grain; B[j + 4] = p.vx; B[j + 5] = p.vy; B[j + 6] = p.vz; B[j + 7] = p.spin + t; B[j + 8] = p.r * f; B[j + 9] = p.g * f; B[j + 10] = p.b * f; B[j + 11] = p.size > 0.2 ? -1 : 2.2 * k * k; // below zero: a tile chip, not an ember
    }
    if (last < this.top) { this.top = last; if (this.i > last) this.i = last; } // reuse low slots, so the loop stays short
    this.vox.visible = n > 0; this.vox.geometry.instanceCount = n; if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * S); this.buf.needsUpdate = true; }

    for (let i = 0; i < 8; i++) {
      const m = this.pillars[i], q = world?.pads[i]; m.visible = !!q; if (!q) continue;
      const taken = q.state === 'taken', low = q.max < Infinity && q.life < 2.5 && !taken, f = taken ? 1 - q.t / 0.8 : Math.min(1, q.t * 4) * (low ? 0.55 + 0.45 * Math.sin(t * 18) : 1), u = m.material.uniforms, c = low ? LOW : q.charge > 0 || taken ? CLEAR : OPEN;
      m.position.set(q.x, 0.12, q.z); m.scale.set(2.5, taken ? 9 * Math.max(0, f) + 0.1 : 5 + q.charge * 4, 2.5); u.c.value.setRGB(c[0], c[1], c[2]); u.k.value = Math.max(0, f) * (taken ? 0.36 : 0.62 + q.charge * 0.35);
    }
    for (const b of this.beams) { if (b.life > 0) b.life -= dt * 2.6; b.visible = b.life > 0; if (b.visible) { b.scale.set(0.5 + b.life * 1.7, 11, 0.5 + b.life * 1.7); b.material.uniforms.k.value = b.life * 0.42; } }
    let mc = 0;
    for (const m of this.meteors) if (m.life > 0) {
      m.life -= wdt; const d = m.d; if (m.life <= 0) { onLand(d); continue; }
      const k = 1 - m.life / m.max, f = Math.max(0, (k - 0.35) / 0.65), y = d.size / 2 + (1 - f * f) * 11, j = mc++; m.y = y;
      this.crate.setXYZW(j, d.x, y, d.z, d.size * 0.92); this.crate2.setXY(j, (1 - k) * 0.9, (1 - k) * 0.28); // heavy: it barely turns and lands square
      if (k > 0.4 && Math.random() < dt * 60) this.spark(d.x + (Math.random() - 0.5) * d.size, y + d.size / 2, d.z + (Math.random() - 0.5) * d.size, 0, 3, 0, [2.6, 0.5, 0.1], 0.13, 0.5, 0);
    }
    this.crates.visible = mc > 0; this.crates.geometry.instanceCount = mc; if (mc) this.crate.needsUpdate = this.crate2.needsUpdate = true;
    if (this.bolts.length) {
      for (const b of this.bolts) {
        b.t += dt * 2.6; const k = Math.min(1, b.t), x = b.x + (b.tx - b.x) * k, z = b.z + (WALL.z - b.z) * k, y = 1 + (b.ty - 1) * k + Math.sin(k * Math.PI) * 2.5;
        for (let i = 0; i < 6; i++) this.spark(x, y, z, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, [0.3, 3, 1.6], 0.19, 0.35, 0);
        if (k >= 1) b.done();
      }
      this.bolts = this.bolts.filter(b => b.t < 1);
    }
  }

  point(i, p, pad, t) {
    const m = this.arrow[i]; const d = pad && Math.hypot(pad.x - p.x, pad.z - p.z);
    m.visible = !!pad && d > 2.6 && !p.out; if (!m.visible) return;
    const a = Math.atan2(pad.x - p.x, pad.z - p.z), r = 1.35 + Math.sin(t * 9) * 0.12;
    m.position.set(p.x + Math.sin(a) * r, 0.2, p.z + Math.cos(a) * r); m.rotation.y = a;
  }
}
