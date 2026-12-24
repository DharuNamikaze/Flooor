// Photographic finish: a small lens glow plus one final pass (lens, glitch, colour split, speed blur, film curve, grade, grain).
import * as THREE from 'three';
import { U } from './light.js'; // zone hook

const VERT = 'varying vec2 u; void main(){u=uv; gl_Position=vec4(position.xy,0.,1.);}';
// Glow: a pyramid of shrinking copies, then back up. Seven tiny draws, no wide blur kernels.
const BRIGHT = /* glsl */`varying vec2 u; uniform sampler2D t; uniform vec2 px;
  vec4 g(vec2 o){ vec3 c=min(texture2D(t,u+o*px).rgb,vec3(12.)); float m=max(c.r,max(c.g,c.b)); return vec4(c*smoothstep(.72,2.3,m),1.)/(1.+m*.35); }
  void main(){ vec4 s=g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)); gl_FragColor=vec4(s.rgb/s.w,1.); }`; // bright specks weigh less, so they do not flicker
const DOWN = 'varying vec2 u; uniform sampler2D t; uniform vec2 px; void main(){ gl_FragColor=vec4((texture2D(t,u).rgb*4.+texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+vec2(px.x,-px.y)).rgb+texture2D(t,u-vec2(px.x,-px.y)).rgb)*.125,1.); }';
const UP = 'varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec4 d=px.xyxy*vec4(1.,1.,-1.,0.); gl_FragColor=vec4((texture2D(t,u).rgb*4.+(texture2D(t,u+d.xw).rgb+texture2D(t,u-d.xw).rgb+texture2D(t,u+d.wy).rgb+texture2D(t,u-d.wy).rgb)*2.+texture2D(t,u+d.xy).rgb+texture2D(t,u-d.xy).rgb+texture2D(t,u+d.zy).rgb+texture2D(t,u-d.zy).rgb)*.0625*k,1.); }';
const FINAL = /* glsl */`
  varying vec2 u; uniform sampler2D tDiffuse,tGlow; uniform float time,lens,hit,glitch,speed,over,freeze,danger,aspect,fade,glow,film,ink,blur,dread,throb; uniform vec3 lensB; uniform vec3 flash, dark; uniform vec2 focus;
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  vec3 curve(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  void main(){
    vec2 c=u-.5; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.));
    float mx=.25*aspect*aspect+.25; vec2 p=.5+c*(1.+lens*r2)/(1.+lens*mx);
    if(glitch>.01){ float b=floor(u.y*26.), n=h(vec2(b,floor(time*22.))); if(n>1.-glitch*.55) p.x+=(h(vec2(b,floor(time*31.)+3.))-.5)*.13*glitch; }
    // Drops on the lens: two sizes, each with a trail above it. They bend the picture and stain it.
    vec2 wet=vec2(0.); if(lensB.x>.01){ for(int i=0;i<3;i++){ float s=i==0?1.7:i==1?4.5:11.; vec2 g=u*vec2(aspect,1.)*s+float(i)*3.7, id=floor(g), f=fract(g)-.5; float a=h(id+lensB.y+float(i)*7.), b=h(id+lensB.y*2.+31.);
        if(a>(i==0?.18:i==1?.20:.20)*min(1.,lensB.x*1.6)) continue; vec2 q=f-vec2(fract(a*47.)-.5,b-.5)*.55; float t=atan(q.y,q.x), r=(.045+.13*b*b)*(1.+.13*sin(t*2.+b*20.)+.06*sin(t*3.+a*40.));
        q.y*=.86; float e=1.-length(q)/r;
        if(e>0.){ wet=max(wet,vec2(smoothstep(0.,.22,e),smoothstep(.05,.8,e))); p-=q*.8*(1.-e)/s; } } }
    vec2 d=p-.5; float ca=hit*.012+glitch*.012+over*.0025+r2*.0009;
    vec3 col=vec3(texture2D(tDiffuse,p-d*ca*2.).r,texture2D(tDiffuse,p).g,texture2D(tDiffuse,p+d*ca*2.).b);
    if(speed>.01){ vec3 s=vec3(0.); for(int i=1;i<=7;i++) s+=texture2D(tDiffuse,p-d*float(i)*.021*speed).rgb; col=mix(col,s/7.,smoothstep(.02,.3,r2)*min(1.,speed*1.4)); }
    // Burn-out scenes only: soft focus away from the body, wide-lens light streaks, everything but the red drained of colour.
    if(film>.01){
      float q=length((u-focus)*vec2(aspect,1.15)), o=blur*smoothstep(.16,.8,q)*.016, w=h(u*713.+fract(time))*6.283; vec3 s=col; float n=1.;
      if(o>.0006){ for(int i=0;i<8;i++){ float a=w+float(i)*2.4, k=sqrt((float(i)+.7)/8.); s+=texture2D(tDiffuse,p+vec2(cos(a)/aspect,sin(a))*k*o).rgb; n+=1.; } col=s/n; }
    }
    col+=texture2D(tGlow,p).rgb*glow;
    if(film>.01){
      vec3 z=vec3(0.); for(int i=1;i<=5;i++){ float x=float(i)*float(i)*.0085, g=1.-float(i)*.15; z+=(max(texture2D(tDiffuse,p+vec2(x,0.)).rgb-1.1,0.)+max(texture2D(tDiffuse,p-vec2(x,0.)).rgb-1.1,0.))*g; } col+=min(z,vec3(3.))*.05*film*vec3(1.,.9,1.25);
      float m=dot(col,vec3(.3,.6,.1)), red=smoothstep(.45,.85,(col.r-max(col.g,col.b))/(col.r+.02)); if(dread>0.) m=max(m,red*min(col.r*.9,.16)); // dark blood must not drown in the black
      vec3 cold=mix(vec3(m)*vec3(.86,1.,1.1),col,.34); col=mix(col,mix(cold,col*vec3(1.05,.8,.8),red),film); col=mix(col,col*smoothstep(-.03,.22,m)*1.12,film*.8); col*=1.-film*.45*smoothstep(.1,.75,r2);
      if(dread>.001){ // the dark closes in from the edges, unevenly, and the heart pushes red into it
        float a=atan(c.y,c.x*aspect), z=.030*sin(a*7.+time*.7)+.022*sin(a*13.-time*1.1)+.014*sin(a*29.+time*.5), v=smoothstep(.62-.34*dread,.98-.34*dread,sqrt(r2)+z);
        col*=(1.-.96*v)*(1.-.20*dread); col+=vec3(.16,.002,.001)*throb*smoothstep(.22,.75,sqrt(r2)+z)*(1.-.6*v); }
      if(wet.x>0.) col=mix(col,col*vec3(.62,.02,.014)*(.45+.75*wet.y)+vec3(.050,.0010,.0008),wet.x*.96*min(1.,lensB.x*3.));
    }
    float ln=dot(col,vec3(.3,.6,.1));
    float calm=1.-.8*smoothstep(.25,.9,col.r-max(col.g,col.b));               // hazards stay red in overdrive and while frozen
    col=mix(col,vec3(ln)*vec3(.85,.75,1.5)+col*vec3(.55,.3,.6),over*.55*calm); col=mix(col,vec3(ln)*vec3(.75,1.1,1.35),freeze*.6*calm);
    col+=vec3(1.1,.02,.01)*(hit*.55+danger*.22)*smoothstep(.12,.62,r2) + vec3(.35,.12,.9)*over*smoothstep(.2,.8,r2)*.1;
    col*=1.-smoothstep(.2,1.25,r2)*.46; col=max(col+flash,0.);
    if(ink>.01){ float m=dot(col,vec3(.42,.5,.08)); col=mix(col,mix(vec3(.004),mix(vec3(2.4,.05,.02),vec3(3.2,2.9,2.7),smoothstep(.55,.8,m)),smoothstep(.13,.17,m)),ink); }
    // Film curve on the strongest channel keeps the hue (red stays red); the per-channel part lets very hot light fade to white.
    float m=max(col.r,max(col.g,col.b))+1e-4; float red=smoothstep(.76,.95,(col.r-max(col.g,col.b))/m); vec3 e=curve(col);
    col=mix(e,col*(curve(vec3(m*(1.-.42*red))).x/m),.3+.6*red); // extra for pure red: danger never drifts towards amber
    col+=vec3(0.,.06,.045)*red*smoothstep(1.3,3.,m);                       // but the hottest part of a lit red tile still burns a little paler
    float l=dot(col,vec3(.3,.6,.1)), s=(1.-l)*(1.-l);
    col*=mix(vec3(1.035,1.,.955),dark,s);                       // warm light, cool dark
    col=pow(max(col,0.),vec3(.4545)); l=sqrt(l);
    col+=(h(gl_FragCoord.xy+fract(time*7.13)*vec2(517.,293.))-.5)*(.012+.075*l*(1.-l)*(1.-l)); // grain lives in the shadows and mid tones
    gl_FragColor=vec4(col*fade,1.);
  }`;
const V = v => ({ value: v }), pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

export class Post {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 2 });
    this.mips = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.bloom = { strength: 0.5, enabled: true };
    this.bright = pass(BRIGHT, { t: V(null), px: V(new THREE.Vector2()) }); this.down = pass(DOWN, { t: V(null), px: V(new THREE.Vector2()) });
    this.up = pass(UP, { t: V(null), px: V(new THREE.Vector2()), k: V(1) }, { blending: THREE.AdditiveBlending });
    this.final = pass(FINAL, { tDiffuse: V(this.rt.texture), tGlow: V(this.mips[0].texture), time: V(0), dark: U.uDark, lens: V(0), hit: V(0), glitch: V(0), speed: V(0), over: V(0), freeze: V(0), danger: V(0), flash: V(new THREE.Color(0, 0, 0)), aspect: V(1), fade: V(1), glow: V(0.5), film: V(0), ink: V(0), blur: V(0), focus: V(new THREE.Vector2(0.5, 0.5)), dread: V(0), throb: V(0), lensB: V(new THREE.Vector3()) });
    this.u = this.final.uniforms;
    // One oversized triangle: no seam and no per-frame matrix work.
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    this.tri = new THREE.Mesh(g, this.final); this.tri.frustumCulled = this.tri.matrixAutoUpdate = this.tri.matrixWorldAutoUpdate = false; this.cam = new THREE.Camera(); this.cam.matrixWorldAutoUpdate = false;
  }
  size(w, h, pr) {
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false); const W = Math.max(8, Math.floor(w * pr)), H = Math.max(8, Math.floor(h * pr)); this.rt.setSize(W, H);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, W >> i + 2), Math.max(2, H >> i + 2))); this.u.aspect.value = w / h;
  }
  samples(n) { if (this.rt.samples !== n) { this.rt.samples = n; this.rt.dispose(); } }
  /** Hands every shader to the graphics driver at once, so it builds them side by side while the page goes on loading. */
  compile() {
    const r = this.r, hid = []; this.scene.traverse(o => { if (!o.visible) { o.visible = true; hid.push(o); } });
    r.setRenderTarget(this.rt); r.compile(this.scene, this.camera); for (const o of hid) o.visible = false;
    for (const [m, to] of [[this.bright, this.mips[0]], [this.down, this.mips[1]], [this.up, this.mips[2]], [this.final, null]]) { this.tri.material = m; r.setRenderTarget(to); r.compile(this.tri, this.cam); }
    r.setRenderTarget(null);
  }
  draw(mat, from, to) { const r = this.r; if (from) { mat.uniforms.t.value = from.texture; mat.uniforms.px.value.set(1 / from.width, 1 / from.height); } this.tri.material = mat; r.setRenderTarget(to); r.render(this.tri, this.cam); }
  render() {
    this.before?.(); // mirror hook, shadow hook: before() runs once per drawn frame
    const r = this.r, M = this.mips, u = this.up.uniforms; r.setRenderTarget(this.rt); r.render(this.scene, this.camera);
    r.autoClear = false;
    if (this.bloom.enabled) {
      this.draw(this.bright, this.rt, M[0]); for (let i = 1; i < 4; i++) this.draw(this.down, M[i - 1], M[i]);
      u.k.value = 0.8; this.draw(this.up, M[3], M[2]); this.draw(this.up, M[2], M[1]); u.k.value = 0.6; this.draw(this.up, M[1], M[0]);
    }
    this.u.glow.value = this.bloom.enabled ? this.bloom.strength : 0;
    this.draw(this.final, null, null); r.autoClear = true;
  }
}
