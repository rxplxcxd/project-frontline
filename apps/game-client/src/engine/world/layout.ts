/**
 * Where every surface of a map lives in its baked light picture (the lightmap).
 *
 * The same code runs in the game (texture coordinates) and in the exporter for the light bake
 * (tools/light/export.ts), so both agree without storing the layout. No Babylon imports here.
 */
import { CONTAINER_H, CONTAINER_W, type ContainerPlacement, type Face, type MapBox, type MapDef, type RoomDef } from '@frontline/game-core';

export const FACES: Face[] = ['+x', '-x', '+y', '-y', '+z', '-z'];

/** Surface boxes that let light and sight through: they neither block light nor hide faces. */
export const OPEN_VIS = new Set(['glass', 'grate', 'chainlink', 'invisible', 'rail']);

export interface FaceSlot {
  /** Index into map.boxes. */
  box: number;
  face: Face;
  /** Size in metres along the face's own axes (s, t). */
  w: number;
  h: number;
  /** Texel rectangle inside the page (without the gutter). */
  x: number;
  y: number;
  pw: number;
  ph: number;
  /** Free (convex) edges: 1 low s, 2 high s, 4 low t, 8 high t. */
  edges: number;
}

/** One flat piece of a container in its own block of the picture, in texels from the block's corner. */
export interface ContainerPanel {
  key: ContainerFace;
  x: number;
  y: number;
  pw: number;
  ph: number;
}
export type ContainerFace = 'o+x' | 'o-x' | 'o+y' | 'o-y' | 'o+z' | 'o-z' | 'i+x' | 'i-x' | 'i+y' | 'i-y' | 'i+z' | 'i-z';

export interface ContainerBlock {
  pw: number;
  ph: number;
  panels: Map<ContainerFace, ContainerPanel>;
}

export interface LightLayout {
  width: number;
  height: number;
  /** Faces that can be seen, by box index and face; a missing entry is a face nobody can see. */
  faces: Map<number, Map<Face, FaceSlot>>;
  blocks: Map<string, ContainerBlock>;
  /** Corner of each container's block. */
  containers: { x: number; y: number; kind: string }[];
  /** Texels used (without gutters), for the statistics. */
  used: number;
}

/** Texels kept free around every piece so that filtering never reads a neighbour. */
const GUTTER = 2;

/** Point-in-solid tests over the map's visible boxes and containers. */
export class SolidGrid {
  private cells = new Map<number, number[]>();
  private readonly size = 4;
  constructor(readonly boxes: readonly MapBox[], containers: readonly ContainerPlacement[] = []) {
    const add = (i: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const s = this.size;
      for (let x = Math.floor(x0 / s); x <= Math.floor(x1 / s); x++)
        for (let y = Math.floor(y0 / s); y <= Math.floor(y1 / s); y++)
          for (let z = Math.floor(z0 / s); z <= Math.floor(z1 / s); z++) {
            const k = this.key(x, y, z);
            const l = this.cells.get(k);
            if (l) l.push(i);
            else this.cells.set(k, [i]);
          }
    };
    boxes.forEach((b, i) => {
      if (OPEN_VIS.has(b.vis)) return;
      add(i, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
    });
    containers.forEach((c, i) => {
      if (c.kind !== 'closed') return;
      const b = { min: { x: c.x - c.length / 2, y: c.y, z: c.z - CONTAINER_W / 2 }, max: { x: c.x + c.length / 2, y: c.y + CONTAINER_H, z: c.z + CONTAINER_W / 2 } };
      this.extra.push(b);
      add(boxes.length + i, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
    });
    // containers that are not closed keep the numbering
    if (this.extra.length !== containers.length) {
      let k = 0;
      this.extra = containers.map((c) => (c.kind === 'closed' ? this.extra[k++]! : { min: { x: 1, y: 1, z: 1 }, max: { x: 0, y: 0, z: 0 } }));
    }
  }
  private extra: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }[] = [];
  private key(x: number, y: number, z: number): number {
    return (x + 2048) * 4194304 + (z + 2048) * 1024 + (y + 512);
  }
  at(x: number, y: number, z: number, except = -1): boolean {
    return !!this.find(x, y, z, except);
  }
  /** The solid thing at a point. */
  find(x: number, y: number, z: number, except = -1): Pick<MapBox, 'min' | 'max'> | null {
    const s = this.size;
    const l = this.cells.get(this.key(Math.floor(x / s), Math.floor(y / s), Math.floor(z / s)));
    if (!l) return null;
    const n = this.boxes.length;
    for (const i of l) {
      if (i === except) continue;
      const b = i < n ? this.boxes[i]! : this.extra[i - n]!;
      if (x > b.min.x && x < b.max.x && y > b.min.y && y < b.max.y && z > b.min.z && z < b.max.z) return b;
    }
    return null;
  }
}

/** Point on a face: s, t in metres from the low corner, moved `out` metres off the surface. */
export function facePoint(b: MapBox, f: Face, s: number, t: number, out: number): [number, number, number] {
  switch (f) {
    case '+x': return [b.max.x + out, b.min.y + t, b.min.z + s];
    case '-x': return [b.min.x - out, b.min.y + t, b.min.z + s];
    case '+y': return [b.min.x + s, b.max.y + out, b.min.z + t];
    case '-y': return [b.min.x + s, b.min.y - out, b.min.z + t];
    case '+z': return [b.min.x + s, b.min.y + t, b.max.z + out];
    case '-z': return [b.min.x + s, b.min.y + t, b.min.z - out];
  }
}

export function faceSize(b: MapBox, f: Face): [number, number] {
  const x = b.max.x - b.min.x, y = b.max.y - b.min.y, z = b.max.z - b.min.z;
  return f === '+x' || f === '-x' ? [z, y] : f === '+y' || f === '-y' ? [x, z] : [x, y];
}

/** True when a face is inside other solids everywhere, so that nobody can ever see it. */
export function faceHidden(g: SolidGrid, b: MapBox, i: number, f: Face, w: number, h: number): boolean {
  const n = Math.min(24, Math.max(2, Math.ceil(w / 0.8))), m = Math.min(24, Math.max(2, Math.ceil(h / 0.8)));
  const e = Math.min(0.012, w * 0.2, h * 0.2);
  for (let a = 0; a < n; a++)
    for (let c = 0; c < m; c++) {
      const [x, y, z] = facePoint(b, f, e + ((w - 2 * e) * a) / (n - 1), e + ((h - 2 * e) * c) / (m - 1), 0.012);
      if (!g.at(x, y, z, i)) return false;
    }
  return true;
}

/**
 * From where to where a narrow upright face can be seen: the reveal of a door ends under the lintel,
 * that of a window starts on the sill. Drawn on behind them it would lie with its front edge exactly
 * in the front of the wall and shine through as a light line.
 */
export function bareSpan(g: SolidGrid, b: MapBox, i: number, f: Face, w: number, h: number): [number, number] {
  let lo = 0, hi = h;
  const x = f === '+x' || f === '-x';
  const over = (t: number) => {
    const o = g.find(...facePoint(b, f, w / 2, t, 0.012), i);
    return o && (x ? o.min.z < b.min.z + 0.002 && o.max.z > b.max.z - 0.002 : o.min.x < b.min.x + 0.002 && o.max.x > b.max.x - 0.002) ? o : null;
  };
  const top = over(h - 0.03), foot = over(0.03);
  if (top) hi = top.min.y - b.min.y;
  if (foot) lo = foot.max.y - b.min.y;
  return hi - lo > 0.05 && lo >= 0 && hi <= h ? [lo, hi] : [0, h];
}

/**
 * Which edges of a face are free outer edges (paint wears off there and they catch the light).
 * 16 and 32: the first and second one is free only in part, like a wall beside a door.
 */
export function freeEdges(g: SolidGrid, b: MapBox, i: number, f: Face, w: number, h: number, quick = false): number {
  let bits = 0;
  const o = 0.02;
  const probe = (s: (k: number) => [number, number]) => {
    let free = 0;
    for (const k of quick ? [0.5] : [0.12, 0.5, 0.88]) {
      const [a, c] = s(k);
      const p = facePoint(b, f, a, c, -o), q = facePoint(b, f, a, c, o);
      if (!g.at(...p, i) && !g.at(...q, i)) free++;
    }
    part = free > 0 && free < 3;
    return free >= (quick ? 1 : 2);
  };
  let part = false;
  if (probe((k) => [-o, h * k])) bits |= 1;
  if (part && !quick) bits |= 16;
  if (probe((k) => [w + o, h * k])) bits |= 2;
  if (part && !quick) bits |= 32;
  if (probe((k) => [w * k, -o])) bits |= 4;
  if (probe((k) => [w * k, h + o])) bits |= 8;
  return bits;
}

/** From where to where the two upright edges of a wall face are free, in 255ths of its height. */
function freeParts(g: SolidGrid, b: MapBox, i: number, f: Face, w: number, h: number, bits: number): [number, number, number, number] {
  const o = 0.02, n = Math.ceil(h / 0.05), out: [number, number, number, number] = [0, bits & 1 ? 255 : 0, 0, bits & 2 ? 255 : 0];
  for (const side of [0, 1]) {
    if (!(bits & (16 << side))) continue;
    let from = 0, best = 0, at = 0;
    for (let k = 0; k <= n; k++) {
      const t = ((k + 0.5) / n) * h, s = side ? w + o : -o;
      const open = k < n && !g.at(...facePoint(b, f, s, t, -o), i) && !g.at(...facePoint(b, f, s, t, o), i);
      if (!open) {
        if (k - from > best) (best = k - from), (at = from);
        from = k + 1;
      }
    }
    out[side * 2] = Math.round((at / n) * 255);
    out[side * 2 + 1] = Math.round(((at + best) / n) * 255);
  }
  return out;
}

/** Wall thickness of an open container. */
export const CONTAINER_WALL = 0.05;

export const containerKind = (c: ContainerPlacement): string => `${c.length > 8 ? 'c40' : 'c20'}${c.kind === 'tunnel' || c.open ? '_open' : c.kind === 'room' ? '_room' : ''}`;

function containerBlock(kind: string, dens: number): ContainerBlock {
  const L = kind.startsWith('c40') ? 12.19 : 6.06, W = CONTAINER_W, H = CONTAINER_H;
  const t = (m: number, k = 1) => Math.max(2, Math.round(m * dens * k));
  const list: [ContainerFace, number, number][] = [['o+z', t(L), t(H)], ['o-z', t(L), t(H)], ['o+y', t(L), t(W)], ['o-y', t(L, 0.4), t(W, 0.4)], ['o+x', t(W), t(H)], ['o-x', t(W), t(H)]];
  if (kind.includes('_')) list.push(['i+z', t(L), t(H)], ['i-z', t(L), t(H)], ['i+y', t(L), t(W)], ['i-y', t(L), t(W)], ['i+x', t(W), t(H)], ['i-x', t(W), t(H)]);
  // rows: long panels under each other, short ones beside them
  const panels = new Map<ContainerFace, ContainerPanel>();
  let y = 0, pw = 0;
  const long = list.filter((p) => p[1] > t(W) + 2 || p[0] === 'o-y'), short = list.filter((p) => !long.includes(p));
  for (const [key, w, h] of long) {
    panels.set(key, { key, x: 0, y, pw: w, ph: h });
    y += h + GUTTER * 2;
    pw = Math.max(pw, w);
  }
  let sx = pw + GUTTER * 2, sy = 0, sw = 0;
  for (const [key, w, h] of short) {
    if (sy + h > y - GUTTER * 2) (sx += sw + GUTTER * 2), (sy = 0), (sw = 0);
    panels.set(key, { key, x: sx, y: sy, pw: w, ph: h });
    sy += h + GUTTER * 2;
    sw = Math.max(sw, w);
  }
  return { pw: sx + sw, ph: y - GUTTER * 2, panels };
}

export interface LayoutOptions {
  /** Texels per metre on ordinary surfaces. */
  density: number;
  /** The same for surfaces that face into a room (maps with a room list). */
  inner?: number;
  width: number;
}

/**
 * What a face is: 0 nobody can see it, else 1 + free edges * 2 + 32 when it faces into a room + 64
 * when its upright edges are free only in part. For each of those four numbers (freeParts) follow
 * behind the table, in the same order.
 */
export function faceBits(map: MapDef, g = new SolidGrid(map.boxes, map.containers)): Uint8Array {
  const out = new Uint8Array(map.boxes.length * 6), T = map.terrain, parts: number[] = [];
  const rooms = new Map<number, RoomDef[]>(), cell = 8, key = (x: number, z: number) => (Math.floor(x / cell) + 4096) * 8192 + Math.floor(z / cell) + 4096;
  for (const r of map.rooms ?? [])
    for (let x = Math.floor(r.x0 / cell) * cell; x <= r.x1; x += cell)
      for (let z = Math.floor(r.z0 / cell) * cell; z <= r.z1; z += cell) {
        const k = key(x, z), l = rooms.get(k);
        if (l) l.push(r);
        else rooms.set(k, [r]);
      }
  map.boxes.forEach((b, i) => {
    if (b.vis === 'invisible') return;
    FACES.forEach((f, n) => {
      const [w, h] = faceSize(b, f);
      if (w <= 1e-4 || h <= 1e-4 || faceHidden(g, b, i, f, w, h)) return;
      if (T) {
        // below the ground everywhere: nothing to see either
        let over = false;
        for (const a of [0, 0.5, 1]) for (const c of [0, 0.5, 1]) {
          const [x, y, z] = facePoint(b, f, w * a, h * c, 0.02);
          if (y > T.heightAt(x, z) - 0.05) over = true;
        }
        if (!over) return;
      }
      const [x, y, z] = facePoint(b, f, w / 2, h / 2, 0.25);
      const inside = rooms.get(key(x, z))?.some((r) => x > r.x0 - 0.15 && x < r.x1 + 0.15 && z > r.z0 - 0.15 && z < r.z1 + 0.15 && y > r.y - 0.3 && y < r.y + r.h + 0.3);
      const e = freeEdges(g, b, i, f, w, h), part = e > 15 && f[1] !== 'y';
      if (part) parts.push(...freeParts(g, b, i, f, w, h, e));
      out[i * 6 + n] = 1 + (e & 15) * 2 + (inside ? 32 : 0) + (part ? 64 : 0);
    });
  });
  const all = new Uint8Array(out.length + parts.length);
  all.set(out);
  all.set(parts, out.length);
  return all;
}

/** Fingerprint of the boxes a face table was made for. */
export function layoutStamp(map: MapDef): number {
  let h = 2166136261;
  for (const b of map.boxes) for (const v of [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]) h = Math.imul(h ^ (Math.round(v * 100) | 0), 16777619);
  return h >>> 0;
}

/** Skyline packing, tallest first; deterministic for a given map. */
export function lightLayout(map: MapDef, o: LayoutOptions, bits = faceBits(map)): LightLayout {
  const faces = new Map<number, Map<Face, FaceSlot>>();
  type Item = { pw: number; ph: number; put: (x: number, y: number) => void; id: number };
  const items: Item[] = [];
  let used = 0, id = 0;
  map.boxes.forEach((b, i) => {
    if (b.vis === 'invisible') return;
    const mine = new Map<Face, FaceSlot>();
    for (let n = 0; n < 6; n++) {
      const v = bits[i * 6 + n]!;
      if (!v) continue;
      const f = FACES[n]!, [w, h] = faceSize(b, f);
      const base = v & 32 ? (o.inner ?? o.density) : o.density;
      const d = b.far ? 0.5 : OPEN_VIS.has(b.vis) ? base * 0.5 : base;
      const max = o.width - GUTTER * 2;
      const pw = Math.min(max, Math.max(2, Math.ceil(w * d))), ph = Math.min(max, Math.max(2, Math.ceil(h * d)));
      const slot: FaceSlot = { box: i, face: f, w, h, x: 0, y: 0, pw, ph, edges: (v >> 1) & 15 };
      mine.set(f, slot);
      used += pw * ph;
      items.push({ pw, ph, id: id++, put: (x, y) => ((slot.x = x), (slot.y = y)) });
    }
    faces.set(i, mine);
  });
  const blocks = new Map<string, ContainerBlock>();
  const containers = map.containers.map((c) => {
    const kind = containerKind(c);
    let b = blocks.get(kind);
    if (!b) blocks.set(kind, (b = containerBlock(kind, o.density)));
    const at = { x: 0, y: 0, kind };
    used += b.pw * b.ph;
    items.push({ pw: b.pw, ph: b.ph, id: id++, put: (x, y) => ((at.x = x), (at.y = y)) });
    return at;
  });
  items.sort((a, b) => b.ph - a.ph || b.pw - a.pw || a.id - b.id);
  // skyline: each piece goes where its top edge ends up lowest
  let sky: { x: number; w: number; y: number }[] = [{ x: 0, w: o.width, y: 0 }];
  let top = 0;
  for (const it of items) {
    const w = it.pw + GUTTER * 2, h = it.ph + GUTTER * 2;
    let bx = -1, by = 1e9, bw = 1e9;
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i]!.x;
      if (x + w > o.width) break;
      let y = 0, left = w;
      for (let j = i; left > 0; j++) (y = Math.max(y, sky[j]!.y)), (left -= sky[j]!.w);
      if (y < by || (y === by && sky[i]!.w < bw)) (bx = x), (by = y), (bw = sky[i]!.w);
    }
    it.put(bx + GUTTER, by + GUTTER);
    top = Math.max(top, by + h);
    const next: typeof sky = [];
    for (const s of sky) {
      const e = s.x + s.w;
      if (e <= bx || s.x >= bx + w) next.push(s);
      else {
        if (s.x < bx) next.push({ x: s.x, w: bx - s.x, y: s.y });
        if (e > bx + w) next.push({ x: bx + w, w: e - bx - w, y: s.y });
      }
    }
    next.push({ x: bx, w, y: by + h });
    next.sort((a, b) => a.x - b.x);
    sky = [];
    for (const s of next) {
      const l = sky[sky.length - 1];
      if (l && l.y === s.y) l.w += s.w;
      else sky.push(s);
    }
  }
  return { width: o.width, height: top, faces, blocks, containers, used };
}

/** Fingerprint of a layout: a light picture baked for another one puts every shade in the wrong place. */
export function layoutKey(L: LightLayout): number {
  let h = 2166136261;
  const add = (v: number) => void (h = Math.imul(h ^ v, 16777619));
  add(L.width), add(L.height);
  for (const m of L.faces.values()) for (const s of m.values()) add(s.x), add(s.y), add(s.pw), add(s.ph);
  for (const c of L.containers) add(c.x), add(c.y);
  return h >>> 0;
}

/** Bake settings per map; the picture's height follows from the layout. */
export const LIGHT_MAPS: Record<string, LayoutOptions> = {
  blackwater: { density: 8, width: 2048 },
  dead_freight: { density: 8, width: 2048 },
  deepwater: { density: 8, width: 2048 },
  high_stakes: { density: 8, width: 2048 },
  sunfall: { density: 8, width: 2048 },
  cold_storage: { density: 8, width: 2048 },
  last_train: { density: 8, width: 2048 },
  final_cut: { density: 8, width: 2048 },
  paper_wings: { density: 7, width: 2048 },
  skyhook: { density: 8, width: 2048 },
  // the island has two square kilometres of town: rooms get the texels, facades few
  meridian_island: { density: 1, inner: 2.5, width: 3072 },
};

/** Light picture of the ground of a terrain map: texels across, the depth follows. */
export const GROUND_LIGHT = 2048;
export const groundSize = (t: { nx: number; nz: number }): [number, number] => [GROUND_LIGHT, Math.round((GROUND_LIGHT * (t.nz - 1)) / (t.nx - 1))];

/** Light probes of one room, a layer near the floor and one at head height. */
export interface RoomGrid {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  /** Spacing across and between the layers. */
  dx: number;
  dz: number;
  dy: number;
  /** First probe in the list; order x, z, layer. */
  first: number;
}

export function roomGrids(map: MapDef): { grids: RoomGrid[]; count: number } {
  let first = 0;
  const grids = (map.rooms ?? []).map((r) => {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, s = w * d > 200 ? 4 : 1.8;
    const nx = Math.max(2, Math.round((w - 0.6) / s) + 1), nz = Math.max(2, Math.round((d - 0.6) / s) + 1);
    const g = { x: r.x0 + 0.3, y: r.y + 0.45, z: r.z0 + 0.3, nx, nz, dx: (w - 0.6) / (nx - 1), dz: (d - 0.6) / (nz - 1), dy: Math.min(1.5, r.h - 0.8), first };
    first += nx * nz * 2;
    return g;
  });
  return { grids, count: first };
}

/** Regular grid of light probes over a map: what characters, weapons and furniture are lit by. */
export interface ProbeGrid {
  x: number;
  y: number;
  z: number;
  /** Spacing across and up. */
  cell: number;
  cellY: number;
  nx: number;
  ny: number;
  nz: number;
}

export function probeGrid(map: MapDef): ProbeGrid {
  const b = map.bounds, cell = 2, cellY = 1.6;
  const top = Math.min(b.max.y, 18), low = Math.max(b.min.y, map.waterY + 0.2);
  return {
    x: b.min.x + 0.55, y: low + 0.5, z: b.min.z + 0.55, cell, cellY,
    nx: Math.ceil((b.max.x - b.min.x) / cell), ny: Math.max(2, Math.ceil((top - low) / cellY)), nz: Math.ceil((b.max.z - b.min.z) / cell),
  };
}
