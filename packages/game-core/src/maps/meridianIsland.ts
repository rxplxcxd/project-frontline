import { rng, type Vec3 } from '../math.js';
import { BoxFlag } from '../world.js';
import { fbm, hash2, Heightfield, ridged, TMAT, type TerrainData } from '../terrain.js';
import { MapBuilder, type ContainerPlacement, type LootSpot, type MapBox, type MapDef, type Poi, type VisualMat } from './types.js';
import type { Volume } from '../world.js';

/**
 * MERIDIAN ISLAND – 2.8 x 2.6 km (7.3 km²) island off Port Meridian, for Battle Royale (up to
 * 50 players) and Extraction. See documentation/MERIDIAN_ISLAND_MAP_BIBLE.md.
 *
 * Built in two passes: a heightfield (coast, hills, Signal Hill, the quarry, flattened pads for
 * every place, roads with smoothed profiles) and boxes on top (buildings, hangars, containers,
 * trees as props). Everything is deterministic from SEED, so client and server build the same
 * island without shipping data.
 */

/**
 * The island is designed at 1:1 in "design" coordinates (POIs, pads, roads and building layouts
 * below) and laid out at K times that scale: the coast, hills, places and roads move outward,
 * buildings keep their size and their layout around their place.
 */
const K = 1.3;
export const ISLAND = { x0: -1820, z0: -1690, sx: 3640, sz: 3380, cell: 4, seaY: 0, seed: 7341 } as const;

const DESIGN_POIS: Poi[] = [
  { id: 'docks', name: 'MERIDIAN DOCKS', x: 830, z: -640, r: 220, kind: 'port', tier: 3 },
  { id: 'oldtown', name: 'OLD TOWN', x: 60, z: -330, r: 200, kind: 'town', tier: 2 },
  { id: 'airfield', name: 'SALTMARSH AIRFIELD', x: -760, z: 420, r: 260, kind: 'airfield', tier: 3 },
  { id: 'signal', name: 'SIGNAL HILL', x: 0, z: 640, r: 70, kind: 'military', tier: 3 },
  { id: 'quarry', name: 'GREYSTONE QUARRY', x: 560, z: 560, r: 120, kind: 'quarry', tier: 2 },
  { id: 'lighthouse', name: 'LIGHTHOUSE POINT', x: 1080, z: 150, r: 60, kind: 'landmark', tier: 2 },
  { id: 'cove', name: "FISHER'S COVE", x: -860, z: -640, r: 120, kind: 'village', tier: 1 },
  { id: 'substation', name: 'EAST SUBSTATION', x: 620, z: -60, r: 90, kind: 'industrial', tier: 2 },
  { id: 'farm', name: 'HOLLOW FARM', x: -380, z: 180, r: 140, kind: 'farm', tier: 1 },
  { id: 'pinewood', name: 'PINEWOOD', x: -700, z: -120, r: 220, kind: 'forest', tier: 1 },
];

export const ISLAND_POIS: Poi[] = DESIGN_POIS.map((p) => ({ ...p, x: p.x * K, z: p.z * K, r: p.r * K }));

/** Flattened ground for a place: rectangle with a soft edge. `y` unset = natural height at the centre. */
interface Pad { x: number; z: number; hw: number; hd: number; blend: number; y?: number; mat?: number; minY?: number }

const DESIGN_PADS: Pad[] = [
  { x: 840, z: -630, hw: 240, hd: 150, blend: 18, y: 3.2, mat: TMAT.pad },
  { x: 60, z: -330, hw: 215, hd: 165, blend: 70, minY: 8 },
  { x: -760, z: 410, hw: 520, hd: 120, blend: 90, minY: 6 },
  { x: -860, z: -650, hw: 120, hd: 85, blend: 50, minY: 2.6 },
  { x: 620, z: -60, hw: 95, hd: 75, blend: 45, mat: TMAT.pad, minY: 6 },
  { x: -380, z: 180, hw: 150, hd: 120, blend: 80, minY: 6 },
  { x: 0, z: 640, hw: 48, hd: 48, blend: 40 },
  { x: 1080, z: 150, hw: 28, hd: 28, blend: 30, minY: 9 },
];
const PADS: Pad[] = DESIGN_PADS.map((p) => ({ ...p, x: p.x * K, z: p.z * K, hw: p.hw * K, hd: p.hd * K }));

/** Roads as polylines through the places. */
const DESIGN_ROADS: [number, number][][] = [
  [[660, -500], [420, -420], [260, -330], [60, -330], [-160, -330], [-420, -300], [-640, -420], [-840, -600]],
  [[60, -330], [60, -120], [-80, 60], [-380, 180], [-560, 330], [-760, 400]],
  [[60, -120], [300, -80], [620, -60], [820, 60], [1040, 140]],
  [[300, -80], [420, 220], [520, 470], [560, 560]],
  [[-80, 60], [-40, 340], [0, 560], [0, 600]],
  [[-760, 400], [-1100, 400]],
];
const ROADS: [number, number][][] = DESIGN_ROADS.map((l) => l.map(([x, z]) => [x * K, z * K] as [number, number]));

const SEED = ISLAND.seed;

/** Natural ground before pads and roads (world coordinates). */
function baseHeight(x: number, z: number): number {
  return designHeight(x / K, z / K);
}

function designHeight(x: number, z: number): number {
  // irregular coast: an ellipse warped by low-frequency noise
  const wx = x + fbm(x * 0.0011 + 3.1, z * 0.0011, SEED + 1, 3) * 190;
  const wz = z + fbm(x * 0.0011, z * 0.0011 - 7.7, SEED + 2, 3) * 190;
  const ex = wx / 1230, ez = wz / 1130;
  const e = Math.sqrt(ex * ex + ez * ez);
  const land = smooth(1.0, 0.8, e);
  // hills rise toward the north; Signal Hill is the peak
  const north = smooth(-350, 500, z);
  const hills = ridged(x * 0.0021 + 11, z * 0.0021 - 5, SEED + 3) * 58 * north;
  const dp = Math.sqrt(x * x + (z - 640) * (z - 640)) / 300;
  const peak = dp < 1 ? (1 - dp * dp) * (1 - dp * dp) * 62 : 0;
  // eastern cliffs at Lighthouse Point
  const dl = Math.sqrt((x - 1080) * (x - 1080) + (z - 150) * (z - 150)) / 220;
  const cape = dl < 1 ? (1 - dl * dl) * 10 : 0;
  const rolling = fbm(x * 0.0045, z * 0.0045, SEED + 4, 4) * 7;
  let h = -14 + land * (19.5 + rolling + hills + peak + cape);
  // the quarry: a terraced pit
  const dq = Math.sqrt((x - 560) * (x - 560) + (z - 560) * (z - 560));
  if (dq < 130) {
    const rim = h;
    const depth = 26 * smooth(130, 60, dq);
    const terraced = Math.floor(depth / 6.5) * 6.5 + smooth(0, 1, (depth % 6.5) / 6.5) * 1.2;
    h = Math.min(rim, rim - terraced);
  }
  return h;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Distance from p to segment ab and the position along it (0..1). */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
  return [Math.sqrt(dx * dx + dz * dz), t];
}

export function buildIslandTerrain(): TerrainData {
  const { x0, z0, cell, sx, sz, seaY } = ISLAND;
  const nx = sx / cell + 1, nz = sz / cell + 1;
  const h = new Float32Array(nx * nz);
  const m = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) h[iz * nx + ix] = baseHeight(x0 + ix * cell, z0 + iz * cell);
  const at = (x: number, z: number) => {
    const ix = Math.max(0, Math.min(nx - 1, Math.round((x - x0) / cell)));
    const iz = Math.max(0, Math.min(nz - 1, Math.round((z - z0) / cell)));
    return h[iz * nx + ix]!;
  };

  // pads: flatten toward a target height with a soft rim
  const padY = PADS.map((p) => Math.max(p.minY ?? -99, p.y ?? at(p.x, p.z)));
  const padMat = new Int16Array(nx * nz).fill(-1);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell;
      const i = iz * nx + ix;
      let v = h[i]!;
      PADS.forEach((p, pi) => {
        const dx = Math.max(0, Math.abs(x - p.x) - p.hw), dz = Math.max(0, Math.abs(z - p.z) - p.hd);
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d >= p.blend) return;
        v = v + (padY[pi]! - v) * smooth(p.blend, 0, d);
        if (d === 0 && p.mat !== undefined) padMat[i] = p.mat;
      });
      h[i] = v;
    }
  // roads: a smoothed height profile along each segment (over the padded ground)
  const profiles = ROADS.map((line) =>
    line.slice(0, -1).map((a, i) => {
      const b = line[i + 1]!;
      const n = 40;
      const raw: number[] = [];
      for (let k = 0; k <= n; k++) raw.push(Math.max(2.5, at(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)));
      const sm = raw.map((_, k) => {
        let s = 0, c = 0;
        for (let j = -6; j <= 6; j++) {
          const v = raw[k + j];
          if (v !== undefined) { s += v; c++; }
        }
        return s / c;
      });
      return sm;
    }),
  );
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell;
      const i = iz * nx + ix;
      let v = h[i]!;
      let mat: number = padMat[i]!;
      ROADS.forEach((line, li) => {
        for (let s = 0; s < line.length - 1; s++) {
          const a = line[s]!, b = line[s + 1]!;
          const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
          if (d > 14) continue;
          const prof = profiles[li]![s]!;
          const f = t * (prof.length - 1);
          const k = Math.min(prof.length - 2, Math.floor(f));
          const ry = prof[k]! + (prof[k + 1]! - prof[k]!) * (f - k);
          const w = smooth(14, 5, d);
          v = v + (ry - v) * w;
          if (d < 4.5) mat = TMAT.road;
        }
      });
      h[i] = v;
      if (mat >= 0) m[i] = mat;
      else m[i] = 255; // decided below from height and slope
    }
  // surfaces from height and slope
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      if (m[i] !== 255) continue;
      const v = h[i]!;
      const gx = h[iz * nx + Math.min(nx - 1, ix + 1)]! - h[iz * nx + Math.max(0, ix - 1)]!;
      const gz = h[Math.min(nz - 1, iz + 1) * nx + ix]! - h[Math.max(0, iz - 1) * nx + ix]!;
      const slope = Math.sqrt(gx * gx + gz * gz) / (2 * cell);
      const x = x0 + ix * cell, z = z0 + iz * cell;
      if (v < seaY + 1.8) m[i] = TMAT.sand;
      else if (slope > 0.75 || v > 92) m[i] = TMAT.rock;
      else if (Math.sqrt((x / K - 560) * (x / K - 560) + (z / K - 560) * (z / K - 560)) < 125) m[i] = TMAT.rock;
      else if (Math.abs(x / K + 380) < 150 && Math.abs(z / K - 180) < 120 && hash2(Math.floor(x / 40), Math.floor(z / 40), SEED) < 0.5) m[i] = TMAT.mud;
      else m[i] = TMAT.grass;
    }
  return { x0, z0, cell, nx, nz, h, m, seaY };
}

// ---------------------------------------------------------------------------------------------
// Buildings

const FLOOR_H = 3.2;
const WALL_T = 0.3;

/**
 * A MapBuilder that moves everything it builds by (dx, dz): sections are written in design
 * coordinates and shifted to their place on the scaled island.
 */
class ShiftBuilder extends MapBuilder {
  dx = 0;
  dz = 0;
  private plain<T>(f: (dx: number, dz: number) => T): T {
    const dx = this.dx, dz = this.dz;
    this.dx = this.dz = 0;
    try {
      return f(dx, dz);
    } finally {
      this.dx = dx;
      this.dz = dz;
    }
  }
  override box(...a: Parameters<MapBuilder['box']>): MapBox {
    a[0] += this.dx;
    a[3] += this.dx;
    a[2] += this.dz;
    a[5] += this.dz;
    return super.box(...a);
  }
  override container(...a: Parameters<MapBuilder['container']>): ContainerPlacement {
    return this.plain((dx, dz) => {
      a[0] += dx;
      a[2] += dz;
      return super.container(...a);
    });
  }
  override containerStack(...a: Parameters<MapBuilder['containerStack']>): void {
    this.plain((dx, dz) => {
      a[0] += dx;
      a[1] += dz;
      super.containerStack(...a);
    });
  }
  override ladder(...a: Parameters<MapBuilder['ladder']>): Volume {
    return this.plain((dx, dz) => {
      a[0] += dx;
      a[1] += dz;
      return super.ladder(...a);
    });
  }
  override prop(...a: Parameters<MapBuilder['prop']>): void {
    a[1] += this.dx;
    a[3] += this.dz;
    super.prop(...a);
  }
  override spawn(...a: Parameters<MapBuilder['spawn']>): void {
    a[0] += this.dx;
    a[2] += this.dz;
    super.spawn(...a);
  }
}

interface Ctx {
  m: ShiftBuilder;
  loot: LootSpot[];
  r: () => number;
}

function addLoot(c: Ctx, x: number, y: number, z: number, tier: 1 | 2 | 3, poi: number): void {
  c.loot.push({ pos: { x: x + c.m.dx, y, z: z + c.m.dz }, tier, poi });
}

/**
 * A walk-in building: plinth, walls with a door and windows, floors joined by stairs, flat roof
 * with a parapet. Door side faces `door`. Loot spots on every floor.
 */
function building(c: Ctx, x: number, z: number, y: number, w: number, d: number, floors: number, door: '+x' | '-x' | '+z' | '-z', vis: VisualMat, poi: number, tier: 1 | 2 | 3): void {
  const { m } = c;
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  // plinth reaching into the ground so sloped terrain never shows under the walls
  m.box(x0 - 0.2, y - 2.5, z0 - 0.2, x1 + 0.2, y + 0.15, z1 + 0.2, 'concrete', 'concrete');
  const base = y + 0.15;
  // stairs run along the wall away from the door
  const stairX = door === '-x' ? x1 - WALL_T - 0.75 : x0 + WALL_T + 0.75;
  const run = 4.4;
  const sz0 = z0 + WALL_T + 0.4;
  const windows = (a0: number, a1: number, fy: number, doorAt?: number) => {
    const ops: { a: number; b: number; y0?: number; y1?: number }[] = [];
    if (doorAt !== undefined) ops.push({ a: doorAt - 0.65, b: doorAt + 0.65 });
    for (let a = a0 + 1.6; a + 1.2 < a1 - 1.2; a += 3.4) {
      if (doorAt !== undefined && Math.abs(a + 0.6 - doorAt) < 1.6) continue;
      ops.push({ a, b: a + 1.2, y0: fy + 1.0, y1: fy + 2.2 });
    }
    return ops;
  };
  for (let f = 0; f < floors; f++) {
    const fy = base + f * FLOOR_H;
    const ground = f === 0;
    m.wallX(x0, x1, z0 + WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(x0, x1, fy, ground && door === '-z' ? x : undefined), 'concrete');
    m.wallX(x0, x1, z1 - WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(x0, x1, fy, ground && door === '+z' ? x : undefined), 'concrete');
    m.wallZ(z0 + WALL_T, z1 - WALL_T, x0 + WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(z0, z1, fy, ground && door === '-x' ? z : undefined), 'concrete');
    m.wallZ(z0 + WALL_T, z1 - WALL_T, x1 - WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(z0, z1, fy, ground && door === '+x' ? z : undefined), 'concrete');
    if (f > 0) {
      m.slab(x0 + WALL_T, x1 - WALL_T, z0 + WALL_T, z1 - WALL_T, fy - 0.2, fy, 'floor_inner', 'concrete', [{ x0: stairX - 0.75, x1: stairX + 0.75, z0: sz0, z1: sz0 + run }]);
    }
    if (f < floors - 1) m.stairs(stairX - 0.6, sz0, fy, fy + FLOOR_H, '+z', 1.2, run, 'concrete', 'concrete');
    // loot: two spots per floor, away from the stairs
    for (let k = 0; k < 2; k++) {
      const lx = door === '-x' ? x0 + 1.2 + c.r() * (w - 4) : x0 + 2.8 + c.r() * (w - 4);
      const lz = z0 + 1.2 + c.r() * (d - 2.4);
      addLoot(c, lx, fy, lz, tier, poi);
    }
  }
  // roof (inside the walls, so no face is shared with them) and a parapet with a gap where the
  // outside ladder arrives (ladder on the wall opposite the door, from two storeys up)
  const ry = base + floors * FLOOR_H;
  m.slab(x0 + WALL_T, x1 - WALL_T, z0 + WALL_T, z1 - WALL_T, ry - 0.2, ry, 'concrete', 'concrete');
  const hasLadder = floors >= 2;
  const lx = x + w / 4, lz = z + d / 4;
  const gapX = (zSide: '-z' | '+z') => (hasLadder && door === zSide ? [{ a: lx - 0.6, b: lx + 0.6, y0: ry, y1: ry + 0.9 }] : []);
  const gapZ = (xSide: '-x' | '+x') => (hasLadder && door === xSide ? [{ a: lz - 0.6, b: lz + 0.6, y0: ry, y1: ry + 0.9 }] : []);
  m.wallX(x0, x1, z0 + 0.1, 0.2, ry, ry + 0.9, vis, gapX('+z'), 'concrete');
  m.wallX(x0, x1, z1 - 0.1, 0.2, ry, ry + 0.9, vis, gapX('-z'), 'concrete');
  m.wallZ(z0 + 0.2, z1 - 0.2, x0 + 0.1, 0.2, ry, ry + 0.9, vis, gapZ('+x'), 'concrete');
  m.wallZ(z0 + 0.2, z1 - 0.2, x1 - 0.1, 0.2, ry, ry + 0.9, vis, gapZ('-x'), 'concrete');
  if (hasLadder) {
    // `facing` is the way the climber looks: toward the wall
    if (door === '-z') m.ladder(lx, z1, base, ry, '-z', 0.6);
    else if (door === '+z') m.ladder(lx, z0, base, ry, '+z', 0.6);
    else if (door === '-x') m.ladder(x1, lz, base, ry, '-x', 0.6);
    else m.ladder(x0, lz, base, ry, '+x', 0.6);
  }
  addLoot(c, x + (c.r() - 0.5) * (w - 3), ry, z + (c.r() - 0.5) * (d - 3), tier, poi);
}

/** Large open shed (hangar, warehouse): one big door, steel roof, catwalk loot. */
function shed(c: Ctx, x: number, z: number, y: number, w: number, d: number, h: number, doorSide: '-z' | '+z', poi: number, tier: 1 | 2 | 3): void {
  const { m } = c;
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  m.box(x0 - 0.2, y - 2.5, z0 - 0.2, x1 + 0.2, y + 0.15, z1 + 0.2, 'concrete', 'concrete');
  const b = y + 0.15;
  const big = { a: x - w * 0.35, b: x + w * 0.35, y1: b + h * 0.7 };
  const side = [{ a: z - 1, b: z + 1 }];
  m.wallX(x0, x1, z0 + 0.15, 0.3, b, b + h, 'corrugated', doorSide === '-z' ? [big] : [{ a: x - 0.7, b: x + 0.7 }], 'metal');
  m.wallX(x0, x1, z1 - 0.15, 0.3, b, b + h, 'corrugated', doorSide === '+z' ? [big] : [{ a: x - 0.7, b: x + 0.7 }], 'metal');
  m.wallZ(z0 + 0.3, z1 - 0.3, x0 + 0.15, 0.3, b, b + h, 'corrugated', side, 'metal');
  m.wallZ(z0 + 0.3, z1 - 0.3, x1 - 0.15, 0.3, b, b + h, 'corrugated', side, 'metal');
  m.box(x0, b + h, z0, x1, b + h + 0.3, z1, 'corrugated', 'metal');
  // mezzanine along the back with stairs
  const mz = doorSide === '-z' ? z1 - 0.3 - 4 : z0 + 0.3;
  m.slab(x0 + 0.3, x1 - 0.3, mz, mz + 4, b + 3.8, b + 4.0, 'grate', 'grate');
  m.stairs(x0 + 1.0, doorSide === '-z' ? mz - 5.2 : mz + 4, b, b + 4.0, doorSide === '-z' ? '+z' : '-z', 1.2, 5.2, 'grate', 'grate');
  for (let k = 0; k < 4; k++) addLoot(c, x0 + 3 + c.r() * (w - 6), b, z0 + 3 + c.r() * (d - 6), tier, poi);
  for (let k = 0; k < 2; k++) addLoot(c, x0 + 3 + c.r() * (w - 6), b + 4.0, mz + 2, tier, poi);
  // crates for cover inside
  for (let k = 0; k < 4; k++) {
    const cx = x0 + 4 + c.r() * (w - 8), cz = z0 + 6 + c.r() * (d - 12);
    m.box(cx - 0.65, b, cz - 0.65, cx + 0.65, b + 1.3, cz + 0.65, 'crate', 'wood', BoxFlag.PENETRABLE);
  }
}

// ---------------------------------------------------------------------------------------------

let cached: MapDef | null = null;

export function buildMeridianIsland(): MapDef {
  if (cached) return cached;
  const td = buildIslandTerrain();
  const terrain = new Heightfield(td);
  const m = new ShiftBuilder();
  const loot: LootSpot[] = [];
  const c: Ctx = { m, loot, r: rng(SEED + 99) };
  // heights at design coordinates of the current section
  const H = (x: number, z: number) => terrain.heightAt(x + m.dx, z + m.dz);
  /** Enter a place's section: shift design coordinates to the place on the scaled island. */
  const poi = (id: string) => {
    const i = DESIGN_POIS.findIndex((p) => p.id === id);
    m.dx = (K - 1) * DESIGN_POIS[i]!.x;
    m.dz = (K - 1) * DESIGN_POIS[i]!.z;
    return i;
  };
  const world = () => {
    m.dx = m.dz = 0;
  };
  const styles: VisualMat[] = ['brick', 'concrete', 'superstructure', 'wall_inner'];

  // ---- Old Town: a street grid with two- and three-storey houses
  {
    const pi = poi('oldtown');
    for (let bx = -2; bx <= 2; bx++)
      for (let bz = -1; bz <= 1; bz++) {
        const cx = 60 + bx * 72, cz = -330 + bz * 84;
        for (const [ox, oz, door] of [[-16, -16, '-z'], [16, -16, '-z'], [-16, 16, '+z'], [16, 16, '+z']] as const) {
          if (c.r() < 0.18) continue;
          const w = 12 + Math.floor(c.r() * 4) * 2, d = 10 + Math.floor(c.r() * 3) * 2;
          const x = cx + ox, z = cz + oz;
          building(c, x, z, H(x, z), w, d, c.r() < 0.35 ? 3 : 2, door, styles[Math.floor(c.r() * 2)]!, pi, 2);
        }
      }
    // town hall on the square
    building(c, -12, -288, H(-12, -288), 22, 14, 3, '-z', 'concrete', pi, 3);
  }

  // ---- Meridian Docks: warehouses, a container yard and the quay
  {
    const pi = poi('docks');
    const y = 3.2;
    shed(c, 700, -560, y, 44, 26, 9, '-z', pi, 3);
    shed(c, 760, -520, y, 36, 22, 8, '-z', pi, 2);
    const colors = ['red', 'blue', 'teal', 'grey', 'orange', 'yellow', 'green', 'white'] as const;
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < 5; col++) {
        if (c.r() < 0.2) continue;
        const x = 790 + col * 18, z = -690 + row * 8;
        const n = 1 + Math.floor(c.r() * 3);
        const stack = Array.from({ length: n }, () => colors[Math.floor(c.r() * colors.length)]!);
        m.containerStack(x, z, 12.19, stack, y, { kinds: stack.map((_, k) => (k === 0 && c.r() < 0.35 ? 'room' : 'closed')), brand: Math.floor(c.r() * 6) });
        if (n === 1) addLoot(c, x, y, z, 2, pi);
      }
    // crane legs as landmarks (walk-under)
    for (const x of [930, 990]) {
      for (const [dx, dz] of [[-6, -10], [6, -10], [-6, 10], [6, 10]]) m.box(x + dx - 0.6, y, -740 + dz - 0.6, x + dx + 0.6, y + 32, -740 + dz + 0.6, 'steel_yellow', 'metal');
      m.box(x - 7, y + 32, -760, x + 7, y + 34, -700, 'steel_yellow', 'metal');
    }
    building(c, 640, -640, y, 14, 12, 2, '+x', 'concrete', pi, 3);
  }

  // ---- Saltmarsh Airfield: runway, three hangars, control tower
  {
    const pi = poi('airfield');
    const y = H(-760, 450);
    for (const hx of [-940, -820, -700]) shed(c, hx, 330, H(hx, 330), 40, 30, 10, '+z', pi, hx === -820 ? 3 : 2);
    building(c, -580, 340, H(-580, 340), 10, 10, 4, '+z', 'concrete', pi, 3);
    // runway: an asphalt strip on the flattened field
    m.box(-1180, y - 0.2, 430, -340, y + 0.06, 470, 'asphalt', 'asphalt', 0, { uv: 0.25 });
  }

  // ---- Signal Hill radar station
  {
    const pi = poi('signal');
    const y = H(0, 640);
    building(c, -6, 640, y, 16, 12, 2, '-z', 'concrete', pi, 3);
    m.box(14, y, 632, 22, y + 18, 640, 'steel_dark', 'metal');
    m.ladder(18, 632, y, y + 18, '+z', 0.6);
    addLoot(c, 18, y + 18, 636, 3, pi);
  }

  // ---- Fisher's Cove: a few small houses by the water
  {
    const pi = poi('cove');
    for (let k = 0; k < 7; k++) {
      const x = -930 + (k % 4) * 40 + c.r() * 8, z = -690 + Math.floor(k / 4) * 50 + c.r() * 6;
      building(c, x, z, H(x, z), 10, 8, c.r() < 0.4 ? 2 : 1, c.r() < 0.5 ? '-z' : '+z', 'brick', pi, 1);
    }
  }

  // ---- East Substation: transformer blocks behind a fence, control building
  {
    const pi = poi('substation');
    const y = H(620, -60);
    building(c, 580, -90, y, 16, 10, 2, '+z', 'concrete', pi, 2);
    for (let i = 0; i < 6; i++) {
      const x = 600 + (i % 3) * 18, z = -30 + Math.floor(i / 3) * 16;
      m.box(x - 3, y, z - 2, x + 3, y + 4.5, z + 2, 'steel_dark', 'metal');
      addLoot(c, x + 4, y, z, 2, pi);
    }
    m.wallX(560, 680, -110, 0.1, y, y + 2.6, 'chainlink', [{ a: 600, b: 608 }], 'metal', BoxFlag.SHOOT_THROUGH);
    m.wallX(560, 680, 10, 0.1, y, y + 2.6, 'chainlink', [], 'metal', BoxFlag.SHOOT_THROUGH);
  }

  // ---- Hollow Farm: farmhouse and barn
  {
    const pi = poi('farm');
    building(c, -440, 160, H(-440, 160), 12, 10, 2, '-z', 'brick', pi, 1);
    shed(c, -330, 230, H(-330, 230), 24, 16, 7, '-z', pi, 1);
  }

  // ---- Lighthouse Point
  {
    const pi = poi('lighthouse');
    const y = H(1080, 150);
    m.box(1076, y, 146, 1084, y + 24, 154, 'superstructure', 'concrete');
    m.ladder(1076, 150, y, y + 24, '+x', 0.6);
    addLoot(c, 1080, y + 24, 150, 3, pi);
    building(c, 1060, 130, H(1060, 130), 10, 8, 1, '-x', 'brick', pi, 2);
  }

  // ---- Greystone Quarry: site office and a few crates on the terraces
  {
    const pi = poi('quarry');
    building(c, 470, 520, H(470, 520), 10, 8, 1, '+x', 'corrugated', pi, 2);
    for (let k = 0; k < 8; k++) {
      const rr = 40 + c.r() * 50;
      const x = 560 + rr * COS8[k]!, z = 560 + rr * SIN8[k]!;
      addLoot(c, x, H(x, z), z, 2, pi);
    }
  }

  world();
  // ---- trees: pines in Pinewood and on the hills, broadleaf in the south; never on roads, pads
  // or the beach
  {
    const tr = rng(SEED + 5);
    for (let gz = ISLAND.z0 + 40; gz < ISLAND.z0 + ISLAND.sz - 40; gz += 22)
      for (let gx = ISLAND.x0 + 40; gx < ISLAND.x0 + ISLAND.sx - 40; gx += 22) {
        const x = gx + (tr() - 0.5) * 18, z = gz + (tr() - 0.5) * 18;
        const y = H(x, z);
        if (y < 3) continue;
        const mat = terrain.matAt(x, z);
        if (mat !== 'grass') continue;
        const dense = fbm(x * 0.004, z * 0.004, SEED + 8, 3);
        const inWood = Math.sqrt((x / K + 700) * (x / K + 700) + (z / K + 120) * (z / K + 120)) < 260;
        const pDensity = inWood ? 0.8 : dense > 0.25 ? 0.45 : 0.06;
        if (tr() > pDensity) {
          tr();
          continue;
        }
        if (nearPad(x, z, 8)) continue;
        const pine = inWood || z > 150 * K || tr() < 0.3;
        const s = 0.8 + tr() * 0.5;
        m.prop(pine ? 'tree_pine' : 'tree_broad', x, y, z, tr() * 6.28, false, s);
        // trunk collision
        m.box(x - 0.3, y, z - 0.3, x + 0.3, y + 6 * s, z + 0.3, 'invisible', 'wood', BoxFlag.NO_WALK | BoxFlag.PENETRABLE, { noCollide: false });
      }
    // rocks on the hills
    for (let k = 0; k < 420; k++) {
      const x = (-1300 + tr() * 2600) * K, z = (-200 + tr() * 1400) * K;
      const y = H(x, z);
      if (y < 8 || nearPad(x, z, 10) || terrain.matAt(x, z) === 'asphalt') continue;
      const s = 0.6 + tr() * 1.6;
      m.prop('rock', x, y - 0.05, z, tr() * 6.28, false, s);
      m.box(x - 1.1 * s, y - 0.5, z - 1.1 * s, x + 1.1 * s, y + 1.2 * s, z + 1.1 * s, 'invisible', 'concrete', 0);
    }
  }

  // ---- open-world loot: along roads and in the woods
  {
    const lr = rng(SEED + 7);
    for (let k = 0; k < 240; k++) {
      const x = (-1200 + lr() * 2400) * K, z = (-1100 + lr() * 2200) * K;
      const y = H(x, z);
      if (y < 2.5) continue;
      addLoot(c, x, y, z, 1, -1);
    }
  }

  // ---- spawns for non-drop modes: around Old Town's square
  poi('oldtown');
  for (let k = 0; k < 16; k++) {
    const x = 6 + (k % 4) * 36, z = [-372, -330, -288, -204][Math.floor(k / 4)]!;
    m.spawn(x, H(x, z) + 0.05, z, k % 2 ? Math.PI / 2 : -Math.PI / 2, k % 2);
  }
  const showcase = { x: 60 + m.dx, y: H(60, -380), z: -380 + m.dz };
  world();

  // ---- map edge: invisible walls a little out to sea
  const { x0, z0, sx, sz } = ISLAND;
  const B = 'invisible' as const;
  m.box(x0 - 2, -30, z0, x0, 400, z0 + sz, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0 + sx, -30, z0, x0 + sx + 2, 400, z0 + sz, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0, -30, z0 - 2, x0 + sx, 400, z0, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0, -30, z0 + sz, x0 + sx, 400, z0 + sz + 2, B, 'concrete', BoxFlag.INVISIBLE);

  for (const p of ISLAND_POIS) m.hotspots.push({ x: p.x, y: H(p.x, p.z), z: p.z });
  m.zone('island', x0, -30, z0, x0 + sx, 400, z0 + sz, 'outdoor', false);

  cached = {
    id: 'meridian_island',
    name: 'MERIDIAN ISLAND',
    subtitle: 'Island · 7.3 km²',
    lore: 'An island off Port Meridian, evacuated after the storm season: docks, an old town, a disused airfield and the radar on Signal Hill.',
    env: 'island',
    terrain,
    pois: ISLAND_POIS,
    loot,
    showcase: { pos: showcase as Vec3, yaw: 0 },
    boxes: m.boxes,
    containers: m.containers,
    props: m.props,
    lights: m.lights,
    spawns: m.spawns,
    zones: m.zones,
    volumes: m.volumes,
    capture: m.capture,
    hotspots: m.hotspots,
    bounds: { min: { x: x0, y: -30, z: z0 }, max: { x: x0 + sx, y: 400, z: z0 + sz } },
    killY: -40,
    waterY: ISLAND.seaY,
    variants: {
      overcast_day: {
        id: 'overcast_day', name: 'Bright · Day',
        sky: { top: '#5f86b5', horizon: '#c9d6df', sun: '#fff3dc' },
        fog: { color: '#a9b7c2', density: 0.0012 },
        ambient: 1.0,
        moon: { dir: { x: 0.35, y: -0.82, z: 0.3 }, color: '#fff1d8', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.5, waves: 0.6, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Clear · Dusk',
        sky: { top: '#26395a', horizon: '#ff9c5e', sun: '#ffb070' },
        fog: { color: '#71646f', density: 0.0016 },
        ambient: 0.7,
        moon: { dir: { x: 0.8, y: -0.22, z: -0.25 }, color: '#ffb278', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.3, waves: 0.4, exposure: 1.0,
      },
    },
  };
  return cached;
}

/** cos/sin of k * 45°, as constants (no trigonometry in map generation). */
const COS8 = [1, 0.70710678, 0, -0.70710678, -1, -0.70710678, 0, 0.70710678];
const SIN8 = [0, 0.70710678, 1, 0.70710678, 0, -0.70710678, -1, -0.70710678];

function nearPad(x: number, z: number, margin: number): boolean {
  for (const p of PADS) if (Math.abs(x - p.x) < p.hw + margin && Math.abs(z - p.z) < p.hd + margin) return true;
  for (const line of ROADS)
    for (let s = 0; s < line.length - 1; s++) {
      const a = line[s]!, b = line[s + 1]!;
      if (segDist(x, z, a[0], a[1], b[0], b[1])[0] < 9 + margin * 0.3) return true;
    }
  return false;
}
