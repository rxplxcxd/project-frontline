/**
 * Vertex data of box-shaped map parts: how a point on a face gets its texture coordinates, its
 * place in the light picture, its dirt and wear. Whole boxes (mapRenderer.ts) and what is left of
 * broken ones (wreck/) go through the same code, so a wall looks the same before and after.
 */
import { Vector3, VertexBuffer, type Mesh, type Scene } from '../babylon';
import type { Face, MapBox } from '@frontline/game-core';
import type { FaceSlot, LightLayout } from './layout';

export interface Chunk {
  key: string;
  vis: string;
  pos: number[];
  nrm: number[];
  uv: number[];
  col: number[];
  /** Place in the light picture. */
  lm: number[];
  /** Distances to the face's four edges in half centimetres; height above the floor, edge bits and seed. */
  edge: number[];
  face: number[];
  idx: number[];
  min: Vector3;
  max: Vector3;
}

export const newChunk = (key: string, vis: string): Chunk => ({ key, vis, pos: [], nrm: [], uv: [], col: [], lm: [], edge: [], face: [], idx: [], min: new Vector3(1e9, 1e9, 1e9), max: new Vector3(-1e9, -1e9, -1e9) });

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
  if (at) c.pos.push(at[0]!, at[1]!, at[2]!);
  else c.pos.push(x, y, z);
  c.nrm.push(n[0]!, n[1]!, n[2]!);
  if (up) c.uv.push(x * scale, z * scale);
  else c.uv.push((sx ? z : x) * scale, y * scale);
  const s = shade * (up ? k.low : k.low + (1 - k.low) * Math.min(1, Math.max(0, t / h)));
  if (tint) c.col.push(s * tint.r, s * tint.g, s * tint.b);
  else c.col.push(s, s, s);
  c.edge.push(half(a), half(w - a), half(t), half(h - t));
  c.face.push(half(k.foot + (up ? 0 : t)), k.meta);
  if (L) c.lm.push(slot ? (slot.x + (Math.min(w, Math.max(0, a)) / w) * slot.pw) / L.width : 0, slot ? (slot.y + (Math.min(h, Math.max(0, t)) / h) * slot.ph) / L.height : 0);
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
  const { b, f } = k, base = c.pos.length / 3, free = Math.floor(k.meta / 1000);
  if (k.w > SLIM) {
    if (s0 === 0 && !(free & 1)) s0 = -LAP;
    if (s1 === k.w && !(free & 2)) s1 += LAP;
  }
  if (k.h > SLIM) {
    if (t0 === 0 && !(free & 4)) t0 = -LAP;
    if (t1 === k.h && !(free & 8)) t1 += LAP;
  }
  c.min.minimizeInPlaceFromFloats(b.min.x, b.min.y, b.min.z);
  c.max.maximizeInPlaceFromFloats(b.max.x, b.max.y, b.max.z);
  // corners (s, t): low-low, low-high, high-high, high-low
  for (let i = 0; i < 4; i++) {
    const s = i > 1 ? s1 : s0, t = i === 1 || i === 2 ? t1 : t0;
    switch (f) {
      case '+x': skinVertex(c, k, L, b.max.x, b.min.y + t, b.min.z + s); break;
      case '-x': skinVertex(c, k, L, b.min.x, b.min.y + t, b.min.z + s); break;
      case '+y': skinVertex(c, k, L, b.min.x + s, b.max.y, b.min.z + t); break;
      case '-y': skinVertex(c, k, L, b.min.x + s, b.min.y, b.min.z + t); break;
      case '+z': skinVertex(c, k, L, b.min.x + s, b.min.y + t, b.max.z); break;
      default: skinVertex(c, k, L, b.min.x + s, b.min.y + t, b.min.z);
    }
  }
  // winding that makes the outward side the front face under Babylon's left-handed default
  if (f === '+z' || f === '-x' || f === '-y') c.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else c.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

/**
 * Packed vertex data: 36 bytes a corner (44 with a place in the light picture). `skin` false: a
 * plain surface without dirt, wear and light picture (the inside of broken things).
 */
export function uploadChunk(scene: Scene, m: Mesh, c: Chunk, lit: boolean, skin = true, updatable = false): Float32Array {
  const e = scene.getEngine(), n = c.pos.length / 3;
  const nrm = new Int8Array(n * 4), col = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      nrm[i * 4 + k] = c.nrm[i * 3 + k]! * 127;
      col[i * 4 + k] = Math.min(255, Math.round(c.col[i * 3 + k]! * 255));
    }
    col[i * 4 + 3] = 255;
  }
  const pos = new Float32Array(c.pos);
  m.setVerticesData(VertexBuffer.PositionKind, pos, updatable, 3);
  m.setVerticesBuffer(new VertexBuffer(e, nrm, VertexBuffer.NormalKind, { size: 3, stride: 4, type: VertexBuffer.BYTE, normalized: true, useBytes: true }));
  m.setVerticesData(VertexBuffer.UVKind, new Float32Array(c.uv), false, 2);
  m.setVerticesBuffer(new VertexBuffer(e, col, VertexBuffer.ColorKind, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
  if (skin) {
    m.setVerticesBuffer(new VertexBuffer(e, new Int16Array(c.edge), 'edge', { size: 4, stride: 8, type: VertexBuffer.SHORT, normalized: false, useBytes: true }));
    m.setVerticesBuffer(new VertexBuffer(e, new Int16Array(c.face), 'face', { size: 2, stride: 4, type: VertexBuffer.SHORT, normalized: false, useBytes: true }));
    if (lit) m.setVerticesBuffer(new VertexBuffer(e, new Float32Array(c.lm), 'lmuv', { size: 2 }));
  }
  m.setIndices(n > 65535 ? new Uint32Array(c.idx) : new Uint16Array(c.idx), n, false);
  m.hasVertexAlpha = false;
  return pos;
}
