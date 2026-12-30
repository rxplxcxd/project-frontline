import { fbm, Heightfield, TMAT } from '../terrain.js';

/** Heights that everything on this map is measured from (m): tunnel, station floor, ceilings, roofs. */
export const HALVARD = { TUNNEL: -4.4, CAVE: -1.7, FLOOR: 0, LID: 3, ROOF: 3.3, HALL: 6.6, STORE: 7.4 } as const;

export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** What the station stands on: there the snow is dug away. */
export const HOUSES: readonly Rect[] = [
  { x0: -14.2, x1: 14.2, z0: -12.2, z1: 12.2 }, // store and ring
  { x0: -34, x1: -14.2, z0: -13, z1: 13 }, // laboratories
  { x0: 14.2, x1: 34, z0: -13, z1: 13 }, // energy centre
  { x0: -14.2, x1: 14.2, z0: 12.2, z1: 26 }, // living module
  { x0: -14.2, x1: 14.2, z0: -29.5, z1: -12.2 }, // vehicle bay
];

/** The ways in the ice below it, and the flights down (`stair`). */
export const DUG: readonly (Rect & { stair?: boolean })[] = [
  { x0: -21.5, x1: 18.5, z0: -1.4, z1: 1.4 }, // from the laboratories to the pumps
  { x0: -21.5, x1: -19.5, z0: -6.2, z1: -1.4 }, { x0: -21.5, x1: -19.5, z0: -11.4, z1: -6.2, stair: true },
  { x0: 16.5, x1: 18.5, z0: 1.4, z1: 6.4 }, { x0: 16.5, x1: 18.5, z0: 6.4, z1: 11.6, stair: true },
  { x0: 11.7, x1: 13.7, z0: 1.4, z1: 13.2 }, { x0: 11.7, x1: 13.7, z0: 13.2, z1: 18.4, stair: true },
  { x0: -13.7, x1: -11.7, z0: -13.2, z1: -1.4 }, { x0: -13.7, x1: -11.7, z0: -18.4, z1: -13.2, stair: true },
  { x0: -6, x1: 6, z0: -5, z1: 5 }, // the archive of the ice cores
  { x0: 18.5, x1: 23.5, z0: 3.4, z1: 5.4 }, // behind the ice: to the first station
  { x0: 23.5, x1: 31, z0: 2.2, z1: 8.6 },
];

const sm = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Metres to the edge of a rectangle; negative inside. */
const gap = (r: Rect, x: number, z: number): number => {
  const dx = Math.max(r.x0 - x, x - r.x1), dz = Math.max(r.z0 - z, z - r.z1);
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
};

/** Drifts one takes cover behind: middle, half length and half width, turned by, how high (m). */
export const DRIFTS: readonly [number, number, number, number, number, number][] = [
  [-25, 20.5, 4.2, 1.5, 0.35, 1.25], [-38.5, 9.5, 1.5, 4, -0.2, 1.2], [-39, -8, 1.6, 4.2, 0.15, 1.3], [-24.5, -21.5, 4.4, 1.6, -0.3, 1.25], [24.5, 20, 4, 1.5, -0.3, 1.2],
  [39.6, 7.5, 1.5, 4.2, 0.2, 1.3], [40, -9.5, 1.6, 4, -0.15, 1.2], [25, -21, 4.4, 1.6, 0.3, 1.3], [-9, 30.6, 3, 1.1, 0.1, 1.05], [11.5, -33.2, 2.6, 1, 0.1, 1],
];
/** Ways that are trodden through the snow. */
const PATHS: readonly [number, number, number, number][] = [
  [-10, 28.4, 24, 28.4], [2, 26, 2, 31], [24, 28.4, 36.6, 15], [36.6, 15, 36.6, -17], [36.6, -17, 24, -31.5], [24, -31.5, -20, -31.5], [-20, -31.5, -36.8, -17], [-36.8, -17, -36.8, 16], [-36.8, 16, -26, 27.5], [-26, 27.5, -10, 28.4],
];

/** Height of the snow and what lies there. */
export function coldGround(x: number, z: number): { h: number; m: number } {
  const n = fbm(x * 0.09, z * 0.09, 61, 3), fine = fbm(x * 0.45, z * 0.45, 67, 2);
  let house = Infinity, dug = Infinity;
  for (const r of HOUSES) house = Math.min(house, gap(r, x, z));
  for (const r of DUG) dug = Math.min(dug, gap(r, x, z));
  // (the shaft goes down under the floor: not a hand's breadth of it is open to the snow outside)
  if (dug < 0.9 && house < 0.2) return { h: HALVARD.TUNNEL - 0.7, m: TMAT.ice };
  if (house < -0.35) return { h: -1.1, m: TMAT.ice };
  let path = Infinity;
  for (const [ax, az, bx, bz] of PATHS) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    path = Math.min(path, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  const loose = sm(1.3, 3, path) * sm(1.2, 3.4, house);
  let h = -0.03 + loose * (0.2 + 0.2 * n) + 0.03 * fine * sm(0.4, 1.5, house);
  let m: number = loose > 0.35 ? TMAT.snow : TMAT.crust;
  for (const [cx, cz, lx, lz, turn, top] of DRIFTS) {
    const c = Math.cos(turn), s = Math.sin(turn), u = ((x - cx) * c + (z - cz) * s) / lx, v = (-(x - cx) * s + (z - cz) * c) / lz, r = Math.hypot(u, v);
    if (r < 1.5) (h += (top + 0.12 * fine) * sm(1.45, 0.35, r)), (m = TMAT.snow);
  }
  // the edge of the hollow the station lies in, and mountains behind it
  const rim = Math.max(sm(43, 50, Math.abs(x)), sm(33.4, 41, z), sm(-36, -43, z));
  if (rim > 0) (h += rim * (3.4 + 1.6 * n + 0.5 * fine)), (m = TMAT.snow);
  const far = Math.max(sm(50, 74, Math.abs(x)), sm(42, 66, Math.abs(z)));
  h += far * (6 + 7 * n);
  return { h, m };
}

let field: Heightfield | null = null;
/** As a grid, half a metre apart. */
export function coldField(): Heightfield {
  if (field) return field;
  const cell = 0.5, x0 = -76, z0 = -68, nx = 305, nz = 273, h = new Float32Array(nx * nz), m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const g = coldGround(x0 + i * cell, z0 + j * cell);
      h[j * nx + i] = g.h;
      m[j * nx + i] = g.m;
    }
  return (field = new Heightfield({ x0, z0, cell, nx, nz, h, m, seaY: -60 }));
}
