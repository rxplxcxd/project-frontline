/**
 * The true form of a model for rays. The rules of the game know furniture as boxes; bullet marks
 * and fallen bits belong on what one sees.
 */
import type { Vec3 } from '@frontline/game-core';
import type { PieceSurface } from '../libraryRenderer';

/** Squares per side of the search grid. */
const N = 14;

export class Shape {
  /** Nine numbers per triangle. */
  private readonly tri: Float32Array;
  private readonly start = new Uint32Array(N * N + 1);
  private readonly list: Uint32Array;
  private readonly seen: Uint32Array;
  private round = 0;
  private readonly x0: number;
  private readonly z0: number;
  private readonly dx: number;
  private readonly dz: number;

  constructor(parts: readonly PieceSurface[]) {
    const n = parts.reduce((k, p) => k + p.geo.idx.length / 3, 0), T = (this.tri = new Float32Array(n * 9));
    let o = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { geo } of parts)
      for (let i = 0; i < geo.idx.length; i++) {
        const k = geo.idx[i]! * 3, x = (T[o++] = geo.pos[k]!), z = ((T[o++] = geo.pos[k + 1]!), (T[o++] = geo.pos[k + 2]!));
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    this.x0 = x0;
    this.z0 = z0;
    this.dx = Math.max(1e-6, x1 - x0) / N;
    this.dz = Math.max(1e-6, z1 - z0) / N;
    this.seen = new Uint32Array(n);
    // which triangles lie over which square: counted first, then filled in
    const span = (t: number): [number, number, number, number] => {
      const a = t * 9;
      return [this.cx(Math.min(T[a]!, T[a + 3]!, T[a + 6]!)), this.cz(Math.min(T[a + 2]!, T[a + 5]!, T[a + 8]!)), this.cx(Math.max(T[a]!, T[a + 3]!, T[a + 6]!)), this.cz(Math.max(T[a + 2]!, T[a + 5]!, T[a + 8]!))];
    };
    for (let t = 0; t < n; t++) {
      const [a, b, c, d] = span(t);
      for (let z = b; z <= d; z++) for (let x = a; x <= c; x++) this.start[z * N + x + 1]!++;
    }
    for (let i = 0; i < N * N; i++) this.start[i + 1]! += this.start[i]!;
    const at = this.start.slice();
    this.list = new Uint32Array(this.start[N * N]!);
    for (let t = 0; t < n; t++) {
      const [a, b, c, d] = span(t);
      for (let z = b; z <= d; z++) for (let x = a; x <= c; x++) this.list[at[z * N + x]!++] = t;
    }
  }

  private cx(x: number): number {
    return Math.min(N - 1, Math.max(0, Math.floor((x - this.x0) / this.dx)));
  }
  private cz(z: number): number {
    return Math.min(N - 1, Math.max(0, Math.floor((z - this.z0) / this.dz)));
  }

  /** First surface along a ray in the model's own space, from either side. */
  ray(o: Vec3, d: Vec3, max: number): { t: number; n: Vec3 } | null {
    // the stretch above the model's footprint
    let t0 = 0, t1 = max;
    for (const [p, v, lo, hi] of [[o.x, d.x, this.x0, this.x0 + this.dx * N], [o.z, d.z, this.z0, this.z0 + this.dz * N]] as const) {
      if (Math.abs(v) < 1e-9) {
        if (p < lo - 1e-4 || p > hi + 1e-4) return null;
        continue;
      }
      const a = (lo - p) / v, b = (hi - p) / v;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > t1 + 1e-4) return null;
    const xa = this.cx(Math.min(o.x + d.x * t0, o.x + d.x * t1) - 1e-4), xb = this.cx(Math.max(o.x + d.x * t0, o.x + d.x * t1) + 1e-4);
    const T = this.tri, round = ++this.round;
    let best = max, hit = -1;
    for (let cx = xa; cx <= xb; cx++) {
      // the part of the ray over this column decides which squares of it matter
      let a = t0, b = t1;
      if (Math.abs(d.x) > 1e-9) {
        const p = (this.x0 + cx * this.dx - o.x) / d.x, q = (this.x0 + (cx + 1) * this.dx - o.x) / d.x;
        a = Math.max(a, Math.min(p, q));
        b = Math.min(b, Math.max(p, q));
      }
      const za = this.cz(Math.min(o.z + d.z * a, o.z + d.z * b) - 1e-4), zb = this.cz(Math.max(o.z + d.z * a, o.z + d.z * b) + 1e-4);
      for (let cz = za; cz <= zb; cz++)
        for (let i = this.start[cz * N + cx]!, e = this.start[cz * N + cx + 1]!; i < e; i++) {
          const t = this.list[i]!;
          if (this.seen[t] === round) continue;
          this.seen[t] = round;
          const k = t * 9, ax = T[k]!, ay = T[k + 1]!, az = T[k + 2]!, ux = T[k + 3]! - ax, uy = T[k + 4]! - ay, uz = T[k + 5]! - az, vx = T[k + 6]! - ax, vy = T[k + 7]! - ay, vz = T[k + 8]! - az;
          const px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = (sx * px + sy * py + sz * pz) * inv;
          if (u < -1e-5 || u > 1.00001) continue;
          const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d.x * qx + d.y * qy + d.z * qz) * inv;
          if (v < -1e-5 || u + v > 1.00001) continue;
          const w = (vx * qx + vy * qy + vz * qz) * inv;
          if (w > 1e-5 && w < best) (best = w), (hit = k);
        }
    }
    if (hit < 0) return null;
    const ux = T[hit + 3]! - T[hit]!, uy = T[hit + 4]! - T[hit + 1]!, uz = T[hit + 5]! - T[hit + 2]!, vx = T[hit + 6]! - T[hit]!, vy = T[hit + 7]! - T[hit + 1]!, vz = T[hit + 8]! - T[hit + 2]!;
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    // towards where the ray came from
    const l = (Math.hypot(x, y, z) || 1) * (x * d.x + y * d.y + z * d.z > 0 ? -1 : 1);
    x /= l;
    y /= l;
    z /= l;
    return { t: best, n: { x, y, z } };
  }
}
