// Procedural textures, computed once on the graphics card while the game loads.
// After that they are ordinary textures: no processor work at all while playing.
import * as THREE from 'three';

/** Seamless noise helpers. Every function repeats after `per` cells, so textures tile. */
export const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vnoise(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  float a=h21(mod(i,per)), b=h21(mod(i+vec2(1,0),per)), c=h21(mod(i+vec2(0,1),per)), d=h21(mod(i+1.,per)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
/* uv in 0..1, per = cells across at the first octave (whole number). Returns about 0..1 */
float fbm(vec2 uv, float per, int oct){ float s=0., a=.5, n=0.; for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*vnoise(uv*per+float(i)*17., per); n+=a; a*=.5; per*=2.; } return s/n; }
/* x = distance to nearest point, y = to second nearest, z = random id of the cell */
vec3 worley(vec2 uv, float per){ vec2 p=uv*per, i=floor(p), f=fract(p); vec3 r=vec3(9.,9.,0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,per); float d=length(g+h22(c)-f); if(d<r.x) r=vec3(d,r.x,h21(c+7.)); else if(d<r.y) r.y=d; } return r; }
/* Thin random scratches: 0 or up to 1 on a scratch. density = share of cells with one */
float scratches(vec2 uv, float per, float density, float width){ vec2 p=uv*per, i=floor(p); float s=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=i+vec2(x,y), k=mod(c,per); if(h21(k+3.)>density) continue; vec2 o=h22(k+11.); float a=h21(k+23.)*6.2832, l=.25+.7*h21(k+31.);
    vec2 d=p-c-o, t=vec2(cos(a),sin(a)); float u=dot(d,t), v=dot(d,vec2(-t.y,t.x))+.12*sin(u*2.+a); s=max(s,smoothstep(width*per,0.,abs(v))*smoothstep(l,l*.6,abs(u))*(.4+.6*h21(k+41.))); } return s; }
`;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false;

const jobs = [];
/** Starts building the shaders of a bake now, in the background, and paints it when finishBakes() is called. steps: [material, target] pairs. */
export function later(renderer, steps, run) {
  const old = renderer.getRenderTarget(), layer = renderer.getActiveCubeFace(); for (const [m, rt] of steps) { quad.material = m; renderer.setRenderTarget(rt); renderer.compile(quad, cam); } renderer.setRenderTarget(old, layer); jobs.push(run);
}
/** Paints everything that is waiting, in order. Call it once before the first picture. */
export function finishBakes() { for (const run of jobs.splice(0)) run(); }

function pass(renderer, w, h, type, glsl, uniforms, main) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...uniforms }, vertexShader: 'varying vec2 vUv0; void main(){ vUv0=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv0;\n' + NOISE_GLSL + glsl + main });
  later(renderer, [[m, rt]], () => { quad.material = m; const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(quad, cam); renderer.setRenderTarget(old); m.dispose(); }); return rt.texture;
}

/** One free-form RGBA texture. glsl defines: vec4 tex(vec2 uv). hdr: true stores linear half floats, false 8 bit. */
export const bakeTexture = (renderer, { size = 512, height = size, glsl, hdr = false }) =>
  pass(renderer, size, height, hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, glsl, {}, '\nvoid main(){ gl_FragColor=tex(vUv0); }');

/**
 * A full surface. glsl defines:
 *   void surface(vec2 uv, out vec3 albedo, out float rough, out float metal, out float ao, out float height)
 * albedo is LINEAR (not sRGB). `bump` scales the relief: height difference 0..1 across the texture, typical 2..12.
 * Returns ready material parameters: { map, normalMap, roughnessMap, metalnessMap, aoMap } (the last three share one texture).
 */
export function bakeSurface(renderer, { size = 512, height = size, glsl, bump = 4 }) {
  const px = { px: { value: new THREE.Vector2(1 / size, 1 / height) }, bump: { value: bump } }, call = 'vec3 a; float r,m,o,h; surface(vUv0,a,r,m,o,h);';
  const map = pass(renderer, size, height, THREE.HalfFloatType, glsl, {}, `\nvoid main(){ ${call} gl_FragColor=vec4(a,1.); }`);
  const orm = pass(renderer, size, height, THREE.UnsignedByteType, glsl, {}, `\nvoid main(){ ${call} gl_FragColor=vec4(o,r,m,h); }`);
  const normalMap = pass(renderer, size, height, THREE.UnsignedByteType, 'uniform vec2 px; uniform float bump;\n' + glsl, px, `
    float H(vec2 u){ vec3 a; float r,m,o,h; surface(fract(u),a,r,m,o,h); return h; }
    void main(){ vec2 d=vec2(H(vUv0-vec2(px.x,0.))-H(vUv0+vec2(px.x,0.)), H(vUv0-vec2(0.,px.y))-H(vUv0+vec2(0.,px.y)))*bump*.5/(px*512.);
      gl_FragColor=vec4(normalize(vec3(d,1.))*.5+.5,1.); }`);
  return { map, normalMap, roughnessMap: orm, metalnessMap: orm, aoMap: orm };
}
