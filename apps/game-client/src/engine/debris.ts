import { Color3, Matrix, Mesh, PBRMaterial, Quaternion, Vector3, VertexData, type Scene } from './babylon';
import type { CollisionWorld } from '@frontline/game-core';

/**
 * Loose pieces thrown by impacts, explosions and breaking things: chunks (concrete, brick, earth),
 * splinters (wood, bent metal) and shards (glass). One thin-instanced mesh per shape; each piece
 * flies, bounces off the real collision world, comes to rest and shrinks away.
 */
export type DebrisShape = 'chunk' | 'splinter' | 'shard';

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
}

export interface BurstOptions {
  shape: DebrisShape;
  n: number;
  /** Linear colour. */
  color: Color3;
  /** Longest side of the pieces (m). */
  size: [number, number];
  speed: [number, number];
  /** Main direction and how far pieces stray from it (0 = beam, 1 = half sphere). */
  dir: Vector3;
  spread: number;
  life?: number;
}

function hash(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Faceted shape from a point set: each triangle has its own corners, so edges stay crisp. */
function faceted(name: string, pts: [number, number, number][], tris: [number, number, number][], scene: Scene): Mesh {
  const v = new VertexData();
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const t of tris) {
    const [a, b, c] = t.map((i) => new Vector3(...pts[i]!)) as [Vector3, Vector3, Vector3];
    let n = Vector3.Cross(b.subtract(a), c.subtract(a)).normalize();
    let order = [a, b, c];
    // outward in Babylon's left-handed winding
    if (Vector3.Dot(n, a.add(b).add(c)) < 0) {
      n = n.scale(-1);
      order = [a, c, b];
    }
    for (const q of order) {
      idx.push(pos.length / 3);
      pos.push(q.x, q.y, q.z);
      nor.push(n.x, n.y, n.z);
    }
  }
  // clockwise seen from outside
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  v.positions = pos;
  v.normals = nor;
  v.indices = idx;
  const m = new Mesh(name, scene);
  v.applyToMesh(m);
  return m;
}

const ICO_T: [number, number, number][] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const BOX_T: [number, number, number][] = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]];

class Batch {
  readonly list: Piece[] = [];
  private mats: Float32Array;
  private cols: Float32Array;

  constructor(readonly mesh: Mesh, readonly cap: number) {
    this.mats = new Float32Array(cap * 16);
    this.cols = new Float32Array(cap * 4).fill(1);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.thinInstanceSetBuffer('matrix', this.mats, 16, false);
    mesh.thinInstanceSetBuffer('color', this.cols, 4, false);
    mesh.thinInstanceCount = 0;
    mesh.setEnabled(false);
  }

  upload(): void {
    const n = this.list.length;
    this.mesh.setEnabled(n > 0);
    if (!n) return;
    const m = TMP_M, s = TMP_S;
    this.list.forEach((c, i) => {
      const k = Math.min(1, (c.life - c.t) / 0.5);
      s.copyFrom(c.s).scaleInPlace(k);
      Matrix.ComposeToRef(s, c.q, c.p, m);
      m.copyToArray(this.mats, i * 16);
      this.cols[i * 4] = c.r;
      this.cols[i * 4 + 1] = c.g;
      this.cols[i * 4 + 2] = c.b;
    });
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.thinInstanceBufferUpdated('color');
  }
}

const TMP_M = new Matrix();
const TMP_S = new Vector3();
const TMP_Q = new Quaternion();

export class Debris {
  private batches: Record<DebrisShape, Batch>;
  /** Called when a piece lands hard (sound). */
  onLand: ((p: Vector3, speed: number, shape: DebrisShape) => void) | null = null;

  constructor(scene: Scene, private world: CollisionWorld, cap: number) {
    const mat = (name: string, rough: number, metal: number, alpha = 1): PBRMaterial => {
      const m = new PBRMaterial(name, scene);
      m.albedoColor = new Color3(1, 1, 1);
      m.roughness = rough;
      m.metallic = metal;
      m.maxSimultaneousLights = 2;
      m.alpha = alpha;
      return m;
    };
    const phi = 1.618;
    const ico: [number, number, number][] = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]];
    const chunk = faceted('debrisChunk', ico.map(([x, y, z], i) => {
      const k = (0.62 + hash(i) * 0.42) / 3.8;
      return [x * k, y * k * 0.72, z * k];
    }), ICO_T, scene);
    chunk.material = mat('debrisStone', 0.92, 0);
    const bar: [number, number, number][] = [[-0.5, -0.07, -0.1], [0.42, -0.05, -0.09], [0.5, -0.02, 0.05], [-0.42, -0.06, 0.1], [-0.4, 0.07, -0.08], [0.3, 0.06, -0.03], [0.26, 0.03, 0.07], [-0.5, 0.05, 0.06]];
    const splinter = faceted('debrisSplinter', bar, BOX_T, scene);
    splinter.material = mat('debrisWood', 0.8, 0);
    const sh: [number, number, number][] = [[-0.5, -0.012, -0.24], [0.44, -0.012, -0.12], [0.2, -0.012, 0.3], [-0.24, -0.012, 0.36], [-0.5, 0.012, -0.24], [0.44, 0.012, -0.12], [0.2, 0.012, 0.3], [-0.24, 0.012, 0.36]];
    const shard = faceted('debrisShard', sh, BOX_T, scene);
    shard.material = mat('debrisGlass', 0.12, 0, 0.62);
    this.batches = { chunk: new Batch(chunk, cap), splinter: new Batch(splinter, cap), shard: new Batch(shard, cap) };
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  get count(): number {
    return this.batches.chunk.list.length + this.batches.splinter.list.length + this.batches.shard.list.length;
  }

  burst(at: Vector3, o: BurstOptions): void {
    const b = this.batches[o.shape];
    const r = Math.random;
    for (let i = 0; i < o.n; i++) {
      if (b.list.length >= b.cap) b.list.shift();
      const stray = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().scaleInPlace(o.spread * (0.4 + r() * 0.8));
      const d = o.dir.add(stray).normalize();
      const size = o.size[0] + (o.size[1] - o.size[0]) * r() ** 2;
      const tone = 0.7 + r() * 0.5;
      b.list.push({
        p: at.add(d.scale(0.05 + r() * 0.1)),
        v: d.scale(o.speed[0] + (o.speed[1] - o.speed[0]) * r()),
        q: Quaternion.RotationYawPitchRoll(r() * 6.3, r() * 6.3, r() * 6.3),
        axis: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
        w: 6 + r() * 16,
        s: new Vector3(size * (0.8 + r() * 0.4), size * (0.7 + r() * 0.5), size * (0.7 + r() * 0.5)),
        t: 0,
        life: (o.life ?? 5) * (0.7 + r() * 0.6),
        rest: false,
        r: o.color.r * tone,
        g: o.color.g * tone,
        b: o.color.b * tone,
      });
    }
  }

  update(dt: number): void {
    for (const k of ['chunk', 'splinter', 'shard'] as const) {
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
    c.v.y -= 14 * dt;
    const len = c.v.length() * dt;
    if (len > 1e-5) {
      const d = c.v.normalizeToNew();
      const hit = this.world.raycast(c.p, d, len + 0.02, 2);
      if (hit && (hit.normal.x || hit.normal.y || hit.normal.z)) {
        const n = hit.normal, vn = c.v.x * n.x + c.v.y * n.y + c.v.z * n.z;
        c.p.set(hit.point.x + n.x * 0.012, hit.point.y + n.y * 0.012, hit.point.z + n.z * 0.012);
        if (-vn > 2.5) this.onLand?.(c.p, -vn, shape);
        // a third of the bounce, half of the slide
        c.v.set((c.v.x - vn * n.x) * 0.55 - vn * n.x * 0.32, (c.v.y - vn * n.y) * 0.55 - vn * n.y * 0.32, (c.v.z - vn * n.z) * 0.55 - vn * n.z * 0.32);
        c.w *= 0.5;
        if (n.y > 0.6 && c.v.length() < 0.7) {
          c.rest = true;
          // flat pieces end up lying down
          if (shape !== 'chunk') c.q = Quaternion.RotationAxis(new Vector3(0, 1, 0), c.w * 3);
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
