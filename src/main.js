import './ui/style.css';
import * as THREE from 'three';
import { World, W, L, WARN, HOT, PAD, PADHOT, ISLAND } from './game/world.js';
import { STAGES } from './game/stages.js';
import { U, WALL, FC, FR, WC, WR, TUBE } from './render/light.js'; // shadow hook: TUBE
import { Panel } from './render/panel.js';
import { WallArt } from './render/wallart.js';
import { Room, KIND } from './render/hall.js'; // stone hook: the limestone hall replaces room.js
import { zoneFor, zoneOf, ZONES } from './render/zones.js';
import { Mirror } from './render/mirror.js'; // mirror hook
import { updateShade } from './render/shadow.js'; // shadow hook
import { Avatar, LOOKS } from './render/avatar.js';
import { Blood } from './render/blood.js';
import { Fx } from './render/fx.js';
import { DeathDirector } from './render/deaths.js';
import { Post } from './render/post.js'; import { finishBakes } from './render/bake.js';
import { Audio } from './audio/engine.js';
import { Menu } from './ui/menu.js';
import { Input } from './input.js';
import { Rumble } from './rumble.js';
import { FirstPerson } from './firstperson.js';
import { Guide } from './ui/guide.js';
import { Hud, name } from './ui/hud.js';
import { Climb, NAMES, SHOWN, EARLY } from './render/climb.js';
import { PadNav, padNames, listPads } from './ui/padnav.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;

// ---------- saved progress ----------
const KEY = 'floorshock-1';
const save = { unlocked: 1, best: {}, endless: 0, versus: 0, players: 1, music: 0.7, sfx: 0.85, rumble: 1, look: 1, easy: true, quality: 'auto', cam: 'chase', blood: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* storage may be blocked: play on without it */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* same */ } };

function boot() {
  // ---------- scene ----------
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); }
  catch { $('load').textContent = 'This game needs WebGL 2, which this browser has turned off.'; return; }
  renderer.toneMapping = THREE.NoToneMapping; renderer.localClippingEnabled = true; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020203);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80); camera.rotation.order = 'YXZ';
  const sky = new THREE.HemisphereLight(0xcfe0e4, 0x20262a, 0.55); scene.add(sky);
  const key = new THREE.DirectionalLight(0xe6f2f4, 0.85); key.position.set(4, 10, 8); scene.add(key);

  const floor = new Panel(W, L, 1, 0.085, 0.55, true, renderer); floor.mesh.rotation.x = -Math.PI / 2; scene.add(floor.mesh);
  const wall = new Panel(WALL.cols, WALL.rows, WALL.w / WALL.cols, 0.1, 0.3, false, renderer); wall.mesh.position.set(0, WALL.y0 + WALL.h / 2, WALL.z); scene.add(wall.mesh);
  U.uFloorTex.value = floor.tex; U.uWallTex.value = wall.tex;
  const art = new WallArt(wall), room = new Room(scene, renderer), fx = new Fx(scene, floor, renderer), blood = new Blood(scene, renderer), post = new Post(renderer, scene, camera);
  const avatars = LOOKS.map(l => { const a = new Avatar(l, renderer); a.root.visible = false; scene.add(a.root); return a; });
  const audio = new Audio(), hud = new Hud();
  audio.vol.music = save.music; audio.vol.sfx = save.sfx;

  // ---------- state ----------
  let world, mode = 'menu', humans = 1, carry = null, stage = 0, camMode = save.cam, T = 0;
  let slow = 1, slowT = 0, trauma = 0, wavesF = [], endT = 0, sheetUp = false, camKick = 0, back = 0;
  const camPos = new THREE.Vector3(0, 6, 18), camLook = new THREE.Vector3(0, 3, -8), v = new THREE.Vector3();
  const playing = () => mode === 'play';
  const input = new Input({ playing: () => playing() && !sheetUp, onKey, onTouch: () => { $('touch').hidden = !playing(); } });
  const slowmo = (k, t) => { slow = k; slowT = t; };
  const fp = new FirstPerson(), guide = new Guide($('guide')), inEyes = () => mode !== 'menu' && humans === 1 && camMode === 'fpv' && !climb.on && (world.state === 'play' || world.state === 'ready');
  const shake = a => { trauma = Math.min(1, trauma + a * (save.calm ? 0.25 : 1)); };
  const wave = (x, z, c, amp = 1, speed = 17) => { if (wavesF.length < 14) wavesF.push({ x, z, c, amp, r: 0, speed }); };

  // Only controllers somebody is really holding vibrate, not one lying next to the keyboard.
  const rumble = new Rumble(() => playing() ? input.pads.map((g, i) => g && (humans === 1 ? device : performance.now() - input.padAt[i] < 20000) ? g : null) : []); rumble.strength = save.rumble;
  function feel(e) {
    const i = e.p && !e.p.bot ? world.players.indexOf(e.p) : -1;
    switch (e.type) {
      case 'count': case 'go': case 'tick': case 'overdriveEnd': case 'phase': rumble.play(e.type); break;
      case 'clear': rumble.play(world.boss ? 'ko' : 'clear'); break; case 'over': rumble.play('clear'); break;
      case 'land': if (i >= 0) rumble.play('land', i, e.hard / 16); break; case 'take': if (i >= 0) rumble.play('take', i, e.combo / 12); break;
      case 'shove': if (i >= 0) rumble.play('shove', i); if (!e.t.bot) rumble.play('shoved', world.players.indexOf(e.t)); break;
      case 'airJump': case 'dash': case 'hop': case 'hit': case 'shieldBreak': case 'power': case 'overdrive': if (i >= 0) rumble.play(e.type, i); break;
    }
  }
  const headless = on => avatars[0].rig.neck.scale.setScalar(on ? 1e-3 : 1); // everything above the shoulders folds away
  /** First person: a body that leans or crouches stays below and behind the eyes instead of swinging in front of them. */
  function underEyes(a, p) {
    a.root.updateMatrixWorld(true); const e = a.rig.neck.matrixWorld.elements, s = Math.sin(fp.body), c = Math.cos(fp.body), dx = e[12] - p.x - fp.ex, dz = e[14] - p.z - fp.ez;
    const ahead = Math.max(0, dx * s + dz * c + 0.1), side = dx * c - dz * s, high = Math.max(0, e[13] - p.y - fp.ey + 0.34); a.root.position.x -= ahead * s + side * c * 0.7; a.root.position.z -= ahead * c - side * s * 0.7; a.root.position.y -= high;
  }
  const cine = new DeathDirector({ scene, fx, gore: blood, sound: (n, a = 1) => audio.fx(n, a), feel: (n, k) => rumble.play(n, null, k), shake: a => { shake(a); rumble.play('thud', null, a); }, wave }), cell = [0, 0, 0, 0]; let lastHit = null;
  // ---------- the way to the next floor ----------
  const climb = new Climb({ fx, sound: (n, a = 1) => audio.fx(n, a), feel: (n, i, k) => rumble.play(n, i, k), shake: a => shake(a * 0.6), wave }); let arrived = false;
  const points = () => `${world.players.reduce((a, p) => a + p.score, 0).toLocaleString('en-US')} points`;
  climb.nice = (i, n) => { const p = world.players[i], pts = [150, 250, 400][n - 1]; p.score += pts; ring(i, 'good', `+${pts}`); $('rank').children[1].textContent = points(); };
  climb.miss = i => ring(i, 'bad', 'Too early');
  const rings = [...$('cues').children]; let ringT = [0, 0];
  function ring(i, cls, text) { const b = rings[i]; b.className = cls; b.lastElementChild.textContent = text; b.hidden = false; ringT[i] = 0.75; }
  /** Leaves this floor: notes the result in the corner, then films the run over the water. */
  function leave() {
    const r = record(), me = world.players.filter(p => !p.bot); endT = 0; document.body.classList.remove('show'); document.body.classList.add('film'); $('touch').classList.add('film'); if (document.pointerLockElement) document.exitPointerLock?.();
    $('rank').replaceChildren(...[['b', `Rank ${r}`], ['span', points()], ['span', world.hitsTaken ? 'One heart back' : 'Not a single burn. One heart back']].map(([t, s]) => { const e = document.createElement(t); e.textContent = s; return e; })); skipHint(true);
    climb.start(true, me.map((p, i) => { const s = avatars[i].show, x = s.on ? s.at.x : p.x, z = s.on ? s.at.z : p.z; s.stop(); return { avatar: avatars[i], player: p, x: clamp(x, -7.4, 7.4), z: clamp(z, -12.4, 12.4) }; }), save.calm);
  }
  /** Over the stones and up the stairs: the next floor, or the end of the tower. */
  function onwards(film) {
    if (stage >= STAGES.length - 1) { const at = [[0, 6], [2.5, 6]]; climb.stop(); document.body.classList.remove('film'); world.players.forEach((p, i) => { [p.x, p.z] = at[i] || at[0]; Object.assign(p, { y: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true }); }); results(); return; }
    play('campaign', stage + 1, world.carry()); if (!film) return;
    climb.start(false, world.players.map((p, i) => ({ avatar: avatars[i], player: p, x: p.x, z: p.z })), save.calm); skipHint(true); document.body.classList.add('coming');
  }
  function arrive() { const at = climb.runners.map(r => r.steps.at(-1).to); climb.stop(); document.body.classList.remove('film', 'coming'); world.players.forEach((p, i) => { Object.assign(p, { x: at[i].x, y: 0, z: at[i].z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: true }); }); arrived = true; fp.reset(); input.prime(); if (camMode === 'fpv') lock(); }

  // Victory emotes: dust, sparks, sound and a thump in the controller at their key moments. Nothing flashes.
  function stunt(i, what, k, s) {
    const p = world.players[i]; if (!p || mode === 'menu') return; const { x, y, z } = s.at, r = () => Math.random() - 0.5, DUST = [0.34, 0.33, 0.3], say = (n, a) => audio.fx(n, a), hit = q => { shake(q * 0.45); if (!p.bot) rumble.play('thud', i, q * 0.7); };
    if (what === 'land') { say('land', k); hit(k * 0.5); fx.burst(x, 0.08, z, DUST, 8 + 10 * k, 3.5, 0.10, 1.6); }
    else if (what === 'slam') { say('meteor', 0.75 * k); hit(k); fx.burst(x, 0.1, z, DUST, 34, 7, 0.15, 3); fx.burst(x, 0.15, z, hue(p), 16, 8, 0.11, 5); wave(x, z, hue(p), save.calm ? 0.6 : 1.4, 18); }
    else if (what === 'blast') { say('dash'); say('meteor', 0.6); hit(k * 0.8); fx.burst(x, 0.1, z, DUST, 40, 8, 0.17, 2); wave(x, z, [1.6, 0.8, 0.2], save.calm ? 0.5 : 1.2, 20); }
    else if (what === 'jet') for (let j = 0; j < 14; j++) fx.spark(x + r() * 0.3, Math.max(0.1, y - 1.3), z + r() * 0.3, r() * 1.6, -5 - Math.random() * 4, r() * 1.6, [2.2, 0.9 + r() * 0.5, 0.2], 0.13, 0.45, 3);
    else if (what === 'smoke') { say('tile', 0.4 * k); fx.burst(x, 0.06, z, DUST, 12 * k, 2.6, 0.14, 0.8); if (!p.bot) rumble.play('thud', i, 0.2 * k); }
    else if (what === 'whoosh') say('dash'); else if (what === 'servo') say('tile', k); else if (what === 'dust') { say('land', k); fx.burst(x, 0.06, z, DUST, 8, 2.5, 0.09, 1); }
    else if (what === 'roar') { say('blow', 0.35 * k); hit(k * 0.6); } else if (what === 'yes') fx.burst(x, y + 1.6, z, hue(p), 14 * k, 4, 0.09, 4);
  }
  avatars.forEach((a, i) => { a.show.cue = (what, k, s) => stunt(i, what, k, s); });
  // mirror hook, shadow hook: once per drawn frame, after everything has moved. Matrices are updated here, once for both pictures.
  const mirror = new Mirror(renderer, scene, camera, avatars, fx), parts = { shadow: true }; scene.matrixWorldAutoUpdate = false;
  post.before = () => { blood.paint(renderer); scene.updateMatrixWorld(); updateShade(avatars, cine, TUBE, parts.shadow, key.position); mirror.render(save.quality !== 'low' && scale > 0.7, cine.on ? cine.field.height(cine.c.x, cine.c.z) : 0, avatars[0]); };
  post.compile(); finishBakes(); // all shaders build side by side while the bodies are made; now the textures are painted


  let lampOf = ZONES[0].key;
  /** The hall becomes another place of the tower. */
  function place(z) { room.calm = save.calm; room.theme(z, true, [key, sky]); lampOf = ZONES[z].key; climb.water = ZONES[z].splash; climb.hot = z === 3; audio.place.set(z); }
  function newWorld(opt) {
    cine.stop(); climb.stop(); arrived = climbed = false; document.body.classList.remove('film', 'coming'); headless(false); for (const a of avatars) { a.flip = 0; a.limp.stop(); } lastHit = null; document.body.classList.remove('cine', 'slate', 'show'); key.position.set(4, 10, 8); place(zoneFor(opt.mode, opt.stage)); floor.h.fill(0); floor.hv.fill(0); // a scene may leave tiles far below
    world = new World(opt); fx.reset(); blood.reset(); blood.on = save.blood && opt.mode === 'endless'; art.bleed = 0; wavesF = []; art.msg = null; art.dead = 0; slow = 1; slowT = 0; endT = 0; sheetUp = false;
    avatars.forEach((a, i) => { a.root.visible = i < world.players.length; });
    audio.tempo(world.bpm);
  }

  // ---------- flow ----------
  function menu() {
    rumble.stop(); mode = 'menu'; hud.hide(); hud.closeSheet(); $('menu').hidden = false; $('touch').hidden = true; document.exitPointerLock?.();
    newWorld({ mode: 'attract', humans: 0, bots: 5, skill: 0.86 }); audio.tempo(132); world.bpm = 132; audio.set(0, 0); audio.muffle(1500, 0.4); drawMenu(); world.players.forEach((p, i) => { [p.x, p.z] = spot(i); p.y = p.vx = p.vz = p.yaw = 0; p.ground = true; }); pages.show(pages.seen ? 'main' : 'title'); pages.seen = true;
  }
  function play(m, s = 0, keep = null) {
    rumble.stop(); audio.start(); audio.muffle(18000, 0.1);
    humans = save.players; stage = s; carry = keep; mode = 'play'; input.clear(); input.prime();
    newWorld({ mode: m, stage: s, humans, bots: m === 'versus' ? 5 - humans - (humans === 1 ? 1 : 0) : 0, carry: keep, skill: 0.88 });
    $('menu').hidden = true; hud.closeSheet(); hud.setup(world, humans); $('touch').hidden = !input.touch.on;
    audio.set(m === 'campaign' ? s : s + 2, 1); fp.reset();
    hud.call(m === 'campaign' ? `${s + 1}. ${world.def.name}` : world.def.name, world.def.hint, 2.5);
    document.activeElement?.blur(); if (camMode === 'fpv') lock();
  }
  function lock() { try { $('view').requestPointerLock?.()?.catch?.(() => { }); } catch { /* sandboxed: arrow keys still turn */ } }
  function pause() {
    if (mode !== 'play' || sheetUp || world.state === 'dead' || world.state === 'clear' && !climb.on || world.state === 'over') return;
    rumble.stop(); mode = 'pause'; input.clear(); audio.muffle(420); document.exitPointerLock?.(); $('touch').hidden = true;
    const label = () => `Camera: ${CAMS[camMode]}`;
    hud.sheet({ title: 'Paused', text: humans === 1 ? `${device ? `${device.lb} or ${device.view}` : 'C'} changes the camera while you play.` : '', acts: [['Keep going', resume], ['Restart this floor', () => play(world.mode, stage, carry)], ...(humans === 1 ? [[label(), e => { nextCam(); e.currentTarget.textContent = label(); }]] : []), ...(world.mode === 'campaign' && stage ? [[`Back to floor ${stage}`, () => play('campaign', stage - 1)]] : []), ['Controller guide', e => openGuide(e.currentTarget)], ['Leave to menu', menu]] });
  }
  function resume() { if (mode !== 'pause') return; hud.closeSheet(); mode = 'play'; audio.muffle(18000, 0.1); $('touch').hidden = !input.touch.on; document.activeElement?.blur(); input.clear(); input.prime(); if (camMode === 'fpv') lock(); }
  const CAMS = { chase: 'chase', arena: 'ceiling camera', fpv: 'first person' };

  // A press meant for skipping the scene must not also press a button on the card that replaces it.
  let climbed = false; // this floor's way out has been shown
  let sheetT = -1e9; const early = () => sheetUp && performance.now() - sheetT < 400, eat = e => { e.preventDefault(); e.stopPropagation(); };
  addEventListener('keydown', e => { if (sheetUp && ['Space', 'Enter', 'NumpadEnter'].includes(e.code) && (e.repeat || early())) eat(e); }, true);
  addEventListener('keyup', e => { if (e.code === 'Space' && early()) eat(e); }, true);
  addEventListener('click', e => { if (e.isTrusted && early()) eat(e); }, true);
  /** Writes down what this floor was worth. Returns the rank. */
  function record() { const r = world.rank(), old = save.best[stage], order = 'CBAS'; if (!old || order.indexOf(r) > order.indexOf(old)) save.best[stage] = r; save.unlocked = Math.max(save.unlocked, Math.min(STAGES.length, stage + 2)); store(); return r; }
  function results() {
    if (world.state === 'clear' && world.mode === 'campaign' && !climbed) { climbed = true; leave(); return; }
    document.body.classList.remove('show'); rumble.stop(); sheetUp = true; sheetT = performance.now(); document.body.style.removeProperty('--skip'); $('touch').hidden = true; document.exitPointerLock?.();
    const me = world.players.filter(p => !p.bot), total = me.reduce((a, p) => a + p.score, 0), sum = k => me.reduce((a, p) => a + p[k], 0);
    const best = Math.max(...me.map(p => p.best)), fmt = n => n.toLocaleString('en-US');
    if (world.state === 'clear') {
      const r = record(), last = stage === STAGES.length - 1;
      hud.sheet({ side: true, title: last ? 'You beat the floor' : `Rank ${r}`, text: last ? `Rank ${r} on the final floor. Endless is waiting.` : world.hitsTaken ? 'Floor cleared. One heart back.' : 'Not a single burn. One heart back.',
        rows: [['Score', fmt(total)], ['Hits taken', world.hitsTaken], ['Red jumped', sum('overs')], ['Best streak', best], ...(world.def.time ? [['Time left', Math.ceil(world.time) + ' s']] : [])],
        acts: last ? [['Endless mode', () => play('endless')], ['Back to menu', menu]] : [[`Next: ${STAGES[stage + 1].name}`, () => play('campaign', stage + 1, world.carry())], ['Play it again', () => play('campaign', stage, carry)], ['Back to menu', menu]] });
    } else if (world.state === 'over') {
      const list = [...world.players].sort((a, b) => b.score - a.score), won = !list[0].bot; if (won) { save.versus++; store(); }
      hud.sheet({ side: true, title: won ? (humans === 1 ? 'You win' : `${name(list[0], humans)} wins`) : `${name(list[0], humans)} wins`, text: won ? 'Undisputed.' : 'Dash into them next time.', rows: list.map((p, i) => [`${i + 1}. ${name(p, humans)}`, `${fmt(p.score)}  (${p.pads} pads)`]), acts: [['Rematch', () => play('versus')], ['Back to menu', menu]] });
    } else if (world.mode === 'endless') {
      const rec = world.wave > save.endless; if (rec) { save.endless = world.wave; store(); }
      hud.sheet({ side: true, title: `Wave ${world.wave}`, text: rec ? 'New record.' : `Your record is wave ${save.endless}.`, rows: [['Score', fmt(total)], ['Pads', sum('pads')], ['Red jumped', sum('overs')], ['Best streak', best]], acts: [['Again', () => play('endless')], ['Back to menu', menu]] });
    } else hud.sheet({ side: true, title: world.why === 'time' ? 'Out of time' : 'Burned out', text: `${world.def.goal - world.taken} to go on ${world.def.name}.`, rows: [['Score', fmt(total)], ['Red jumped', sum('overs')], ['Best streak', best]], acts: [['Try again', () => play('campaign', stage, carry && { ...carry, hearts: Math.max(5, carry.hearts) })], ['Back to menu', menu]] });
  }

  // ---------- menu ----------
  function drawMenu() {
    pages.draw(); $('legend').textContent = input.touch.on ? '' : device ? `${device.a} choose   ${device.b} back` : 'Enter choose   Esc back';
    const K = input.touch.on ? [['Left thumb', 'Run'], ['Jump', 'Again in mid-air: double jump'], ['Dash', 'Works in mid-air']] : save.players === 2
      ? listPads().length > 1 ? [['Player 1', 'First controller'], ['Player 2', 'Second controller'], ['Buttons', `${device?.a ?? 'A'} jump, ${device?.x ?? 'X'} dash, ${device?.y ?? 'Y'} overdrive`]]
        : [['Player 1', 'WASD, Space, left Shift, Q'], ['Player 2', listPads().length ? 'The controller' : 'Arrows, Enter, right Shift, /'], ['Order', 'Run, jump, dash, overdrive'], ['Tip', 'Two controllers work too']]
      : device ? [['Left stick', 'Run'], [device.a, 'Jump. Again in mid-air: double jump'], [device.x, 'Dash. Works in mid-air'], [device.y, 'Overdrive, when full'], [device.lb, 'Change camera'], ['Right stick', 'Look, in first person'], [device.start, 'Pause']] : [['WASD', 'Run'], ['Space', 'Jump. Again in mid-air: double jump'], ['Shift', 'Dash. Works in mid-air'], ['Q', 'Overdrive, when full'], ['C', 'Change camera'], ['Esc', 'Pause']];
    $('keys').replaceChildren(...K.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
  }
  const pages = new Menu(save, {
    play: (m, i) => { audio.start(); play(m, i); }, players: n => { save.players = n; store(); drawMenu(); }, quality: q => { save.quality = q; store(); scale = ceil = good = 1; fresh(); resize(); }, guide: openGuide, touch: () => input.touch.on, focus: e => { if (!input.touch.on) nav.focus(e); }, sound: k => audio.fx('ui', k),
    peek: i => place(zoneOf(i)), changed: (page, from) => { if (from === 'tower' && mode === 'menu') place(0); }
  });
  $('s-music').value = save.music; $('s-sfx').value = save.sfx; $('s-calm').checked = save.calm; $('s-look').value = save.look; $('s-easy').checked = save.easy; $('s-look').oninput = e => { save.look = +e.target.value; store(); }; $('s-easy').onchange = e => { save.easy = e.target.checked; store(); }; $('s-rumble').value = save.rumble;
  $('s-rumble').oninput = e => { rumble.stop(); rumble.strength = save.rumble = +e.target.value; store(); const g = listPads().find(p => p.index === input.padIndex); if (g && save.rumble) rumble.send(g.index, 0.7 * save.rumble, 0.7 * save.rumble, 220); }; // feel the new strength
  $('s-music').oninput = e => { save.music = +e.target.value; audio.volume('music', save.music); store(); }; $('s-sfx').oninput = e => { save.sfx = +e.target.value; audio.volume('sfx', save.sfx); audio.fx('take', 2); store(); }; $('s-calm').onchange = e => { save.calm = e.target.checked; store(); }; $('s-blood').checked = save.blood; $('s-blood').onchange = e => { save.blood = e.target.checked; store(); };
  $('pausebtn').onclick = pause;
  addEventListener('pointerdown', () => { audio.start(); if (mode === 'menu') audio.muffle(1500, 0.01); if (playing() && camMode === 'fpv' && !document.pointerLockElement && !input.touch.on) lock(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { rumble.stop(); pause(); audio.suspend(true); } else audio.suspend(false); });
  addEventListener('blur', () => { rumble.stop(); if (playing()) pause(); });
  let locked = false; document.addEventListener('pointerlockchange', () => { const now = !!document.pointerLockElement; if (locked && !now && playing() && camMode === 'fpv') pause(); locked = now; });

  let guideFrom = null;
  function openGuide(from) { guideFrom = from; guide.show(); }
  function closeGuide() { guide.hide(); nav.focus(guideFrom); }
  $('guide').querySelector('button').onclick = closeGuide;
  function nextCam() { const k = Object.keys(CAMS); camMode = k[(k.indexOf(camMode) + 1) % k.length]; save.cam = camMode; fp.reset(); store(); }
  function changeView() {
    if (!playing() || sheetUp || humans !== 1) return;
    nextCam(); hud.call('', CAMS[camMode][0].toUpperCase() + CAMS[camMode].slice(1), 0.9); fp.reset(); if (camMode === 'fpv') lock(); else { locked = false; document.exitPointerLock?.(); }
  }
  function onKey(e) {
    if (mode === 'menu') audio.start();
    if (guide.open) { if (e.code === 'Escape') closeGuide(); return; }
    if (mode === 'menu' && !e.repeat && !['KeyF', 'Tab', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'AltLeft', 'MetaLeft'].includes(e.code)) { if (pages.page === 'title') { e.preventDefault(); pages.show('main'); return; } if (e.code === 'Escape' || e.code === 'Backspace') { pages.back(); return; } }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'pause') resume(); else pause(); }
    else if (e.code === 'KeyC') changeView();
    else if (e.code === 'KeyF' && !e.target.closest?.('input')) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => { }); }
    else if (!playing() || sheetUp) navigate(e);
  }
  // ---------- controller in menus ----------
  let device = null; // names of the buttons on the controller in use, or null for keyboard, mouse and touch
  const nav = new PadNav({
    panel: () => guide.open ? $('guide') : mode === 'menu' ? $('menu') : mode === 'pause' || sheetUp ? $('sheet') : null,
    back: box => { if (guide.open) closeGuide(); else if (mode === 'pause') resume(); else if (sheetUp) menu(); else pages.back(); },
    start: box => { if (guide.open) closeGuide(); else if (mode === 'pause') resume(); else nav.press(box); },
    used: g => { input.padIndex = g.index; audio.start(); setDevice(padNames(g)); if (nav.panel() && !nav.panel().contains(document.activeElement)) nav.focus(nav.items(nav.panel())[0]); },
    sound: () => audio.fx('ui', 0)
  });
  function setDevice(d) {
    if (JSON.stringify(d) === JSON.stringify(device)) return; device = d; document.body.classList.toggle('pad', !!d);
    for (const h of [$('padhint2')]) { h.hidden = !d; if (d) h.replaceChildren(...[[d.a, 'Choose'], [d.b, 'Back']].map(([k, t]) => { const s = document.createElement('span'), b = document.createElement('b'); b.textContent = k; s.append(b, t); return s; })); }
    if (mode === 'menu') drawMenu();
  }
  hud.overKey = i => { const n = listPads().length; return device && (humans === 1 || n > 1 || i === 1) ? device.y : input.touch.on ? 'Overdrive' : i ? '/' : 'Q'; };
  for (const t of ['keydown', 'pointerdown']) addEventListener(t, e => { if (e.isTrusted) setDevice(null); }, true);
  addEventListener('mousemove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) setDevice(null); });
  addEventListener('gamepadconnected', () => { if (mode === 'menu') drawMenu(); });
  addEventListener('gamepaddisconnected', e => { nav.prev.delete(e.gamepad.index); if (playing() && device && e.gamepad.index === nav.active) { pause(); $('sheet').querySelector('p').textContent = 'The controller disconnected. Reconnect it, or carry on with the keyboard.'; } if (mode === 'menu') drawMenu(); });

  /** Arrow keys move between buttons in menus. */
  function navigate(e) {
    const d = { ArrowDown: 'down', ArrowRight: 'right', ArrowUp: 'up', ArrowLeft: 'left', KeyS: 'down', KeyD: 'right', KeyW: 'up', KeyA: 'left' }[e.code], box = nav.panel(); if (!d || !box || box.hasAttribute('data-try')) return; nav.move(box, d); e.preventDefault();
  }

  // ---------- events from the rules engine ----------
  const RED = [2.8, 0.16, 0.06], GREEN = [0.2, 2.6, 0.7], TEAL = [0.15, 2.2, 1.7], css = p => LOOKS[p.id].color;
  const hue = p => { const c = new THREE.Color(css(p)); return [c.r * 2, c.g * 2, c.b * 2]; };
  function handle(e) {
    if (playing()) feel(e);
    const p = e.p, own = p && !p.bot, menuMode = mode === 'menu', say = (n, a) => { if (!menuMode && (own || !p)) audio.fx(n, a); };
    switch (e.type) {
      case 'count': art.hitFlash([0.4, 0.5, 0.45], 0.6); say('count'); wave(0, -13, [0.6, 0.8, 0.7], 0.8, 22); break;
      case 'go': art.say('GO!', GREEN, 0.7); say('go'); wave(0, 0, GREEN, 1.2, 24); if (!menuMode) { hud.call('Go', '', 0.6); shake(0.25); } break;
      case 'jump': say('jump'); fx.burst(p.x, 0.1, p.z, [0.5, 0.6, 0.55], 5, 3, 0.08, 2); break;
      case 'airJump': { // a ring of embers to push off from, and a somersault (see flip below)
        say('airJump'); avatars[p.id].flip = 1e-3; const c = hue(p), n = 26; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = Math.sin(a), q = Math.cos(a), v = 5 + Math.random() * 2.5; fx.spark(p.x + s * 0.5, p.y + 0.25, p.z + q * 0.5, s * v, -0.6 - Math.random() * 2, q * v, i % 3 ? [2.8, 1.2, 0.25] : c, 0.11, 0.5, 3); }
        for (let i = 0; i < 10; i++) fx.spark(p.x, p.y + 0.6 + Math.random(), p.z, (Math.random() - 0.5) * 2.5, -4 - Math.random() * 3, (Math.random() - 0.5) * 2.5, c, 0.09, 0.4, 4);
        wave(p.x, p.z, [2.2, 1, 0.25], 1, 19); if (own) { shake(0.16); fp.leap(); } break;
      }
      case 'land': say('land', clamp(e.hard / 14, 0.2, 1)); wave(p.x, p.z, [0.35, 0.45, 0.4], clamp(e.hard / 16, 0.2, 0.9), 12); break;
      case 'dash': say('dash'); if (own) camKick = 1; wave(p.x, p.z, hue(p), 0.4, 14); break;
      case 'hop': say('over', Math.min(12, p.combo)); if (own) { hud.pop(p.x, 2.9, p.z, `+${e.pts}`, css(p)); fx.burst(p.x, 0.15, p.z, hue(p), 9, 5, 0.1, 3); } break;
      case 'charge': say('charge'); break;
      case 'take':
        say('take', e.combo - 1); fx.beam(e.x, e.z, GREEN.map(c => c * 0.8)); fx.burst(e.x, 0.3, e.z, GREEN, 26, 7, 0.15, 9); wave(e.x, e.z, GREEN, 1.3, 20);
        if (own) { hud.pop(p.x, 3.4, p.z, `+${e.pts}`, '#8dffb4'); shake(0.12); if (e.mult > 1 && (e.combo % 3 === 0)) art.say('X' + e.mult, GREEN, 0.6); }
        break;
      case 'hit':
        lastHit = p; say('hit'); fx.burst(p.x, 0.8, p.z, RED, 44, 10, 0.17, 10); wave(p.x, p.z, [3, 0.4, 0.1], 1.8, 20);
        if (!menuMode && blood.on) { blood.jet(p.x, p.y + 1.25, p.z, p.vx * 0.25, 2.6, p.vz * 0.25, 22, 1.1, 0.02); blood.jet(p.x, p.y + 0.5, p.z, 0, 1.6, 0, 10, 1.4, 0.016); blood.mist(p.x, p.y + 1.1, p.z, 3, 0.3); if (own) say('gore', 0.5); }
        if (own) { fp.jolt(1); shake(0.75); slowmo(0.06, 0.11); post.u.hit.value = 1; post.u.glitch.value = save.calm ? 0 : 1; if (!world.race) { art.heartBreak(); hud.heart(e.hearts); } else hud.pop(p.x, 3.2, p.z, '-100', '#ff5a4c'); }
        break;
      case 'shieldBreak': say('shieldBreak'); fx.burst(p.x, 1.4, p.z, [0.3, 1.6, 3], 50, 10, 0.14, 8); wave(p.x, p.z, [0.3, 1.6, 3], 1.5, 20); if (own) { shake(0.4); fp.jolt(0.5); } break;
      case 'shove': say('shove'); if (!e.t.bot) { audio.fx('shove'); shake(0.35); fp.jolt(0.6); } fx.burst(e.t.x, 1.4, e.t.z, hue(p), 18, 8, 0.13, 5); if (own) hud.pop(e.t.x, 3, e.t.z, 'Shoved', css(p)); break;
      case 'meteor': fx.meteor(e); break;
      case 'overdrive': say('overdrive'); wave(p.x, p.z, [1.6, 0.6, 3], 2, 26); if (own) { hud.call('Overdrive', 'Slow hazards, double points', 1.1, '#cdb0ff'); audio.muffle(900, 0.15); } break;
      case 'overdriveEnd': if (!menuMode) { audio.fx('overdriveEnd'); audio.muffle(18000, 0.2); } break;
      case 'power': say('power'); if (e.kind === 'freeze') say('freeze'); fx.burst(e.side * 8.3, 1.7, e.z, KIND[e.kind].c, 36, 7, 0.15, 6); wave(e.side * 8, e.z, KIND[e.kind].c, 1.6, 22); if (own) { hud.pop(p.x, 3.4, p.z, KIND[e.kind].label, KIND[e.kind].css); if (e.kind === 'heart') hud.heart(world.hearts - 1); } break;
      case 'powerOn': if (!menuMode) { audio.fx('powerOn'); hud.pop(e.side * 7.6, 3.1, e.z, KIND[e.kind].label, KIND[e.kind].css); } break;
      case 'padLost': say('padLost'); fx.burst(e.x, 0.2, e.z, [1.4, 0.8, 0.1], 14, 4, 0.12, 4); if (!menuMode) hud.pop(e.x, 1.5, e.z, 'Too slow', '#ffb43a'); break;
      case 'tick': say('tick'); break;
      case 'phase': if (!menuMode) { audio.set(audio.song, Math.min(3, 1 + e.n + (stage > 5))); if (!world.boss) hud.call('', 'It learned something new', 1.2); else { hud.call('', 'It is getting angry', 1.2); shake(0.4); art.hitFlash(RED, 0.8); } wave(0, -12, RED, 1.4, 20); } break;
      case 'tempo': audio.tempo(e.bpm); break;
      case 'wave': if (!menuMode) { audio.set(e.n, Math.min(3, 1 + Math.floor(e.n / 2))); if (e.n > 1 && world.mode === 'endless') { hud.call('Wave ' + e.n, '', 1); art.say('WAVE', RED, 1.2, String(e.n)); } } break;
      case 'bossHit': fx.bolt(e.x, e.z, clamp(e.x, -6, 6), 5 + Math.random() * 2, () => { if (!world.boss) return; art.hurt = 1; art.waves.push({ x: 10 + e.x, y: 6, r: 0, a: 1.6, c: [0.6, 0.9, 0.75] }); audio.fx('bossHit'); shake(0.25); rumble.play('thud', null, 0.55); fx.burst(clamp(e.x, -6, 6), 5.5, WALL.z + 0.6, [2.4, 1.2, 0.4], 26, 9, 0.2, 5); }); break;
      case 'clear':
        world.players.forEach(q => { q.input.mx = q.input.mz = 0; }); audio.fx('clear'); audio.set(audio.song, 1); audio.muffle(18000); endT = 11; skipHint(); document.body.classList.add('show'); for (let i = 0; i < 4; i++) wave(0, 0, i % 2 ? GREEN : TEAL, 1.6, 10 + i * 6);
        if (world.boss) { slowmo(0.22, 1.1); fx.shatter(); art.dead = 2.4; audio.fx('boom'); shake(1); hud.call(`${world.def.name} is down`, '', 2.4); art.say('K O', GREEN, 9); }
        else { hud.call('Clear', '', 1.8); art.say('CLEAR', GREEN, 9); }
        break;
      case 'dead': world.why = e.why; audio.fx('dead'); audio.muffle(130, 0.35); {
        // The camera stays with whoever burned last; a teammate goes down alongside.
        const i = Math.max(0, world.players.indexOf(lastHit)), all = world.players.map((q, j) => ({ avatar: avatars[j], player: q })); slow = 1; slowT = 0; post.u.hit.value = post.u.glitch.value = 0; fx.reset();
        cine.calm = save.calm; rumble.stop(); headless(false); endT = cine.start(all[i], all.filter((_, j) => j !== i), e.why); if (cine.def.name === 'Live wire') rumble.play('shock'); document.body.classList.add('cine'); $('slate').textContent = cine.def.name; skipHint(); } art.say(e.why === 'time' ? 'TIME' : 'GAME', RED, 99, e.why === 'time' ? 'UP' : 'OVER'); break;
      case 'over': audio.fx('clear'); endT = 11; skipHint(); document.body.classList.add('show'); hud.call('Time', '', 1.6); art.say('TIME', TEAL, 99, 'UP'); wave(0, 0, TEAL, 1.8, 18); break;
    }
  }

  /** Height of the tile at a place in the room. */
  const tileAt = (x, z) => floor.h[clamp(Math.floor(z + L / 2), 0, L - 1) * W + clamp(Math.floor(x + W / 2), 0, W - 1)];

  // ---------- floor colours ----------
  function paintFloor(dt) {
    const G = floor.goal, c = world.grid.c, beat = world.beat, pulse = Math.exp(-(beat % 1) * 3.2), blink = 0.55 + 0.45 * Math.cos(beat * Math.PI * 4), calm = save.calm, dead = world.state === 'dead', won = world.state === 'clear' || world.state === 'over', ice = world.freeze > 0;
    for (const w of wavesF) { w.r += w.speed * dt; w.amp -= dt * 1.5; } wavesF = wavesF.filter(w => w.amp > 0 && w.r < 34);
    for (let z = 0, i = 0; z < L; z++) for (let x = 0; x < W; x++, i++) {
      const n = Math.sin(x * 12.9 + z * 78.2) * 0.5 + 0.5, sh = 0.5 + 0.5 * Math.sin(T * 1.1 + x * 0.35 + z * 0.22); let r, g, b, h = 0;
      switch (c[i]) {
        case HOT: { const k = 1 + (calm ? 0.1 : 0.45) * pulse + 0.18 * Math.sin(T * 14 + n * 9); r = 1.45 * k; g = 0.006 + (ice ? 0.16 : 0); b = 0.004 + (ice ? 0.4 : 0); h = 0.1 + 0.07 * pulse; break; }
        case WARN: { const k = calm ? 0.8 : 0.35 + 0.75 * blink; r = 0.95 * k; g = 0.25 * k; b = 0.004; h = 0.03 * blink; break; }
        case PAD: { const k = 1.15 + 0.4 * pulse; r = 0.008; g = 1.05 * k; b = 0.09 * k; h = 0.05; break; }
        case PADHOT: r = 0.008; g = 1.25; b = 0.62; h = -0.07; break;
        case ISLAND: { const k = 1 + 0.3 * pulse; r = 0.01; g = 0.32 * k; b = 1.5 * k; h = 0.06; break; }
        default: { const k = 0.088 + 0.012 * n + 0.016 * sh + (calm ? 0 : 0.016 * pulse); r = k * 0.82; g = k * 1.03; b = k * 0.96; }
      }
      const own = dead && cine.on && (cell[0] = r, cell[1] = g, cell[2] = b, cell[3] = 0, cine.tile(cell, x - 7.5, z - 12.5)); if (own) [r, g, b, h] = cell;
      else if (dead) { const d = Math.hypot(x - 7.5 - (world.players[0]?.x || 0), z - 12.5 - (world.players[0]?.z || 0)); if (d < world.stateT * 26) { r = 1.3 + 0.4 * Math.sin(T * 5 - d * 0.6); g = 0.02; b = 0.02; } }
      if (dead && cine.on) { cell[0] = r; cell[1] = g; cell[2] = b; cell[3] = h; cine.react(cell, i); [r, g, b, h] = cell; }
      if (won) { const a = T * 3 + Math.hypot(x - 7.5, z - 12.5) * 0.5; r = 0.2 + 0.5 * Math.max(0, Math.sin(a)) ** 3; g = 0.45 + 0.9 * Math.max(0, Math.sin(a + 2)) ** 3; b = 0.35 + 0.8 * Math.max(0, Math.sin(a + 4)) ** 3; h = 0.1 * Math.sin(a); }
      for (const w of wavesF) { const d = Math.abs(Math.hypot(x - 7.5 - w.x, z - 12.5 - w.z) - w.r); if (d < 1.6) { const k = (1 - d / 1.6) * Math.min(1, w.amp) * (calm ? 0.4 : 0.8), safe = c[i] !== HOT && c[i] !== WARN ? 1 : 0.2; r += w.c[0] * k * 0.24 * safe; g += w.c[1] * k * 0.24 * safe; b += w.c[2] * k * 0.24 * safe; h += k * 0.22 * Math.min(1.6, w.amp); } }
      const j = i * 3; G[j] = r; G[j + 1] = g; G[j + 2] = b; floor.hGoal[i] = h;
    }
    floor.update(dt, 42, 20);
    floor.average(U.uFL.value, FC, FR, 2.6); wall.average(U.uWL.value, WC, WR, 2.8);
  }

  // ---------- camera ----------
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  const skipHint = dash => document.body.style.setProperty('--skip', dash ? `"${input.touch.on ? 'Tap Dash' : `Press ${device ? device.x : 'Shift'}`} to skip"` : `"${input.touch.on ? 'Tap Jump' : `Press ${device ? device.a : 'Space'}`} to skip"`);
  let menuSide = 0, drift = 0, ahead = 0, aside = 0, arrivedLight = 0; const stars = [];
  function moveCamera(dt, rdt) {
    const me = world.players.filter(p => !p.bot), a = camera.aspect, tall = a < 1 ? 1 - a : 0; let fov = 60, k = 7, lens = 0.05, p = me[0]; const won = mode !== 'menu' && (world.state === 'clear' || world.state === 'over'); aside = won && sheetUp ? aside + (1 - aside) * (1 - Math.exp(-rdt * 5)) : 0;
    if (climb.on) { pos.copy(climb.camP); look.copy(climb.camL); fov = climb.fov + tall * 16; k = climb.follow; lens = 0.03; aside = 0; if (climb.cut) { camPos.copy(pos); camLook.copy(look); camera.fov = fov; back = 0; drift = ahead = 0; } }
    else if (mode === 'menu') { const g = pages.page, w = Math.sin(T * 0.21) * 0.5; if (g === 'title') { pos.set(w, 3.7 + tall, 10.4 + tall * 25); look.set(0, 1.9, -13); fov = 48 + tall * 18; } else if (g === 'tower') { pos.set(w * 1.6, 4.6, 12.5 + tall * 6); look.set(0, 3.5 - tall * 3, -10); fov = 56; } else { pos.set(w * 0.7, 2.3, 8.6 + tall * 4); look.set(0, 2.7 - tall * 2, -10); fov = 46; } k = 2.5; }
    else if (won) {
      const s = world.state === 'over' ? [...world.players].sort((q, w) => w.score - q.score)[0] : p, t = 0.25 + (save.calm ? 0.15 : 0.5) * Math.sin(world.stateT * 0.5); p = s; // in front of the winner, swaying around the emote; two people who cleared it together are both in the picture
      let far = 0; const q = v.set(0, 0, 0); stars.length = 0; for (const w of world.state === 'over' ? [s] : me) { const m = avatars[world.players.indexOf(w)].show; stars.push(m.on ? m.at : w); q.x += stars.at(-1).x; q.y += m.on ? m.at.y : 1.4; q.z += stars.at(-1).z; } q.divideScalar(stars.length); if (stars[1]) far = Math.hypot(stars[0].x - stars[1].x, stars[0].z - stars[1].z); const r = 6.6 + tall * (3 + aside * 9) + far * 0.75 + Math.max(0, q.y - 2) * 0.8;
      pos.set(clamp(q.x + Math.sin(t) * r, -8.2, 8.2), 1.9 + q.y * 0.25 + tall * 2, q.z + Math.cos(t) * r); look.set(q.x, 1.7 + (q.y - 1.4) * (q.y > 1.4 ? 0.85 : 0.6) - tall * 0.6, q.z); fov = 50; k = save.calm ? 4 : 6; if (world.boss && world.stateT < 1.6) { pos.set(0, 5, 11); look.set(0, 5, -13); k = 6; }
    } else if (world.state === 'dead' && cine.on) { pos.copy(cine.camP); look.copy(cine.camL); fov = cine.fov + tall * 14; k = cine.follow; lens = 0.02; if (cine.first) { cine.first = false; camPos.copy(pos); camLook.copy(look); camera.fov = fov; back = 0; } }
    else if (world.state === 'dead') { pos.set(p.x * 0.7, 7.5, p.z + 5.5); look.set(p.x, 0, p.z); fov = 48; k = 2; }
    else if (humans === 1 && camMode === 'fpv') {
      fp.eyes(p, avatars[0].run, dt, trauma, save.calm); const yaw = fp.yaw + fp.swing, tilt = fp.pitch + fp.nod;
      camPos.set(fp.x, fp.y, fp.z); fov = 80 + tall * 14; look.set(camPos.x - Math.sin(yaw) * Math.cos(tilt), camPos.y + Math.sin(tilt), camPos.z - Math.cos(yaw) * Math.cos(tilt)); camLook.copy(look); pos.copy(camPos); k = 60; lens = 0.08;
    } else if (humans === 2 || camMode === 'arena') {
      let x = 0, z = 0; for (const q of me) { x += q.x / me.length; z += q.z / me.length; }
      pos.set(5.8 - tall * 5, 9.3, 17.6 + tall * 6); look.set(x * 0.3 - 0.8 + tall, 0, z * 0.32 - 1.2); fov = 76 + tall * 18; k = 4; lens = 0.34;
    } else {
      // Lean back when the nearest pad is behind the player.
      let near = null, nd = 1e9; for (const q of world.pads) if (q.state === 'on') { const s = Math.hypot(q.x - p.x, q.z - p.z); if (s < nd) { nd = s; near = q; } }
      back = lerp(back, near ? clamp((near.z - p.z - 2) * 0.3, 0, 3) : 0, 1 - Math.exp(-rdt * 3));
      // Close and low enough to see a person, not a piece on a board; it looks ahead to where you run, and gives way a little at speed.
      const go = Math.min(1.2, Math.hypot(p.vx, p.vz) / 9.6); drift += (p.vx * 0.13 - drift) * (1 - Math.exp(-rdt * 3)); ahead += (p.vz * 0.10 - ahead) * (1 - Math.exp(-rdt * 3));
      pos.set(p.x * 0.84 - drift * 0.2, 5.25 + p.y * 0.2 + back * 0.45 + tall * 3.2, Math.min(p.z + 6.7 + back + go * 0.35 + tall * 5, 25)); look.set(p.x * 0.93 + drift, 1.05 + p.y * 0.3, p.z - 3.4 + ahead + back * 1.15 + tall * 1.5); fov = 60 + go * 2.5 + tall * 14;
      if (world.state === 'ready' && !arrived) { const q = clamp(world.stateT / 2.2, 0, 1), s = 1 - (1 - q) ** 3; pos.lerpVectors(v.set(-6, 4, -4), pos, s); look.lerpVectors(v.set(0, 5, -13), look, s); k = 14; }
    }
    const e = 1 - Math.exp(-rdt * k); camPos.lerp(pos, e); camLook.lerp(look, e);
    camKick = Math.max(0, camKick - rdt * 3.4); trauma = Math.max(0, trauma - rdt * 1.7); const s = trauma * trauma;
    camera.position.copy(camPos); camera.lookAt(camLook);
    if (inEyes()) camera.rotation.z += fp.roll; // the head moves as heads do: it turns and tips, it does not jump about
    else { camera.position.x += Math.sin(T * 61) * s * 0.32; camera.position.y += Math.sin(T * 73 + 2) * s * 0.28; camera.rotation.z += Math.sin(T * 47) * s * 0.045; }
    if (p && !climb.on && playing() && camMode === 'chase' && humans === 1) camera.rotation.z -= p.vx * 0.0016;
    if (cine.on) camera.rotation.z += cine.roll;
    camera.fov += (fov + camKick * 10 + (world.overdrive > 0 ? 6 : 0) - camera.fov) * (1 - Math.exp(-rdt * 9));
    // Leave room for the menu panel.
    menuSide += ((pages.page === 'title' ? 0 : 1) - menuSide) * (1 - Math.exp(-dt * 6)); if (mode === 'menu') a > 1 ? camera.setViewOffset(cw, ch, -menuSide * cw * 0.2, 0, cw, ch) : camera.setViewOffset(cw, ch, 0, ch * 0.2 * menuSide, cw, ch); else if (aside > 0.01) a > 1 ? camera.setViewOffset(cw, ch, aside * Math.min(cw * 0.25, 230 + cw * 0.02), 0, cw, ch) : camera.setViewOffset(cw, ch, 0, aside * ch * 0.3, cw, ch); else if (camera.view?.enabled) camera.clearViewOffset(); // beside the results card, not behind it
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); post.u.lens.value = lerp(post.u.lens.value, lens, e);
  }
  /** The timed presses: a ring closes on the button; when the two meet, jump. */
  function cues(rdt) {
    for (let i = 0; i < 2; i++) { const b = rings[i], c = climb.on && mode === 'play' ? climb.cue(i) : null; if (ringT[i] > 0) { if ((ringT[i] -= rdt) <= 0 || !climb.on) { ringT[i] = 0; b.hidden = true; } continue; } if (!c) { if (!b.hidden) b.hidden = true; continue; }
      if (b.hidden || b.className !== 'wait') { b.className = 'wait'; b.hidden = false; const d = input.touch.on ? 'Jump' : device ? device.a : i ? 'Enter' : 'Space'; b.firstElementChild.lastElementChild.textContent = d; b.lastElementChild.textContent = ''; } const k = clamp((c.in - EARLY * 0.5) / (SHOWN - EARLY * 0.5), 0, 1); b.style.setProperty('--r', (1 + 1.5 * k).toFixed(3)); b.classList.toggle('now', c.in <= EARLY); b.className = b.classList.contains('now') ? 'wait now' : 'wait'; }
    if (climb.on || $('veil').style.opacity > 0) $('veil').style.opacity = climb.on ? climb.dark.toFixed(3) : 0;
  }
  // First person cannot see behind itself: red glows at the edge of the picture for danger close by, a green arrow for the nearest pad.
  const near = $('near'), edge = [...near.children], shown = [0, 0, 0]; let nearOn = false, way = '';
  function around() {
    const on = inEyes() && world.state === 'play'; if (on !== nearOn) { nearOn = on; near.hidden = !on; } if (!on) return;
    const p = world.players[0], s = Math.sin(fp.yaw), c = Math.cos(fp.yaw), half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) - 0.12;
    for (let i = 0; i < 3; i++) { // left, right, behind
      const x = i === 0 ? -c : i === 1 ? c : s, z = i === 0 ? s : i === 1 ? -s : c; let k = 0; for (let d = 1; d <= 3; d++) { const l = world.level(p.x + x * d, p.z + z * d); if (l === HOT) k = Math.max(k, 1.15 - d * 0.25); else if (l === WARN) k = Math.max(k, 0.5 - d * 0.1); }
      k = Math.round(k * 10) / 10; if (k !== shown[i]) { shown[i] = k; edge[i].style.opacity = k; }
    }
    let best = null, bd = 1e9; for (const q of world.pads) if (q.state === 'on') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    let w = ''; if (best && bd > 1.2) { const dx = best.x - p.x, dz = best.z - p.z, a = Math.atan2(dx * c - dz * s, -dx * s - dz * c); if (Math.abs(a) > half) w = a > 0 ? 'right' : 'left'; } if (w !== way) { way = w; edge[3].className = w; }
  }
  const project = (x, y, z) => { v.set(x, y, z).project(camera); return { x: (v.x * 0.5 + 0.5) * cw, y: (-v.y * 0.5 + 0.5) * ch, off: v.z > 1 }; };

  // ---------- size and quality ----------
  let cw = 2, ch = 2, scale = 1, ft = 16, still = 0;
  function resize() {
    cw = innerWidth; ch = innerHeight; const q = save.quality, base = Math.min(devicePixelRatio || 1, q === 'high' ? 2 : q === 'low' ? 0.75 : 1.5);
    post.samples(q === 'low' || scale < 0.6 ? 0 : q === 'high' ? 4 : 2); post.size(cw, ch, base * (q === 'auto' ? scale : 1)); camera.aspect = cw / ch; camera.updateProjectionMatrix(); still = 0;
  }
  addEventListener('resize', resize); resize();
  // Resolution follows the graphics card. A window is about 1.5 s of play. Three things keep it calm: single hiccups are
  // trimmed off, two slow windows in a row are needed, and a level that proved too slow is not tried again for a while.
  let hz = 60, slowWin = 0, goodWin = 0, ceil = 1, good = 1, ceilAge = 0, wait = 30, busy = 0, settle = 60, first = 0, capped = false; const raf = [], win = [];
  const fresh = () => { win.length = 0; slowWin = goodWin = busy = 0; settle = 60; };
  /** Real refresh rate of the screen, from the fastest quarter of recent callbacks. */
  function refresh(ms) { if (raf.push(ms) < 48) return; raf.sort((a, b) => a - b); const e = clamp(1000 / raf[8], 48, 360); hz = lerp(hz, e, e > hz || mode === 'menu' ? 0.5 : 0.1); raf.length = 0; }
  function adapt(ms, work) { // work: our own processor time without drawing, because drawing calls also wait for a busy graphics card
    if (save.quality !== 'auto' || ms > 250) return; if (settle > 0) { settle--; return; } // skip loading and shader warm-up
    ft = lerp(ft, ms, 0.05); busy += work; if (win.push(ms) < 90) return;
    const want = Math.max(1000 * skip(60) / hz, 16.67), cpu = busy / 90; win.sort((a, b) => a - b); let sum = 0; for (let i = 0; i < 87; i++) sum += win[i]; const over = sum / 87 / want; win.length = 0; busy = 0; ceilAge++;
    if (over > 1.045 && cpu < want * 0.5) { // late, and the processor is not the reason
      goodWin = 0; if (capped || ++slowWin < 2 && over < 1.3) return;
      if (scale === 1) first = over; // a browser in battery-saver mode stays at 30 whatever we do: then keep the picture sharp instead
      if (scale <= 0.5 && over > first * 0.9) { capped = true; scale = ceil = good = 1; fresh(); resize(); }
      else if (scale > 0.5) { // step back to the last level that held; only guess a lower one when there is none
        if (ceilAge < 12 && ceil < 1) wait = Math.min(480, wait * 2);
        const next = good < scale ? good : Math.max(0.5, scale * clamp(Math.sqrt(1 / over), over > 1.5 ? 0.8 : 0.88, 0.94)); ceil = good < scale ? next : Math.max(next, scale * 0.95); scale = next; ceilAge = 0; fresh(); resize();
      }
    } else {
      slowWin = 0; capped = false; if (ceilAge > wait) { ceil = Math.min(1, ceil + 0.05); ceilAge = 0; } // a careful retry after 45 s; each failed one doubles the wait
      if (over < 1.012) goodWin++; else goodWin = 0;
      if (goodWin >= 5) good = scale;
      if (goodWin >= 5 && scale * 1.05 <= ceil + 0.01) { scale = Math.min(1, scale * 1.05); fresh(); resize(); }
    }
  }

  // ---------- behind the menu: the five stand in line like the cast of a fighting game ----------
  const RANKS = [[0, 1.2], [-1.9, 0.1], [1.9, 0.1], [-3.7, -1.1], [3.7, -1.1]];
  /** Where person i stands: whoever is going to play steps forward, for versus everybody does. */
  function spot(i) {
    const f = document.activeElement?.id, all = pages.page === 'title' || f === 'm-versus', two = save.players === 2; if (all) return [RANKS[i][0], RANKS[i][1] + (pages.page === 'title' ? -2 : 0.6)];
    return i < save.players ? [two ? i * 2 - 1 : 0, 2.6] : [RANKS[i][0] * 1.25 + (two && i > 1 ? 0 : i === 1 ? -0.6 : 0), RANKS[i][1] - 6];
  }
  function lineup(dt) { world.beat += dt * world.bpm / 60; world.stateT = 0; world.players.forEach((p, i) => { const [x, z] = spot(i), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), v = Math.min(6.5, d * 3.2), k = d > 0.03 ? v / d : 0; p.vx = dx * k; p.vz = dz * k; p.x += p.vx * dt; p.z += p.vz * dt; const want = v > 0.9 ? Math.atan2(dx, dz) : 0, t = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)); p.yaw += t * (1 - Math.exp(-dt * 9)); }); }

  // ---------- main loop ----------
  function drive(dt) {
    const fpv = humans === 1 && camMode === 'fpv', read = input.read(humans, fpv), l = input.takeLook();
    if (fpv) { if (input.touch.on && !document.pointerLockElement) l.x = l.y = 0; if (read[0].about) fp.about(); fp.turn(read[0], l, dt, save.look, save.easy); }
    // On the way to the next floor: jump is the timed press, dash skips the film.
    if (climb.on) { read.forEach((r, i) => { if (r.jump) climb.press(i); }); if (read.some(r => r.dash) && climb.t > 0.3) { if (climb.phase === 'out') onwards(false); else arrive(); } if (input.start) pause(); input.view = false; return; }
    read.forEach((r, i) => {
      const I = world.players[i].input; let x = r.x, y = r.y;
      if (fpv) { const s = Math.sin(fp.yaw), c = Math.cos(fp.yaw); [x, y] = [x * c + y * s, -x * s + y * c]; }
      I.mx = x; I.mz = y; I.held = r.held; if (r.jump) I.jump = true; if (r.dash) I.dash = true; if (r.power) I.power = true;
    });
    if (world.state === 'dead' && cine.on && cine.t > 1 && endT > 0 && read.some(r => r.jump || r.dash)) endT = 1e-3; // seen it: straight to the results
    // After a win the first emote plays to its end before the results come up; a press skips it.
    if (endT > 0.01 && (world.state === 'clear' || world.state === 'over')) { const best = world.state === 'over' ? world.players.reduce((a, b) => b.score > a.score ? b : a) : world.players[0]; if (avatars[world.players.indexOf(best)].show.rounds || world.stateT > 1.2 && read.some(r => r.jump || r.dash)) endT = 1e-3; }
    if (input.view) changeView(); if (input.start) pause();
  }
  function update(rdt) {
    nav.poll(performance.now()); rumble.tick(); if (guide.open) guide.tick();
    if (slowT > 0 && (slowT -= rdt) <= 0) slow = 1;
    const dt = mode === 'pause' ? 0 : rdt * slow; T += dt; U.uTime.value = T;
    if (playing()) drive(rdt);
    if (dt > 0) {
      // Keep hazards on the beat of the music.
      const ab = audio.beat(); world.nudge = 0;
      if (ab !== null && world.state === 'play' && world.worldScale === 1 && slow === 1) { let e = (ab - world.beat) % 1; if (e > 0.5) e -= 1; if (e < -0.5) e += 1; world.nudge = clamp(e * 0.7, -0.07, 0.07); }
      if (climb.on) { world.beat += dt * world.bpm / 60; if (climb.over) climb.phase === 'out' ? onwards(true) : arrive(); } // the rules wait until everybody has arrived
      if (mode === 'menu') lineup(dt); const n = climb.on || mode === 'menu' ? 0 : Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) world.step(dt / n);
      for (const e of world.drain()) handle(e);
      if (endT > 0 && (endT -= cine.on ? Math.max(cine.step, 1e-3) : rdt) <= 0) results();
    }
    audio.tick(); audio.place.tick(T, climb.on || endT > 0.01 ? 1.5 : 1, save.calm);
    U.uPulse.value = save.calm ? 0 : Math.exp(-(world.beat % 1) * 3.2);
    const beat = world.state === 'play' ? world.beat : audio.beat() ?? T * 2.2, top = world.players[0];
    if (dt > 0) cine.update(rdt);
    paintFloor(Math.max(dt, 1e-4)); // before the people, so that their feet meet the tiles as drawn
    if (dt > 0) climb.update(dt, beat, tileAt); cues(rdt);
    avatars.forEach((a, i) => {
      const p = world.players[i], f = floor.feet[i]; if (!p) { f.w = 0; return; }
      if (climb.on) { f.set(p.x, p.y, p.z, p.z < 14 ? 1 : 0); return; }
      if (cine.on) { const c = a === cine.star.avatar ? cine.c : p; f.set(c.x, Math.max(0, c.y - 0.9), c.z, a.body.visible && c.y > -0.5 ? 1 : 0); return; }
      const own = i === 0 && inEyes();
      const best = world.state === 'over' && Math.max(...world.players.map(q => q.score)) === p.score;
      const yaw = p.yaw; if (own) p.yaw = fp.body; // your own body faces the way you look
      a.update(p, dt, { floor: tileAt, beat, face: 0, own, mood: world.state === 'clear' || best || mode === 'menu' && pages.page === 'title' && T % 14 > 5 && Math.floor(T / 14) % 5 === i ? 'dance' : world.state === 'dead' ? 'dead' : 'play', sad: world.state === 'over', danger: world.state === 'play' && p.inv <= 0 && world.level(p.x, p.z) === HOT }); p.yaw = yaw; if (a.show.on) f.set(a.show.at.x, a.show.low, a.show.at.z, 1); else f.set(p.x, p.y, p.z, 1);
      // Every step has weight: the tile gives a little, and you hear your own feet.
      for (const q of a.phys.taps) { const x = Math.floor(q.x + 8), z = Math.floor(q.z + 13), k = clamp(Math.hypot(p.vx, p.vz) / 9, 0.25, 1); if (x >= 0 && x < 16 && z >= 0 && z < 26) floor.hv[z * 16 + x] -= 0.85 * k; if (i === 0 && world.state === 'play') audio.fx('step', k); }
      if (a.phys.skids && world.state === 'play') { if (i === 0) audio.fx('skid'); for (let j = 0; j < 5; j++) fx.spark(p.x + p.vx * 0.04, 0.06, p.z + p.vz * 0.04, p.vx * (0.2 + Math.random() * 0.35) + (Math.random() - 0.5) * 1.5, 0.5 + Math.random(), p.vz * (0.2 + Math.random() * 0.35) + (Math.random() - 0.5) * 1.5, [0.34, 0.33, 0.3], 0.07, 0.3, 4); }
      // Double jump: one full turn forwards around the hips, quick at first, opening up before the feet come down.
      if (a.flip) { a.flip += dt / 0.46; if (a.flip >= 1 || p.ground || p.stun > 0) a.flip = 0; }
      if (a.flip && !own) { const k = 1 - (1 - a.flip) ** 1.7, r = k * Math.PI * 2, h = 1.35; a.root.rotation.order = 'YXZ'; a.root.rotation.x = r; const y = Math.cos(r) * h, z = Math.sin(r) * h, w = a.root.rotation.y; a.root.position.set(p.x - Math.sin(w) * z, p.y + h - y, p.z - Math.cos(w) * z); } else if (!a.show.on) a.root.rotation.x = 0;
      if (i === 0) { headless(own); if (own) underEyes(a, p); } // you see your own chest, arms and legs, but not the inside of your head
      // Burned clothes glow on for as long as nothing can hit you: embers lift off, fewer and fewer.
      if (a.sore > 0 && dt && !own && Math.random() < dt * 75 * (a.sore / 1.5)) { const r = () => Math.random() - 0.5; fx.spark(p.x + r() * 0.5, p.y + 0.7 + Math.random() * 1.4, p.z + r() * 0.5, p.vx * 0.3 + r() * 1.2, 1.2 + Math.random() * 1.8, p.vz * 0.3 + r() * 1.2, [2.6, 0.75, 0.12], 0.045 + Math.random() * 0.035, 0.55, -1); }
      if (p.dashT > 0 && dt) { const c = hue(p); for (let j = 0; j < 3; j++) fx.spark(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.3 + Math.random() * 2, p.z + (Math.random() - 0.5) * 0.6, -p.vx * 0.1, 0, -p.vz * 0.1, c, 0.13, 0.35, 0); }
    });
    for (let i = 0; i < 2; i++) { const p = world.players[i]; let pad = null, d = 1e9; if (playing() && p && !p.bot && world.state === 'play') for (const q of world.pads) if (q.state === 'on') { const s = Math.hypot(q.x - p.x, q.z - p.z); if (s < d) { d = s; pad = q; } } fx.point(i, p || { x: 0, z: 0 }, pad, T); }
    const near = mode === 'menu' ? null : top, danger = near && world.state === 'play' && world.level(near.x, near.z) === HOT && near.inv <= 0 ? 1 : 0;
    art.draw(Math.max(dt, 1e-4), { t: T, beat, mode: mode === 'menu' ? 'title' : 'play', level: audio.level / 3, look: clamp((near?.x || 0) / 7, -1, 1), lookY: clamp(((near?.z || 0) + 6) / 14, -0.6, 1), boss: world.boss && world.state !== 'ready' ? world.boss : null, count: world.state === 'ready' && !climb.on && mode !== 'menu' ? clamp(world.lastCount, 1, 3) : 0, bars: audio.bars });
    const wdt = dt * (world.state === 'play' ? world.worldScale : 1);
    fx.grain = cine.on ? 0.38 : 1; fx.update(cine.on ? cine.step * Math.max(0.12, cine.speed) : dt, wdt, world, T, d => { const c = near ? clamp(1.2 - Math.hypot(near.x - d.x, near.z - d.z) / 16, 0.15, 1) : 0.3; if (mode !== 'menu') { audio.fx('meteor', c); shake(c * 0.32); if (world.state === 'play') rumble.play('thud', null, c * 0.6); } fx.burst(d.x, 0.3, d.z, RED, 26, 8, 0.17, 8); wave(d.x, d.z, RED, 1.2, 16); });
    blood.lamp.value = cine.on ? 0.25 + 0.75 * Math.min(1, cine.light) : 1; blood.streak.value = cine.on ? clamp(cine.speed, 0.12, 1) : 1; { const d = cine.on ? cine.step * Math.max(0.05, cine.speed) : dt; if (blood.live || blood.lens || blood.shown) blood.update(d, cine.on ? cine.step : dt); }
    art.bleed = cine.on && blood.on ? Math.max(0, cine.t - 0.6) * 1.1 : 0;
    const race = world.race, lead = race ? Math.max(...world.players.map(p => p.score)) : 0;
    room.screens({ time: mode === 'menu' ? '90' : world.def.time ? String(Math.ceil(world.time)) : String(world.wave || 1), top: mode === 'menu' ? 'Step inside' : world.def.name, bottom: world.boss ? `${world.boss.hp} hits left` : world.def.goal ? `${world.taken} of ${world.def.goal} pads` : race ? `Leader ${lead}` : 'wave', hearts: mode === 'menu' ? 7 : world.hearts, alarm: !!world.def.time && world.time <= 10 && mode !== 'menu', versus: race });
    const lamp = cine.on ? save.calm ? 0.5 : cine.light * 0.62 : 1; sky.intensity = 0.55 * (0.12 + 0.88 * lamp); key.intensity = 0.85 * lamp; if (cine.on && lamp < 0.12) art.dead = 0.9;
    room.update(T, world.button, cine.on ? lamp : save.calm ? 1 : world.state === 'dead' ? 0.15 + 0.3 * (Math.sin(T * 31) > 0) : trauma > 0.5 ? 0.55 + 0.45 * (Math.sin(T * 57) > 0) : 1);
    moveCamera(dt, rdt);
    // Burn-out scenes: the lamp stands behind the body, seen from the camera, and draws its outline. Colours drain to black, white and red.
    const F = post.u; F.film.value = cine.on ? 1 : 0; F.ink.value = cine.on && cine.ink > 0 ? 1 : 0; F.dread.value = cine.on ? cine.dread : 0; F.throb.value = cine.on ? cine.throb * (save.calm ? 0.3 : 1) : 0; F.lensB.value.set(cine.on ? blood.lens : 0, blood.seed, 1 - blood.lens); document.body.classList.toggle('slate', cine.on && !sheetUp && cine.t > cine.def.time - 2);
    if (cine.on) { const c = cine.c; key.position.set((c.x - camPos.x) + (camPos.z - c.z) * 0.8, 0, (c.z - camPos.z) + (c.x - camPos.x) * -0.8).normalize().multiplyScalar(8).setY(6.5); key.color.setRGB(0.86, 0.95, 1); key.intensity = 3.6; F.blur.value = cine.blur; v.copy(cine.camL).project(camera); F.focus.value.set(clamp(v.x * 0.5 + 0.5, 0.2, 0.8), clamp(v.y * 0.5 + 0.5, 0.2, 0.8)); }
    if (climb.on) { const c = climb.lead.at, dx = camPos.x - c.x, dz = camPos.z - c.z; key.position.set(-dx * 0.5 + dz * 0.8, 0, -dz * 0.5 - dx * 0.8).normalize().multiplyScalar(8).setY(6); key.color.copy(lampOf); { const far = climb.phase === 'out' ? clamp((c.z - 15) / 10, 0, 1) : 0; key.intensity = 2.8 + 1.6 * far; sky.intensity = 1.15 + 0.75 * far; } arrivedLight = 1; } else if (arrivedLight) { arrivedLight = 0; key.position.set(4, 10, 8); key.color.copy(lampOf); }
    const u = post.u; u.time.value = T % 100; u.flash.value.setScalar(cine.on ? cine.flash * (save.calm ? 0.08 : 0.32) : 0); u.hit.value *= Math.exp(-rdt * 4); u.glitch.value *= Math.exp(-rdt * 6.5); u.danger.value = lerp(u.danger.value, danger, 1 - Math.exp(-rdt * 14));
    u.over.value = lerp(u.over.value, world.overdrive > 0 && !race ? 1 : world.overdrive > 0 ? 0.6 : 0, 1 - Math.exp(-rdt * 8)); u.freeze.value = lerp(u.freeze.value, world.freeze > 0 ? 1 : 0, 1 - Math.exp(-rdt * 8)); u.speed.value = lerp(u.speed.value, save.calm ? 0 : camKick * 0.55 + (world.overdrive > 0 ? 0.25 : 0), 1 - Math.exp(-rdt * 16));
    post.bloom.strength = save.calm ? 0.2 : 0.26 + 0.07 * U.uPulse.value;
    around(); if (playing() || mode === 'pause') hud.update(dt, project);
  }
  let lastT = performance.now(), prevT = lastT, auto = true, count = 0, work = 0;
  const skip = fps => Math.max(1, Math.floor(hz / fps + 0.1));
  function frame(now) {
    requestAnimationFrame(frame); if (!auto) return; refresh(now - prevT); prevT = now; if (document.hidden) return;
    if (++count < skip(save.quality === 'high' ? 999 : 60)) return; count = 0; // 60 a second is plenty; the full rate of a fast screen only on High
    const ms = now - lastT, rdt = Math.min(0.05, Math.max(0.0005, ms / 1000)), t0 = performance.now(); lastT = now;
    if (mode === 'play') { if (!sheetUp && !cine.on) adapt(ms, work); } else settle = 60;
    update(rdt); work = performance.now() - t0;
    still = mode === 'pause' ? still + rdt : 0; if (still < 0.6) post.render(rdt); // paused: once the picture stands still the graphics card rests, buttons and controller stay alive
  }

  menu(); audio.muffle(1500); for (let i = 0; i < 60; i++) update(1 / 30);
  // Draw everything that is normally hidden once, so no shader is built in the middle of a game or a death scene.
  const hid = []; scene.traverse(o => { if (!o.visible) { o.visible = true; hid.push(o); } }); fx.warm(1); blood.warm(1); post.render(); fx.warm(0); blood.warm(0); for (const o of hid) o.visible = false;
  document.body.classList.remove('loading'); requestAnimationFrame(frame);
  // Handle for automated tests: they step the game and read its state through this. Not on the public site.
  if (import.meta.env.DEV || location.protocol === 'file:') window.floorshock = { get world() { return world; }, get mode() { return mode; }, get cam() { return camMode; }, set cam(c) { camMode = c; }, get scale() { return scale; }, get ft() { return ft; }, play, menu, save, cine, rumble, fp, guide, audio, update, manual(v) { auto = !v; lastT = performance.now(); }, post, scene, room, mirror, parts, climb, blood, renderer, /* stone, mirror, shadow hook: switches for measuring: room.parts[i].visible, mirror.on, parts.shadow */ draw: () => post.render(1 / 60), info: () => renderer.info.render };
}
const F = '"Saira Extra Condensed"';
Promise.race([Promise.all([document.fonts.load(`600 40px ${F}`), document.fonts.load(`800 40px ${F}`)]), new Promise(r => setTimeout(r, 2500))]).catch(() => { }).then(boot);
