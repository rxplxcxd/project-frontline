/**
 * Reads squeezed pictures back the way the standards say (Khronos Data Format Specification: ASTC and BPTC/RGTC),
 * for the ways of writing a block that the encoder uses. Nothing here comes from the encoder's own tables.
 */
import { HEAD } from '../../apps/game-client/src/engine/pictures/pack';

type Bits = (at: number, n: number) => number;
const bitsOf = (b: Uint8Array): Bits => (at, n) => {
  let v = 0;
  for (let i = 0; i < n; i++) v |= ((b[(at + i) >> 3]! >> ((at + i) & 7)) & 1) << i;
  return v;
};

// ------------------------------------------------------------------ ASTC
/** Levels a weight can have, by the three range bits and the high-precision bit. */
const RANGE = [[0, 0, 2, 3, 4, 5, 6, 8], [0, 0, 10, 12, 16, 20, 24, 32]];

function trits(T: number): number[] {
  const b = (v: number, i: number) => (v >> i) & 1;
  let C: number, t0: number, t1: number, t2: number, t3: number, t4: number;
  if (((T >> 2) & 7) === 7) (C = (((T >> 5) & 7) << 2) | (T & 3)), (t4 = 2), (t3 = 2);
  else {
    C = T & 31;
    if (((T >> 5) & 3) === 3) (t4 = 2), (t3 = b(T, 7));
    else (t4 = b(T, 7)), (t3 = (T >> 5) & 3);
  }
  if ((C & 3) === 3) (t2 = 2), (t1 = b(C, 4)), (t0 = (b(C, 3) << 1) | (b(C, 2) & ~b(C, 3) & 1));
  else if (((C >> 2) & 3) === 3) (t2 = 2), (t1 = 2), (t0 = C & 3);
  else (t2 = b(C, 4)), (t1 = (C >> 2) & 3), (t0 = (b(C, 1) << 1) | (b(C, 0) & ~b(C, 1) & 1));
  return [t0, t1, t2, t3, t4];
}
function quints(Q: number): number[] {
  const b = (v: number, i: number) => (v >> i) & 1;
  if (((Q >> 1) & 3) === 3 && ((Q >> 5) & 3) === 0) return [4, 4, (b(Q, 0) << 2) | ((b(Q, 4) & ~b(Q, 0) & 1) << 1) | (b(Q, 3) & ~b(Q, 0) & 1)];
  let C: number, q2: number;
  if (((Q >> 1) & 3) === 3) (q2 = 4), (C = (((Q >> 3) & 3) << 3) | ((~(Q >> 5) & 3) << 1) | b(Q, 0));
  else (q2 = (Q >> 5) & 3), (C = Q & 31);
  return (C & 7) === 5 ? [(C >> 3) & 3, 4, q2] : [C & 7, (C >> 3) & 3, q2];
}

/** A row of numbers of the given number of levels: bits, and digits of base three or five packed between them. */
function sequence(at: Bits, count: number, levels: number): number[] {
  const out: number[] = [], base = levels % 3 === 0 ? 3 : levels % 5 === 0 ? 5 : 1, n = Math.log2(levels / base), group = base === 3 ? 5 : base === 5 ? 3 : 1, cut = base === 3 ? [2, 2, 1, 2, 1] : base === 5 ? [3, 2, 2] : [0];
  for (let p = 0; out.length < count; ) {
    const low: number[] = [];
    let packed = 0, have = 0;
    for (let i = 0; i < group; i++) {
      // what lies beyond the last number counts as zero
      const there = out.length + i < count;
      low.push(there ? at(p, n) : 0);
      if (there) p += n;
      if (there) (packed |= at(p, cut[i]!) << have), (p += cut[i]!);
      have += cut[i]!;
    }
    const d = base === 3 ? trits(packed) : base === 5 ? quints(packed) : [0];
    for (let i = 0; i < group && out.length < count; i++) out.push((d[i]! << n) | low[i]!);
  }
  return out;
}

/** What a weight's number means, 0 to 64. */
function weight(v: number, levels: number): number {
  if (levels === 5) return [0, 16, 32, 48, 64][[0, 1, 2, 3, 4].indexOf(v)]!;
  const base = levels % 3 === 0 ? 3 : 1, n = Math.log2(levels / base), D = v >> n, a = v & 1 ? 127 : 0, b1 = (v >> 1) & 1;
  let t: number;
  if (levels === 6) t = D * 50;
  else if (levels === 12) t = D * 23 + (b1 ? 0b1000101 : 0);
  else throw new Error('levels ' + levels);
  t ^= a;
  t = (a & 0x20) | (t >> 2);
  return t > 32 ? t + 1 : t;
}

function astc(b: Uint8Array, put: (i: number, rgba: number[]) => void): void {
  const at = bitsOf(b), mode = at(0, 11);
  if ((mode & 3) === 0 || (mode & 12) !== 0) throw new Error('unexpected block mode');
  const wide = ((mode >> 7) & 3) + 4, high = ((mode >> 5) & 3) + 2, levels = RANGE[(mode >> 9) & 1]![((mode >> 4) & 1) | ((mode & 3) << 1)]!, two = (mode >> 10) & 1;
  if (wide !== 4 || high !== 4 || at(11, 2) !== 0) throw new Error('unexpected grid or parts');
  const count = 16 * (two + 1), back: Bits = (p, n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v |= at(127 - p - i, 1) << i;
    return v;
  };
  const w = sequence(back, count, levels).map((v) => weight(v, levels)), form = at(13, 4);
  const per = levels % 3 === 0 ? Math.log2(levels / 3) + 8 / 5 : levels % 5 === 0 ? Math.log2(levels / 5) + 7 / 3 : Math.log2(levels), used = Math.ceil(count * per - 1e-9);
  const values = { 4: 4, 8: 6, 12: 8 }[form]!;
  // eight bits each fit: the largest range is the one in use
  if (!values || 17 + values * 8 + used + two * 2 > 128) throw new Error('unexpected ends');
  const v = Array.from({ length: values }, (_, i) => at(17 + i * 8, 8)), plane = two ? at(128 - used - 2, 2) : -1;
  let e0: number[], e1: number[];
  if (form === 4) (e0 = [v[0]!, v[0]!, v[0]!, v[2]!]), (e1 = [v[1]!, v[1]!, v[1]!, v[3]!]);
  else {
    if (v[1]! + v[3]! + v[5]! < v[0]! + v[2]! + v[4]!) throw new Error('ends the wrong way round');
    e0 = [v[0]!, v[2]!, v[4]!, form === 12 ? v[6]! : 255];
    e1 = [v[1]!, v[3]!, v[5]!, form === 12 ? v[7]! : 255];
  }
  for (let i = 0; i < 16; i++)
    put(i, [0, 1, 2, 3].map((c) => {
      const k = two ? w[i * 2 + (c === plane ? 1 : 0)]! : w[i]!;
      return (e0[c]! * 257 * (64 - k) + e1[c]! * 257 * k + 32) >> 14;
    }));
}

// ------------------------------------------------------------------ BC7 and BC5
const W16 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
function bc7(b: Uint8Array, put: (i: number, rgba: number[]) => void): void {
  const at = bitsOf(b);
  if (at(0, 7) !== 0x40) throw new Error('unexpected mode');
  const p = [at(63, 1), at(64, 1)], e = [0, 1].map((k) => [0, 1, 2, 3].map((c) => (at(7 + c * 14 + k * 7, 7) << 1) | p[k]!));
  for (let i = 0, q = 65; i < 16; i++) {
    const n = i ? 4 : 3, w = W16[at(q, n)]!;
    q += n;
    put(i, [0, 1, 2, 3].map((c) => ((64 - w) * e[0]![c]! + w * e[1]![c]! + 32) >> 6));
  }
}
function bc4(b: Uint8Array, put: (i: number, v: number) => void): void {
  const at = bitsOf(b), a = b[0]!, z = b[1]!;
  for (let i = 0; i < 16; i++) {
    const c = at(16 + i * 3, 3);
    put(i, c === 0 ? a : c === 1 ? z : a > z ? ((8 - c) * a + (c - 1) * z) / 7 : c === 6 ? 0 : c === 7 ? 255 : ((6 - c) * a + (c - 1) * z) / 5);
  }
}

/** One size of a packed picture as RGBA (BC5: red and green, ASTC relief: x in the colour, y in alpha). */
export function readBack(d: Uint8Array, level = 0): { w: number; h: number; px: Float32Array } {
  const head = new Uint32Array(d.buffer, d.byteOffset, 4), format = head[1]!, W = head[2]! & 0xffff, H = head[2]! >>> 16;
  let at = HEAD, w = W, h = H;
  for (let i = 0; i < level; i++) (at += Math.ceil(w / 4) * Math.ceil(h / 4) * 16), (w = Math.max(1, w >> 1)), (h = Math.max(1, h >> 1));
  const px = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, at += 16) {
      const b = d.subarray(at, at + 16), set = (i: number, c: number, v: number) => {
        const X = x + (i & 3), Y = y + (i >> 2);
        if (X < w && Y < h) px[(Y * w + X) * 4 + c] = v;
      };
      const all = (i: number, rgba: number[]) => rgba.forEach((v, c) => set(i, c, v));
      if (format === 0x93b0) astc(b, all);
      else if (format === 0x8e8c) bc7(b, all);
      else if (format === 0x8dbd) {
        bc4(b.subarray(0, 8), (i, v) => (set(i, 0, v), set(i, 2, 0), set(i, 3, 255)));
        bc4(b.subarray(8), (i, v) => set(i, 1, v));
      } else throw new Error('format ' + format.toString(16));
    }
  return { w, h, px };
}
