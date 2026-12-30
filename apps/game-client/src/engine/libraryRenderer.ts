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
import { Matrix, Mesh, Quaternion, TransformNode, Vector3, type InstancedMesh, type Material, type Scene } from './babylon';
import { FAR_TINT, LIB_LOOK, LibLoader, LibMaterials, MODEL, Shape, packSurface, type Geo, type LibClass, type LibModel, type LibPart } from './libAssets';
import { mapMesh } from './mapMesh';
import type { QualityProfile } from './quality';
import { Char } from './wreck/char';
import { footShade, type FootShade } from './world/footShade';
import { LIGHT, Layout, attach, blank, boundsOf, dress, twin, weave } from './world/pages';
import { carryLight, copiesCarryLight, worldLight } from './world/worldLight';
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
/** Large things cast real-time shadows up to here (the shadow map covers about 75 m). */
const SHADOW_FAR = 80;

/** A corner of merged furniture: 40 bytes. */
const MERGED = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2], ['color', 'ushort', 4], ['wlI0', 'ubyte', 4], ['wlI1', 'ubyte', 4]);
/** The same for some distance away, where no pictures show. Arenas have no light in the corners. */
const PLAIN = MERGED.without('uv'), DARK = MERGED.without('wlI0', 'wlI1'), DARK_PLAIN = DARK.without('uv');
/** A corner of the soft shade under things. */
const SHADE = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['color', 'ubyte', 4]);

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

interface FlatPart {
  of: Piece;
  p: Shape;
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
  cornerMB: number;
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
  private at = new Vector3(1e9, 1e9, 1e9);
  private clock = 0;
  private queue: Group[] = [];
  private disposed = false;
  /** Bytes of pictures and corners from which on models nobody shows are let go. */
  private budget: number;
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
    this.budget = (mobile ? (small ? 60 : 90) : small ? 220 : 600) * 1e6;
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
      void this.loader.load(this.data.ids[model]!).then(async (m) => {
        await this.settle(model, m);
        this.loading.delete(model);
        if (this.disposed) return;
        // null: the place is furnished without it
        this.ready.set(model, m);
        if (!m && !this.loader.failed.has(this.data.ids[model]!)) this.lost.push([this.clock + 15, model]);
        this.lastUsed.set(model, this.clock);
        this.pump(least);
      });
    }
  }

  /**
   * A textured model brings its own surfaces, and some of them a shader nobody else has. It is only put on the
   * map once its copies can be drawn: until then the driver works on it beside the game instead of in the
   * middle of a picture.
   */
  private async settle(model: number, m: LibModel | null): Promise<void> {
    const own = m?.variants.flatMap((v) => [...v.lod0, ...v.lod1]).flatMap((p) => p.mesh ?? []) ?? [];
    // (pieces of it are no copies: that is a shader without room for them)
    const shards = m ? this.shards(model, m) : [], waits = (list: Mesh[], copies: boolean) => list.some((x) => !x.isDisposed() && !x.isReady(true, copies));
    if (worldLight.place) own.forEach(copiesCarryLight);
    const end = performance.now() + 5000;
    while (!this.disposed && (waits(own, true) || waits(shards, false)) && performance.now() < end) await new Promise((r) => setTimeout(r, 12));
  }

  /** Makes a crumb of a surface the way it is drawn in pieces (wreck/parts.ts); null as long as nothing can break. */
  private broken: ((m: Material, painted: boolean) => Mesh) | null = null;
  private readonly crumbsOf = new Map<number, Mesh[]>();
  /** From now on every textured model comes with the shaders of its own pieces, those that are here already too. */
  readyToBreak(make: (m: Material, painted: boolean) => Mesh): void {
    this.broken = make;
    for (const [model, m] of this.ready) if (m) this.shards(model, m);
  }
  private shards(model: number, m: LibModel): Mesh[] {
    const make = this.broken, had = this.crumbsOf.get(model);
    if (!make || had) return had ?? [];
    const seen = new Set<string>(), out: Mesh[] = [];
    for (const p of m.variants.flatMap((v) => [...v.lod0, ...v.lod1])) {
      const own = p.mesh?.material, key = `${own?.uniqueId}${p.shape.painted}`;
      if (!own || seen.has(key)) continue;
      seen.add(key);
      const c = make(own, p.shape.painted);
      c.setEnabled(false);
      out.push(c);
    }
    this.crumbsOf.set(model, out);
    return out;
  }
  private sweep(model: number): void {
    for (const c of this.crumbsOf.get(model) ?? []) c.dispose();
    this.crumbsOf.delete(model);
  }

  /** Models whose file got lost on the way, and when to ask for them again. */
  private lost: [at: number, model: number][] = [];
  private again(): void {
    while (this.lost.length && this.lost[0]![0] < this.clock) {
      const [, model] = this.lost.shift()!;
      this.ready.delete(model);
      for (const g of this.groups) if (g.state !== -1 && g.models.includes(model)) g.dirty = true;
      this.stale = true;
    }
  }

  update(dt: number, camera: Vector3): void {
    const cam = this.held ?? camera;
    this.clock += dt;
    this.again();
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
    const none = new Float32Array(8), at = [0, 0, 0, 0.01, 0, 0, 0, 0.01, 0];
    const p = new Shape(weave(MODEL, 3, { position: at, normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], uv: new Float32Array(6), color: new Float32Array(12).fill(1) }).buffer as ArrayBuffer, 3, new Uint16Array([0, 1, 2]), false, ...boundsOf(at, 3));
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
  async prime(cam: Vector3, timeout = 20000, progress: (n: number, of: number) => void = () => {}): Promise<void> {
    const end = performance.now() + timeout;
    this.held = cam.clone();
    this.plan(cam);
    this.pump(24);
    const all = this.queue.length;
    try {
      while (!this.disposed && this.queue.length && performance.now() < end) {
        this.work(30);
        progress(all - this.queue.length, all);
        await new Promise((r) => setTimeout(r, 15));
      }
    } finally {
      this.held = null;
    }
  }

  private stale = false;
  private hurry = 0;

  /** Half width, height and half depth of a piece's model. */
  private extent(p: Piece, model: LibModel): [number, number, number] {
    let w = 0, h = 0, d = 0;
    for (const x of (model.variants[p.variant] ?? model.variants[0]!).lod0) {
      const { min, max } = x.shape;
      w = Math.max(w, Math.abs(min.x), Math.abs(max.x));
      h = Math.max(h, max.y);
      d = Math.max(d, Math.abs(min.z), Math.abs(max.z));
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
        if (part.cls) (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ of: p, p: part.shape, m, ...light });
        else if (!part.mesh) continue;
        else if (p.burnt) {
          // a wreck is no longer like its brothers: drawn by itself, in black
          const c = twin('libwreck', part.mesh);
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
    const out = new Uint8Array(m.getTotalVertices() * LIGHT.stride);
    for (let i = 0; i < out.length; i++) out[i] = Math.min(255, ((light.lo[i & 7]! + light.hi[i & 7]!) / 2) * 255);
    attach(m, LIGHT, out);
  }

  private merge(cls: LibClass | null, list: FlatPart[], spans?: Span[]): Mesh {
    let nv = 0, ni = 0;
    for (const { p } of list) (nv += p.n), (ni += p.idx.length);
    const WIDE = MERGED.stride, u8 = new Uint8Array(nv * WIDE), f32 = new Float32Array(u8.buffer), i8 = new Int8Array(u8.buffer), u16 = new Uint16Array(u8.buffer), idx = nv > 65532 ? new Uint32Array(ni) : new Uint16Array(ni);
    const mesh = mapMesh('libmerge_' + (cls ?? 'far'), this.scene), min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9), at = [0, 0, 0], tone = [1.15, 1, 0.9];
    let v = 0, i = 0;
    for (const { of, p, m, pack = 1, k = 1, lo, hi, y0, y1 } of list) {
      const a = m.m, bright = (of.burnt ? k * 0.09 : k) * 65535, soot = of.burnt ? 0.022 * 65535 : 0, P = p.f32, N = p.i8, C = p.u8;
      spans?.push({ mesh, of, from: v, n: p.n });
      for (let c = 0; c < p.n; c++) {
        const s = c * MODEL.stride, sf = s / 4, o = (v + c) * WIDE, of4 = o / 4, x = P[sf]!, y = P[sf + 1]!, z = P[sf + 2]!, nx = N[s + 12]!, ny = N[s + 13]!, nz = N[s + 14]!;
        for (let k = 0; k < 3; k++) {
          at[k] = x * a[k]! + y * a[4 + k]! + z * a[8 + k]! + a[12 + k]!;
          i8[o + 12 + k] = Math.round(nx * a[k]! + ny * a[4 + k]! + nz * a[8 + k]!);
          u16[o / 2 + 12 + k] = Math.min(65535, (p.painted ? C[s + 24 + k]! / 255 : 1) * bright + soot * tone[k]!);
        }
        f32[of4] = at[0]!;
        f32[of4 + 1] = at[1]!;
        f32[of4 + 2] = at[2]!;
        f32[of4 + 4] = P[sf + 4]!;
        f32[of4 + 5] = P[sf + 5]!;
        u16[o / 2 + 15] = pack * 65535;
        min.minimizeInPlaceFromFloats(at[0]!, at[1]!, at[2]!);
        max.maximizeInPlaceFromFloats(at[0]!, at[1]!, at[2]!);
        const t = Math.min(1, Math.max(0, (at[1]! - y0) / (y1 - y0)));
        for (let j = 0; j < 8; j++) u8[o + 32 + j] = Math.min(255, (lo[j]! + (hi[j]! - lo[j]!) * t) * 255);
      }
      for (let k = 0; k < p.idx.length; k++) idx[i + k] = p.idx[k]! + v;
      v += p.n;
      i += p.idx.length;
    }
    dress(mesh, worldLight.place ? (cls ? MERGED : PLAIN) : cls ? DARK : DARK_PLAIN, u8, nv, min, max, idx);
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
    if (f === undefined) this.feet.set(key, (f = footShade((model.variants[p.variant] ?? model.variants[0]!).lod0.map((x) => x.shape.spread()), this.q.family !== 'mobile')));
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
    const m = mapMesh('libmerge_shadow', this.scene), n = pos.length / 3;
    dress(m, SHADE, weave(SHADE, n, { position: pos, normal: nrm, color: col }), n, ...boundsOf(pos, n), idx);
    for (const x of mine) g.spans.push({ ...x, mesh: m });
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
  /** Frees models nobody shows, longest unused first, while all of them together are over budget. */
  private trim(): void {
    if (this.clock < this.trimAt) return;
    this.trimAt = this.clock + 2;
    let sum = 0;
    const size = (m: LibModel | null | undefined) => (m ? m.texels + m.corners : 0);
    for (const m of this.ready.values()) sum += size(m);
    const over = this.ready.size > 700;
    if (sum < this.budget && !over) return;
    const idle = [...this.ready.keys()].filter((m) => !this.users.get(m) && this.clock - (this.lastUsed.get(m) ?? 0) > 6).sort((a, b) => (this.lastUsed.get(a) ?? 0) - (this.lastUsed.get(b) ?? 0));
    for (const m of idle) {
      if (sum < this.budget * 0.8 && this.ready.size < 600) break;
      sum -= size(this.ready.get(m));
      this.lastUsed.delete(m);
      this.ready.delete(m);
      this.sweep(m);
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
    for (const s of g.spans) if (s.of === p) blank(s.mesh, s.from, s.n);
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
        (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ of: p, p: part.shape, m: Matrix.Identity(), ...light, y0: light.y0 - p.y, y1: light.y1 - p.y });
        continue;
      }
      if (!part.mesh) continue;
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

  /**
   * A copy of a piece as it would stand somewhere else, lit as things are there: for whoever hides as one (game/hunt.ts). Its foot at the origin
   * of the node. Null while the model is still on its way.
   */
  actor(i: number, at: { x: number; y: number; z: number }): PieceCopy | null {
    const q = this.pieceAt(i);
    if (!q) return null;
    const model = this.ready.get(q.model);
    if (!model) {
      if (model === undefined && !this.wanted.includes(q.model)) this.wanted.unshift(q.model), this.pump();
      return null;
    }
    this.lastUsed.set(q.model, this.clock);
    const p: Piece = { ...q, x: at.x, y: at.y, z: at.z, room: this.roomAt(new Vector3(at.x, at.y + 0.5, at.z)), lay: 0, burnt: false, gone: false }, light = this.lightFor(p), node = new TransformNode('libactor', this.scene), meshes: Mesh[] = [], flat = new Map<LibClass, FlatPart[]>();
    for (const part of (model.variants[p.variant] ?? model.variants[0]!).lod0) {
      if (part.cls) (flat.get(part.cls) ?? flat.set(part.cls, []).get(part.cls)!).push({ of: p, p: part.shape, m: Matrix.Identity(), ...light, y0: light.y0 - p.y, y1: light.y1 - p.y });
      else if (part.mesh) {
        const inst = this.stand(part.mesh.createInstance('libactor'), Matrix.Identity());
        for (let k = 0; k < 8; k++) mid[k] = (light.lo[k]! + light.hi[k]!) / 2;
        carryLight(inst, p.x, p.y, p.z, mid);
        meshes.push(inst as unknown as Mesh);
      }
    }
    for (const [cls, list] of flat) meshes.push(this.merge(cls, list));
    for (const m of meshes) {
      m.unfreezeWorldMatrix();
      m.doNotSyncBoundingInfo = false;
      m.parent = node;
    }
    return { node, meshes };
  }

  /** How far away things as large as this one show (m), out of doors or in the room the camera is in. */
  reach(i: number, at: { x: number; y: number; z: number }): number {
    const size = this.data.size[this.pieceAt(i)?.model ?? 0]! / 100, c = CLASSES.find((x) => size <= x.size)!;
    return (this.roomAt(new Vector3(at.x, at.y + 0.5, at.z)) >= 0 ? c.inside : c.far) * this.scale;
  }

  /**
   * One more thing of the kind of piece `i`, standing at a place as if it had always been there: a group of its own, so that light, shade,
   * detail and draw distance are those of all the furniture round it. `shown`: it is in the picture, or too far away for one.
   */
  guest(i: number, at: { x: number; y: number; z: number }, yaw: number): { readonly shown: boolean; dispose(): void } {
    const q = this.pieceAt(i)!, size = this.data.size[q.model]! / 100, cls = CLASSES.findIndex((c) => size <= c.size), room = this.roomAt(new Vector3(at.x, at.y + 0.5, at.z)), h = size / 2;
    const p: Piece = { ...q, x: at.x, y: at.y, z: at.z, rot: (yaw * 180) / Math.PI, room, lay: 0, burnt: false, gone: false };
    const g: Group = { pieces: [p], cls, room, far: room >= 0 ? CLASSES[cls]!.inside : CLASSES[cls]!.far, casts: false, min: new Vector3(at.x - h, at.y, at.z - h), max: new Vector3(at.x + h, at.y + size, at.z + h), models: [q.model], state: -1, want: -1, dist: 1e9, meshes: [], instances: [], spans: [], dirty: false };
    this.groups.push(g);
    this.stale = true;
    return {
      // (`want` is only known once the next plan has been made)
      get shown() {
        return g.state !== -1 || (g.dist < 1e9 && g.want === -1);
      },
      dispose: () => {
        if (g.casts) this.onCasters?.([], this.drawn(g));
        g.casts = false;
        if (g.state !== -1) this.clear(g);
        const n = this.groups.indexOf(g), k = this.queue.indexOf(g);
        if (n >= 0) this.groups.splice(n, 1);
        if (k >= 0) this.queue.splice(k, 1);
      },
    };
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
    const count = s.parts.reduce((n, x) => n + x.shape.idx.length / 3, 0), parts = count > most && v.lod1.length ? v.lod1 : s.parts;
    return { key: `${s.p.model}_${s.p.variant}_${parts === v.lod1 ? 1 : 0}`, lo, hi, list: parts.map((x) => ({ geo: x.shape.spread(), material: x.cls ? this.mats.get(x.cls) : x.mesh!.material! })) };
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
    let tex = 0, cor = 0, models = 0;
    for (const m of this.ready.values()) if (m) (tex += m.texels), (cor += m.corners), models++;
    return { groups: this.groups.length, shown: this.groups.filter((g) => g.state !== -1).length, models, loading: this.loading.size, waiting: this.queue.length, meshes: this.groups.reduce((n, g) => n + g.meshes.length, 0), instances: this.groups.reduce((n, g) => n + g.instances.length, 0), failed: this.loader.failed.size, textureMB: Math.round(tex / 1e6), cornerMB: Math.round(cor / 1e6) };
  }

  dispose(): void {
    this.disposed = true;
    for (const g of this.groups) this.clear(g);
    this.char.dispose();
    for (const m of [...this.crumbsOf.keys()]) this.sweep(m);
    this.groups.length = 0;
    this.queue.length = 0;
    this.loader.dispose();
  }
}
