// Limestone: the texture (baked once on the graphics card), and a mason that lays real, slightly uneven blocks once while loading.
// The large bumps come from one height function, macro(). It exists twice, here and in the shader, so the corners of the blocks
// are really moved by the same relief that the normal map shows in detail. Every block uses its own random piece of the
// texture, so nothing repeats along the long walls.
import * as THREE from 'three';
import { NOISE_GLSL, later } from './bake.js';
import { lit, U } from './light.js';

const T = 4, AMP = .22, SIZE = 1024;                 // one texture tile = 4 units; relief height 0..1 = 0.22 units

// ---------- baking ----------
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false;
const VERT = 'varying vec2 vUv0; void main(){ vUv0=uv; gl_Position=vec4(position.xy,0.,1.); }';
function draw(renderer, size, kinds, body, uniforms = {}, mips = true) {
  const rt = new THREE.WebGLRenderTarget(size, size, { count: kinds.length, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  rt.textures.forEach((t, i) => { t.type = kinds[i] === 'half' ? THREE.HalfFloatType : THREE.UnsignedByteType; t.colorSpace = kinds[i] === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (mips) t.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy()); });
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3, uniforms, vertexShader: VERT, fragmentShader: `layout(location=0) out vec4 o0;${kinds.length > 1 ? ' layout(location=1) out vec4 o1;' : ''} varying vec2 vUv0;\n` + body });
  later(renderer, [[m, rt]], () => { const old = renderer.getRenderTarget(); quad.material = m; renderer.setRenderTarget(rt); renderer.render(quad, cam); renderer.setRenderTarget(old); m.dispose(); }); return rt;
}
const NOISE2 = NOISE_GLSL + /* glsl */`
float vn(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(mod(i,per)),h21(mod(i+vec2(1,0),per)),f.x),mix(h21(mod(i+vec2(0,1),per)),h21(mod(i+1.,per)),f.x),f.y); }
vec3 cells(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); vec3 r=vec3(9.,9.,0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,per); float d=length(g+h22(c+3.)-f); if(d<r.x) r=vec3(d,r.x,h21(c+7.)); else if(d<r.y) r.y=d; } return r; }`;
const MACRO = 'float macro(vec2 uv){ return fbm(uv,3.,3); }';
/** Second step for every recipe: slopes from the height in alpha. `out_` writes the results; k scales the slopes. */
const slopes = out_ => `uniform sampler2D src; uniform float px, k; float H(vec2 o){ return textureLod(src,vUv0+o*px,0.).a; }
  void main(){ vec4 s=textureLod(src,vUv0,0.); vec2 d=vec2(H(vec2(-1,0))-H(vec2(1,0)),H(vec2(0,-1))-H(vec2(0,1)))*k; ${out_} }`;
function twoStep(renderer, size, recipe, kinds, out_, k) {
  const a = draw(renderer, size, ['half'], NOISE2 + recipe + '\nvoid main(){ o0=tex(vUv0); }', {}, false), b = draw(renderer, size, kinds, slopes(out_), { src: { value: a.texture }, px: { value: 1 / size }, k: { value: k } }); later(renderer, [], () => a.dispose()); return b.textures;
}
const LIMESTONE = MACRO + /* glsl */`
/* Pale remains of shells, sea lily stems and rings, a few per tile, at random angles. */
float fossils(vec2 uv, float per){ vec2 p=uv*per, i=floor(p); float s=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=i+vec2(x,y), k=mod(c,per); float z=h21(k+51.); if(z>.62) continue; float a=h21(k+9.)*6.2832, r=.10+.24*h21(k+13.)*h21(k+17.); vec2 d=p-c-h22(k+5.); d=vec2(dot(d,vec2(cos(a),sin(a))),dot(d,vec2(-sin(a),cos(a))))/r; float l=length(d); if(l>1.2) continue;
    if(z<.22) s=max(s,smoothstep(1.,.8,l)*(1.-.75*smoothstep(.25,.12,abs(l-.45))));
    else if(z<.42){ float e=length(d+vec2(0.,.9)), th=atan(d.x,d.y+.9); s=max(s,smoothstep(1.,.85,l)*(.35+.65*smoothstep(-.2,.5,sin(e*17.)))*smoothstep(.75,.55,abs(th))); }
    else s=max(s,smoothstep(.16,.05,abs(length(d*vec2(1.,1.5))-.78))*smoothstep(-.5,.1,d.y+.3*d.x)); } return s; }
vec4 tex(vec2 uv){
  float m=macro(uv), w=fbm(uv+.37,4.,3), g=vn(uv*340.,vec2(340.)), yb=uv.y+(w-.5)*.11, cloud=fbm(uv+.71,3.,5);
  float bed=vn(vec2(uv.x*3.,yb*19.),vec2(3.,19.)), thin=vn(vec2(uv.x*9.,yb*83.),vec2(9.,83.)), seam=smoothstep(.045,.0,abs(bed-.5))*smoothstep(.35,.6,w);
  vec3 c=cells((uv+(w-.5)*.06)*vec2(9.,13.),vec2(9.,13.)); float chip=min(c.y-c.x,.42)/.42;                         // where the chisel broke pieces off
  vec3 p=cells(uv*vec2(34.,62.),vec2(34.,62.)), q=cells(uv*vec2(88.,130.)+.5,vec2(88.,130.));
  float pit=smoothstep(.46,.18,p.x+.5*(1.-smoothstep(.55,1.,p.z)))*step(.90,p.z), dot_=smoothstep(.30,.14,q.x)*step(.93,q.z), fos=fossils(uv,8.);
  vec3 a=mix(vec3(.250,.242,.220),vec3(.184,.191,.189),smoothstep(.3,.7,cloud)); a*=.90+.12*thin+.12*(bed-.5); a=mix(a,vec3(.180,.145,.105),.24*seam); a*=.88+.24*g;
  a=mix(a,vec3(.36,.345,.31),fos*.40); a*=(1.-.46*pit)*(1.-.28*dot_)*(.84+.22*smoothstep(0.,.5,chip));
  float h=.62*m+.075*chip+.030*thin+.03*bed-.045*seam+.026*g+.030*fos-.15*pit-.05*dot_;
  return vec4(a,h); }`;

let stone = null;
/** rgb = colour | slope x, slope y, roughness, height */
const stoneMaps = renderer => stone ??= twoStep(renderer, SIZE, LIMESTONE, ['srgb', 'byte'], 'o0=vec4(s.rgb,1.); vec3 n=normalize(vec3(d,1.)); o1=vec4(n.xy*.5+.5,clamp(.80+.35*(.55-s.a),.6,1.),s.a);', .5 * AMP * SIZE / T * 1.7);

let ripple = null;
/** Water, 256 px, seamless: red = net of light that a wavy surface throws on a wall, green and blue = slope of the waves. */
export const waterMap = renderer => ripple ??= twoStep(renderer, 256, /* glsl */`
  vec4 tex(vec2 uv){ vec2 w=vec2(fbm(uv,3.,3),fbm(uv+.43,3.,3))-.5; vec3 c=cells((uv+w*.20)*5.,vec2(5.)), e=cells((uv-w*.16)*8.+.5,vec2(8.)); float a=1.-smoothstep(0.,.55,c.y-c.x), b=1.-smoothstep(0.,.5,e.y-e.x);
    return vec4(clamp(.62*a*a+.30*b*b+.35*a*b,0.,1.),0.,0.,fbm(uv+.2,4.,4)); }`, ['byte'], 'o0=vec4(s.r,clamp(d*.5+.5,0.,1.),1.);', 9)[0];

let glass = null;
/**
 * The two textures of the floor and end wall slabs, in the format panel.js expects.
 * tile:  red = light coming through, green = how glossy the spot is (joint: matt), blue/alpha = slope.
 * grime: red = dust and lime film, green = dull rubbed spots, blue/alpha = slope of ripples and scratches.
 */
export const glassMaps = renderer => glass ??= {
  tile: twoStep(renderer, 512, /* glsl */`
    float edge(vec2 p){ vec2 q=abs(p)-(.462-.075); float w=.0034*(sin(p.x*7.+1.7)+sin(p.y*9.+.6)+.5*sin((p.x-p.y)*17.)); return length(max(q,0.))+min(max(q.x,q.y),0.)-.075+w; }  // hand-cast: soft, slightly uneven outline
    vec4 tex(vec2 uv){ vec2 p=uv-.5; float d=edge(p), in_=1.-smoothstep(-.0015,.0015,d), n=fbm(uv,4.,5), veil=fbm(uv+vec2(n*.22,.3),6.,4), g=vn(uv*230.,vec2(230.));
      vec3 b=cells(uv*13.,vec2(13.)); float br=.10+.13*b.z, bub=step(.60,b.z)*smoothstep(br,br*.8,b.x), ring=step(.60,b.z)*smoothstep(.045,.0,abs(b.x-br*.9));   // air bubbles in the glass
      float e=(1.02-.30*smoothstep(.08,.62,length(p)))*(.84+.32*veil)*(.97+.05*g); e*=1.+.16*bub-.30*ring; e*=1.-.34*smoothstep(-.075,-.030,d); e+=.40*smoothstep(-.034,-.012,d)*(.7+.6*n);
      float joint=(1.-in_)*(.5+.5*g), gl=in_*(.66-.10*smoothstep(-.03,0.,d))+(1.-in_)*.20;
      float h=in_*.020*(1.-smoothstep(-.050,.0,d))+in_*.0030*n-ring*.0016+(1.-in_)*(.0045*g+.004*n-.006);
      return vec4(clamp(e*in_/1.25,0.,1.)+joint*.012,gl,0.,h); }`, ['byte'], 'o0=vec4(s.rg,clamp(d*.5+.5,0.,1.));', 220)[0],
  grime: twoStep(renderer, 1024, /* glsl */`
    vec4 tex(vec2 uv){ float n=fbm(uv,4.,5), rim=abs(fbm(uv+.6,5.,4)-.52), g=vn(uv*260.,vec2(260.)); float scr=scratches(uv,11.,.45,.0010);
      float dust=smoothstep(.40,.85,n)*.62+.34*smoothstep(.030,.0,rim)*smoothstep(.35,.6,n)+.10*g, dull=smoothstep(.62,.86,fbm(uv+.3,9.,4))*.55;       // dried puddles leave a pale rim
      return vec4(clamp(dust,0.,1.),clamp(dull,0.,1.),0.,fbm(uv,8.,3)*.9+g*.03-scr*.09); }`, ['byte'], 'o0=vec4(s.rg,clamp(d*.5+.5,0.,1.));', 14)[0]
};

/** Dark oak for the beams. */
const WOOD = /* glsl */`vec4 tex(vec2 uv){ float w=fbm(uv,3.,3), y=uv.y+(w-.5)*.10, r=vn(vec2(uv.x*2.,y*26.),vec2(2.,26.)), f=vn(vec2(uv.x*7.,y*150.),vec2(7.,150.)), crack=smoothstep(.10,.0,abs(vn(vec2(uv.x*2.+.5,y*11.),vec2(2.,11.))-.5))*smoothstep(.5,.7,fbm(uv+.5,3.,3));
  vec3 a=mix(vec3(.060,.040,.025),vec3(.118,.086,.056),r)*(.7+.5*f)*(.75+.5*w)*(1.-.8*crack); return vec4(a,.5*w+.22*r+.12*f-.5*crack); }`;

/** Light for stone and wood: lit() does the work, two texture reads instead of three, and moving water light on everything above y = 4. */
export function masonry(renderer, kind = 'stone') {
  const [map, nor] = kind === 'stone' ? stoneMaps(renderer) : twoStep(renderer, 512, WOOD, ['srgb', 'byte'], 'o0=vec4(s.rgb,1.); vec3 n=normalize(vec3(d,1.)); o1=vec4(n.xy*.5+.5,.82,s.a);', 11);
  const m = lit(new THREE.MeshStandardMaterial({ map, normalMap: nor, vertexColors: true, roughness: 1, metalness: 0 }), { vertex: true, mirror: 0 }), base = m.onBeforeCompile, water = { value: waterMap(renderer) };
  m.onBeforeCompile = (s, r) => {
    base(s, r); s.uniforms.uWater = water; s.uniforms.uTime = U.uTime; s.uniforms.uZone = U.uZone; s.uniforms.uNet = U.uNet;
    // zone hook: what the place does to its stone. Everything that changes slowly is worked out per corner; vZ.x = how much of it is here.
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D normalMap; uniform float uZone, uTime; varying vec4 vZ;').replace('#include <fog_vertex>', `#include <fog_vertex>
      vZ=vec4(0.); if(uZone>.5){ vec3 P=vLedP, g=abs(vLedN); vec2 q=g.y>.9?P.xz:g.x>.5?P.zy:P.xy; float up=max(vLedN.y,0.), y=max(P.y,0.), n=(textureLod(normalMap,q*.053+.2,2.).a+textureLod(normalMap,q*.17+.6,1.5).a*.6)/1.6;
        if(uZone<1.5) vZ=vec4(n+.34*up+.19*exp(-y*.42)+.035*sin(q.x*1.7+q.y*.4)-.40, .55+.9*n, 0., 0.);        // moss: damp places, ledges
        else if(uZone<2.5) vZ=vec4((n+.15*up+.05*sin(q.x*5.3+sin(q.y*.8+q.x)*.8)-.40)*4.5, normalize(normalize(vTub.xyz*.4+vLedD+1e-4)+normalize(cameraPosition-P))); // wet; and the direction it shines in
        else vZ=vec4((n+.22*exp(-y*.35)-.012*y-.48)*5.9, exp(-y*.55)*(1.05-.6*vLedN.y)*(P.z>13.?1.5:1.)*(.9+.1*sin(uTime*2.1+P.z*.7)), clamp((n+.03*y-.35)*3.7,0.,1.), .75+.25*sin(uTime*1.3+n*30.)); }`); // cracks; light of the lava; soot
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vZ; uniform sampler2D uWater; uniform float uTime, uZone; uniform vec3 uNet;')
      .replace('#include <roughnessmap_fragment>', 'vec4 cut=texture2D(normalMap,vNormalMapUv); float roughnessFactor=cut.b;')
      .replace('#include <normal_fragment_maps>', /* glsl */`vec3 mapN=vec3(cut.xy*2.-1.,0.); mapN.z=sqrt(max(.04,1.-dot(mapN.xy,mapN.xy))); normal=normalize(tbn*mapN);
        float glow=0.;
        if(uZone>.5){ if(uZone<1.5) diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.,1.,.88),mix(vec3(.018,.060,.006),vec3(.070,.150,.018),clamp(cut.a*1.3-.15,0.,1.))*vZ.y,.93*smoothstep(0.,.15,vZ.x+.26*(.5-cut.a)-.13)); // moss, first in the joints
          else if(uZone<2.5) diffuseColor.rgb*=mix(vec3(.54,.60,.70),vec3(.30,.35,.44),clamp(vZ.x+.7*(cut.a-.5),0.,1.));
          else { diffuseColor.rgb*=mix(.60,.20,vZ.z)*vec3(1.,.90,.82); // soot, and cracks that glow
            if(vZ.x>0.){ vec2 q=abs(vLedN.y)>.9?vLedP.xz:abs(vLedN.x)>.5?vLedP.zy:vLedP.xy; float e=abs(textureLod(normalMap,q*.085+vec2(.31,.77),.7).a+.02*cut.a-.52); glow=clamp((.020-e)*62.,0.,1.); float on=min(vZ.x,1.); glow=(glow*glow+max(0.,.07-e*1.1)*on)*on*vZ.w; } } }`)
      .replace('#include <opaque_fragment>', /* glsl */`
        float up=smoothstep(3.6,8.5,vLedP.y); if(up>0.){ vec2 q=(abs(gN.y)>.6?vLedP.xz:abs(gN.x)>.5?vLedP.zy:vLedP.xy)*.21; float t=uTime*.021;
          float c=textureLod(uWater,q+vec2(t,t*.6),1.5).r+textureLod(uWater,q*1.27+vec2(-t*.8,t*.9)+.4,1.5).r;
          outgoingLight+=diffuseColor.rgb*uNet*(c*c*up*uTube*.30*(1.-.5*wN.y)); }
        if(uZone>1.5){ if(uZone<2.5){ float h=max(dot(wN,vZ.yzw),0.); h*=h; h*=h; h*=h; h*=h; outgoingLight+=(vec3(.86,1.,.96)*uSky*(uTube*.22*vTub.w)*h+vLedE*.30)*(h*(.35+.65*clamp(vZ.x,0.,1.))); } // sheen of the wet stone
          else outgoingLight+=(vec3(1.7,.27,.015)+vec3(.5,.42,.06)*glow*glow)*glow+diffuseColor.rgb*vec3(1.9,.62,.10)*vZ.y; }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'led-masonry'; return m;
}

// ---------- the same relief on the processor ----------
const fr = x => x - Math.floor(x), h21 = (x, y) => { let a = fr(x * .1031), b = fr(y * .1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
const wrap = (x, n) => ((x % n) + n) % n, fade = f => f * f * f * (f * (f * 6 - 15) + 10);
const vnoise = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), f = fade(x - i), g = fade(y - j), a = h21(wrap(i, n), wrap(j, n)), b = h21(wrap(i + 1, n), wrap(j, n)), c = h21(wrap(i, n), wrap(j + 1, n)), d = h21(wrap(i + 1, n), wrap(j + 1, n)); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
export const macro = (u, v) => { let s = 0, a = .5, n = 0, p = 3; for (let i = 0; i < 3; i++) { s += a * vnoise(u * p + i * 17, v * p + i * 17, p); n += a; a *= .5; p *= 2; } return s / n; };

/** Lays blocks into one geometry. Always the same room: the random numbers start from a fixed seed. */
export class Mason {
  constructor(seed = 1) { this.s = seed; this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
  rnd() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  /**
   * One visible side of a block. f = { o, u, v, n }: a point, two directions along the side and the direction it looks at.
   * It fills u0..u1, v0..v1 up to the middle of the joints. back: how far the face lies behind the plane, drop: depth of the
   * joint, gap: width of the worn edge, rough: how uneven (1 = split stone, 0 = sawn), tint: colour factor.
   */
  side(f, u0, u1, v0, v1, { back = 0, drop = .16, gap = .035, rough = 1, tint = 1, warm = 0, cell = .9, joint = .14, line = 0 } = {}) {
    const { o, u, v, n } = f, w = u1 - u0, h = v1 - v0, nx = Math.max(1, Math.min(8, Math.round(w / cell))), ny = Math.max(1, Math.min(8, Math.round(h / cell))), first = this.p.length / 3, flip = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] < 0;
    const ou = this.rnd() * 9, ov = this.rnd() * 9, fu = this.rnd() < .5 ? -1 : 1, fv = this.rnd() < .5 ? -1 : 1, lean = [(this.rnd() - .5) * .05 * rough, (this.rnd() - .5) * .05 * rough], jit = [0, 0, 0, 0].map(() => (this.rnd() - .5) * .03 * rough);
    const add = (a, b, d, na, nb, k) => { const nl = 1 / Math.hypot(na, nb, 1), s = (fu * a + ou) / T, t = (fv * b + ov) / T;
      for (let q = 0; q < 3; q++) { this.p.push(o[q] + u[q] * a + v[q] * b - n[q] * d); this.n.push((u[q] * na + v[q] * nb + n[q]) * nl); } this.t.push(s, t); this.c.push(k * tint * (1 + warm), k * tint, k * tint * (1 - warm)); };
    const g = Math.min(gap, w * .3, h * .3);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { // the face
      const x = i / nx, y = j / ny, ex = i === 0 ? -1 : i === nx ? 1 : 0, ey = j === 0 ? -1 : j === ny ? 1 : 0, a = u0 + g + (w - 2 * g) * x + (ex < 0 ? jit[0] : ex > 0 ? jit[1] : 0) * (.4 + y), b = v0 + g + (h - 2 * g) * y + (ey < 0 ? jit[2] : ey > 0 ? jit[3] : 0) * (.4 + x), m = macro((fu * a + ou) / T, (fv * b + ov) / T);
      add(a, b, back - (m - .5) * AMP * 1.5 * rough + (x - .5) * lean[0] * w + (y - .5) * lean[1] * h + (ex || ey ? .018 + .03 * rough : 0), ex * .38, ey * .38, ex || ey ? .86 : 1);
    }
    const ring = [], rim = []; for (let i = 0; i <= nx; i++) ring.push([i, 0]); for (let j = 1; j <= ny; j++) ring.push([nx, j]); for (let i = nx - 1; i >= 0; i--) ring.push([i, ny]); for (let j = ny - 1; j > 0; j--) ring.push([0, j]);
    for (const [i, j] of ring) { const ex = i === 0 ? -1 : i === nx ? 1 : 0, ey = j === 0 ? -1 : j === ny ? 1 : 0; rim.push(this.p.length / 3); add(ex < 0 ? u0 : ex > 0 ? u1 : u0 + w * i / nx, ey < 0 ? v0 : ey > 0 ? v1 : v0 + h * j / ny, back + drop, ex * 1.6, ey * 1.6, joint); }
    const tri = (a, b, c) => flip ? this.i.push(a, c, b) : this.i.push(a, b, c), at = (i, j) => first + j * (nx + 1) + i;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { tri(at(i, j), at(i + 1, j), at(i + 1, j + 1)); tri(at(i, j), at(i + 1, j + 1), at(i, j + 1)); }
    for (let k = 0; k < ring.length; k++) { const l = (k + 1) % ring.length, a = at(...ring[k]), b = at(...ring[l]); tri(rim[k], rim[l], b); tri(rim[k], b, a); }
  }
  /** Free-standing block, centre and size. faces: which sides to make, of '+x -x +y -y +z -z'. turn: rotation around y, tip: around z. */
  block(x, y, z, w, h, d, faces = '+x -x +y +z -z', opt = {}, turn = 0, tip = 0) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, turn, tip)), dir = (a, b, c) => new THREE.Vector3(a, b, c).applyMatrix4(m).toArray(), D = { x: [w, dir(1, 0, 0)], y: [h, dir(0, 1, 0)], z: [d, dir(0, 0, 1)] };
    for (const f of faces.split(' ')) { const s = f[0] === '-' ? -1 : 1, k = f[1], [a, b] = k === 'x' ? ['z', 'y'] : k === 'y' ? ['x', 'z'] : ['x', 'y'], n = D[k][1].map(q => q * s), e = opt.gap ?? .04;
      this.side({ o: [x + n[0] * D[k][0] / 2, y + n[1] * D[k][0] / 2, z + n[2] * D[k][0] / 2], u: D[a][1], v: D[b][1], n }, -D[a][0] / 2 + e / 2, D[a][0] / 2 - e / 2, -D[b][0] / 2 + e / 2, D[b][0] / 2 - e / 2, { rough: .25, drop: e / 2, joint: .8, ...opt, gap: e / 2 }); }
  }
  /** Courses of blocks between the heights in `levels`. holes: [u0, u1, v0, v1] stay open. */
  courses(f, u0, u1, levels, holes = [], { long = 2.4, opt = {} } = {}) {
    let old = [];
    for (let k = 0; k + 1 < levels.length; k++) {
      const v0 = levels[k], v1 = levels[k + 1], cuts = holes.filter(h => h[2] < v1 - .01 && h[3] > v0 + .01).sort((a, b) => a[0] - b[0]), now = []; let from = u0;
      for (const c of [...cuts, [u1, u1]]) {
        const to = Math.min(c[0], u1); let x = from;
        while (to - x > .05) {
          let l = (long * (.55 + .5 * (v1 - v0))) * (.62 + .8 * this.rnd()), left = to - x - l; if (left < .7) l = left < 0 || to - x < long * 1.5 ? to - x : l - .7;
          if (x + l < to - .01 && old.some(q => Math.abs(q - x - l) < .28)) l += l > 1.4 ? -.5 : .5; if (to - x - l < .3) l = to - x;       // joints never line up with the course below
          const r = this.rnd(), broken = r < .022, tone = .80 + .42 * this.rnd();
          this.side(f, x, x + l, v0, v1, { back: broken ? .15 : .085 * this.rnd() * this.rnd() + .01, drop: broken ? .08 : .15, rough: broken ? 1.7 : .75 + .5 * this.rnd(), tint: tone * (broken ? .75 : 1), warm: (this.rnd() - .45) * .07, ...opt });
          x += l; if (x < to - .01) now.push(x);
        }
        from = Math.max(from, c[1]);
      }
      old = now;
    }
  }
  /** shade(x, y, z, out) may darken or tint every corner: out = [r, g, b]. */
  geometry(shade = null) {
    const g = new THREE.BufferGeometry(), a = (n, v, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(v, s));
    if (shade) for (let i = 0, o = [1, 1, 1]; i < this.p.length; i += 3) { o[0] = o[1] = o[2] = 1; shade(this.p[i], this.p[i + 1], this.p[i + 2], o); for (let k = 0; k < 3; k++) this.c[i + k] *= o[k]; }
    a('position', this.p, 3); a('normal', this.n, 3); a('uv', this.t, 2); a('color', this.c, 3); g.setIndex(this.i); return g;
  }
}
