// Soft shadows without shadow maps. Every person is three capsules (trunk with head, two legs) taken from the skeleton,
// so a lying body casts the shadow of a lying body. Shaders work out how much of the light from the ceiling openings, and of
// the glow of the floor and the end wall, those capsules hide from a point. About 45 vectors per frame go to the graphics card.
import * as THREE from 'three';

export const PEOPLE = 5; const ROW = 8;
/** uWho: x, z, how far the shadow reaches, 0 = nobody, else 1 + height of the lowest foot. uCap: 6 capsule ends and 2 lamps per person. */
export const SHADE = { uWho: { value: Array.from({ length: PEOPLE }, () => new THREE.Vector4()) }, uCap: { value: Array.from({ length: PEOPLE * ROW }, () => new THREE.Vector4()) }, uScene: { value: 0 } }; // uScene: 1 in burn-out scenes, where colours no longer warn of anything and shadows may be dark

const HEAD = /* glsl */`
uniform vec4 uWho[${PEOPLE}], uCap[${PEOPLE * ROW}];
/* Closest approach of the ray p + s*d (s from 0 to top) to the line a..a+ab. Returns the gap, and s in w. */
vec4 gapTo(vec3 p, vec3 d, float top, vec3 a, vec3 ab){ vec3 w=p-a; float A=dot(d,d), B=dot(d,ab), C=dot(ab,ab)+1e-4, D=dot(d,w), E=dot(ab,w);
  float t=clamp((A*E-B*D)/max(A*C-B*B,1e-4),0.,1.), s=clamp((B*t-D)/A,0.,top); t=clamp((E+B*s)/C,0.,1.); return vec4(w+d*s-ab*t,s); }
`;
/** For the floor, per pixel. x = darkness under and around the body, y = share of the ceiling light that is blocked. */
export const FLOOR_SHADE = HEAD + /* glsl */`
vec2 bodyShade(vec3 p, int i){
  vec4 who=uWho[i]; int o=i*${ROW}; float open=1.; vec2 lamp=vec2(0.);
  for(int k=0;k<3;k++){ vec4 a=uCap[o+k*2]; vec3 ab=uCap[o+k*2+1].xyz-a.xyz, w=p-a.xyz, v=ab*clamp(dot(w,ab)/(dot(ab,ab)+1e-4),0.,1.)-w; float r=a.w, rr=r*r;
    open*=1.-min(.93,rr*(.45+.55*clamp(v.y*inversesqrt(dot(v,v)+1e-4),0.,1.))/(dot(v,v)*.42+rr*.42));
    // An opening is long in x and short in z: the shadow is softer sideways, and softer the higher the limb.
    for(int j=0;j<2;j++){ vec4 L=uCap[o+6+j]; if(L.w<=0.) continue; vec4 g=gapTo(p,L.xyz-p,1.,a.xyz,ab);
      float wx=r+1.7*g.w, wz=r+.03+.7*g.w; lamp[j]+=(r*1.25/(r+1.3*g.w))*smoothstep(1.25,.35,length(vec2(g.x/wx,length(g.yz)/wz))); } }
  float y=max(who.w-1.-p.y,0.), q=length(p.xz-who.xy)/(.56+.20*y);          // where you will land: stays visible in the air, wider and paler
  return vec2(1.-open*(1.-.72/(1.+.70*y)*exp(-q*q*1.35)), min(lamp.x,1.)*uCap[o+6].w+min(lamp.y,1.)*uCap[o+7].w);
}`;
/** For walls and kerb, per corner. d = where the light mostly comes from, wide = how large that light is. Returns the share that is left. */
export const WALL_SHADE = HEAD + /* glsl */`
float bodyLeft(vec3 p, vec3 d, float wide){ float left=1.; d=normalize(d+1e-5);
  for(int i=0;i<${PEOPLE};i++){ vec4 who=uWho[i]; if(who.w<=0.) continue; vec2 h=who.xy-p.xz; if(dot(h,h)>20.) continue; int o=i*${ROW};
    vec3 a=(uCap[o+3].xyz+uCap[o+5].xyz)*.5, b=uCap[o+1].xyz; vec4 g=gapTo(p,d,6.,a,b-a); float w=.30+wide*g.w;
    left*=1.-.85*(.42/(.30+wide*.8*g.w+.12))*smoothstep(1.35,.1,length(g.xyz)/w)*smoothstep(4.4,2.4,length(h)); }
  return left; }`;

const a = new THREE.Vector3(), b = new THREE.Vector3(), z = new THREE.Vector3(), lamps = Array.from({ length: 8 }, () => ({ w: 0, i: 0 }));
/** Reads the bones (their world matrices must be up to date) and fills the uniforms. TUBE: the row of ceiling lights (light.js).
 *  key: the lamp behind the body in burn-out scenes. Then it alone casts the shadow, towards the camera. */
export function updateShade(avatars, cine, TUBE, on = true, key = null) {
  SHADE.uScene.value = cine.on ? 1 : 0;
  for (let i = 0; i < PEOPLE; i++) {
    const av = avatars[i], who = SHADE.uWho.value[i], B = av?.b, C = SHADE.uCap.value, o = i * ROW;
    if (!on || !B || !av.root.visible || (cine.on && !av.body.visible)) { who.w = 0; continue; }
    const hips = B.hips.matrixWorld.elements, bulk = av.look?.bulk || 1; if (hips[13] < -.9) { who.w = 0; continue; } // below the floor
    a.setFromMatrixPosition(B.hips.matrixWorld); b.setFromMatrixPosition(B.head.matrixWorld); z.setFromMatrixColumn(B.head.matrixWorld, 1).normalize(); b.addScaledVector(z, .10);
    C[o].set(a.x, a.y, a.z, .27 * bulk); C[o + 1].set(b.x, b.y, b.z, 0); const top = Math.max(a.y, b.y); let x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z), low = 99;
    for (let s = 0; s < 2; s++) {
      const f = B['foot' + s].matrixWorld; b.setFromMatrixPosition(f); z.setFromMatrixColumn(f, 2).normalize(); b.addScaledVector(z, .09); z.setFromMatrixColumn(f, 1).normalize(); b.addScaledVector(z, -.07);
      C[o + 2 + s * 2].set(a.x, a.y, a.z, .135); C[o + 3 + s * 2].set(b.x, b.y, b.z, 0); low = Math.min(low, b.y); x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); z0 = Math.min(z0, b.z); z1 = Math.max(z1, b.z);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.max(x1 - x0, z1 - z0) / 2 + .7; let far = 0; low = 1 + Math.max(-.9, low - .06);
    if (cine.on && key) { const k = 14 / key.length(); C[o + 6].set(cx + key.x * k, key.y * k, cz + key.z * k, .9); C[o + 7].set(cx, 9, cz, 0); who.set(cx, cz, half + Math.min(3.4, Math.max(0, top) * Math.hypot(key.x, key.z) / key.y), low); continue; }
    // The two openings that matter most here. Weights are counted from the third one, so nothing jumps when another one takes over.
    let sum = 0, p = -1, q = -1, third = 0;
    for (let t = 0; t < TUBE.n; t++) { const lx = t % 2 ? TUBE.x : -TUBE.x, dx = Math.max(0, Math.abs(cx - lx) - TUBE.len / 2), dz = cz - (TUBE.z0 + t * TUBE.step), d2 = dx * dx + dz * dz + TUBE.y * TUBE.y; sum += lamps[t].w = 1 / (d2 * Math.sqrt(d2)); }
    for (let t = 0; t < TUBE.n; t++) if (p < 0 || lamps[t].w > lamps[p].w) { q = p; p = t; } else if (q < 0 || lamps[t].w > lamps[q].w) q = t;
    for (let t = 0; t < TUBE.n; t++) if (t !== p && t !== q) third = Math.max(third, lamps[t].w);
    for (let j = 0; j < 2; j++) { const t = j ? q : p, lx = t % 2 ? TUBE.x : -TUBE.x, lz = TUBE.z0 + t * TUBE.step, w = Math.min(1, Math.max(0, (lamps[t].w - third) / sum * 3.4 - .06)); C[o + 6 + j].set(lx, TUBE.y, lz, w); if (w > 0) far = Math.max(far, Math.hypot(lx - cx, lz - cz)); }
    who.set(cx, cz, half + Math.min(3, Math.max(0, top) / Math.max(4, TUBE.y - top) * far), low);
  }
}
