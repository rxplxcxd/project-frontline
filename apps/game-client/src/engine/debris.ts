import { Color3, Matrix, Mesh, PBRMaterial, Quaternion, Vector3, VertexData, type Material, type Scene } from './babylon';
import type { Aabb, CollisionWorld, Refine } from '@frontline/game-core';
import { limitLights } from './lightLimit';
import bricks from './wreck/bricks.json';
import type { Light8 } from './world/placeLight';
import { worldLight } from './world/worldLight';

/**
 * Loose pieces thrown by impacts, explosions and breaking things. One thin-instanced mesh per
 * shape; each piece flies, bounces off the real collision world, comes to rest and shrinks away.
 * Small stuff (chunks, splinters, shards of glass, leaves) is plain; whatever one can look at
 * (bricks, boards, lumps of concrete, sheet metal, plaster) carries the material it broke from.
 */
export type DebrisShape = 'chunk' | 'splinter' | 'shard' | 'brick' | 'plank' | 'lump' | 'plate' | 'flake' | 'leaf';

interface Piece {
  p: Vector3;
  v: Vector3;
  q: Quaternion;
  axis: Vector3;
  w: number;
  s: Vector3;
  t: number;
  life: number;
  rest: boolean;
  r: number;
  g: number;
  b: number;
  /** Light at its place (terrain maps). */
  l: Light8 | null;
}

export interface PieceLook {
  shape: DebrisShape;
  n: number;
  /** Linear colour; textured shapes are multiplied with it. */
  color: Color3;
  /** Longest side of the pieces (m). */
  size: [number, number];
  speed: [number, number];
  life?: number;
}

export interface BurstOptions extends PieceLook {
  /** Main direction and how far pieces stray from it (0 = beam, 1 = half sphere). */
  dir: Vector3;
  spread: number;
}

type V3 = [number, number, number];
type V2 = [number, number];

function hash(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A flat side of a shape: its corners in order and where they lie in the texture. */
interface Side {
  p: V3[];
  uv?: V2[];
  /** The way it looks (default: away from the middle of the shape). */
  n?: V3;
}

/** Faceted shape: every side has its own corners, so edges stay crisp. */
export function shapeData(sides: readonly Side[]): VertexData {
  const v = new VertexData(), pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (const s of sides) {
    const [a, b, c] = s.p.map((q) => new Vector3(...q)) as [Vector3, Vector3, Vector3];
    let n = Vector3.Cross(b.subtract(a), c.subtract(a)).normalize();
    const mid = s.p.reduce((m, q) => m.addInPlaceFromFloats(q[0], q[1], q[2]), new Vector3()), out = s.n ? new Vector3(...s.n) : mid;
    const turned = Vector3.Dot(n, out) < 0;
    if (turned) n = n.scale(-1);
    const base = pos.length / 3;
    s.p.forEach((q, i) => {
      pos.push(...q);
      nor.push(n.x, n.y, n.z);
      const t = s.uv?.[i] ?? (Math.abs(n.y) > 0.6 ? [q[0], q[2]] : Math.abs(n.x) > 0.6 ? [q[2], q[1]] : [q[0], q[1]]);
      uvs.push(t[0]! * (s.uv ? 1 : 0.35), t[1]! * (s.uv ? 1 : 0.35));
    });
    // clockwise seen from outside (Babylon's left-handed front side)
    for (let i = 2; i < s.p.length; i++) turned ? idx.push(base, base + i - 1, base + i) : idx.push(base, base + i, base + i - 1);
  }
  v.positions = pos;
  v.normals = nor;
  v.uvs = uvs;
  v.indices = idx;
  return v;
}

const PHI = 1.618;
const ICO: V3[] = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
const ICO_T: V3[] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const BOX_Q = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const boxOf = (c: V3[]): Side[] => BOX_Q.map((q) => ({ p: q.map((i) => c[i]!) }));

/** Upright box corners: four below, four above. */
const corners = (x: number, y: number, z: number, stray: number, seed: number): V3[] =>
  [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]].map(([a, b, c], i): V3 => {
    const k = (j: number) => 1 - stray * hash(seed + i * 3 + j);
    return [a! * x * k(0), b! * y * k(1), c! * z * k(2)];
  });

/** Every shape as vertex data, longest side about 1. Also what heaps are made of (wreck/heaps.ts). */
export const SHAPES: Record<DebrisShape, () => VertexData> = {
  chunk: () => {
    const p = ICO.map(([x, y, z], i): V3 => {
      const k = (0.62 + hash(i) * 0.42) / 3.8;
      return [x * k, y * k * 0.72, z * k];
    });
    return shapeData(ICO_T.map((t) => ({ p: t.map((i) => p[i]!) })));
  },
  splinter: () => shapeData(boxOf([[-0.5, -0.07, -0.1], [0.42, -0.05, -0.09], [0.5, -0.02, 0.05], [-0.42, -0.06, 0.1], [-0.4, 0.07, -0.08], [0.3, 0.06, -0.03], [0.26, 0.03, 0.07], [-0.5, 0.05, 0.06]])),
  shard: () => shapeData(boxOf([[-0.5, -0.012, -0.24], [0.44, -0.012, -0.12], [0.2, -0.012, 0.3], [-0.24, -0.012, 0.36], [-0.5, 0.012, -0.24], [0.44, 0.012, -0.12], [0.2, 0.012, 0.3], [-0.24, 0.012, 0.36]])),
  brick: () => {
    // one brick of the scan on every side, one corner knocked off
    const [lo, hi, js] = bricks.courses[20] as unknown as [number, number, number[]], v0 = (lo + 3) / 1000, v1 = (hi - 3) / 1000, u0 = (js[1]! + 4) / 1000, u1 = (js[2]! - 4) / 1000;
    const c = corners(0.5, 0.15, 0.23, 0.05, 3);
    c[6] = [0.36, 0.13, 0.19];
    return shapeData(BOX_Q.map((q, i) => {
      const end = i === 3 || i === 5, uv: V2[] = [[u0, v0], [end ? u0 + (u1 - u0) * 0.46 : u1, v0], [end ? u0 + (u1 - u0) * 0.46 : u1, v1], [u0, v1]];
      return { p: q.map((k) => c[k]!), uv };
    }));
  },
  plank: () => {
    // a piece of board, both ends splintered; the grain runs along it
    const w = 0.075, h = 0.016, v0 = 0.118, v1 = 0.189, sides: Side[] = [], z = (t: number) => -w + 2 * w * t, u = (x: number) => 0.2 + x * 0.5, v = (t: number) => v0 + (v1 - v0) * t;
    const ends = [[-0.44, -0.5, -0.4, -0.47, -0.36], [0.4, 0.5, 0.43, 0.48, 0.37]], n = 4;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, a = ends[0]!, b = ends[1]!;
      for (const s of [-1, 1]) sides.push({ p: [[a[i]!, h * s, z(t0)], [b[i]!, h * s, z(t0)], [b[i + 1]!, h * s * 0.7, z(t1)], [a[i + 1]!, h * s * 0.7, z(t1)]], uv: [[u(a[i]!), v(t0)], [u(b[i]!), v(t0)], [u(b[i + 1]!), v(t1)], [u(a[i + 1]!), v(t1)]], n: [0, s, 0] });
      for (const [e, s] of [[a, -1], [b, 1]] as const) sides.push({ p: [[e[i]!, h, z(t0)], [e[i + 1]!, h * 0.7, z(t1)], [e[i + 1]!, -h * 0.7, z(t1)], [e[i]!, -h, z(t0)]], uv: [[0.1, v(t0)], [0.1, v(t1)], [0.12, v(t1)], [0.12, v(t0)]], n: [s, 0, 0] });
    }
    for (const t of [0, 1]) {
      const a = ends[0]![t * n]!, b = ends[1]![t * n]!, y = t ? h * 0.7 : h;
      sides.push({ p: [[a, -y, z(t)], [b, -y, z(t)], [b, y, z(t)], [a, y, z(t)]], uv: [[u(a), v(0.2)], [u(b), v(0.2)], [u(b), v(0.4)], [u(a), v(0.4)]], n: [0, 0, t ? 1 : -1] });
    }
    return shapeData(sides);
  },
  lump: () => {
    // a ball of 80 facets, dented: broken concrete
    const p: V3[] = ICO.map((q) => { const l = Math.hypot(...q); return [q[0] / l, q[1] / l, q[2] / l]; }), tri: V3[] = [], mid = new Map<string, number>();
    const half = (a: number, b: number): number => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      let i = mid.get(k);
      if (i === undefined) {
        const m: V3 = [p[a]![0] + p[b]![0], p[a]![1] + p[b]![1], p[a]![2] + p[b]![2]], l = Math.hypot(...m);
        mid.set(k, (i = p.push([m[0] / l, m[1] / l, m[2] / l]) - 1));
      }
      return i;
    };
    for (const [a, b, c] of ICO_T) {
      const x = half(a, b), y = half(b, c), z = half(c, a);
      tri.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]);
    }
    const q = p.map(([x, y, z], i): V3 => {
      // three cuts make it angular, noise rough
      let k = 0.8 + 0.22 * hash(i * 3.1);
      for (const [a, b, c, d] of [[0.8, 0.5, 0.33, 0.62], [-0.6, 0.2, 0.77, 0.66], [0.1, -0.95, -0.3, 0.55], [-0.7, 0.1, -0.7, 0.6]] as const) {
        const t = x * a + y * b + z * c;
        if (t * k > d) k = d / t;
      }
      return [x * k * 0.56, y * k * 0.4, z * k * 0.5];
    });
    return shapeData(tri.map((t) => ({ p: t.map((i) => q[i]!) })));
  },
  plate: () => {
    // torn sheet metal: bent, one corner rolled up, to be seen from both sides
    const n = 4, sides: Side[] = [], at = (i: number, j: number): V3 => {
      const x = i / n - 0.5, z = (j / n - 0.5) * 0.72, e = i === 0 || i === n || j === 0 || j === n ? 0.06 : 0, c = Math.max(0, x + z - 0.35);
      return [x + (hash(i * 5 + j) - 0.5) * e - c * 0.5, 0.16 * x * x + c * 0.9 + (hash(i + j * 7) - 0.5) * 0.03, z + (hash(i * 3 + j * 11) - 0.5) * e];
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if ((i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], uv = p.map((q): V2 => [q[0] * 0.5, q[2] * 0.5]);
        for (const t of [[0, 1, 2], [0, 2, 3]]) for (const s of [1, -1]) sides.push({ p: t.map((k) => p[k]!), uv: t.map((k) => uv[k]!), n: [0, s, 0] });
      }
    return shapeData(sides);
  },
  flake: () => {
    // plasterboard, tile, cardboard: thin, with a broken outline
    const o: V2[] = [[-0.5, -0.12], [-0.22, -0.36], [0.2, -0.3], [0.5, -0.06], [0.34, 0.3], [-0.08, 0.38], [-0.4, 0.2]], h = 0.024, sides: Side[] = [];
    for (const s of [-1, 1]) sides.push({ p: o.map(([x, z]) => [x, h * s, z]), uv: o.map(([x, z]): V2 => [x * 0.3, z * 0.3]), n: [0, s, 0] });
    o.forEach(([x, z], i) => {
      const [a, b] = o[(i + 1) % o.length]!;
      sides.push({ p: [[x, -h, z], [a, -h, b], [a, h, b], [x, h, z]] });
    });
    return shapeData(sides);
  },
  leaf: () => {
    const m: V3[] = [[-0.5, 0, 0], [-0.1, 0.05, 0.2], [0.5, -0.04, 0], [-0.1, 0.05, -0.2], [0, 0.0, 0]], sides: Side[] = [];
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) for (const s of [1, -1]) sides.push({ p: [m[4]!, m[a!]!, m[b!]!], n: [0, s, 0] });
    return shapeData(sides);
  },
};

class Batch {
  readonly list: Piece[] = [];
  private mats: Float32Array;
  private cols: Float32Array;
  private l0: Float32Array;
  private l1: Float32Array;

  constructor(readonly mesh: Mesh, readonly cap: number) {
    this.mats = new Float32Array(cap * 16);
    this.cols = new Float32Array(cap * 4).fill(1);
    this.l0 = new Float32Array(cap * 4).fill(0.6);
    this.l1 = new Float32Array(cap * 4).fill(0.6);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.receiveShadows = true;
    mesh.thinInstanceSetBuffer('matrix', this.mats, 16, false);
    mesh.thinInstanceSetBuffer('color', this.cols, 4, false);
    mesh.thinInstanceSetBuffer('wlI0', this.l0, 4, false);
    mesh.thinInstanceSetBuffer('wlI1', this.l1, 4, false);
    // one empty instance: the shader for instances is built while the map loads
    mesh.thinInstanceCount = 1;
    mesh.setEnabled(false);
  }

  upload(): void {
    const n = this.list.length;
    this.mesh.setEnabled(n > 0);
    if (!n) return;
    const m = TMP_M, s = TMP_S;
    let lit = false;
    this.list.forEach((c, i) => {
      const k = Math.min(1, (c.life - c.t) / 0.5);
      s.copyFrom(c.s).scaleInPlace(k);
      Matrix.ComposeToRef(s, c.q, c.p, m);
      m.copyToArray(this.mats, i * 16);
      this.cols[i * 4] = c.r;
      this.cols[i * 4 + 1] = c.g;
      this.cols[i * 4 + 2] = c.b;
      if (c.l) {
        lit = true;
        for (let j = 0; j < 4; j++) (this.l0[i * 4 + j] = c.l[j]!), (this.l1[i * 4 + j] = c.l[4 + j]!);
      }
    });
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.thinInstanceBufferUpdated('color');
    if (lit) {
      this.mesh.thinInstanceBufferUpdated('wlI0');
      this.mesh.thinInstanceBufferUpdated('wlI1');
    }
  }
}

const TMP_M = new Matrix();
const TMP_S = new Vector3();
const TMP_Q = new Quaternion();
/** Pieces that end up lying on their broad side. */
const FLAT = new Set<DebrisShape>(['splinter', 'shard', 'brick', 'plank', 'plate', 'flake', 'leaf']);
/** How many of each there may be, as a share of the profile's limit. */
const SHARE: Partial<Record<DebrisShape, number>> = { plank: 0.8, plate: 0.6, leaf: 0.8, flake: 0.9 };

export class Debris {
  private batches: Record<DebrisShape, Batch>;
  /** The true form of furniture, so that nothing comes to rest in the air beside it. */
  exact: Refine | undefined;
  /** Called when a piece lands hard (sound). */
  onLand: ((p: Vector3, speed: number, shape: DebrisShape) => void) | null = null;

  /** `textured`: the map materials of bricks, boards, lumps, plates and flakes. */
  constructor(scene: Scene, private world: CollisionWorld, cap: number, textured: (vis: string) => Material) {
    const mat = (name: string, rough: number, metal: number, alpha = 1): PBRMaterial => {
      const m = new PBRMaterial(name, scene);
      m.albedoColor = new Color3(1, 1, 1);
      m.roughness = rough;
      m.metallic = metal;
      limitLights(m, 2);
      m.alpha = alpha;
      return m;
    };
    const looks: Record<DebrisShape, Material> = {
      chunk: mat('debrisStone', 0.92, 0), splinter: mat('debrisWood', 0.8, 0), shard: mat('debrisGlass', 0.12, 0, 0.62), leaf: mat('debrisLeaf', 0.7, 0),
      brick: textured('brick'), plank: textured('crate'), lump: textured('core_concrete'), plate: textured('core_steel'), flake: textured('core_plaster'),
    };
    this.batches = {} as Record<DebrisShape, Batch>;
    for (const k of Object.keys(SHAPES) as DebrisShape[]) {
      const m = new Mesh('debris_' + k, scene);
      SHAPES[k]().applyToMesh(m);
      m.material = looks[k];
      this.batches[k] = new Batch(m, Math.round(cap * (SHARE[k] ?? 1)));
    }
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  get count(): number {
    return Object.values(this.batches).reduce((n, b) => n + b.list.length, 0);
  }

  private add(o: PieceLook, at: Vector3, v: Vector3): void {
    const b = this.batches[o.shape], r = Math.random;
    if (b.list.length >= b.cap) b.list.shift();
    const size = o.size[0] + (o.size[1] - o.size[0]) * r() ** 2, tone = o.shape === 'brick' || o.shape === 'lump' || o.shape === 'plank' ? 0.8 + r() * 0.35 : 0.7 + r() * 0.5;
    b.list.push({
      p: at,
      v,
      q: Quaternion.RotationYawPitchRoll(r() * 6.3, r() * 6.3, r() * 6.3),
      axis: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
      w: (6 + r() * 16) * Math.min(1, 0.12 / size + 0.25),
      s: new Vector3(size * (0.8 + r() * 0.4), size * (0.7 + r() * 0.5), size * (0.7 + r() * 0.5)),
      t: 0,
      life: (o.life ?? 5) * (0.7 + r() * 0.6),
      rest: false,
      r: o.color.r * tone,
      g: o.color.g * tone,
      b: o.color.b * tone,
      l: worldLight.place?.at(at.x, at.y, at.z, new Float32Array(8)) ?? null,
    });
  }

  burst(at: Vector3, o: BurstOptions): void {
    const r = Math.random;
    for (let i = 0; i < o.n; i++) {
      const stray = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().scaleInPlace(o.spread * (0.4 + r() * 0.8));
      const d = o.dir.add(stray).normalize();
      this.add(o, at.add(d.scale(0.05 + r() * 0.1)), d.scale(o.speed[0] + (o.speed[1] - o.speed[0]) * r()));
    }
  }

  /** Pieces from all over a broken part: thrown away from `from` (or along `dir`), the faster the nearer. */
  scatter(a: Aabb, o: PieceLook, push: { from?: Vector3; dir?: Vector3; spread: number }): void {
    const r = Math.random;
    for (let i = 0; i < o.n; i++) {
      const at = new Vector3(a.min.x + (a.max.x - a.min.x) * r(), a.min.y + (a.max.y - a.min.y) * r(), a.min.z + (a.max.z - a.min.z) * r());
      const d = push.dir ? push.dir.clone() : push.from ? at.subtract(push.from) : new Vector3(0, 0, 0), len = d.length();
      if (len > 0.01) d.scaleInPlace(1 / len);
      d.addInPlaceFromFloats((r() - 0.5) * push.spread, (r() - 0.35) * push.spread, (r() - 0.5) * push.spread);
      const near = push.from ? Math.min(1, 1.6 / Math.max(0.6, len)) : 1;
      this.add(o, at, d.scaleInPlace((o.speed[0] + (o.speed[1] - o.speed[0]) * r()) * near));
    }
  }

  /** Something gave way here: what lay on it falls on. */
  wake(a: Aabb): void {
    for (const b of Object.values(this.batches))
      for (const c of b.list) if (c.rest && c.p.x > a.min.x - 0.2 && c.p.x < a.max.x + 0.2 && c.p.y > a.min.y - 0.2 && c.p.y < a.max.y + 0.4 && c.p.z > a.min.z - 0.2 && c.p.z < a.max.z + 0.2) c.rest = false;
  }

  update(dt: number): void {
    for (const k of Object.keys(this.batches) as DebrisShape[]) {
      const b = this.batches[k];
      if (!b.list.length && !b.mesh.isEnabled()) continue;
      for (let i = b.list.length - 1; i >= 0; i--) {
        const c = b.list[i]!;
        c.t += dt;
        if (c.t >= c.life) b.list.splice(i, 1);
        else if (!c.rest) this.fly(c, dt, k);
      }
      b.upload();
    }
  }

  private fly(c: Piece, dt: number, shape: DebrisShape): void {
    if (shape === 'leaf') {
      // leaves sail down
      c.v.scaleInPlace(Math.exp(-2.6 * dt));
      c.v.y -= 4 * dt;
    } else c.v.y -= 14 * dt;
    const len = c.v.length() * dt;
    if (len > 1e-5) {
      const d = c.v.normalizeToNew();
      const hit = this.world.raycast(c.p, d, len + 0.02, 2, undefined, this.exact);
      if (hit && (hit.normal.x || hit.normal.y || hit.normal.z)) {
        const n = hit.normal, vn = c.v.x * n.x + c.v.y * n.y + c.v.z * n.z, off = shape === 'lump' ? c.s.x * 0.24 : shape === 'brick' ? c.s.y * 0.13 : 0.012;
        c.p.set(hit.point.x + n.x * off, hit.point.y + n.y * off, hit.point.z + n.z * off);
        if (-vn > 2.5) this.onLand?.(c.p, -vn, shape);
        // a third of the bounce, half of the slide
        c.v.set((c.v.x - vn * n.x) * 0.55 - vn * n.x * 0.32, (c.v.y - vn * n.y) * 0.55 - vn * n.y * 0.32, (c.v.z - vn * n.z) * 0.55 - vn * n.z * 0.32);
        c.w *= 0.5;
        if (n.y > 0.6 && c.v.length() < 0.7) {
          c.rest = true;
          // flat pieces end up lying down
          if (FLAT.has(shape)) c.q = Quaternion.RotationYawPitchRoll(c.w * 3 + c.life * 9, (c.life % 0.13) - 0.06, (c.life % 0.11) - 0.05);
          if (c.l) worldLight.place?.at(c.p.x, c.p.y + 0.1, c.p.z, c.l);
        }
        return;
      }
      if (hit) {
        c.rest = true;
        return;
      }
    }
    c.p.addInPlaceFromFloats(c.v.x * dt, c.v.y * dt, c.v.z * dt);
    Quaternion.RotationAxisToRef(c.axis, c.w * dt, TMP_Q);
    TMP_Q.multiplyToRef(c.q, c.q);
  }

  clear(): void {
    for (const b of Object.values(this.batches)) {
      b.list.length = 0;
      b.mesh.setEnabled(false);
    }
  }
}
