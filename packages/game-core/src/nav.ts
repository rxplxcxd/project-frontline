import type { Vec3 } from './math.js';
import { BoxFlag, type Box, type CollisionWorld } from './world.js';
import type { MapDef } from './maps/types.js';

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
}

const tmpQ: Box[] = [];

export class NavGrid {
  readonly cell: number;
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  readonly px: number[] = [];
  readonly py: number[] = [];
  readonly pz: number[] = [];
  /** adjacency: for node i -> list of [neighbor, linkType] packed */
  readonly adj: Int32Array[] = [];
  readonly linkTypes: Uint8Array[] = [];
  private cells = new Map<number, number[]>();

  /** Clearance radius a node and a link need (fine grids can afford the full player width). */
  private readonly clear: number;

  constructor(private world: CollisionWorld, map: MapDef, cell = map.navCell ?? 1.0) {
    this.cell = cell;
    this.clear = cell <= 0.6 ? 0.3 : 0.2;
    this.x0 = map.bounds.min.x;
    this.z0 = map.bounds.min.z;
    this.nx = Math.ceil((map.bounds.max.x - map.bounds.min.x) / cell);
    this.nz = Math.ceil((map.bounds.max.z - map.bounds.min.z) / cell);
    this.build(map);
  }

  private key(ix: number, iz: number): number {
    return ix * 10000 + iz;
  }

  cellOf(x: number, z: number): [number, number] {
    return [Math.floor((x - this.x0) / this.cell), Math.floor((z - this.z0) / this.cell)];
  }

  private build(map: MapDef): void {
    const w = this.world;
    const r = 0.3;
    const tmpAdj: { n: number; t: LinkType }[][] = [];
    for (let ix = 0; ix < this.nx; ix++) {
      for (let iz = 0; iz < this.nz; iz++) {
        const x = this.x0 + (ix + 0.5) * this.cell;
        const z = this.z0 + (iz + 0.5) * this.cell;
        const col = w.query(x - r, map.bounds.min.y, z - r, x + r, map.bounds.max.y, z + r);
        const tops: number[] = [];
        for (const b of col) {
          if (b.flags & (BoxFlag.NO_WALK | BoxFlag.INVISIBLE)) continue;
          // the box must contain the cell centre
          if (b.max.x < x || b.min.x > x || b.max.z < z || b.min.z > z) continue;
          tops.push(b.max.y);
        }
        tops.sort((a, b) => b - a);
        const uniq: number[] = [];
        for (const h of tops) if (!uniq.some((t) => Math.abs(t - h) < 0.3)) uniq.push(h);
        for (const h of uniq) {
          const c = this.clear;
          if (w.overlaps(x - c, h + 0.5, z - c, x + c, h + 1.78, z + c)) continue;
          // the standing space itself must be free (rejects tops buried under slabs). The next
          // step of a flight may overlap it: a point exactly on a step edge is still on the stair.
          if (w.query(x - 0.01, h + 0.03, z - 0.01, x + 0.01, h + 0.45, z + 0.01, tmpQ).some((b) => b.max.y > h + 0.3)) continue;
          const id = this.px.length;
          this.px.push(x);
          this.py.push(h);
          this.pz.push(z);
          tmpAdj.push([]);
          const k = this.key(ix, iz);
          let arr = this.cells.get(k);
          if (!arr) this.cells.set(k, (arr = []));
          arr.push(id);
        }
      }
    }
    // edges
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
    for (let i = 0; i < this.px.length; i++) {
      const [ix, iz] = this.cellOf(this.px[i]!, this.pz[i]!);
      for (const [dx, dz] of dirs) {
        const ns = this.cells.get(this.key(ix + dx, iz + dz));
        if (!ns) continue;
        for (const j of ns) {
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
            if (w.overlaps(mx - c, hi + 0.5, mz - c, mx + c, hi + 1.78, mz + c)) continue;
            const g = w.groundHeight(mx, mz, hi + 0.1, Math.abs(dy) + 0.5, 0.05);
            if (g === null) continue;
            if (diag) {
              // avoid cutting corners
              const ax = this.px[i]! + dx * this.cell * 0.5, az = this.pz[i]!;
              const bx = this.px[i]!, bz = this.pz[i]! + dz * this.cell * 0.5;
              const c = this.clear;
              if (w.overlaps(ax - c, hi + 0.3, az - c, ax + c, hi + 1.5, az + c)) continue;
              if (w.overlaps(bx - c, hi + 0.3, bz - c, bx + c, hi + 1.5, bz + c)) continue;
            }
            tmpAdj[i]!.push({ n: j, t: LinkType.Walk });
          } else if (dy > 0.55 && dy <= 1.5 && !diag) {
            // mantle up: need clearance above start for the jump
            // (from above step height: ballast or a kerb under the take-off spot is no obstacle)
            if (w.overlaps(this.px[i]! - r, this.py[i]! + 0.56, this.pz[i]! - r, this.px[i]! + r, this.py[j]! + 1.75, this.pz[i]! + r)) continue;
            tmpAdj[i]!.push({ n: j, t: LinkType.Jump });
          } else if (dy < -0.55 && dy >= -3.2 && !diag) {
            // the whole fall column must be free up to a standing head above the ledge, and the
            // ledge edge itself too (stepping off a stair under a low ceiling hits the head)
            if (w.overlaps(this.px[j]! - r, this.py[j]! + 0.56, this.pz[j]! - r, this.px[j]! + r, this.py[i]! + 1.75, this.pz[j]! + r)) continue;
            if (w.overlaps(mx - r, this.py[i]! + 0.5, mz - r, mx + r, this.py[i]! + 1.75, mz + r)) continue;
            tmpAdj[i]!.push({ n: j, t: LinkType.Drop });
          }
        }
      }
      // mantles and drops through a doorway or over a wall top: with fine cells the nodes either
      // side of a threshold (a boxcar door, a ledge with a lip) are two cells apart, the one
      // between them holding no node at all
      if (this.cell < 0.75) {
        for (const [dx, dz] of dirs) {
          if (dx !== 0 && dz !== 0) continue;
          const ns = this.cells.get(this.key(ix + 2 * dx, iz + 2 * dz));
          if (!ns) continue;
          const between = this.cells.get(this.key(ix + dx, iz + dz)) ?? [];
          for (const j of ns) {
            const yi = this.py[i]!, yj = this.py[j]!, dy = yj - yi;
            const up = dy > 0.55 && dy <= 1.5, down = dy < -0.55 && dy >= -3.2;
            if (!up && !down) continue;
            if (between.some((b) => Math.abs(this.py[b]! - yi) < 0.6 || Math.abs(this.py[b]! - yj) < 0.6)) continue;
            const hi = Math.max(yi, yj);
            const mx = (this.px[i]! + this.px[j]!) / 2, mz = (this.pz[i]! + this.pz[j]!) / 2;
            // the body passes over the threshold at the high level, and the column at the low
            // node must be free up to a head above the high one
            if (w.overlaps(mx - r, hi + 0.1, mz - r, mx + r, hi + 1.75, mz + r)) continue;
            const lx = up ? this.px[i]! : this.px[j]!, lz = up ? this.pz[i]! : this.pz[j]!, ly = Math.min(yi, yj);
            if (w.overlaps(lx - r, ly + 0.56, lz - r, lx + r, hi + 1.75, lz + r)) continue;
            tmpAdj[i]!.push({ n: j, t: up ? LinkType.Jump : LinkType.Drop });
          }
        }
      }
    }
    // ladders: link the node in front of the foot to the node behind the top edge
    for (const v of w.volumes) {
      if (v.kind !== 'ladder' || !v.normal) continue;
      const n = v.normal;
      const cx = (v.min.x + v.max.x) / 2, cz = (v.min.z + v.max.z) / 2;
      const wx = n.x > 0 ? v.min.x : n.x < 0 ? v.max.x : cx, wz = n.z > 0 ? v.min.z : n.z < 0 ? v.max.z : cz;
      const top = v.max.y - 0.05;
      const lo = this.nearest({ x: wx + n.x * 0.9, y: v.min.y + 0.3, z: wz + n.z * 0.9 }, 1);
      const hi = this.nearest({ x: wx - n.x * 0.9, y: top + 0.3, z: wz - n.z * 0.9 }, 1);
      if (lo < 0 || hi < 0 || lo === hi) continue;
      if (Math.abs(this.py[lo]! - v.min.y) > 0.4 || Math.abs(this.py[hi]! - top) > 0.4) continue;
      tmpAdj[lo]!.push({ n: hi, t: LinkType.Ladder });
      tmpAdj[hi]!.push({ n: lo, t: LinkType.Ladder });
    }
    for (const list of tmpAdj) {
      this.adj.push(Int32Array.from(list.map((l) => l.n)));
      this.linkTypes.push(Uint8Array.from(list.map((l) => l.t)));
    }
  }

  get size(): number {
    return this.px.length;
  }

  pos(i: number): Vec3 {
    return { x: this.px[i]!, y: this.py[i]!, z: this.pz[i]! };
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
          const ns = this.cells.get(this.key(cx + dx, cz + dz));
          if (!ns) continue;
          for (const n of ns) {
            const dy = this.py[n]! - p.y;
            if (dy > 0.8) continue;
            const d = Math.hypot(this.px[n]! - p.x, this.pz[n]! - p.z) + Math.abs(dy) * 3;
            if (d < bestD) {
              bestD = d;
              best = n;
            }
          }
        }
      if (best >= 0 && ring >= 1) break;
    }
    return best;
  }

  /** A* returning node indices (start..goal) or null. */
  findPath(start: number, goal: number, maxIter = 60000): number[] | null {
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [start];
    const n = this.px.length;
    const g = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new MinHeap();
    const gx = this.px[goal]!, gy = this.py[goal]!, gz = this.pz[goal]!;
    const h = (i: number) => Math.hypot(this.px[i]! - gx, this.pz[i]! - gz) + Math.abs(this.py[i]! - gy);
    g[start] = 0;
    heap.push(start, h(start));
    let iter = 0;
    while (heap.size && iter++ < maxIter) {
      const cur = heap.pop();
      if (cur === goal) {
        const path: number[] = [];
        for (let c = goal; c !== -1; c = came[c]!) path.push(c);
        return path.reverse();
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const nb = this.adj[cur]!;
      const lt = this.linkTypes[cur]!;
      for (let k = 0; k < nb.length; k++) {
        const nn = nb[k]!;
        if (closed[nn]) continue;
        const step = Math.hypot(this.px[nn]! - this.px[cur]!, this.pz[nn]! - this.pz[cur]!) + Math.abs(this.py[nn]! - this.py[cur]!) * 0.5;
        const cost = step * (lt[k] === LinkType.Jump ? 2.5 : lt[k] === LinkType.Drop ? 1.3 : lt[k] === LinkType.Ladder ? 1.6 : 1);
        const ng = g[cur]! + cost;
        if (ng < g[nn]!) {
          g[nn] = ng;
          came[nn] = cur;
          heap.push(nn, ng + h(nn));
        }
      }
    }
    return null;
  }

  linkType(a: number, b: number): LinkType {
    const nb = this.adj[a];
    if (!nb) return LinkType.Walk;
    for (let k = 0; k < nb.length; k++) if (nb[k] === b) return this.linkTypes[a]![k] as LinkType;
    return LinkType.Walk;
  }

  /** Remove intermediate waypoints where a straight walk is possible. */
  smooth(path: number[]): number[] {
    if (path.length <= 2) return path;
    const out = [path[0]!];
    let anchor = 0;
    for (let i = 2; i < path.length; i++) {
      const lt = this.linkType(path[i - 1]!, path[i]!);
      if (lt !== LinkType.Walk || !this.straightWalkable(path[anchor]!, path[i]!)) {
        out.push(path[i - 1]!);
        anchor = i - 1;
      }
    }
    out.push(path[path.length - 1]!);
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
    let lastY = ay;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const [cx, cz] = this.cellOf(x, z);
      const ns = this.cells.get(this.key(cx, cz));
      if (!ns) return false;
      let ok = false;
      for (const n of ns) {
        if (Math.abs(this.py[n]! - lastY) <= 0.6) {
          lastY = this.py[n]!;
          ok = true;
          break;
        }
      }
      if (!ok) return false;
      // the player's body must fit along the shortcut, not just the nav cells under it (a cut
      // past a door frame or a crate corner snags the capsule)
      const c = this.clear;
      if (this.world.overlaps(x - c, lastY + 0.56, z - c, x + c, lastY + 1.78, z + c)) return false;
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
