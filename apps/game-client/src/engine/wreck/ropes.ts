/** Cables that snap: both ends whip back, fall and hang from their posts. */
import type { CollisionWorld, Thing } from '@frontline/game-core';
import { Mesh, MeshBuilder, Vector3 } from '../babylon';
import type { ViewParts } from './view';

interface End {
  /** Points from the post to the loose end, and where they were a step before. */
  p: Vector3[];
  q: Vector3[];
  /** The curve through the points, as it is drawn. */
  line: Vector3[];
  gap: number;
  floor: Float32Array;
  tube: Mesh;
  t: number;
  look: number;
}

const G = 21;
const STEP = 1 / 90;
const R = 0.022;
const FINE = 3;

/** A smooth curve through the points (Catmull-Rom), FINE parts between two of them. */
function smooth(p: Vector3[], out: Vector3[]): Vector3[] {
  const n = p.length - 1;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < FINE; k++) {
      const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(n, i + 2)]!, t = k / FINE, u = t * t, v = u * t;
      const wa = (2 * u - t - v) / 2, wb = (2 - 5 * u + 3 * v) / 2, wc = (t + 4 * u - 3 * v) / 2, wd = (v - u) / 2;
      out[i * FINE + k]!.set(a.x * wa + b.x * wb + c.x * wc + d.x * wd, a.y * wa + b.y * wb + c.y * wc + d.y * wd, a.z * wa + b.z * wb + c.z * wc + d.z * wd);
    }
  out[n * FINE]!.copyFrom(p[n]!);
  return out;
}

export class Ropes {
  private readonly ends = new Map<number, End[]>();
  private readonly moving = new Set<End>();

  constructor(private readonly o: ViewParts) {}

  /** `at`: where it broke. `quiet`: it has been hanging there for a while. */
  snap(th: Thing, at: Vector3 | null, world: CollisionWorld, quiet: boolean): void {
    const c = this.o.renderer.cables.get(th.line!);
    if (!c || this.ends.has(th.id)) return;
    c.tube.setEnabled(false);
    // the place along the cable next to the hit
    const n = c.path.length - 1;
    let cut = n / 2, best = Infinity;
    if (at) for (let i = 1; i <= n; i++) {
      const a = c.path[i - 1]!, b = c.path[i]!, d = b.subtract(a), k = Math.max(0, Math.min(1, Vector3.Dot(at.subtract(a), d) / Math.max(1e-6, d.lengthSquared()))), g = Vector3.DistanceSquared(at, a.add(d.scale(k)));
      if (g < best) (best = g), (cut = i - 1 + k);
    }
    const along = (t: number) => {
      const i = Math.min(n - 1, Math.floor(t));
      return Vector3.Lerp(c.path[i]!, c.path[i + 1]!, t - i);
    };
    const len = Vector3.Distance(c.path[0]!, c.path[n]!), list: End[] = [];
    for (const [from, to] of [[0, cut], [n, cut]] as const) {
      const L = (Math.abs(to - from) / n) * len;
      if (L < 0.3) continue;
      const m = Math.max(4, Math.min(this.o.q.family === 'mobile' ? 18 : 34, Math.round(L / 0.7))), p = Array.from({ length: m + 1 }, (_, i) => along(from + ((to - from) * i) / m));
      // a taut cable flies back along itself
      const back = p[0]!.subtract(p[m]!).normalize(), q = p.map((v, i) => v.subtract(back.scale(STEP * 9 * (i / m) ** 2)).addInPlaceFromFloats(0, -STEP * 3 * (i / m) ** 2 * Math.random(), 0));
      const line = Array.from({ length: m * FINE + 1 }, () => new Vector3()), tube = MeshBuilder.CreateTube('rope', { path: smooth(p, line), radius: R, tessellation: 6, updatable: true }, this.o.scene);
      tube.material = c.tube.material;
      tube.parent = this.o.renderer.root;
      tube.isPickable = false;
      tube.receiveShadows = c.tube.receiveShadows;
      const e: End = { p, q, line, gap: L / m, floor: new Float32Array(m + 1).fill(-1e9), tube, t: 0, look: 0 };
      list.push(e);
      if (quiet) {
        for (let i = 0; i < 420; i++) this.step(e, world, i % 12 === 0);
        this.draw(e);
      } else this.moving.add(e);
    }
    this.ends.set(th.id, list);
  }

  private step(e: End, w: CollisionWorld, look: boolean): void {
    const { p, q } = e, n = p.length;
    if (look) for (let i = 1; i < n; i++) e.floor[i] = (w.groundHeight(p[i]!.x, p[i]!.z, p[i]!.y + 0.3, 60) ?? -1e9) + R;
    for (let i = 1; i < n; i++) {
      const a = p[i]!, b = q[i]!, lies = a.y <= e.floor[i]! + 0.01, k = lies ? 0.8 : 0.994;
      const vx = (a.x - b.x) * k, vy = (a.y - b.y) * k, vz = (a.z - b.z) * k;
      b.copyFrom(a);
      a.set(a.x + vx, Math.max(e.floor[i]!, a.y + vy - G * STEP * STEP), a.z + vz);
    }
    for (let k = 0; k < 14; k++)
      for (let i = 1; i < n; i++) {
        const a = p[i - 1]!, b = p[i]!, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-6;
        if (d <= e.gap) continue; // it can go slack, not longer
        const f = (d - e.gap) / d, s = i === 1 ? 0 : 0.5;
        a.set(a.x + dx * f * s, a.y + dy * f * s, a.z + dz * f * s);
        b.set(b.x - dx * f * (1 - s), b.y - dy * f * (1 - s), b.z - dz * f * (1 - s));
      }
    // steel rope does not fold: every point is drawn towards the line between its neighbours
    for (let k = 0; k < 3; k++)
      for (let i = 1; i < n - 1; i++) {
        const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!;
        b.set(b.x + ((a.x + c.x) / 2 - b.x) * 0.3, Math.max(e.floor[i]!, b.y + ((a.y + c.y) / 2 - b.y) * 0.3), b.z + ((a.z + c.z) / 2 - b.z) * 0.3);
      }
  }

  private draw(e: End): void {
    MeshBuilder.CreateTube('rope', { path: smooth(e.p, e.line), radius: R, instance: e.tube });
    e.tube.refreshBoundingInfo();
  }

  update(dt: number, w: CollisionWorld): void {
    for (const e of this.moving) {
      e.t += dt;
      e.look += dt;
      let n = Math.min(5, Math.round(dt / STEP));
      while (n-- > 0) this.step(e, w, n === 0 && e.look > 0.05);
      if (e.look > 0.05) e.look = 0;
      this.draw(e);
      let fast = 0;
      for (let i = 1; i < e.p.length; i++) fast = Math.max(fast, Vector3.DistanceSquared(e.p[i]!, e.q[i]!));
      if (e.t > 9 || (e.t > 1.5 && Math.sqrt(fast) / STEP < 0.12)) this.moving.delete(e);
    }
  }

  get calm(): boolean {
    return !this.moving.size;
  }

  clear(): void {
    for (const l of this.ends.values()) for (const e of l) e.tube.dispose(false, false);
    this.ends.clear();
    this.moving.clear();
    for (const c of this.o.renderer.cables.values()) c.tube.setEnabled(true);
  }
}
