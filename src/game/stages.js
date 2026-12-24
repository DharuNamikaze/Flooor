// Campaign, endless and versus content. All periods are in beats.
const S = (type, o = {}) => ({ type, ...o });

export const STAGES = [
  {
    name: 'First stomp', hint: 'Red burns. Jump it. Green is safe: go stand on it.',
    bpm: 132, goal: 12, time: 60, hold: 0.45, power: 0,
    phases: [[S('stomper', { size: 5, period: 10 })], [S('stomper', { size: 6, period: 8 })]]
  },
  {
    name: 'Double trouble', hint: 'Two blocks. Opposite corners. Same bad attitude.',
    bpm: 138, goal: 15, time: 60, hold: 0.4, power: 14,
    phases: [
      [S('stomper', { size: 5, period: 10 }), S('stomper', { size: 5, period: 10, phase: 0.5 })],
      [S('stomper', { size: 5, period: 9 }), S('stomper', { size: 5, period: 13, dir: -1, phase: 0.4, path: 'eight' })]]
  },
  {
    name: 'Jump rope', hint: 'Dash in mid-air to clear the wide ones.',
    bpm: 142, goal: 16, time: 60, hold: 0.4, power: 14,
    phases: [
      [S('sweeper', { thick: 2, period: 10 })],
      [S('sweeper', { thick: 2, period: 9 }), S('sweeper', { axis: 'x', thick: 2, period: 12, phase: 0.25 })]]
  },
  {
    name: 'Helicopter', hint: 'The blades never stop. Neither do you.',
    bpm: 146, goal: 17, time: 62, hold: 0.4, power: 13,
    phases: [
      [S('spinner', { arms: 2, period: 14 })],
      [S('spinner', { arms: 3, period: 15 }), S('rain', { every: 3, size: 3, aim: 0.4 })]]
  },
  {
    name: 'The Gridfather', boss: 'gridfather', hint: 'Every pad you take fires a shot at its face.',
    bpm: 150, goal: 22, time: 95, hold: 0.4, power: 12,
    phases: [
      [S('ring', { interval: 5, speed: 4 })],
      [S('stomper', { size: 6, period: 8 }), S('rain', { every: 2.5, size: 3 })],
      [S('lanes', { width: 4, safe: 2 }), S('sweeper', { thick: 2, period: 10 })]]
  },
  {
    name: 'Snake pit', hint: 'It smells your sneakers.',
    bpm: 154, goal: 18, time: 62, hold: 0.38, power: 12, padLife: 9,
    phases: [
      [S('snake', { len: 12 })],
      [S('snake', { len: 14, step: 0.42 }), S('snake', { len: 10, step: 0.5, x: 5, z: 10 }), S('sweeper', { thick: 1, period: 10 })]]
  },
  {
    name: 'Aftershock', hint: 'Ride the rings. Read the amber.',
    bpm: 158, goal: 19, time: 62, hold: 0.36, power: 12, padLife: 8,
    phases: [
      [S('ring', { interval: 3.5, speed: 4 })],
      [S('ring', { interval: 5, speed: 4.4, seed: 8 }), S('checker', { block: 4, warn: 2.5, on: 1, rest: 2.5 })]]
  },
  {
    name: 'The flood', hint: 'Everything burns. Get to the blue.',
    bpm: 160, goal: 16, time: 66, hold: 0.35, power: 12, padLife: 9,
    phases: [
      [S('flood', { warn: 7, on: 3, rest: 5 }), S('stomper', { size: 4, period: 10 })],
      [S('flood', { warn: 6, on: 3, rest: 4, size: 3 }), S('sweeper', { thick: 2, period: 11 })]]
  },
  {
    name: 'Hellfloor', hint: 'Good luck.',
    bpm: 168, goal: 21, time: 66, hold: 0.34, power: 11, padLife: 7.5,
    phases: [
      [S('stomper', { size: 6, period: 8 }), S('spinner', { arms: 2, period: 15 })],
      [S('stomper', { size: 6, period: 8, dir: -1 }), S('crusher', {}), S('rain', { every: 3, size: 3, aim: 0.6 })]]
  },
  {
    name: 'Red core', boss: 'core', hint: 'Break it before it breaks you.',
    bpm: 174, goal: 32, time: 125, hold: 0.34, power: 11, padLife: 9,
    phases: [
      [S('stomper', { size: 6, period: 9 }), S('ring', { interval: 6, speed: 4.4 })],
      [S('spinner', { arms: 3, period: 16 }), S('rain', { every: 2, size: 3, aim: 0.6 })],
      [S('snake', { len: 12, step: 0.46 }), S('lanes', { width: 4, safe: 2, warn: 3, rest: 2.5 })],
      [S('flood', { warn: 6.5, on: 3, rest: 5 }), S('stomper', { size: 5, period: 9 }), S('sweeper', { thick: 1, period: 9, wrap: true })]]
  }
];

const movers = d => [
  S('stomper', { size: 5 + (d > 4), period: Math.max(8, 10 - d * 0.3) }),
  S('stomper', { size: 5, period: 13, path: 'eight' }),
  S('stomper', { size: 5, period: 10, dir: -1, path: 'cross' }),
  S('sweeper', { thick: 2, period: Math.max(8.5, 11 - d * 0.3) }),
  S('sweeper', { thick: 2, axis: 'x', period: 10 }),
  S('sweeper', { thick: 1, wrap: true, period: 7 }),
  S('spinner', { arms: d > 3 ? 3 : 2, period: 15 }),
  S('snake', { len: 10 + d, step: 0.46 }),
  S('ring', { interval: Math.max(3.5, 6 - d * 0.3), speed: 4.2, seed: 2 + d })];
const areas = d => [
  S('rain', { every: Math.max(1.4, 3 - d * 0.2), size: 3, aim: 0.5, seed: d }),
  S('checker', { block: 4, warn: 2.5, on: 1, rest: 2 }),
  S('lanes', { width: 4, safe: 2, warn: 3, rest: 2, seed: d }),
  S('flood', { warn: 7, on: 3, rest: 5, seed: d }),
  S('crusher', {})];

/** Endless and versus: pick a fair mix for wave n. Never more than one area-denial at a time. */
export const mixWave = (n, rnd) => {
  const pick = a => a.splice(Math.floor(rnd() * a.length), 1)[0];
  const m = movers(n), a = areas(n), out = [pick(m)];
  if (n >= 2 && rnd() < 0.45 + n * 0.05) out.push(pick(a));
  if (n >= 4 && rnd() < 0.3 + n * 0.05) {
    const s = pick(m.filter(x => x.type !== out[0].type));
    if (s) out.push(s);
  }
  return out;
};

export const ENDLESS = { name: 'Endless', hint: 'No clock. No mercy.', bpm: 138, hold: 0.38, power: 13, padLife: 10, goal: 0, time: 0 };
export const VERSUS = { name: 'Versus', hint: 'Steal pads. Dash into rivals to shove them.', bpm: 150, hold: 0.32, power: 12, goal: 0, time: 90 };
