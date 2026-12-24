// Hazard patterns. Time is measured in BEATS so every hazard moves with the music.
// paint(G, t) is a pure function of the pattern's state and t. That lets the bots
// (and the tests) look a fraction of a second into the future.

export const W = 16, L = 26;                 // floor size in tiles
export const IDLE = 0, WARN = 1, HOT = 2, PAD = 3, PADHOT = 4, ISLAND = 5;
const HX = W / 2, HZ = L / 2;

export const cellAt = (x, z) => {
  const cx = Math.floor(x + HX), cz = Math.floor(z + HZ);
  return cx < 0 || cz < 0 || cx >= W || cz >= L ? -1 : cz * W + cx;
};

/** Deterministic 0..1 hash, so random choices can be recomputed for any beat. */
export const hash = (a, b = 0, c = 0) => {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export class Grid {
  constructor() { this.c = new Uint8Array(W * L); this.lead = false; }
  clear() { this.c.fill(IDLE); }
  set(i, v) {
    if (v === HOT && this.lead) v = WARN;
    if (v > this.c[i]) this.c[i] = v;
  }
  /** Marks every tile whose centre lies inside the world-space rectangle. */
  rect(x0, z0, x1, z1, v = HOT) {
    const a = Math.max(0, Math.ceil(x0 + HX - 0.5)), b = Math.min(W - 1, Math.ceil(x1 + HX - 0.5) - 1);
    const c = Math.max(0, Math.ceil(z0 + HZ - 0.5)), d = Math.min(L - 1, Math.ceil(z1 + HZ - 0.5) - 1);
    for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) this.set(z * W + x, v);
  }
  each(fn) {
    for (let z = 0, i = 0; z < L; z++) for (let x = 0; x < W; x++, i++) {
      const v = fn(x - HX + 0.5, z - HZ + 0.5, x, z);
      if (v) this.set(i, v);
    }
  }
}

const mod = (a, n) => ((a % n) + n) % n;
const tri = u => { u = mod(u, 1); return u < 0.5 ? u * 2 : 2 - u * 2; };

/** Constant-speed movement along a closed loop of points. */
const loop = pts => {
  const seg = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const len = seg.reduce((a, b) => a + b, 0);
  return u => {
    let d = mod(u, 1) * len;
    for (let i = 0; i < pts.length; i++) {
      if (d <= seg[i]) {
        const p = pts[i], q = pts[(i + 1) % pts.length], k = seg[i] ? d / seg[i] : 0;
        return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      }
      d -= seg[i];
    }
    return pts[0];
  };
};

const make = {
  /** The signature move: a huge red block racing laps around the floor. */
  stomper({ size = 6, period = 8, phase = 0, dir = 1, path = 'loop' }) {
    const rx = HX - size / 2, rz = HZ - size / 2;
    const at = loop(path === 'eight'
      ? [[-rx, -rz], [rx, rz], [-rx, rz], [rx, -rz]]
      : path === 'cross' ? [[-rx, 0], [0, -rz], [rx, 0], [0, rz]]
        : [[0, -rz], [-rx, -rz], [-rx, rz], [rx, rz], [rx, -rz]]);
    return { paint(G, t) { const [x, z] = at(phase + dir * t / period), h = size / 2; G.rect(x - h, z - h, x + h, z + h); } };
  },

  /** Full-width bars. A jump rope made of light. */
  sweeper({ axis = 'z', thick = 2, period = 8, phase = 0, wrap = false, gap = 0 }) {
    const R = (axis === 'z' ? HZ : HX), S = (axis === 'z' ? HX : HZ);
    return {
      paint(G, t) {
        const raw = t / period + phase, u = wrap ? mod(raw, 1) : tri(raw);
        const c = -R - thick / 2 + u * (2 * R + thick), a = c - thick / 2, b = c + thick / 2;
        const g = gap ? (hash(Math.floor(raw * (wrap ? 1 : 2)), 7) * 2 - 1) * (S - gap) : 0;
        const spans = gap ? [[-S, g - gap / 2], [g + gap / 2, S]] : [[-S, S]];
        for (const [p, q] of spans) axis === 'z' ? G.rect(p, a, q, b) : G.rect(a, p, b, q);
      }
    };
  },

  /** Rotating blades from a burning hub. */
  spinner({ arms = 2, period = 12, thick = 1.7, dir = 1, hub = 2.2 }) {
    return {
      paint(G, t) {
        const base = dir * 2 * Math.PI * t / period;
        const ds = Array.from({ length: arms }, (_, i) => [Math.cos(base + i * 2 * Math.PI / arms), Math.sin(base + i * 2 * Math.PI / arms)]);
        G.each((x, z) => {
          if (x * x + z * z < hub * hub) return HOT;
          for (const [c, s] of ds) if (x * c + z * s > 0 && Math.abs(z * c - x * s) < thick / 2) return HOT;
          return 0;
        });
      }
    };
  },

  /** Expanding shockwaves. */
  ring({ interval = 5, speed = 4, thick = 1.7, seed = 1 }) {
    const org = k => [(hash(k, seed) * 2 - 1) * (HX - 2), (hash(k, seed, 5) * 2 - 1) * (HZ - 3)];
    const lead = 1.5;
    return {
      paint(G, t) {
        const last = Math.floor(t / interval);
        for (let k = Math.max(0, last - Math.ceil(32 / speed / interval) - 1); k <= last; k++) {
          const [ox, oz] = org(k), age = t - k * interval - lead;
          if (age < 0) { G.each((x, z) => Math.hypot(x - ox, z - oz) < 2 ? WARN : 0); continue; }
          const r = age * speed;
          if (r > 32) continue;
          G.each((x, z) => Math.abs(Math.hypot(x - ox, z - oz) - r) < thick / 2 ? HOT : 0);
        }
      }
    };
  },

  /** Chessboard blasts: amber squares turn red one beat later. */
  checker({ block = 4, warn = 2, on = 1, rest = 1 }) {
    const cyc = warn + on + rest;
    return {
      paint(G, t) {
        const k = Math.floor(t / cyc), u = t - k * cyc;
        if (u > warn + on) return;
        const v = u < warn ? WARN : HOT;
        G.each((x, z, cx, cz) => (Math.floor(cx / block) + Math.floor(cz / block) + k) & 1 ? v : 0);
      }
    };
  },

  /** Lanes light up, all but the safe ones ignite. */
  lanes({ axis = 'x', width = 4, safe = 1, warn = 2.5, on = 1, rest = 1.5, seed = 3 }) {
    const n = Math.round((axis === 'x' ? W : L) / width), cyc = warn + on + rest;
    return {
      paint(G, t) {
        const k = Math.floor(t / cyc), u = t - k * cyc;
        if (u > warn + on) return;
        const open = new Set();
        for (let j = 0; open.size < safe; j++) open.add(Math.floor(hash(k, seed, j) * n));
        const v = u < warn ? WARN : HOT;
        G.each((x, z, cx, cz) => open.has(Math.min(n - 1, Math.floor((axis === 'x' ? cx : cz) / width))) ? 0 : v);
      }
    };
  },

  /** Everything burns. Find an island. */
  flood({ warn = 6, on = 3, rest = 5, islands = 4, size = 4, seed = 11 }) {
    const cyc = warn + on + rest;
    return {
      paint(G, t) {
        const u0 = t - rest * 0.5; if (u0 < 0) return;
        const k = Math.floor(u0 / cyc), u = u0 - k * cyc;
        if (u > warn + on) return;
        G.each(() => u < warn ? WARN : HOT);
        for (let i = 0; i < islands; i++) {
          // One island per strip of floor, so nobody is ever too far from one.
          const strip = L / islands;
          const z = -HZ + strip * i + size / 2 + hash(k, seed, i) * Math.max(0, strip - size);
          const x = (hash(k, seed + 1, i) * 2 - 1) * (HX - size / 2);
          const a = Math.round(x - size / 2), b = Math.round(z - size / 2);
          G.rect(a, b, a + size, b + size, ISLAND);
        }
      }
    };
  },

  /** Side walls of red squeeze the room, then let go. */
  crusher({ reach = 5.5, warn = 2.5, close = 1.5, hold = 1, open = 1, rest = 2 }) {
    const cyc = warn + close + hold + open + rest;
    return {
      paint(G, t) {
        const u = mod(t, cyc);
        const side = (r, v) => { G.rect(-HX, -HZ, -HX + r, HZ, v); G.rect(HX - r, -HZ, HX, HZ, v); };
        if (u < warn + close) side(reach, WARN);
        const a = u - warn;
        if (a <= 0) return;
        const r = a < close ? a / close : a < close + hold ? 1 : a < close + hold + open ? 1 - (a - close - hold) / open : 0;
        if (r > 0) side(r * reach, HOT);
      }
    };
  },

  /** Hunts the nearest player. */
  snake({ len = 12, step = 0.42, x = 0, z = -10 }) {
    let hx = x, hz = z, dx = 0, dz = 1, next = 0;
    const body = [];
    return {
      update(t, w) {
        while (t >= next) {
          next += step;
          let best = null, bd = 1e9;
          for (const p of w.players) { if (p.out) continue; const d = Math.abs(p.x - hx) + Math.abs(p.z - hz); if (d < bd) { bd = d; best = p; } }
          if (best && Math.floor(next / step) % 3 === 0) {
            const ex = best.x - hx, ez = best.z - hz;
            const wantX = Math.abs(ex) > Math.abs(ez);
            const nx = wantX ? Math.sign(ex) : 0, nz = wantX ? 0 : Math.sign(ez);
            if ((nx || nz) && !(nx === -dx && nz === -dz)) { dx = nx; dz = nz; }
            else if (nx === -dx && nz === -dz) { [dx, dz] = dz ? [Math.sign(ex) || 1, 0] : [0, Math.sign(ez) || 1]; }
          }
          if (Math.abs(hx + dx) > HX - 1) { dx = 0; dz = hz > 0 ? -1 : 1; }
          if (Math.abs(hz + dz) > HZ - 1) { dz = 0; dx = hx > 0 ? -1 : 1; }
          body.unshift([hx, hz]); if (body.length > len) body.pop();
          hx += dx; hz += dz;
        }
      },
      paint(G) {
        G.rect(hx - 1 + dx * 2, hz - 1 + dz * 2, hx + 1 + dx * 2, hz + 1 + dz * 2, WARN);
        G.rect(hx - 1, hz - 1, hx + 1, hz + 1);
        for (const [a, b] of body) G.rect(a - 1, b - 1, a + 1, b + 1);
      }
    };
  },

  /** Red cubes drop from the ceiling onto marked tiles. */
  rain({ every = 2, size = 3, warn = 2.5, on = 0.8, aim = 0.5, seed = 5 }) {
    let next = 1, n = 0, drops = [];
    return {
      update(t, w) {
        while (t >= next) {
          next += every; n++;
          let x = (hash(n, seed) * 2 - 1) * (HX - size / 2), z = (hash(n, seed, 2) * 2 - 1) * (HZ - size / 2);
          const live = w.players.filter(p => !p.out);
          if (live.length && hash(n, seed, 9) < aim) {
            const p = live[Math.floor(hash(n, seed, 4) * live.length)];
            x = p.x + p.vx * 0.35; z = p.z + p.vz * 0.35;
          }
          const lim = (v, h) => Math.max(-h, Math.min(h - size, Math.round(v - size / 2)));
          x = lim(x, HX); z = lim(z, HZ);
          drops.push({ x, z, t });
          w.emit('meteor', { x: x + size / 2, z: z + size / 2, size, dur: warn * 60 / w.bpm, beats: warn });
        }
        drops = drops.filter(d => t - d.t < warn + on);
      },
      paint(G, t) {
        for (const d of drops) {
          const u = t - d.t;
          if (u < warn + on) G.rect(d.x, d.z, d.x + size, d.z + size, u < warn ? WARN : HOT);
        }
      }
    };
  }
};

export const createPattern = spec => {
  const { type, lead = 2, ...opt } = spec;
  if (!make[type]) throw new Error('Unknown pattern: ' + type);
  const p = make[type](opt);
  // Patterns that announce themselves do not need the extra harmless lead-in.
  const selfWarn = ['ring', 'checker', 'lanes', 'flood', 'crusher', 'rain'].includes(type);
  return { type, spec, t: 0, lead: selfWarn ? 0 : lead, update: p.update, paint: p.paint };
};
