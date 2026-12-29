/**
 * A navigation grid as a file. The island's takes seconds and a lot of memory to work out, which a
 * phone does not have to spare while it builds the same map for the eyes: it ships with the game
 * (tools/nav/build.ts). The file knows which map it was made for; for any other the grid is built.
 *
 * Values that change little from node to node are kept as differences and split into planes of
 * bytes: what the packing (gzip) then sees is mostly zeros.
 */
import type { MapDef } from './maps/types.js';
import type { NavData } from './nav.js';

/** Raise with every change of how nav.ts builds a grid. */
export const NAV_VERSION = 1;
const MAGIC = 0x4e564731;
/** Heights and places are kept to a millimetre, heights never lower than they are. */
const FINE = 1024;

/** Fingerprint of everything a grid depends on. */
export function navStamp(map: MapDef): number {
  let h = 2166136261 ^ NAV_VERSION;
  const add = (v: number) => (h = Math.imul(h ^ (Math.round(v * 100) | 0), 16777619));
  const { bounds: b, terrain: t } = map;
  for (const v of [map.navCell ?? 1, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]) add(v);
  for (const x of map.boxes) for (const v of [x.min.x, x.min.y, x.min.z, x.max.x, x.max.y, x.max.z, x.flags]) add(v);
  for (const s of map.stairs ?? []) for (const v of Object.values(s)) if (typeof v === 'number') add(v);
  for (const d of map.doors ?? []) add(d.a.x), add(d.a.y), add(d.a.z), add(d.b.x), add(d.b.y), add(d.b.z);
  for (const v of map.low ?? []) for (const n of [v.min.x, v.min.y, v.min.z, v.max.x, v.max.y, v.max.z]) add(n);
  for (const v of map.volumes ?? []) for (const n of [v.min.x, v.min.y, v.min.z, v.max.x, v.max.y, v.max.z]) add(n);
  if (t) {
    for (const v of t.h) h = Math.imul(h ^ (Math.round(v * 20) | 0), 16777619);
    if (t.w) for (const v of t.w) h = Math.imul(h ^ (Math.round(v * 20) | 0), 16777619);
  }
  return h >>> 0;
}

const HEAD = 9;

export function packNav(d: NavData, stamp: number): Uint8Array {
  const n = d.adjStart.length - 1, columns = d.colStart.length - 1, chunks: Uint8Array[] = [];
  const planes = (count: number, bytes: number, at: (i: number) => number) => {
    const out = new Uint8Array(count * bytes);
    let was = 0;
    for (let i = 0; i < count; i++) {
      const v = at(i), z = v - was;
      was = v;
      // the sign goes to the lowest bit
      let u = z < 0 ? -z * 2 - 1 : z * 2;
      for (let k = 0; k < bytes; k++, u = Math.floor(u / 256)) out[k * count + i] = u % 256;
      if (u) throw new Error('number too large for its place in the file');
    }
    chunks.push(out);
  };
  planes(columns, 2, (i) => d.colStart[i + 1]! - d.colStart[i]!);
  planes(d.gridCount, 2, (i) => d.nodeIz[i]!);
  planes(n, 3, (i) => Math.ceil(d.py[i]! * FINE - 1e-3));
  planes(n - d.gridCount, 3, (i) => Math.round(d.px[d.gridCount + i]! * FINE));
  planes(n - d.gridCount, 3, (i) => Math.round(d.pz[d.gridCount + i]! * FINE));
  planes(d.coarse.length, 1, (i) => (d.coarse[i]! < 0 ? 0 : 1));
  planes(n, 1, (i) => d.adjStart[i + 1]! - d.adjStart[i]!);
  const links = new Uint8Array(d.links.length * 2);
  d.links.forEach((v, i) => ((links[i] = v & 255), (links[d.links.length + i] = (v >> 8) & 255)));
  chunks.push(links);
  const head = new Uint32Array([MAGIC, stamp, n, d.gridCount, columns, d.cnx, d.cnz, d.links.length, d.coarse.length]);
  const out = new Uint8Array(HEAD * 4 + chunks.reduce((a, c) => a + c.length, 0));
  out.set(new Uint8Array(head.buffer));
  let at = HEAD * 4;
  for (const c of chunks) out.set(c, at), (at += c.length);
  return out;
}

/** Null when the file belongs to another version of the map. */
export function unpackNav(file: Uint8Array, map: MapDef, stamp = navStamp(map)): NavData | null {
  const head = new Uint32Array(file.slice(0, HEAD * 4).buffer), [magic, made, n, gridCount, columns, cnx, cnz, slots, cells] = head as unknown as [number, number, number, number, number, number, number, number, number];
  if (magic !== MAGIC || made !== stamp) return null;
  let at = HEAD * 4;
  const planes = (count: number, bytes: number, put: (i: number, v: number) => void) => {
    let was = 0;
    for (let i = 0; i < count; i++) {
      let u = 0;
      for (let k = bytes - 1; k >= 0; k--) u = u * 256 + file[at + k * count + i]!;
      put(i, (was += u % 2 ? -(u + 1) / 2 : u / 2));
    }
    at += count * bytes;
  };
  const cell = map.navCell ?? 1, { x: x0, z: z0 } = map.bounds.min;
  const d: NavData = {
    px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n), nodeIz: new Int16Array(gridCount), adjStart: new Int32Array(n + 1), links: new Int16Array(slots),
    colStart: new Int32Array(columns + 1), coarse: new Int32Array(cells), gridCount, cnx, cnz,
  };
  planes(columns, 2, (i, v) => (d.colStart[i + 1] = d.colStart[i]! + v));
  let ix = 0;
  planes(gridCount, 2, (i, v) => {
    while (i >= d.colStart[ix + 1]!) ix++;
    d.nodeIz[i] = v;
    d.px[i] = x0 + (ix + 0.5) * cell;
    d.pz[i] = z0 + (v + 0.5) * cell;
  });
  planes(n, 3, (i, v) => (d.py[i] = v / FINE));
  planes(n - gridCount, 3, (i, v) => (d.px[gridCount + i] = v / FINE));
  planes(n - gridCount, 3, (i, v) => (d.pz[gridCount + i] = v / FINE));
  let next = gridCount;
  planes(cells, 1, (i, v) => (d.coarse[i] = v ? next++ : -1));
  planes(n, 1, (i, v) => (d.adjStart[i + 1] = d.adjStart[i]! + v));
  for (let i = 0; i < slots; i++) d.links[i] = file[at + i]! | (file[at + slots + i]! << 8);
  return d;
}
