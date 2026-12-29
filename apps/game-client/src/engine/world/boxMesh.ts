/**
 * Vertex data of box-shaped map parts: how a point on a face gets its texture coordinates, its
 * place in the light picture, its dirt and wear. Whole boxes (mapRenderer.ts) and what is left of
 * broken ones (wreck/) go through the same code, so a wall looks the same before and after.
 */
import { Vector3, type Mesh } from '../babylon';
import type { Face, MapBox } from '@frontline/game-core';
import type { FaceSlot, LightLayout } from './layout';
import { Layout, dress } from './pages';

/**
 * A corner of a wall: 48 bytes. `lmuv`: its place in the light picture. `edge`: distances to the
 * face's four edges in half centimetres. `face`: height above the floor, edge bits and seed.
 */
export const SKIN = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2], ['color', 'ubyte', 4], ['edge', 'int16', 4], ['face', 'int16', 2], ['lmuv', 'f32', 2]);
/** The same without a place in the light picture, and without dirt and wear as well. */
const UNLIT = SKIN.without('lmuv'), PLAIN = SKIN.without('edge', 'face', 'lmuv');
/** Only place, direction and picture. */
export const BARE = SKIN.without('color', 'edge', 'face', 'lmuv');
const WIDE = SKIN.stride;

/** Places and directions of corners: coordinate k of corner i. */
export interface Corners {
  readonly n: number;
  pos(i: number, k: number): number;
  nrm(i: number, k: number): number;
}

/** Corners of faces, all values of a corner side by side as they go to the graphics memory. */
export class Chunk implements Corners {
  /** Corners so far. */
  n = 0;
  readonly min = new Vector3(1e9, 1e9, 1e9);
  readonly max = new Vector3(-1e9, -1e9, -1e9);
  /** Null: nothing but rectangles, four corners each in the order 0 1 2, 0 2 3. */
  readonly idx: number[] | null;
  private f!: Float32Array;
  private i8!: Int8Array;
  private u8!: Uint8Array;
  private i16!: Int16Array;

  constructor(readonly key: string, readonly vis: string, quads = false) {
    this.idx = quads ? null : [];
    this.view(new ArrayBuffer(64 * WIDE));
  }

  private view(b: ArrayBuffer): void {
    this.f = new Float32Array(b);
    this.i8 = new Int8Array(b);
    this.u8 = new Uint8Array(b);
    this.i16 = new Int16Array(b);
  }

  /** Place, direction, place in the material's picture, colour. */
  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, r: number, g: number, b: number): void {
    let i = this.n * WIDE;
    if (i === this.u8.length) {
      const old = this.u8;
      this.view(new ArrayBuffer(old.length * 2));
      this.u8.set(old);
    }
    const { min, max, f, i8, u8 } = this;
    this.n++;
    if (x < min.x) min.x = x;
    if (y < min.y) min.y = y;
    if (z < min.z) min.z = z;
    if (x > max.x) max.x = x;
    if (y > max.y) max.y = y;
    if (z > max.z) max.z = z;
    const k = i / 4;
    f[k] = x;
    f[k + 1] = y;
    f[k + 2] = z;
    f[k + 4] = u;
    f[k + 5] = v;
    i += 12;
    i8[i] = Math.round(nx * 127);
    i8[i + 1] = Math.round(ny * 127);
    i8[i + 2] = Math.round(nz * 127);
    i += 12;
    u8[i] = Math.min(255, Math.round(r * 255));
    u8[i + 1] = Math.min(255, Math.round(g * 255));
    u8[i + 2] = Math.min(255, Math.round(b * 255));
    u8[i + 3] = 255;
  }

  /** Dirt and wear of the corner just added. */
  wear(e0: number, e1: number, e2: number, e3: number, foot: number, meta: number): void {
    const { i16 } = this, i = ((this.n - 1) * WIDE + 28) / 2;
    i16[i] = half(e0);
    i16[i + 1] = half(e1);
    i16[i + 2] = half(e2);
    i16[i + 3] = half(e3);
    i16[i + 4] = half(foot);
    i16[i + 5] = meta;
  }

  /** Place of the corner just added in the light picture. */
  light(u: number, v: number): void {
    const i = ((this.n - 1) * WIDE + 40) / 4;
    this.f[i] = u;
    this.f[i + 1] = v;
  }

  /** The last four corners are a rectangle. */
  quad(): void {
    if (!this.idx) return;
    const a = this.n - 4;
    this.idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }

  /** Coordinate k of corner i. */
  pos(i: number, k: number): number {
    return this.f[i * 12 + k]!;
  }
  nrm(i: number, k: number): number {
    return this.i8[i * WIDE + 12 + k]! / 127;
  }
  uv(i: number, k: number): number {
    return this.f[i * 12 + 4 + k]!;
  }
  col(i: number, k: number): number {
    return this.u8[i * WIDE + 24 + k]! / 255;
  }

  move(x: number, y: number, z: number): void {
    const d = [x, y, z] as const;
    for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) this.f[i * 12 + k]! += d[k]!;
    this.min.addInPlaceFromFloats(x, y, z);
    this.max.addInPlaceFromFloats(x, y, z);
  }

  /** Every triangle's corners. */
  list(): number[] {
    if (this.idx) return this.idx;
    const out: number[] = [];
    for (let a = 0; a < this.n; a += 4) out.push(a, a + 1, a + 2, a, a + 2, a + 3);
    return out;
  }

  get bytes(): Uint8Array {
    return this.u8.subarray(0, this.n * WIDE);
  }

  /** Starts over, with the memory it has. */
  clear(): void {
    this.n = 0;
    this.min.setAll(1e9);
    this.max.setAll(-1e9);
    if (this.idx) this.idx.length = 0;
  }
}

/** Everything about a face that is the same for all its points. */
export interface FaceSkin {
  b: MapBox;
  f: Face;
  vis: string;
  w: number;
  h: number;
  /** Texture repeats per metre. */
  scale: number;
  tint: { r: number; g: number; b: number } | null;
  /** Brightness at the foot (maps without a light picture). */
  low: number;
  /** Height of the lower edge above the floor in front. */
  foot: number;
  /** Free edges and seed, see WL_SURF in worldLight.ts. */
  meta: number;
  slot: FaceSlot | null;
  /** A wall whose upright edges are free only beside its openings: the same face in rows. */
  rows?: { t0: number; t1: number; meta: number }[];
}

export const NORMAL: Record<Face, [number, number, number]> = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
/**
 * How far a face reaches past an edge that goes on into another part. Boxes of one wall rarely have
 * their corners in the same places, and where a long edge meets two short ones single pixels stay
 * open: without this the light behind the wall sparkles through its seams.
 */
const LAP = 0.0012;
/**
 * Faces do not reach over an edge across which they are this narrow (m). Such faces are the reveals
 * of doors and windows; where a lintel covers them they would stick out of the front of the wall and
 * draw a light line up the masonry. What they meet is broad and closes the seam from its side.
 */
export const SLIM = 0.45;
const half = (m: number): number => Math.max(-32768, Math.min(32767, Math.round(m * 200)));

/**
 * Adds the point (x, y, z) of a face. Bent parts lie elsewhere (`at`) and look another way (`n`)
 * than the place on the wall they were torn from.
 */
export function skinVertex(c: Chunk, k: FaceSkin, L: LightLayout | null, x: number, y: number, z: number, shade = 1, at?: readonly number[], n: readonly number[] = NORMAL[k.f]): void {
  const { b, f, w, h, scale, tint, slot } = k;
  const up = f === '+y' || f === '-y', sx = f === '+x' || f === '-x';
  const a = sx ? z - b.min.z : x - b.min.x, t = up ? z - b.min.z : y - b.min.y;
  const s = shade * (up ? k.low : k.low + (1 - k.low) * Math.min(1, Math.max(0, t / h)));
  c.corner(at ? at[0]! : x, at ? at[1]! : y, at ? at[2]! : z, n[0]!, n[1]!, n[2]!, (sx ? z : x) * scale, (up ? z : y) * scale, tint ? s * tint.r : s, tint ? s * tint.g : s, tint ? s * tint.b : s);
  c.wear(a, w - a, t, h - t, k.foot + (up ? 0 : t), k.meta);
  if (L && slot) c.light((slot.x + (Math.min(w, Math.max(0, a)) / w) * slot.pw) / L.width, (slot.y + (Math.min(h, Math.max(0, t)) / h) * slot.ph) / L.height);
}

/** A whole face of a box, or a rectangle of it: from (s0, t0) to (s1, t1), in metres from its low corner. */
export function pushFace(c: Chunk, k: FaceSkin, L: LightLayout | null, s0 = 0, t0 = 0, s1 = k.w, t1 = k.h): void {
  if (k.rows && s0 === 0 && s1 === k.w) {
    for (const r of k.rows) {
      const a = Math.max(t0, r.t0), z = Math.min(t1, r.t1);
      if (z - a > 1e-4) pushFace(c, { ...k, rows: undefined, meta: r.meta }, L, s0, a > t0 ? a - LAP : a, s1, z);
    }
    return;
  }
  const { b, f } = k, free = Math.floor(k.meta / 1000);
  if (k.w > SLIM) {
    if (s0 === 0 && !(free & 1)) s0 = -LAP;
    if (s1 === k.w && !(free & 2)) s1 += LAP;
  }
  if (k.h > SLIM) {
    if (t0 === 0 && !(free & 4)) t0 = -LAP;
    if (t1 === k.h && !(free & 8)) t1 += LAP;
  }
  // corners (s, t): low-low, low-high, high-high, high-low; the other way round where the outward
  // side would not be the front under Babylon's left-handed default
  const turn = f === '+x' || f === '+y' || f === '-z';
  for (let n = 0; n < 4; n++) {
    const i = turn ? (4 - n) & 3 : n, s = i > 1 ? s1 : s0, t = i === 1 || i === 2 ? t1 : t0;
    switch (f) {
      case '+x': skinVertex(c, k, L, b.max.x, b.min.y + t, b.min.z + s); break;
      case '-x': skinVertex(c, k, L, b.min.x, b.min.y + t, b.min.z + s); break;
      case '+y': skinVertex(c, k, L, b.min.x + s, b.max.y, b.min.z + t); break;
      case '-y': skinVertex(c, k, L, b.min.x + s, b.min.y, b.min.z + t); break;
      case '+z': skinVertex(c, k, L, b.min.x + s, b.min.y + t, b.max.z); break;
      default: skinVertex(c, k, L, b.min.x + s, b.min.y + t, b.min.z);
    }
  }
  c.quad();
}

/**
 * A model in the place of boxes, a rock for instance: `at` and `n` are its triangles in the map's coordinates. Each belongs
 * to the face of a box it lies closest to and has that face's place in the light picture.
 */
export function pushModel(c: Chunk, faces: readonly FaceSkin[], L: LightLayout | null, at: ArrayLike<number>, n: ArrayLike<number>): void {
  const mid = [0, 0, 0], out = [0, 0, 0];
  for (let i = 0; i < at.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      mid[k] = (at[i + k]! + at[i + 3 + k]! + at[i + 6 + k]!) / 3;
      out[k] = (n[i + k]! + n[i + 3 + k]! + n[i + 6 + k]!) / 3;
    }
    let best: FaceSkin | null = null, least = 1e9;
    for (const f of faces) {
      const N = NORMAL[f.f], turned = 1 - (N[0] * out[0]! + N[1] * out[1]! + N[2] * out[2]!);
      if (turned >= least || turned > 1.2) continue;
      const { min, max } = f.b, a = N[0] ? 0 : N[1] ? 1 : 2, lo = [min.x, min.y, min.z], hi = [max.x, max.y, max.z];
      lo[a] = hi[a] = N[a]! > 0 ? hi[a]! : lo[a]!;
      let d = 0;
      for (let k = 0; k < 3; k++) d += Math.max(0, lo[k]! - mid[k]!, mid[k]! - hi[k]!) ** 2;
      const v = Math.sqrt(d) * 2 + turned;
      if (v < least) (least = v), (best = f);
    }
    if (!best) continue;
    for (let k = i; k < i + 9; k += 3) skinVertex(c, best, L, at[k]!, at[k + 1]!, at[k + 2]!, 1, undefined, [n[k]!, n[k + 1]!, n[k + 2]!]);
    c.idx!.push(c.n - 3, c.n - 2, c.n - 1);
  }
}

/** `skin` false: a plain surface without dirt, wear and light picture (the inside of broken things). */
export const layoutFor = (lit: boolean, skin = true): Layout => (skin ? (lit ? SKIN : UNLIT) : PLAIN);

/** A mesh of its own for a chunk. */
export function uploadChunk(m: Mesh, c: Chunk, lit: boolean, skin = true): void {
  dress(m, layoutFor(lit, skin), c.bytes, c.n, c.min, c.max, c.idx);
  m.hasVertexAlpha = false;
}
