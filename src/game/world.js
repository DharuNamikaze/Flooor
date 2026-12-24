// The complete rules of the game. No rendering, no audio, no DOM: it only emits events.
import { W, L, WARN, HOT, PAD, PADHOT, ISLAND, Grid, cellAt, createPattern } from './patterns.js';
import { STAGES, ENDLESS, VERSUS, mixWave } from './stages.js';
import { think } from './bot.js';

export const MAX_HEARTS = 7, START_HEARTS = 5;
export const BUTTON_Z = [-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5];
const SPEED = 9.6, JUMP_V = 12.6, AIR_V = 11.8, GRAV = 36, DASH_V = 27, DASH_T = 0.17, DASH_CD = 0.65;
// Shoes only grip so much: about the weight of the body to push off, more to brake and turn, little in the air. So speed and direction take time to change.
const GRIP = 52, BRAKE = 70, AIR = 40, SPIN = 13;
const COMBO_TIME = 6.5, READY_TIME = 2.6, LOOKAHEAD = 0.17;
const EDGE_X = W / 2 - 0.35, EDGE_Z = L / 2 - 0.35;

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const newPlayer = (id, bot, spot) => ({
  id, bot, x: spot[0], z: spot[1], y: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, spin: 0,
  ground: true, coyote: 0, jumpBuf: 0, dashT: 0, dashCd: 0, airDash: true, airJump: true, dx: 0, dz: -1,
  inv: 0, stun: 0, shield: false, overHot: false, out: false,
  score: 0, combo: 0, comboT: 0, energy: 0, pads: 0, hits: 0, overs: 0, best: 0,
  input: { mx: 0, mz: 0, jump: false, held: false, dash: false, power: false }, ai: {}
});

export class World {
  /**
   * mode: 'campaign' | 'endless' | 'versus' | 'attract'
   * humans: 1 or 2; bots: number of computer rivals; carry: hearts and scores from the last stage.
   */
  constructor({ mode = 'campaign', stage = 0, humans = 1, bots = 0, seed = Date.now() & 0xffff, carry = null, skill = 0.9 } = {}) {
    this.mode = mode; this.stageIndex = stage; this.rnd = rng(seed); this.skill = skill;
    this.def = mode === 'campaign' ? STAGES[stage] : mode === 'endless' ? ENDLESS : VERSUS;
    this.bpm = this.def.bpm; this.beat = 0; this.nudge = 0;
    this.time = this.def.time; this.elapsed = 0;
    this.state = 'ready'; this.stateT = 0;
    this.grid = new Grid(); this.future = new Grid();
    this.patterns = []; this.phase = -1; this.wave = 0; this.waveT = 0;
    this.pads = []; this.taken = 0; this.events = [];
    this.hearts = carry ? Math.min(MAX_HEARTS, carry.hearts) : START_HEARTS;
    this.overdrive = 0; this.overOwner = 0; this.freeze = 0;
    this.button = null; this.buttonT = this.def.power || Infinity;
    this.boss = this.def.boss ? { id: this.def.boss, hp: this.def.goal, max: this.def.goal } : null;
    this.hitsTaken = 0; this.lastCount = 4;
    const spots = [[0, 6], [3.5, 6], [-3.5, 6], [0, 2], [3.5, 2], [-3.5, 2]];
    this.players = Array.from({ length: humans + bots }, (_, i) => newPlayer(i, i >= humans, spots[i]));
    if (humans === 2 && !bots) { this.players[0].x = -2.5; this.players[1].x = 2.5; }
    carry?.players?.forEach((c, i) => this.players[i] && Object.assign(this.players[i], { score: c.score, energy: c.energy, overs: c.overs, best: c.best }));
    this.hasBots = bots > 0;
  }

  get race() { return this.mode === 'versus' || this.mode === 'attract'; }
  get worldScale() { return this.freeze > 0 ? 0 : this.overdrive > 0 ? 0.35 : 1; }
  mult(p) { return Math.min(8, 1 + Math.floor(p.combo / 3)); }
  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  setPatterns(specs) { this.patterns = specs.map(createPattern); this.emit('patterns', { list: specs.map(s => s.type) }); }

  paint(G, ahead) {
    G.clear();
    for (const p of this.patterns) { G.lead = p.t + ahead < p.lead; p.paint(G, p.t + ahead); }
    G.lead = false;
    for (const p of this.pads) {
      const v = p.state === 'on' && p.charge === 0 ? PAD : PADHOT;
      for (let z = 0; z < 2; z++) for (let x = 0; x < 2; x++) G.c[(p.cz + z) * W + p.cx + x] = v;
    }
  }

  level(x, z, G = this.grid) { const i = cellAt(x, z); return i < 0 ? 0 : G.c[i]; }

  step(dt) {
    this.stateT += dt;
    if (this.state === 'ready') this.stepReady();
    const live = this.state === 'play';
    const wdt = dt * this.worldScale;
    if (live) {
      this.elapsed += dt;
      const db = wdt * this.bpm / 60 * (1 + this.nudge);
      const was = Math.floor(this.beat);
      this.beat += db;
      if (Math.floor(this.beat) !== was) this.emit('beat', { n: Math.floor(this.beat) });
      for (const p of this.patterns) { p.t += db; p.update?.(p.t, this); }
      this.direct(wdt, dt);
    }
    this.paint(this.grid, 0);
    if (this.hasBots) {
      this.paint(this.future, LOOKAHEAD * this.bpm / 60 * this.worldScale);
      for (const p of this.players) if (p.bot) live ? think(p, this, dt) : (p.input.mx = p.input.mz = 0);
    }
    const slow = this.overdrive > 0 ? 0.85 : 1;
    for (const p of this.players) this.movePlayer(p, dt * slow, live);
    this.collide();
    if (live) { this.stepPads(dt); this.stepButton(dt); this.stepTimers(dt); }
  }

  stepReady() {
    const left = Math.ceil((READY_TIME - this.stateT) / (READY_TIME / 3));
    if (left !== this.lastCount && left > 0) { this.lastCount = left; this.emit('count', { n: left }); }
    if (this.stateT >= READY_TIME) {
      this.state = 'play'; this.stateT = 0; this.emit('go');
      if (this.mode === 'campaign') this.nextPhase(0);
      else this.nextWave();
      const n = this.race ? Math.max(2, this.players.length - 1) : this.players.length;
      for (let i = 0; i < n; i++) this.spawnPad();
    }
  }

  nextPhase(i) { this.phase = i; this.setPatterns(this.def.phases[i]); if (i) this.emit('phase', { n: i }); }

  nextWave() {
    this.wave++; this.waveT = this.race ? 15 : 18;
    if (this.mode === 'endless') { this.bpm = Math.min(186, 138 + (this.wave - 1) * 5); this.emit('tempo', { bpm: this.bpm }); }
    this.setPatterns(mixWave(this.race ? this.wave + 1 : this.wave, this.rnd));
    this.emit('wave', { n: this.wave });
  }

  direct(wdt, dt) {
    if (this.mode === 'campaign') {
      const ph = this.def.phases, i = Math.min(ph.length - 1, Math.floor(this.taken / this.def.goal * ph.length));
      if (i !== this.phase) this.nextPhase(i);
    } else if ((this.waveT -= wdt) <= 0) this.nextWave();
    if (this.def.time && this.mode !== 'attract') {
      const was = Math.ceil(this.time);
      this.time = Math.max(0, this.time - (this.freeze > 0 ? 0 : dt));
      const now = Math.ceil(this.time);
      if (now !== was && now <= 10 && now > 0) this.emit('tick', { n: now });
      if (this.time <= 0) this.finish(this.mode === 'versus' ? 'over' : 'dead', 'time');
    }
  }

  finish(state, why) {
    if (this.state !== 'play') return;
    this.state = state; this.stateT = 0; this.patterns = []; this.pads = []; this.button = null;
    this.overdrive = 0; this.freeze = 0;
    this.emit(state === 'clear' ? 'clear' : state === 'dead' ? 'dead' : 'over', { why });
  }

  movePlayer(p, dt, live) {
    const I = p.input;
    p.inv = Math.max(0, p.inv - dt); p.stun = Math.max(0, p.stun - dt);
    p.dashCd = Math.max(0, p.dashCd - dt); p.coyote -= dt; p.jumpBuf -= dt;
    if (I.jump) { p.jumpBuf = 0.13; I.jump = false; }
    let mx = I.mx, mz = I.mz;
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    const free = p.stun <= 0 && !p.out && this.state !== 'dead' && this.state !== 'ready';
    if (!free) mx = mz = 0;
    if (m > 0.2 && free) { p.dx = I.mx / m; p.dz = I.mz / m; }

    if (I.dash) {
      I.dash = false;
      if (free && p.dashCd <= 0 && p.dashT <= 0 && (p.ground || p.airDash)) {
        p.dashT = DASH_T; p.dashCd = DASH_CD; if (!p.ground) p.airDash = false;
        this.emit('dash', { p });
      }
    }
    if (I.power && (free || p.energy < 100)) { I.power = false; if (live) this.startOverdrive(p); } // kept while stunned

    if (p.dashT > 0) {
      p.dashT -= dt; p.vx = p.dx * DASH_V; p.vz = p.dz * DASH_V; p.vy = Math.max(0, p.vy);
      if (p.dashT <= 0) { p.vx *= 0.42; p.vz *= 0.42; }
    } else {
      const a = 1 - Math.exp(-dt * (p.stun > 0 ? 2.5 : p.ground ? 14 : 8));
      let ax = (mx * SPEED - p.vx) * a, az = (mz * SPEED - p.vz) * a; const d = Math.hypot(ax, az);
      if (p.stun <= 0 && d > 0) { const against = ax * p.vx + az * p.vz < 0, most = dt * (p.ground ? against ? BRAKE : GRIP : AIR); if (d > most) { ax *= most / d; az *= most / d; } }
      p.vx += ax; p.vz += az;
    }

    if (p.jumpBuf > 0 && p.coyote > 0 && free) {
      p.vy = JUMP_V; p.ground = false; p.coyote = 0; p.jumpBuf = 0; p.overHot = false;
      this.emit('jump', { p });
    }
    // Double jump: once per flight. Just above the floor the press is kept for a normal jump on landing instead.
    else if (p.jumpBuf > 0 && !p.ground && p.coyote <= 0 && p.airJump && free && !(p.vy < 0 && p.y < -p.vy * 0.07)) {
      p.vy = AIR_V; p.airJump = false; p.jumpBuf = 0; p.dashT = 0; if (m > 0.2) { p.vx = mx * SPEED; p.vz = mz * SPEED; } // a fresh push in the direction you hold
      this.emit('airJump', { p });
    }
    const airborne = !p.ground;
    if (airborne && !(p.dashT > 0)) p.vy -= GRAV * (p.vy > 4 && !I.held && p.stun <= 0 ? 2.1 : 1) * dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    if (Math.abs(p.x) > EDGE_X) { p.x = Math.sign(p.x) * EDGE_X; p.vx = 0; }
    if (Math.abs(p.z) > EDGE_Z) { p.z = Math.sign(p.z) * EDGE_Z; p.vz = 0; }
    // The body turns towards where it is going and wants to go, with a top speed and some swing: a half turn takes about a third of a second.
    const hx = p.vx + mx * SPEED * 0.7, hz = p.vz + mz * SPEED * 0.7; let turn = 0;
    if (Math.hypot(hx, hz) > 1.2 && p.stun <= 0) { turn = Math.atan2(hx, hz) - p.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (Math.abs(turn) > 2.6 && turn * p.spin < 0) turn += Math.sign(p.spin) * Math.PI * 2; } // no change of mind halfway through a half turn
    p.spin += (Math.max(-SPIN, Math.min(SPIN, turn * 15)) - p.spin) * (1 - Math.exp(-dt * 26)); p.yaw += p.spin * dt; if (Math.abs(p.yaw) > 9) p.yaw -= Math.sign(p.yaw) * Math.PI * 2;

    const lv = this.level(p.x, p.z);
    if (airborne && lv === HOT && p.y > 0.1) p.overHot = true;
    if (p.y <= 0) {
      p.y = 0;
      if (airborne) {
        const hard = -p.vy; p.vy = 0; p.ground = true; p.airDash = p.airJump = true;
        this.emit('land', { p, hard });
      }
      p.vy = 0; p.coyote = 0.09;
      if (lv === HOT && live && p.inv <= 0 && !p.out) this.hurt(p);
      else if (airborne && p.overHot && live) {
        p.overs++; p.energy = Math.min(100, p.energy + 6); if (p.combo) p.comboT = COMBO_TIME;
        const pts = this.award(p, 25);
        this.emit('hop', { p, pts });
      }
      if (p.ground) p.overHot = false;
    }
    if (p.combo && live && (p.comboT -= dt) <= 0) { p.combo = 0; this.emit('comboLost', { p }); }
  }

  award(p, base) {
    const last = this.mode === 'versus' && this.time <= 15 ? 2 : 1;
    const pts = base * this.mult(p) * (this.overdrive > 0 && this.overOwner === p.id ? 2 : 1) * last;
    p.score += pts; return pts;
  }

  hurt(p) {
    if (p.shield) { p.shield = false; p.inv = 1.2; p.vy = 9; p.ground = false; this.emit('shieldBreak', { p }); return; }
    p.inv = 1.5; p.vy = 9.5; p.ground = false; p.coyote = 0; p.combo = 0; p.hits++;
    p.stun = this.race ? 0.55 : 0.18; p.overHot = false;
    if (this.race) p.score = Math.max(0, p.score - 100);
    else { this.hearts--; this.hitsTaken++; }
    this.emit('hit', { p, hearts: this.hearts });
    if (!this.race && this.hearts <= 0) this.finish('dead', 'hearts');
  }

  startOverdrive(p) {
    if (p.energy < 100 || this.overdrive > 0) return;
    p.energy = 0; this.overdrive = 4.5; this.overOwner = p.id; this.emit('overdrive', { p });
  }

  collide() {
    const P = this.players;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.001;
      if (d > 1 || Math.abs(a.y - b.y) > 1.8) continue;
      const nx = dx / d, nz = dz / d, push = (1 - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      for (const [s, t, k] of [[a, b, 1], [b, a, -1]]) {
        if (s.dashT <= 0 || t.inv > 0 || t.stun > 0) continue;
        if (this.race) {
          t.stun = 0.5; t.vx = nx * k * 15; t.vz = nz * k * 15; t.vy = 6; t.ground = false; t.inv = Math.max(t.inv, 0.7);
          this.emit('shove', { p: s, t });
        }
      }
    }
  }

  spawnPad() {
    let best = null, bs = -1e9;
    for (let i = 0; i < 24; i++) {
      const cx = Math.floor(this.rnd() * (W - 1)), cz = Math.floor(this.rnd() * (L - 1));
      const x = cx + 1 - W / 2, z = cz + 1 - L / 2;
      let near = 99, other = 99;
      for (const p of this.players) near = Math.min(near, Math.hypot(p.x - x, p.z - z));
      for (const q of this.pads) other = Math.min(other, Math.hypot(q.x - x, q.z - z));
      if (other < 3) continue;
      // Far enough to be a real run, never touching another pad.
      const s = (near < 7 ? near * 2 : 14 + this.rnd() * 8) + Math.min(other, 6) + (Math.hypot(x, z) < 3.5 ? -8 : 0);
      if (s > bs) { bs = s; best = { cx, cz, x, z }; }
    }
    if (!best) return;
    const life = this.def.padLife || Infinity;
    this.pads.push({ ...best, state: 'on', charge: 0, t: 0, life, max: life, by: null });
    this.emit('pad', { x: best.x, z: best.z });
  }

  stepPads(dt) {
    let spawn = 0;
    for (const q of this.pads) {
      q.t += dt;
      if (q.state === 'taken') continue;
      const on = this.players.filter(p => !p.out && p.ground && p.stun <= 0 && Math.abs(p.x - q.x) < 1.15 && Math.abs(p.z - q.z) < 1.15);
      if (on.length) {
        if (!q.by || !on.includes(q.by)) q.by = on[0];
        const was = q.charge; q.charge = Math.min(1, q.charge + dt / this.def.hold);
        if (was === 0) this.emit('charge', { x: q.x, z: q.z, p: q.by });
        if (q.charge >= 1) { this.takePad(q, q.by); if (this.state !== 'play') return; spawn++; }
      } else {
        q.charge = Math.max(0, q.charge - dt * 3);
        if (this.freeze <= 0) q.life -= dt * (this.overdrive > 0 ? 0.35 : 1);
        if (q.life <= 0) {
          q.state = 'gone'; spawn++;
          for (const p of this.players) p.combo = 0;
          this.emit('padLost', { x: q.x, z: q.z });
        }
      }
    }
    this.pads = this.pads.filter(q => q.state === 'on' || (q.state === 'taken' && q.t < 0.8));
    while (spawn-- > 0) this.spawnPad();
  }

  takePad(q, p) {
    q.state = 'taken'; q.t = 0;
    p.pads++; p.combo++; p.best = Math.max(p.best, p.combo); p.comboT = COMBO_TIME;
    p.energy = Math.min(100, p.energy + 13);
    const pts = this.award(p, 100);
    this.taken += this.boss && this.overdrive > 0 ? 2 : 1;
    this.emit('take', { p, x: q.x, z: q.z, pts, combo: p.combo, mult: this.mult(p) });
    if (this.boss) {
      const hp = Math.max(0, this.def.goal - this.taken);
      this.emit('bossHit', { x: q.x, z: q.z, hp, dmg: this.boss.hp - hp }); this.boss.hp = hp;
    }
    if (this.def.goal && this.taken >= this.def.goal) {
      if (this.def.time) for (const h of this.players) if (!h.bot) h.score += Math.ceil(this.time) * 10;
      this.finish('clear');
    }
  }

  stepButton(dt) {
    if (this.button) {
      const b = this.button; b.t -= dt;
      const p = this.players.find(p => !p.out && p.stun <= 0 && Math.sign(p.x) === b.side && Math.abs(p.x) > EDGE_X - 0.75 && Math.abs(p.z - b.z) < 1.2);
      if (p) {
        if (b.kind === 'heart') this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
        else if (b.kind === 'shield') p.shield = true;
        else if (b.kind === 'freeze') this.freeze = 3;
        else p.energy = 100;
        this.emit('power', { p, kind: b.kind, side: b.side, z: b.z }); this.button = null;
      } else if (b.t <= 0) { this.button = null; this.emit('powerGone'); }
      if (!this.button) this.buttonT = this.def.power;
    } else if ((this.buttonT -= dt) <= 0) {
      const kinds = ['shield', 'freeze', 'charge'];
      if (!this.race && this.hearts < MAX_HEARTS) kinds.push('heart', 'heart');
      const i = Math.floor(this.rnd() * BUTTON_Z.length);
      this.button = { side: this.rnd() < 0.5 ? -1 : 1, i, z: BUTTON_Z[i], kind: kinds[Math.floor(this.rnd() * kinds.length)], t: 10 };
      this.emit('powerOn', { ...this.button });
    }
  }

  stepTimers(dt) {
    if (this.overdrive > 0 && (this.overdrive -= dt) <= 0) { this.overdrive = 0; this.emit('overdriveEnd'); }
    if (this.freeze > 0 && (this.freeze -= dt) <= 0) { this.freeze = 0; this.emit('freezeEnd'); }
  }

  carry() { return { hearts: this.hearts + 1, players: this.players.map(({ score, energy, overs, best }) => ({ score, energy, overs, best })) }; }

  rank() {
    const s = this.hitsTaken === 0 ? 3 : this.hitsTaken <= 1 ? 2 : this.hitsTaken <= 3 ? 1 : 0;
    const quick = this.def.time ? this.time / this.def.time : 0;
    return ['C', 'B', 'A', 'S'][Math.min(3, Math.max(0, s - (quick < 0.12 && s > 0 ? 1 : 0)))];
  }
}

export { W, L, WARN, HOT, PAD, PADHOT, ISLAND };
