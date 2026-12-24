// Connects a skinned person (human.js) to the burn-out scenes: which bones the physical body moves and how thick
// they are, and the material that burns away from the ground up. avatar.js only calls linkBody(this).
import * as THREE from 'three';
import { ARM, J } from './human.js';

// ---------- burning away ----------
export const WOUNDS = 5; const cut = { value: -9 }, stain = { value: Array.from({ length: WOUNDS }, () => new THREE.Vector4()) }; // stain: place on the standing body (as modelled) and size, 0 = none
let ember = null; // one spare material for whoever burns: everyone else keeps the plain one
function emberOf(mat) {
  if (ember) return ember;
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey(); ember = mat.clone(); ember.side = THREE.DoubleSide;
  ember.onBeforeCompile = (s, r) => {
    base.call(mat, s, r); s.uniforms.uCut = cut; s.uniforms.uStain = stain;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uCut; varying vec3 vRest; uniform vec4 uStain[${WOUNDS}];`)
      // Soaked cloth: darker and wetter towards the wound, with ragged edges; it creeps down further than up.
      .replace('float roughnessFactor=det.b;', `float roughnessFactor=det.b; { float w=0., n=sin(vRest.x*61.+sin(vRest.y*37.)*2.)*sin(vRest.y*53.+vRest.z*47.)*.10+sin(vRest.x*23.-vRest.y*19.+vRest.z*29.)*.13+(det.a-.7)*.35;
        for(int i=0;i<${WOUNDS};i++){ vec4 k=uStain[i]; if(k.w<.004) continue; vec3 d=(vRest-k.xyz)/k.w; d.y*=d.y<0.?.52:1.25; w=max(w,1.-length(d)*.72+n); }
        float wet=smoothstep(.16,.34,w), deep=smoothstep(.3,.75,w); diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*vec3(.60,.04,.03)+vec3(.080,.0016,.0012),vec3(.150,.0022,.0018),deep),wet); roughnessFactor=mix(roughnessFactor,.27,wet*.85); }`)
      .replace('#include <clipping_planes_fragment>', `float burn=vLedP.y-uCut-.030*sin(vLedP.x*21.+vLedP.z*13.)-.016*sin(vLedP.z*47.-vLedP.x*39.+vLedP.y*17.); if(burn<0.) discard;
        #include <clipping_planes_fragment>`)
      // Charred towards the edge, the edge itself glows; through the hole you look at embers, not at the inside of a shell.
      .replace('#include <opaque_fragment>', `outgoingLight=gl_FrontFacing?outgoingLight*smoothstep(-.02,.34,burn)+vec3(2.6,.62,.07)*exp(-burn*30.):uCut<-8.?outgoingLight*.3:vec3(1.5,.27,.03)*(.22+.78*exp(-burn*4.5));
        #include <opaque_fragment>`);
  };
  ember.customProgramCacheKey = () => key + '-ember'; return ember;
}

/** The bones the physical body moves, and how thick the body is around them. b: bones by name. */
export function rigOf(b, look) {
  const k = look.bulk || 1; return {
    hips: b.hips, spine: b.spine, chest: b.chest, neck: b.neck, head: b.head, tail: look.hair === 'pony' ? b.tail : null,
    cl: b.clav1, lu: b.upper1, ll: b.fore1, lh: b.hand1, lt: b.thigh1, ls: b.shin1, lf: b.foot1, cr: b.clav0, ru: b.upper0, rl: b.fore0, rh: b.hand0, rt: b.thigh0, rs: b.shin0, rf: b.foot0,
    all: Object.values(b), base: b.hips.position.clone().set(0, J.hips, 0), hand: J.fore + .10, top: .20, arm: ARM, finger: .22, foot: [J.ankle, .10, .30],
    // How far the surface is from each joint; two numbers = lying flat, lying on the side (ankle: lying, standing).
    size: { shoulder: [(look.top === 'hoodie' ? .215 : .195) * k, .125 * k], hip: [.235 * k, .175 * k], ankle: [.115, J.ankle], elbow: .078, palm: .068, knee: .105, neck: .12, head: [.175, .145], trunk: [.315 * k, .27 * k], belly: .44,
      limb: { ua: .10 * k, fa: look.top === 'hoodie' ? .085 : .07, th: .135 * k, kn: .108 * k, hem: (look.bottom === 'shorts' ? .162 : .108) * k, an: .095, hand: .092, skull: .165, foot: .24 } } // thickness of the solid parts
  };
}

let warmed = false;
/** Gives an avatar: rig (for Puppet), cut (a plane, constant 9 = whole), burn(height), eyes(closed), scene(on). */
export function linkBody(a) {
  const b = a.b, mesh = a.mesh, plain = mesh.material, hot = emberOf(plain);
  a.rig = rigOf(b, a.look);
  a.cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 9);
  a.burn = y => { a.cut.constant = -y; cut.value = y; const m = y > -9 || a.hurtOn ? hot : plain; mesh.material = m; };
  /** Blood on the clothes. list: [x, y, z, size] on the standing body; grow: 0..1. null = clean. Only one person at a time. */
  a.stain = (list, grow = 1) => { a.hurtOn = !!list; stain.value.forEach((v, i) => { const s = list?.[i]; if (s) v.set(s[0], s[1], s[2], s[3] * grow); else v.set(0, 0, 0, 0); }); };
  a.eyes = shut => a.face.close(shut);
  a.scene = on => { mesh.frustumCulled = !on; if (a.shield) a.shield.visible = false; a.face.scene(on); if (a.hurtOn) a.stain(null); a.burn(-9); }; // the bones leave the place where the body's bounds are
  // The first person drawn wears the spare material for one frame, so it is compiled during loading and not at the moment of death.
  if (!warmed) { warmed = true; mesh.material = hot; const old = mesh.onAfterRender; mesh.onAfterRender = () => { if (mesh.material === hot && cut.value <= -9) mesh.material = plain; mesh.onAfterRender = old; }; }
}
