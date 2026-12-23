import { blockBytes, halves, squeeze, type Family, type Kind } from './blocks';

/** One picture to load, shrink and squeeze. */
export interface Job {
  id: number;
  /** Where the file lies (whole address), the file itself, or pixels painted by code. */
  src: string | Blob | { px: Uint8Array; w: number; h: number };
  kind: Kind;
  family: Family;
  /** First row at the bottom, as the engine counts them in pictures of its own. */
  flip: boolean;
  /** Longest side worth keeping. */
  max: number;
  /** Without the smaller sizes, and every texel stays where it is: what is missing to whole blocks repeats the edge. */
  exact: boolean;
}

export interface Answer {
  id: number;
  data?: Uint8Array;
  error?: string;
  /** The file did not arrive (core/files.ts, FileLost); `final`: there is none. */
  lost?: { final: boolean };
}

/**
 * Four numbers in front of the blocks: this one, the format for the graphics card, both sides, and how many sizes there
 * are (with the columns and rows that were added to whole blocks).
 */
export const MARK = 0x34344c46;
export const HEAD = 16;
export interface Header {
  format: number;
  w: number;
  h: number;
  levels: number;
  /** Which part of the picture is the picture, across and up. */
  fit: [number, number];
}
export function headOf(d: ArrayBufferView): Header {
  const v = new Uint32Array(d.buffer, d.byteOffset, 4), w = v[2]! & 0xffff, h = v[2]! >>> 16, n = v[3]!;
  return { format: v[1]!, w, h, levels: n & 255, fit: [1 - ((n >> 8) & 15) / w, 1 - ((n >> 12) & 15) / h] };
}
/** Formats as the graphics card calls them: ASTC 4x4, BC7, BC5. */
const FORMAT = (family: Family, kind: Kind): number => (family === 'astc' ? 0x93b0 : kind === 'normal' ? 0x8dbd : 0x8e8c);

/** Gives a buffer's memory back at once: left to the clean-up, a hundred used pictures pile up first. */
export function free(b: ArrayBufferLike): void {
  const buf = b as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer };
  if (buf.transfer) buf.transfer(0);
  else {
    const c = new MessageChannel();
    c.port1.postMessage(0, [buf]);
    c.port1.close();
    c.port2.close();
  }
}

function blank(bytes: number, w: number, h: number, more: number, kind: Kind, family: Family): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array((HEAD + bytes) / 4);
  words[0] = MARK;
  words[1] = FORMAT(family, kind);
  words[2] = w | (h << 16);
  words[3] = more;
  return words;
}

export function pack(px: Uint8Array, w: number, h: number, kind: Kind, family: Family): Uint8Array {
  const levels = halves(px, w, h, kind);
  let n = 0;
  for (const l of levels) n += blockBytes(l.w, l.h);
  const words = blank(n, w, h, levels.length, kind, family);
  n = HEAD / 4;
  for (const l of levels) {
    squeeze(l, kind, family, words, n);
    n += blockBytes(l.w, l.h) / 4;
  }
  return new Uint8Array(words.buffer);
}

/** Rows worked on at once: large pictures are never unpacked as a whole a second time. */
const STRIP = 128;
/** Squeezes a picture of any size as it is. `read(y, rows)` gives rows of the picture, `w` rounded up to whole blocks. */
export function packExact(w0: number, h0: number, read: (y: number, rows: number, w: number) => Uint8Array, kind: Kind, family: Family): Uint8Array {
  const w = (w0 + 3) & ~3, h = (h0 + 3) & ~3, words = blank(blockBytes(w, h), w, h, 1 | ((w - w0) << 8) | ((h - h0) << 12), kind, family);
  for (let y = 0, n = HEAD / 4; y < h0; y += STRIP) {
    const rows = Math.min(STRIP, h0 - y), px = read(y, rows, w);
    if (w > w0) for (let r = 0; r < rows; r++) for (let x = w0; x < w; x++) for (let c = 0; c < 4; c++) px[(r * w + x) * 4 + c] = px[(r * w + w0 - 1) * 4 + c]!;
    // a last row that is not a whole block repeats itself (blocks.ts, read)
    squeeze({ w, h: rows, px }, kind, family, words, n);
    n += blockBytes(w, rows) / 4;
  }
  return new Uint8Array(words.buffer);
}
