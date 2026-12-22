/**
 * Where every surface of a map lives in its baked light picture (the lightmap).
 *
 * The same code runs in the game (texture coordinates) and in the exporter for the light bake
 * (tools/light/export.ts), so both agree without storing the layout. No Babylon imports here.
 */
import { CONTAINER_H, CONTAINER_W, type ContainerPlacement, type Face, type MapBox, type MapDef } from '@frontline/game-core';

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
    const s = this.size;
    const l = this.cells.get(this.key(Math.floor(x / s), Math.floor(y / s), Math.floor(z / s)));
    if (!l) return false;
    const n = this.boxes.length;
    for (const i of l) {
      if (i === except) continue;
      const b = i < n ? this.boxes[i]! : this.extra[i - n]!;
      if (x > b.min.x && x < b.max.x && y > b.min.y && y < b.max.y && z > b.min.z && z < b.max.z) return true;
    }
    return false;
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

/** Which edges of a face are free outer edges (paint wears off there and they catch the light). */
export function freeEdges(g: SolidGrid, b: MapBox, i: number, f: Face, w: number, h: number): number {
  let bits = 0;
  const o = 0.02;
  const probe = (s: (k: number) => [number, number]) => {
    let free = 0;
    for (const k of [0.12, 0.5, 0.88]) {
      const [a, c] = s(k);
      const p = facePoint(b, f, a, c, -o), q = facePoint(b, f, a, c, o);
      if (!g.at(...p, i) && !g.at(...q, i)) free++;
    }
    return free >= 2;
  };
  if (probe((k) => [-o, h * k])) bits |= 1;
  if (probe((k) => [w + o, h * k])) bits |= 2;
  if (probe((k) => [w * k, -o])) bits |= 4;
  if (probe((k) => [w * k, h + o])) bits |= 8;
  return bits;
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
  width: number;
}

/** Skyline packing, tallest first; deterministic for a given map. */
export function lightLayout(map: MapDef, o: LayoutOptions): LightLayout {
  const g = new SolidGrid(map.boxes, map.containers);
  const faces = new Map<number, Map<Face, FaceSlot>>();
  type Item = { pw: number; ph: number; put: (x: number, y: number) => void; id: number };
  const items: Item[] = [];
  let used = 0, id = 0;
  map.boxes.forEach((b, i) => {
    if (b.vis === 'invisible') return;
    const mine = new Map<Face, FaceSlot>();
    for (const f of FACES) {
      const [w, h] = faceSize(b, f);
      if (w <= 1e-4 || h <= 1e-4 || faceHidden(g, b, i, f, w, h)) continue;
      const d = b.far ? 0.5 : OPEN_VIS.has(b.vis) ? o.density * 0.5 : o.density;
      const max = o.width - GUTTER * 2;
      const pw = Math.min(max, Math.max(2, Math.ceil(w * d))), ph = Math.min(max, Math.max(2, Math.ceil(h * d)));
      const slot: FaceSlot = { box: i, face: f, w, h, x: 0, y: 0, pw, ph, edges: freeEdges(g, b, i, f, w, h) };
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

/** Bake settings per map; the picture's height follows from the layout. */
export const LIGHT_MAPS: Record<string, LayoutOptions> = {
  blackwater: { density: 8, width: 2048 },
  dead_freight: { density: 8, width: 2048 },
};
