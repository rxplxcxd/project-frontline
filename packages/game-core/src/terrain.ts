import type { Vec3 } from './math.js';
import type { SurfaceMaterial } from './world.js';

/**
 * Heightfield terrain for large outdoor maps (Meridian Island). Samples on a regular XZ grid,
 * bilinear between them. Shared by movement, bullets, bots and the renderer, like the box world.
 *
 * Everything here is integer hashing, + - * / and sqrt, so client and server compute identical
 * heights from the same seed (no Math.sin/cos, whose last bits may differ between JS engines).
 */
export interface TerrainData {
  /** World position of sample (0, 0). */
  x0: number;
  z0: number;
  /** Sample spacing in metres. */
  cell: number;
  /** Sample counts along X and Z. */
  nx: number;
  nz: number;
  /** Heights, row-major by Z: h[iz * nx + ix]. */
  h: Float32Array;
  /** Surface per sample: index into TERRAIN_MATS. */
  m: Uint8Array;
  /** Sea level; below it is water. */
  seaY: number;
  /**
   * Water surface per sample, for lakes, rivers and pools above sea level (row-major like `h`).
   * Absent: the sea is the only water. Dry samples hold seaY, or the level of water next to
   * them (so the level interpolates cleanly up to the shore).
   */
  w?: Float32Array;
}

/**
 * Ground a terrain sample can have. The index is the look (the renderer paints each one
 * differently); the value is what it is physically (footsteps, impacts).
 */
export const TERRAIN_MATS: SurfaceMaterial[] = [
  'sand', 'grass', 'gravel', 'mud', 'asphalt', 'concrete',
  // basalt, lava crust, forest floor, ploughed field, crop field, ballast, dirt track
  'gravel', 'gravel', 'grass', 'mud', 'grass', 'gravel', 'mud',
  // powder snow, wind-packed crust, bare ice
  'snow', 'snow', 'ice',
];
export const TMAT = { sand: 0, grass: 1, rock: 2, mud: 3, road: 4, pad: 5, basalt: 6, lava: 7, forest: 8, field: 9, crop: 10, ballast: 11, dirt: 12, snow: 13, crust: 14, ice: 15 } as const;

const TILE = 8; // samples per coarse tile for ray skipping
/** Feet depth of a swimming player below the sea surface. */
export const SWIM_DEPTH = 1.3;

export class Heightfield {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  readonly h: Float32Array;
  readonly m: Uint8Array;
  /** The sea, where no lake or river stands above it. A tide moves it (tide.ts). */
  seaY: number;
  readonly w: Float32Array | null;
  /** Max height per coarse tile (TILE x TILE cells), for ray marching. */
  private tmax: Float32Array;
  private tnx: number;
  private tnz: number;
  readonly maxH: number;
  readonly minH: number;

  constructor(d: TerrainData) {
    this.x0 = d.x0;
    this.z0 = d.z0;
    this.cell = d.cell;
    this.nx = d.nx;
    this.nz = d.nz;
    this.h = d.h;
    this.m = d.m;
    this.seaY = d.seaY;
    this.w = d.w ?? null;
    this.tnx = Math.ceil((d.nx - 1) / TILE);
    this.tnz = Math.ceil((d.nz - 1) / TILE);
    this.tmax = new Float32Array(this.tnx * this.tnz).fill(-Infinity);
    let mx = -Infinity, mn = Infinity;
    for (let iz = 0; iz < d.nz; iz++)
      for (let ix = 0; ix < d.nx; ix++) {
        const v = d.h[iz * d.nx + ix]!;
        if (v > mx) mx = v;
        if (v < mn) mn = v;
        // a sample on a tile edge belongs to both neighbours
        for (const tz of [Math.floor(iz / TILE), Math.floor((iz - 1) / TILE)])
          for (const tx of [Math.floor(ix / TILE), Math.floor((ix - 1) / TILE)]) {
            if (tx < 0 || tz < 0 || tx >= this.tnx || tz >= this.tnz) continue;
            const k = tz * this.tnx + tx;
            if (v > this.tmax[k]!) this.tmax[k] = v;
          }
      }
    this.maxH = mx;
    this.minH = mn;
  }

  /** The same ground with a sea of its own, for one match: every round has its own tide. */
  own(): Heightfield {
    return Object.assign(Object.create(Heightfield.prototype) as Heightfield, this);
  }

  get sizeX(): number {
    return (this.nx - 1) * this.cell;
  }

  get sizeZ(): number {
    return (this.nz - 1) * this.cell;
  }

  /** Sample at grid indices (clamped to the grid). */
  sample(ix: number, iz: number): number {
    ix = ix < 0 ? 0 : ix >= this.nx ? this.nx - 1 : ix;
    iz = iz < 0 ? 0 : iz >= this.nz ? this.nz - 1 : iz;
    return this.h[iz * this.nx + ix]!;
  }

  /** Ground height at a world position (bilinear). Outside the grid the edge continues. */
  heightAt(x: number, z: number): number {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell;
    let ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0) ix = 0;
    else if (ix > this.nx - 2) ix = this.nx - 2;
    if (iz < 0) iz = 0;
    else if (iz > this.nz - 2) iz = this.nz - 2;
    let tx = fx - ix, tz = fz - iz;
    tx = tx < 0 ? 0 : tx > 1 ? 1 : tx;
    tz = tz < 0 ? 0 : tz > 1 ? 1 : tz;
    const i = iz * this.nx + ix;
    const h00 = this.h[i]!, h10 = this.h[i + 1]!, h01 = this.h[i + this.nx]!, h11 = this.h[i + this.nx + 1]!;
    return h00 + (h10 - h00) * tx + (h01 - h00) * tz + (h00 - h10 - h01 + h11) * tx * tz;
  }

  /**
   * What a player stands on: the ground, or in deep water a floating floor SWIM_DEPTH under the
   * surface (swimming is walking on that floor, slowly; see movement.ts).
   */
  floorAt(x: number, z: number): number {
    const g = this.heightAt(x, z);
    const f = this.waterAt(x, z) - SWIM_DEPTH;
    return g > f ? g : f;
  }

  /** Water surface height at a world position (sea level, or a lake / river / pool above it). */
  waterAt(x: number, z: number): number {
    const w = this.w;
    if (!w) return this.seaY;
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell;
    let ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0) ix = 0;
    else if (ix > this.nx - 2) ix = this.nx - 2;
    if (iz < 0) iz = 0;
    else if (iz > this.nz - 2) iz = this.nz - 2;
    let tx = fx - ix, tz = fz - iz;
    tx = tx < 0 ? 0 : tx > 1 ? 1 : tx;
    tz = tz < 0 ? 0 : tz > 1 ? 1 : tz;
    const i = iz * this.nx + ix;
    const a = w[i]!, b = w[i + 1]!, c = w[i + this.nx]!, e = w[i + this.nx + 1]!;
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + e) * tx * tz;
  }

  /** Upward unit normal (central differences over one cell). */
  normalAt(x: number, z: number): Vec3 {
    const e = this.cell * 0.5;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const nx = -dx, ny = 2 * e, nz = -dz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    return { x: nx / l, y: ny / l, z: nz / l };
  }

  /** Surface at a world position (nearest sample). Water below sea level. */
  matAt(x: number, z: number): SurfaceMaterial {
    if (this.heightAt(x, z) < this.waterAt(x, z) - 0.05) return 'water';
    const ix = Math.round((x - this.x0) / this.cell), iz = Math.round((z - this.z0) / this.cell);
    const cx = ix < 0 ? 0 : ix >= this.nx ? this.nx - 1 : ix;
    const cz = iz < 0 ? 0 : iz >= this.nz ? this.nz - 1 : iz;
    return TERRAIN_MATS[this.m[cz * this.nx + cx]!] ?? 'grass';
  }

  /**
   * First intersection of a ray with the terrain surface, or null. Walks coarse tiles (2D DDA)
   * and only marches inside tiles whose highest sample the ray dips below.
   */
  raycast(o: Vec3, d: Vec3, maxT: number): { t: number; point: Vec3; normal: Vec3 } | null {
    // the whole ray above the highest point: no hit
    if (o.y > this.maxH && d.y >= 0) return null;
    const tile = this.cell * TILE;
    const lx = o.x - this.x0, lz = o.z - this.z0;
    // clip the ray to the grid rectangle (outside it heights continue the edge, but nothing
    // there matters for gameplay: maps put walls at their bounds)
    let t0 = 0, t1 = maxT;
    const W = this.sizeX, D = this.sizeZ;
    for (const [p, v, hi] of [[lx, d.x, W], [lz, d.z, D]] as const) {
      if (Math.abs(v) < 1e-12) {
        if (p < 0 || p > hi) return null;
      } else {
        let a = (0 - p) / v, b = (hi - p) / v;
        if (a > b) [a, b] = [b, a];
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
      }
    }
    if (t0 > t1) return null;
    let tx = Math.floor((lx + d.x * t0) / tile), tz = Math.floor((lz + d.z * t0) / tile);
    const sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    const ix = Math.abs(d.x) > 1e-12 ? 1 / Math.abs(d.x) : Infinity;
    const iz = Math.abs(d.z) > 1e-12 ? 1 / Math.abs(d.z) : Infinity;
    const px = lx + d.x * t0, pz = lz + d.z * t0;
    let tMaxX = ix === Infinity ? Infinity : t0 + (sx > 0 ? (tx + 1) * tile - px : px - tx * tile) * ix;
    let tMaxZ = iz === Infinity ? Infinity : t0 + (sz > 0 ? (tz + 1) * tile - pz : pz - tz * tile) * iz;
    const dX = tile * ix, dZ = tile * iz;
    let tA = t0;
    const step = this.cell * 0.5;
    for (let guard = 0; guard < 4096 && tA <= t1; guard++) {
      const tB = Math.min(tMaxX, tMaxZ, t1);
      const cx = tx < 0 ? 0 : tx >= this.tnx ? this.tnx - 1 : tx;
      const cz = tz < 0 ? 0 : tz >= this.tnz ? this.tnz - 1 : tz;
      const top = this.tmax[cz * this.tnx + cx]!;
      const yMin = Math.min(o.y + d.y * tA, o.y + d.y * tB);
      if (yMin <= top) {
        // march this tile segment
        let ta = tA;
        let fa = o.y + d.y * ta - this.heightAt(o.x + d.x * ta, o.z + d.z * ta);
        if (fa <= 0 && ta === 0) return { t: 0, point: { x: o.x, y: o.y, z: o.z }, normal: this.normalAt(o.x, o.z) };
        while (ta < tB) {
          const tb = Math.min(ta + step, tB);
          const fb = o.y + d.y * tb - this.heightAt(o.x + d.x * tb, o.z + d.z * tb);
          if (fb <= 0) {
            // bisect the crossing
            let lo = ta, hi = tb;
            for (let k = 0; k < 10; k++) {
              const mid = (lo + hi) * 0.5;
              const fm = o.y + d.y * mid - this.heightAt(o.x + d.x * mid, o.z + d.z * mid);
              if (fm > 0) lo = mid;
              else hi = mid;
            }
            const p = { x: o.x + d.x * hi, y: o.y + d.y * hi, z: o.z + d.z * hi };
            return { t: hi, point: p, normal: this.normalAt(p.x, p.z) };
          }
          ta = tb;
          fa = fb;
        }
        void fa;
      }
      if (tB >= t1) break;
      tA = tB;
      if (tMaxX < tMaxZ) {
        tx += sx;
        tMaxX += dX;
      } else {
        tz += sz;
        tMaxZ += dZ;
      }
    }
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Deterministic noise (integer hash, quintic fade, no trigonometry)

/** 32-bit integer hash of two ints and a seed -> [0, 1). */
export function hash2(x: number, z: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise in [-1, 1] at (x, z) with unit cell size. */
export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), e = hash2(ix + 1, iz + 1, seed);
  const v = a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
  return v * 2 - 1;
}

/** Fractal value noise (octaves halve in size and amplitude), roughly in [-1, 1]. */
export function fbm(x: number, z: number, seed: number, octaves = 5, lacunarity = 2, gain = 0.5): number {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * f, z * f, seed + o * 1013) * amp;
    norm += amp;
    amp *= gain;
    f *= lacunarity;
  }
  return sum / norm;
}

/** Ridged noise in [0, 1]: sharp crests, for hills and cliffs. */
export function ridged(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(valueNoise(x * f, z * f, seed + o * 7919));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}
