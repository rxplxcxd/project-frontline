/** Occupancy of a room or a yard: what stands where, and whether people still get through. */
import type { Box, MapBox, RoomDef } from '../../packages/game-core/src/index.js';
import type { Item } from './catalog.js';

export interface Aabb { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export interface Placed {
  it: Item;
  v: number;
  x: number;
  y: number;
  z: number;
  /** Yaw in degrees; 0 faces +z. */
  rot: number;
  /** 0 upright, 1 rolled 90° onto its side (long axis z), 2 the same with the long axis x. */
  lay: 0 | 1 | 2;
  /** Blocks movement and bullets with its own collision boxes. */
  solid: boolean;
  room: number;
  box: Aabb;
}

const rad = Math.PI / 180;

/** Size of a model after lying down and turning, as an axis-aligned box around (0, 0, 0). */
export function extent(it: Item, v: number, rot: number, lay: 0 | 1 | 2 = 0): { w: number; h: number; d: number } {
  let [w, h, d] = it.v[v]!.d;
  if (lay === 1) [w, h] = [h, w];
  if (lay === 2) [h, d] = [d, h];
  const c = Math.abs(Math.cos(rot * rad)), s = Math.abs(Math.sin(rot * rad));
  return { w: w * c + d * s, h, d: w * s + d * c };
}

/** A box of a model (its own coordinates) in the world, for turns by quarter circles. */
export function turned(b: readonly number[], x: number, y: number, z: number, rot: number): Aabb {
  const q = ((Math.round(rot / 90) % 4) + 4) % 4;
  const [ax, ay, az, bx, by, bz] = b as [number, number, number, number, number, number];
  const p = (px: number, pz: number): [number, number] => (q === 0 ? [px, pz] : q === 1 ? [pz, -px] : q === 2 ? [-px, -pz] : [-pz, px]);
  const [x0, z0] = p(ax, az), [x1, z1] = p(bx, bz);
  return { x0: x + Math.min(x0, x1), y0: y + ay, z0: z + Math.min(z0, z1), x1: x + Math.max(x0, x1), y1: y + by, z1: z + Math.max(z0, z1) };
}

export const hits = (a: Aabb, b: Aabb, gap = 0): boolean => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 + gap && a.z1 > b.z0 - gap;

/** Half of a player's width plus a little. */
const BODY = 0.36;

export interface Wall {
  side: '-x' | '+x' | '-z' | '+z';
  /** Yaw of something with its back to this wall. */
  rot: number;
  /** Along the wall. */
  a0: number;
  a1: number;
  /** The wall's line. */
  c: number;
  doors: { a: number; b: number }[];
  windows: { a: number; b: number }[];
}

/** Where a flight of stairs is stepped on or off. */
export interface Landing {
  x: number;
  y: number;
  z: number;
}

export class Space {
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  /** 1 = wall or map geometry, 2 = furniture. */
  readonly solid: Uint8Array;
  /** Kept free of solid things: doorways, loot. */
  readonly keep: Uint8Array;
  /** How many solid cells are within a body's reach of each cell. */
  private near: Uint16Array;
  private disk: [number, number][] = [];
  readonly placed: Placed[] = [];
  readonly walls: Wall[] = [];
  /** Points that must stay connected (cell indices). */
  private goals: number[] = [];
  private navOk: string | null = null;

  constructor(readonly room: RoomDef, readonly index: number, private boxes: readonly Box[], loot: readonly { x: number; y: number; z: number }[], stairs: readonly Landing[] = []) {
    const w = room.x1 - room.x0, d = room.z1 - room.z0;
    this.cell = w * d > 380 ? 0.2 : 0.1;
    this.nx = Math.max(1, Math.round(w / this.cell));
    this.nz = Math.max(1, Math.round(d / this.cell));
    const n = this.nx * this.nz;
    this.solid = new Uint8Array(n);
    this.keep = new Uint8Array(n);
    this.near = new Uint16Array(n);
    const r = Math.ceil(BODY / this.cell);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.hypot(i, j) * this.cell <= BODY) this.disk.push([i, j]);
    for (const b of boxes) {
      if (b.max.y < room.y + 0.12 || b.min.y > room.y + 1.85) continue;
      this.mark(b.min.x, b.min.z, b.max.x, b.max.z, 1);
    }
    this.scanWalls();
    // nobody stands closer to a wall than their own half width
    for (const wl of this.walls) {
      let a = wl.a0;
      for (const o of [...wl.doors, { a: wl.a1, b: wl.a1 }]) {
        if (o.a > a) {
          const s = this.strip(wl, a, o.a, 0, BODY - 0.02);
          const [i0, j0, i1, j1] = this.range(s.x0, s.z0, s.x1, s.z1);
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.near[j * this.nx + i]!++;
        }
        a = Math.max(a, o.b);
      }
    }
    for (const wl of this.walls)
      for (const o of wl.doors) {
        const deep = Math.min(1.0, (wl.side.endsWith('x') ? w : d) * 0.4);
        const R = this.strip(wl, o.a - 0.1, o.b + 0.1, 0, deep);
        this.fill(this.keep, R, 1);
        const G = this.strip(wl, (o.a + o.b) / 2, (o.a + o.b) / 2, 0.42, 0.42);
        this.goals.push(this.at(G.x0, G.z0));
      }
    for (const l of loot) {
      if (l.x < room.x0 || l.x > room.x1 || l.z < room.z0 || l.z > room.z1 || Math.abs(l.y - room.y) > 0.5) continue;
      this.fill(this.keep, { x0: l.x - 0.45, z0: l.z - 0.45, x1: l.x + 0.45, z1: l.z + 0.45 }, 1);
      this.goals.push(this.at(l.x, l.z));
    }
    // room to step on and off every flight
    for (const s of stairs) {
      if (s.x < room.x0 || s.x > room.x1 || s.z < room.z0 || s.z > room.z1 || Math.abs(s.y - room.y) > 0.5) continue;
      this.fill(this.keep, { x0: s.x - 0.75, z0: s.z - 0.75, x1: s.x + 0.75, z1: s.z + 0.75 }, 1);
      this.goals.push(this.at(s.x, s.z));
    }
    this.goals = this.goals.filter((g) => !this.near[g]);
  }

  private at(x: number, z: number): number {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.room.x0) / this.cell))), j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.room.z0) / this.cell)));
    return j * this.nx + i;
  }

  private range(x0: number, z0: number, x1: number, z1: number): [number, number, number, number] {
    const e = 1e-4;
    return [Math.max(0, Math.floor((x0 - this.room.x0) / this.cell + e)), Math.max(0, Math.floor((z0 - this.room.z0) / this.cell + e)), Math.min(this.nx - 1, Math.ceil((x1 - this.room.x0) / this.cell - e) - 1), Math.min(this.nz - 1, Math.ceil((z1 - this.room.z0) / this.cell - e) - 1)];
  }

  private fill(m: Uint8Array, r: { x0: number; z0: number; x1: number; z1: number }, v: number): void {
    const [i0, j0, i1, j1] = this.range(r.x0, r.z0, r.x1, r.z1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m[j * this.nx + i] = v;
  }

  /** Adds (or takes away) solid cells and keeps the body clearance counts in step. */
  private mark(x0: number, z0: number, x1: number, z1: number, v: 1 | 2, out?: number[]): void {
    const [i0, j0, i1, j1] = this.range(x0, z0, x1, z1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * this.nx + i;
        if (this.solid[k]) continue;
        this.solid[k] = v;
        out?.push(k);
        for (const [a, b] of this.disk) if (i + a >= 0 && i + a < this.nx && j + b >= 0 && j + b < this.nz) this.near[(j + b) * this.nx + i + a]!++;
      }
  }

  private unmark(cells: number[]): void {
    for (const k of cells) {
      this.solid[k] = 0;
      const i = k % this.nx, j = (k - i) / this.nx;
      for (const [a, b] of this.disk) if (i + a >= 0 && i + a < this.nx && j + b >= 0 && j + b < this.nz) this.near[(j + b) * this.nx + i + a]!--;
    }
  }

  /** The strip of floor between two distances from a wall. */
  strip(w: Wall, a: number, b: number, from: number, to: number): Aabb {
    const y0 = this.room.y, y1 = y0 + 2;
    if (w.side === '-z') return { x0: a, x1: b, z0: w.c + from, z1: w.c + to, y0, y1 };
    if (w.side === '+z') return { x0: a, x1: b, z0: w.c - to, z1: w.c - from, y0, y1 };
    if (w.side === '-x') return { z0: a, z1: b, x0: w.c + from, x1: w.c + to, y0, y1 };
    return { z0: a, z1: b, x0: w.c - to, x1: w.c - from, y0, y1 };
  }

  private filled(x: number, y: number, z: number): boolean {
    for (const b of this.boxes) if (x > b.min.x && x < b.max.x && y > b.min.y && y < b.max.y && z > b.min.z && z < b.max.z) return true;
    return false;
  }

  /** Walks round the room just outside its edges: gaps to the floor are doors, gaps above are windows. */
  private scanWalls(): void {
    const { x0, z0, x1, z1, y } = this.room;
    const sides: [Wall['side'], number, number, number, number][] = [['-z', 0, x0, x1, z0], ['+z', 180, x0, x1, z1], ['-x', 90, z0, z1, x0], ['+x', 270, z0, z1, x1]];
    for (const [side, rot, a0, a1, c] of sides) {
      const w: Wall = { side, rot, a0, a1, c, doors: [], windows: [] };
      const o = side.startsWith('-') ? -0.06 : 0.06;
      const probe = (a: number, h: number) => (side.endsWith('z') ? this.filled(a, y + h, c + o) : this.filled(c + o, y + h, a));
      let door: number | null = null, win: number | null = null;
      for (let a = a0 + 0.05; a < a1 + 0.1; a += 0.1) {
        const end = a > a1;
        const low = end || probe(a, 0.4), mid = end || probe(a, 1.5);
        const isDoor = !low && !mid, isWin = low && !mid && !end;
        if (isDoor && door === null) door = a - 0.05;
        if (!isDoor && door !== null) (a - door > 0.6 && w.doors.push({ a: door, b: a - 0.05 }), (door = null));
        if (isWin && win === null) win = a - 0.05;
        if (!isWin && win !== null) (w.windows.push({ a: win, b: a - 0.05 }), (win = null));
      }
      this.walls.push(w);
    }
  }

  /** Every door, stair and loot spot still reachable from every other, by a person and on the bots' grid. */
  connected(): boolean {
    const g = this.goals;
    if (g.length > 1) {
      const seen = new Uint8Array(this.near.length), q = [g[0]!];
      if (this.near[g[0]!]) return false;
      seen[g[0]!] = 1;
      while (q.length) {
        const k = q.pop()!, i = k % this.nx;
        for (const n of [i > 0 ? k - 1 : -1, i < this.nx - 1 ? k + 1 : -1, k - this.nx, k + this.nx])
          if (n >= 0 && n < seen.length && !seen[n] && !this.near[n]) (seen[n] = 1), q.push(n);
      }
      if (!g.every((k) => seen[k])) return false;
    }
    return this.nav() === this.navBase();
  }

  private navBase(): string {
    return (this.navOk ??= this.nav(true));
  }

  /** Which doors the bots' 1 m grid connects, as a string; furniture may not change it. */
  private nav(base = false): string {
    void base;
    const { x0, z0, x1, z1 } = this.room;
    const free = (x: number, z: number, r: number): boolean => {
      const [i0, j0, i1, j1] = this.range(x - r, z - r, x + r, z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.solid[j * this.nx + i]) return false;
      return true;
    };
    const cx0 = Math.floor(x0), cz0 = Math.floor(z0), w = Math.ceil(x1) - cx0, d = Math.ceil(z1) - cz0;
    const id = new Int32Array(w * d).fill(-1);
    for (let j = 0; j < d; j++)
      for (let i = 0; i < w; i++) {
        const x = cx0 + i + 0.5, z = cz0 + j + 0.5;
        if (x > x0 + 0.05 && x < x1 - 0.05 && z > z0 + 0.05 && z < z1 - 0.05 && free(x, z, 0.24)) id[j * w + i] = j * w + i;
      }
    const root = (k: number): number => (id[k] === k ? k : (id[k] = root(id[k]!)));
    for (let j = 0; j < d; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (id[k]! < 0) continue;
        const x = cx0 + i + 0.5, z = cz0 + j + 0.5;
        if (i + 1 < w && id[k + 1]! >= 0 && free(x + 0.5, z, 0.24)) id[root(k + 1)] = root(k);
        if (j + 1 < d && id[k + w]! >= 0 && free(x, z + 0.5, 0.24)) id[root(k + w)] = root(k);
      }
    const seen = new Map<number, number>();
    const out: number[] = [];
    for (const wl of this.walls)
      for (const o of wl.doors) {
        // the grid node just inside the door
        let best = -1, bd = 1.6;
        const s = this.strip(wl, (o.a + o.b) / 2, (o.a + o.b) / 2, 0.5, 0.5);
        for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) if (id[j * w + i]! >= 0) { const q = Math.hypot(cx0 + i + 0.5 - s.x0, cz0 + j + 0.5 - s.z0); if (q < bd) (bd = q), (best = j * w + i); }
        const r = best < 0 ? -1 : root(best);
        out.push(r < 0 ? -1 : seen.get(r) ?? (seen.set(r, seen.size), seen.size - 1));
      }
    return out.join();
  }

  /** Whether something may stand here (walls, furniture, doorways; `gap` to the next piece). */
  free(b: Aabb, solid: boolean, gap = 0.03): boolean {
    const r = this.room;
    if (b.x0 < r.x0 - 1e-3 || b.x1 > r.x1 + 1e-3 || b.z0 < r.z0 - 1e-3 || b.z1 > r.z1 + 1e-3 || b.y1 > r.y + r.h - 0.02) return false;
    if (b.y0 < r.y + 1.85) {
      const [i0, j0, i1, j1] = this.range(b.x0, b.z0, b.x1, b.z1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.nx + i; if (this.solid[k] === 1 || (solid && this.keep[k])) return false; }
    }
    // map geometry above head height (mezzanines, beams) counts for tall things
    if (b.y1 > r.y + 1.85) for (const m of this.boxes) if (m.min.y < b.y1 - 0.01 && m.max.y > Math.max(b.y0, r.y + 1.8) && m.min.x < b.x1 - 0.01 && m.max.x > b.x0 + 0.01 && m.min.z < b.z1 - 0.01 && m.max.z > b.z0 + 0.01) return false;
    for (const p of this.placed) if (hits(b, p.box, gap)) return false;
    return true;
  }

  /** Puts a piece down if it fits and nobody gets locked in or out. */
  put(p: Omit<Placed, 'room' | 'box'>, gap = 0.03, check = true): Placed | null {
    const e = extent(p.it, p.v, p.rot, p.lay);
    const box: Aabb = { x0: p.x - e.w / 2, x1: p.x + e.w / 2, y0: p.y, y1: p.y + e.h, z0: p.z - e.d / 2, z1: p.z + e.d / 2 };
    if (check && !this.free(box, p.solid, gap)) return null;
    const q: Placed = { ...p, room: this.index, box };
    if (p.solid && box.y0 < this.room.y + 1.6) {
      this.navBase();
      const cells: number[] = [];
      this.mark(box.x0, box.z0, box.x1, box.z1, 2, cells);
      if (!this.connected()) {
        this.unmark(cells);
        return null;
      }
    }
    this.placed.push(q);
    return q;
  }

  /** Share of the floor a person can still stand on. */
  walkable(): number {
    let n = 0;
    for (const v of this.near) if (!v) n++;
    return n / this.near.length;
  }
}

export type { MapBox };
