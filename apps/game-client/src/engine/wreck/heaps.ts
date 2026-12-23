/** Heaps of debris: a mound of rubble with whole bricks, boards, lumps and sheets sticking out of it. */
import type { MaterialId, Rubble } from '@frontline/game-core';
import { Matrix, Mesh, Quaternion, Vector3, VertexBuffer, VertexData, type Scene } from '../babylon';
import { SHAPES, type DebrisShape } from '../debris';
import type { MaterialLibrary } from '../materials';
import { worldLight } from '../world/worldLight';
import { visColor } from './fx';
import { repeatOf } from './looks';
import { noise, rnd } from './panel';

interface Mix {
  /** What the mound is made of (null: only pieces), its tint and how much of the height it fills. */
  mound: string | null;
  tint: [number, number, number];
  fill: number;
  pieces: { shape: DebrisShape; mat: string; n: number; size: [number, number]; tint?: 'vis'; steep?: number }[];
  /** Crumpled sheets of the material itself, per square metre. */
  sheets?: number;
}
const STONE: Mix = { mound: 'rubble', tint: [1, 1, 1], fill: 0.9, pieces: [{ shape: 'lump', mat: 'core_concrete', n: 15, size: [0.14, 0.52] }, { shape: 'splinter', mat: 'prop_rust', n: 2.2, size: [0.5, 1.1], steep: 0.5 }] };
const WOOD: Mix = { mound: 'rubble', tint: [0.62, 0.46, 0.32], fill: 0.62, pieces: [{ shape: 'plank', mat: 'crate', n: 24, size: [0.4, 1.15], tint: 'vis', steep: 0.35 }, { shape: 'splinter', mat: 'core_wood', n: 14, size: [0.12, 0.4], steep: 0.5 }] };
const METAL: Mix = { mound: 'rubble', tint: [0.4, 0.38, 0.36], fill: 0.55, sheets: 1.7, pieces: [{ shape: 'plate', mat: 'core_steel', n: 7, size: [0.3, 0.8], tint: 'vis', steep: 0.5 }, { shape: 'splinter', mat: 'steel_dark', n: 4, size: [0.4, 1.1], steep: 0.5 }] };
const MIX: Partial<Record<MaterialId, Mix>> = {
  brick: { mound: 'rubble', tint: [0.92, 0.62, 0.5], fill: 0.9, pieces: [{ shape: 'brick', mat: 'brick', n: 34, size: [0.2, 0.25] }, { shape: 'lump', mat: 'core_concrete', n: 5, size: [0.1, 0.24] }] },
  concrete: STONE,
  stone: STONE,
  ceramic: STONE,
  plaster: { mound: 'rubble', tint: [1.5, 1.48, 1.42], fill: 0.75, pieces: [{ shape: 'flake', mat: 'core_plaster', n: 26, size: [0.2, 0.62], steep: 0.4 }, { shape: 'splinter', mat: 'core_steel', n: 2.5, size: [0.6, 1.2], steep: 0.4 }] },
  wood: WOOD,
  timber: WOOD,
  sheet: METAL,
  steel: METAL,
};

interface Shown {
  r: Rubble;
  mesh: Mesh[];
  /** Waits for what falls on it, then rises from its old height. */
  wait: number;
  t: number;
  from: number;
}

/** Source of each shape, once. */
const shapes = new Map<DebrisShape, VertexData>();
const shape = (k: DebrisShape): VertexData => {
  let v = shapes.get(k);
  if (!v) shapes.set(k, (v = SHAPES[k]()));
  return v;
};

const CRUMB = { pos: [0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 0.01, 0, 0, 0.01], col: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], idx: [0, 1, 2] };

export class Heaps {
  private readonly shown = new Map<number, Shown>();
  onCasters: ((add: Mesh[], remove: Mesh[]) => void) | null = null;

  constructor(private readonly scene: Scene, private readonly mats: MaterialLibrary, private readonly rich: number) {}

  /** A crumb of everything heaps are made of, out of sight, so that no shader has to be built when the first wall comes down. `sheets`: looks of the map's sheet metal. */
  prime(sheets: Iterable<string>): Mesh[] {
    const looks = new Set<string>(sheets), l = worldLight.place && new Float32Array(8);
    for (const m of Object.values(MIX)) for (const v of [m.mound, ...m.pieces.map((p) => p.mat)]) if (v) looks.add(v);
    return [...looks].map((v) => {
      const m = this.mesh('primeHeap', v, CRUMB);
      if (l) lightOf(m, l, this.scene);
      return m;
    });
  }

  /** Brings the picture in step with the heaps there are. `wait`: seconds until the falling parts arrive. */
  sync(now: ReadonlyMap<number, Rubble>, wait: (r: Rubble) => number): void {
    for (const [id, s] of this.shown) if (!now.has(id)) this.drop(id, s);
    for (const [id, r] of now) {
      const s = this.shown.get(id);
      if (s && s.r === r) continue;
      const old = s ? s.r.max.y - s.r.min.y : 0, h = r.max.y - r.min.y, moved = !!s && Math.abs(s.r.min.y - r.min.y) > 0.05;
      if (s) this.drop(id, s);
      const mesh = this.build(r), w = wait(r);
      this.shown.set(id, { r, mesh, wait: w, t: w < 0 ? 1 : 0, from: moved ? 1 : Math.min(1, old / h) });
      if (w >= 0) for (const m of mesh) (m.scaling.y = Math.max(0.01, moved ? 1 : old / h)), m.setEnabled(old > 0 || w === 0), m.unfreezeWorldMatrix();
      this.onCasters?.(mesh, []);
    }
  }

  update(dt: number): void {
    for (const s of this.shown.values()) {
      if (s.t >= 1) continue;
      if (s.wait > 0) {
        s.wait -= dt;
        if (s.wait <= 0) for (const m of s.mesh) m.setEnabled(true);
        continue;
      }
      s.t = Math.min(1, s.t + dt / 0.3);
      const k = s.from + (1 - s.from) * (1 - (1 - s.t) ** 3);
      for (const m of s.mesh) {
        m.scaling.y = Math.max(0.01, k);
        if (s.t === 1) m.freezeWorldMatrix();
      }
    }
  }

  private drop(id: number, s: Shown): void {
    this.onCasters?.([], s.mesh);
    for (const m of s.mesh) m.dispose(false, false);
    this.shown.delete(id);
  }

  clear(): void {
    for (const [id, s] of [...this.shown]) this.drop(id, s);
  }

  private build(r: Rubble): Mesh[] {
    const mix = MIX[r.of] ?? STONE, W = r.max.x - r.min.x, D = r.max.z - r.min.z, H = r.max.y - r.min.y, cx = (r.min.x + r.max.x) / 2, cz = (r.min.z + r.max.z) / 2, seed = r.id * 17 + Math.round(cx * 10);
    /** Height over the floor: full in the middle, still half at the edge of what is solid, then a skirt. */
    const top = (x: number, z: number): number => {
      const a = Math.abs(x) / (W / 2), b = Math.abs(z) / (D / 2), e = Math.max(a, b), round = Math.min(1, Math.max(0, 1.42 - Math.hypot(a, b) * 0.62));
      const edge = e < 0.72 ? 1 : e < 1 ? 1 - ((e - 0.72) / 0.28) * 0.4 : Math.max(0, 0.6 - ((e - 1) * Math.max(W, D)) / 2 / (0.22 + H * 0.35) * 0.6);
      return H * edge * round * (0.9 + 0.2 * noise((cx + x) * 1.7, (cz + z) * 1.7, seed)) + (edge > 0.02 ? noise((cx + x) * 5, (cz + z) * 5, seed + 3) * 0.05 * Math.min(1, H * 3) : -0.05);
    };
    const out: Mesh[] = [];
    if (mix.mound) {
      const skirt = 0.3 + H * 0.4, w = W + skirt * 2, d = D + skirt * 2, g = 0.2 / Math.sqrt(this.rich), nx = Math.min(22, Math.max(6, Math.round(w / g))), nz = Math.min(22, Math.max(6, Math.round(d / g)));
      const P: number[] = [], I: number[] = [], N: number[] = [];
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= nx; i++) {
          const rim = i === 0 || j === 0 || i === nx || j === nz;
          const x = -w / 2 + ((i + (rim ? 0 : (rnd(i, j, seed) - 0.5) * 0.5)) * w) / nx, z = -d / 2 + ((j + (rim ? 0 : (rnd(j, i, seed + 1) - 0.5) * 0.5)) * d) / nz;
          P.push(x, rim ? -0.06 : top(x, z) * mix.fill, z);
        }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) I.push(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i);
      const tri: number[] = [];
      for (let i = 0; i < I.length; i += 4) tri.push(I[i]!, I[i + 1]!, I[i + 2]!, I[i]!, I[i + 2]!, I[i + 3]!);
      VertexData.ComputeNormals(P, tri, N);
      const down = N[(Math.floor(nz / 2) * (nx + 1) + Math.floor(nx / 2)) * 3 + 1]! < 0;
      // every field takes the picture from the side it faces, so that steep slopes do not smear it
      const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], nor: number[] = [];
      for (let i = 0; i < I.length; i += 4) {
        let ax = 0, ay = 0, az = 0;
        for (let k = 0; k < 4; k++) (ax += Math.abs(N[I[i + k]! * 3]!)), (ay += Math.abs(N[I[i + k]! * 3 + 1]!)), (az += Math.abs(N[I[i + k]! * 3 + 2]!));
        const b = pos.length / 3;
        for (let k = 0; k < 4; k++) {
          const v = I[i + k]! * 3, x = P[v]!, y = P[v + 1]!, z = P[v + 2]!, s = 0.62 + 0.38 * Math.min(1, Math.max(0, y / Math.max(0.1, H * mix.fill)));
          pos.push(x, y, z);
          nor.push(down ? -N[v]! : N[v]!, down ? -N[v + 1]! : N[v + 1]!, down ? -N[v + 2]! : N[v + 2]!);
          if (ay > Math.max(ax, az) * 0.8) uv.push((cx + x) / 1.7, (cz + z) / 1.7);
          else if (ax > az) uv.push((cz + z) / 1.7, y / 1.7);
          else uv.push((cx + x) / 1.7, y / 1.7);
          col.push(mix.tint[0] * s, mix.tint[1] * s, mix.tint[2] * s, 1);
        }
        if (down) idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
        else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      out.push(this.mesh('heap', mix.mound, { pos, nor, uv, col, idx }));
    }
    if (mix.sheets) out.push(this.mesh('heap_sheets', r.vis, crumpled(Math.max(2, Math.min(9, Math.round(W * D * mix.sheets * (this.rich < 1 ? 0.7 : 1)))), W, D, H, repeatOf(r.vis), top, seed)));
    const area = W * D, vis = visColor(r.vis), q = new Quaternion(), m = new Matrix(), one = new Vector3(), at = new Vector3();
    mix.pieces.forEach((p, k) => {
      const n = Math.max(2, Math.min(46, Math.round(area * p.n * this.rich))), src = shape(p.shape), P = src.positions!, N = src.normals!, T = src.uvs!, I = src.indices!;
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
      const base = p.shape === 'plank' ? [0.3, 0.21, 0.13] : [0.36, 0.34, 0.3], tint = p.tint ? vis.map((c, i) => Math.min(2.4, c / base[i]!)) : [1, 1, 1];
      for (let i = 0; i < n; i++) {
        const R = (s: number) => rnd(i, s + k * 9, seed), x = (R(1) - 0.5) * (W + 0.35), z = (R(2) - 0.5) * (D + 0.35), size = p.size[0] + (p.size[1] - p.size[0]) * R(3) ** 1.6, steep = p.steep ?? 1.2;
        Quaternion.RotationYawPitchRollToRef(R(4) * 6.283, (R(5) - 0.5) * 2 * steep, (R(6) - 0.5) * 2 * steep, q);
        one.set(size * (0.85 + R(7) * 0.3), size * (0.85 + R(8) * 0.3), size * (0.85 + R(9) * 0.3));
        // what fills the heap lies at every height above the mound
        const t = Math.max(0.01, top(x, z)), y = t * (mix.fill + (1 - mix.fill) * R(14) ** 0.5);
        at.set(x, y + (R(10) - 0.35) * size * (p.shape === 'lump' ? 0.3 : 0.12), z);
        Matrix.ComposeToRef(one, q, at, m);
        const a = m.m, b = pos.length / 3, tone = 0.72 + R(11) * 0.4;
        for (let v = 0; v < P.length; v += 3) {
          const [px, py, pz] = [P[v]!, P[v + 1]!, P[v + 2]!], [mx, my, mz] = [N[v]!, N[v + 1]!, N[v + 2]!];
          pos.push(px * a[0]! + py * a[4]! + pz * a[8]! + a[12]!, px * a[1]! + py * a[5]! + pz * a[9]! + a[13]!, px * a[2]! + py * a[6]! + pz * a[10]! + a[14]!);
          const nx = (mx * a[0]!) / one.x + (my * a[4]!) / one.y + (mz * a[8]!) / one.z, ny = (mx * a[1]!) / one.x + (my * a[5]!) / one.y + (mz * a[9]!) / one.z, nz = (mx * a[2]!) / one.x + (my * a[6]!) / one.y + (mz * a[10]!) / one.z, l = Math.hypot(nx, ny, nz) || 1;
          nor.push(nx / l, ny / l, nz / l);
          col.push(tint[0]! * tone, tint[1]! * tone, tint[2]! * tone, 1);
        }
        for (let v = 0; v < T.length; v += 2) uv.push(T[v]! + (p.shape === 'brick' ? 0 : R(12)), T[v + 1]! + (p.shape === 'brick' || p.shape === 'plank' ? 0 : R(13)));
        for (let v = 0; v < I.length; v++) idx.push(I[v]! + b);
      }
      out.push(this.mesh('heap_' + p.shape, p.mat, { pos, nor, uv, col, idx }));
    });
    const place = worldLight.place, l = place?.at(cx, r.max.y + 0.35, cz, new Float32Array(8));
    for (const mesh of out) {
      mesh.position.set(cx, r.min.y, cz);
      if (l) lightOf(mesh, l, this.scene);
      mesh.freezeWorldMatrix();
    }
    return out;
  }

  private mesh(name: string, mat: string, d: { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }): Mesh {
    const v = new VertexData(), m = new Mesh(name, this.scene);
    v.positions = d.pos;
    v.normals = d.nor;
    v.uvs = d.uv;
    v.colors = d.col;
    v.indices = d.idx;
    v.applyToMesh(m);
    m.hasVertexAlpha = false;
    // it rises by being stretched; with this it keeps the same shader meanwhile
    m.ignoreNonUniformScaling = true;
    m.material = this.mats.get(mat);
    m.isPickable = false;
    m.receiveShadows = true;
    return m;
  }
}

/** Torn sheets lying over each other, folded and curled: flat facets, to be seen from both sides. */
function crumpled(n: number, W: number, D: number, H: number, repeat: number, top: (x: number, z: number) => number, seed: number): { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] } {
  const o = { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] };
  for (let k = 0; k < n; k++) {
    const R = (i: number) => rnd(k, i, seed + 40), long = 0.9 + R(0) * Math.min(1.1, Math.max(W, D) * 0.6), wide = 0.55 + R(1) * 0.6, yaw = (W > D ? 0 : Math.PI / 2) + (R(2) - 0.5) * 2.2, c = Math.cos(yaw), s = Math.sin(yaw);
    const x0 = (R(3) - 0.5) * Math.max(0.2, W - 0.5), z0 = (R(4) - 0.5) * Math.max(0.2, D - 0.3), lift = R(5), nx = 8, nz = 5, tone = 0.6 + R(6) * 0.45, ft = R(7) * 6, u0 = R(8), v0 = R(9);
    const folds = [0, 1, 2].map((i) => ({ a: R(10 + i) * 3.14, f: 1.6 + R(14 + i) * 2.4, p: R(18 + i), h: (0.05 + 0.13 * R(22 + i)) * Math.min(1, 0.5 + H) }));
    const pts: V3[] = [], uvs: [number, number][] = [];
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const rim = i === 0 || j === 0 || i === nx || j === nz, p = (i / nx - 0.5) * long + (rim ? (rnd(i, j, seed + k) - 0.5) * 0.16 : 0), q = (j / nz - 0.5) * wide + (rim ? (rnd(j, i, seed + k) - 0.5) * 0.14 : 0);
        const x = x0 + p * c + q * s, z = z0 - p * s + q * c;
        let y = Math.max(0.02, top(x, z)) * (0.8 + lift * 0.22) + 0.02;
        // sharp folds, and one corner rolled up
        for (const f of folds) y += (Math.abs((((p * Math.cos(f.a) + q * Math.sin(f.a)) * f.f + f.p + 9) % 1) * 2 - 1) - 0.5) * f.h;
        const curl = Math.max(0, (Math.cos(ft) * p) / long + (Math.sin(ft) * q) / wide - 0.24);
        pts.push([x - Math.cos(ft) * curl * 0.35 * c, Math.max(0.01, y) + curl * curl * 1.9, z + Math.cos(ft) * curl * 0.35 * s]);
        uvs.push([u0 + p / repeat, v0 + q / repeat]);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (rnd(i + 3, j + 5, seed + k) < 0.05) continue;
        const a = j * (nx + 1) + i;
        for (const t of [[a, a + 1, a + nx + 2], [a, a + nx + 2, a + nx + 1]]) {
          const [A, B, C] = t.map((v) => pts[v]!) as [V3, V3, V3];
          let nx0 = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), ny0 = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), nz0 = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
          const l = Math.hypot(nx0, ny0, nz0) || 1, up = ny0 < 0 ? -1 : 1;
          nx0 *= up / l;
          ny0 *= up / l;
          nz0 *= up / l;
          for (const side of [1, -1]) {
            const b = o.pos.length / 3;
            for (const v of t) {
              o.pos.push(...pts[v]!);
              o.nor.push(nx0 * side, ny0 * side, nz0 * side);
              o.uv.push(...uvs[v]!);
              const g = tone * (side > 0 ? 1 : 0.55);
              o.col.push(g, g, g, 1);
            }
            // the side the normal points to is the front (clockwise in a left-handed world)
            if (up * side > 0) o.idx.push(b, b + 2, b + 1);
            else o.idx.push(b, b + 1, b + 2);
          }
        }
      }
  }
  return o;
}
type V3 = [number, number, number];

/** One light for a whole mesh (terrain maps). */
export function lightOf(m: Mesh, l: Float32Array, scene: Scene): void {
  const n = m.getTotalVertices(), e = scene.getEngine();
  for (const [k, o] of [['wlI0', 0], ['wlI1', 4]] as const) {
    const a = new Uint8Array(n * 4), c = [0, 1, 2, 3].map((j) => Math.round(Math.min(1, l[o + j]!) * 255));
    for (let i = 0; i < n * 4; i++) a[i] = c[i & 3]!;
    m.setVerticesBuffer(new VertexBuffer(e, a, k, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
  }
}
