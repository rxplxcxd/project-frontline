/**
 * How much of the light from above a piece of furniture keeps from the floor around it: nearly all
 * where it stands on it, half of it under an open table, a little along the front of a cupboard.
 * Worked out from the shape of the model: from every point the view to twelve sides is followed
 * through a height map of the model, and what it blocks of the hemisphere is added up.
 */
export interface FootShade {
  /** Places along x and z in the model's space (m). */
  xs: Float32Array;
  zs: Float32Array;
  /** Strength of the shadow, row by row: a[iz * xs.length + ix]. */
  a: Float32Array;
}

/** Nothing higher than this darkens the floor in a way the eye connects with the piece. */
const TOP = 2.4;
const RAYS = 12;

/** Bits of one direction: 32 steps from the horizon to the zenith, each worth the same share of the light. */
function blocked(lo: number, hi: number): number {
  const a = Math.min(31, Math.floor(lo * 32)), n = Math.max(1, Math.ceil(hi * 32) - a);
  return n >= 32 ? -1 : ((1 << n) - 1) << a;
}

function count(v: number): number {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** Coordinates along one side: a few on the floor beyond each end, close together at the ends themselves. */
function places(a: number, b: number, m: number, fine: boolean): Float32Array {
  const w = b - a, e = Math.min(0.03, w * 0.1), n = w > 0.9 && fine ? 4 : w > 0.45 ? 2 : 1;
  const l = [a - m, a - m * 0.4, a - 0.05, a + e];
  for (let i = 1; i <= n; i++) l.push(a + (w * i) / (n + 1));
  l.push(b - e, b + 0.05, b + m * 0.4, b + m);
  if (!fine) l.splice(2, 1), l.splice(l.length - 3, 1);
  return new Float32Array(l);
}

export function footShade(parts: readonly { pos: ArrayLike<number>; idx: ArrayLike<number> }[], fine = true): FootShade | null {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, high = 0, foot = false;
  for (const { pos } of parts)
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!;
      if (y > TOP) continue;
      if (y < 0.12) foot = true;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (y > high) high = y;
    }
  const w = x1 - x0, d = z1 - z0;
  if (!foot || !(w > 0.12 && d > 0.12)) return null;

  // what stands over each spot of the floor: from which height to which
  const cell = Math.max(0.035, Math.max(w, d) / 22), nx = Math.ceil(w / cell), nz = Math.ceil(d / cell);
  const low = new Float32Array(nx * nz).fill(1e9), top = new Float32Array(nx * nz).fill(-1);
  const mark = (x: number, y: number, z: number) => {
    if (y > TOP) return;
    const i = Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / cell)));
    if (y < low[i]!) low[i] = Math.max(0, y);
    if (y > top[i]!) top[i] = y;
  };
  for (const { pos, idx } of parts) {
    // fine models have a triangle for every spot several times over
    const step = Math.max(1, Math.floor(idx.length / 3 / 2500)) * 3;
    for (let t = 0; t + 2 < idx.length; t += step) {
      const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3;
      const ax = pos[a]!, ay = pos[a + 1]!, az = pos[a + 2]!, ux = pos[b]! - ax, uy = pos[b + 1]! - ay, uz = pos[b + 2]! - az, vx = pos[c]! - ax, vy = pos[c + 1]! - ay, vz = pos[c + 2]! - az;
      if (step > 3) {
        mark(ax, ay, az);
        mark(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3);
        continue;
      }
      const long = Math.max(Math.abs(ux), Math.abs(uz), Math.abs(vx), Math.abs(vz), Math.abs(ux - vx), Math.abs(uz - vz)), n = Math.min(32, Math.max(1, Math.ceil(long / (cell * 0.9))));
      for (let i = 0; i <= n; i++) for (let k = 0; k <= n - i; k++) mark(ax + (ux * i + vx * k) / n, ay + (uy * i + vy * k) / n, az + (uz * i + vz * k) / n);
    }
  }

  const m = Math.min(0.6, Math.max(0.22, 0.18 + high * 0.27)), xs = places(x0, x1, m, fine), zs = places(z0, z1, m, fine), out = new Float32Array(xs.length * zs.length);
  const edge = (p: number, a: number, b: number) => 1 - Math.max(0, a - p, p - b) / m;
  zs.forEach((z, iz) => xs.forEach((x, ix) => {
    const near = Math.max(0, edge(x, x0, x1)) * Math.max(0, edge(z, z0, z1));
    if (near < 0.01) return;
    let sum = 0;
    for (let r = 0; r < RAYS; r++) {
      const w = ((r + 0.5) / RAYS) * Math.PI * 2, dx = Math.sin(w), dz = Math.cos(w);
      let bits = 0;
      for (let t = 0; t < 1.7 && bits !== -1; t += cell) {
        const cx = Math.floor((x + dx * t - x0) / cell), cz = Math.floor((z + dz * t - z0) / cell);
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
        const i = cz * nx + cx, lo = low[i]!;
        if (lo > TOP) continue;
        const a = Math.max(0, t - cell / 2), b = t + cell / 2, hi = Math.max(top[i]!, 0.01);
        bits |= blocked(lo < 0.03 ? 0 : (lo * lo) / (b * b + lo * lo), a ? (hi * hi) / (a * a + hi * hi) : 1);
      }
      sum += count(bits);
    }
    const o = sum / (RAYS * 32);
    // the piece itself throws light back onto the floor, the more the less it shuts it in
    out[iz * xs.length + ix] = o * (0.5 + 0.38 * o) * near;
  }));
  return { xs, zs, a: out };
}
