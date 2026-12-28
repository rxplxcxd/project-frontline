/**
 * Breaks a model into parts: what was made as a part of its own (a leg, a drawer, a wheel) stays
 * whole, anything larger comes apart along ragged lines. The pieces are the model's own surfaces,
 * so a green locker leaves green sheets and an oak desk leaves oak boards.
 */
import type { CollisionWorld, Refine } from '@frontline/game-core';
import { Mesh, PBRMaterial, Quaternion, Vector3, VertexBuffer, VertexData, type Material, type Scene } from '../babylon';
import type { Geo } from '../libAssets';
import type { PieceSurface } from '../libraryRenderer';
import { fly, type Flyer } from './fly';
import { rnd } from './panel';

interface Skin {
  material: Material;
  /** Corners relative to the middle of their part, three per triangle. */
  rel: Float32Array;
  nrm: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  /** First corner of every part, and the end. */
  first: Int32Array;
}
export interface Broken {
  parts: { c: Vector3; half: [number, number, number]; thin: 0 | 1 | 2 }[];
  skins: Skin[];
  corners: number;
}

/** Corner on its way through the cutting: place, normal, picture, colour. */
type C = [number, number, number, number, number, number, number, number, number, number, number];

/** `n`: into how many parts, about. `most`: triangles the result may have. */
export function breakModel(list: readonly PieceSurface[], n: number, seed: number, most: number): Broken {
  let k = seed * 7919;
  const R = () => rnd(k++, seed, 91);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], count = list.reduce((x, { geo }) => x + geo.idx.length / 3, 0);
  // running area and middle of every triangle
  const sum = new Float64Array(count), mid = new Float64Array(count * 3);
  let area = 0, at = 0;
  for (const { geo: { pos: P, idx: I } } of list) {
    for (let i = 0; i < P.length; i++) (lo[i % 3] = Math.min(lo[i % 3]!, P[i]!)), (hi[i % 3] = Math.max(hi[i % 3]!, P[i]!));
    for (let t = 0; t < I.length; t += 3, at++) {
      const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      sum[at] = area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      for (let j = 0; j < 3; j++) mid[at * 3 + j] = (P[a + j]! + P[b + j]! + P[c + j]!) / 3;
    }
  }
  const size = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!, 0.05);
  /** A triangle by chance, large ones more often. */
  const spot = () => {
    const w = R() * area;
    let a = 0, b = count - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (sum[m]! < w) a = m + 1;
      else b = m;
    }
    return a * 3;
  };
  // middles of the parts: spread over the surface, each as far from the others as a few tries allow
  const mids = new Float64Array(n * 3);
  let have = 0;
  const gap = (x: number, y: number, z: number): [number, number] => {
    let b = 0, bd = Infinity;
    for (let i = 0; i < have; i++) {
      const d = (mids[i * 3]! - x) ** 2 + (mids[i * 3 + 1]! - y) ** 2 + (mids[i * 3 + 2]! - z) ** 2;
      if (d < bd) (bd = d), (b = i);
    }
    return [b, bd];
  };
  const nearest = (x: number, y: number, z: number) => gap(x, y, z)[0];
  while (have < n) {
    let best = spot(), bd = -1;
    for (let i = 0; have && i < 10; i++) {
      const p = spot(), d = gap(mid[p]!, mid[p + 1]!, mid[p + 2]!)[1];
      if (d > bd) (bd = d), (best = p);
    }
    for (let j = 0; j < 3; j++) mids[have * 3 + j] = mid[best + j] ?? 0;
    have++;
  }
  const grain = Math.max(0.05, size / 6, Math.sqrt((2.4 * area) / most)) ** 2;
  // per surface and part: triangles that stay closed and triangles torn open, by number, and what was cut smaller
  const bags = <T>() => list.map(() => Array.from({ length: n }, (): T[] => [])), shut = bags<number>(), open = bags<number>(), cut = bags<C>();
  list.forEach(({ geo }, s) => {
    const { pos: P, nrm: N, uv: U, col: K, idx: I } = geo, root = components(geo), id = new Int32Array(root.length).fill(-1), box: number[] = [], own: number[] = [];
    for (let i = 0; i < root.length; i++) {
      let b = id[root[i]!]!;
      if (b < 0) (b = id[root[i]!] = box.length), box.push(1e9, 1e9, 1e9, -1e9, -1e9, -1e9);
      for (let j = 0; j < 3; j++) (box[b + j] = Math.min(box[b + j]!, P[i * 3 + j]!)), (box[b + 3 + j] = Math.max(box[b + 3 + j]!, P[i * 3 + j]!));
    }
    for (let b = 0; b < box.length; b += 6) own[b] = Math.hypot(box[b + 3]! - box[b]!, box[b + 4]! - box[b + 1]!, box[b + 5]! - box[b + 2]!) < size * 0.45 ? nearest((box[b]! + box[b + 3]!) / 2, (box[b + 1]! + box[b + 4]!) / 2, (box[b + 2]! + box[b + 5]!) / 2) : -1;
    const long = (a: number, b: number) => (P[a]! - P[b]!) ** 2 + (P[a + 1]! - P[b + 1]!) ** 2 + (P[a + 2]! - P[b + 2]!) ** 2;
    const corner = (i: number): C => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!, U ? U[i * 2]! : 0, U ? U[i * 2 + 1]! : 0, K ? K[i * 4]! : 1, K ? K[i * 4 + 1]! : 1, K ? K[i * 4 + 2]! : 1];
    const far = (p: C, q: C) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2, half = (p: C, q: C) => p.map((v, i) => (v + q[i]!) / 2) as C;
    const stack: [C, C, C][] = [];
    for (let t = 0; t < I.length; t += 3) {
      const mine = own[id[root[I[t]!]!]!]!, a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      if (mine >= 0) {
        shut[s]![mine]!.push(t);
        continue;
      }
      if (Math.max(long(a, b), long(b, c), long(c, a)) <= grain) {
        open[s]![nearest((P[a]! + P[b]! + P[c]!) / 3, (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3)]!.push(t);
        continue;
      }
      stack.push([corner(I[t]!), corner(I[t + 1]!), corner(I[t + 2]!)]);
      while (stack.length) {
        const [x, y, z] = stack.pop()!, e0 = far(x, y), e1 = far(y, z), e2 = far(z, x), top = Math.max(e0, e1, e2);
        if (top <= grain) cut[s]![nearest((x[0] + y[0] + z[0]) / 3, (x[1] + y[1] + z[1]) / 3, (x[2] + y[2] + z[2]) / 3)]!.push(x, y, z);
        else if (top === e0) {
          const m = half(x, y);
          stack.push([x, m, z], [m, y, z]);
        } else if (top === e1) {
          const m = half(y, z);
          stack.push([x, y, m], [x, m, z]);
        } else {
          const m = half(z, x);
          stack.push([x, y, m], [m, y, z]);
        }
      }
    }
  });
  // middles and sizes of what came out
  const parts: Broken['parts'] = [], used: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
    let any = false;
    const grow = (p: ArrayLike<number>, o: number) => {
      any = true;
      for (let j = 0; j < 3; j++) (a[j] = Math.min(a[j]!, p[o + j]!)), (b[j] = Math.max(b[j]!, p[o + j]!));
    };
    list.forEach(({ geo: { pos, idx } }, s) => {
      for (const bag of [shut[s]![i]!, open[s]![i]!]) for (const t of bag) for (let j = 0; j < 3; j++) grow(pos, idx[t + j]! * 3);
      for (const c of cut[s]![i]!) grow(c, 0);
    });
    if (!any) continue;
    const half: [number, number, number] = [Math.max(0.008, (b[0]! - a[0]!) / 2), Math.max(0.008, (b[1]! - a[1]!) / 2), Math.max(0.008, (b[2]! - a[2]!) / 2)];
    used.push(i);
    parts.push({ c: new Vector3((a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2), half, thin: half[1] <= half[0] && half[1] <= half[2] ? 1 : half[0] < half[2] ? 0 : 2 });
  }
  let corners = 0;
  const skins: Skin[] = [];
  list.forEach(({ geo: { pos: P, nrm: N, uv: U, col: K, idx: I }, material }, s) => {
    // a sheet has two sides, and one now sees the inner one
    const both = material.backFaceCulling, all = used.reduce((x, i) => x + shut[s]![i]!.length * 3 + (open[s]![i]!.length * 3 + cut[s]![i]!.length) * (both ? 2 : 1), 0);
    if (!all) return;
    const rel = new Float32Array(all * 3), nrm = new Float32Array(all * 3), uv = U && new Float32Array(all * 2), col = K && new Float32Array(all * 4), first = new Int32Array(used.length + 1);
    let v = 0;
    used.forEach((i, at) => {
      first[at] = v;
      const { x, y, z } = parts[at]!.c;
      const put = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, tu: number, tv: number, r: number, g: number, b: number, dark: boolean) => {
        const o = v * 3, f = dark ? -1 : 1, l = dark ? 0.45 : 1;
        (rel[o] = px - x), (rel[o + 1] = py - y), (rel[o + 2] = pz - z);
        (nrm[o] = nx * f), (nrm[o + 1] = ny * f), (nrm[o + 2] = nz * f);
        if (uv) (uv[v * 2] = tu), (uv[v * 2 + 1] = tv);
        if (col) (col[v * 4] = r * l), (col[v * 4 + 1] = g * l), (col[v * 4 + 2] = b * l), (col[v * 4 + 3] = 1);
        v++;
      };
      const own = (c: number, dark: boolean) => put(P[c * 3]!, P[c * 3 + 1]!, P[c * 3 + 2]!, N[c * 3]!, N[c * 3 + 1]!, N[c * 3 + 2]!, U ? U[c * 2]! : 0, U ? U[c * 2 + 1]! : 0, K ? K[c * 4]! : 1, K ? K[c * 4 + 1]! : 1, K ? K[c * 4 + 2]! : 1, dark);
      const made = (c: C, dark: boolean) => put(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], dark);
      for (const t of shut[s]![i]!) for (let j = 0; j < 3; j++) own(I[t + j]!, false);
      for (const t of open[s]![i]!) {
        for (let j = 0; j < 3; j++) own(I[t + j]!, false);
        if (both) own(I[t]!, true), own(I[t + 2]!, true), own(I[t + 1]!, true);
      }
      const bag = cut[s]![i]!;
      for (let t = 0; t < bag.length; t += 3) {
        for (let j = 0; j < 3; j++) made(bag[t + j]!, false);
        if (both) made(bag[t]!, true), made(bag[t + 2]!, true), made(bag[t + 1]!, true);
      }
    });
    first[used.length] = v;
    corners += v;
    skins.push({ material, rel, nrm, uv, col, first });
  });
  return { parts, skins, corners };
}

/** Number of the connected part each corner belongs to; corners in one place belong together. */
function components(g: Geo): Int32Array {
  const n = g.pos.length / 3, root = new Int32Array(n), place = new Int32Array(n * 3), size = 1 << (32 - Math.clz32(n * 2)), slot = new Int32Array(size).fill(-1);
  for (let i = 0; i < n; i++) {
    const x = (place[i * 3] = Math.round(g.pos[i * 3]! * 500)), y = (place[i * 3 + 1] = Math.round(g.pos[i * 3 + 1]! * 500)), z = (place[i * 3 + 2] = Math.round(g.pos[i * 3 + 2]! * 500));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1), w: number;
    while ((w = slot[h]!) >= 0 && (place[w * 3] !== x || place[w * 3 + 1] !== y || place[w * 3 + 2] !== z)) h = (h + 1) & (size - 1);
    if (w < 0) slot[h] = i;
    root[i] = w < 0 ? i : w;
  }
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]!]!;
    return i;
  };
  for (let t = 0; t < g.idx.length; t += 3) {
    const a = find(g.idx[t]!), b = find(g.idx[t + 1]!), c = find(g.idx[t + 2]!);
    root[b] = a;
    root[find(c)] = a;
  }
  for (let i = 0; i < n; i++) root[i] = find(i);
  return root;
}

interface Heap {
  flyers: Flyer[];
  scale: number;
  skins: { skin: Skin; mesh: Mesh; pos: Float32Array; nrm: Float32Array }[];
  t: number;
  life: number;
  moving: boolean;
  told: number;
  onLand: (at: Vector3, speed: number, size: number) => void;
}

export interface Throw {
  /** Middle and turn of the whole piece as it breaks, and the middle in its model's own space. */
  at: Vector3;
  q: Quaternion;
  mid: Vector3;
  scale: number;
  /** Speed of a part from where it is. */
  speed: (p: Vector3, half: readonly [number, number, number]) => Vector3;
  spin: number;
  bounce: number;
  life: number;
  light: readonly [ArrayLike<number>, ArrayLike<number>] | null;
  onLand: Heap['onLand'];
}

const A = new Vector3();

export class Parts {
  private readonly list: Heap[] = [];

  constructor(private readonly scene: Scene, private world: CollisionWorld, private readonly exact: Refine, readonly cap: number, private readonly shadows: boolean) {}

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  get count(): number {
    return this.list.length;
  }

  /** Room for one more without taking something out of the air. */
  get room(): boolean {
    return this.list.length < this.cap || this.list.some((h) => !h.moving);
  }

  /** The mesh of one skin; its corners are written anew in every frame while it flies. */
  private drawn(skin: Pick<Skin, 'material' | 'rel' | 'uv' | 'col'>, light: Throw['light']): { mesh: Mesh; pos: Float32Array; nrm: Float32Array } {
    const mesh = new Mesh('part', this.scene), v = new VertexData(), n = skin.rel.length / 3, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    v.positions = pos;
    v.normals = nrm;
    if (skin.uv) v.uvs = skin.uv;
    if (skin.col) v.colors = skin.col;
    v.indices = idx;
    v.applyToMesh(mesh, true);
    if (light)
      for (const [key, l] of [['wlI0', light[0]], ['wlI1', light[1]]] as const) {
        const a = new Uint8Array(n * 4);
        for (let i = 0; i < a.length; i++) a[i] = Math.min(255, l[i & 3]! * 255);
        mesh.setVerticesBuffer(new VertexBuffer(this.scene.getEngine(), a, key, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
      }
    mesh.hasVertexAlpha = false;
    mesh.material = skin.material;
    mesh.isPickable = false;
    mesh.receiveShadows = this.shadows;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    if (skin.material instanceof PBRMaterial && skin.material.alpha < 1) mesh.alphaIndex = 11;
    return { mesh, pos, nrm };
  }

  /** A crumb of a material, never shown, so that its shader is ready when something made of it breaks. */
  crumb(material: Material, lit: boolean, painted = true): Mesh {
    const none = new Float32Array(4);
    return this.drawn({ material, rel: new Float32Array(9), uv: new Float32Array(6), col: painted ? new Float32Array(12) : null }, lit ? [none, none] : null).mesh;
  }

  add(b: Broken, o: Throw): void {
    while (this.list.length >= this.cap) this.drop(this.list.find((h) => !h.moving) ?? this.list[0]!);
    const s = o.scale;
    const flyers = b.parts.map((x): Flyer => {
      const p = x.c.subtract(o.mid).scale(s).applyRotationQuaternion(o.q).add(o.at), half: [number, number, number] = [x.half[0] * s, x.half[1] * s, x.half[2] * s], r = Math.random;
      return { p, q: o.q.clone(), v: o.speed(p, half), axis: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: o.spin * (0.4 + r()), half, thin: x.thin, lying: -1, to: null, bounce: o.bounce };
    });
    const skins = b.skins.map((skin) => ({ skin, ...this.drawn(skin, o.light) }));
    const h: Heap = { flyers, scale: s, skins, t: 0, life: o.life, moving: true, told: 0, onLand: o.onLand };
    this.list.push(h);
    this.pose(h, true);
  }

  /** Writes the corners of the parts that moved. */
  private pose(h: Heap, all: boolean): void {
    for (const { skin, mesh, pos, nrm } of h.skins) {
      h.flyers.forEach((f, i) => {
        if (!all && f.lying > 0.3 && !f.to) return;
        const { x, y, z, w } = f.q, a = skin.first[i]!, b = skin.first[i + 1]!;
        const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y + z * w), m02 = 2 * (x * z - y * w), m10 = 2 * (x * y - z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z + x * w), m20 = 2 * (x * z + y * w), m21 = 2 * (y * z - x * w), m22 = 1 - 2 * (x * x + y * y);
        const { rel: R, nrm: N } = skin, s = h.scale, px = f.p.x, py = f.p.y, pz = f.p.z;
        for (let k = a * 3; k < b * 3; k += 3) {
          const rx = R[k]! * s, ry = R[k + 1]! * s, rz = R[k + 2]! * s, nx = N[k]!, ny = N[k + 1]!, nz = N[k + 2]!;
          pos[k] = rx * m00 + ry * m10 + rz * m20 + px;
          pos[k + 1] = rx * m01 + ry * m11 + rz * m21 + py;
          pos[k + 2] = rx * m02 + ry * m12 + rz * m22 + pz;
          nrm[k] = nx * m00 + ny * m10 + nz * m20;
          nrm[k + 1] = nx * m01 + ny * m11 + nz * m21;
          nrm[k + 2] = nx * m02 + ny * m12 + nz * m22;
        }
      });
      mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
      mesh.updateVerticesData(VertexBuffer.NormalKind, nrm);
    }
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const h = this.list[i]!;
      h.t += dt;
      if (h.moving) {
        let moving = false;
        for (const f of h.flyers) {
          const speed = fly(f, this.world, dt, 0.22, this.exact);
          if (speed > 1 && h.told < 4) {
            h.told++;
            h.onLand(A.copyFrom(f.p), speed, f.half[0] * f.half[1] * f.half[2] * 8);
          }
          if (f.lying < 0.35) moving = true;
        }
        this.pose(h, false);
        h.moving = moving && h.t < 9;
      } else if (h.t > h.life) {
        for (const s of h.skins) s.mesh.position.y -= dt * 0.22;
        if (h.t > h.life + 1.6) this.drop(h);
      }
    }
  }

  /** What rests on something that has gone falls on. */
  wake(a: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }): void {
    for (const h of this.list) {
      if (h.t > h.life) continue;
      for (const f of h.flyers) {
        if (f.lying < 0 || f.p.x < a.min.x - 0.4 || f.p.x > a.max.x + 0.4 || f.p.z < a.min.z - 0.4 || f.p.z > a.max.z + 0.4 || f.p.y < a.min.y - 0.4 || f.p.y > a.max.y + 0.8) continue;
        f.lying = -1;
        f.to = null;
        f.v.setAll(0);
        h.moving = true;
      }
    }
  }

  private drop(h: Heap): void {
    this.list.splice(this.list.indexOf(h), 1);
    for (const s of h.skins) s.mesh.dispose(false, false);
  }

  clear(): void {
    for (const h of [...this.list]) this.drop(h);
  }
}
