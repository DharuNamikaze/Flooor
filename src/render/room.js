// The arcade room: black walls, ducts, tube lights, wall buttons, hearts sign, timer screen.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { HEART } from './wallart.js';
import { BUTTON_Z, MAX_HEARTS } from '../game/world.js';

const X = 8.95, H = 11.4, Z0 = -14.4, Z1 = 27;
export const KIND = { heart: { c: [3, 0.35, 0.9], css: '#ff5c9a', label: '+1 heart' }, shield: { c: [0.2, 1.7, 3], css: '#5fd0ff', label: 'Shield' }, freeze: { c: [1.7, 2.2, 2.6], css: '#dff4ff', label: 'Freeze' }, charge: { c: [1.6, 0.5, 3], css: '#b98cff', label: 'Full overdrive' } };

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { c, g, t };
};
const FONT = '"Saira Extra Condensed", "Arial Narrow", sans-serif';

export class Room {
  constructor(scene) {
    this.scene = scene;
    const panels = canvas(1024, 512, (g, w, h) => {
      g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) { const v = 60 + Math.random() * 30; g.fillStyle = `rgba(${v},${v},${v + 3},.35)`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1); }
      for (let x = 0; x < w; x += 256) { g.fillStyle = '#15161a'; g.fillRect(x, 0, 4, h); g.fillStyle = '#6a6e74'; g.fillRect(x + 4, 0, 2, h); }
      for (const y of [0, 340]) { g.fillStyle = '#15161a'; g.fillRect(0, y, w, 4); g.fillStyle = '#6a6e74'; g.fillRect(0, y + 4, w, 1); }
      g.fillStyle = '#1c1d21'; for (let x = 20; x < w; x += 256) for (const y of [20, 320, 360, 490]) for (const o of [0, 212]) { g.beginPath(); g.arc(x + o, y, 3.5, 0, 7); g.fill(); }
    }).t;
    panels.wrapS = panels.wrapT = THREE.RepeatWrapping;
    const wallMat = lit(new THREE.MeshStandardMaterial({ map: panels, color: 0x9a9ca0, roughness: 0.85 }), { vertex: true });
    const black = lit(new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7, metalness: 0.2 }), { vertex: true });
    const metal = lit(new THREE.MeshStandardMaterial({ color: 0x5b6067, roughness: 0.45, metalness: 0.35 }), { vertex: true });
    const plane = (w, h, mat, pos, ry, rx = 0, rep = null) => {
      const g = new THREE.PlaneGeometry(w, h, Math.ceil(w), Math.ceil(h)); if (rep) g.attributes.uv.array.forEach((v, i, a) => { a[i] = v * rep[i % 2]; });
      const m = new THREE.Mesh(g, mat); m.position.set(...pos); m.rotation.set(rx, ry, 0); scene.add(m); return m;
    };
    const len = Z1 - Z0, mid = (Z0 + Z1) / 2;
    plane(len, H, wallMat, [-X, H / 2, mid], Math.PI / 2, 0, [3, 1]);
    plane(len, H, wallMat, [X, H / 2, mid], -Math.PI / 2, 0, [3, 1]);
    plane(X * 2, H, wallMat, [0, H / 2, Z0], 0, 0, [1.5, 1]);
    plane(X * 2, H, wallMat, [0, H / 2, Z1], Math.PI, 0, [1.5, 1]);
    plane(X * 2, len, black, [0, H, mid], 0, Math.PI / 2);
    plane(X * 2, len, black, [0, -0.6, mid], 0, -Math.PI / 2).name = 'ground';
    const box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d, Math.ceil(w / 2), 1, Math.ceil(d / 2)); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
    const cyl = (r, l, x, y, z, axis = 'z') => { const g = new THREE.CylinderGeometry(r, r, l, 14, Math.ceil(l / 2)); axis === 'z' ? g.rotateX(Math.PI / 2) : axis === 'x' && g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; };
    const merge = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list), mat); scene.add(m); return m; };
    // Kerb around the floor, raised lobby deck by the entrance.
    merge([box(0.7, 0.5, 27, -8.55, -0.17, 0), box(0.7, 0.5, 27, 8.55, -0.17, 0), box(18, 0.5, 0.6, 0, -0.17, 13.45), box(18, 0.5, 0.9, 0, -0.17, -13.6), box(18, 0.3, 13, 0, -0.1, 20)], black);
    // Ceiling services.
    const pipes = [], ducts = [];
    for (const [x, r, y] of [[-6.8, 0.16, 10.7], [-6.3, 0.1, 10.75], [6.9, 0.2, 10.6], [6.3, 0.09, 10.9], [5.95, 0.09, 10.9], [1.2, 0.12, 11]]) { pipes.push(cyl(r, len, x, y, mid)); for (let z = -12; z < 26; z += 5) pipes.push(cyl(r * 1.35, 0.18, x, y, z)); }
    for (let z = -11; z < 26; z += 7) { pipes.push(cyl(0.08, X * 2, 0, 11.1, z, 'x')); ducts.push(box(X * 2, 0.35, 0.3, 0, 11.15, z + 3)); }
    ducts.push(box(1.9, 0.9, len, -1.6, 10.85, mid)); for (let z = -13; z < 26; z += 2.6) ducts.push(box(2.05, 1.02, 0.12, -1.6, 10.85, z));
    for (let z = -13; z < 26; z += 0.7) ducts.push(box(1.1, 0.05, 0.08, 3.4, 10.7, z)); ducts.push(box(0.05, 0.2, len, 2.85, 10.75, mid), box(0.05, 0.2, len, 3.95, 10.75, mid));
    merge(pipes, metal); merge(ducts, black);
    // Tube lights. Their reflections in the floor are computed in panel.js at the same spots.
    this.tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.8, 1.75) });
    const tubes = [], housings = [];
    for (let i = 0; i < 5; i++) { const z = -9 + i * 7, x = i % 2 ? 3.6 : -3.6; tubes.push(cyl(0.075, 3.4, x, 10.12, z, 'x')); housings.push(box(3.6, 0.16, 0.34, x, 10.28, z), cyl(0.02, 0.9, x - 1.4, 10.75, z, 'y'), cyl(0.02, 0.9, x + 1.4, 10.75, z, 'y')); }
    merge(tubes, this.tubeMat); merge(housings, metal);
    // Frame around the LED wall.
    merge([box(0.35, H, 0.7, -8.75, H / 2, -13.95), box(0.35, H, 0.7, 8.75, H / 2, -13.95), box(18, 0.5, 0.7, 0, 11.05, -13.95)], black);
    // Entrance rail and door.
    merge([cyl(0.06, 11, -2.4, 1.5, 14.3, 'x'), cyl(0.06, 11, -2.4, 0.85, 14.3, 'x'), ...[-7.9, -5, -2, 1, 3.1].map(x => cyl(0.07, 1.6, x, 0.75, 14.3, 'y'))], metal);

    // Wall buttons: white domes, one lights up when it holds a power-up.
    this.buttons = [];
    for (const side of [-1, 1]) for (const z of BUTTON_Z) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.44, 0.12, 28), metal); base.rotation.z = Math.PI / 2; base.position.set(side * (X - 0.06), 1.7, z);
      const mat = new THREE.MeshBasicMaterial({ color: 0x59615f });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 22, 12), mat); dome.scale.x = 0.55; dome.position.set(side * (X - 0.12), 1.7, z);
      scene.add(base, dome); this.buttons.push({ side, z, mat, dome });
    }
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 10, 40), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.halo.rotation.y = Math.PI / 2; this.halo.visible = false;
    this.halo2 = new THREE.Mesh(new THREE.CircleGeometry(1.25, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); this.halo2.visible = false;
    scene.add(this.halo, this.halo2);

    // Hearts sign, timer screen, room name on the left wall. Rules on the right wall.
    const screen = (w, h, cw, ch, pos, gain, ry = Math.PI / 2) => {
      const c = canvas(cw, ch, () => { }); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: c.t, color: new THREE.Color(gain, gain, gain) }));
      m.position.set(...pos); m.rotation.y = ry; scene.add(m); return c;
    };
    this.hearts = screen(5.6, 0.9, 560, 90, [-X + 0.09, 8.35, -6.6], 1.3);
    this.screen = screen(3.3, 2.1, 528, 336, [-X + 0.09, 6.45, -6.6], 1.15);
    merge([box(0.12, 1.1, 5.85, -X + 0.02, 8.35, -6.6), box(0.12, 2.35, 3.55, -X + 0.02, 6.45, -6.6)], black);
    const sign = (text, size, w, h, pos, ry, color, gain, rz = 0) => {
      const c = canvas(w * 100, h * 100, (g, W, H) => { g.fillStyle = color; g.font = `800 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; text.split('\n').forEach((s, i, a) => g.fillText(s, W / 2, H / 2 + (i - (a.length - 1) / 2) * size * 0.88)); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: c.t, transparent: true, color: new THREE.Color(gain, gain, gain), depthWrite: false }));
      m.position.set(...pos); m.rotation.set(0, ry, rz); scene.add(m); return m;
    };
    sign('Floorshock', 170, 7.6, 2, [-X + 0.05, 4.15, -6.6], Math.PI / 2, '#fff', 0.8);
    sign('RED BURNS\nGREEN PAYS', 230, 9.5, 4.6, [X - 0.05, 6.4, -4], -Math.PI / 2, '#dfe6e2', 0.085);
    sign('DO NOT STOP', 210, 9.5, 2.4, [X - 0.05, 6.2, 7.5], -Math.PI / 2, '#dfe6e2', 0.07);
    sign('KEEP JUMPING', 210, 9.5, 2.4, [-X + 0.05, 6.2, 6], Math.PI / 2, '#dfe6e2', 0.07);
    this.last = ''; this.lastH = '';
  }

  /** Redraws the physical screens, only when something on them changed. */
  screens({ time, top, bottom, hearts, alarm, versus }) {
    const key = [time, top, bottom, alarm].join('|');
    if (key !== this.last) {
      this.last = key; const { g, t } = this.screen;
      g.fillStyle = alarm ? '#5c0303' : '#04242c'; g.fillRect(0, 0, 528, 336);
      g.strokeStyle = alarm ? '#ff4030' : '#38c8dd'; g.lineWidth = 6; g.strokeRect(12, 12, 504, 312);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = alarm ? '#ffb0a0' : '#8fe9f5'; g.font = `700 50px ${FONT}`; g.fillText(top, 264, 54, 470);
      g.fillStyle = '#fff'; g.font = `800 200px ${FONT}`; g.fillText(time, 264, 176, 470);
      g.fillStyle = alarm ? '#ffb0a0' : '#8fe9f5'; g.font = `600 44px ${FONT}`; g.fillText(bottom, 264, 290, 470); t.needsUpdate = true;
    }
    const hk = hearts + '|' + versus;
    if (hk !== this.lastH) {
      this.lastH = hk; const { g, t } = this.hearts; g.fillStyle = '#070506'; g.fillRect(0, 0, 560, 90);
      for (let i = 0; i < MAX_HEARTS; i++) HEART.forEach((row, y) => [...row].forEach((c, x) => {
        g.fillStyle = c !== '#' ? '#150a0b' : versus || i < hearts ? '#ff2a22' : '#3a3134'; g.fillRect(i * 80 + 5 + x * 10, 15 + y * 10, 8.6, 8.6);
      })); t.needsUpdate = true;
    }
  }

  update(t, button, flicker) {
    this.tubeMat.color.setRGB(1.5, 1.8, 1.75).multiplyScalar(flicker);
    for (const b of this.buttons) {
      const on = button && b.side === button.side && b.z === button.z;
      if (on) { const k = KIND[button.kind].c, s = 0.8 + 0.5 * Math.sin(t * 9); b.mat.color.setRGB(k[0] * s, k[1] * s, k[2] * s); this.halo.material.color.setRGB(...k); this.halo2.material.color.setRGB(...k); b.dome.scale.set(0.8, 1.35, 1.35); }
      else { b.mat.color.setHex(0x59615f); b.dome.scale.set(0.55, 1, 1); }
    }
    this.halo.visible = this.halo2.visible = !!button;
    if (button) {
      const x = button.side * (X - 0.35), s = 1 + (t * 1.4 % 1) * 0.9;
      this.halo.position.set(x, 1.7, button.z); this.halo.scale.setScalar(s);
      this.halo2.position.set(button.side * (X - 0.1), 1.7, button.z); this.halo2.rotation.y = -button.side * Math.PI / 2;
    }
  }
}
