// The way from floor to floor: out over the stones in the water, through the tall arch and up the stairs; in again
// through the low arch on the left, one flight higher. hall.js builds these stones, climb.js runs over them.
export const WATER = -.34, DOOR = 27;
/** Stones to stand on: middle x and z, height of the top, width, depth, turn. */
export const OUT = [[-1.25, 16.45, .02, 1.7, 1.5, .22], [1.05, 18.55, .16, 1.6, 1.4, -.3], [-.75, 21.55, .34, 1.7, 1.5, .15], [-1.35, 23.9, .22, 1.5, 1.3, -.2]];
export const IN = [[-4.75, 23.35, .10, 1.6, 1.5, -.18], [-5.35, 20.85, .26, 1.5, 1.4, .3], [-4.15, 18.35, .12, 1.7, 1.4, -.1], [-4.7, 15.95, .04, 1.6, 1.4, .25]];
export const QUAY = [0, 26.1, .0, 4.6, 1.9], STEP_IN = [-5.2, 26.1, .0, 2.8, 1.9]; // slabs in front of the two arches
export const PILLAR = { x: .1, z: 20.05, top: .98, long: 4.6, thick: .84, turn: .10 }; // fallen across the way, to vault over
export const SLAB = { x: 1.55, z0: 21.9, z1: 25.0, top: 3.7, thick: .7 };             // broken wall, still standing: its left face carries a wall run
export const ARCH = { x: -5.2, half: 1.15, top: 3.3 };                               // the way in, from below
/** Stairs behind the tall arch: height of step under z, and the smooth line through them. */
export const STAIR = { z: 27.225, run: .5, rise: .42, y: -.09, n: 9 };
export const stairAt = z => z < STAIR.z ? 0 : Math.max(0, STAIR.y + Math.min(STAIR.n - 1, Math.floor((z - STAIR.z) / STAIR.run)) * STAIR.rise);
export const rampAt = z => Math.max(0, STAIR.y + ((z - STAIR.z) / STAIR.run - .35) * STAIR.rise);
/** Steps that come up through the low arch. */
export const upAt = z => z < 27.3 ? 0 : -Math.min(6, Math.ceil((z - 27.3) / .5)) * .36;
export const upRamp = z => -Math.max(0, z - 27.3) / .5 * .36;
