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
import { eachPlacement, type LibraryData, type LibraryPiece, type MapDef, type Pose } from '@frontline/game-core';
import { Matrix, Mesh, Quaternion, TransformNode, Vector3, VertexBuffer, VertexData, type InstancedMesh, type Material, type Scene } from './babylon';
import { FAR_TINT, LIB_LOOK, LibLoader, LibMaterials, packSurface, type LibClass, type LibModel, type LibPart } from './libAssets';
import { mapMesh } from './mapMesh';
import type { QualityProfile } from './quality';
import { Char } from './wreck/char';
import { footShade, type FootShade } from './world/footShade';
import { carryLight, worldLight } from './world/worldLight';
import type { Light8 } from './world/placeLight';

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
/** Where corners go that are not to be seen. */
const HIDDEN_Y = -500;
/** Large things cast real-time shadows up to here (the shadow map covers about 75 m). */
const SHADOW_FAR = 80;

interface Piece extends Omit<LibraryPiece, 'lay'> {
  /** How it lies: as it was placed, or as an explosion left it (see Pose in destruction/structure.ts). */
  lay: Pose['lay'];
  /** Broken, or on its way through the air. */
  gone?: boolean;
  /** A burnt-out wreck. */
  burnt?: boolean;
}

/** Where a piece's corners sit in a mesh of its group, to take it out without building the rest again. */
interface Span {
  mesh: Mesh;
  pos: Float32Array;
  of: Piece;
  from: number;
  n: number;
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
  spans: Span[];
  dirty: boolean;
}

export interface Geo {
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  idx: Uint32Array | Uint16Array | Int32Array | number[];
}

interface FlatPart {
  of: Piece;
  p: Geo;
  m: Matrix;
  /** Fourth colour channel (see packSurface) and brightness, for the shared far material. */
  pack?: number;
  k?: number;
  /** Light at its foot and its top, and those two heights. */
  lo: Light8;
  hi: Light8;
  y0: number;
  y1: number;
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

const mid: Light8 = new Float32Array(8);

/** A piece on its own, to be moved about: its foot at the origin of the node. */
export interface PieceCopy {
  node: TransformNode;
  meshes: Mesh[];
}

/** One surface of a model in its own space. */
export interface PieceSurface {
  geo: Geo;
  material: Material;
}

/**
 * Many library models are painted in pure white, brighter than anything outside a paint shop and
 * twice as bright as the maps' own painted steel. Light colours are pulled down to used paint.
 */
function agePaint(col: Float32Array): void {
  for (let i = 0; i < col.length; i += 4) {
    const top = Math.max(col[i]!, col[i + 1]!, col[i + 2]!);
    if (top <= 0.45) continue;
    const k = (0.45 + (Math.min(1, top) - 0.45) * 0.4) / top;
    col[i]! *= k;
    col[i + 1]! *= k;
    col[i + 2]! *= k;
  }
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

  constructor(private scene: Scene, base: string, private map: MapDef, private data: LibraryData, private q: QualityProfile) {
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
        g = { pieces: [], cls, room: p.room, far, casts: false, min: new Vector3(1e9, 1e9, 1e9), max: new Vector3(-1e9, -1e9, -1e9), models: [], state: -1, want: -1, dist: 1e9, meshes: [], instances: [], spans: [], dirty: false };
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

  update(dt: number, camera: Vector3): void {
    const cam = this.held ?? camera;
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

  /** A crumb of every shared surface, built like the real thing and never shown: its shader is ready before a piece that needs it comes into view. */
  crumbs(): Mesh[] {
    const none = new Float32Array(8), p: Geo = { pos: new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]), nrm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array(6), col: null, idx: [0, 1, 2] };
    const one = (cls: LibClass | null) => this.merge(cls, [{ of: { burnt: false } as Piece, p, m: Matrix.Identity(), lo: none, hi: none, y0: 0, y1: 1 }]);
    const shade = one(null);
    shade.material = this.mats.shadow();
    shade.hasVertexAlpha = true;
    shade.receiveShadows = false;
    return [...(Object.keys(LIB_LOOK) as LibClass[]).map(one), one(null), shade];
  }

  /** The surface lamps glow with. */
  get glow(): Material {
    return this.mats.get('light');
  }

  /** The place that is being furnished, wherever the camera is meanwhile. */
  private held: Vector3 | null = null;
  /** Loads and builds everything around a place at once (behind a loading screen or a fade). */
  async prime(cam: Vector3, timeout = 20000, progress: (f: number) => void = () => {}): Promise<void> {
    const end = performance.now() + timeout;
    this.held = cam.clone();
    this.plan(cam);
    this.pump(24);
    const all = this.queue.length;
    while (!this.disposed && this.queue.length && performance.now() < end) {
      this.work(30);
      progress(1 - this.queue.length / all);
      await new Promise((r) => setTimeout(r, 15));
    }
    this.held = null;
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
      if (col && !/_light$/.test(m.material?.name ?? '')) agePaint(col);
      g = { pos: f(VertexBuffer.PositionKind)!, nrm: f(VertexBuffer.NormalKind) ?? new Float32Array(n * 3), uv: f(VertexBuffer.UVKind), col, idx: m.getIndices() ?? Array.from({ length: n }, (_, i) => i) };
      this.geo.set(m, g);
    }
    return g;
  }

  /** Half width, height and half depth of a piece's model. */
  private extent(p: Piece, model: LibModel): [number, number, number] {
    let w = 0, h = 0, d = 0;
    for (const x of (model.variants[p.variant] ?? model.variants[0]!).lod0) {
      const b = x.mesh.getBoundingInfo().boundingBox;
      w = Math.max(w, Math.abs(b.minimum.x), Math.abs(b.maximum.x));
      h = Math.max(h, b.maximum.y);
      d = Math.max(d, Math.abs(b.minimum.z), Math.abs(b.maximum.z));
    }
    return [w, h, d];
  }

  /** Rotation and position of a piece: laid on its side if so, turned, foot on its spot. */
  private matrix(p: Piece, model: LibModel): Matrix {
    const yaw = Matrix.RotationY((p.rot * Math.PI) / 180), at = Matrix.Translation(p.x, p.y, p.z);
    if (!p.lay) return yaw.multiply(at);
    const [w, h, d] = this.extent(p, model), q = Math.PI / 2;
    const roll =
      p.lay === 1 ? Matrix.RotationZ(q).multiply(Matrix.Translation(h / 2, w, 0))
      : p.lay === 2 ? Matrix.RotationX(-q).multiply(Matrix.Translation(0, d, h / 2))
      : p.lay === 3 ? Matrix.RotationZ(-q).multiply(Matrix.Translation(-h / 2, w, 0))
      : Matrix.RotationX(q).multiply(Matrix.Translation(0, d, -h / 2));
    return roll.multiply(yaw).multiply(at);
  }

  /** Light at the foot and the top of a piece (terrain maps), and those two heights. */
  private lightFor(p: Piece): Pick<FlatPart, 'lo' | 'hi' | 'y0' | 'y1'> {
    const place = worldLight.place, size = this.data.size[p.model]! / 100, lo: Light8 = new Float32Array(8), hi: Light8 = new Float32Array(8), y0 = p.y + Math.min(0.1, size * 0.1), y1 = p.y + Math.min(3.5, Math.max(0.25, size * 0.7));
    if (place) for (const [l, y] of [[lo, y0], [hi, y1]] as const) p.room >= 0 ? place.inRoom(p.room, p.x, y, p.z, l) : place.outside(p.x, y, p.z, size, l);
    return { lo, hi, y0, y1 };
  }

  private readonly char = new Char();

  private build(g: Group, lod: 0 | 1): void {
    const oldMeshes = g.meshes, oldInst = g.instances, was = g.state;
    g.meshes = [];
    g.instances = [];
    g.spans = [];
    const flat = new Map<LibClass, FlatPart[]>();
    for (const p of g.pieces) {
      if (p.gone) continue;
      const model = this.ready.get(p.model);
      if (!model) continue;
      const v = model.variants[p.variant] ?? model.variants[0]!;
      const parts: LibPart[] = lod && v.lod1.length ? v.lod1 : v.lod0;
      const m = this.matrix(p, model), light = this.lightFor(p);
      for (const part of parts) {
        if (part.cls) (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ of: p, p: this.geometry(part.mesh), m, ...light });
        else if (p.burnt) {
          // a wreck is no longer like its brothers: drawn by itself, in black
          const c = part.mesh.clone('libwreck', null, true) as Mesh;
          c.material = this.char.of(part.mesh.material!);
          this.stand(c, m);
          c.receiveShadows = this.q.shadows > 0;
          this.lightUp(c, light);
          g.meshes.push(c);
        } else g.instances.push(this.stand(part.mesh.createInstance(part.mesh.name), m, p, light));
      }
    }
    if (lod) {
      // some metres away the fine textures no longer show: everything opaque in one draw call
      const solid: FlatPart[] = [];
      for (const [cls, list] of flat) {
        if (LIB_LOOK[cls].alpha !== undefined || LIB_LOOK[cls].twoSided) g.meshes.push(this.merge(cls, list, g.spans));
        else for (const x of list) solid.push({ ...x, pack: packSurface(cls), k: LIB_LOOK[cls].tex ? FAR_TINT : 1 });
      }
      if (solid.length) g.meshes.push(this.merge(null, solid, g.spans));
    } else for (const [cls, list] of flat) g.meshes.push(this.merge(cls, list, g.spans));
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

  /** Puts an instance or a mesh of its own where a piece stands. */
  private stand<T extends Mesh | InstancedMesh>(i: T, m: Matrix, p?: Piece, light?: Pick<FlatPart, 'lo' | 'hi'>): T {
    const s = new Vector3(), q = new Quaternion(), t = new Vector3();
    m.decompose(s, q, t);
    i.position.copyFrom(t);
    i.rotationQuaternion = q;
    i.isPickable = false;
    i.setEnabled(true);
    i.freezeWorldMatrix();
    i.doNotSyncBoundingInfo = true;
    if (p) i.metadata = p;
    if (light) {
      for (let k = 0; k < 8; k++) mid[k] = (light.lo[k]! + light.hi[k]!) / 2;
      carryLight(i as InstancedMesh, t.x, t.y, t.z, mid);
    }
    return i;
  }

  /** One light for a whole mesh (terrain maps). */
  private lightUp(m: Mesh, light: Pick<FlatPart, 'lo' | 'hi'>): void {
    if (!worldLight.place) return;
    const n = m.getTotalVertices(), e = this.scene.getEngine();
    for (const [k, o] of [['wlI0', 0], ['wlI1', 4]] as const) {
      const a = new Uint8Array(n * 4);
      for (let i = 0; i < a.length; i++) a[i] = Math.min(255, ((light.lo[o + (i & 3)]! + light.hi[o + (i & 3)]!) / 2) * 255);
      m.setVerticesBuffer(new VertexBuffer(e, a, k, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
    }
  }

  private merge(cls: LibClass | null, list: FlatPart[], spans?: Span[]): Mesh {
    let nv = 0, ni = 0;
    const mine: Omit<Span, 'mesh' | 'pos'>[] = [];
    for (const { p } of list) (nv += p.pos.length / 3), (ni += p.idx.length);
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 4), idx = new Uint32Array(ni), i0 = new Uint8Array(nv * 4), i1 = new Uint8Array(nv * 4);
    let v = 0, i = 0;
    for (const { of, p, m, pack = 1, k = 1, lo, hi, y0, y1 } of list) {
      const a = m.m, n = p.pos.length / 3, bright = of.burnt ? k * 0.09 : k, soot = of.burnt ? 0.022 : 0;
      mine.push({ of, from: v, n });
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
        col[q] = (p.col ? p.col[k * 4]! : 1) * bright + soot * 1.15;
        col[q + 1] = (p.col ? p.col[k * 4 + 1]! : 1) * bright + soot;
        col[q + 2] = (p.col ? p.col[k * 4 + 2]! : 1) * bright + soot * 0.9;
        col[q + 3] = pack;
        const t = Math.min(1, Math.max(0, (pos[o + 1]! - y0) / (y1 - y0)));
        for (let j = 0; j < 4; j++) {
          i0[q + j] = (lo[j]! + (hi[j]! - lo[j]!) * t) * 255;
          i1[q + j] = (lo[4 + j]! + (hi[4 + j]! - lo[4 + j]!) * t) * 255;
        }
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
    const mesh = mapMesh('libmerge_' + (cls ?? 'far'), this.scene);
    d.applyToMesh(mesh, true);
    if (spans) for (const x of mine) spans.push({ ...x, mesh, pos });
    if (worldLight.place)
      for (const [k, v] of [['wlI0', i0], ['wlI1', i1]] as const) mesh.setVerticesBuffer(new VertexBuffer(this.scene.getEngine(), v, k, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
    mesh.hasVertexAlpha = false;
    mesh.material = cls ? this.mats.get(cls) : this.mats.far();
    mesh.isPickable = false;
    mesh.receiveShadows = this.q.shadows > 0;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    return mesh;
  }

  private feet = new Map<string, FootShade | null>();
  private foot(p: Piece, model: LibModel): FootShade | null {
    const key = `${p.model}_${p.variant}`;
    let f = this.feet.get(key);
    if (f === undefined) this.feet.set(key, (f = footShade((model.variants[p.variant] ?? model.variants[0]!).lod0.map((x) => this.geometry(x.mesh)), this.q.family !== 'mobile')));
    return f;
  }

  /** Soft shade where things stand on the floor, so nothing seems to float. */
  private contact(g: Group): Mesh | null {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [], mine: { of: Piece; from: number; n: number }[] = [];
    const room = g.room >= 0 ? this.map.rooms![g.room]! : null;
    for (const p of g.pieces) {
      if (p.gone || p.lay || (room ? Math.abs(p.y - room.y) > 0.06 : !p.solid)) continue;
      const model = this.ready.get(p.model), f = model && this.foot(p, model);
      if (!f) continue;
      const a = (p.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = pos.length / 3, n = f.xs.length;
      f.zs.forEach((z, iz) => f.xs.forEach((x, ix) => {
        let wx = p.x + x * c + z * s, wz = p.z - x * s + z * c;
        // no shade beyond the wall a cupboard stands at
        if (room) (wx = Math.min(room.x1, Math.max(room.x0, wx))), (wz = Math.min(room.z1, Math.max(room.z0, wz)));
        pos.push(wx, p.y + 0.014, wz);
        nrm.push(0, 1, 0);
        col.push(0, 0, 0, f.a[iz * n + ix]!);
      }));
      for (let iz = 0; iz + 1 < f.zs.length; iz++) for (let ix = 0; ix + 1 < n; ix++) {
        const k = iz * n + ix, q = [k, k + 1, k + n, k + n + 1].map((i) => f.a[i]!);
        if (Math.max(...q) < 0.02) continue;
        const i = base + k;
        // the seam runs between the two corners that are most alike
        if (Math.abs(q[0]! - q[3]!) < Math.abs(q[1]! - q[2]!)) idx.push(i, i + n + 1, i + 1, i, i + n, i + n + 1);
        else idx.push(i, i + n, i + 1, i + 1, i + n, i + n + 1);
      }
      mine.push({ of: p, from: base, n: pos.length / 3 - base });
    }
    if (!idx.length) return null;
    const v = new VertexData(), corners = new Float32Array(pos);
    v.positions = corners;
    v.normals = nrm;
    v.colors = col;
    v.indices = idx;
    const m = mapMesh('libmerge_shadow', this.scene);
    v.applyToMesh(m, true);
    for (const x of mine) g.spans.push({ ...x, mesh: m, pos: corners });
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
    g.spans = [];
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

  // ------------------------------------------------------------------------------- pieces that move or break
  /** Where pieces stood before something moved them. */
  private readonly home = new Map<number, Pick<Piece, 'x' | 'y' | 'z' | 'rot' | 'lay'>>();
  private readonly touched = new Set<number>();

  /** Takes a piece out of the picture at once, without building its group again. */
  hide(i: number): void {
    const p = this.pieceAt(i), g = this.byPiece[i];
    if (!p || !g || p.gone) return;
    p.gone = true;
    this.touched.add(i);
    for (const s of g.spans) {
      if (s.of !== p) continue;
      s.pos.fill(HIDDEN_Y, s.from * 3, (s.from + s.n) * 3);
      const vb = s.mesh.getVertexBuffer(VertexBuffer.PositionKind)!;
      vb.updateDirectly(s.pos.subarray(s.from * 3, (s.from + s.n) * 3), s.from * 3);
      // the copy Babylon falls back to after a lost graphics context
      (vb as unknown as { _buffer: { _data: Float32Array } })._buffer._data = s.pos;
    }
    for (const x of g.instances) if (x.metadata === p) x.setEnabled(false);
  }

  /** Shows a piece in a new place, as a wreck, or as it was built (null). Its group is drawn again within a few frames. */
  put(i: number, to: Pose | null, burnt = false): void {
    const p = this.pieceAt(i), g = this.byPiece[i];
    if (!p || !g) return;
    this.touched.add(i);
    if (!this.home.has(i)) this.home.set(i, { x: p.x, y: p.y, z: p.z, rot: p.rot, lay: p.lay });
    const at = to ?? this.home.get(i)!;
    p.x = at.x;
    p.y = at.y;
    p.z = at.z;
    p.rot = at.rot;
    p.lay = at.lay;
    p.gone = false;
    p.burnt = burnt;
    const h = this.data.size[p.model]! / 200;
    g.min.minimizeInPlaceFromFloats(p.x - h, p.y, p.z - h);
    g.max.maximizeInPlaceFromFloats(p.x + h, p.y + h * 2, p.z + h);
    g.dirty = true;
    this.stale = true;
  }

  /** Whether a piece's group shows its latest state (or nothing at all). */
  drawnNow(i: number): boolean {
    const g = this.byPiece[i];
    return !g || g.state < 0 || !g.dirty;
  }

  /** Everything where it was built (between matches). */
  restoreAll(): void {
    for (const i of this.touched) this.put(i, null);
    this.touched.clear();
    this.home.clear();
  }

  /** The model of a piece that is in the picture now, in the detail it is drawn with. */
  private shown(i: number): { p: Piece; parts: LibPart[]; lod: 0 | 1 } | null {
    const p = this.pieceAt(i), g = this.byPiece[i];
    if (!p || !g || g.state < 0) return null;
    const model = this.ready.get(p.model);
    if (!model) return null;
    const v = model.variants[p.variant] ?? model.variants[0]!;
    return g.state && v.lod1.length ? { p, parts: v.lod1, lod: 1 } : { p, parts: v.lod0, lod: 0 };
  }

  /** A piece on its own, to be moved about. Null if it is not in the picture. */
  copy(i: number): PieceCopy | null {
    const s = this.shown(i);
    if (!s) return null;
    const { p, parts } = s, light = this.lightFor(p), node = new TransformNode('libcopy', this.scene), meshes: Mesh[] = [], flat = new Map<LibClass, FlatPart[]>();
    for (const part of parts) {
      if (part.cls) {
        (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ of: p, p: this.geometry(part.mesh), m: Matrix.Identity(), ...light, y0: light.y0 - p.y, y1: light.y1 - p.y });
        continue;
      }
      const inst = this.stand(part.mesh.createInstance('libcopy'), Matrix.Identity());
      for (let k = 0; k < 8; k++) mid[k] = (light.lo[k]! + light.hi[k]!) / 2;
      carryLight(inst, p.x, p.y, p.z, mid);
      meshes.push(inst as unknown as Mesh);
    }
    for (const [cls, list] of flat) meshes.push(this.merge(cls, list));
    for (const m of meshes) {
      m.unfreezeWorldMatrix();
      m.doNotSyncBoundingInfo = false;
      m.parent = node;
    }
    return { node, meshes };
  }

  /** Name of the model a piece is drawn with now; null if it is not in the picture. */
  shapeOf(i: number): string | null {
    const s = this.shown(i);
    return s && `${s.p.model}_${s.p.variant}_${s.lod}`;
  }

  /** The surfaces of a piece in its model's own space, for breaking it into parts, and its light. `most`: triangles worth having. */
  surfaces(i: number, most = Infinity): { key: string; list: PieceSurface[]; lo: Light8; hi: Light8 } | null {
    const s = this.shown(i);
    if (!s) return null;
    const { lo, hi } = this.lightFor(s.p), v = this.ready.get(s.p.model)!.variants[s.p.variant] ?? this.ready.get(s.p.model)!.variants[0]!;
    const count = s.parts.reduce((n, x) => n + x.mesh.getTotalIndices() / 3, 0), parts = count > most && v.lod1.length ? v.lod1 : s.parts;
    return { key: `${s.p.model}_${s.p.variant}_${parts === v.lod1 ? 1 : 0}`, lo, hi, list: parts.map((x) => ({ geo: this.geometry(x.mesh), material: x.cls ? this.mats.get(x.cls) : x.mesh.material! })) };
  }

  /** How far a piece's model reaches: width, height, depth. */
  size(i: number): [number, number, number] | null {
    const s = this.shown(i);
    if (!s) return null;
    const [w, h, d] = this.extent(s.p, this.ready.get(s.p.model)!);
    return [w * 2, h, d * 2];
  }

  /** The weather has changed: every group is drawn again with its new light. */
  relight(): void {
    for (const g of this.groups) if (g.state !== -1) g.dirty = true;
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
    this.char.dispose();
    this.groups.length = 0;
    this.queue.length = 0;
    this.loader.dispose();
  }
}
