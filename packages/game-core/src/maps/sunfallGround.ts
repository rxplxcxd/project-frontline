import { fbm, Heightfield, TMAT, valueNoise } from '../terrain.js';

/** Heights that everything on this map is measured from (m). */
export const SHORE = { LOW: -0.3, HIGH: 1.1, DECK: 2, UP: 5.4, TOP: 8.8, ROCK: 7.4 } as const;

const sm = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Middle of the sandbank in the west, and of the path through the mangroves in the east, at this z. */
export const bankX = (z: number): number => -40 + 2.2 * valueNoise(z * 0.06, 4, 31);
export const pathX = (z: number): number => 38.5 + 2.6 * valueNoise(z * 0.075, 9, 47) * sm(34, 24, Math.abs(z));

/** How far it is land (0: lagoon, 1: island) from the south, and from the mainland behind the marina in the north. */
const south = (x: number, z: number): number => {
  const line = -14.6 + 1.5 * valueNoise(x * 0.08, 3, 21) + 4.5 * sm(-28, -38, x) * sm(-60, -46, x);
  return sm(line + 5.5, line - 4.5, z);
};
const north = (x: number, z: number): number => sm(31, 35, z) * sm(-7, 1, x);

/**
 * The ground of the lagoon (documentation/maps/SUNFALL.md): beach and island in the south, a sandbank in the west, reef in the
 * north-west, mud and mangroves in the east. Sea and hills round it are only looked at.
 */
export function sunfallGround(x: number, z: number): { h: number; m: number } {
  const n = fbm(x * 0.11, z * 0.11, 11, 3), fine = fbm(x * 0.42, z * 0.42, 17, 2);
  let h = -1.02 + 0.14 * n, m: number = TMAT.sand;

  // the sandbank: dry at low water, one swims over it at high
  const d = Math.abs(x - bankX(z)), bank = sm(7.5, 3.2, d) * sm(-22, -14, z) * sm(33, 27, z);
  h = mix(h, -0.16 + 0.07 * n, bank);
  // the reef between sandbank and rock, sharp under the soles
  const reef = sm(4.5, 1.5, Math.abs(z - 19)) * sm(-37, -34, x) * sm(-14, -18, x);
  h = mix(h, -0.36 + 0.1 * fine, reef);
  if (reef > 0.45) m = TMAT.basalt;

  // mangroves: mud a man wades through at high water, one creek along it
  const swamp = sm(28.5, 33.5, x + 1.5 * n) * sm(33.5, 30.5, z);
  const creek = sm(3, 1, Math.abs(x - (46 + 2.4 * valueNoise(z * 0.09, 2, 77))));
  h = mix(h, mix(0.16 + 0.22 * n + 0.05 * fine, -0.75, creek), swamp);
  const path = swamp * sm(2.4, 1.2, Math.abs(x - pathX(z)));
  h = mix(h, 0.1 + 0.04 * fine, path);
  if (swamp > 0.5) m = TMAT.mud;

  // the island
  const land = south(x, z), flat = 1.86 + 0.05 * n;
  h = mix(h, flat, land);
  if (land > 0.94 && z < -20.5 + 1.4 * fine) m = TMAT.grass;
  else if (land > 0.35 && m === TMAT.mud) m = TMAT.dirt;
  // under the marina
  const quay = north(x, z);
  h = mix(h, 1.7, quay);
  if (quay > 0.5) m = TMAT.pad;
  // hills behind both ends, jungle in the east
  const back = Math.max(sm(-46, -78, z), sm(47, 80, z) * sm(-14, 4, x), 0.72 * sm(52, 76, x)) * (0.75 + 0.25 * n);
  if (back > 0) {
    h += 15 * back + 1.6 * back * fine;
    if (back > 0.02) m = TMAT.forest;
  }
  // the open sea: west of the bank, north of the rock
  const deep = Math.max(sm(-46.5, -54, x) * sm(-30, -20, z), sm(-50, -64, x), sm(43.5, 50, z) * sm(2, -6, x));
  h = mix(h, -4.5 + 0.8 * n, deep * (1 - sm(0.2, 0.6, back)));
  return { h, m };
}

let field: Heightfield | null = null;
/** As a grid, half a metre apart. */
export function sunfallField(): Heightfield {
  if (field) return field;
  const cell = 0.5, x0 = -72, z0 = -66, nx = 289, nz = 265, h = new Float32Array(nx * nz), m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const g = sunfallGround(x0 + i * cell, z0 + j * cell);
      h[j * nx + i] = g.h;
      m[j * nx + i] = g.m;
    }
  return (field = new Heightfield({ x0, z0, cell, nx, nz, h, m, seaY: SHORE.LOW }));
}
