import { fbm, Heightfield, TMAT } from '../terrain.js';

/** Heights and lengths that everything on this map is measured from (m). */
export const FIELD9 = {
  edgeX: 50, edgeZ: 39,
  /** The big hull: its middle, half its length, its keel's middle line, radius, the floors of hold and cabin, the cabin's ceiling. */
  hullX: -30, hullZ: 24, hullY: 2.95, hullR: 3.05, hold: 0.45, cabin: 2.85, sky: 5.05,
  /** The small hulls: radius, middle line, floor. */
  tubeR: 1.98, tubeY: 1.86, tube: 0.62,
  /** The engine's lane, and where its nozzle ends. */
  lane: 3.5, nozzle: 14, end: -26,
  wing: 3.1, post: 3.1,
} as const;

const sm = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where something stands on a slab of its own: there the ground stays below it. */
const SLABS: readonly (readonly [number, number, number, number])[] = [[-21, 22, 21, 38], [-22, -38, -11, -28], [11, -38, 23, -29]];

/** The ground of Field 9 (documentation/maps/PAPER_WINGS.md): a concrete apron that the desert takes back, dunes all round it. */
export function desertGround(x: number, z: number): { h: number; m: number } {
  const n = fbm(x * 0.05, z * 0.05, 23, 3), fine = fbm(x * 0.34, z * 0.34, 41, 2);
  let h = 0.07 * n + 0.015 * fine, m: number = TMAT.sand;
  // the apron, swept by the engine; sand creeps over its edges
  const apron = Math.min(sm(26, 22, Math.abs(x + 1) + 2.4 * n), sm(-33, -29, z + 2 * n));
  h *= 1 - 0.8 * apron;
  if (apron > 0.5 && fine + 0.55 * n < 0.34) m = TMAT.pad;
  else if (apron > 0.2) m = TMAT.dirt;
  // blown up against the big hull, and against the ends of the lane
  const F = FIELD9, by = Math.abs(Math.abs(x - F.hullX) - F.hullR + 0.35), along = sm(F.hullZ + 3, F.hullZ - 2, Math.abs(z));
  h += 0.42 * sm(1.7, 0, by) * along * (0.65 + 0.5 * fbm(x * 0.1, z * 0.13, 7, 2));
  if (by < 1.4 && along > 0.5) m = TMAT.sand;
  for (const [x0, z0, x1, z1] of SLABS) if (x > x0 - 0.5 && x < x1 + 0.5 && z > z0 - 0.5 && z < z1 + 0.5) h = Math.min(h, 0);
  // out there
  const d = Math.max(Math.abs(x) - F.edgeX + 1, Math.abs(z) - F.edgeZ + 0.5), out = sm(-1.5, 20, d);
  if (out > 0) {
    h += out * (3.4 + 3.2 * fbm(x * 0.035, z * 0.05, 91, 3) + 1.5 * Math.sin(x * 0.16 + z * 0.05 + 2 * n)) + 0.1 * out * fine;
    if (d > -0.6) m = TMAT.sand;
  }
  return { h, m };
}

let field: Heightfield | null = null;
/** As a grid, half a metre apart. */
export function desertField(): Heightfield {
  if (field) return field;
  const cell = 0.5, x0 = -80, z0 = -68, nx = 321, nz = 273, h = new Float32Array(nx * nz), m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const g = desertGround(x0 + i * cell, z0 + j * cell);
      h[j * nx + i] = g.h;
      m[j * nx + i] = g.m;
    }
  return (field = new Heightfield({ x0, z0, cell, nx, nz, h, m, seaY: -40 }));
}
