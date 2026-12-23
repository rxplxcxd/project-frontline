/**
 * Trees that are felled: they tip over at the stump, lie as a log, and can be shot to pieces there.
 * Works with any tree model: it is cut in two just above the ground.
 */
import type { Pose, Thing, ThingState } from '@frontline/game-core';
import { Color4, Mesh, Quaternion, TransformNode, Vector3, VertexData, type InstancedMesh, type Material } from '../babylon';
import { vegTint } from '../terrainRenderer';
import { carryLight, worldLight } from '../world/worldLight';
import type { BreakFx } from './fx';
import { rnd } from './panel';
import type { ViewParts } from './view';

/** Height of the cut above the ground (m, before the tree's own scale). */
const CUT = 0.55;

interface Cut {
  /** What stays standing and what falls; the falling part has its origin at the cut. */
  stump: { mesh: Mesh; mat: string }[];
  top: { mesh: Mesh; mat: string }[];
  height: number;
  /** Radius of the trunk at the cut, and of the crown. */
  trunk: number;
  crown: number;
}

interface Felled {
  th: Thing;
  stump: InstancedMesh[];
  top: InstancedMesh[];
  node: TransformNode;
  s: number;
  cut: Cut;
  to: Pose;
  /** Middle of the cut, direction of the fall, turn about its own trunk. */
  at: Vector3;
  dir: Vector3;
  own: Quaternion;
  /** Angle it comes to rest at and where its foot lies then. */
  end: number;
  foot: Vector3;
  t: number;
  T: number;
  hit: boolean;
}

const UP = new Vector3(0, 1, 0);

export class Trees {
  private readonly cuts = new Map<string, Cut>();
  private readonly felled = new Map<number, Felled>();
  private readonly falling = new Set<Felled>();
  private owned: Mesh[] = [];

  constructor(private readonly o: ViewParts, private readonly fx: BreakFx) {}

  /** The cut models for every kind of tree on the map, so that nothing has to be built when the first one falls. */
  prime(): Mesh[] {
    const kinds = new Set<string>();
    for (const t of this.o.renderer.terrain?.trees.values() ?? []) kinds.add(t.type);
    for (const k of kinds) this.cut(k);
    return this.owned;
  }

  private cut(type: string): Cut | null {
    const had = this.cuts.get(type);
    if (had) return had;
    const c: Cut = { stump: [], top: [], height: 1, trunk: 0.2, crown: 1 }, wood = this.o.mats.get('core_wood');
    let rim: Vector3[] = [];
    for (const { geo, material, mat } of this.o.renderer.propSurfaces(type).map((s, i) => ({ ...s, mat: this.o.renderer.propParts(type)[i]! }))) {
      const low = slice(geo.pos, geo.nrm, geo.uv, geo.idx, CUT, false), high = slice(geo.pos, geo.nrm, geo.uv, geo.idx, CUT, true);
      for (let i = 0; i < geo.pos.length; i += 3) {
        c.height = Math.max(c.height, geo.pos[i + 1]!);
        if (mat === 'leaf') c.crown = Math.max(c.crown, Math.hypot(geo.pos[i]!, geo.pos[i + 2]!));
      }
      if (low.idx.length) c.stump.push({ mat, mesh: this.make(low, material, 0) });
      if (high.idx.length) c.top.push({ mat, mesh: this.make(high, material, -CUT) });
      if (low.rim.length > rim.length) rim = low.rim;
    }
    if (rim.length > 2) {
      c.trunk = rim.reduce((n, p) => n + Math.hypot(p.x, p.z), 0) / rim.length;
      c.stump.push({ mat: 'core', mesh: this.make(torn(rim, 1), wood, 0) });
      c.top.push({ mat: 'core', mesh: this.make(torn(rim, -1), wood, -CUT) });
    }
    this.cuts.set(type, c);
    return c;
  }

  private make(g: Geo, material: Material, lift: number): Mesh {
    const m = new Mesh('treecut', this.o.scene), v = new VertexData();
    if (lift) for (let i = 1; i < g.pos.length; i += 3) g.pos[i]! += lift;
    v.positions = g.pos;
    v.normals = g.nrm;
    if (g.uv.length) v.uvs = g.uv;
    v.indices = g.idx;
    v.applyToMesh(m);
    m.material = material;
    m.registerInstancedBuffer('color', 4);
    m.instancedBuffers.color = new Color4(1, 1, 1, 1);
    m.position.y = -500;
    m.isPickable = false;
    m.receiveShadows = this.o.q.shadows > 0;
    m.parent = this.o.renderer.root;
    // builds the shader for single trees; the woods are drawn in another way
    carryLight(m.createInstance('treecut_0'), 0, -500, 0);
    this.owned.push(m);
    return m;
  }

  /** What the state says, without showing how it came to be. */
  sync(th: Thing, s: ThingState | undefined): void {
    const f = this.felled.get(th.id);
    if (!s?.pose) {
      if (f) this.up(f);
      return;
    }
    if (!f) this.fell(th, s.pose, true);
    if (s.gone) this.crush(th, false);
  }

  /** `quiet`: it lies there already. */
  fell(th: Thing, to: Pose, quiet: boolean): void {
    if (this.felled.has(th.id)) return;
    const { renderer, map, scene } = this.o, terrain = renderer.terrain, p = map.props[th.prop!]!, spot = terrain?.trees.get(th.prop!), cut = this.cut(p.type);
    if (!spot || !cut) return;
    terrain!.showTree(th.prop!, false);
    const s = p.scale ?? 1, a = (to.rot * Math.PI) / 180, dir = new Vector3(Math.sin(a), 0, Math.cos(a)), base = new Vector3(p.pos.x, p.pos.y, p.pos.z), own = Quaternion.RotationAxis(UP, p.rotY);
    const ground = (d: number) => map.terrain?.heightAt(base.x + dir.x * d, base.z + dir.z * d) ?? base.y;
    // it lies on its crown and its foot: the ground under both decides about the angle
    const len = (cut.height - CUT) * s, r = cut.trunk * s, foot = new Vector3(base.x + dir.x * (r + 0.25), ground(0.5) + r * 0.9, base.z + dir.z * (r + 0.25)), press = cut.crown * s * 0.32;
    const end = Math.PI / 2 - Math.atan2(ground(len * 0.75) + press - foot.y, len * 0.75);
    const node = new TransformNode('felled', scene);
    node.parent = renderer.root;
    const put = (l: Cut['stump'], parent: TransformNode | null) => l.map(({ mesh, mat }) => {
      const i = mesh.createInstance('tree'), t = mat === 'core' ? [0.85, 0.8, 0.72, 1] : vegTint(mat, spot.tint);
      i.instancedBuffers.color = new Color4(t[0], t[1], t[2], 1);
      i.isPickable = false;
      i.parent = parent;
      // the pattern waits far below the map, and its copies start there
      i.position.setAll(0);
      carryLight(i, base.x, base.y + 1.4, base.z);
      return i;
    });
    const f: Felled = { th, stump: put(cut.stump, renderer.root), top: put(cut.top, node), node, s, cut, to, at: new Vector3(base.x, base.y + CUT * s, base.z), dir, own, end, foot, t: 0, T: 1.15 + Math.sqrt(len) * 0.16, hit: false };
    for (const i of f.stump) {
      i.position.copyFrom(base);
      i.rotationQuaternion = own.clone();
      i.scaling.setAll(s);
      i.freezeWorldMatrix();
    }
    node.scaling.setAll(s);
    this.felled.set(th.id, f);
    if (quiet) f.t = 99;
    else {
      this.falling.add(f);
      this.fx.chipsOf('splinter', f.at, dir, 14, [0.5, 0.34, 0.18]);
      this.fx.onSound?.('tree', f.at, 1);
    }
    this.pose(f);
  }

  private pose(f: Felled): void {
    const k = Math.min(1, f.t / f.T), after = f.t - f.T;
    let a = f.end * k ** 2.7, down = Math.min(1, Math.max(0, (k - 0.72) / 0.28));
    if (after > 0 && after < 1.2) a -= 0.05 * Math.exp(-4 * after) * Math.abs(Math.sin(after * 9));
    down *= down;
    const tip = Quaternion.RotationAxis(Vector3.Cross(UP, f.dir), a);
    f.node.rotationQuaternion = tip.multiply(f.own);
    Vector3.LerpToRef(f.at, f.foot, down, f.node.position);
    if (after >= 1.2) {
      f.node.computeWorldMatrix(true);
      f.node.freezeWorldMatrix();
      for (const i of f.top) i.freezeWorldMatrix();
    }
  }

  update(dt: number): void {
    for (const f of this.falling) {
      f.t += dt;
      this.pose(f);
      if (f.t >= f.T && !f.hit) {
        f.hit = true;
        this.land(f);
      }
      if (f.t > f.T + 1.2) this.falling.delete(f);
    }
  }

  /** The crown hits the ground: leaves, twigs and dust all along. */
  private land(f: Felled): void {
    const len = (f.cut.height - CUT) * f.s, a = f.foot, r = Math.random;
    for (let i = 0; i < 5; i++) {
      const d = len * (0.3 + (i / 5) * 0.65), at = new Vector3(a.x + f.dir.x * d, 0, a.z + f.dir.z * d);
      at.y = (this.o.map.terrain?.heightAt(at.x, at.z) ?? a.y) + 0.4;
      this.fx.chipsOf('leaf', at, new Vector3((r() - 0.5) * 0.8, 0.8, (r() - 0.5) * 0.8), 9, [0.12, 0.2, 0.05]);
      if (i % 2 === 0) this.fx.thud(at, [0.22, 0.2, 0.13], 0.7);
    }
    this.fx.onSound?.('tree', new Vector3(a.x + f.dir.x * len * 0.5, a.y, a.z + f.dir.z * len * 0.5), 1, 'drop');
  }

  /** The log is shot to pieces; the stump stays. */
  crush(th: Thing, seen = true): void {
    const f = this.felled.get(th.id);
    if (!f || !f.top.length) return;
    if (seen) {
      const len = (f.cut.height - CUT) * f.s;
      for (let d = 0.6; d < len; d += 1.3) {
        const at = new Vector3(f.foot.x + f.dir.x * d, 0, f.foot.z + f.dir.z * d);
        at.y = (this.o.map.terrain?.heightAt(at.x, at.z) ?? f.foot.y) + 0.25;
        this.fx.chipsOf('splinter', at, UP, 5, [0.42, 0.28, 0.16]);
        this.fx.chipsOf('plank', at, UP, 2, [0.7, 0.6, 0.5]);
        this.fx.chipsOf('leaf', at, UP, 5, [0.12, 0.2, 0.05]);
      }
      this.fx.onSound?.('wood', f.foot, 0.8);
    }
    for (const i of f.top) i.dispose();
    f.top.length = 0;
    this.falling.delete(f);
  }

  private up(f: Felled): void {
    for (const i of [...f.stump, ...f.top]) i.dispose();
    f.node.dispose();
    this.felled.delete(f.th.id);
    this.falling.delete(f);
    this.o.renderer.terrain?.showTree(f.th.prop!, true);
  }

  /** The weather has changed. */
  relight(): void {
    if (worldLight.place) for (const f of this.felled.values()) for (const i of [...f.stump, ...f.top]) carryLight(i, f.at.x, f.at.y + 0.9, f.at.z);
  }

  get calm(): boolean {
    return !this.falling.size;
  }

  clear(): void {
    for (const f of [...this.felled.values()]) this.up(f);
  }

  dispose(): void {
    this.clear();
    for (const m of this.owned) m.dispose(false, false);
    this.owned = [];
    this.cuts.clear();
  }
}

interface Geo {
  pos: number[];
  nrm: number[];
  uv: number[];
  idx: number[];
}

/** One side of a model cut at a height; `rim`: the cut, in order around the trunk. */
function slice(P: Float32Array, N: Float32Array, U: Float32Array | null, I: ArrayLike<number>, y: number, above: boolean): Geo & { rim: Vector3[] } {
  const out: Geo & { rim: Vector3[] } = { pos: [], nrm: [], uv: [], idx: [], rim: [] };
  type C = number[];
  const corner = (i: number): C => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!, U ? U[i * 2]! : 0, U ? U[i * 2 + 1]! : 0];
  const put = (c: C) => {
    out.pos.push(c[0]!, c[1]!, c[2]!);
    out.nrm.push(c[3]!, c[4]!, c[5]!);
    if (U) out.uv.push(c[6]!, c[7]!);
    return out.pos.length / 3 - 1;
  };
  for (let t = 0; t < I.length; t += 3) {
    const tri = [corner(I[t]!), corner(I[t + 1]!), corner(I[t + 2]!)], keep: C[] = [];
    for (let i = 0; i < 3; i++) {
      const a = tri[i]!, b = tri[(i + 1) % 3]!, ina = a[1]! >= y === above, inb = b[1]! >= y === above;
      if (ina) keep.push(a);
      if (ina !== inb) {
        const f = (y - a[1]!) / (b[1]! - a[1]!), c = a.map((v, k) => v + (b[k]! - v) * f);
        keep.push(c);
        out.rim.push(new Vector3(c[0]!, y, c[2]!));
      }
    }
    if (keep.length < 3) continue;
    const first = keep.map(put);
    for (let i = 2; i < first.length; i++) out.idx.push(first[0]!, first[i - 1]!, first[i]!);
  }
  out.rim.sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  out.rim = out.rim.filter((p, i, l) => !i || Vector3.DistanceSquared(p, l[i - 1]!) > 1e-5);
  return out;
}

/** Torn wood across a trunk: a ring of long splinters around a hollow. `side` 1: on the stump. */
function torn(rim: readonly Vector3[], side: 1 | -1): Geo {
  const g: Geo = { pos: [], nrm: [], uv: [], idx: [] }, y = rim[0]!.y, r = rim.reduce((n, p) => n + Math.hypot(p.x, p.z), 0) / rim.length;
  const n = 18, high = (i: number) => side * r * (0.25 + 1.5 * rnd(i % n, 3, 17) ** 2) * (i % 2 ? 1 : 0.35);
  const at = (a: number, k: number, h: number): [number, number, number] => [Math.cos(a) * r * k, y + h, Math.sin(a) * r * k];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], m = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...m) || 1;
    // seen from both sides
    for (const s of [1, -1]) {
      const b0 = g.pos.length / 3;
      for (const p of s > 0 ? [a, b, c] : [a, c, b]) {
        g.pos.push(...p);
        g.nrm.push((-s * m[0]!) / l, (-s * m[1]!) / l, (-s * m[2]!) / l);
        g.uv.push(Math.atan2(p[2], p[0]) * r * 2, p[1] * 1.6);
      }
      g.idx.push(b0, b0 + 1, b0 + 2);
    }
  };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, m = (a + b) / 2;
    tri(at(a, 0.98, 0), at(b, 0.98, 0), at(m, 0.86, high(i)));
    tri(at(a, 0.98, 0), at(m, 0.86, high(i)), at(m, 0.5, side * r * 0.2 * rnd(i, 5, 17)));
    tri(at(b, 0.98, 0), at(m, 0.86, high(i)), at(m, 0.5, side * r * 0.2 * rnd(i, 5, 17)));
    tri(at(m, 0.5, side * r * 0.2 * rnd(i, 5, 17)), at(m + 6.2832 / n, 0.5, side * r * 0.2 * rnd((i + 1) % n, 5, 17)), [0, y - side * r * 0.1, 0]);
    tri(at(b, 0.98, 0), at(m, 0.5, side * r * 0.2 * rnd(i, 5, 17)), at(m + 6.2832 / n, 0.5, side * r * 0.2 * rnd((i + 1) % n, 5, 17)));
  }
  return g;
}
