/**
 * Pictures squeezed into blocks of 4x4 texels and 16 bytes, which graphics cards read as they are: a quarter of
 * the memory of a plain picture, and nothing to unpack while playing. It is done when a picture is loaded
 * (in workers, see worker.ts), so the download stays the small photo file.
 *
 *  - `astc` for phones, tablets and Apple computers, `bc` (BC7, BC5) for all others.
 *  - `colour`: three channels, `alpha`: four; the texels of a block lie on one line between two colours.
 *  - `normal`: x and y each have a line of their own, z is worked out in the shader (normals.ts).
 *    ASTC keeps x in the colour and y in alpha, BC5 x in red and y in green.
 *
 * Pure functions: tests/unit/pictures.test.ts reads the blocks back, tests/browser/pictures.mjs lets the
 * graphics card do it.
 */
export type Kind = 'colour' | 'alpha' | 'normal';
export type Family = 'astc' | 'bc';

export interface Level {
  w: number;
  h: number;
  /** RGBA, row by row. */
  px: Uint8Array;
}

// ------------------------------------------------------------------ smaller versions

/** Room for the smaller versions, kept from one picture to the next. */
let room = new Uint8Array(0);

/**
 * The picture and all its halves down to one texel. Colours are averaged as they are stored, like the graphics card does it.
 * The smaller ones are overwritten by the next call.
 */
export function halves(px: Uint8Array, w: number, h: number, kind: Kind): Level[] {
  const out: Level[] = [{ w, h, px }];
  if (room.length < w * h * 2) room = new Uint8Array(w * h * 2);
  let used = 0;
  for (let a = out[0]!; a.w > 1 || a.h > 1; a = out[out.length - 1]!) {
    const W = Math.max(1, a.w >> 1), H = Math.max(1, a.h >> 1), s = a.px, d = room.subarray(used, (used += W * H * 4)), dx = a.w > 1 ? 4 : 0, dy = a.h > 1 ? a.w * 4 : 0;
    for (let y = 0, o = 0; y < H; y++)
      for (let x = 0, i = (a.h > 1 ? y * 2 : y) * a.w * 4; x < W; x++, o += 4, i += 2 * dx) {
        const j = i + dx, k = i + dy, l = k + dx;
        if (kind === 'colour') {
          d[o] = (s[i]! + s[j]! + s[k]! + s[l]! + 2) >> 2;
          d[o + 1] = (s[i + 1]! + s[j + 1]! + s[k + 1]! + s[l + 1]! + 2) >> 2;
          d[o + 2] = (s[i + 2]! + s[j + 2]! + s[k + 2]! + s[l + 2]! + 2) >> 2;
          d[o + 3] = 255;
        } else if (kind === 'normal') {
          const nx = s[i]! + s[j]! + s[k]! + s[l]! - 510, ny = s[i + 1]! + s[j + 1]! + s[k + 1]! + s[l + 1]! - 510, nz = s[i + 2]! + s[j + 2]! + s[k + 2]! + s[l + 2]! - 510;
          const q = 127.5 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-6);
          d[o] = nx * q + 128;
          d[o + 1] = ny * q + 128;
          d[o + 2] = nz * q + 128;
          d[o + 3] = 255;
        } else {
          // what cannot be seen has no say in the colour
          const p = s[i + 3]!, q = s[j + 3]!, r = s[k + 3]!, t = s[l + 3]!, sum = p + q + r + t;
          for (let c = 0; c < 3; c++) d[o + c] = sum ? (s[i + c]! * p + s[j + c]! * q + s[k + c]! * r + s[l + c]! * t) / sum + 0.5 : (s[i + c]! + s[j + c]! + s[k + c]! + s[l + c]! + 2) >> 2;
          d[o + 3] = (sum + 2) >> 2;
        }
      }
    out.push({ w: W, h: H, px: d });
  }
  if (kind === 'alpha') spread(out);
  return out;
}

/** Gives texels nobody can see the colour of their surroundings, so that no dark seam appears around a leaf. */
function spread(l: Level[]): void {
  for (let n = l.length - 2; n >= 0; n--) {
    const a = l[n]!, b = l[n + 1]!, s = a.px, c = b.px;
    for (let y = 0, i = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++, i += 4)
        if (s[i + 3]! < 12) {
          const j = (Math.min(b.h - 1, y >> 1) * b.w + Math.min(b.w - 1, x >> 1)) * 4;
          s[i] = c[j]!;
          s[i + 1] = c[j + 1]!;
          s[i + 2] = c[j + 2]!;
        }
  }
}

// ------------------------------------------------------------------ steps between the two ends of a line

/** Steps of a line: how far each is from the first end (0..1), and which one is nearest to t (0..256). */
interface Steps {
  at: Float64Array;
  near: Uint8Array;
}
function steps(sixtyFourths: number[]): Steps {
  const at = Float64Array.from(sixtyFourths, (v) => v / 64), near = new Uint8Array(257);
  for (let t = 0; t <= 256; t++) for (let i = 1; i < at.length; i++) if (Math.abs(at[i]! - t / 256) < Math.abs(at[near[t]!]! - t / 256)) near[t] = i;
  return { at, near };
}
const S12 = steps([0, 5, 11, 17, 23, 28, 36, 41, 47, 53, 59, 64]);
const S6 = steps([0, 12, 25, 39, 52, 64]);
const S5 = steps([0, 16, 32, 48, 64]);
const S16 = steps([0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64]);
const S8 = { at: Float64Array.from({ length: 8 }, (_, i) => i / 7), near: Uint8Array.from({ length: 257 }, (_, t) => Math.round((t / 256) * 7)) };

// ------------------------------------------------------------------ the 16 texels of a block and their line

const R = new Float64Array(16), G = new Float64Array(16), B = new Float64Array(16), A = new Float64Array(16), T = new Float64Array(16);
/** Both ends: r g b a of the first, then of the second. */
const E = new Float64Array(8);
/** Step of each texel. */
const I = new Uint8Array(16), J = new Uint8Array(16);

const inByte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Finds the line the texels lie nearest to, for the given steps. Leaves its ends in E, not yet rounded. */
function line(four: boolean, s: Steps): void {
  let mr = 0, mg = 0, mb = 0, ma = 0;
  for (let i = 0; i < 16; i++) {
    mr += R[i]!;
    mg += G[i]!;
    mb += B[i]!;
  }
  mr *= 0.0625;
  mg *= 0.0625;
  mb *= 0.0625;
  if (four) {
    for (let i = 0; i < 16; i++) ma += A[i]!;
    ma *= 0.0625;
  }
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0, ra = 0, ga = 0, ba = 0, aa = 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i]! - mr, g = G[i]! - mg, b = B[i]! - mb;
    rr += r * r;
    rg += r * g;
    rb += r * b;
    gg += g * g;
    gb += g * b;
    bb += b * b;
    if (four) {
      const a = A[i]! - ma;
      ra += r * a;
      ga += g * a;
      ba += b * a;
      aa += a * a;
    }
  }
  E[0] = E[4] = mr;
  E[1] = E[5] = mg;
  E[2] = E[6] = mb;
  E[3] = E[7] = ma;
  if (rr + gg + bb + aa < 4) return;
  // the direction in which they differ most: the matrix turns any vector towards it
  let x = rr, y = rg, z = rb, w = ra;
  if (gg > rr && gg >= bb && gg >= aa) (x = rg), (y = gg), (z = gb), (w = ga);
  else if (bb > rr && bb >= aa) (x = rb), (y = gb), (z = bb), (w = ba);
  else if (aa > rr) (x = ra), (y = ga), (z = ba), (w = aa);
  for (let k = 0; k < 4; k++) {
    const u = rr * x + rg * y + rb * z + ra * w, v = rg * x + gg * y + gb * z + ga * w, q = rb * x + gb * y + bb * z + ba * w, p = ra * x + ga * y + ba * z + aa * w;
    const n = 1 / (Math.abs(u) + Math.abs(v) + Math.abs(q) + Math.abs(p) + 1e-9);
    x = u * n;
    y = v * n;
    z = q * n;
    w = p * n;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 16; i++) {
    let t = (R[i]! - mr) * x + (G[i]! - mg) * y + (B[i]! - mb) * z;
    if (four) t += (A[i]! - ma) * w;
    T[i] = t;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  // with every texel on its nearest step: the ends that leave the smallest error (least squares)
  const k = 256 / (hi - lo), at = s.at, near = s.near;
  let vv = 0, vw = 0, ww = 0, xr = 0, xg = 0, xb = 0, xa = 0;
  for (let i = 0; i < 16; i++) {
    const g = at[near[((T[i]! - lo) * k + 0.5) | 0]!]!, v = 1 - g;
    vv += v * v;
    vw += v * g;
    ww += g * g;
    xr += g * (R[i]! - mr);
    xg += g * (G[i]! - mg);
    xb += g * (B[i]! - mb);
    if (four) xa += g * (A[i]! - ma);
  }
  const det = vv * ww - vw * vw;
  if (det < 1e-6) return;
  const p = -(ww + vw) / det, q = (vv + vw) / det;
  E[0] = inByte(mr + xr * p);
  E[1] = inByte(mg + xg * p);
  E[2] = inByte(mb + xb * p);
  E[3] = inByte(ma + xa * p);
  E[4] = inByte(mr + xr * q);
  E[5] = inByte(mg + xg * q);
  E[6] = inByte(mb + xb * q);
  E[7] = inByte(ma + xa * q);
}

/** The step of every texel between the two (rounded) ends in E. */
function place(four: boolean, s: Steps): void {
  const r = E[0]!, g = E[1]!, b = E[2]!, a = E[3]!, x = E[4]! - r, y = E[5]! - g, z = E[6]! - b, w = four ? E[7]! - a : 0, n = x * x + y * y + z * z + w * w, near = s.near;
  if (!n) {
    I.fill(0);
    return;
  }
  const k = 256 / n;
  for (let i = 0; i < 16; i++) {
    let t = ((R[i]! - r) * x + (G[i]! - g) * y + (B[i]! - b) * z) * k + 0.5;
    if (four) t += (A[i]! - a) * w * k;
    I[i] = near[t <= 0 ? 0 : t >= 256 ? 256 : t | 0]!;
  }
}

/** One channel on its own: ends rounded to whole numbers in `lohi`, steps in `out`. */
const LOHI = new Float64Array(2);
function lone(c: Float64Array, s: Steps, out: Uint8Array, top: number): void {
  let lo = 255, hi = 0, m = 0;
  for (let i = 0; i < 16; i++) {
    const v = c[i]!;
    m += v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo > 1) {
    m *= 0.0625;
    const k = 256 / (hi - lo), at = s.at, near = s.near;
    let vv = 0, vw = 0, ww = 0, x = 0;
    for (let i = 0; i < 16; i++) {
      const g = at[near[((c[i]! - lo) * k + 0.5) | 0]!]!, v = 1 - g;
      vv += v * v;
      vw += v * g;
      ww += g * g;
      x += g * (c[i]! - m);
    }
    const det = vv * ww - vw * vw;
    if (det > 1e-6) {
      lo = m - (x * (ww + vw)) / det;
      hi = m + (x * (vv + vw)) / det;
    }
  }
  lo = lo <= 0 ? 0 : lo >= top ? top : (lo + 0.5) | 0;
  hi = hi <= 0 ? 0 : hi >= top ? top : (hi + 0.5) | 0;
  LOHI[0] = lo;
  LOHI[1] = hi;
  if (hi <= lo) {
    out.fill(0);
    return;
  }
  const k = 256 / (hi - lo);
  for (let i = 0; i < 16; i++) {
    const t = (c[i]! - lo) * k + 0.5;
    out[i] = s.near[t <= 0 ? 0 : t >= 256 ? 256 : t | 0]!;
  }
}

function read(l: Level, bx: number, by: number, kind: Kind): void {
  const { w, h, px } = l;
  for (let y = 0, n = 0; y < 4; y++) {
    const row = Math.min(h - 1, by + y) * w;
    for (let x = 0; x < 4; x++, n++) {
      const i = (row + Math.min(w - 1, bx + x)) * 4;
      R[n] = px[i]!;
      G[n] = px[i + 1]!;
      if (kind !== 'normal') B[n] = px[i + 2]!;
      if (kind === 'alpha') A[n] = px[i + 3]!;
    }
  }
}

// ------------------------------------------------------------------ ASTC 4x4

/** Turns the lowest `n` bits of v round: weights are written from the end of a block backwards. */
function turned(v: number, n: number): number {
  let r = 0;
  for (let i = 0; i < n; i++) if (v & (1 << i)) r |= 1 << (n - 1 - i);
  return r;
}

/** Eight bits hold five digits of base three; which pattern stands for which digits is given by the standard's decoder. */
const TRITS = (() => {
  const t = new Int16Array(243).fill(-1);
  for (let T = 0; T < 256; T++) {
    const b = (i: number) => (T >> i) & 1;
    let c: number, t0: number, t1: number, t2: number, t3: number, t4: number;
    if (((T >> 2) & 7) === 7) {
      c = (((T >> 5) & 7) << 2) | (T & 3);
      t4 = t3 = 2;
    } else {
      c = T & 31;
      if (((T >> 5) & 3) === 3) (t4 = 2), (t3 = b(7));
      else (t4 = b(7)), (t3 = (T >> 5) & 3);
    }
    const q = (i: number) => (c >> i) & 1;
    if ((c & 3) === 3) (t2 = 2), (t1 = q(4)), (t0 = (q(3) << 1) | (q(2) & (q(3) ^ 1)));
    else if (((c >> 2) & 3) === 3) (t2 = 2), (t1 = 2), (t0 = c & 3);
    else (t2 = q(4)), (t1 = (c >> 2) & 3), (t0 = (q(1) << 1) | (q(0) & (q(1) ^ 1)));
    const k = t0 + 3 * t1 + 9 * t2 + 27 * t3 + 81 * t4;
    if (t[k]! < 0) t[k] = T;
  }
  return t;
})();
/** Seven bits hold three digits of base five. */
const QUINTS = (() => {
  const t = new Int16Array(125).fill(-1);
  for (let Q = 0; Q < 128; Q++) {
    const b = (i: number) => (Q >> i) & 1;
    let q0: number, q1: number, q2: number;
    if (((Q >> 1) & 3) === 3 && ((Q >> 5) & 3) === 0) {
      q2 = (b(0) << 2) | ((b(4) & (b(0) ^ 1)) << 1) | (b(3) & (b(0) ^ 1));
      q1 = q0 = 4;
    } else {
      let c: number;
      if (((Q >> 1) & 3) === 3) (q2 = 4), (c = (((Q >> 3) & 3) << 3) | ((~(Q >> 5) & 3) << 1) | b(0));
      else (q2 = (Q >> 5) & 3), (c = Q & 31);
      if ((c & 7) === 5) (q1 = 4), (q0 = (c >> 3) & 3);
      else (q1 = (c >> 3) & 3), (q0 = c & 7);
    }
    const k = q0 + 5 * q1 + 25 * q2;
    if (q0 < 5 && q1 < 5 && q2 < 5 && t[k]! < 0) t[k] = Q;
  }
  return t;
})();

/** How the standard numbers the steps of a line, from the first end to the second. */
const CODE12 = [0, 4, 8, 2, 6, 10, 11, 7, 3, 9, 5, 1], CODE6 = [0, 2, 4, 5, 3, 1];

/**
 * Five steps each packed into one number, already turned round: for 12 steps 2 bits and a base-three digit each
 * (18 bits in all), for 6 steps 1 bit and a digit (13 bits). LOW[n][step] is the part of the step's own bits.
 */
const T12 = new Int32Array(243), T6 = new Int32Array(243);
const LOW12 = new Int32Array(60), LOW6 = new Int32Array(30), DIGIT12 = new Uint8Array(12), DIGIT6 = new Uint8Array(6);
for (let k = 0; k < 243; k++) {
  const T = TRITS[k]!;
  T12[k] = turned(((T & 3) << 2) | (((T >> 2) & 3) << 6) | (((T >> 4) & 1) << 10) | (((T >> 5) & 3) << 13) | ((T >> 7) << 17), 18);
  T6[k] = turned(((T & 3) << 1) | (((T >> 2) & 3) << 4) | (((T >> 4) & 1) << 7) | (((T >> 5) & 3) << 9) | ((T >> 7) << 12), 13);
}
for (let i = 0; i < 12; i++) {
  DIGIT12[i] = CODE12[i]! >> 2;
  for (let n = 0; n < 5; n++) LOW12[n * 12 + i] = turned((CODE12[i]! & 3) << [0, 4, 8, 11, 15][n]!, 18);
}
for (let i = 0; i < 6; i++) {
  DIGIT6[i] = CODE6[i]! >> 1;
  for (let n = 0; n < 5; n++) LOW6[n * 6 + i] = turned((CODE6[i]! & 1) << [0, 3, 6, 8, 11][n]!, 13);
}
const Q5 = Int32Array.from(QUINTS, (q) => turned(q, 7));

const five12 = (i: number): number =>
  T12[DIGIT12[I[i]!]! + 3 * DIGIT12[I[i + 1]!]! + 9 * DIGIT12[I[i + 2]!]! + 27 * DIGIT12[I[i + 3]!]! + 81 * DIGIT12[I[i + 4]!]!]! |
  LOW12[I[i]!]! | LOW12[12 + I[i + 1]!]! | LOW12[24 + I[i + 2]!]! | LOW12[36 + I[i + 3]!]! | LOW12[48 + I[i + 4]!]!;
const five6 = (i: number): number =>
  T6[DIGIT6[I[i]!]! + 3 * DIGIT6[I[i + 1]!]! + 9 * DIGIT6[I[i + 2]!]! + 27 * DIGIT6[I[i + 3]!]! + 81 * DIGIT6[I[i + 4]!]!]! |
  LOW6[I[i]!]! | LOW6[6 + I[i + 1]!]! | LOW6[12 + I[i + 2]!]! | LOW6[18 + I[i + 3]!]! | LOW6[24 + I[i + 4]!]!;

/** Whole ends, the darker one first: the other way round means something else to the decoder. */
function wholeEnds(): void {
  for (let i = 0; i < 8; i++) E[i] = (E[i]! + 0.5) | 0;
  if (E[4]! + E[5]! + E[6]! >= E[0]! + E[1]! + E[2]!) return;
  for (let i = 0; i < 4; i++) {
    const v = E[i]!;
    E[i] = E[i + 4]!;
    E[i + 4] = v;
  }
}

// block mode (grid 4x4, number of steps), one part, how the ends are written; the ends begin at bit 17
const HEAD_COLOUR = 0x251 | (8 << 13), HEAD_ALPHA = 0x043 | (12 << 13), HEAD_NORMAL = 0x452 | (4 << 13);

function astcColour(o: Uint32Array, n: number): void {
  line(false, S12);
  wholeEnds();
  place(false, S12);
  const r0 = E[0]!, g0 = E[1]!, b0 = E[2]!, r1 = E[4]!, g1 = E[5]!, b1 = E[6]!;
  const a = five12(0), b = five12(5), c = five12(10), q = CODE12[I[15]!]!, last = turned((q & 3) | ((q >> 2) << 2), 4);
  o[n] = HEAD_COLOUR | (r0 << 17) | (r1 << 25);
  o[n + 1] = (r1 >> 7) | (g0 << 1) | (g1 << 9) | (b0 << 17) | (b1 << 25);
  o[n + 2] = (b1 >> 7) | (last << 6) | (c << 10) | (b << 28);
  o[n + 3] = (b >> 4) | (a << 14);
}

function astcAlpha(o: Uint32Array, n: number): void {
  line(true, S6);
  wholeEnds();
  place(true, S6);
  const r0 = E[0]!, g0 = E[1]!, b0 = E[2]!, a0 = E[3]!, r1 = E[4]!, g1 = E[5]!, b1 = E[6]!, a1 = E[7]!;
  const a = five6(0), b = five6(5), c = five6(10), q = CODE6[I[15]!]!, last = turned((q & 1) | ((q >> 1) << 1), 3);
  // 42 bits of steps: a at 115, b at 102, c at 89, the last at 86
  o[n] = HEAD_ALPHA | (r0 << 17) | (r1 << 25);
  o[n + 1] = (r1 >> 7) | (g0 << 1) | (g1 << 9) | (b0 << 17) | (b1 << 25);
  o[n + 2] = (b1 >> 7) | (a0 << 1) | (a1 << 9) | (last << 22) | (c << 25);
  o[n + 3] = (c >> 7) | (b << 6) | (a << 19);
}

function astcNormal(o: Uint32Array, n: number): void {
  // y stays below 1: a picture whose alpha is 1 is a plain one (normals.ts)
  lone(R, S5, I, 255);
  const x0 = LOHI[0]!, x1 = LOHI[1]!;
  lone(G, S5, J, 254);
  const y0 = LOHI[0]!, y1 = LOHI[1]!;
  let w0 = HEAD_NORMAL | (x0 << 17) | (x1 << 25), w1 = (x1 >> 7) | (y0 << 1) | (y1 << 9) | (3 << 19), w2 = 0, w3 = 0;
  // 75 bits of steps from the top: x and y of every texel in turn, three steps in seven bits
  for (let k = 0; k < 10; k++) {
    const i = k * 3, u = i & 1 ? J[i >> 1]! : I[i >> 1]!, j = i + 1, v = j & 1 ? J[j >> 1]! : I[j >> 1]!, m = i + 2, w = m & 1 ? J[m >> 1]! : I[m >> 1]!;
    const q = Q5[u + 5 * v + 25 * w]!, at = 121 - 7 * k;
    if (at >= 96) w3 |= q << (at - 96);
    else if (at >= 64) {
      w2 |= q << (at - 64);
      if (at > 89) w3 |= q >> (96 - at);
    } else {
      w1 |= q << (at - 32);
      if (at > 57) w2 |= q >> (64 - at);
    }
  }
  // the last two steps need five bits (53 to 57)
  w1 |= (Q5[I[15]! + 5 * J[15]!]! >> 2) << 21;
  o[n] = w0;
  o[n + 1] = w1;
  o[n + 2] = w2;
  o[n + 3] = w3;
}

// ------------------------------------------------------------------ BC7 (mode 6) and BC5

function bcColour(o: Uint32Array, n: number, four: boolean): void {
  line(four, S16);
  // seven bits and one more that all channels of an end share; it has to be 1 where alpha is to stay whole
  let p0 = 1, p1 = 1;
  if (four) {
    p0 = shared(0);
    p1 = shared(4);
  } else E[3] = E[7] = 255;
  for (let i = 0; i < 8; i++) {
    const p = i < 4 ? p0 : p1, v = (E[i]! - p) / 2 + 0.5;
    E[i] = (v <= 0 ? 0 : v >= 127 ? 127 : v | 0) * 2 + p;
  }
  place(four, S16);
  // the first texel's step is written without its highest bit
  let a = 0, b = 4, t0 = p0, t1 = p1, flip = 0;
  if (I[0]! > 7) (a = 4), (b = 0), (t0 = p1), (t1 = p0), (flip = 15);
  const r0 = E[a]! >> 1, g0 = E[a + 1]! >> 1, b0 = E[a + 2]! >> 1, a0 = E[a + 3]! >> 1, r1 = E[b]! >> 1, g1 = E[b + 1]! >> 1, b1 = E[b + 2]! >> 1, a1 = E[b + 3]! >> 1;
  o[n] = 0x40 | (r0 << 7) | (r1 << 14) | (g0 << 21) | (g1 << 28);
  o[n + 1] = (g1 >> 4) | (b0 << 3) | (b1 << 10) | (a0 << 17) | (a1 << 24) | (t0 << 31);
  let w2 = t1 | ((I[0]! ^ flip) << 1), w3 = 0;
  for (let i = 1; i < 8; i++) w2 |= (I[i]! ^ flip) << (i * 4);
  for (let i = 8; i < 16; i++) w3 |= (I[i]! ^ flip) << (i * 4 - 32);
  o[n + 2] = w2;
  o[n + 3] = w3;
}

/** The lowest bit that suits the four channels of an end best. */
function shared(i: number): number {
  let e0 = 0, e1 = 0;
  for (let c = i; c < i + 4; c++) {
    const v = E[c]!, a = v - Math.min(254, Math.round(v / 2) * 2), b = v - Math.max(1, Math.round((v - 1) / 2) * 2 + 1);
    e0 += a * a;
    e1 += b * b;
  }
  return e1 < e0 ? 1 : 0;
}

function bcLone(o: Uint32Array, n: number, c: Float64Array): void {
  lone(c, S8, I, 255);
  // the larger end first: then there are six steps between them
  const lo = LOHI[0]!, hi = LOHI[1]!;
  let a = hi | (lo << 8), b = 0;
  if (hi > lo)
    for (let i = 0; i < 16; i++) {
      const s = 7 - I[i]!, code = s === 0 ? 0 : s === 7 ? 1 : s + 1, at = 16 + i * 3;
      if (at < 32) a |= code << at;
      if (at >= 32) b |= code << (at - 32);
      else if (at > 29) b |= code >> (32 - at);
    }
  o[n] = a;
  o[n + 1] = b;
}

// ------------------------------------------------------------------ a whole picture

export const blockBytes = (w: number, h: number): number => Math.ceil(w / 4) * Math.ceil(h / 4) * 16;

/** Squeezes one picture into `out` from word `n` on. */
export function squeeze(l: Level, kind: Kind, family: Family, out: Uint32Array, n = 0): void {
  for (let y = 0; y < l.h; y += 4)
    for (let x = 0; x < l.w; x += 4, n += 4) {
      read(l, x, y, kind);
      if (kind === 'normal') {
        if (family === 'astc') astcNormal(out, n);
        else {
          bcLone(out, n, R);
          bcLone(out, n + 2, G);
        }
      } else if (family === 'bc') bcColour(out, n, kind === 'alpha');
      else if (kind === 'alpha') astcAlpha(out, n);
      else astcColour(out, n);
    }
}
