// The LED floor is the light source of the whole room. Every surface asks this shader
// chunk how much coloured light reaches it from the floor and from the LED wall.
import * as THREE from 'three';
import { W, L } from '../game/patterns.js';
import { SHADE, WALL_SHADE } from './shadow.js'; // shadow hook

export const FC = 4, FR = 6, WC = 4, WR = 2;           // coarse light grid: floor and wall
export const WALL = { z: -13.9, w: 17.4, y0: 0.35, h: 10.44, cols: 20, rows: 12 };
export const U = {
  uFL: { value: Array.from({ length: FC * FR }, () => new THREE.Vector3()) },
  uWL: { value: Array.from({ length: WC * WR }, () => new THREE.Vector3()) },
  uFloorTex: { value: null }, uWallTex: { value: null },
  uTime: { value: 0 }, uPulse: { value: 0 }, uTube: { value: 1 },   // uTube: brightness of the ceiling openings
  uHaze: { value: new THREE.Vector3() },   // stone hook: colour of the haze, set in hall.js
  // zone hook: which place of the tower this is, and its colours (zones.js): daylight, light nets of the water, water, beams, shadows
  uZone: { value: 0 }, uSky: { value: new THREE.Vector3(1, 1, 1) }, uNet: { value: new THREE.Vector3(.30, .55, .58) }, uDeep: { value: new THREE.Vector3(.0035, .010, .0105) }, uShaft: { value: new THREE.Vector3(.50, .80, .92) }, uDark: { value: new THREE.Vector3(.93, 1, 1.09) }
};
/** Ceiling lights: five openings to the sky, 3.4 long and 1.5 wide, every 7 units, alternating left and right. */
export const TUBE = { n: 5, z0: -9, step: 7, x: 3.6, y: 11.3, len: 3.4, wide: 1.5 }; // stone hook: openings instead of tubes

// withDir: also returns where the light mostly comes from (length 0..1 = how one-sided it is).
const chunk = withDir => { const D = (v, w) => withDir ? `{ float w = dot(${w}, vec3(.3,.6,.1)); dir += ${v}*w; sum += w; }` : ''; return /* glsl */`
uniform vec3 uFL[${FC * FR}];
uniform vec3 uWL[${WC * WR}];
uniform sampler2D uFloorTex;
vec3 ledLight(vec3 p, vec3 n${withDir ? ', out vec3 dir' : ''}){
  vec3 e = vec3(0.);${withDir ? ' dir = vec3(0.); float sum = 1e-4;' : ''}
  for(int r=0;r<${FR};r++) for(int c=0;c<${FC};c++){
    vec3 l = vec3((float(c)+.5)*${(W / FC).toFixed(3)}-${(W / 2).toFixed(1)}, 0., (float(r)+.5)*${(L / FR).toFixed(4)}-${(L / 2).toFixed(1)}) - p;
    float d2 = dot(l,l)+4.; float id = inversesqrt(d2);
    e += uFL[r*${FC}+c]*max(dot(n,l)*id+.12,0.)*clamp(-l.y*id+.18,0.,1.)*(5.2/d2);
    ${D('l*id', `uFL[r*${FC}+c]*(clamp(-l.y*id+.18,0.,1.)*5.2/d2)`)}
  }
  for(int r=0;r<${WR};r++) for(int c=0;c<${WC};c++){
    vec3 l = vec3((float(c)+.5)*${(WALL.w / WC).toFixed(3)}-${(WALL.w / 2).toFixed(2)}, ${(WALL.y0 + WALL.h * 0.75).toFixed(2)}-float(r)*${(WALL.h / 2).toFixed(2)}, ${WALL.z.toFixed(1)}) - p;
    float d2 = dot(l,l)+5.; float id = inversesqrt(d2);
    e += uWL[r*${WC}+c]*max(dot(n,l)*id+.05,0.)*clamp(-l.z*id+.1,0.,1.)*(5./d2);
    ${D('l*id', `uWL[r*${WC}+c]*(clamp(-l.z*id+.1,0.,1.)*5./d2)`)}
  }
  // Glow from the tiles right next to (or under) this point.
  vec2 uv = vec2(p.x/${W.toFixed(1)}+.5, p.z/${L.toFixed(1)}+.5);
  vec2 cl = clamp(uv, vec2(.04), vec2(.96));
  float off = length((uv-cl)*vec2(${W}.,${L}.));
  vec3 near = texture2D(uFloorTex, cl).rgb*.4 + (texture2D(uFloorTex, cl+vec2(.07,0.)).rgb+texture2D(uFloorTex, cl-vec2(.07,0.)).rgb
    +texture2D(uFloorTex, cl+vec2(0.,.05)).rgb+texture2D(uFloorTex, cl-vec2(0.,.05)).rgb)*.15;
  near *= exp(-max(p.y,0.)*.62-off*.5)*.62; e += near*(.55-.45*n.y);
  ${D(`normalize(vec3((cl.x-.5)*${W.toFixed(1)}-p.x, -max(p.y,0.)-.4, (cl.y-.5)*${L.toFixed(1)}-p.z))`, 'near')}${withDir ? ' dir /= sum;' : ''}
  return e;
}`; };
export const LIGHT_GLSL = chunk(false);

/* Light for big static things. Per corner: colour, amount and main direction of the LED light, and the ceiling tubes.
   Per pixel: that light on the detail of the normal map, plus the floor mirrored in the paint or metal. This replaces
   three.js' own light loop, so a textured wall costs less than an untextured one did. */
const V_HEAD = /* glsl */`
varying vec3 vLedE, vLedD, vLedP, vLedN, vHaze; varying vec4 vTub; uniform vec3 uHaze; // stone hook: vHaze
${WALL_SHADE}
${chunk(true)}
vec4 tubeLight(vec3 p){ vec4 s=vec4(0.); for(int i=0;i<${TUBE.n};i++){ float x=mod(float(i),2.)<.5?-${TUBE.x}:${TUBE.x};
  vec3 l=vec3(clamp(p.x,x-${TUBE.len / 2},x+${TUBE.len / 2}),${TUBE.y},${TUBE.z0.toFixed(1)}+float(i)*${TUBE.step.toFixed(1)})-p; float d2=dot(l,l)+.35, w=mix(.10,1.,smoothstep(-.35,.7,l.y))*13./d2; // stone hook: daylight is stronger than tubes
 
  s+=vec4(l*inversesqrt(d2),1.)*w; } return s; }`;
const V_MAIN = /* glsl */`#include <project_vertex>
  vec4 ledP=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    ledP=instanceMatrix*ledP;
  #endif
  vLedP=(modelMatrix*ledP).xyz; vLedN=inverseTransformDirection(transformedNormal, viewMatrix);
  vLedE=ledLight(vLedP, vLedN, vLedD); vTub=tubeLight(vLedP);
  { vec3 sp=vLedP+vLedN*.05; vLedE*=bodyLeft(sp,vLedD,.6); vTub*=bodyLeft(sp,vTub.xyz,.2); } // shadow hook
  vHaze=uHaze*(1.-exp(-distance(vLedP,cameraPosition)*.04)); // stone hook`;
const F_HEAD = 'varying vec3 vLedE, vLedD, vLedP, vLedN, vHaze; varying vec4 vTub; uniform float uTube, uMirror; uniform vec3 uSky; uniform sampler2D uFloorTex;'; // zone hook: uSky
const F_MAIN = /* glsl */`
  vec3 wN=inverseTransformDirection(normal, viewMatrix), gN=normalize(vLedN), wV=normalize(cameraPosition-vLedP);
  float ao=1., rg=max(roughnessFactor,.2);
  #ifdef USE_ROUGHNESSMAP
    ao=texelRoughness.r;
  #endif
  float ndv=max(dot(wN,wV),0.), fr=1.-ndv; fr*=fr*fr*fr;
  vec3 F0=mix(vec3(.04), diffuseColor.rgb, metalnessFactor), F=F0+(max(vec3(1.-rg),F0)-F0)*fr;
  vec3 led=vLedE*clamp(1.+1.7*dot(wN-gN,vLedD),.15,2.5);
  vec3 tubeC=vec3(.86,1.,.96)*uSky;
  float tl=length(vTub.xyz)+1e-4; vec3 tD=vTub.xyz/tl;
  float tub=(max(dot(wN,vTub.xyz),0.)+.10*vTub.w+.012)*uTube;
  outgoingLight=(diffuseColor.rgb*(1.-metalnessFactor)+F0*metalnessFactor*.55)*(led+tubeC*tub)*ao;
  // Highlight of the nearest tubes and of the LED light.
  float sh=2./(rg*rg*rg*rg+.004), nh=max(dot(wN,normalize(tD+wV)),0.), nl=max(dot(wN,normalize(vLedD+wV*1.0001)),0.);
  F*=1.-.5*rg;
  outgoingLight+=F*ao*(tubeC*(tl*uTube*(sh*.10+.3)*exp2((nh-1.)*sh)) + vLedE*(.16*exp2((nl-1.)*7.)));
  // The floor seen in the surface: one lookup, softer and fainter the rougher the spot is.
  vec3 wR=reflect(-wV,normalize(mix(gN,wN,.3)));
  if(uMirror>0. && wR.y<-.02){ float t=vLedP.y/-wR.y; vec2 h=vLedP.xz+wR.xz*t, o=max(abs(h)-vec2(7.6,12.6),0.);
    outgoingLight+=textureLod(uFloorTex, h/vec2(16.,26.)+.5, 0.).rgb*F*(uMirror*ao*(1.-rg*.85)*smoothstep(.02,.12,-wR.y)*exp(-(o.x+o.y)*.55-t*.05)); }
  outgoingLight+=vHaze; // stone hook
`;
// stone hook: the same for matt stone and wood: no highlights, no mirror image, so about half the work.
const F_MATT = /* glsl */`
  vec3 wN=inverseTransformDirection(normal, viewMatrix), gN=normalize(vLedN); float ndv=max(dot(normal,normalize(vViewPosition)),0.);
  outgoingLight=diffuseColor.rgb*(vLedE*clamp(1.+1.7*dot(wN-gN,vLedD),.15,2.5)+vec3(.86,1.,.96)*uSky*((max(dot(wN,vTub.xyz),0.)+.10*vTub.w+.012)*uTube))+vHaze;
`;
/**
 * Makes a standard material receive light from the LED floor and wall.
 * vertex: true is for big static surfaces: light per corner, detail per pixel, own cheap light model (see above).
 * mirror: strength of the floor's reflection, only with vertex.
 */
export function lit(mat, { rim = 0, rimColor = 0xffffff, vertex = false, mirror = 1 } = {}) {
  if (vertex) {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uFL: U.uFL, uWL: U.uWL, uFloorTex: U.uFloorTex, uTube: U.uTube, uMirror: { value: mirror }, uHaze: U.uHaze, uSky: U.uSky, ...SHADE }); // shadow hook, stone hook
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_HEAD).replace('#include <project_vertex>', V_MAIN);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F_HEAD)
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor=metalness;
          #ifdef USE_ROUGHNESSMAP
            metalnessFactor*=texelRoughness.b;
          #endif`)
        .replace('#include <lights_physical_fragment>', '').replace('#include <lights_fragment_begin>', '').replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '').replace('#include <aomap_fragment>', '')
        .replace('#include <opaque_fragment>', (mirror ? F_MAIN : F_MATT) + '#include <opaque_fragment>'); // stone hook: F_MATT
    };
    mat.customProgramCacheKey = () => 'led-vertex';
    return mat;
  }
  const rc = new THREE.Color(rimColor);
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uFL: U.uFL, uWL: U.uWL, uFloorTex: U.uFloorTex, uRim: { value: new THREE.Vector4(rc.r, rc.g, rc.b, rim) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLedP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ledP = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          ledP = instanceMatrix*ledP;
        #endif
        vLedP = (modelMatrix*ledP).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLedP;\nuniform vec4 uRim;\n' + LIGHT_GLSL)
      .replace('#include <opaque_fragment>', `
        vec3 ledN = inverseTransformDirection(normal, viewMatrix);
        vec3 ledE = ledLight(vLedP, ledN);
        outgoingLight += diffuseColor.rgb*ledE;
        float ledF = pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),3.5);
        outgoingLight += (uRim.rgb*.22 + ledE*.45)*uRim.a*ledF;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'led';
  return mat;
}
