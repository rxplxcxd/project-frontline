/**
 * Draws the model library's placements of a map (MapDef.library): furniture, vehicles, plant,
 * boats, plants – tens of thousands of pieces, of which only the surroundings of the camera
 * exist at any moment.
 *
 * Pieces are grouped by room (outdoors: by 20 m cell) and size class. A group appears
 * within its class's distance and goes again beyond it. Its flat-shaded parts are merged into one
 * mesh per shared material; textured models are drawn as instances of one template. Groups beyond
 * a few metres use the light meshes. Building is spread over frames: never more than a few
 * milliseconds at once.
 */
import { eachPlacement, type LibraryData, type LibraryPiece, type MapDef } from '@frontline/game-core';
import { Matrix, Mesh, Quaternion, Vector3, VertexBuffer, VertexData, type InstancedMesh, type Scene } from './babylon';
import { FAR_TINT, LIB_LOOK, LibLoader, LibMaterials, packSurface, type LibClass, type LibModel, type LibPart } from './libAssets';
import type { QualityProfile } from './quality';

/** Cells (m): outdoors, and for halls too large to be one group. */
const CELL = 20;
/** Largest side (m) of each size class and its draw distance outdoors and in rooms. */
const CLASSES: { size: number; far: number; inside: number }[] = [
  { size: 0.4, far: 12, inside: 8 },
  { size: 1, far: 32, inside: 15 },
  { size: 2.4, far: 70, inside: 24 },
  { size: 6.5, far: 170, inside: 34 },
  { size: 1e9, far: 700, inside: 70 },
];
/** Full detail within this distance of a group's box, by size class. */
const NEAR = [5, 7, 10, 24, 50];
/** Things in rooms the camera is not in count as this much further away: walls hide most of them. */
const OTHER_ROOM = 1.8;
/** The same seen from outdoors, through windows and doors. */
const FROM_OUTSIDE = 1.25;
/** Large things cast real-time shadows up to here (the shadow map covers about 75 m). */
const SHADOW_FAR = 80;

interface Piece extends LibraryPiece {
  gone?: boolean;
}

interface Group {
  pieces: Piece[];
  cls: number;
  /** Room index, or -1 outdoors. */
  room: number;
  /** Draw distance before the profile's scale. */
  far: number;
  casts: boolean;
  min: Vector3;
  max: Vector3;
  models: number[];
  /** -1 nothing, 0 full detail, 1 light meshes. */
  state: -1 | 0 | 1;
  want: -1 | 0 | 1;
  dist: number;
  meshes: Mesh[];
  instances: InstancedMesh[];
  dirty: boolean;
}

interface Geo {
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  idx: Uint32Array | Uint16Array | Int32Array | number[];
}

interface FlatPart {
  p: Geo;
  m: Matrix;
  /** Fourth colour channel (see packSurface) and brightness, for the shared far material. */
  pack?: number;
  k?: number;
}

export interface LibraryStats {
  groups: number;
  shown: number;
  models: number;
  loading: number;
  waiting: number;
  meshes: number;
  instances: number;
  failed: number;
  textureMB: number;
}

export class LibraryRenderer {
  private mats: LibMaterials;
  private loader: LibLoader;
  private groups: Group[] = [];
  private byPiece: Group[] = [];
  private ready = new Map<number, LibModel | null>();
  private loading = new Set<number>();
  /** Groups showing each model; models nobody shows are freed when memory runs short. */
  private users = new Map<number, number>();
  private lastUsed = new Map<number, number>();
  private geo = new WeakMap<Mesh, Geo>();
  private at = new Vector3(1e9, 1e9, 1e9);
  private clock = 0;
  private queue: Group[] = [];
  private disposed = false;
  private texBudget: number;
  private scale: number;
  private maxLoads: number;
  /** Told when large meshes come and go, for the shadow map. */
  onCasters: ((add: Mesh[], remove: Mesh[]) => void) | null = null;

  constructor(private scene: Scene, base: string, private map: MapDef, private data: LibraryData, private q: QualityProfile, private light: (p: Vector3, r: number) => { r: number; g: number; b: number }) {
    this.mats = new LibMaterials(scene, base, q);
    const mobile = q.family === 'mobile', small = q.texSize < 1024;
    // pixels per metre a skin can show on this profile
    const density = q.id === 'mobile-balanced' || q.id === 'pc-performance' ? 200 : mobile ? 280 : small ? 320 : q.lodBias > 1.4 ? 1200 : 640, cap = mobile || small ? 512 : 1024;
    const side = new Map(data.ids.map((id, i) => [id, Math.min(cap, Math.max(128, 2 ** Math.round(Math.log2((data.size[i]! / 100) * density))))]));
    this.loader = new LibLoader(scene, base, this.mats, q, { hash: new Map(data.ids.map((id, i) => [id, data.sha[i]!])), plainBelow: mobile || small ? 1.3 : 0, texSide: (id) => side.get(id) ?? cap });
    this.texBudget = (mobile ? 140 : small ? 220 : 560) * 1e6;
    this.restore = scene.getEngine().onContextRestoredObservable.add(() => this.reset());
    this.scale = 0.55 + 0.45 * q.lodBias;
    this.maxLoads = mobile ? 4 : 8;
    const groups = new Map<string, Group>();
    eachPlacement(data, (p, i) => {
      const size = data.size[p.model]! / 100;
      const cls = CLASSES.findIndex((c) => size <= c.size), c = CLASSES[cls]!;
      const inside = p.room >= 0;
      // big things stand alone: they are few, and how far they show depends on their size
      const key = cls === 4 ? `b${i}` : `${inside ? p.room : 'o'}_${cls}_${Math.floor(p.x / CELL)}_${Math.floor(p.z / CELL)}`;
      let g = groups.get(key);
      if (!g) {
        const far = inside ? c.inside : cls === 4 ? Math.min(c.far, Math.max(190, size * 24)) : c.far;
        g = { pieces: [], cls, room: p.room, far, casts: false, min: new Vector3(1e9, 1e9, 1e9), max: new Vector3(-1e9, -1e9, -1e9), models: [], state: -1, want: -1, dist: 1e9, meshes: [], instances: [], dirty: false };
        groups.set(key, g);
      }
      g.pieces.push(p);
      const h = size / 2;
      g.min.minimizeInPlaceFromFloats(p.x - h, p.y, p.z - h);
      g.max.maximizeInPlaceFromFloats(p.x + h, p.y + size, p.z + h);
      this.byPiece[i] = g;
    });
    this.groups = [...groups.values()];
    for (const g of this.groups) g.models = [...new Set(g.pieces.map((p) => p.model))];
  }

  /** Distance from the camera to a group's box; other rooms and other storeys count for more. */
  private distance(g: Group, c: Vector3, room: number): number {
    const dx = Math.max(g.min.x - c.x, 0, c.x - g.max.x), dz = Math.max(g.min.z - c.z, 0, c.z - g.max.z);
    const inside = g.room >= 0;
    const dy = Math.max(g.min.y - c.y, 0, c.y - g.max.y) * (inside ? 3 : 1);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (g.room === room) return d;
    return inside ? d * (room < 0 ? FROM_OUTSIDE : OTHER_ROOM) : g.cls < 3 ? d * 1.4 : d;
  }

  /** The room the camera stands in, or -1. */
  private roomAt(c: Vector3): number {
    const list = this.map.rooms ?? [];
    for (let i = 0; i < list.length; i++) {
      const r = list[i]!;
      if (c.x > r.x0 && c.x < r.x1 && c.z > r.z0 && c.z < r.z1 && c.y > r.y - 0.3 && c.y < r.y + 3.1) return i;
    }
    return -1;
  }

  private plan(cam: Vector3): void {
    this.at.copyFrom(cam);
    this.stale = false;
    this.queue.length = 0;
    const room = this.roomAt(cam), add: Mesh[] = [], drop: Mesh[] = [];
    for (const g of this.groups) {
      const far = g.far * this.scale, d = (g.dist = this.distance(g, cam, room));
      // a margin on both limits, so standing on one does not switch to and fro
      if (d > far * (g.state >= 0 ? 1.15 : 1)) g.want = -1;
      else g.want = d < NEAR[g.cls]! * this.scale * (g.state === 0 ? 1.25 : 1) ? 0 : 1;
      if (g.want === -1) {
        if (g.state !== -1) this.clear(g);
      } else if (g.want !== g.state || g.dirty) this.queue.push(g);
      if (g.state !== -1 && g.casts !== this.shouldCast(g)) {
        g.casts = !g.casts;
        (g.casts ? add : drop).push(...this.drawn(g));
      }
    }
    if (add.length || drop.length) this.onCasters?.(add, drop);
    this.queue.sort((a, b) => (a.state === -1 ? 0 : 40) + a.dist - (b.state === -1 ? 0 : 40) - b.dist);
    this.wanted = [...new Set(this.queue.flatMap((g) => g.models))];
    this.pump();
  }

  private shouldCast(g: Group): boolean {
    return g.cls >= 2 && g.room < 0 && g.dist < SHADOW_FAR && this.q.shadows > 0;
  }

  private drawn(g: Group): Mesh[] {
    return [...g.meshes.filter((m) => m.name !== 'libmerge_shadow'), ...(g.instances as unknown as Mesh[])];
  }

  private wanted: number[] = [];
  /** Keeps a few downloads going, nearest models first. */
  private pump(least = 0): void {
    for (const model of this.wanted) {
      const limit = Math.max(least, this.clock < this.hurry ? this.maxLoads * 2 : this.maxLoads);
      if (this.loading.size >= limit) return;
      if (this.ready.has(model) || this.loading.has(model)) continue;
      this.loading.add(model);
      void this.loader.load(this.data.ids[model]!).then((m) => {
        this.loading.delete(model);
        if (this.disposed) return;
        this.ready.set(model, m);
        this.lastUsed.set(model, this.clock);
        this.pump(least);
      });
    }
  }

  update(dt: number, cam: Vector3): void {
    this.clock += dt;
    const moved = Vector3.DistanceSquared(cam, this.at);
    // after a jump (match start, respawn) everything around is missing at once: hurry for a while
    if (moved > 900) this.hurry = this.clock + 5;
    if (this.stale || moved > 1.2) this.plan(cam);
    this.work(this.clock < this.hurry ? 10 : 3.5);
    this.trim();
  }

  /** Builds waiting groups whose models are all here, nearest first, for so many milliseconds. */
  private work(ms: number): void {
    const t0 = performance.now();
    for (let i = 0; i < this.queue.length; i++) {
      const g = this.queue[i]!;
      if (!g.models.every((m) => this.ready.has(m))) continue;
      this.build(g, g.want as 0 | 1);
      this.queue.splice(i--, 1);
      if (performance.now() - t0 > ms) return;
    }
  }

  /** Loads and builds everything around a place at once (behind a loading screen or a fade). */
  async prime(cam: Vector3, timeout = 20000): Promise<void> {
    const end = performance.now() + timeout;
    this.plan(cam);
    this.pump(24);
    while (!this.disposed && this.queue.length && performance.now() < end) {
      this.work(30);
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  private stale = false;
  private hurry = 0;

  private geometry(m: Mesh): Geo {
    let g = this.geo.get(m);
    if (!g) {
      const f = (k: string) => { const d = m.getVerticesData(k); return d ? (d instanceof Float32Array ? d : new Float32Array(d)) : null; };
      let col = f(VertexBuffer.ColorKind);
      const n = m.getTotalVertices();
      if (col && col.length === n * 3) { const c4 = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) (c4[i * 4] = col[i * 3]!), (c4[i * 4 + 1] = col[i * 3 + 1]!), (c4[i * 4 + 2] = col[i * 3 + 2]!); col = c4; }
      g = { pos: f(VertexBuffer.PositionKind)!, nrm: f(VertexBuffer.NormalKind) ?? new Float32Array(n * 3), uv: f(VertexBuffer.UVKind), col, idx: m.getIndices() ?? Array.from({ length: n }, (_, i) => i) };
      this.geo.set(m, g);
    }
    return g;
  }

  /** Rotation and position of a piece: laid on its side if so, turned, foot on its spot. */
  private matrix(p: LibraryPiece, model: LibModel): Matrix {
    const yaw = Matrix.RotationY((p.rot * Math.PI) / 180), at = Matrix.Translation(p.x, p.y, p.z);
    if (!p.lay) return yaw.multiply(at);
    let w = 0, h = 0, d = 0;
    for (const x of (model.variants[p.variant] ?? model.variants[0]!).lod0) {
      const b = x.mesh.getBoundingInfo().boundingBox;
      w = Math.max(w, Math.abs(b.minimum.x), Math.abs(b.maximum.x));
      h = Math.max(h, b.maximum.y);
      d = Math.max(d, Math.abs(b.minimum.z), Math.abs(b.maximum.z));
    }
    const roll = p.lay === 1 ? Matrix.RotationZ(Math.PI / 2).multiply(Matrix.Translation(h / 2, w, 0)) : Matrix.RotationX(-Math.PI / 2).multiply(Matrix.Translation(0, d, h / 2));
    return roll.multiply(yaw).multiply(at);
  }

  private build(g: Group, lod: 0 | 1): void {
    const oldMeshes = g.meshes, oldInst = g.instances, was = g.state;
    g.meshes = [];
    g.instances = [];
    const flat = new Map<LibClass, FlatPart[]>();
    const c0 = g.pieces[0]!, dim = g.room >= 0 ? 0.9 : 1;
    const probe = this.map.terrain ? { r: dim, g: dim, b: dim } : this.light(new Vector3(c0.x, c0.y + 1, c0.z), 2);
    for (const p of g.pieces) {
      if (p.gone) continue;
      const model = this.ready.get(p.model);
      if (!model) continue;
      const v = model.variants[p.variant] ?? model.variants[0]!;
      const parts: LibPart[] = lod && v.lod1.length ? v.lod1 : v.lod0;
      const m = this.matrix(p, model);
      for (const part of parts) {
        if (part.cls) (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ p: this.geometry(part.mesh), m });
        else {
          const inst = part.mesh.createInstance(part.mesh.name);
          const s = new Vector3(), q = new Quaternion(), t = new Vector3();
          m.decompose(s, q, t);
          inst.position.copyFrom(t);
          inst.rotationQuaternion = q;
          inst.isPickable = false;
          inst.setEnabled(true);
          inst.freezeWorldMatrix();
          inst.doNotSyncBoundingInfo = true;
          g.instances.push(inst);
        }
      }
    }
    if (lod) {
      // some metres away the fine textures no longer show: everything opaque in one draw call
      const solid: FlatPart[] = [];
      for (const [cls, list] of flat) {
        if (LIB_LOOK[cls].alpha !== undefined || LIB_LOOK[cls].twoSided) g.meshes.push(this.merge(cls, list, probe));
        else for (const x of list) solid.push({ ...x, pack: packSurface(cls), k: LIB_LOOK[cls].tex ? FAR_TINT : 1 });
      }
      if (solid.length) g.meshes.push(this.merge(null, solid, probe));
    } else for (const [cls, list] of flat) g.meshes.push(this.merge(cls, list, probe));
    const shade = g.cls >= 1 && (!lod || g.dist < 16) ? this.contact(g) : null;
    if (shade) g.meshes.push(shade);
    g.state = lod;
    g.dirty = false;
    if (was === -1) for (const m of g.models) this.users.set(m, (this.users.get(m) ?? 0) + 1);
    const had = g.casts;
    g.casts = this.shouldCast(g);
    if (had || g.casts) this.onCasters?.(g.casts ? this.drawn(g) : [], had ? [...oldMeshes, ...(oldInst as unknown as Mesh[])] : []);
    for (const m of oldMeshes) m.dispose(false, false);
    for (const i of oldInst) i.dispose();
  }

  private merge(cls: LibClass | null, list: FlatPart[], tint: { r: number; g: number; b: number }): Mesh {
    let nv = 0, ni = 0;
    for (const { p } of list) (nv += p.pos.length / 3), (ni += p.idx.length);
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 4), idx = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const { p, m, pack = 1, k: bright = 1 } of list) {
      const tr = tint.r * bright, tg = tint.g * bright, tb = tint.b * bright;
      const a = m.m, n = p.pos.length / 3;
      for (let k = 0; k < n; k++) {
        const x = p.pos[k * 3]!, y = p.pos[k * 3 + 1]!, z = p.pos[k * 3 + 2]!, o = (v + k) * 3;
        pos[o] = x * a[0]! + y * a[4]! + z * a[8]! + a[12]!;
        pos[o + 1] = x * a[1]! + y * a[5]! + z * a[9]! + a[13]!;
        pos[o + 2] = x * a[2]! + y * a[6]! + z * a[10]! + a[14]!;
        const nx = p.nrm[k * 3]!, ny = p.nrm[k * 3 + 1]!, nz = p.nrm[k * 3 + 2]!;
        nrm[o] = nx * a[0]! + ny * a[4]! + nz * a[8]!;
        nrm[o + 1] = nx * a[1]! + ny * a[5]! + nz * a[9]!;
        nrm[o + 2] = nx * a[2]! + ny * a[6]! + nz * a[10]!;
        const q = (v + k) * 4;
        col[q] = (p.col ? p.col[k * 4]! : 1) * tr;
        col[q + 1] = (p.col ? p.col[k * 4 + 1]! : 1) * tg;
        col[q + 2] = (p.col ? p.col[k * 4 + 2]! : 1) * tb;
        col[q + 3] = pack;
      }
      if (cls && p.uv) uv.set(p.uv, v * 2);
      for (let k = 0; k < p.idx.length; k++) idx[i + k] = p.idx[k]! + v;
      v += n;
      i += p.idx.length;
    }
    const d = new VertexData();
    d.positions = pos;
    d.normals = nrm;
    if (cls) d.uvs = uv;
    d.colors = col;
    d.indices = idx;
    const mesh = new Mesh('libmerge_' + (cls ?? 'far'), this.scene);
    d.applyToMesh(mesh, false);
    mesh.hasVertexAlpha = false;
    mesh.material = cls ? this.mats.get(cls) : this.mats.far();
    mesh.isPickable = false;
    mesh.receiveShadows = this.q.shadows > 0;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    return mesh;
  }

  private feet = new Map<string, [number, number, number, number]>();
  /** Footprint of a model variant: x and z limits of what comes down to the floor. */
  private foot(p: Piece, model: LibModel): [number, number, number, number] {
    const key = `${p.model}_${p.variant}`;
    let f = this.feet.get(key);
    if (!f) {
      f = [1e9, 1e9, -1e9, -1e9];
      for (const x of (model.variants[p.variant] ?? model.variants[0]!).lod0) {
        const v = this.geometry(x.mesh).pos;
        for (let i = 0; i < v.length; i += 3) {
          if (v[i + 1]! > 0.35) continue;
          f[0] = Math.min(f[0], v[i]!);
          f[1] = Math.min(f[1], v[i + 2]!);
          f[2] = Math.max(f[2], v[i]!);
          f[3] = Math.max(f[3], v[i + 2]!);
        }
      }
      this.feet.set(key, f);
    }
    return f;
  }

  /** Soft dark patches where things stand on the floor, so nothing seems to float. */
  private contact(g: Group): Mesh | null {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [];
    const floor = g.room >= 0 ? this.map.rooms![g.room]!.y : null;
    for (const p of g.pieces) {
      if (p.gone || p.lay || (floor === null ? !p.solid : Math.abs(p.y - floor) > 0.06)) continue;
      const model = this.ready.get(p.model);
      if (!model) continue;
      const [x0, z0, x1, z1] = this.foot(p, model);
      const w = x1 - x0, d = z1 - z0;
      if (!(w > 0.12 && d > 0.12)) continue;
      const soft = Math.min(0.75, 0.16 + Math.min(w, d) * 0.4), inner = Math.min(w, d) * 0.1;
      const a = (p.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = pos.length / 3;
      const put = (x: number, z: number, alpha: number) => {
        pos.push(p.x + x * c + z * s, p.y + 0.014, p.z - x * s + z * c);
        nrm.push(0, 1, 0);
        col.push(0, 0, 0, alpha);
      };
      const ring = (o: number, alpha: number) => { put(x0 - o, z0 - o, alpha); put(x1 + o, z0 - o, alpha); put(x1 + o, z1 + o, alpha); put(x0 - o, z1 + o, alpha); };
      ring(-inner, 0.72);
      ring(soft * 0.12, 0.44);
      ring(soft * 0.42, 0.15);
      ring(soft, 0);
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
        const i = base + r * 4 + k, j = base + r * 4 + ((k + 1) % 4);
        idx.push(i, j, i + 4, j, j + 4, i + 4);
      }
    }
    if (!idx.length) return null;
    const v = new VertexData();
    v.positions = pos;
    v.normals = nrm;
    v.colors = col;
    v.indices = idx;
    const m = new Mesh('libmerge_shadow', this.scene);
    v.applyToMesh(m);
    m.hasVertexAlpha = true;
    m.material = this.mats.shadow();
    m.isPickable = false;
    m.freezeWorldMatrix();
    m.doNotSyncBoundingInfo = true;
    return m;
  }

  private clear(g: Group): void {
    if (g.state === -1) return;
    if (g.casts) this.onCasters?.([], this.drawn(g));
    g.casts = false;
    for (const m of g.meshes) m.dispose(false, false);
    for (const i of g.instances) i.dispose();
    g.meshes = [];
    g.instances = [];
    g.state = -1;
    for (const m of g.models) {
      this.users.set(m, this.users.get(m)! - 1);
      this.lastUsed.set(m, this.clock);
    }
  }

  private trimAt = 0;
  /** Frees models nobody shows, longest unused first, while textures are over budget. */
  private trim(): void {
    if (this.clock < this.trimAt) return;
    this.trimAt = this.clock + 2;
    let sum = 0;
    for (const m of this.ready.values()) sum += m?.texels ?? 0;
    const over = this.ready.size > 700;
    if (sum < this.texBudget && !over) return;
    const idle = [...this.ready.keys()].filter((m) => !this.users.get(m) && this.clock - (this.lastUsed.get(m) ?? 0) > 6).sort((a, b) => (this.lastUsed.get(a) ?? 0) - (this.lastUsed.get(b) ?? 0));
    for (const m of idle) {
      if (sum < this.texBudget * 0.8 && this.ready.size < 600) break;
      sum -= this.ready.get(m)?.texels ?? 0;
      this.lastUsed.delete(m);
      this.ready.delete(m);
      this.loader.unload(this.data.ids[m]!);
    }
  }

  /** Takes single pieces out (destroyed): their groups are drawn again without them. */
  remove(indices: readonly number[]): void {
    for (const i of indices) {
      const g = this.byPiece[i];
      if (!g) continue;
      const p = g.pieces.find((x) => x === this.pieceAt(i));
      if (p) p.gone = true;
      g.dirty = true;
    }
    this.stale = true;
  }

  private list: Piece[] | null = null;
  private pieceAt(i: number): Piece | undefined {
    if (!this.list) {
      this.list = [];
      const seen = new Map<Group, number>();
      // pieces entered their groups in placement order
      this.byPiece.forEach((g, k) => { const n = seen.get(g) ?? 0; this.list![k] = g.pieces[n]!; seen.set(g, n + 1); });
    }
    return this.list[i];
  }

  /** True once everything wanted around the camera is on screen. */
  get settled(): boolean {
    return this.queue.length === 0 && this.loading.size === 0;
  }

  stats(): LibraryStats {
    let tex = 0, models = 0;
    for (const m of this.ready.values()) if (m) (tex += m.texels), models++;
    return { groups: this.groups.length, shown: this.groups.filter((g) => g.state !== -1).length, models, loading: this.loading.size, waiting: this.queue.length, meshes: this.groups.reduce((n, g) => n + g.meshes.length, 0), instances: this.groups.reduce((n, g) => n + g.instances.length, 0), failed: this.loader.failed.size, textureMB: Math.round(tex / 1e6) };
  }

  private restore: { remove(): void };
  /** After a lost graphics context: everything loads again. */
  private reset(): void {
    for (const g of this.groups) this.clear(g);
    for (const m of [...this.ready.keys()]) this.loader.unload(this.data.ids[m]!);
    this.ready.clear();
    this.stale = true;
  }

  dispose(): void {
    this.disposed = true;
    this.restore.remove();
    for (const g of this.groups) this.clear(g);
    this.groups.length = 0;
    this.queue.length = 0;
    this.loader.dispose();
  }
}
