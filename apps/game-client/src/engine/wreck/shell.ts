/**
 * What is left of walls, floors, posts and railings, as vertex data in world coordinates. Works
 * from the state of the simulation alone, so it looks the same whoever fired and whenever somebody
 * joined.
 */
import { PLANE, type Aabb, type Box, type BreakPlan, type CollisionWorld, type MapBox, type MapDef, type PartBox, type Thing, type ThingState } from '@frontline/game-core';
import type { MapRenderer } from '../mapRenderer';
import { newChunk, pushFace, skinVertex, type Chunk, type FaceSkin } from '../world/boxMesh';
import { brokenLook, repeatOf } from './looks';
import { breakPanel, rnd, rod, Soup, type PanelGeo } from './panel';

/** lit: has its place in the light picture. skin: dressed like any surface, light from the probes. core: a broken face. */
export type PartKind = 'lit' | 'skin' | 'core';

/** Vertex data by material. */
export class Bag {
  readonly chunks = new Map<string, Chunk>();
  at(kind: PartKind, vis: string): Chunk {
    const k = `${kind}|${vis}`;
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, (c = newChunk(k, vis)));
    return c;
  }
}

/** What an event tells beyond the state: which way each cell was pushed, how much soot lies on the two sides. */
export interface Traces {
  push: Int8Array | null;
  soot: [number, number];
}
export const NO_TRACES: Traces = { push: null, soot: [0, 0] };

type V3 = [number, number, number];
const AX = ['x', 'y', 'z'] as const, IDX = { x: 0, y: 1, z: 2 } as const;
/** Faces (indices into FACES) by thin axis: at w = 0, at w = T, and the narrow sides low u, high u, low v, high v. */
const SIDES = [
  { low: 1, high: 0, rim: [5, 4, 3, 2] },
  { low: 3, high: 2, rim: [1, 0, 5, 4] },
  { low: 5, high: 4, rim: [1, 0, 3, 2] },
] as const;

/** Axes of a panel in the world: where its u, v and w run. */
export interface Frame {
  o: V3;
  i: V3;
}
const WORLD: Frame = { o: [0, 0, 0], i: [0, 1, 2] };
export const frameOf = (th: Thing): Frame => {
  const [u, v] = PLANE[th.thin];
  return { o: [th.min.x, th.min.y, th.min.z], i: [IDX[u], IDX[v], th.thin] };
};

export class Shell {
  /** Faces (bits) of boxes that were built in and have come to light. */
  private readonly exposed = new Map<number, number>();

  constructor(private readonly r: MapRenderer, private readonly map: MapDef, private readonly plan: BreakPlan) {}

  /** Adds panel geometry. With a skin the picture comes from the place at depth `w` (null: from where the corner is). */
  private pour(s: Soup, c: Chunk, f: Frame, skin: FaceSkin | null, w: number | null): void {
    if (!s.corners) return;
    const base = c.pos.length / 3, L = this.r.light, [iu, iv, iw] = f.i, p: V3 = [0, 0, 0], n: V3 = [0, 0, 0], a: V3 = [0, 0, 0], m = 1 / repeatOf(c.vis);
    for (let i = 0; i < s.corners; i++) {
      p[iu] = f.o[iu] + s.pos[i * 3]!;
      p[iv] = f.o[iv] + s.pos[i * 3 + 1]!;
      p[iw] = f.o[iw] + s.pos[i * 3 + 2]!;
      n[iu] = s.nrm[i * 3]!;
      n[iv] = s.nrm[i * 3 + 1]!;
      n[iw] = s.nrm[i * 3 + 2]!;
      const k = s.shade[i]!;
      if (skin) {
        if (w !== null) {
          a[iu] = f.o[iu] + s.at[i * 2]!;
          a[iv] = f.o[iv] + s.at[i * 2 + 1]!;
          a[iw] = f.o[iw] + w;
        } else (a[0] = p[0]), (a[1] = p[1]), (a[2] = p[2]);
        skinVertex(c, skin, L, a[0], a[1], a[2], k, p, n);
      } else {
        c.pos.push(p[0], p[1], p[2]);
        c.nrm.push(n[0], n[1], n[2]);
        c.uv.push(s.at[i * 2]! * m, s.at[i * 2 + 1]! * m);
        c.col.push(k, k, k);
      }
      c.min.minimizeInPlaceFromFloats(p[0], p[1], p[2]);
      c.max.maximizeInPlaceFromFloats(p[0], p[1], p[2]);
    }
    // the side the normals point to is the front
    const P = c.pos, N = c.nrm;
    for (let t = 0; t < s.idx.length; t += 3) {
      const i = (base + s.idx[t]!) * 3, j = (base + s.idx[t + 1]!) * 3, k = (base + s.idx[t + 2]!) * 3;
      const ax = P[j]! - P[i]!, ay = P[j + 1]! - P[i + 1]!, az = P[j + 2]! - P[i + 2]!, bx = P[k]! - P[i]!, by = P[k + 1]! - P[i + 1]!, bz = P[k + 2]! - P[i + 2]!;
      const d = (ay * bz - az * by) * (N[i]! + N[j]! + N[k]!) + (az * bx - ax * bz) * (N[i + 1]! + N[j + 1]! + N[k + 1]!) + (ax * by - ay * bx) * (N[i + 2]! + N[j + 2]! + N[k + 2]!);
      if (d < 0) c.idx.push(i / 3, j / 3, k / 3);
      else c.idx.push(i / 3, k / 3, j / 3);
    }
  }

  // ------------------------------------------------------------------------------ walls and floors
  /** A wall, floor, pane or covering with holes in it. */
  wall(s: ThingState, t: Traces, coarse: number, bag: Bag): PanelGeo {
    return this.panel(s.th, s.mask!, s.th.nu, s.th.nv, t, coarse, bag);
  }

  /**
   * A piece that came out of a wall or floor: cells u0..u1 and v0..v1 with a broken edge all round,
   * dressed as it was in the wall. Returns its middle.
   */
  piece(th: Thing, u0: number, v0: number, u1: number, v1: number, coarse: number, bag: Bag): V3 {
    const [u, v] = PLANE[th.thin], du = (th.max[u] - th.min[u]) / th.nu, dv = (th.max[v] - th.min[v]) / th.nv, nu = u1 - u0 + 3, nv = v1 - v0 + 3;
    const mask = new Uint8Array(nu * nv).fill(1), min = { ...th.min }, max = { ...th.max };
    for (let y = 1; y < nv - 1; y++) mask.fill(0, y * nu + 1, y * nu + nu - 1);
    min[u] += (u0 - 1) * du;
    max[u] = min[u] + nu * du;
    min[v] += (v0 - 1) * dv;
    max[v] = min[v] + nv * dv;
    this.panel({ ...th, id: th.id * 31 + v0 * 7 + u0, min, max }, mask, nu, nv, NO_TRACES, coarse, bag, true);
    return [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2];
  }

  private panel(th: Thing, mask: Uint8Array, nu: number, nv: number, t: Traces, coarse: number, bag: Bag, all = false): PanelGeo {
    const i = th.boxes[0]!, f = frameOf(th), F = SIDES[th.thin], [u, v] = PLANE[th.thin], w = AX[th.thin];
    const T = th.max[w] - th.min[w], lo = this.r.faceSkin(i, F.low), hi = this.r.faceSkin(i, F.high);
    const { look, joints } = brokenLook(th, lo.vis === 'brick' ? lo.vis : hi.vis, T);
    const scale = hi.vis === joints ? hi.scale : lo.vis === joints ? lo.scale : 1 / repeatOf(joints);
    const g = breakPanel({ U: th.max[u] - th.min[u], V: th.max[v] - th.min[v], T, nu, nv, mask, u0: th.min[u], v0: th.min[v], scale, seed: th.id * 13 + 7, look, push: t.push, soot: t.soot, coarse });
    const side = (s: Soup, k: number, skin: FaceSkin, at: number | null) => {
      const seen = this.r.faceSeen(i, k);
      if (all || seen || ((this.exposed.get(i) ?? 0) >> k) & 1) this.pour(s, bag.at(seen ? 'lit' : 'skin', skin.vis), f, skin, at);
    };
    side(g.low, F.low, lo, 0);
    side(g.high, F.high, hi, T);
    F.rim.forEach((k, n) => side(g.rim[n]!, k, this.r.faceSkin(i, k), null));
    for (const [vis, s] of g.core) this.pour(s, bag.at('core', vis), f, null, null);
    return g;
  }

  /** A post or beam that is gone leaves a stump at each end that is still held. */
  stump(th: Thing, world: CollisionWorld, t: Traces, coarse: number, bag: Bag): void {
    const [u, v] = PLANE[th.thin], along = th.max[u] - th.min[u] > th.max[v] - th.min[v], ax = along ? u : v, len = th.max[ax] - th.min[ax];
    const n = Math.max(3, Math.round(len / 0.34)), mask = new Uint8Array(n).fill(1);
    if (this.held(th, ax, 0, world)) mask[0] = 0;
    if (this.held(th, ax, 1, world)) mask[n - 1] = 0;
    if (mask[0] && mask[n - 1]) return;
    this.panel(th, mask, along ? n : 1, along ? 1 : n, { push: null, soot: t.soot }, coarse, bag);
  }

  private held(th: Thing, ax: 'x' | 'y' | 'z', end: 0 | 1, world: CollisionWorld): boolean {
    const a = { ...th.min }, b = { ...th.max };
    for (const k of AX) {
      const e = (th.max[k] - th.min[k]) * 0.2;
      a[k] += e;
      b[k] -= e;
    }
    if (end) (a[ax] = th.max[ax] + 0.004), (b[ax] = th.max[ax] + 0.09);
    else (a[ax] = th.min[ax] - 0.09), (b[ax] = th.min[ax] - 0.004);
    if (ax === 'y' && !end && this.map.terrain && this.map.terrain.heightAt((a.x + b.x) / 2, (a.z + b.z) / 2) > th.min.y - 0.3) return true;
    return world.query(a.x, a.y, a.z, b.x, b.y, b.z, near).some((o) => this.carries(o));
  }

  /** Part of the building: not furniture, not a heap. */
  private carries(o: Box): boolean {
    const m = o as MapBox, t = (o as PartBox).thing;
    return t !== undefined ? t >= 0 && t < this.plan.pieceBase : m.piece === undefined && m.prop === undefined && m.role !== 'deco';
  }

  // ------------------------------------------------------------------------------- faces laid bare
  /**
   * Faces of other parts that only come to light now that something beside them is gone.
   * Returns the boxes with new ones.
   */
  expose(a: Aabb, own: number): number[] {
    const e = 0.02, out: number[] = [];
    for (const i of this.plan.boxes.query(a.min.x - e, a.min.y - e, a.min.z - e, a.max.x + e, a.max.y + e, a.max.z + e)) {
      const b = this.map.boxes[i]!;
      if (i === own || b.vis === 'invisible' || b.far) continue;
      const was = this.exposed.get(i) ?? 0;
      let bits = was;
      for (let k = 0; k < 6; k++) {
        if ((bits >> k) & 1 || this.r.faceSeen(i, k)) continue;
        const x = AX[k >> 1]!, at = k & 1 ? b.min[x] : b.max[x];
        if (at < a.min[x] - e || at > a.max[x] + e) continue;
        if (AX.every((y) => y === x || Math.min(b.max[y], a.max[y]) - Math.max(b.min[y], a.min[y]) > 0.01)) bits |= 1 << k;
      }
      if (bits !== was) {
        this.exposed.set(i, bits);
        out.push(i);
      }
    }
    return out;
  }

  /** The newly visible faces of a box that is itself whole. */
  bare(i: number, bag: Bag): void {
    const bits = this.exposed.get(i) ?? 0;
    for (let k = 0; k < 6; k++)
      if ((bits >> k) & 1) {
        const skin = this.r.faceSkin(i, k);
        if (skin.w > 1e-3 && skin.h > 1e-3) pushFace(bag.at('skin', skin.vis), skin, null);
      }
  }

  // ------------------------------------------------------------------------------- bars and trims
  private readonly strips = new Map<number, { ax: 0 | 1 | 2; n: number; dead: Uint8Array; left: number }>();

  /**
   * Bars, trims and other parts without collision go with whatever they were fixed to, a hand's
   * breadth at a time. Looks at everything around a changed area again; returns the boxes that changed.
   */
  trims(a: Aabb, world: CollisionWorld): number[] {
    const e = 0.12, out: number[] = [];
    for (const i of this.plan.boxes.query(a.min.x - e, a.min.y - e, a.min.z - e, a.max.x + e, a.max.y + e, a.max.z + e).slice()) {
      const b = this.map.boxes[i]!;
      if (!b.noCollide || b.far || b.vis === 'invisible' || b.role === 'stairs') continue;
      let s = this.strips.get(i);
      if (!s) {
        const d: V3 = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z], ax = d[0] >= d[1] && d[0] >= d[2] ? 0 : d[1] >= d[2] ? 1 : 2;
        const n = Math.min(400, Math.max(1, Math.round(d[ax] / 0.25)));
        this.strips.set(i, (s = { ax, n, dead: new Uint8Array(n), left: n }));
      }
      const k = AX[s.ax]!, seg = (b.max[k] - b.min[k]) / s.n, q = { min: { ...b.min }, max: { ...b.max } };
      let changed = false;
      for (let j = Math.max(0, Math.floor((a.min[k] - e - b.min[k]) / seg)); j < s.n && b.min[k] + j * seg < a.max[k] + e; j++) {
        q.min[k] = b.min[k] + j * seg;
        q.max[k] = q.min[k] + seg;
        // what hung in the air from the start stays
        const dead = !this.touches(q, world) && this.touches(q, this.r.base) ? 1 : 0;
        if (dead === s.dead[j]) continue;
        s.dead[j] = dead;
        s.left += dead ? -1 : 1;
        changed = true;
      }
      if (changed) out.push(i);
    }
    return out;
  }

  private touches(q: Aabb, world: CollisionWorld): boolean {
    const e = 0.055, T = this.map.terrain;
    if (T && T.heightAt((q.min.x + q.max.x) / 2, (q.min.z + q.max.z) / 2) > q.min.y - e) return true;
    return world.query(q.min.x - e, q.min.y - e, q.min.z - e, q.max.x + e, q.max.y + e, q.max.z + e, near).some((o) => this.carries(o));
  }

  /** Whether a bar or trim is still as it was built. */
  whole(i: number): boolean {
    const s = this.strips.get(i);
    return !s || s.left === s.n;
  }

  /** What is left of a bar or trim. */
  strip(i: number, bag: Bag): void {
    const s = this.strips.get(i)!, b = this.map.boxes[i]!, k = AX[s.ax]!, seg = (b.max[k] - b.min[k]) / s.n;
    const [p, q] = [AX[(s.ax + 1) % 3]!, AX[(s.ax + 2) % 3]!], thick = Math.min(b.max[p] - b.min[p], b.max[q] - b.min[q]), bar = METAL.has(b.vis) && Math.max(b.max[p] - b.min[p], b.max[q] - b.min[q]) < 0.11;
    for (let j = 0; j < s.n; j++) {
      if (s.dead[j]) continue;
      let e = j;
      while (e + 1 < s.n && !s.dead[e + 1]) e++;
      const a0 = j * seg + (j ? (rnd(i, j, 1) - 0.5) * seg * 0.5 : 0), a1 = (e + 1) * seg + (e + 1 < s.n ? (rnd(i, e, 2) - 0.5) * seg * 0.5 : 0);
      for (let f = 0; f < 6; f++) {
        const across = f >> 1 === s.ax;
        if (across && (f & 1 ? j > 0 : e + 1 < s.n)) continue;
        if (!this.r.faceSeen(i, f)) continue;
        const skin = this.r.faceSkin(i, f), c = bag.at('lit', skin.vis);
        if (across) pushFace(c, skin, this.r.light);
        // the strip runs along s on ±y (x) and ±z (x), ±x (z); along t where it stands upright or lies along z on ±y
        else if (s.ax === 1 || (s.ax === 2 && f >> 1 === 1)) pushFace(c, skin, this.r.light, 0, a0, skin.w, a1);
        else pushFace(c, skin, this.r.light, a0, 0, a1, skin.h);
      }
      for (const end of [0, 1] as const) {
        if (end ? e + 1 >= s.n : j === 0) continue;
        const at: V3 = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2], dir = end ? 1 : -1;
        at[s.ax] = b.min[k] + (end ? a1 : a0);
        const soup = new Soup();
        if (bar) {
          // torn metal: the end is bent away
          const len = 0.05 + 0.16 * rnd(i, j, 3), side = [(rnd(i, j, 4) - 0.5) * 1.6, (rnd(i, j, 5) - 0.6) * 1.6], pts: V3[] = [];
          for (const t of [-0.15, 0, 0.35, 0.7, 1]) {
            const o: V3 = [...at];
            o[s.ax] += dir * len * t * (1 - 0.25 * Math.max(0, t));
            o[(s.ax + 1) % 3] += side[0]! * len * Math.max(0, t) ** 2 * 0.7;
            o[(s.ax + 2) % 3] += side[1]! * len * Math.max(0, t) ** 2 * 0.7;
            pts.push(o);
          }
          rod(soup, pts, thick * 0.52, 6, 0.8, 0.75);
          this.pour(soup, bag.at('core', b.vis), WORLD, null, null);
        } else {
          const n: V3 = [0, 0, 0], c = [0, 1, 2, 3].map((m): V3 => {
            const o: V3 = [...at];
            o[(s.ax + 1) % 3] = m === 1 || m === 2 ? b.max[p] : b.min[p];
            o[(s.ax + 2) % 3] = m > 1 ? b.max[q] : b.min[q];
            return o;
          });
          n[s.ax] = dir;
          soup.poly(c, n, 0.8, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]);
          this.pour(soup, bag.at('core', b.mat === 'wood' ? 'core_wood' : METAL.has(b.vis) ? 'core_steel' : 'core_plaster'), WORLD, null, null);
        }
      }
      j = e;
    }
  }

  clear(): void {
    this.exposed.clear();
    this.strips.clear();
  }
}

const METAL: ReadonlySet<string> = new Set(['rail', 'steel_dark', 'steel_yellow', 'pipe', 'grate', 'superstructure', 'wagon', 'wagon_alt', 'corrugated']);
const near: Box[] = [];
