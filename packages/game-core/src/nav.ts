import { SWIMS, WADES } from './tide.js';
import type { Vec3 } from './math.js';
import { BoxFlag, type Box, type CollisionWorld } from './world.js';
import { CROUCH_HEIGHT } from './movement.js';
import { stairEnds, type MapBox, type MapDef } from './maps/types.js';

/**
 * Navigation grid generated automatically from the collision world.
 * Nodes live on walkable box tops (multi-level), edges are walk / jump(mantle) / drop links.
 */
export enum LinkType {
  Walk = 0,
  Jump = 1,
  Drop = 2,
  /** Climb a ladder volume (both ways): walk into it facing the wall, or off the top edge. */
  Ladder = 3,
  /** Deep water: moves like walking, but slowly. */
  Swim = 4,
}

/** Spacing of the open-terrain nodes (large maps). */
const COARSE = 8;
/** Built surfaces get fine nodes this far around them, so doors and stairs meet the ground. */
const FINE_MARGIN = 3;
/** Steepest climb (rise per metre along an axis) a link may need; movement refuses 1.25. */
const MAX_CLIMB = 1.1;
/** Feet this far under the surface: swimming (movement.ts slows down at 1.2). */
const SWIM_AT = 1.2;
/** Water deeper than this is open sea or lake: no nodes there. */
const MAX_DEPTH = 6;

const tmpQ: Box[] = [], colQ: Box[] = [];
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A finished grid without its world: NavGrid.data hands it out, the constructor takes it back (navFile.ts keeps it in a file). */
export interface NavData {
  px: Float32Array;
  py: Float32Array | Float64Array;
  pz: Float32Array;
  nodeIz: Int16Array;
  adjStart: Int32Array;
  /**
   * Links, two bytes each: how many nodes further on the other one is (13 bits, signed) and the
   * kind of link (3 bits). Kind 7: the other node is too far off for that; its number then fills
   * these 13 bits and those of the next entry, which also has the kind.
   */
  links: Int16Array;
  colStart: Int32Array;
  coarse: Int32Array;
  gridCount: number;
  cnx: number;
  cnz: number;
}

type Numbers = Float32Array | Float64Array | Int16Array | Int32Array | Uint8Array;
/** The same numbers in an array of another length. */
function sized<T extends Numbers>(a: T, n: number): T {
  if (n <= a.length) return a.slice(0, n) as T;
  const b = new (a.constructor as new (n: number) => T)(n);
  b.set(a);
  return b;
}
const FAR = 7;

/** A search that has been through so many places and found nothing was not held up at its beginning: the goal is what cannot be reached. */
export const WHOLE = 4000;

export class NavGrid {
  readonly cell: number;
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  /** Where the nodes are; the arrays may be longer than there are nodes. */
  px: NavData['px'] = new Float32Array(4096);
  py: NavData['py'] = new Float64Array(4096);
  pz: NavData['pz'] = new Float32Array(4096);
  /** Links of node i: links[adjStart[i]] up to links[adjStart[i + 1]], see NavData. */
  private adjStart: Int32Array = new Int32Array(1);
  private to: Int16Array = new Int16Array(0);
  /**
   * Grid nodes come first and are sorted by column (ix), then iz, then height (top first):
   * colStart[ix] is the first node of a column, nodeIz the row of each. Open-terrain nodes
   * (index >= gridCount) follow and are found through `coarse`.
   */
  private colStart: Int32Array;
  private nodeIz: NavData['nodeIz'] = new Int16Array(4096);
  private gridCount = 0;
  private coarse: Int32Array = new Int32Array(0);
  private cnx = 0;
  private cnz = 0;
  /** Last cell looked up by span(): its nodes are s0 <= k < s1, or sl[k] where the map changed. */
  private s0 = 0;
  private s1 = 0;
  private sl: number[] | null = null;
  /** Nodes in use. */
  private count = 0;
  // ---- changes while playing (only in a fork): the shared arrays stay as they were built
  /** Per node: 1 = its links are in `relinked`, 2 = gone. Null: nothing changed yet. */
  private flag: Uint8Array | null = null;
  private relinked: Map<number, { to: number[]; type: number[] }> | null = null;
  /** Nodes of the grid cells that changed. */
  private cells: Map<number, number[]> | null = null;
  private dirtyNodes = new Set<number>();
  private dirtyLinks = new Set<number>();
  /** Counts finished changes: a path planned before may lead through what is gone. */
  version = 0;
  // A* scratch, reused between searches (a fresh set of arrays per search was 5 MB on the island)
  private gCost: Float32Array = new Float32Array(0);
  private came: Int32Array = new Int32Array(0);
  /** Twice the number of the search that reached a node last, one more once it is settled. */
  private seen: Uint32Array = new Uint32Array(0);
  private searchId = 0;

  /** Clearance radius a node and a link need (fine grids can afford the full player width). */
  private readonly clear: number;

  constructor(private world: CollisionWorld, private readonly map: MapDef, cell = map.navCell ?? 1.0, data?: NavData) {
    this.cell = cell;
    this.clear = cell <= 0.6 ? 0.3 : 0.2;
    this.x0 = map.bounds.min.x;
    this.z0 = map.bounds.min.z;
    this.nx = Math.ceil((map.bounds.max.x - map.bounds.min.x) / cell);
    this.nz = Math.ceil((map.bounds.max.z - map.bounds.min.z) / cell);
    this.colStart = data?.colStart ?? new Int32Array(this.nx + 1);
    if (data) this.restore(data);
    else {
      // where the sea comes and goes, ways are laid out at low water; what stands deep now costs more (machines.ts)
      const t = world.terrain, sea = t?.seaY ?? 0;
      if (t && map.ground) t.seaY = map.ground.seaY;
      this.build(map);
      if (t) t.seaY = sea;
    }
  }

  /** The same grid for another match: shares everything until something of the map breaks there. */
  fork(world: CollisionWorld): NavGrid {
    const g = new NavGrid(world, this.map, this.cell, this.data);
    g.parts = this.survey();
    return g;
  }

  /** Everything the build computed (built in a worker or kept in a file, used elsewhere). */
  get data(): NavData {
    const { px, py, pz, nodeIz, adjStart, to: links, colStart, coarse, gridCount, cnx, cnz } = this;
    return { px, py, pz, nodeIz, adjStart, links, colStart, coarse, gridCount, cnx, cnz };
  }

  private restore(d: NavData): void {
    this.px = d.px;
    this.py = d.py;
    this.pz = d.pz;
    this.nodeIz = d.nodeIz;
    this.adjStart = d.adjStart;
    this.to = d.links;
    this.coarse = d.coarse;
    this.gridCount = d.gridCount;
    this.cnx = d.cnx;
    this.cnz = d.cnz;
    this.count = d.adjStart.length - 1;
  }

  /** A new node while the grid is built. */
  private add(x: number, y: number, z: number): number {
    const n = this.count;
    if (n >= this.px.length) {
      this.px = sized(this.px, n * 2);
      this.py = sized(this.py, n * 2);
      this.pz = sized(this.pz, n * 2);
    }
    this.px[n] = x;
    this.py[n] = y;
    this.pz[n] = z;
    return this.count++;
  }

  /** Finds the nodes of a grid cell; the range is left in s0..s1. False when it has none. */
  private span(ix: number, iz: number): boolean {
    if (ix < 0 || ix >= this.nx || iz < 0) return false;
    this.sl = null;
    const own = this.cells?.get(ix * this.nz + iz);
    if (own) {
      this.sl = own;
      this.s0 = 0;
      this.s1 = own.length;
      return own.length > 0;
    }
    const end = this.colStart[ix + 1]!;
    let lo = this.colStart[ix]!, hi = end;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.nodeIz[mid]! < iz) lo = mid + 1;
      else hi = mid;
    }
    if (lo >= end || this.nodeIz[lo] !== iz) return false;
    this.s0 = lo;
    let e = lo + 1;
    while (e < end && this.nodeIz[e] === iz) e++;
    this.s1 = e;
    return true;
  }

  cellOf(x: number, z: number): [number, number] {
    return [Math.floor((x - this.x0) / this.cell), Math.floor((z - this.z0) / this.cell)];
  }

  /** Cells within FINE_MARGIN of anything built (terrain maps: the rest gets coarse nodes). */
  private builtMask(): Uint8Array {
    const mask = new Uint8Array(this.nx * this.nz);
    for (const b of this.world.boxes as MapBox[]) {
      // trees and boulders are obstacles on open ground, not places; map-edge walls are neither
      if (b.flags & BoxFlag.INVISIBLE || b.vis === 'invisible') continue;
      const m = FINE_MARGIN;
      const ix0 = Math.max(0, Math.floor((b.min.x - m - this.x0) / this.cell)), ix1 = Math.min(this.nx - 1, Math.floor((b.max.x + m - this.x0) / this.cell));
      const iz0 = Math.max(0, Math.floor((b.min.z - m - this.z0) / this.cell)), iz1 = Math.min(this.nz - 1, Math.floor((b.max.z + m - this.z0) / this.cell));
      for (let ix = ix0; ix <= ix1; ix++) mask.fill(1, ix * this.nz + iz0, ix * this.nz + iz1 + 1);
    }
    return mask;
  }

  /** How much room a body needs over its feet here: where the map says so one ducks. */
  private head(x: number, y: number, z: number): number {
    return this.map.low && ducks(this.map, { x, y, z }) ? CROUCH_HEIGHT + 0.05 : 1.78;
  }

  /** Heights a player can stand at over a spot, from the top. */
  private floors(x: number, z: number): number[] {
    const w = this.world, terrain = w.terrain, r = 0.3, c = this.clear;
    w.query(x - r, this.map.bounds.min.y, z - r, x + r, this.map.bounds.max.y, z + r, colQ);
    const tops: number[] = [];
    // the ground itself; nothing under it can be reached
    const ground = terrain ? terrain.floorAt(x, z) : -Infinity;
    if (terrain && terrain.heightAt(x, z) > terrain.waterAt(x, z) - MAX_DEPTH) tops.push(ground);
    for (const b of colQ) {
      if (b.flags & (BoxFlag.NO_WALK | BoxFlag.INVISIBLE)) continue;
      // the box must contain the cell centre
      if (b.max.x < x || b.min.x > x || b.max.z < z || b.min.z > z) continue;
      if (b.max.y < ground) continue;
      tops.push(b.max.y);
    }
    tops.sort((a, b) => b - a);
    const uniq: number[] = [];
    for (const h of tops) if (!uniq.some((t) => Math.abs(t - h) < 0.3)) uniq.push(h);
    return uniq.filter((h) => {
      if (w.overlaps(x - c, h + 0.5, z - c, x + c, h + this.head(x, h, z), z + c)) return false;
      // the standing space itself must be free (rejects tops buried under slabs). The next
      // step of a flight may overlap it: a point exactly on a step edge is still on the stair.
      return !w.query(x - 0.01, h + 0.03, z - 0.01, x + 0.01, h + 0.45, z + 0.01, tmpQ).some((b) => b.max.y > h + 0.3);
    });
  }

  private build(map: MapDef): void {
    const w = this.world;
    const terrain = w.terrain;
    const mask = map.terrain ? this.builtMask() : null;
    for (let ix = 0; ix < this.nx; ix++) {
      this.colStart[ix] = this.count;
      for (let iz = 0; iz < this.nz; iz++) {
        if (mask && !mask[ix * this.nz + iz]) continue;
        const x = this.x0 + (ix + 0.5) * this.cell;
        const z = this.z0 + (iz + 0.5) * this.cell;
        for (const h of this.floors(x, z)) {
          const n = this.add(x, h, z);
          if (n >= this.nodeIz.length) this.nodeIz = sized(this.nodeIz, n * 2);
          this.nodeIz[n] = iz;
        }
      }
    }
    this.colStart[this.nx] = this.gridCount = this.count;
    // links that do not come from the grid neighbourhood (ladders, open terrain): from, to, kind.
    // On the island there are a million of them: as small objects they took a quarter of a gigabyte
    let more = new Int32Array(6144), m = 0;
    const link = (a: number, b: number, t: LinkType) => {
      if (m + 3 > more.length) more = sized(more, more.length * 2);
      more[m++] = a;
      more[m++] = b;
      more[m++] = t;
    };
    if (mask) this.buildTerrain(mask, link);
    this.linkLadders(link);
    if (this.cell > 0.6) for (const st of map.stairs ?? []) this.linkStairs(stairEnds(st), link);
    // a doorway narrower than two cells mostly falls between two nodes
    if (this.cell > 0.6) for (const d of map.doors ?? []) this.linkStairs({ bottom: { ...d.a }, top: { ...d.b } }, link);
    // in the order of the nodes they start from
    const n = this.count, first = new Int32Array(n + 1), order = new Int32Array(m / 3);
    for (let k = 0; k < m; k += 3) first[more[k]! + 1]!++;
    for (let i = 0; i < n; i++) first[i + 1]! += first[i]!;
    const next = first.slice();
    for (let k = 0; k < m; k += 3) order[next[more[k]!]!++] = k;
    let e = 0, from = 0;
    this.to = new Int16Array(n * 9);
    const add = (b: number, t: LinkType) => {
      if (e + 2 > this.to.length) this.to = sized(this.to, Math.ceil(this.to.length * 1.5) + 64);
      const d = b - from;
      if (d >= -4096 && d < 4096) this.to[e++] = (d << 3) | t;
      else {
        this.to[e++] = (b << 3) | FAR;
        this.to[e++] = ((b >> 13) << 3) | t;
      }
    };
    this.adjStart = new Int32Array(n + 1);
    // edges
    for (let i = from = 0; i < n; from = ++i) {
      this.adjStart[i] = e;
      for (let k = first[i]!; k < first[i + 1]!; k++) add(more[order[k]! + 1]!, more[order[k]! + 2]!);
      if (i < this.gridCount) this.links(i, Math.floor((this.px[i]! - this.x0) / this.cell), this.nodeIz[i]!, add);
    }
    this.adjStart[n] = e;
    this.to = sized(this.to, e);
    this.px = sized(this.px, n);
    this.py = sized(this.py, n);
    this.pz = sized(this.pz, n);
    this.nodeIz = sized(this.nodeIz, this.gridCount);
  }

  /** Walk, jump and drop links of a grid node to the nodes around it. */
  private links(i: number, ix: number, iz: number, add: (n: number, t: LinkType) => void): void {
    const w = this.world, r = 0.3;
    const swimI = this.deep(i);
    for (const [dx, dz] of dirs) {
      if (!this.span(ix + dx, iz + dz)) continue;
      for (let k = this.s0, ke = this.s1, sl = this.sl; k < ke; k++) {
        const j = sl ? sl[k]! : k;
        const dy = this.py[j]! - this.py[i]!;
        const mx = (this.px[i]! + this.px[j]!) / 2, mz = (this.pz[i]! + this.pz[j]!) / 2;
        const hi = Math.max(this.py[i]!, this.py[j]!);
        const diag = dx !== 0 && dz !== 0;
        const lo = Math.min(this.py[i]!, this.py[j]!);
        const stairLike = Math.abs(dy) > 0.55 && Math.abs(dy) <= 1.15 && (() => {
          const g = w.groundHeight(mx, mz, hi + 0.05, 1.3, 0.12);
          return g !== null && g > lo + 0.15 && g < hi - 0.05;
        })();
        if (Math.abs(dy) <= 0.55 || stairLike) {
          // walkable – check headroom at midpoint and that there is floor between
          const c = Math.max(0.22, this.clear);
          const up = this.head(mx, hi, mz), side = Math.min(1.5, up);
          if (w.overlaps(mx - c, hi + 0.5, mz - c, mx + c, hi + up, mz + c)) continue;
          const g = w.groundHeight(mx, mz, hi + 0.1, Math.abs(dy) + 0.5, 0.05);
          if (g === null) continue;
          if (diag) {
            // avoid cutting corners
            const ax = this.px[i]! + dx * this.cell * 0.5, az = this.pz[i]!;
            const bx = this.px[i]!, bz = this.pz[i]! + dz * this.cell * 0.5;
            const c = this.clear;
            if (w.overlaps(ax - c, hi + 0.3, az - c, ax + c, hi + side, az + c)) continue;
            if (w.overlaps(bx - c, hi + 0.3, bz - c, bx + c, hi + side, bz + c)) continue;
          }
          add(j, swimI || this.deep(j) ? LinkType.Swim : LinkType.Walk);
        } else if (dy > 0.55 && dy <= 1.5 && !diag) {
          // mantle up: need clearance above start for the jump
          // (from above step height: ballast or a kerb under the take-off spot is no obstacle)
          if (w.overlaps(this.px[i]! - r, this.py[i]! + 0.56, this.pz[i]! - r, this.px[i]! + r, this.py[j]! + 1.75, this.pz[i]! + r)) continue;
          // on the island nobody has to get in by a window: there are doors
          if (this.map.loot && w.overlaps(mx - 0.25, hi + 0.06, mz - 0.25, mx + 0.25, hi + 1.3, mz + 0.25)) continue;
          add(j, LinkType.Jump);
        } else if (dy < -0.55 && dy >= -3.2 && !diag) {
          // the whole fall column must be free up to a standing head above the ledge, and the
          // ledge edge itself too (stepping off a stair under a low ceiling hits the head)
          if (w.overlaps(this.px[j]! - r, this.py[j]! + 0.56, this.pz[j]! - r, this.px[j]! + r, this.py[i]! + 1.75, this.pz[j]! + r)) continue;
          if (w.overlaps(mx - r, this.py[i]! + 0.5, mz - r, mx + r, this.py[i]! + 1.75, mz + r)) continue;
          add(j, LinkType.Drop);
        }
      }
    }
    // mantles and drops through a doorway or over a wall top: with fine cells the nodes either
    // side of a threshold (a boxcar door, a ledge with a lip) are two cells apart, the one
    // between them holding no node at all
    if (this.cell < 0.75) {
      for (const [dx, dz] of dirs) {
        if (dx !== 0 && dz !== 0) continue;
        const mid = this.span(ix + dx, iz + dz);
        const m0 = this.s0, m1 = mid ? this.s1 : m0, ml = this.sl;
        if (!this.span(ix + 2 * dx, iz + 2 * dz)) continue;
        for (let k = this.s0, ke = this.s1, sl = this.sl; k < ke; k++) {
        const j = sl ? sl[k]! : k;
          const yi = this.py[i]!, yj = this.py[j]!, dy = yj - yi;
          const up = dy > 0.55 && dy <= 1.5, down = dy < -0.55 && dy >= -3.2;
          if (!up && !down) continue;
          let between = false;
          for (let q = m0; q < m1; q++) {
            const h = this.py[ml ? ml[q]! : q]!;
            if (Math.abs(h - yi) < 0.6 || Math.abs(h - yj) < 0.6) between = true;
          }
          if (between) continue;
          const hi = Math.max(yi, yj);
          const mx = (this.px[i]! + this.px[j]!) / 2, mz = (this.pz[i]! + this.pz[j]!) / 2;
          // the body passes over the threshold at the high level, and the column at the low
          // node must be free up to a head above the high one
          if (w.overlaps(mx - r, hi + 0.1, mz - r, mx + r, hi + 1.75, mz + r)) continue;
          const lx = up ? this.px[i]! : this.px[j]!, lz = up ? this.pz[i]! : this.pz[j]!, ly = Math.min(yi, yj);
          if (w.overlaps(lx - r, ly + 0.56, lz - r, lx + r, hi + 1.75, lz + r)) continue;
          add(j, up ? LinkType.Jump : LinkType.Drop);
        }
      }
    }
  }

  /** Whether a node is in water a player swims in. */
  private deep(i: number): boolean {
    const t = this.world.terrain;
    return !!t && this.py[i]! < t.waterAt(this.px[i]!, this.pz[i]!) - SWIM_AT;
  }

  /** Ladders: link the node in front of the foot to the node behind the top edge. */
  private linkLadders(link: (a: number, b: number, t: LinkType) => void): void {
    for (const v of this.world.volumes) {
      if (v.kind !== 'ladder' || !v.normal) continue;
      const n = v.normal;
      const cx = (v.min.x + v.max.x) / 2, cz = (v.min.z + v.max.z) / 2;
      const wx = n.x > 0 ? v.min.x : n.x < 0 ? v.max.x : cx, wz = n.z > 0 ? v.min.z : n.z < 0 ? v.max.z : cz;
      const top = v.max.y - 0.05;
      const foot = { x: wx + n.x * 0.9, y: v.min.y, z: wz + n.z * 0.9 }, over = { x: wx - n.x * 0.9, y: top, z: wz - n.z * 0.9 };
      let lo = this.nearest({ ...foot, y: foot.y + 0.3 }, 1), hi = this.nearest({ ...over, y: top + 0.3 }, 1);
      if (lo < 0 || hi < 0 || lo === hi) continue;
      if (Math.abs(this.py[lo]! - v.min.y) > 0.4 || Math.abs(this.py[hi]! - top) > 0.4) continue;
      // on a coarse grid the nearest node can be half a metre beside the rungs: whoever heads
      // for it climbs at the edge and hits the parapet next to the gap at the top
      if (this.cell > 0.6) {
        lo = this.anchor(foot, link);
        hi = this.anchor(over, link);
      }
      link(lo, hi, LinkType.Ladder);
      link(hi, lo, LinkType.Ladder);
    }
  }

  /**
   * A flight of stairs as one link along its middle. For grids too coarse to follow a narrow
   * flight (cell centres near its edge hit the rim of the opening in the floor above).
   */
  private linkStairs(e: { bottom: Vec3; top: Vec3 }, link: (a: number, b: number, t: LinkType) => void): void {
    const t = this.world.terrain;
    if (t) e.bottom.y = Math.max(e.bottom.y, t.floorAt(e.bottom.x, e.bottom.z));
    const a = this.anchor(e.bottom, link), b = this.anchor(e.top, link);
    link(a, b, LinkType.Walk);
    link(b, a, LinkType.Walk);
  }

  /** Adds a node at an exact spot, linked to the nodes a player can walk to from there. */
  private anchor(p: Vec3, link: (a: number, b: number, t: LinkType) => void): number {
    const id = this.add(p.x, p.y, p.z);
    const [cx, cz] = this.cellOf(p.x, p.z);
    const near: { n: number; d: number }[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!this.span(cx + dx, cz + dz)) continue;
        for (let n = this.s0; n < this.s1; n++) if (Math.abs(this.py[n]! - p.y) < 0.5) near.push({ n, d: Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z) });
      }
    near.sort((a, b) => a.d - b.d);
    let linked = 0;
    for (const c of near) {
      if (linked && !this.clearLine(p, this.pos(c.n))) continue;
      link(id, c.n, LinkType.Walk);
      link(c.n, id, LinkType.Walk);
      linked++;
    }
    return id;
  }

  /**
   * Open ground of large maps: one node per COARSE cell, linked to its neighbours where the
   * slope can be climbed and no tree or boulder stands in between, and to the fine nodes at the
   * rim of the built areas.
   */
  private buildTerrain(mask: Uint8Array, link: (a: number, b: number, t: LinkType) => void): void {
    const w = this.world, terrain = w.terrain!;
    this.cnx = Math.ceil((this.nx * this.cell) / COARSE);
    this.cnz = Math.ceil((this.nz * this.cell) / COARSE);
    this.coarse = new Int32Array(this.cnx * this.cnz).fill(-1);
    const tries = [[0, 0], [2, 2], [-2, -2], [2, -2], [-2, 2]] as const;
    for (let cx = 0; cx < this.cnx; cx++)
      for (let cz = 0; cz < this.cnz; cz++) {
        for (const [ox, oz] of tries) {
          const x = this.x0 + (cx + 0.5) * COARSE + ox, z = this.z0 + (cz + 0.5) * COARSE + oz;
          if (terrain.heightAt(x, z) < terrain.waterAt(x, z) - MAX_DEPTH) continue;
          const g = terrain.floorAt(x, z);
          if (w.overlaps(x - 0.5, g + 0.05, z - 0.5, x + 0.5, g + 1.78, z + 0.5)) continue;
          this.coarse[cx * this.cnz + cz] = this.add(x, g, z);
          break;
        }
      }
    // neighbours
    for (let cx = 0; cx < this.cnx; cx++)
      for (let cz = 0; cz < this.cnz; cz++) {
        const a = this.coarse[cx * this.cnz + cz]!;
        if (a < 0) continue;
        for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
          const b = this.coarseAt(cx + dx, cz + dz);
          if (b >= 0) this.linkGround(a, b, link);
        }
      }
    // rim of the built areas: the fine node at ground level next to unmarked cells
    for (let ix = 0; ix < this.nx; ix++)
      for (let i = this.colStart[ix]!; i < this.colStart[ix + 1]!; i++) {
        const iz = this.nodeIz[i]!;
        const x = this.px[i]!, z = this.pz[i]!;
        if (Math.abs(this.py[i]! - terrain.floorAt(x, z)) > 0.05) continue;
        const open = (jx: number, jz: number) => jx >= 0 && jz >= 0 && jx < this.nx && jz < this.nz && !mask[jx * this.nz + jz];
        const cx = Math.floor((x - this.x0) / COARSE), cz = Math.floor((z - this.z0) / COARSE);
        const rim = open(ix + 1, iz) || open(ix - 1, iz) || open(ix, iz + 1) || open(ix, iz - 1);
        const own = this.coarseAt(cx, cz);
        const onOwn = own >= 0 && Math.hypot(this.px[own]! - x, this.pz[own]! - z) < this.cell;
        if (onOwn) this.linkGround(i, own, link);
        if (!rim) continue;
        // the two nearest open-terrain nodes
        let b0 = -1, b1 = -1, d0 = Infinity, d1 = Infinity;
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            const n = this.coarseAt(cx + dx, cz + dz);
            if (n < 0) continue;
            const d = Math.hypot(this.px[n]! - x, this.pz[n]! - z);
            if (d < d0) {
              b1 = b0; d1 = d0; b0 = n; d0 = d;
            } else if (d < d1) {
              b1 = n; d1 = d;
            }
          }
        if (b0 >= 0 && !(onOwn && b0 === own)) this.linkGround(i, b0, link);
        if (b1 >= 0 && d1 < COARSE * 1.2) this.linkGround(i, b1, link);
      }
  }

  private coarseAt(cx: number, cz: number): number {
    return cx < 0 || cz < 0 || cx >= this.cnx || cz >= this.cnz ? -1 : this.coarse[cx * this.cnz + cz]!;
  }

  /** Links two ground nodes both ways where the ground between them can be walked. */
  private linkGround(a: number, b: number, link: (a: number, b: number, t: LinkType) => void): void {
    const w = this.world, t = w.terrain!;
    const ax = this.px[a]!, az = this.pz[a]!, bx = this.px[b]!, bz = this.pz[b]!;
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(d));
    const sx = (bx - ax) / steps, sz = (bz - az) / steps;
    let ab = true, ba = true, swim = this.deep(a) || this.deep(b);
    let x = ax, z = az, g = t.floorAt(ax, az);
    for (let i = 1; i <= steps; i++) {
      const nx = ax + sx * i, nz = az + sz * i, ng = t.floorAt(nx, nz);
      // movement moves one axis at a time and refuses a climb per axis, so test it like that
      const mid = t.floorAt(nx, z);
      const e = 0.02;
      if (mid - g > Math.abs(sx) * MAX_CLIMB + e || ng - mid > Math.abs(sz) * MAX_CLIMB + e) ab = false;
      if (mid - ng > Math.abs(sz) * MAX_CLIMB + e || g - mid > Math.abs(sx) * MAX_CLIMB + e) ba = false;
      if (!ab && !ba) return;
      const hx = (nx + x) / 2, hz = (nz + z) / 2, lo = Math.min(g, ng), hi = Math.max(g, ng);
      const ex = Math.abs(sx) / 2 + 0.42, ez = Math.abs(sz) / 2 + 0.42;
      if (w.overlaps(hx - ex, lo + 0.5, hz - ez, hx + ex, hi + 1.78, hz + ez)) return;
      if (!swim && ng < t.waterAt(nx, nz) - SWIM_AT) swim = true;
      x = nx;
      z = nz;
      g = ng;
    }
    const type = swim ? LinkType.Swim : LinkType.Walk;
    if (ab) link(a, b, type);
    if (ba) link(b, a, type);
  }

  get size(): number {
    return this.count;
  }

  /**
   * Places that are shut or dear for the moment, whatever the ground there: under a container that was set down, on a
   * track with a train coming. `cost` is added for every step into one (m).
   */
  zones: readonly { min: Vec3; max: Vec3; cost: number }[] = [];
  /** Counts up whenever that changes: whoever is on a way looks for a new one. */
  zoned = 0;
  /** Height of a sea that comes and goes (tide.ts): what lies deeper is waded through or swum. */
  sea = -Infinity;
  shut(z: NavGrid['zones']): void {
    this.zones = z;
    this.zoned++;
  }
  /** Worked out once for each place until the zones change: a search asks for the same place from all its neighbours, for thousands of places. */
  private tolls = new Float32Array(0);
  private tolled = new Uint32Array(0);
  private toll(i: number): number {
    if (this.tolls.length < this.px.length) (this.tolls = new Float32Array(this.px.length)), (this.tolled = new Uint32Array(this.px.length));
    if (this.tolled[i] === this.zoned + 1) return this.tolls[i]!;
    let c = 0;
    const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
    for (const q of this.zones) if (x > q.min.x && x < q.max.x && z > q.min.z && z < q.max.z && y > q.min.y && y < q.max.y) c += q.cost;
    this.tolled[i] = this.zoned + 1;
    this.tolls[i] = c;
    return c;
  }

  /** False for a node whose floor broke away or whose place is blocked now. */
  alive(i: number): boolean {
    return i >= 0 && i < this.count && !(this.flag && this.flag[i]! & 2);
  }

  // ---------------------------------------------------------------------- changes while playing
  /** Something solid appeared or went between these corners: look again at the places around it. */
  touch(min: Vec3, max: Vec3): void {
    const m = Math.max(0.35, this.clear + 0.05), c = this.cell;
    const ix0 = Math.max(0, Math.floor((min.x - m - this.x0) / c)), ix1 = Math.min(this.nx - 1, Math.floor((max.x + m - this.x0) / c));
    const iz0 = Math.max(0, Math.floor((min.z - m - this.z0) / c)), iz1 = Math.min(this.nz - 1, Math.floor((max.z + m - this.z0) / c));
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) this.dirtyNodes.add(ix * this.nz + iz);
  }

  /** Works off part of the changes; `budget`: grid cells per call. True when nothing is left. */
  refresh(budget = 48): boolean {
    if (!this.dirtyNodes.size && !this.dirtyLinks.size) return true;
    this.unshare();
    let n = budget;
    for (const k of this.dirtyNodes) {
      if (n-- <= 0) return false;
      this.dirtyNodes.delete(k);
      this.renode(k);
    }
    n = Math.ceil(n / 2);
    for (const k of this.dirtyLinks) {
      if (n-- <= 0) return false;
      this.dirtyLinks.delete(k);
      this.relink(k);
    }
    this.version++;
    return true;
  }

  /** Arrays of its own, with room for new nodes. */
  private unshare(): void {
    if (this.flag) return;
    this.flag = new Uint8Array(0);
    this.relinked = new Map();
    this.cells = new Map();
    this.grow(this.count + 512);
  }

  private grow(n: number): void {
    this.px = sized(this.px, n);
    this.py = sized(this.py, n);
    this.pz = sized(this.pz, n);
    this.flag = sized(this.flag!, n);
  }

  private nodesOf(ix: number, iz: number): number[] {
    if (!this.span(ix, iz)) return [];
    return this.sl ? this.sl : Array.from({ length: this.s1 - this.s0 }, (_, k) => this.s0 + k);
  }

  /** The places to stand in one grid cell as it is now. */
  private renode(key: number): void {
    const ix = Math.floor(key / this.nz), iz = key % this.nz, old = this.nodesOf(ix, iz);
    if (this.map.terrain && !old.length) {
      // open country has no fine nodes: only next to some may new ones appear
      let near = false;
      for (const [dx, dz] of dirs) near ||= this.span(ix + dx, iz + dz);
      if (!near) return;
    }
    const x = this.x0 + (ix + 0.5) * this.cell, z = this.z0 + (iz + 0.5) * this.cell;
    const now: number[] = [], free = old.slice();
    let changed = false;
    for (const h of this.floors(x, z)) {
      const k = free.findIndex((n) => Math.abs(this.py[n]! - h) < 0.25);
      if (k >= 0) {
        const n = free[k]!;
        free.splice(k, 1);
        if (Math.abs(this.py[n]! - h) > 0.002) {
          this.py[n] = h;
          changed = true;
        }
        now.push(n);
        continue;
      }
      if (this.count >= this.px.length) this.grow(this.count + 2048);
      const n = this.count++;
      this.px[n] = x;
      this.py[n] = h;
      this.pz[n] = z;
      this.flag![n] = 1;
      this.relinked!.set(n, { to: [], type: [] });
      this.vain.clear();
      now.push(n);
      changed = true;
    }
    for (const n of free) {
      this.flag![n]! |= 2;
      changed = true;
    }
    if (changed) this.cells!.set(key, now);
    // walls between two cells matter to links even where the cells stay as they were
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (ix + dx >= 0 && ix + dx < this.nx && iz + dz >= 0 && iz + dz < this.nz) this.dirtyLinks.add((ix + dx) * this.nz + iz + dz);
  }

  private relink(key: number): void {
    const ix = Math.floor(key / this.nz), iz = key % this.nz;
    for (const i of [...this.nodesOf(ix, iz)]) {
      const to: number[] = [], type: number[] = [];
      const add = (n: number, t: LinkType) => {
        to.push(n);
        type.push(t);
      };
      // ladders, stairs and the way out to open ground are no grid links: they stay
      this.eachLink(i, (n, t) => {
        if (t === LinkType.Ladder || (n >= this.gridCount && !(this.flag![n]! & 1)) || (n < this.gridCount && this.far(n, ix, iz))) add(n, t);
      });
      this.links(i, ix, iz, add);
      this.relinked!.set(i, { to, type });
      this.vain.clear();
      this.flag![i]! |= 1;
    }
  }

  private far(n: number, ix: number, iz: number): boolean {
    return Math.abs(Math.floor((this.px[n]! - this.x0) / this.cell) - ix) > 2 || Math.abs(Math.floor((this.pz[n]! - this.z0) / this.cell) - iz) > 2;
  }

  eachLink(i: number, f: (n: number, t: LinkType) => void): void {
    const own = this.flag && this.flag[i]! & 1 ? this.relinked!.get(i) : undefined;
    if (own) for (let k = 0; k < own.to.length; k++) f(own.to[k]!, own.type[k]!);
    else if (i + 1 < this.adjStart.length)
      for (let k = this.adjStart[i]!, e = this.adjStart[i + 1]!; k < e; k++) {
        const v = this.to[k]!;
        if ((v & 7) !== FAR) f(i + (v >> 3), v & 7);
        else {
          const u = this.to[++k]!;
          f(((v >> 3) & 0x1fff) | (((u >> 3) & 0x1fff) << 13), u & 7);
        }
      }
  }

  /** Where one gets to from a place in one go, as the map was built. */
  neighbours(i: number): number[] {
    const out: number[] = [], to = this.to;
    for (let k = this.adjStart[i]!; k < this.adjStart[i + 1]!; k++) {
      const v = to[k]!;
      if ((v & 7) !== FAR) out.push(i + (v >> 3));
      else out.push(((v >> 3) & 0x1fff) | (((to[++k]! >> 3) & 0x1fff) << 13));
    }
    return out;
  }

  pos(i: number): Vec3 {
    return { x: this.px[i]!, y: this.py[i]!, z: this.pz[i]! };
  }

  /** The nearest node at least `from` away with nothing between it and somebody standing at `p`; -1 if there is none. For whoever is caught where the nearest one is behind a wall. */
  nearestFree(p: Vec3, from: number, rings = 4): number {
    const [cx, cz] = this.cellOf(p.x, p.z);
    let best = -1, bestD = Infinity;
    for (let dx = -rings; dx <= rings; dx++)
      for (let dz = -rings; dz <= rings; dz++) {
        if (!this.span(cx + dx, cz + dz)) continue;
        for (let k = this.s0; k < this.s1; k++) {
          const n = this.sl ? this.sl[k]! : k, dy = this.py[n]! - p.y, l = Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z), d = l + Math.abs(dy) * 3;
          if (l < from || dy > 0.5 || dy < -1.2 || d >= bestD) continue;
          const to = { x: (this.px[n]! - p.x) / l, y: 0, z: (this.pz[n]! - p.z) / l };
          if (this.world.raycast({ x: p.x, y: p.y + 0.9, z: p.z }, to, l) || this.world.raycast({ x: p.x, y: p.y + 1.7, z: p.z }, to, l + 0.25)) continue;
          bestD = d;
          best = n;
        }
      }
    return best;
  }

  /** Nearest node to a point (searching neighbouring cells, preferring similar height). */
  nearest(p: Vec3, maxRing = 3): number {
    const [cx, cz] = this.cellOf(p.x, p.z);
    let best = -1;
    let bestD = Infinity;
    for (let ring = 0; ring <= maxRing; ring++) {
      for (let dx = -ring; dx <= ring; dx++)
        for (let dz = -ring; dz <= ring; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          if (!this.span(cx + dx, cz + dz)) continue;
          for (let k = this.s0; k < this.s1; k++) {
            const n = this.sl ? this.sl[k]! : k, dy = this.py[n]! - p.y;
            if (dy > 0.8) continue;
            // (a place that is shut now, inside a container just set down, only if there is no other; and one a storey below is no place
            // to set out from for somebody beside a rack that has just come up)
            const d = Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z) + Math.abs(dy) * 3 + (this.zones.length ? (this.toll(n) >= SHUT ? 50 : 0) + (dy < -2.5 ? 45 : 0) : 0);
            if (d < bestD) {
              bestD = d;
              best = n;
            }
          }
        }
      if (bestD < 50 && ring >= 1) break;
    }
    // open ground: the terrain nodes around, one with a clear way first
    if (this.coarse.length && bestD > 1.5) {
      const kx = Math.floor((p.x - this.x0) / COARSE), kz = Math.floor((p.z - this.z0) / COARSE);
      const near: { n: number; d: number }[] = [];
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const n = this.coarseAt(kx + dx, kz + dz);
          if (n < 0) continue;
          const d = Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z), dy = Math.abs(this.py[n]! - p.y);
          if (dy < 0.8 + d * 1.3) near.push({ n, d });
        }
      near.sort((a, b) => a.d - b.d);
      const free = near.find((c) => c.d < bestD && this.clearLine(p, this.pos(c.n)));
      if (free) return free.n;
      if (best < 0 && near[0]) return near[0].n;
    }
    return best;
  }

  /**
   * The way out of a place no way leads through, a gap behind a stair somebody fell into: the nearest node up to 8 m off that can be seen from
   * there (`free` between two points), so that nobody walks against a wall.
   */
  wayOut(p: Vec3, free: (a: Vec3, b: Vec3) => boolean): number {
    const [cx, cz] = this.cellOf(p.x, p.z), near: { n: number; d: number }[] = [];
    for (let dx = -16; dx <= 16; dx++)
      for (let dz = -16; dz <= 16; dz++) {
        if (!this.span(cx + dx, cz + dz)) continue;
        for (let k = this.s0; k < this.s1; k++) {
          const n = this.sl ? this.sl[k]! : k;
          if (this.alive(n) && Math.abs(this.py[n]! - p.y) < 0.8) near.push({ n, d: Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z) });
        }
      }
    near.sort((a, b) => a.d - b.d);
    const at = (y: number, q: Vec3): Vec3 => ({ x: q.x, y: q.y + y, z: q.z });
    return (near.slice(0, 60).find(({ n }) => [0.4, 1.1].every((y) => free(at(y, p), at(y, this.pos(n))))) ?? near[0])?.n ?? -1;
  }

  /** Open country: 1 = one gets there from the middle of things, 2 = one gets from there to it. Counted once, as the map was built. */
  private parts: Uint8Array | null = null;
  private link(k: number, cur: number): number {
    const v = this.to[k]!;
    return (v & 7) !== FAR ? cur + (v >> 3) : ((v >> 3) & 0x1fff) | (((this.to[k + 1]! >> 3) & 0x1fff) << 13);
  }
  private measure(): Uint8Array {
    const n = this.adjStart.length - 1, S = this.adjStart, to = this.to, m = new Uint8Array(this.px.length), q = new Int32Array(n), into = new Int32Array(n + 1);
    // the biggest piece is the one the piece with most of a few places all over the map belongs to
    let best = -1, most = 0;
    const seen = new Uint8Array(n);
    const flood = (from: number, mark: Uint8Array, bit: number, starts: Int32Array, other: Int32Array | null): number => {
      let a = 0, b = 0;
      mark[from]! |= bit;
      q[b++] = from;
      while (a < b) {
        const i = q[a++]!;
        for (let k = starts[i]!, e = starts[i + 1]!; k < e; k++) {
          const o = other ? other[k]! : this.link(k, i);
          if (!other && (to[k]! & 7) === FAR) k++;
          if (!(mark[o]! & bit)) (mark[o]! |= bit), (q[b++] = o);
        }
      }
      return b;
    };
    for (let i = 0; i < 40; i++) {
      const c = this.coarse[Math.floor(((i + 0.5) / 40) * this.coarse.length)]!;
      if (c < 0 || seen[c]) continue;
      const k = flood(c, seen, 1, S, null);
      if (k > most) (most = k), (best = c);
    }
    if (best < 0) return m;
    let e = 0;
    for (let i = 0; i < n; i++) for (let k = S[i]!; k < S[i + 1]!; k++, e++) {
      into[this.link(k, i) + 1]!++;
      if ((to[k]! & 7) === FAR) k++;
    }
    for (let i = 0; i < n; i++) into[i + 1]! += into[i]!;
    const back = new Int32Array(e), at = into.slice();
    for (let i = 0; i < n; i++) for (let k = S[i]!; k < S[i + 1]!; k++) {
      back[at[this.link(k, i)]!++] = i;
      if ((to[k]! & 7) === FAR) k++;
    }
    flood(best, m, 1, S, null);
    flood(best, m, 2, into, back);
    return m;
  }
  /** Which places hang together, worked out once for a map (a quarter of a second on the island: not in the middle of a match). */
  survey(): Uint8Array | null {
    return this.coarse.length ? (this.parts ??= this.measure()) : null;
  }

  /** False if it is certain that there is no way: somebody in the open to a place nobody gets to. (On small maps nobody asks.) */
  leads(start: number, goal: number): boolean {
    if (!this.coarse.length || start < 0 || goal < 0) return start >= 0 && goal >= 0;
    const m = (this.parts ??= this.measure());
    return m[start] !== 3 || (m[goal]! & 1) === 1;
  }

  /** Places a search went through the whole map for in vain: it need not be done again until something breaks or gives way. */
  private readonly vain = new Set<number>();
  /** So many places the last search went through. Few and nothing found: it began on a patch by itself. */
  looked = 0;

  /** A* returning node indices (start..goal) or null. `within`: a longer way than this is none (each metre counts at least once). */
  findPath(start: number, goal: number, maxIter = 60000, within = Infinity): number[] | null {
    this.looked = 0;
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [start];
    if (!this.leads(start, goal)) return null;
    // (from close by it may still go: both on the same patch by themselves)
    if (this.vain.has(goal) && Math.hypot(this.px[start]! - this.px[goal]!, this.pz[start]! - this.pz[goal]!) > 12) {
      this.looked = WHOLE;
      return null;
    }
    const n = this.px.length, flag = this.flag, to = this.to;
    if (this.gCost.length < n) {
      this.gCost = new Float32Array(n);
      this.came = new Int32Array(n);
      this.seen = new Uint32Array(n);
    }
    const id = ++this.searchId * 2, settled = id + 1;
    const g = this.gCost, came = this.came, seen = this.seen;
    const heap = new MinHeap();
    const gx = this.px[goal]!, gy = this.py[goal]!, gz = this.pz[goal]!;
    // across open country a slightly greedy search is as good and expands far fewer nodes
    const greed = this.coarse.length ? 1.15 : 1;
    const h = (i: number) => (Math.hypot(this.px[i]! - gx, this.pz[i]! - gz) + Math.abs(this.py[i]! - gy)) * greed;
    const low = !!this.map.low, wade = this.sea - WADES, swim = this.sea - SWIMS;
    g[start] = 0;
    came[start] = -1;
    seen[start] = id;
    heap.push(start, h(start));
    let iter = 0;
    while (heap.size && iter++ < maxIter) {
      const cur = heap.pop();
      if (cur === goal) {
        const path: number[] = [];
        for (let c = goal; c !== -1; c = came[c]!) path.push(c);
        return path.reverse();
      }
      if (seen[cur] === settled) continue;
      seen[cur] = settled;
      const own = flag && flag[cur]! & 1 ? this.relinked!.get(cur)! : null;
      for (let k = own ? 0 : this.adjStart[cur]!, e = own ? own.to.length : this.adjStart[cur + 1]!; k < e; k++) {
        let nn: number, t: number;
        if (own) (nn = own.to[k]!), (t = own.type[k]!);
        else {
          const v = to[k]!;
          t = v & 7;
          if (t !== FAR) nn = cur + (v >> 3);
          else {
            const u = to[++k]!;
            nn = ((v >> 3) & 0x1fff) | (((u >> 3) & 0x1fff) << 13);
            t = u & 7;
          }
        }
        if (seen[nn] === settled || (flag && flag[nn]! & 2)) continue;
        const step = Math.hypot(this.px[nn]! - this.px[cur]!, this.pz[nn]! - this.pz[cur]!) + Math.abs(this.py[nn]! - this.py[cur]!) * 0.5;
        const cost = step * (t === LinkType.Jump ? 2.5 : t === LinkType.Swim ? 3 : t === LinkType.Drop ? 1.3 : t === LinkType.Ladder ? 1.6 : 1) * (this.py[nn]! < wade ? (this.py[nn]! < swim ? 2.6 : 1.7) : 1);
        // (already reached at less than the bare step from here costs)
        if (seen[nn] === id && g[cur]! + cost >= g[nn]!) continue;
        const ng = g[cur]! + (low && this.head(this.px[nn]!, this.py[nn]!, this.pz[nn]!) < 1.5 ? cost * 1.6 : cost) + (this.zones.length ? this.toll(nn) : 0);
        if (seen[nn] !== id || ng < g[nn]!) {
          seen[nn] = id;
          g[nn] = ng;
          came[nn] = cur;
          const f = ng + h(nn);
          if (f <= within) heap.push(nn, f);
        }
      }
    }
    this.looked = iter;
    if (iter >= WHOLE && within === Infinity && (iter >= 60000 || !heap.size)) this.vain.add(goal);
    return null;
  }

  linkType(a: number, b: number): LinkType {
    if (a < 0 || a >= this.count) return LinkType.Walk;
    if (this.flag && this.flag[a]! & 1) {
      const own = this.relinked!.get(a)!, k = own.to.indexOf(b);
      return k < 0 ? LinkType.Walk : (own.type[k] as LinkType);
    }
    let kind = -1;
    this.eachLink(a, (n, t) => {
      if (n === b && kind < 0) kind = t;
    });
    return kind < 0 ? LinkType.Walk : (kind as LinkType);
  }

  /**
   * Remove intermediate waypoints where a straight walk is possible. The end of each leg is found by doubling and halving: testing
   * every longer leg in turn walked the same metres again and again. Every leg that stays was tested itself.
   */
  smooth(path: number[]): number[] {
    if (path.length <= 2) return path;
    const out = [path[0]!], last = path.length - 1;
    const far = (a: number, b: number) => this.coarse.length > 0 && Math.hypot(this.px[path[b]!]! - this.px[path[a]!]!, this.pz[path[b]!]! - this.pz[path[a]!]!) > 48;
    let at = 0;
    while (at < last) {
      // as far as one only walks (a ladder or a jump begins and ends at its own node)
      let end = at + 1;
      if (this.linkType(path[at]!, path[end]!) === LinkType.Walk) while (end < last && this.linkType(path[end]!, path[end + 1]!) === LinkType.Walk && !far(at, end + 1)) end++;
      let ok = at + 1, bad = end + 1;
      for (let step = 2; ok < end && bad > end; step *= 2) {
        const to = Math.min(end, at + step);
        if (this.straightWalkable(path[at]!, path[to]!)) ok = to;
        else bad = to;
      }
      while (bad - ok > 1) {
        const mid = (ok + bad) >> 1;
        if (this.straightWalkable(path[at]!, path[mid]!)) ok = mid;
        else bad = mid;
      }
      out.push(path[ok]!);
      at = ok;
    }
    return out;
  }

  private straightWalkable(a: number, b: number): boolean {
    return this.lineWalkable(this.px[a]!, this.py[a]!, this.pz[a]!, this.px[b]!, this.py[b]!, this.pz[b]!);
  }

  /** Whether a player at `from` can walk in a straight line to `to` (nav floor + body clearance). */
  clearLine(from: Vec3, to: Vec3): boolean {
    return this.lineWalkable(from.x, from.y, from.z, to.x, to.y, to.z);
  }

  private lineWalkable(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / Math.min(0.5, this.cell * 0.5));
    const terrain = this.world.terrain;
    let lastY = ay;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      let ok = false;
      if (terrain) {
        // on the ground: no nav cell needed, the slope decides
        const g = terrain.floorAt(x, z), rise = g - lastY;
        if (rise <= (d / steps) * MAX_CLIMB + 0.05 && rise >= -0.75) {
          if (g < terrain.waterAt(x, z) - SWIM_AT) return false; // do not cut across deep water
          lastY = g;
          ok = true;
        }
      }
      const cx = Math.floor((x - this.x0) / this.cell), cz = Math.floor((z - this.z0) / this.cell);
      if ((!ok || this.world.overlaps(x - 0.05, lastY + 0.02, z - 0.05, x + 0.05, lastY + 0.5, z + 0.05)) && this.span(cx, cz)) {
        ok = false;
        for (let k = this.s0; k < this.s1; k++) {
          const h = this.py[this.sl ? this.sl[k]! : k]!;
          if (Math.abs(h - lastY) <= 0.6) {
            lastY = h;
            ok = true;
            break;
          }
        }
      }
      if (!ok) return false;
      // the player's body must fit along the shortcut, not just the nav cells under it (a cut
      // past a door frame or a crate corner snags the capsule)
      const c = terrain ? Math.max(this.clear, 0.36) : this.clear;
      if (this.world.overlaps(x - c, lastY + 0.56, z - c, x + c, lastY + this.head(x, lastY, z), z + c)) return false;
    }
    return Math.abs(lastY - by) <= 0.6;
  }

  /** Random node within radius of a point. */
  randomNear(p: Vec3, radius: number, rnd: () => number): number {
    for (let tries = 0; tries < 20; tries++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
      const n = this.nearest({ x: p.x + Math.cos(a) * r, y: p.y + 0.5, z: p.z + Math.sin(a) * r }, 2);
      if (n >= 0) return n;
    }
    return this.nearest(p);
  }
}

/** What a place costs that nobody can stand on (machines.ts, zones). */
export const SHUT = 100;

/** Whether one has to duck at a place, a step before it and after it as well. */
export function ducks(map: MapDef, p: Vec3): boolean {
  return !!map.low?.some((b) => p.x > b.min.x - 0.7 && p.x < b.max.x + 0.7 && p.z > b.min.z - 0.1 && p.z < b.max.z + 0.1 && p.y > b.min.y - 0.4 && p.y < b.max.y);
}

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.ids.length;
  }
  push(id: number, key: number): void {
    this.ids.push(id);
    this.keys.push(key);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p]! <= this.keys[i]!) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.ids[0]!;
    const lastId = this.ids.pop()!;
    const lastKey = this.keys.pop()!;
    if (this.ids.length) {
      this.ids[0] = lastId;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.ids.length && this.keys[l]! < this.keys[m]!) m = l;
        if (r < this.ids.length && this.keys[r]! < this.keys[m]!) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const ti = this.ids[a]!, tk = this.keys[a]!;
    this.ids[a] = this.ids[b]!;
    this.keys[a] = this.keys[b]!;
    this.ids[b] = ti;
    this.keys[b] = tk;
  }
}
