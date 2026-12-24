// The players: realistic people in streetwear. Bodies come from human.js, surfaces from cloth.js.
// Each person is one skinned mesh (one draw); per frame the processor only sets the bone angles below.
import * as THREE from 'three';
import { lit } from './light.js';
import { peopleTexture } from './cloth.js';
import { J, buildPerson, makeBones } from './human.js';
import { Physique } from './physique.js';
import { Face } from './face.js';
import { Showman } from './emotes.js';
import { linkBody } from './bodylink.js';
import { Limp } from './limp.js';

// c holds the real cloth, skin and hair colours; color is the player's signal colour, worn only as small accents.
export const LOOKS = [
  { name: 'Ace', color: '#ffe14a', seed: 11, tall: .985, fem: 1, bulk: .97, top: 'hoodie', bottom: 'joggers', hair: 'pony', stripe: 'sleeve', back: 'bar', front: .104, c: { top: 0xcfc8b8, sleeve: 0xcfc8b8, rib: 0xbdb5a4, lining: 0xe0b92c, cord: 0xe8e2d2, pants: 0x3a3c43, sock: 0xe8e6e0, skin: 0xd6a588, palm: 0xe2b397, hair: 0x35211a, eye: 0x4a2c18, shoe: 0xdedbd2, shoe2: 0xf0c020, sole: 0xe9e6de, grip: 0x6b6459, lace: 0xf2f0ea, accent: 0xf2c61e } },
  { name: 'Volt', color: '#b48cff', seed: 23, tall: 1, fem: 0, bulk: 1, top: 'tee', bottom: 'jeans', hair: 'cap', stripe: 'band', wrist: true, back: 'bar', jaw: 1.02, nose: 1.12, lips: 1.15, beard: .8, c: { top: 0x8d8798, sleeve: 0x8d8798, rib: 0x5d5670, pants: 0x4a5670, sock: 0xd8d6d0, skin: 0x8a6047, palm: 0xb58d74, hair: 0x15100e, eye: 0x24140c, shoe: 0x4d4a55, shoe2: 0x9a6cf0, sole: 0xe4e1da, grip: 0x8d8678, lace: 0xd8d4e4, cap: 0x3c3650, brim: 0x3c3650, accent: 0x9468ee } },
  { name: 'Neko', color: '#ff8fd0', seed: 37, tall: .965, fem: 1, bulk: .95, top: 'long', bottom: 'jeans', hair: 'buns', stripe: 'band', back: 'bar', front: .098, jaw: .96, nose: .92, c: { top: 0xe2dcd0, sleeve: 0xc98aa2, rib: 0xb9758f, pants: 0x8499b4, sock: 0xe8e6e0, skin: 0xe6b898, palm: 0xe9bfa6, hair: 0xd8bd8a, eye: 0x3c5a5e, shoe: 0xe6e0dc, shoe2: 0xec78b6, sole: 0xf0ece6, grip: 0xb08a5c, lace: 0xf4f0ee, accent: 0xee74b4 } },
  { name: 'Tank', color: '#6fd3ff', seed: 53, tall: 1.03, fem: 0, bulk: 1.13, top: 'tee', bottom: 'shorts', hair: 'fade', stripe: 'sleeve', back: 'bar', wrist: true, front: .092, nape: -.05, jaw: 1.06, nose: 1.22, lips: 1.3, beard: .5, c: { top: 0x3f5668, sleeve: 0x3f5668, rib: 0x32434f, pants: 0x55585c, sock: 0xe4e4e0, skin: 0x5c4032, palm: 0x9c7358, hair: 0x0f0b0a, eye: 0x1c100a, shoe: 0x34383e, shoe2: 0x46b8ee, sole: 0xe6e6e2, grip: 0x4a4a4c, lace: 0xcfd8dc, accent: 0x46b8ee } },
  { name: 'Zip', color: '#ff9b4a', seed: 71, tall: 1.005, fem: 0, bulk: .96, top: 'hoodie', bottom: 'joggers', hair: 'messy', stripe: 'sleeve', pantStripe: true, back: 'bar', front: .100, jaw: .97, c: { top: 0x3b4049, sleeve: 0x3b4049, rib: 0x33373f, lining: 0xc9772c, cord: 0xd8d2c6, pants: 0xa8977a, sock: 0xe8e6e0, skin: 0xcb9c7c, palm: 0xdcab8c, hair: 0x54301a, eye: 0x4f5a34, shoe: 0xb9ad98, shoe2: 0xf0862c, sole: 0xe6dfd2, grip: 0x80613c, lace: 0xeee8dc, accent: 0xf0862c } }
];

let cloth = null;
/** One material for every person: colour comes from the vertices, all surface detail from the baked array. */
function material(renderer) {
  if (cloth) return cloth;
  const det = { value: peopleTexture(renderer) }; cloth = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { rim: .16, rimColor: 0xdfe8f0 });
  const base = cloth.onBeforeCompile;
  cloth.onBeforeCompile = (s, r) => {
    base(s, r); s.uniforms.uDet = det;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux; varying vec2 vAux, vDet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vDet=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uDet; varying vec2 vAux, vDet;')
      .replace('#include <map_fragment>', 'vec4 det=texture(uDet,vec3(vDet,vAux.x)); vec3 dye=clamp(vColor.rgb,0.,1.); diffuseColor.rgb*=dye*(det.a*1.25);').replace('#include <color_fragment>', '')   // clamped: at triangle edges the smoothed picture samples slightly outside
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=det.b;')
      .replace('#include <normal_fragment_begin>', 'float nl=dot(vNormal,vNormal); vec3 normal=nl>1e-5?vNormal*inversesqrt(nl):normalize(vViewPosition), nonPerturbedNormal=normal;')   // never divides by zero between two opposite faces
      .replace('#include <normal_fragment_maps>', `{ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vDet), s1=dFdy(vDet); vec3 a=cross(q1,normal), b=cross(normal,q0), t=a*s0.x+b*s1.x, u=a*s0.y+b*s1.y;
        float m=max(dot(t,t),dot(u,u)); vec2 d=det.rg*2.-1.; if(m>1e-20) normal=normalize((t*d.x+u*d.y)*inversesqrt(m)+normal*sqrt(max(.05,1.-dot(d,d)))); vec3 eye=normalize(vViewPosition); normal-=2.*min(0.,dot(normal,eye))*eye; }`)   // stretched armpits and tilted threads may face away: turn them back, or the rim light makes them glow
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=dye*(clamp(vAux.y,0.,1.)*det.a);');
  };
  cloth.customProgramCacheKey = () => 'led-people'; return cloth;
}

// Pose = a flat list of numbers. Side 0 is +x (the person's left), side 1 is -x.
const N = Object.fromEntries('y,x,z,hipX,hipY,hipZ,spX,spY,spZ,chX,chY,chZ,nkX,hdX,hdY,hdZ,cl0,cl1,uX0,uX1,uY0,uY1,uZ0,uZ1,fX0,fX1,fY0,fY1,haX0,haX1,tX0,tX1,tZ0,tZ1,sX0,sX1,aX0,aX1'.split(',').map((k, i) => [k, i])), COUNT = Object.keys(N).length;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3(), c3 = new THREE.Vector3(), c4 = new THREE.Vector3(), c5 = new THREE.Vector3();
const HIP = J.hipY, SHANK = J.hipY - J.ankle - J.thigh, TAU = Math.PI * 2;
/** Smooth value from evenly spaced keys, u in 0..1. */
const keyed = (K, u) => { const n = K.length - 1, x = clamp(u, 0, 1) * n, i = Math.min(n - 1, x | 0), f = x - i, a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(n, i + 2)]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
// The foot while it swings forward: ankle position and toe angle at eight even moments.
const SW_Z = [-.64, -.80, -.62, -.24, .20, .54, .62, .46], SW_Y = [.29, .56, .76, .80, .66, .46, .26, .175], SW_A = [1.10, 1.45, 1.35, .95, .45, .02, -.16, -.04];

// Jumping, over the time in the air: thigh forwards and knee bend of a standing jump, of the leading and of the trailing leg of a running one.
const HOP_T = [-.12, .12, .95, .62, .34], HOP_K = [.10, .42, 1.42, .85, .42];
const LEAP_T = [1.10, 1.52, 1.42, .95, .52], LEAP_K = [1.55, 1.62, 1.10, .55, .30];
const TRAIL_T = [-.55, -.28, .45, .72, .30], TRAIL_K = [.22, .95, 1.60, 1.30, .62];

export class Avatar {
  constructor(look, renderer) {
    this.look = look; this.root = new THREE.Group(); this.root.userData.avatar = this; this.run = 0; this.t = Math.random() * 9; this.land = 0; this.fall = 0; this.vy = 0; this.lean = 0; this.yaw = null; this.w = 1; this.state = ''; this.sore = this.ache = this.was = this.side = 0; this.act = null; this.curl = 1;
    this.pose = new Float32Array(COUNT); this.from = new Float32Array(COUNT); this.now = new Float32Array(COUNT);
    const { byName, face, list } = makeBones(); byName.hips.updateMatrixWorld(true); this.b = byName;
    const cloth = material(renderer); this.mesh = new THREE.SkinnedMesh(buildPerson(look), cloth); this.mesh.add(byName.hips); this.mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4()); this.mesh.boundingSphere = this.mesh.geometry.boundingSphere; byName.head.scale.setScalar(1.055); this.face = new Face(face);
    // From the game cameras a simpler copy is enough: triangles smaller than a pixel only cost time.
    const near = this.mesh.geometry, far = near.userData.far; this.near = 240; this.mesh.onBeforeRender = (r, s, cam) => { if (cam.layers.mask === 2) return; /* the small mirror picture has no say in this */ const m = this.mesh.matrixWorld.elements, c = cam.matrixWorld.elements, h = r.getRenderTarget()?.height || r.domElement.height, px = 1.35 * cam.projectionMatrix.elements[5] * h / Math.max(.1, Math.hypot(m[12] - c[12], m[13] - c[13], m[14] - c[14])); this.mesh.geometry = px < this.near * (this.mesh.geometry === far ? 1.08 : .96) ? far : near; };
    this.body = new THREE.Group(); this.body.scale.setScalar(look.tall); this.body.add(this.mesh); this.root.add(this.body);
    // Unused players cost nothing: skip their bones while hidden.
    this.root.updateMatrixWorld = function (f) { if (this.visible) THREE.Group.prototype.updateMatrixWorld.call(this, f); };
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1.55, 28, 20), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec3 n,v,p;void main(){vec4 m=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-m.xyz;p=position;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec3 n,v,p;uniform float t;void main(){float f=pow(max(0.,1.-abs(dot(normalize(n),normalize(v)))),2.5);float s=smoothstep(.9,1.,sin(p.y*14.-t*6.));gl_FragColor=vec4(vec3(.15,.8,1.6)*(f*1.3+s*.12),1.);}'
    }));
    this.shield.position.y = 1.4; this.shield.visible = false; this.root.add(this.shield);
    this.phys = new Physique(N, COUNT, look.tall, look.seed); // weight, springs, feet on the tiles
    this.show = new Showman(this, N, COUNT); // victory emotes
    linkBody(this); this.limp = new Limp(this); // the ragdoll of a living body; rig, cut, burn, eyes, scene for the death scenes
  }

  /** Places a foot: ankle at (z, y) from the ground under the hips, toes turned down by a, moved sideways by x. */
  foot(P, i, z, y, a, x = 0) {
    const s = i ? -1 : 1, pit = P[N.hipX], dz = z - P[N.z], h = HIP + P[N.y] - y, dx = x - P[N.x] - s * J.hipX, D = clamp(Math.hypot(dz, h, dx), .35, J.thigh + SHANK - .004);
    const th = Math.atan2(dz, h) + Math.acos(clamp((J.thigh ** 2 + D * D - SHANK ** 2) / (2 * J.thigh * D), -1, 1)), kn = Math.PI - Math.acos(clamp((J.thigh ** 2 + SHANK ** 2 - D * D) / (2 * J.thigh * SHANK), -1, 1));
    P[N.tX0 + i] = -th - pit; P[N.sX0 + i] = kn; P[N.aX0 + i] = a + th - kn; P[N.tZ0 + i] = Math.asin(clamp(dx / D, -.7, .7)) - P[N.hipZ];
  }
  arms(P, i, x, z, f, y = 0, c = 0) { P[N.uX0 + i] = x; P[N.uZ0 + i] = z; P[N.fX0 + i] = f; P[N.uY0 + i] = y; P[N.cl0 + i] = c; P[N.fY0 + i] = 0; P[N.haX0 + i] = -.12; }

  stand(P, beat) { // relaxed, weight shifting, light bounce with the music
    const b = Math.sin(beat * Math.PI * 2), sw = Math.sin(this.t * .9), br = Math.sin(this.t * 1.7), up = .5 + .5 * b;
    P[N.y] = -.007 - .012 * up; P[N.x] = .035 * sw; P[N.hipZ] = -.030 * sw; P[N.hipX] = .03; P[N.spX] = .02 + .012 * br; P[N.spZ] = .030 * sw; P[N.chX] = .01 + .015 * br; P[N.chZ] = .015 * sw; P[N.nkX] = .02; P[N.hdX] = -.03 + .035 * up; P[N.hdY] = .10 * Math.sin(this.t * .53);
    for (const i of [0, 1]) { const s = i ? -1 : 1; this.foot(P, i, i ? -.085 : .095, J.ankle, 0, s * .150); this.arms(P, i, -.10 - .03 * b, .17 + .012 * br, -.42 - .06 * up, -.25, -.02); }
  }
  running(P, sp) {
    const r = ease(.6, 7.5, sp), L = this.stride(sp), st = mix(.52, .26, r), tr = Math.min(1.34, st * L), ph = this.run / TAU, c = Math.cos(this.run - .25), s2 = Math.sin(this.run - .25), v = Math.cos((ph - st / 2) * 2 * TAU);
    P[N.y] = -.045 - .055 * r - .050 * v * mix(.4, 1, r); P[N.hipX] = .10 * r + .02; P[N.hipY] = -.16 * c * r; P[N.hipZ] = .055 * s2 * r - .5 * this.lean; P[N.spX] = .07 * r; P[N.spY] = .14 * c * r; P[N.chX] = .05 * r; P[N.chY] = .24 * c * r; P[N.chZ] = -.030 * s2 * r; P[N.spZ] = -.3 * this.lean;
    P[N.nkX] = -.08 * r; P[N.hdX] = -.12 * r - .02 * v; P[N.hdY] = -.20 * c * r; P[N.hdZ] = .5 * this.lean;             // head stays level and looks ahead
    for (const i of [0, 1]) {
      const p = (((ph + i * .5) % 1) + 1) % 1, s = i ? -1 : 1, w = mix(.17, .095, r);
      if (p < st) { const u = p / st, roll = ease(.45, 1, u) * 1.10 * r + ease(.6, 1, u) * .5 * (1 - r), ball = tr * (.5 - u) + .22, ca = Math.cos(roll), sa = Math.sin(roll); this.foot(P, i, ball - .22 * ca + .10 * sa, .06 + .10 * ca + .22 * sa, roll - .04 * (1 - u), s * w); }
      else { const u = (p - st) / (1 - st), k = tr / 1.34; this.foot(P, i, keyed(SW_Z, u) * k - .02 * (1 - u), mix(J.ankle + .10 * Math.sin(u * Math.PI) + .10 * (1 - u) * r, keyed(SW_Y, u), r), keyed(SW_A, u) * mix(.35, 1, r), s * w); }
      const sw = (i ? 1 : -1) * c * (1 + .10 * Math.sin(this.run * .37 + i * 2 + this.look.seed)); this.arms(P, i, mix(-.08, .02, r) - sw * .82 * r, .13 + .05 * r, mix(-.45, -1.62, r) - .28 * sw * r, -.30 - .22 * r * Math.max(0, sw), .04 * r); 
    }
  }
  stride(sp) { return 2.0 + .34 * sp; }
  air(P, vy, sp = 0) { // the legs keep moving all the way: u = 0 leaving the floor, .5 at the top, 1 back on it
    const u = clamp((12.6 - vy) / 25.2, 0, 1), k = this.lead, r = ease(1.5, 6, sp), top = Math.sin(u * Math.PI), dn = ease(.55, 1, u), up = 1 - ease(0, .4, u), t = this.flip ? Math.sin(Math.PI * Math.min(1, this.flip * 1.05)) * this.curl : 0;
    P[N.y] = .03; P[N.hipX] = .08 + mix(.20, .14, r) * top + .06 * r; P[N.spX] = .05 + .16 * top; P[N.chX] = -.06 * up + .10 * top; P[N.nkX] = -.06; P[N.hdX] = -.10 - .10 * top + .20 * dn; P[N.chY] = (k ? -1 : 1) * (.20 - .34 * u) * r; P[N.hipY] = -P[N.chY] * .5;
    for (const i of [0, 1]) {
      const lead = i === k, s = i ? -1 : 1, th = mix(keyed(HOP_T, u) + (lead ? .10 : -.08), keyed(lead ? LEAP_T : TRAIL_T, u), r), kn = mix(keyed(HOP_K, u) + (lead ? .1 : 0), keyed(lead ? LEAP_K : TRAIL_K, u), r);
      P[N.tX0 + i] = -mix(th, 1.95, t) - P[N.hipX]; P[N.sX0 + i] = mix(kn, 2.25, t); P[N.aX0 + i] = mix(.62 * up + .22 * top - .06 * dn, .4, t); P[N.tZ0 + i] = s * (.05 + .07 * top * (1 - r));
      // Standing jump: both arms throw the body up, then spread for balance. Running: opposite arm and leg.
      const ax = mix(-2.25 * up - .95 * top - .45 * dn, lead ? .55 * up - .30 * top - .70 * dn : -1.85 * up - 1.05 * top - .25 * dn, r), az = .20 + mix(.62, .42, r) * top + .55 * dn, fx = mix(-.55 * up - .75 * top - .50 * dn, -1.25 * up - .95 * top - .60 * dn, r);
      this.arms(P, i, mix(ax, -1.0, t), mix(az, .30, t), mix(fx, -1.75, t), -.2 * up, .10 * up + .05 * dn);
    }
  }
  dash(P) {
    P[N.y] = -.34; P[N.hipX] = .72; P[N.spX] = .16; P[N.chX] = .10; P[N.nkX] = -.28; P[N.hdX] = -.42; const k = this.lead;
    this.foot(P, k, .50, .20, -.05, (k ? -1 : 1) * .12); this.foot(P, 1 - k, -.80, .34, 1.15, (k ? 1 : -1) * .13);
    for (const i of [0, 1]) this.arms(P, i, i === k ? .95 : .55, .30, i === k ? -.35 : -.70, 0, .03);
  }
  stun(P) {
    const f = Math.sin(this.t * 17), g = Math.cos(this.t * 13); P[N.y] = .04; P[N.hipX] = -.34; P[N.hipZ] = .12 * f; P[N.spX] = -.16; P[N.chX] = -.14; P[N.chY] = .18 * g; P[N.nkX] = .14; P[N.hdX] = .18; P[N.hdZ] = -.12 * f;
    for (const i of [0, 1]) { const s = i ? -f : f; this.arms(P, i, -1.35 + .55 * s, .95 + .2 * g, -.70 - .25 * s, 0, .10); P[N.tX0 + i] = -.75 + .38 * s; P[N.sX0 + i] = .95 - .35 * s; P[N.aX0 + i] = .4; P[N.tZ0 + i] = (i ? -1 : 1) * .16; }
  }
  dead(P) { // knees give way, falls onto the back, limbs settle
    const f = this.fall, a = ease(0, .42, f), b = ease(.16, .66, f), c = f > .66 ? Math.exp(-(f - .66) * 7) * Math.abs(Math.sin((f - .66) * 15)) : 0;
    P[N.y] = -.38 * a * (1 - b) - (HIP - .235) * b + .05 * c; P[N.z] = -.38 * b; P[N.hipX] = -.16 * a - 1.40 * b + .04 * c; P[N.spX] = .30 * a * (1 - b) + .02 * b + .05 * c; P[N.chX] = .16 * a * (1 - b) - .02 * b; P[N.nkX] = .25 * a * (1 - b) - .02 * b + .15 * c; P[N.hdX] = .22 * a * (1 - b) + .02 * b; P[N.hdY] = .55 * b; P[N.hipZ] = .04 * b;
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lift = Math.sin(b * Math.PI) * (i ? .22 : .10); this.foot(P, i, mix(i ? .02 : .08, i ? .84 : .42, b), mix(J.ankle, i ? .13 : J.ankle, b) + lift, mix(0, i ? -1.15 : -.05, b), s * mix(.17, i ? .34 : .26, b)); this.arms(P, i, mix(-.55 * a, i ? .06 : -.02, b), mix(.45 * a, i ? 1.05 : 1.95, b), mix(-.9 * a, i ? -.30 : -.75, b), i ? -.1 : 0, .1); if (b > 0) P[N.fY0 + i] = -s * 1.2 * b;
    }
  }

  /** floor(x, z): height of the tile there. */
  update(p, dt, { beat = 0, mood = 'play', hidden = false, floor = null, sad = false, danger = false, face = 0, own = false } = {}) {
    this.t += dt; const sp = Math.hypot(p.vx, p.vz), P = this.pose; P.fill(0);
    this.root.position.set(p.x, p.y + .03, p.z); this.root.rotation.set(0, p.yaw, 0); // all three: after a death scene the other two may be half a turn
    this.run += sp * dt * TAU / this.stride(sp);
    // Leaning, landing and crouching come from physique.js (this.lean and this.land stay 0).
    this.fall = mood === 'dead' ? this.fall + dt : 0;
    const st = mood === 'dance' && (this.show.on || p.ground && sp < 2.5) ? 'dance' : mood === 'dead' ? 'dead' : p.stun > 0 ? 'stun' : p.dashT > 0 ? 'dash' : !p.ground ? 'air' : 'ground';
    if (st !== this.state) { // blend out of the last pose; the leading leg follows the running step
      this.from.set(this.now); this.w = this.state ? 0 : 1; this.state = st; if (st === 'air' || st === 'dash') this.lead = Math.sin(this.run) > 0 ? 1 : 0;
    }
    if (st !== 'dance') this.show.stop(); if (st === 'dance') this.show.pose(P, p, dt, beat, face); else if (st === 'dead') this.dead(P); else if (st === 'stun') this.stun(P); else if (st === 'dash') this.dash(P); else if (st === 'air') this.air(P, p.vy, sp);
    else {
      const m = ease(.25, 2.4, sp); if (m < 1) this.stand(P, beat); if (m > 0) { if (m < 1) { const S = this.idle ||= new Float32Array(COUNT); S.set(P); P.fill(0); this.running(P, sp); for (let i = 0; i < COUNT; i++) P[i] = mix(S[i], P[i], m); } else this.running(P, sp); }
      if (this.land > .02) this.crouch(P, this.land * mix(.40, .17, m));
    }
    // Just burned: as long as nothing can hit you again, it shows in how you move. A shield takes the blow without pain.
    if (p.inv > this.was + .3 && mood === 'play' && p.stun > 0) { this.sore = p.inv; this.ache = p.inv > 1.3 ? 1 : .6; this.side = Math.random() < .5 ? 0 : 1; } this.was = p.inv; this.sore = mood === 'play' ? Math.max(0, this.sore - dt) : 0;
    if (this.sore > 0 && (st === 'ground' || st === 'air')) this.hurting(P, this.ache * ease(0, .55, this.sore), sp);
    if (this.act) this.act(P, N); // movements of the way between two floors
    this.w = Math.min(1, this.w + dt / (st === 'dead' ? .10 : st === 'dash' ? .05 : st === 'dance' ? .25 : .11)); const w = this.w * this.w * (3 - 2 * this.w), Q = this.now, F = this.from; for (let i = 0; i < COUNT; i++) Q[i] = w < 1 ? mix(F[i], P[i], w) : P[i];
    this.apply(this.show.shown = this.phys.step(Q, p, dt, st === 'dance' ? 'dead' : st, this, floor), p, sp); this.phys.legsTo(this.b); if (st !== 'dance' && st !== 'dead' && dt > 0 && !hidden) this.clear(dt); if (st === 'dance') this.show.place(dt, floor || (() => 0));
    const o = this.phys.blow; if (o && dt > 0 && mood === 'play') this.limp.hit(o.dx, o.dz, o.k, o.legs); if (hidden || own) this.limp.stop(); else this.limp.update(p, dt, floor || (() => 0), this.phys.raise - .03, mood !== 'play');
    this.face.update(p, dt, mood, !hidden && !!this.mesh.geometry.userData.far, sad, danger); // only the full body has a face that moves
    this.shield.visible = p.shield && !hidden; this.shield.material.uniforms.t.value = this.t;
    this.body.visible = !hidden;
  }
  /** Hurt, k = 1 worst: bent over, one hand pressed to the ribs, the other arm hanging, a limp on that side. */
  hurting(P, k, sp) {
    const h = this.side, s = h ? -1 : 1, step = Math.sin(this.run + (h ? Math.PI : 0)), limp = ease(1, 5, sp) * k, gasp = Math.sin(this.t * 11) * .03 * k; let at = (n, v) => { P[n] = mix(P[n], v, k); };
    P[N.spX] += .26 * k + gasp; P[N.chX] += .24 * k + gasp; P[N.hdX] += .10 * k; P[N.spZ] -= s * .13 * k; P[N.chZ] -= s * .10 * k; P[N.hdZ] -= s * .12 * k; P[N.y] -= .05 * k + .07 * limp * Math.max(0, step); P[N.hipZ] += s * .09 * limp * step;
    at(N.uX0 + h, .12); at(N.uZ0 + h, .52); at(N.fX0 + h, -1.95); at(N.uY0 + h, -1.05); at(N.fY0 + h, 0); at(N.haX0 + h, -.3); at(N.uX0 + 1 - h, P[N.uX0 + 1 - h] * .55 - .12); at(N.fX0 + 1 - h, P[N.fX0 + 1 - h] * .6 - .15);
  }
  /** Lowers the hips by d and bends knees, hips and back so that the feet stay put. */
  crouch(P, d) {
    for (const i of [0, 1]) { const t = -P[N.tX0 + i] - P[N.hipX], k = P[N.sX0 + i], a = t - k, y = J.thigh * Math.cos(t) + SHANK * Math.cos(a), z = J.thigh * Math.sin(t) + SHANK * Math.sin(a), pitch = P[N.aX0 + i] - t + k, D = clamp(Math.hypot(z, y - d), .35, J.thigh + SHANK - .004); const th = Math.atan2(z, y - d) + Math.acos(clamp((J.thigh ** 2 + D * D - SHANK ** 2) / (2 * J.thigh * D), -1, 1)), kn = Math.PI - Math.acos(clamp((J.thigh ** 2 + SHANK ** 2 - D * D) / (2 * J.thigh * SHANK), -1, 1)); P[N.tX0 + i] = -th - P[N.hipX] - d * .5; P[N.sX0 + i] = kn; P[N.aX0 + i] = pitch + th - kn; P[N.uX0 + i] += d * .9; P[N.uZ0 + i] += d * .8; }
    P[N.y] -= d; P[N.hipX] += d * .5; P[N.spX] += d * .5; P[N.chX] += d * .3; P[N.hdX] -= d * .9;
  }
  /** Arms swing past the hips and thighs, not through them: they are held out to the side just as far as it takes. */
  clear(dt) {
    const b = this.b, k = this.look.tall, B = this.look.bulk || 1, sleeve = this.look.top === 'hoodie' ? .085 : .068, wide = this.wide ||= [0, 0]; b.hips.updateWorldMatrix(true, true); const m = b.hips.matrixWorld.elements; c0.set(m[0], m[1], m[2]).normalize();
    for (let i = 0; i < 2; i++) {
      const up = b['upper' + i], s = i ? -1 : 1; let more = 0; up.rotation.z += s * wide[i]; up.updateWorldMatrix(false, true); c1.setFromMatrixPosition(up.matrixWorld);
      for (let j = 0; j < 4; j++) { // middle of the forearm, wrist, palm, fingertips
        c2.set(0, [-.2, -.38, -.09, -.2][j] , 0).applyMatrix4(b[(j < 2 ? 'fore' : 'hand') + i].matrixWorld); const thick = [sleeve, sleeve, .088, .078][j], arm = Math.max(.3, c2.distanceTo(c1));
        for (let h = 0; h < 2; h++) { // the thigh, then the trunk
          if (h) { c3.setFromMatrixPosition(b.hips.matrixWorld); c4.setFromMatrixPosition(b.chest.matrixWorld); } else { c3.setFromMatrixPosition(b['thigh' + i].matrixWorld); c4.setFromMatrixPosition(b['shin' + i].matrixWorld); }
          c4.sub(c3); const u = clamp(c5.subVectors(c2, c3).dot(c4) / c4.lengthSq(), 0, 1), R = ((h ? .20 * B : mix(.185 * B, .108, u)) + thick) * k, shift = h ? .06 * B * k : 0; c5.addScaledVector(c4, -u); const out = c5.dot(c0) * s, rest = c5.lengthSq() - out * out; if (rest < R * R) more = Math.max(more, (Math.sqrt(R * R - rest) + shift - out) / arm);
        }
      }
      const add = more > 0 ? Math.min(more, .5) * (1 - Math.exp(-dt * 45)) : -wide[i] * (1 - Math.exp(-dt * .8)); wide[i] = clamp(wide[i] + add, 0, .6); up.rotation.z += s * add;
    }
  }
  /** Copies the pose to the bones. */
  apply(Q, p, sp) {
    const b = this.b; b.hips.position.set(Q[N.x], J.hips + Q[N.y], Q[N.z]); b.hips.rotation.set(Q[N.hipX], Q[N.hipY], Q[N.hipZ]); b.spine.rotation.set(Q[N.spX], Q[N.spY], Q[N.spZ]); b.chest.rotation.set(Q[N.chX], Q[N.chY], Q[N.chZ]); b.neck.rotation.set(Q[N.nkX], Q[N.hdY] * .4, 0); b.head.rotation.set(Q[N.hdX], Q[N.hdY] * .6, Q[N.hdZ]);
    if (this.look.hair === 'pony') { const r = Math.min(1, sp / 9); b.tail.rotation.set((this.fall ? -.28 : .10) + r * .55 + Math.sin(this.run * 2) * .16 * r + clamp(-p.vy * .07, -.4, .9), 0, Math.sin(this.run) * .20 * r); }
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; b['clav' + i].rotation.z = s * (Q[N.cl0 + i] - .06 + clamp(-Q[N.uX0 + i] - 1.4, 0, 1.2) * .22); b['upper' + i].rotation.set(Q[N.uX0 + i], s * Q[N.uY0 + i], s * Q[N.uZ0 + i]); b['fore' + i].rotation.set(Q[N.fX0 + i], Q[N.fY0 + i], 0); b['hand' + i].rotation.set(Q[N.haX0 + i], 0, s * -.06); b['thigh' + i].rotation.set(Q[N.tX0 + i], 0, Q[N.tZ0 + i]); b['shin' + i].rotation.set(Q[N.sX0 + i], 0, 0); b['foot' + i].rotation.set(Q[N.aX0 + i], 0, -Q[N.tZ0 + i]); }
  }
}
