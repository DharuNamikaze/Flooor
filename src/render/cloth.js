// Everything people are made of: denim, jersey, fleece, rib knit, skin, face, hair, shoes.
// All of it is computed once at load into ONE texture array, so a whole person needs a single
// texture read per pixel. Each texel holds: surface slope (rg), roughness (b), brightness (a).
import * as THREE from 'three';
import { later } from './bake.js';

/** Layer numbers. A vertex says which one it uses. */
export const LAYER = { denim: 0, jogger: 1, tee: 2, hoodie: 3, sleeve: 4, skin: 5, head: 6, hair: 7, shoe: 8, rib: 9, plain: 10 };
const W = 512, H = 1024;
// Real size of each layer (around, along) in floor units: turns height into correct slopes.
const SIZE = [[0.75, 1.3], [0.75, 1.3], [1.45, 1.05], [1.55, 1.05], [0.52, 0.86], [0.4, 0.8], [0.45, 0.55], [0.3, 0.6], [0.5, 0.5], [0.25, 0.5], [1, 1]];

// surf() returns (height in floor units, roughness, brightness where 0.8 is neutral).
const GLSL = /* glsl */`
uniform sampler2D dice, base; varying vec2 vUv0;
/* Same tiling noise as in bake.js, but read from two small helper textures, which compiles in a fraction of the time. */
float die(vec2 p){ return texelFetch(dice,ivec2(p)&255,0).r; }
float vnoise(vec2 p, float per){ vec2 i=floor(p), f=fract(p), a=mod(i,per), b=mod(i+1.,per); f=f*f*(3.-2.*f); return mix(mix(die(a),die(vec2(b.x,a.y)),f.x),mix(die(vec2(a.x,b.y)),die(b),f.x),f.y); }
float fbm(vec2 u, float per){ return texture2D(base,u*per*.25).r; }
#if L == -1
vec3 surf(vec2 u){ float s=0., a=.5, n=0., per=4., far=9.; for(int i=0;i<6;i++){ s+=a*vnoise(u*per+float(i)*17.,per); n+=a; a*=.5; per*=2.; }          // layered noise, and distance to random points
  vec2 p=u*32., c=floor(p); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=c+vec2(x,y), k=mod(q,32.); far=min(far,length(q+vec2(die(k),die(k+vec2(97.,31.)))-p)); } return vec3(s/n,far,0.); }
#else
float bump1(float x, float c, float w){ float d=(x-c)/w; return exp(-d*d); }
float ring(float u, float c, float w){ float d=abs(fract(u-c+.5)-.5)/w; return exp(-d*d); }          // like bump1, but wraps around the limb
float line(float d, float w){ return smoothstep(w,0.,abs(d)); }
/* Rounded cloth folds: soft on top, tighter in the valleys, each one fading out along its length */
float drape(vec2 uv, float per, float n, float seed){ float w=fbm(uv*vec2(1.,.5)+seed*.37,4.)*2.4, r=1.-abs(2.*vnoise(vec2(uv.x*per,uv.y*n+w)+seed*3.,per)-1.); return smoothstep(.25,1.,r)*(.35+.9*vnoise(vec2(uv.x*per*2.,uv.y*n*.4)+seed,per*2.)); }
float box2(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float stitch(float d, float along, float n){ return line(d,.0035)*smoothstep(.25,.4,abs(fract(along*n)-.5)*2.); }

/* Legs: u .5 front, .75 outer seam, 0 back, .25 inner seam. v 0 at the hip, .52 knee, 1 at the ankle */
float legFolds(vec2 u){
  float knee=bump1(u.y,.53,.10), back=ring(u.x,0.,.24), front=ring(u.x,.5,.2), hip=bump1(u.y,.06,.11), hem=smoothstep(.80,.97,u.y);
  float d=abs(fract(u.x+.5)-.5), h=drape(vec2(u.x,u.y+.22*d),4.,15.,1.)*(knee*(.45+.9*back)+.10)*.020 + drape(u,4.,24.,5.)*hem*.017;
  h+=drape(vec2(u.x,u.y-.45*abs(u.x-.5)),4.,13.,9.)*hip*(.4+front)*.017 + drape(vec2(u.x,u.y+.6*d),5.,6.,3.)*.010*(1.-hem);
  h+=(fbm(u,4.)-.5)*.016; return h; }
vec3 denim(vec2 u){
  float h=legFolds(u), tw=sin(6.2832*(u.x*128.+u.y*210.)), slub=vnoise(u*vec2(128.,16.),128.);
  float fade=ring(u.x,.5,.13)*(bump1(u.y,.27,.17)+.8*bump1(u.y,.53,.08))+.35*ring(u.x,0.,.16)*bump1(u.y,.2,.12);
  float lum=.60+.09*tw*(.6+slub)+.10*(slub-.5)+.34*fade+(fbm(u,8.)-.5)*.16;
  float side=line(abs(fract(u.x-.25+.5)-.5)*.75,.010)+line((u.x-.75)*.75,.010); h+=side*.0022; lum+=.10*side*vnoise(u*vec2(64.,256.),64.);
  float st=stitch((u.x-.75)*.75-.013,u.y,110.); vec2 p=vec2((fract(u.x+.5)-.5)*.75,(u.y-.14)*1.3);                 // back pocket
  float pk=box2(p+vec2(.075,0.),vec2(.050,.068),.012); h+=smoothstep(.002,-.002,pk)*.0035; st+=stitch(pk+.007,u.x*2.+u.y*2.,50.);
  float fp=length((u-vec2(.70,.015))*vec2(.75,1.3)*vec2(1.,.8))-.085; h+=smoothstep(.002,-.002,fp)*step(.5,u.x)*step(u.x,.75)*-.003; st+=stitch(fp+.007,u.y,90.)*step(.5,u.x)*step(u.x,.745);
  st+=stitch((u.y-.965)*1.3,u.x,80.); h+=tw*.00035+st*.0009; lum=mix(lum,.95,st*.55); return vec3(h,.88,lum); }
vec3 jogger(vec2 u){
  float h=legFolds(u)*1.12, k=sin(6.2832*u.x*110.)*sin(6.2832*u.y*190.); float lum=.77+.03*k+(fbm(u,16.)-.5)*.10;
  float seam=line((u.x-.75)*.75,.005); vec2 p=vec2((u.x-.67)*.75+(u.y-.13)*.35,(u.y-.13)*1.3); float pk=line(p.x,.005)*step(abs(p.y),.09); h-=seam*.002+pk*.003; lum-=.22*pk+.08*seam;
  h+=k*.0002; return vec3(h,.86,lum); }

/* Torso: u .5 front, 0 back. v 0 at the hem, 1 at the neck */
float torsoFolds(vec2 u){
  float side=ring(u.x,.25,.10)+ring(u.x,.75,.10), waist=bump1(u.y,.26,.16), arm=bump1(u.y,.62,.16);
  float d=abs(fract(u.x*2.)-.5), h=drape(vec2(u.x,u.y+.30*d),5.,9.,2.)*waist*(.45+.8*side)*.026;                          // sags in curves between the hips
  h+=drape(vec2(u.x,u.y-1.15*d),6.,8.,4.)*arm*(.35+.9*side)*.022;                                                       // pulls towards the armpits
  h+=drape(vec2(u.x,u.y*.5),8.,3.,11.)*.016*smoothstep(.8,.1,u.y); h+=(fbm(u,4.)-.5)*.014; return h; }
vec3 tee(vec2 u){
  float h=torsoFolds(u), k=abs(sin(6.2832*u.x*96.)), r=sin(6.2832*(u.y*150.+k*.35)); float lum=.79+.035*r*k+(vnoise(u*vec2(128.,256.),128.)-.5)*.07+(fbm(u,8.)-.5)*.07;
  float hem=stitch((u.y-.075)*1.05,u.x,120.); h+=r*.00022-hem*.0008; lum-=.08*hem; return vec3(h,.9,lum); }
vec3 hoodie(vec2 u){
  float h=torsoFolds(u)*1.25, n=fbm(u,32.), k=sin(6.2832*u.x*120.)*sin(6.2832*u.y*110.); float lum=.76+(n-.5)*.17+(vnoise(u*vec2(256.),256.)-.5)*.10;
  vec2 p=vec2((u.x-.5)*1.55,(u.y-.26)*1.05); float cut=box2(p,vec2(.185,.105),.012), slope=(abs(p.x)-.185)+max(0.,p.y+.045)*.62; float pk=max(cut,slope);    // kangaroo pocket
  h+=smoothstep(.004,-.004,pk)*.007; float st=stitch(pk+.010,u.x*3.+u.y,60.); h-=st*.0009; lum-=.10*st+.16*line(pk-.004,.006);
  return vec3(h+k*.0002,.95,lum); }
/* Sleeve: v 0 shoulder, .53 elbow, .95 cuff. u .5 front (inside of the bend) */
vec3 sleeve(vec2 u){
  float el=bump1(u.y,.53,.13), cu=smoothstep(.70,.92,u.y), sh=bump1(u.y,.08,.12), k=sin(6.2832*u.x*64.)*sin(6.2832*u.y*110.);
  float d=abs(u.x-.5), h=drape(vec2(u.x,u.y+.20*d),3.,14.,3.)*(el*(.5+.8*ring(u.x,.5,.25))+.22)*.018+drape(u,3.,21.,7.)*cu*.016+drape(vec2(u.x,u.y-.3*d),4.,9.,8.)*sh*.014+(fbm(u,4.)-.5)*.012;
  float lum=.77+(fbm(u,16.)-.5)*.13+.02*k+(vnoise(u*vec2(128.,256.),128.)-.5)*.07; return vec3(h+k*.0002,.92,lum); }

vec3 skin(vec2 u){ float w=texture2D(base,u*2.).g, f=fbm(u,8.); return vec3(w*.0007+f*.0016,.50+.12*f,.79+(f-.5)*.12-(1.-w)*.02); }
/* Head: the front is stretched so the face gets most of the texels. t = angle from the nose, y = height above the eyes */
vec3 head(vec2 u){
  float g=abs(u.x*2.-1.), t=3.14159*g/(1.9-.9*g), y=u.y*.55-.33, f=fbm(u,16.), w=texture2D(base,u*4.).g;
  float h=w*.00018+f*.0008, lum=.80+(f-.5)*.14-(1.-w)*.012, ro=.50+.12*f-.10*bump1(t,0.,.16)*smoothstep(-.09,.1,y);
  float bx=(t-.12)/.60, by=.0355+.0085*sin(clamp(bx,0.,1.)*2.5)-.003*bx, th=.0074*smoothstep(-.02,.16,bx)*smoothstep(1.02,.35,bx)+.0008;      // eyebrow, drawn as hairs
  float hair=vnoise(vec2(t*120.+y*900.*(.5-bx),y*420.)+9.,997.), br=smoothstep(th,th*.35,abs(y-by)+hair*.0024)*step(0.,bx)*step(bx,1.05); lum*=1.-.80*br; h+=br*hair*.0008; ro+=br*.15;
  float ex=(t-.415)/.215, up=.0080*(1.-ex*ex)+.0008*ex, lo=-.0056*(1.-ex*ex), in1=step(abs(ex),1.08);
  lum*=1.-.40*in1*smoothstep(.0030,.0008,abs(y-up-.0012)); lum*=1.-.35*in1*smoothstep(.0022,.0004,abs(y-lo+.0008)); h-=.0011*in1*line(y-up-.0085,.0020); lum*=1.-.18*in1*line(y-up-.0085,.0024);
  lum*=1.-.10*bump1(ex,0.,.9)*bump1(y,-.018,.008);
  float mx=t/.262, my=-.0965+.0009*mx*mx+.0010*cos(mx*3.14); lum*=1.-.62*smoothstep(1.05,.8,mx)*line(y-my,.0024); h-=.0012*smoothstep(1.05,.8,mx)*line(y-my,.003);
  float lip=smoothstep(1.,.75,mx)*smoothstep(.013,.009,abs(y+.0967)); ro-=lip*.10;
  lum*=1.-.70*smoothstep(1.,.35,length(vec2((t-.085)/.050,(y+.0705)/.0042)));                                                                // nostrils
  lum*=(1.-.13*bump1(t,.33,.07)*bump1(y,-.078,.026))*(1.-.20*bump1(t,0.,.17)*bump1(y,-.1195,.006))*(1.-.12*bump1(t,.80,.22)*bump1(y,-.062,.034))*(1.+.07*bump1(t,0.,.05)*bump1(y,-.030,.034));   // folds beside the mouth, under the lip, below the cheekbone; bridge of the nose
  return vec3(h,ro,lum); }
/* Hair: strands run along v */
vec3 hair(vec2 u){ float c=vnoise(vec2(u.x*12.,u.y*2.+3.),12.), a=vnoise(vec2(u.x*48.+c*2.,u.y*3.),48.), b=vnoise(vec2(u.x*160.+c*3.,u.y*4.+7.),160.);
  float h=c*.006+a*.0036+b*.0014; return vec3(h,.50+.24*b,.42+.30*a+.26*b+.12*c); }
/* Shoe upper seen from the side: open knit, stitched overlays */
vec3 shoe(vec2 u){ vec2 p=u*vec2(64.,64.); p.x+=.5*mod(floor(p.y),2.); vec2 q=fract(p)-.5; float hole=smoothstep(.34,.16,length(q)), f=fbm(u,16.);
  float ov=smoothstep(.0,.02,u.y-.62+.10*sin(u.x*6.2832)); float h=mix(-hole*.0016,.0025,ov)+f*.002; float st=stitch((u.y-.64+.10*sin(u.x*6.2832))*.5,u.x,70.);
  return vec3(h-st*.0006,mix(.78,.5,ov),.80-hole*.30*(1.-ov)+(f-.5)*.08-.12*st); }
vec3 rib(vec2 u){ float r=.5+.5*cos(6.2832*u.x*20.), k=vnoise(u*vec2(80.,300.),80.); return vec3(sqrt(r)*.0042+k*.0006,.92,.55+.28*sqrt(r)+.06*(k-.5)); }
vec3 plain(vec2 u){ return vec3((fbm(u,64.)-.5)*.0012*step(.4,u.y),u.y,.8); }                                                             // v is the roughness
vec3 surf(vec2 u){ return KIND(u); }
#endif
`;

let job = null;
/**
 * The texture array for people, shared by everyone. The first call only starts the shader compilers, which run beside
 * the processor work of building bodies; finishBakes() then paints all layers.
 */
export function peopleTexture(renderer) {
  if (job) return job.out.texture;
  const tmp = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const base = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const out = new THREE.WebGLArrayRenderTarget(W, H, SIZE.length, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  out.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  let n = 7; const dice = new THREE.DataTexture(new Uint8Array(65536).map(() => (n = (n * 16807) % 2147483647) >> 8), 256, 256, THREE.RedFormat); dice.needsUpdate = true;
  const plane = new THREE.PlaneGeometry(2, 2), scene = new THREE.Scene(), cam = new THREE.Camera(), set = { depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv0; void main(){ vUv0=uv; gl_Position=vec4(position.xy,0.,1.); }' };
  const quad = m => { const q = new THREE.Mesh(plane, m); q.frustumCulled = false; scene.add(q); return q; };
  const paint = [-1, ...Object.values(LAYER)].map(i => quad(new THREE.ShaderMaterial({ ...set, defines: { L: i, KIND: Object.keys(LAYER)[i] || 'none' }, uniforms: { dice: { value: dice }, base: { value: i < 0 ? null : base.texture } }, fragmentShader: GLSL + 'void main(){ gl_FragColor=vec4(surf(vUv0),1.); }' })));
  // Second pass: slopes from the height map, stored next to roughness and brightness. Hollows of cloth are shaded darker here.
  const slope = quad(new THREE.ShaderMaterial({
    ...set, uniforms: { t: { value: tmp.texture }, sz: { value: new THREE.Vector2() }, hollow: { value: 0 } }, fragmentShader: `uniform sampler2D t; uniform vec2 sz; uniform float hollow; varying vec2 vUv0;
    float at(ivec2 p,ivec2 d){ ivec2 s=ivec2(${W},${H}); p=(p+d+s)%s; return texelFetch(t,p,0).r; }
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(t,p,0);
      vec2 g=vec2(at(p,ivec2(-1,0))-at(p,ivec2(1,0)),at(p,ivec2(0,-1))-at(p,ivec2(0,1)))*.5*vec2(${W}.,${H}.)/sz; vec3 n=normalize(vec3(clamp(g,-2.5,2.5),1.));
      float a=0.; for(int i=0;i<16;i++){ float k=float(i)*2.3999, r=.012+.004*float(i); a+=at(p,ivec2(vec2(cos(k),sin(k))*r/sz*vec2(${W}.,${H}.))); }
      gl_FragColor=vec4(n.xy*.5+.5,clamp(c.g,.05,1.),clamp(c.b*clamp(1.+hollow*(c.r-a/16.),.55,1.2),0.,1.)); }`
  }));
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(tmp); renderer.compile(scene, cam); renderer.setRenderTarget(old);
  job = { out, finish() {
    const old = renderer.getRenderTarget(), draw = (q, target, i) => { for (const o of scene.children) o.visible = o === q; renderer.setRenderTarget(target, i); renderer.render(scene, cam); };
    draw(paint[0], base);
    for (let i = 0; i < SIZE.length; i++) { draw(paint[i + 1], tmp); out.texture.mipmapsAutoUpdate = i === SIZE.length - 1; slope.material.uniforms.sz.value.set(...SIZE[i]); slope.material.uniforms.hollow.value = i < 5 ? 36 : 0; draw(slope, out, i); }        // smaller copies once, after the last layer
    renderer.setRenderTarget(old); for (const q of scene.children) q.material.dispose(); plane.dispose(); tmp.dispose(); base.dispose(); dice.dispose(); job.finish = null;
  } };
  later(renderer, [], job.finish); // painted together with the stone and the crates, just before the first picture
  return out.texture;
}
