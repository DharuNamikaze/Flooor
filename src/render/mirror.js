// The people (and falling blocks) mirrored in the glossy tiles: one extra picture of only those objects, seen from below the
// floor, in a small texture. The tile shader (panel.js) looks it up at the same place on the screen. The end wall and the
// ceiling openings do not need this: panel.js calculates their reflections.
import * as THREE from 'three';
import { PEOPLE } from './shadow.js';

const LAYER = 1, MAX = 480, FAR = 15;             // people further away than that have a mirror image of a few pixels: not worth drawing them twice
export const MIRROR = { uMir: { value: null }, uMirOn: { value: 0 }, uMirY: { value: 0 } };   // uMirOn: 0 off, 1 people only, 2 falling blocks too. uMirY: height of the mirror

/** For the tile shader. Needs uWho from shadow.js. p = point on the tile, clip = its mirror image on the screen, d = view direction, n = slope, rough 0..1. */
export const MIRROR_GLSL = /* glsl */`
uniform sampler2D uMir; uniform float uMirOn, uMirY;
vec4 people(vec3 p, vec4 clip, vec3 d, vec2 n, float rough){
  // How far behind this spot does a mirrored person stand? That gives the height in the mirror image, and so blur and fading.
  float l=length(d.xz)+1e-3, far=uMirOn>1.5?1.5:99.; vec2 e=d.xz/l;
  for(int i=0;i<${PEOPLE};i++){ if(uWho[i].w<=0.) continue; vec2 g=uWho[i].xy-p.xz; float s=dot(g,e); if(s>-1.3 && abs(g.x*e.y-g.y*e.x)<1.6) far=min(far,max(s,0.)); }
  if(far>90.) return vec4(0.);
  float h=min(far*-d.y/l,4.), lod=clamp(log2(1.+h*(.55+4.5*rough)),0.,3.6);
  vec2 q=clip.xy/clip.w*.5+.5; q.x=1.-q.x; q+=n*vec2(.012+.018*h);
  float k=(.0016+.0058*min(h,2.))*(1.+3.*rough);                  // rough floors smear a reflection up and down
  vec4 m=textureLod(uMir,q,lod)*.4+(textureLod(uMir,q+vec2(0.,k),lod)+textureLod(uMir,q-vec2(0.,k),lod))*.3;
  return m*exp(-h*(.22+.9*rough));
}`;

const S = new THREE.Matrix4().makeScale(1, -1, 1), F = new THREE.Matrix4().makeScale(-1, 1, 1), pv = new THREE.Matrix4(), box = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 1.7), plane = new THREE.Vector4(), q = new THREE.Vector4(), size = new THREE.Vector2(), oldC = new THREE.Color();

export class Mirror {
  constructor(renderer, scene, camera, avatars, fx) {
    Object.assign(this, { r: renderer, scene, camera, avatars, fx, on: true });
    this.rt = new THREE.WebGLRenderTarget(MAX, 270, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); MIRROR.uMir.value = this.rt.texture;
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(LAYER); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    for (const a of avatars) a.body.traverse(o => { if (o.isMesh) o.layers.enable(LAYER); }); fx.crates.layers.enable(LAYER);
    scene.traverse(o => { if (o.isLight) o.layers.enable(LAYER); });   // same lights, so the same compiled shaders
  }
  /** Call once per frame when all matrices are up to date. allow: false on low quality. y: height of the tiles under the body in burn-out scenes.
   *  hidden: the player whose head is shrunk away in first person; the mirror still shows it. */
  render(allow, y = 0, hidden = null) {
    MIRROR.uMirOn.value = 0; if (!allow || !this.on || this.camera.position.y < y + .15) return;
    const { r, scene, camera, cam, rt } = this; box.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let mode = 0;
    for (const a of this.avatars) { a.far = true; if (!a.root.visible || !a.body.visible) continue; const e = a.b.hips.matrixWorld.elements; if (e[13] < y - .6 || Math.hypot(e[12] - camera.position.x, e[14] - camera.position.z) > FAR) continue; ball.center.set(e[12], 2 * y - e[13], e[14]); if (box.intersectsSphere(ball)) { mode = 1; a.far = false; } }
    for (const m of this.fx.meteors) if (m.life > 0 && m.y < 5) { ball.center.set(m.d.x, 2 * y - m.y, m.d.z); if (box.intersectsSphere(ball)) mode = 2; }
    if (!mode) return;
    r.getDrawingBufferSize(size); const k = Math.min(.5, MAX / Math.max(size.x, size.y)), w = Math.max(16, Math.round(size.x * k)), h = Math.max(16, Math.round(size.y * k)); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    // The view from under the floor. A mirrored view would turn every triangle inside out, so it is flipped left to right as well.
    S.elements[13] = 2 * y; cam.matrixWorldInverse.copy(F).multiply(camera.matrixWorldInverse).multiply(S); cam.matrixWorld.copy(cam.matrixWorldInverse).invert();
    const P = cam.projectionMatrix.copy(camera.projectionMatrix), e = P.elements; e[8] *= -1; e[12] *= -1;
    // Near plane = the floor: whatever is below it (a body in the trapdoor) is cut off for free.
    const v = cam.matrixWorldInverse.elements; plane.set(v[4], v[5], v[6], -(v[4] * v[12] + v[5] * v[13] + v[6] * v[14]) - y);
    q.set((Math.sign(plane.x) + e[8]) / e[0], (Math.sign(plane.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); plane.multiplyScalar(2 / plane.dot(q));
    e[2] = plane.x; e[6] = plane.y; e[10] = plane.z + 1; e[14] = plane.w; cam.projectionMatrixInverse.copy(P).invert();
    const head = hidden && hidden.rig.neck, was = head && head.scale.x; if (head && was < .5) { head.scale.setScalar(1); head.updateMatrixWorld(true); }
    const seen = this.avatars.map(a => a.root.visible); for (const a of this.avatars) if (a.far) a.root.visible = false;
    const old = r.getRenderTarget(), bg = scene.background, al = r.getClearAlpha(); r.getClearColor(oldC); scene.background = null; r.setClearColor(0, 0);
    r.setRenderTarget(rt); r.clear(); r.render(scene, cam); r.setRenderTarget(old); r.setClearColor(oldC, al); scene.background = bg; MIRROR.uMirOn.value = mode; MIRROR.uMirY.value = y;
    this.avatars.forEach((a, i) => { a.root.visible = seen[i]; });
    if (head && was < .5) { head.scale.setScalar(was); head.updateMatrixWorld(true); }
  }
}
