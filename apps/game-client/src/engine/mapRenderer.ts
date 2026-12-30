import {
  Color3,
  Color4,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  Quaternion,
  RawTexture,
  SpotLight,
  FresnelParameters,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  Vector4,
  VertexBuffer,
  VertexData,
  type AbstractMesh,
  type InstancedMesh,
  type Light,
  type Scene,
} from './babylon';
import { BoxFlag, CollisionWorld, CONTAINER_H, CONTAINER_W, PROP_BODIES, type Aabb, type ContainerPlacement, type Face, type LightDef, type MapBox, type MapDef, type PartDef, type PropPlacement } from '@frontline/game-core';
import { HIDDEN_Y, linColor, tintCopies, type BakedPart, type Templates } from './assets';
import { LibraryRenderer, type PieceSurface } from './libraryRenderer';
import { Char } from './wreck/char';
import { layOver } from './layers';
import { mapMesh } from './mapMesh';
import { limitLights } from './lightLimit';
import type { MaterialLibrary } from './materials';
import { pictures } from './pictures/pictures';
import type { QualityProfile } from './quality';
import { TerrainRenderer, VEGETATION } from './terrainRenderer';
import { renderIslandMap, type MapImage } from './islandMap';
import { BARE, Chunk, SKIN, SLIM, layoutFor, pushFace, pushModel, uploadChunk, type FaceSkin } from './world/boxMesh';
import { Pages, zeros } from './world/pages';
import { Pace } from '../core/pace';
import { FACES, LIGHT_MAPS, SolidGrid, bareSpan, containerKind, faceBits, faceHidden, faceSize, freeEdges, lightLayout, type FaceSlot, type LightLayout } from './world/layout';
import { MoverView } from './world/movers';
import { ControlView } from './world/controls';
import { ColdView } from './world/coldView';
import { DesertView } from './world/desertView';
import { FacadeView } from './world/facadeView';
import { MetroView } from './world/metroView';
import { RigView } from './world/rigView';
import { HouseEyes } from './world/eyes';
import { HouseView } from './world/houseView';
import { PoolView } from './world/poolView';
import { ShoreView } from './world/shore';
import { SurgeView } from './world/surge';
import { SIDE_OF, TINTED } from './world/materialTable';
import { skinContainer, skinProp } from './world/containerSkin';
import { RoomLampRenderer, lampMaterials, lampModel } from './world/lampModels';
import { RoofMap } from './world/roof';
import { buildSkyline, isFar } from './world/skyline';
import { setSway, swayFor } from './world/wind';
import { carryLight, worldLight } from './world/worldLight';

const CHUNK = 16;
/** Large maps chunk their boxes on a 2D grid of this size instead (for culling). */
const BIG_CHUNK = 128;

const CONTAINER_COLORS: Record<string, string> = {
  red: '#8e2b22',
  blue: '#1f4c84',
  teal: '#1f6f6c',
  grey: '#6d7378',
  orange: '#c45a1c',
  yellow: '#c99a1c',
  green: '#2f5f3a',
  white: '#c9ccc8',
};

/** Fictional shipping lines only – no real-world brands. */
export const BRANDS = ['HALCYON', 'ORELIA LINE', 'TIDEWRIGHT', 'NORVANE', 'SALTGATE', 'KORVIN BULK', 'ALDERSEA', 'MERIDIAN FREIGHT'];

/** Materials of the parts of a container. */
const SKIN_OF: Record<string, string> = { container: 'container', container_frame: 'container', wood: 'crate', dark: 'steel_dark' };

const WHITE = new Color3(1, 1, 1);
/** The glass of a lamp without current. */
const DEAD = new Color4(0.05, 0.05, 0.05, 1), RED = new Color4(0.9, 0.05, 0.02, 1), LIT = new Color4(1, 1, 1, 1);

/** A prop that can be thrown or broken (PROP_BODIES in game-core/destruction). */
export interface LooseProp {
  type: string;
  node: TransformNode;
  insts: InstancedMesh[];
  scale: number;
  /** What stands there after the fire (vehicles). */
  burnt: Mesh[];
}

/** A lamp on a wall, ceiling or post. */
export interface Fixture {
  meshes: { setEnabled(on: boolean): void }[];
  /** What shines of it, with its colour. */
  shine: { m: InstancedMesh; c: Color4 }[];
  /** Burns red from its battery without current. */
  battery: boolean;
  /** Out, because the place has closed (MapVariant.closed). */
  out: boolean;
  /** Turns red in a lockdown. */
  alarm?: boolean;
  pos: Vector3;
  /** Floor its post stands on; undefined: it hangs on a wall or ceiling. */
  floor?: number;
  gone: boolean;
}

/** A cable between two posts. */
export interface Cable {
  tube: Mesh;
  path: Vector3[];
}

/** Models in the place of all boxes of a material. */
const SCULPTED = new Map([['lagoon_rock', 'rock']]);

export class MapRenderer {
  readonly root = new TransformNode('map');
  readonly chunks: Mesh[] = [];
  readonly lights: Light[] = [];
  /** By index in MapDef.props, MapDef.volumes. */
  readonly loose = new Map<number, LooseProp>();
  readonly cables = new Map<number, Cable>();
  readonly fixtures: Fixture[] = [];
  private flicker: { light: Light; base: number; t: number }[] = [];
  /** Where every surface sits in the map's baked light picture (arenas). */
  private layout: LightLayout | null = null;
  private solid!: SolidGrid;
  private dust = 1;
  /** Fake volumetric beams; only visible when the sky is dark enough to justify them. */
  private beams: { mesh: Mesh; mat: StandardMaterial; base: Color3; lamp: Fixture }[] = [];
  private darkness = 1;
  /** Only the work lamps burn (MapVariant.closed); to be said before it is built. */
  closed = false;
  /** Resources not parented to root (decal sources, generated materials/textures). */
  private owned: { dispose(): void }[] = [];
  /** Ground, water, roads and vegetation of a terrain map (Meridian Island). */
  terrain: TerrainRenderer | null = null;
  /** Furniture, vehicles, plant: streamed in around the camera. */
  library: LibraryRenderer | null = null;
  /** Large maps: chunks hidden beyond a distance (small parts sooner than big ones). */
  private culled: { mesh: Mesh; min: Vector3; max: Vector3; far: number }[] = [];
  private cullAt = new Vector3(1e9, 0, 1e9);

  constructor(
    private scene: Scene,
    private map: MapDef,
    private mats: MaterialLibrary,
    private tpl: Templates,
    private q: QualityProfile,
    /** The solid map as it was built. */
    readonly base: CollisionWorld,
    /** What every box face is, if worked out beforehand (world/lightAssets.ts, loadFaceBits). */
    private bits?: Uint8Array,
  ) {}

  /** `pace`: long maps are built in many short stretches. */
  async build(pace = new Pace()): Promise<void> {
    const lm = LIGHT_MAPS[this.map.id];
    this.solid = new SolidGrid(this.map.boxes, this.map.containers);
    if (lm) this.bits ??= faceBits(this.map, this.solid);
    this.layout = lm ? lightLayout(this.map, lm, this.bits) : null;
    for (let i = 0, n = this.map.boxes.length * 6, at = n; this.bits && i < n; i++) if (this.bits[i]! & 64) (this.partAt.set(i, at), (at += 4));
    if (!this.map.terrain) this.buildRoof();
    if (this.map.terrain) {
      await pace.pause(0.15);
      this.terrain = new TerrainRenderer(this.scene, this.map, this.mats, this.tpl, this.q);
      this.terrain.root.parent = this.root;
      await this.terrain.build(pace);
    }
    if (this.map.ground) this.shore = new ShoreView(this.scene, this.map, this.mats, this.q, this.root);
    await pace.pause(0.4);
    await this.buildBoxes(pace);
    await pace.pause(0.85);
    this.buildContainers();
    this.buildProps();
    buildSkyline(this.scene, this.map, this.tpl, this.mats, this.root);
    this.buildCables();
    this.buildNosings();
    this.buildLights();
    if (this.map.machines?.length) this.movers = new MoverView(this.scene, this.map, (p, name) => this.buildPart(p, name), this.root);
    if (this.map.machines?.some((d) => d.controls.some((c) => c.as))) this.controls = new ControlView(this.map, (p, name) => this.buildPart(p, name), this.root);
    this.map.machines?.forEach((d, i) => void (d.kind === 'storm' && (this.surge = new SurgeView(this.scene, this.q, d, i, this.ripple))));
    if (this.map.machines?.some((d) => d.kind === 'power' || d.kind === 'flare' || d.kind === 'bridge')) this.rig = new RigView(this.scene, this.q, this.map, (p, name) => this.buildPart(p, name), this.root);
    if (this.map.machines?.some((d) => d.kind === 'house')) this.house = new HouseView(this.map, (p) => this.placeProp(p, this.root), this.scene, this.root);
    const watched = this.map.machines?.find((d) => d.kind === 'house');
    if (watched?.kind === 'house' && watched.eyes && watched.screens) {
      const wall = this.tpl.props.get('monitors')?.find((p) => p.mesh.material?.name.includes('cascams'))?.mesh.material;
      this.eyes = new HouseEyes(this.scene, watched, (p) => this.placeProp(p, this.root), (wall as PBRMaterial | undefined) ?? null, this.q.family === 'mobile' ? 208 : 288, this.root);
    }
    if (this.map.machines?.some((d) => d.kind === 'metro')) this.metro = new MetroView(this.scene, this.map, this.root);
    if (this.map.machines?.some((d) => d.kind === 'thermal')) this.cold = new ColdView(this.scene, this.map, this.mats.get('panel_frost'), this.root);
    if (this.map.machines?.some((d) => d.kind === 'front')) this.desert = new DesertView(this.scene, this.map, (p) => this.placeProp(p, this.root), this.root);
    if (this.map.machines?.some((d) => d.kind === 'gust')) this.facade = new FacadeView(this.scene, this.map, (p) => this.placeProp(p, this.root), this.root);
    if (this.map.pools?.length) this.pools = new PoolView(this.scene, this.map, this.mats.get('glass'), this.ripple, this.root);
    if (this.map.library?.items.length) this.library = new LibraryRenderer(this.scene, this.mats.base, this.map, this.map.library, this.q);
    if (this.terrain && this.map.rooms?.length) {
      this.lamps = new RoomLampRenderer(this.scene, this.map);
      for (const c of this.lamps.cells) this.culled.push({ ...c, far: this.q.family === 'mobile' ? 60 : 100 });
    }
  }
  private lamps: RoomLampRenderer | null = null;
  /** Beach and lagoon, and how high the sea stands. */
  shore: ShoreView | null = null;
  /** The wave that breaks over a ship. */
  surge: SurgeView | null = null;
  /** Flare, bridge and lamps of a drilling platform. */
  rig: RigView | null = null;
  /** Shutters, the door of the vault and the red light of a house that locks down. */
  house: HouseView | null = null;
  /** Rime, ice, frost and fog of a station that cannot be warm everywhere. */
  cold: ColdView | null = null;
  metro: MetroView | null = null;
  /** Dust, and the engine on its stand. */
  desert: DesertView | null = null;
  /** Ropes, sheets in the wind, and who sits or works outside a tower. */
  facade: FacadeView | null = null;
  /** Its cameras and the screens that show what they see. */
  eyes: HouseEyes | null = null;
  /** Swimming pools of a house. */
  pools: PoolView | null = null;
  /** The sea's ripples, when there is a ship in it (stage.ts). */
  ripple: Texture | null = null;
  /** Trains, lifts, the load of a crane. */
  movers: MoverView | null = null;
  /** Levers, handles and buttons that move under a hand. */
  controls: ControlView | null = null;

  /** What keeps the rain off which floor (wet weather on the arenas). */
  private buildRoof(): void {
    const r = new RoofMap(this.map);
    const t = RawTexture.CreateRTexture(r.data, r.width, r.height, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    // whole heights for the drops, which must not end in the air above the ground
    const top = RawTexture.CreateRTexture(r.top, r.width, r.height, this.scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
    for (const x of [t, top]) x.wrapU = x.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.roof = { map: r, pictures: [[t, r.data], [top, r.top]], stale: false };
    worldLight.roof = t;
    worldLight.roofTop = top;
    worldLight.roofRect = r.rect;
    worldLight.roofSpan = [r.low, r.span];
    this.owned.push({
      dispose: () => {
        t.dispose();
        top.dispose();
        if (worldLight.roof === t) worldLight.roof = worldLight.roofTop = null;
      },
    });
  }

  /** Whether the open sky is over a place; null where nobody has worked that out (the island). */
  openAt(p: { x: number; y: number; z: number }): boolean | null {
    return this.roof ? this.roof.map.over(p.x, p.z) < p.y + 0.4 : null;
  }

  private roof: { map: RoofMap; pictures: [RawTexture, ArrayBufferView][]; stale: boolean } | null = null;

  /** Something broke or fell in `a`: rain reaches other places now. */
  unroof(a: Aabb, world: CollisionWorld): void {
    if (!this.roof) return;
    this.roof.map.refit(world, a);
    this.roof.stale = true;
  }

  /** Hands changed roofs to the shaders. */
  private syncRoof(): void {
    if (!this.roof?.stale) return;
    this.roof.stale = false;
    for (const [t, data] of this.roof.pictures) t.update(data);
  }

  /** The baked light has changed: whatever carries its own copy takes the new one. */
  relight(): void {
    this.library?.relight();
    this.lamps?.relight();
    if (!worldLight.place) return;
    for (const { node, insts } of this.standing) {
      const p = node.getAbsolutePosition();
      for (const i of insts) carryLight(i, p.x, p.y + 1, p.z);
    }
  }
  private standing: { node: TransformNode; insts: InstancedMesh[] }[] = [];

  /** Zipline cables with a pulley block at each anchor. They are taut: whoever rides one hangs on the straight line between its ends. */
  private buildCables(): void {
    for (const [n, v] of (this.map.volumes ?? []).entries()) {
      if (v.kind !== 'zipline' || !v.a || !v.b) continue;
      const a = new Vector3(v.a.x, v.a.y, v.a.z), b = new Vector3(v.b.x, v.b.y, v.b.z);
      const path: Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        path.push(Vector3.Lerp(a, b, t));
      }
      const tube = MeshBuilder.CreateTube('zipline', { path, radius: 0.022, tessellation: 6 }, this.scene);
      tube.material = this.mats.get('steel_dark');
      tube.parent = this.root;
      tube.isPickable = false;
      tube.freezeWorldMatrix();
      this.cables.set(n, { tube, path });
      for (const p of [a, b]) {
        const block = MeshBuilder.CreateBox('pulley', { width: 0.3, height: 0.4, depth: 0.3 }, this.scene);
        block.position.copyFrom(p);
        block.material = this.mats.get('steel_yellow');
        block.parent = this.root;
        block.isPickable = false;
        block.freezeWorldMatrix();
      }
    }
  }

  /** Yellow edges on the steps of steel stairs: they show the foot where to go, also in the dark. */
  private buildNosings(): void {
    const mats = this.mats, scale = 1 / mats.metres('steel_yellow'), apart = !!this.map.terrain, c = new Chunk('nosing', 'steel_yellow', true), pages = new Pages(this.scene, BARE, true, 16384);
    this.owned.push(pages);
    type P = [number, number, number];
    const quad = (p: [P, P, P, P], n: P) => {
      const [a, b, d] = [p[0], p[1], p[2]], e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
      const front = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] < 0;
      for (let k = 0; k < 4; k++) {
        const [x, y, z] = p[front ? k : (4 - k) & 3]!;
        c.corner(x, y, z, n[0], n[1], n[2], (n[1] || !n[0] ? x : z) * scale, (n[1] ? z : y) * scale, 1, 1, 1);
      }
      c.quad();
    };
    // large maps: every flight by itself, so that only the ones in view are drawn
    const close = () => {
      if (!c.n) return;
      const m = mapMesh('nosing', this.scene);
      m.material = mats.get('steel_yellow');
      m.parent = this.root;
      m.isPickable = false;
      m.receiveShadows = !!this.q.shadows;
      m.freezeWorldMatrix();
      pages.put(m, c.bytes, c.n, c.min, c.max);
      c.clear();
    };
    for (const s of this.map.stairs ?? []) {
      if (s.vis !== 'grate' && s.vis !== 'steel_dark' && s.vis !== 'steel_yellow') continue;
      const rise = s.y1 - s.y0, n = Math.max(2, Math.round(Math.abs(rise) / 0.24)), run = s.run / n, w = s.width / 2 - 0.07;
      const dx = s.dir === '+x' ? 1 : s.dir === '-x' ? -1 : 0, dz = s.dir === '+z' ? 1 : s.dir === '-z' ? -1 : 0, up = rise > 0 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const top = s.y0 + (rise / n) * (i + 1);
        if (Math.abs(top - Math.min(s.y0, s.y1)) < 0.02) continue; // that step is the floor
        // the edge lies on the lower side of the step; it wraps around it
        const e = run * (up > 0 ? i : i + 1), a0 = e - up * 0.016, a1 = e + up * 0.042, y1 = top + 0.004, y0 = top - 0.05;
        const p = (a: number, side: number, y: number): P => [s.x + dx * a + dz * side, y, s.z + dz * a + dx * side];
        quad([p(a0, -w, y1), p(a0, w, y1), p(a1, w, y1), p(a1, -w, y1)], [0, 1, 0]);
        quad([p(a0, -w, y0), p(a0, w, y0), p(a0, w, y1), p(a0, -w, y1)], [-dx * up, 0, -dz * up]);
      }
      if (apart) close();
    }
    close();
    pages.close();
  }

  // ------------------------------------------------------------------ static geometry
  /** The corners of all boxes. */
  private pages: Pages | null = null;
  /** Where the corners of each face of each box begin: page x 65,536 + corner; -1 for faces nobody sees. */
  private faceAt = new Int32Array(0);
  private faceLen = new Uint16Array(0);
  /** Faces whose upright edges are free in part: where in `bits` it says from where to where. */
  private readonly partAt = new Map<number, number>();
  /** Faces that are out of the picture. */
  private readonly hidden = new Set<number>();

  private async buildBoxes(pace: Pace): Promise<void> {
    const { boxes } = this.map, n = boxes.length, big = !!this.map.terrain, pages = (this.pages = new Pages(this.scene, layoutFor(!!this.layout), true));
    this.faceAt = new Int32Array(n * 6).fill(-1);
    this.faceLen = new Uint16Array(n * 6);
    const form = this.sculpted();
    // one stretch of land after the other, so that only its corners are in memory twice
    const cells = new Map<string, number[]>();
    boxes.forEach((b, i) => {
      if (b.vis === 'invisible' || b.vis === form?.vis) return;
      const key = big ? `${Math.floor((b.min.x + b.max.x) / 2 / BIG_CHUNK)}_${Math.floor((b.min.z + b.max.z) / 2 / BIG_CHUNK)}` : '', l = cells.get(key);
      if (l) l.push(i);
      else cells.set(key, [i]);
    });
    let count = 0;
    for (const [cell, list] of cells) {
      const chunks = new Map<string, { c: Chunk; faces: number[] }>();
      for (const i of list) {
        this.dressBox(i, cell, chunks);
        if (!(++count & 31) && pace.due) await pace.pause(0.4 + (count / n) * 0.45);
      }
      for (const { c, faces } of chunks.values()) {
        const m = this.chunkMesh(c, big), at = pages.put(m, c.bytes, c.n, c.min, c.max);
        for (let k = 0; k < faces.length; k += 2) this.faceAt[faces[k]!] = at.page * 65536 + at.first + faces[k + 1]!;
      }
    }
    pages.close();
    if (!form) return;
    const c = new Chunk(`${form.vis}|form|u`, form.vis), faces: FaceSkin[] = [];
    boxes.forEach((b, i) => {
      if (b.vis === form.vis) for (let k = 0; k < 6; k++) if (!this.layout || this.layout.faces.get(i)?.has(FACES[k]!)) faces.push(this.faceSkin(i, k));
    });
    for (const { mesh } of form.parts) {
      const at = mesh.getVerticesData(VertexBuffer.PositionKind)!, n = mesh.getVerticesData(VertexBuffer.NormalKind)!, idx = mesh.getIndices()!;
      const spread = (v: ArrayLike<number>): Float32Array => Float32Array.from({ length: idx.length * 3 }, (_, i) => v[idx[Math.floor(i / 3)]! * 3 + (i % 3)]!);
      pushModel(c, faces, this.layout, spread(at), spread(n));
    }
    uploadChunk(this.chunkMesh(c, big), c, !!this.layout);
  }

  /** A model that shows all boxes of one material as one thing: the rock of Sunfall. */
  private sculpted(): { vis: string; parts: BakedPart[] } | null {
    for (const [prop, vis] of SCULPTED) {
      const parts = this.map.props.some((p) => p.type === prop) ? this.tpl.props.get(prop) : undefined;
      if (parts) return { vis, parts };
    }
    return null;
  }

  /** The faces of a box that can be seen, each into the mesh of its material. */
  private dressBox(i: number, place: string, chunks: Map<string, { c: Chunk; faces: number[] }>): void {
    const b = this.map.boxes[i]!, big = !!this.map.terrain, mine = this.layout?.faces.get(i);
    const below = b.far ? 'f' : b.max.y <= 0.3 && b.min.y < -1.5 ? 'h' : 'u';
    // large maps: 2D cells, and big parts (walls, towers, decks) apart from small ones so the
    // small ones can be dropped first with distance
    const cell = this.whole ? '' : big ? place + (b.finish ? 'S' : Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > 14 || b.max.y - b.min.y > 9 ? 'L' : 'S') : String(Math.floor((b.min.x + b.max.x) / 2 / CHUNK));
    for (let k = 0; k < 6; k++) {
      const f = FACES[k]!;
      // faces inside other solids are never seen
      if (this.layout) {
        if (!mine?.has(f)) continue;
      } else {
        const [w, h] = faceSize(b, f);
        if (w <= 1e-4 || h <= 1e-4 || faceHidden(this.solid, b, i, f, w, h)) continue;
      }
      const skin = this.faceSkin(i, k);
      // faces in another material: interiors are only seen from close by, so they go with the
      // small parts and drop out sooner
      const key = b.faces?.[f] && big ? `${skin.vis}|${place}S|${below}` : `${skin.vis}|${cell}|${below}`;
      let to = chunks.get(key);
      if (!to) chunks.set(key, (to = { c: new Chunk(key, skin.vis, true), faces: [] }));
      const first = to.c.n;
      this.face(to.c, i, k, skin);
      to.faces.push(i * 6 + k, first);
      this.faceLen[i * 6 + k] = to.c.n - first;
    }
  }

  /** All of one material in one mesh: for the parts of a thing that moves. */
  private whole = false;
  /**
   * A part that moves, around a node of its own: in the same materials as the rest of the map. It has no place in the
   * baked light picture, so it is lit like people are, by the light at the place where it is.
   */
  private buildPart(p: PartDef, name: string): { node: TransformNode; casters: AbstractMesh[] } {
    const node = new TransformNode('mover_' + name, this.scene), casters: AbstractMesh[] = [];
    const own = { ...this.map, id: 'part', boxes: p.boxes, containers: p.containers ?? [], props: [] } as MapDef;
    const r = new MapRenderer(this.scene, own, this.mats, this.tpl, this.q, new CollisionWorld());
    r.whole = true;
    r.solid = new SolidGrid(p.boxes, own.containers);
    r.faceLen = new Uint16Array(p.boxes.length * 6);
    const chunks = new Map<string, { c: Chunk; faces: number[] }>();
    p.boxes.forEach((b, i) => void (b.vis !== 'invisible' && r.dressBox(i, '', chunks)));
    for (const { c } of chunks.values()) {
      const m = mapMesh(`mover_${name}_${c.vis}`, this.scene);
      uploadChunk(m, c, false);
      m.material = this.mats.get(c.vis);
      m.isPickable = false;
      m.receiveShadows = true;
      m.parent = node;
      if (c.vis !== 'glass' && c.vis !== 'grate' && c.vis !== 'chainlink') casters.push(m);
    }
    r.root.dispose();
    for (const c of own.containers) casters.push(...this.placeContainer(c, own.containers, node, null));
    for (const q of p.props ?? []) casters.push(...this.placeProp(q, node)!.insts);
    return { node, casters };
  }

  /** A face as it was built: boards on crates, of a reveal the part one sees. */
  private face(c: Chunk, i: number, k: number, skin: FaceSkin): void {
    const b = this.map.boxes[i]!, f = FACES[k]!;
    if (f !== '-y' && this.boarded(b)) {
      this.pushBoards(c, b, f, skin.w, skin.h, skin.meta % 1000, skin.slot ?? undefined);
      return;
    }
    const slim = f[1] !== 'y' && skin.w < SLIM && skin.h > 0.6 && !b.far;
    const [t0, t1] = slim ? bareSpan(this.solid, b, i, f, skin.w, skin.h) : [0, skin.h];
    pushFace(c, skin, this.layout, 0, t0, skin.w, t1);
  }

  private chunkMesh(c: Chunk, big: boolean): Mesh {
    const m = mapMesh('chunk_' + c.key, this.scene), far = c.key.endsWith('|f'), min = c.min.clone(), max = c.max.clone();
    m.material = this.mats.get(c.vis);
    m.hasVertexAlpha = false;
    m.parent = this.root;
    m.isPickable = false;
    m.receiveShadows = !far;
    m.freezeWorldMatrix();
    m.metadata = { min, max, vis: c.vis, far };
    if (c.vis === 'glass') {
      m.alphaIndex = 10;
      // arenas: single panes to look and shoot through; the island: glass fronts of closed towers
      this.mats.get('glass').alpha = this.map.terrain ? 1 : 0.32;
    }
    this.chunks.push(m);
    if (big) this.culled.push({ mesh: m, min, max, far: /L\|/.test(c.key) ? 1900 : Math.max(320, this.q.viewDistance * 1.5) });
    return m;
  }

  /** Wooden crates get real boards on the arenas. */
  private boarded(b: MapBox): boolean {
    return !this.map.terrain && b.vis === 'crate' && Math.min(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) > 0.5;
  }

  /** The light picture this map's surfaces are laid out in. */
  get light(): LightLayout | null {
    return this.layout;
  }

  /** True when the face was in sight as the map was built. */
  faceSeen(i: number, k: number): boolean {
    return this.faceAt[i * 6 + k]! >= 0;
  }

  /** How a face of a box is dressed. Faces that were never in sight have no place in the light picture. */
  faceSkin(i: number, k: number): FaceSkin {
    const b = this.map.boxes[i]!, f = FACES[k]!, [w, h] = faceSize(b, f);
    const slot = this.layout?.faces.get(i)?.get(f) ?? null, up = f === '+y' || f === '-y', own = b.faces?.[f] ?? b.vis;
    const vis = (up ? undefined : SIDE_OF[own]) ?? own;
    const seed = b.seed ?? Math.floor((Math.abs(Math.sin(b.min.x * 12.9898 + b.min.y * 41.3 + b.min.z * 78.233) * 43758.5453) % 1) * 990);
    const inside = this.bits ? this.bits[i * 6 + k]! & 32 : 0;
    const bits = slot ? slot.edges + (inside ? 16 : 0) : this.layout ? 0 : freeEdges(this.solid, b, i, f, w, h, true);
    const part = this.partAt.get(i * 6 + k);
    let rows: FaceSkin['rows'];
    if (part !== undefined) {
      const p = this.bits!.subarray(part, part + 4), cuts = [...new Set([0, ...p, 255])].sort((x, y) => x - y);
      rows = cuts.slice(1).map((z, n) => {
        const a = cuts[n]!, mid = (a + z) / 2;
        return { t0: (a / 255) * h, t1: z === 255 ? h : (z / 255) * h, meta: ((bits & 28) + (mid > p[0]! && mid < p[1]! ? 1 : 0) + (mid > p[2]! && mid < p[3]! ? 2 : 0)) * 1000 + seed };
      });
    }
    return {
      rows,
      b, f, vis, w, h, slot,
      scale: (b.uv ?? 1) / this.mats.metres(vis),
      tint: b.tint && TINTED.has(vis) ? linColor(b.tint) : null,
      // without a light picture the corners still get a little shade: at the foot of walls, under ceilings
      low: this.layout || (b.tint && vis === 'plaster') ? 1 : f === '-y' ? 0.75 : !up && h > 0.6 ? 0.72 : 0.9,
      foot: this.footing(b, f),
      meta: bits * 1000 + seed,
    };
  }

  /** Takes a box out of the picture (it is broken or lies somewhere else) or puts it back. */
  showBox(i: number, on: boolean): void {
    for (let k = 0; k < 6; k++) {
      const id = i * 6 + k, at = this.faceAt[id]!;
      if (at < 0 || on !== this.hidden.has(id)) continue;
      if (on) {
        this.hidden.delete(id);
        this.spare.clear();
        this.face(this.spare, i, k, this.faceSkin(i, k));
        this.pages!.write(at >> 16, at & 65535, this.spare.bytes);
      } else {
        this.hidden.add(id);
        // all corners on one point
        this.pages!.write(at >> 16, at & 65535, zeros(this.faceLen[id]! * SKIN.stride));
      }
    }
  }
  private readonly spare = new Chunk('', '', true);

  /** All boxes back in the picture (between matches). */
  showAll(): void {
    for (const k of [...this.hidden]) this.showBox(Math.floor(k / 6), true);
    if (this.roof?.map.restore()) this.roof.stale = true;
  }

  /** A box as a mesh of its own around its middle, for crates that are thrown about. */
  loneBox(i: number): Mesh {
    const b = this.map.boxes[i]!, mid = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2), c = this.loneChunk(i, mid);
    const m = mapMesh('lone_' + i, this.scene);
    uploadChunk(m, c, false);
    m.material = this.mats.get(c.vis);
    m.isPickable = false;
    m.receiveShadows = true;
    m.position.copyFrom(mid);
    m.parent = this.root;
    return m;
  }

  /** The surface of a box around its foot, for breaking it into parts. */
  boxSurface(i: number): PieceSurface {
    const b = this.map.boxes[i]!, c = this.loneChunk(i, new Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2)), { n } = c;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 4).fill(1);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) (pos[i * 3 + k] = c.pos(i, k)), (nrm[i * 3 + k] = c.nrm(i, k)), (col[i * 4 + k] = c.col(i, k));
      uv[i * 2] = c.uv(i, 0);
      uv[i * 2 + 1] = c.uv(i, 1);
    }
    return { material: this.mats.get(c.vis), geo: { pos, nrm, uv, col, idx: c.list() } };
  }

  private loneChunk(i: number, mid: Vector3): Chunk {
    const b = this.map.boxes[i]!, c = new Chunk('lone', this.faceSkin(i, 0).vis, true);
    for (let k = 0; k < 6; k++) {
      const skin = this.faceSkin(i, k);
      if (this.boarded(b)) this.pushBoards(c, b, skin.f, skin.w, skin.h, skin.meta % 1000, undefined);
      else pushFace(c, skin, null);
    }
    c.move(-mid.x, -mid.y, -mid.z);
    return c;
  }

  /** Height of a face's lower edge above the floor in front of it (dirt gathers there). */
  private footing(b: MapBox, f: Face): number {
    if (f === '+y' || f === '-y') return 0;
    const o = 0.12;
    const x = f === '+x' ? b.max.x + o : f === '-x' ? b.min.x - o : (b.min.x + b.max.x) / 2, z = f === '+z' ? b.max.z + o : f === '-z' ? b.min.z - o : (b.min.z + b.max.z) / 2;
    const ground = this.base.groundHeight(x, z, b.min.y + 0.05, 14, 0.05);
    return ground === null || !Number.isFinite(ground) ? 12 : Math.max(0, b.min.y - ground);
  }

  /**
   * One side of a wooden crate: planks set back behind a frame of boards, with a brace across.
   * The boards end where the box ends, so what one sees is what one bumps into.
   */
  private pushBoards(c: Chunk, b: MapBox, f: Face, w: number, h: number, seed: number, slot: FaceSlot | undefined): void {
    const up = f === '+y' || f === '-y', sx = f === '+x' || f === '-x', L = this.layout, m = this.mats.metres('crate'), foot = up ? 0 : this.footing(b, f);
    const sign = f[0] === '+' ? 1 : -1, deep = up ? 0.012 : 0.028, B = Math.min(0.11, w * 0.14, h * 0.14), PLANK = 1 / 13;
    let r = seed + f.charCodeAt(1) * 31 + (sign > 0 ? 7 : 0);
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    type P = [number, number, number];
    // a place on the side: a along, t up, d behind the front
    const at = ([a, t, d]: P): P => {
      const o = -d * sign;
      if (up) return [b.min.x + a, (sign > 0 ? b.max.y : b.min.y) + o, b.min.z + t];
      return sx ? [(sign > 0 ? b.max.x : b.min.x) + o, b.min.y + t, b.min.z + a] : [b.min.x + a, b.min.y + t, (sign > 0 ? b.max.z : b.min.z) + o];
    };
    const quad = (p: P[], n: P, uv: [number, number][], edge: [number, number], tone: number, free: number) => {
      // front side by the normal, whichever way the corners run
      const o = p.map(at), v = (i: number, k: number) => o[i]![k]! - o[0]![k]!;
      const x = v(1, 1) * v(2, 2) - v(1, 2) * v(2, 1), y = v(1, 2) * v(2, 0) - v(1, 0) * v(2, 2), z = v(1, 0) * v(2, 1) - v(1, 1) * v(2, 0), front = x * n[0] + y * n[1] + z * n[2] < 0;
      for (let k = 0; k < 4; k++) {
        const i = front ? k : (4 - k) & 3, [a, t] = p[i]!, w3 = o[i]!, e = i === 0 || i === 1 ? 0 : edge[0], g = i === 0 || i === 3 ? 0 : edge[1];
        c.corner(w3[0], w3[1], w3[2], n[0], n[1], n[2], uv[i]![0], uv[i]![1], tone, tone, tone);
        c.wear(e, edge[0] - e, g, edge[1] - g, foot + (up ? 0 : t), free * 1000 + seed);
        if (L && slot) c.light((slot.x + (Math.min(w, Math.max(0, a)) / w) * slot.pw) / L.width, (slot.y + (Math.min(h, Math.max(0, t)) / h) * slot.ph) / L.height);
      }
      c.quad();
    };
    const out: P = [sx ? sign : 0, up ? sign : 0, !up && !sx ? sign : 0];
    const dirA: P = sx ? [0, 0, 1] : [1, 0, 0], dirT: P = up ? [0, 0, 1] : [0, 1, 0];
    const k0 = rnd();
    quad([[0, 0, deep], [0, h, deep], [w, h, deep], [w, 0, deep]], out, [[k0, 0], [k0, h / m], [k0 + w / m, h / m], [k0 + w / m, 0]], [w, h], 0.82 + rnd() * 0.12, 0);
    /** A board from p to s, `half` wide to each side, its grain along it; `sides`: which long edges show. */
    const board = (p: [number, number], s: [number, number], half: number, front: number, sides = 3) => {
      const len = Math.hypot(s[0] - p[0], s[1] - p[1]), dx = (s[0] - p[0]) / len, dy = (s[1] - p[1]) / len, nx = -dy * half, ny = dx * half;
      const u = rnd() * 3, v = Math.floor(rnd() * 13) * PLANK + PLANK * 0.1, tone = 0.86 + rnd() * 0.26, vv = v + PLANK * 0.8;
      quad([[p[0] - nx, p[1] - ny, front], [p[0] + nx, p[1] + ny, front], [s[0] + nx, s[1] + ny, front], [s[0] - nx, s[1] - ny, front]], out, [[u, v], [u, vv], [u + len / m, vv], [u + len / m, v]], [len, half * 2], tone, 15);
      for (const e of [1, 2]) {
        if (!(sides & e)) continue;
        const g = e === 1 ? 1 : -1, N: P = [0, 0, 0];
        for (let i = 0; i < 3; i++) N[i] = (dirA[i]! * -dy + dirT[i]! * dx) * g;
        quad([[p[0] + nx * g, p[1] + ny * g, front], [p[0] + nx * g, p[1] + ny * g, deep], [s[0] + nx * g, s[1] + ny * g, deep], [s[0] + nx * g, s[1] + ny * g, front]], N, [[u, v], [u, v + 0.015], [u + len / m, v + 0.015], [u + len / m, v]], [len, deep], tone * 0.8, 0);
      }
    };
    const H = B / 2;
    if (!up) {
      const mid = w > 1.7 ? [w / 2] : [];
      const xs = [B, ...mid.flatMap((x) => [x - H, x + H]), w - B];
      for (let i = 0; i < xs.length; i += 2) board([xs[i]!, B], [xs[i + 1]!, h - B], H * 0.9, 0.008);
      for (const x of mid) board([x, B], [x, h - B], H, 0.002);
    } else if (w > 1.7) board([w / 2, B], [w / 2, h - B], H, 0.002);
    board([0, H], [w, H], H, 0, 1);
    board([0, h - H], [w, h - H], H, 0, 2);
    board([H, B], [H, h - B], H, 0, 2);
    board([w - H, B], [w - H, h - B], H, 0, 1);
  }

  // ------------------------------------------------------------------ instancing helpers
  private prepSource(part: BakedPart, materialOverride?: StandardMaterial | null): Mesh {
    const m = tintCopies(part.mesh);
    if (materialOverride) m.material = materialOverride;
    m.receiveShadows = true;
    return m;
  }

  private instance(part: BakedPart, parent: TransformNode, color: Color4): InstancedMesh {
    const src = this.prepSource(part);
    const inst = src.createInstance(src.name + '_i');
    inst.parent = parent;
    inst.position.setAll(0);
    inst.instancedBuffers.color = color;
    inst.isPickable = false;
    return inst;
  }

  // ------------------------------------------------------------------ containers
  private buildContainers(): void {
    this.decals = this.makeBrandDecals();
    // paint, frame, floor and gaskets in the map's own materials, lit by the light picture
    for (const kind of ['c20', 'c40', 'c20_open', 'c40_open', 'c20_room', 'c40_room'])
      for (const p of this.tpl.props.get(kind) ?? []) {
        const vis = SKIN_OF[p.mat] ?? 'steel_dark';
        p.mesh.material = this.mats.get(vis);
        skinContainer(p.mesh, kind, this.mats.metres(vis), this.layout);
        if (!p.mesh.instancedBuffers?.lmtile) {
          p.mesh.registerInstancedBuffer('lmtile', 4);
          p.mesh.instancedBuffers.lmtile = new Vector4(0, 0, 0, 0);
        }
      }
    this.map.containers.forEach((c, ci) => this.containerCasters.push(...this.placeContainer(c, this.map.containers, this.root, this.layout?.containers[ci] ?? { x: 0, y: 0 })));
  }
  private decals: Mesh[] = [];
  /** Container models without a place in the light picture. */
  private readonly loneKinds = new Map<string, Mesh[]>();

  private lonely(kind: string, parts: readonly BakedPart[]): Mesh[] {
    let l = this.loneKinds.get(kind);
    if (!l) {
      l = parts.map((p) => {
        const m = p.mesh.clone(p.mesh.name + '_lone', null, true);
        m.makeGeometryUnique();
        m.instancedBuffers = null as never;
        const vis = SKIN_OF[p.mat] ?? 'steel_dark';
        skinContainer(m, kind, this.mats.metres(vis), null);
        m.removeVerticesData('lmuv');
        m.position.y = HIDDEN_Y;
        m.receiveShadows = true;
        this.owned.push(m);
        return tintCopies(m);
      });
      this.loneKinds.set(kind, l);
    }
    return l;
  }

  /** `at`: its place in the light picture; null: it moves. Answers what throws a shadow. */
  private placeContainer(c: ContainerPlacement, all: readonly ContainerPlacement[], root: TransformNode, at: { x: number; y: number } | null): InstancedMesh[] {
    const casters: InstancedMesh[] = [];
    {
      const long = c.length > 8;
      const kind = containerKind(c);
      const parts = this.tpl.props.get(kind);
      if (!parts) return casters;
      const lone = at ? null : this.lonely(kind, parts);
      const node = new TransformNode('cont', this.scene);
      node.parent = root;
      node.position.set(c.x, c.y, c.z);
      node.rotation.y = c.flip ? Math.PI : 0;
      const paint = linColor(CONTAINER_COLORS[c.color] ?? '#777777');
      const painted = new Color4(paint.r, paint.g, paint.b, 1), frame = new Color4(paint.r * 0.75, paint.g * 0.75, paint.b * 0.75, 1), plain = new Color4(1, 1, 1, 1);
      const seed = Math.floor((Math.abs(Math.sin(c.x * 3.7 + c.z * 9.1 + c.y) * 917.3) % 1) * 990);
      const tile = new Vector4(at && this.layout ? at.x / this.layout.width : 0, at && this.layout ? at.y / this.layout.height : 0, seed, 0);
      parts.forEach((p, k) => {
        const inst = this.instance(lone ? { ...p, mesh: lone[k]! } : p, node, p.mat === 'container' ? painted : p.mat === 'container_frame' ? frame : plain);
        if (!lone) inst.instancedBuffers.lmtile = tile;
        if (p.mat === 'container') casters.push(inst);
      });
      // brand decal on each long side that is actually exposed. Containers in a row touch, so a
      // decal on a covered side sits 1.5 cm inside the neighbour and shows through its walls when
      // that neighbour is an open tunnel container. A turned container has its sides swapped.
      const dec = this.decals[c.brand % this.decals.length]!;
      for (const side of [-1, 1]) {
        if (sideCovered(all, c, c.flip ? -side : side)) continue;
        const d = dec.createInstance('brand');
        d.parent = node;
        d.position.set(0, CONTAINER_H * 0.58, side * (CONTAINER_W / 2 + 0.045));
        d.rotation.y = side > 0 ? Math.PI : 0;
        const w = long ? 6.2 : 3.4;
        d.scaling.set(w, w * 0.25, 1);
        d.instancedBuffers.color = new Color4(1, 1, 1, 1);
      }
      if (at) node.freezeWorldMatrix();
    }
    return casters;
  }

  private makeBrandDecals(): Mesh[] {
    const W = 1024, H = 256;
    const out: Mesh[] = [];
    BRANDS.forEach((name, i) => {
      const dt = pictures.draw(this.scene, 'brand_' + i, W, H, 'alpha', (ctx) => {
        // weathered white paint: no brighter than a white container, or it glows under a deck lamp
        ctx.fillStyle = 'rgba(212,213,208,0.94)';
        ctx.font = `bold ${i % 2 ? 132 : 148}px Arial Narrow, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, W / 2, H / 2 + 6);
        // weathering: punch random holes in the paint
        ctx.globalCompositeOperation = 'destination-out';
        for (let k = 0; k < 900; k++) {
          ctx.globalAlpha = Math.random() * 0.5;
          ctx.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 7, 1 + Math.random() * 4);
        }
      });
      dt.hasAlpha = true;
      const m = new PBRMaterial('brandMat' + i, this.scene);
      m.albedoTexture = dt;
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      m.metallic = 0;
      m.roughness = 0.6;
      // clear parts of the film add no shine of their own
      m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
      m.backFaceCulling = true;
      layOver(m, 8);
      limitLights(m, 2);
      const plane = MeshBuilder.CreatePlane('brandPlane' + i, { size: 1 }, this.scene);
      plane.material = m;
      this.owned.push(plane, m, dt);
      plane.position.y = HIDDEN_Y;
      plane.registerInstancedBuffer('color', 4);
      plane.instancedBuffers.color = new Color4(1, 1, 1, 1);
      plane.isPickable = false;
      out.push(plane);
    });
    return out;
  }

  // ------------------------------------------------------------------ props
  private buildProps(): void {
    for (const [n, p] of this.map.props.entries()) {
      if ((this.terrain && VEGETATION.has(p.type)) || isFar(p.type) || SCULPTED.has(p.type)) continue; // thin instances, see TerrainRenderer; buildSkyline
      const put = this.placeProp(p, this.root);
      if (!put) continue;
      const { node, insts } = put;
      if (p.type === 'lagoon_dial' && this.shore) this.shore.hand = this.placeProp({ ...p, type: 'lagoon_hand' }, this.root)?.node ?? null;
      node.freezeWorldMatrix();
      if (!this.terrain) this.propCasters.push(...insts);
      else this.standing.push({ node, insts });
      if (!PROP_BODIES[p.type]) continue;
      this.loose.set(n, { type: p.type, node, insts, scale: p.scale ?? 1, burnt: [] });
      // the black of a wreck is mixed now and not in the middle of the explosion
      if (PROP_BODIES[p.type]!.wreck) for (const i of insts) this.char.of(i.sourceMesh.material!);
    }
  }

  private placeProp(p: PropPlacement, root: TransformNode): { node: TransformNode; insts: InstancedMesh[] } | null {
    const parts = this.tpl.props.get(p.type);
    if (!parts) return null;
    const node = new TransformNode('prop_' + p.type, this.scene);
    node.position.set(p.pos.x, p.pos.y, p.pos.z);
    node.rotation.y = p.rotY;
    if (p.scale) node.scaling.setAll(p.scale);
    const col = new Color4(1, 1, 1, 1);
    for (const part of parts) if (!part.mesh.material?.getActiveTextures().length || part.mesh.material.name.startsWith('m_prop_')) skinProp(part.mesh, part.mat, this.mats);
    for (const part of parts) setSway(part.mesh, swayFor(p.type, part.mat));
    const insts = parts.map((part) => this.instance(part, node, col));
    node.parent = root;
    return { node, insts };
  }

  private readonly char = new Char();
  /** A vehicle among the props after the fire, or as good as new. */
  burnProp(n: number, on: boolean): void {
    const p = this.loose.get(n);
    if (!p || on === p.burnt.length > 0) return;
    for (const i of p.insts) i.setEnabled(!on);
    for (const m of p.burnt) m.dispose(false, false);
    p.burnt = !on ? [] : p.insts.map((i) => {
      const m = i.sourceMesh.clone('burnt', p.node, true);
      m.material = this.char.of(i.sourceMesh.material!);
      m.position.setAll(0);
      m.rotationQuaternion = null;
      m.rotation.setAll(0);
      m.scaling.setAll(1);
      m.receiveShadows = this.q.shadows > 0;
      m.setEnabled(true);
      m.freezeWorldMatrix();
      return m;
    });
  }

  /** Names of the materials of a prop's parts, in the order of `propSurfaces`. */
  propParts(type: string): string[] {
    return (this.tpl.props.get(type) ?? []).map((p) => p.mat);
  }

  /** The surfaces of a prop's model, for breaking it into parts. `of`: one of its kind, for its own colours. */
  propSurfaces(type: string, of?: readonly InstancedMesh[]): PieceSurface[] {
    return (this.tpl.props.get(type) ?? []).map(({ mesh: m }, part) => {
      const f = (k: string) => {
        const d = m.getVerticesData(k);
        return d ? new Float32Array(d) : null;
      };
      // drawn as instances they carry one colour each, otherwise one per corner
      const n = m.getTotalVertices(), tint = m.instancedBuffers?.color as Color4 | undefined, own = tint ? null : f(VertexBuffer.ColorKind), col = new Float32Array(n * 4).fill(1), w = own ? own.length / n : 0;
      if (tint) {
        const c = (of?.[part]?.instancedBuffers.color as Color4 | undefined) ?? tint;
        for (let i = 0; i < n; i++) (col[i * 4] = c.r), (col[i * 4 + 1] = c.g), (col[i * 4 + 2] = c.b);
      }
      if (own) for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) col[i * 4 + j] = own[i * w + j]!;
      return { material: m.material!, geo: { pos: f(VertexBuffer.PositionKind)!, nrm: f(VertexBuffer.NormalKind) ?? new Float32Array(n * 3), uv: f(VertexBuffer.UVKind), col, idx: m.getIndices() ?? Array.from({ length: n }, (_, i) => i) } };
    });
  }

  private propCasters: InstancedMesh[] = [];
  private containerCasters: InstancedMesh[] = [];

  // ------------------------------------------------------------------ lights
  private buildLights(): void {
    const q = this.q;
    const fixtureMap: Record<string, string> = { flood: 'fx_flood', bulkhead: 'fx_bulkhead', hanging: 'fx_hanging', nav: 'fx_nav', opal: 'fx_opal', sconce: 'fx_sconce' };
    for (const ld of this.map.lights) {
      const pos = new Vector3(ld.pos.x, ld.pos.y, ld.pos.z);
      // steady lamps are baked; only a flickering one is worked out while playing
      if (ld.flicker && (!this.closed || ld.work)) this.flickerLamp(ld, pos);
      // fixture mesh
      if (ld.fixture === 'tube') this.tubeLamp(ld, pos);
      const fx = ld.fixture && fixtureMap[ld.fixture] ? this.tpl.props.get(fixtureMap[ld.fixture]!) : null;
      if (fx) {
        const node = new TransformNode('fx', this.scene), own: Fixture['meshes'] = [], shine: Fixture['shine'] = [];
        node.parent = this.root;
        node.position.copyFrom(pos);
        if (ld.dir) {
          const d = new Vector3(ld.dir.x, ld.dir.y, ld.dir.z).normalize();
          node.rotation.y = Math.atan2(d.x, d.z);
          node.rotation.x = -Math.asin(d.y);
        }
        const lc = Color3.FromHexString(ld.color);
        for (const part of fx) {
          setSway(part.mesh, swayFor(fixtureMap[ld.fixture!]!, part.mat));
          const isLamp = part.mat === 'lamp' || part.mat === 'lampcool';
          const c = isLamp ? new Color4(lc.r * 1.2, lc.g * 1.2, lc.b * 1.2, 1) : new Color4(0.6, 0.6, 0.6, 1), i = this.instance(part, node, c);
          own.push(i);
          if (isLamp) shine.push({ m: i, c });
          if (isLamp && this.closed && !ld.work) i.instancedBuffers.color = DEAD;
        }
        node.freezeWorldMatrix();
        const post = ld.fixture === 'bulkhead' || ld.fixture === 'nav' ? this.lampPost(pos) : null;
        if (post) own.push(post);
        const lamp: Fixture = { meshes: own, shine, battery: !!ld.battery, out: !!this.closed && !ld.work, alarm: ld.alarm, pos, gone: false, ...(post ? { floor: post.position.y - post.scaling.y / 2 } : {}) };
        this.fixtures.push(lamp);
        if (ld.fixture === 'flood' && ld.dir && q.texSize >= 512 && !lamp.out) this.makeBeam(pos, new Vector3(ld.dir.x, ld.dir.y, ld.dir.z), ld.angle ?? 1, ld.range, lc, lamp);
      }
    }
  }

  /** A lamp with no wall or ceiling to sit on gets a post of its own down to the floor. */
  private lampPost(p: Vector3): InstancedMesh | null {
    let floor = -Infinity;
    for (const b of this.map.boxes) {
      if ((b.vis === 'invisible' && b.role === 'deco') || b.flags & BoxFlag.INVISIBLE) continue;
      const near = 0.45, x = p.x > b.min.x - near && p.x < b.max.x + near, z = p.z > b.min.z - near && p.z < b.max.z + near;
      if (!x || !z) continue;
      if (p.y > b.min.y - near && p.y < b.max.y + near) return null;
      if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && b.max.y < p.y) floor = Math.max(floor, b.max.y);
    }
    if (this.map.terrain) floor = Math.max(floor, this.map.terrain.heightAt(p.x, p.z));
    if (floor === -Infinity || p.y - floor > 9) return null;
    if (!this.postSrc) {
      this.postSrc = MeshBuilder.CreateCylinder('lampPost', { height: 1, diameter: 0.09, tessellation: 10 }, this.scene);
      skinProp(this.postSrc, 'steel', this.mats);
      this.postSrc.registerInstancedBuffer('color', 4);
      this.postSrc.instancedBuffers.color = new Color4(1, 1, 1, 1);
      this.postSrc.position.y = HIDDEN_Y;
      this.postSrc.isPickable = false;
      this.owned.push(this.postSrc);
    }
    const i = this.postSrc.createInstance('lampPost');
    i.parent = this.root;
    i.instancedBuffers.color = new Color4(0.6, 0.6, 0.6, 1);
    i.scaling.y = p.y - floor - 0.05;
    i.position.set(p.x, floor + i.scaling.y / 2, p.z);
    i.isPickable = false;
    i.freezeWorldMatrix();
    return i;
  }
  private postSrc: Mesh | null = null;

  private tubeSrc: Mesh[] = [];
  /** A fluorescent batten (arenas; the rooms of terrain maps have a renderer of their own). */
  private tubeLamp(ld: LightDef, pos: Vector3): void {
    if (!this.tubeSrc.length) {
      const g = lampModel(this.scene, 'tube'), mats = lampMaterials(this.scene);
      mats.body.albedoColor = new Color3(0.62, 0.63, 0.6);
      mats.glow.albedoColor = new Color3(3.4, 3.6, 3.4);
      this.owned.push(g.body, g.glow, mats.body, mats.glow);
      for (const k of ['body', 'glow'] as const) {
        g[k].material = mats[k];
        g[k].position.y = HIDDEN_Y;
        g[k].isPickable = false;
        if (k === 'glow') {
          g[k].registerInstancedBuffer('color', 4);
          g[k].instancedBuffers.color = LIT;
        }
        this.tubeSrc.push(g[k]);
      }
    }
    const lamp: Fixture = { meshes: [], shine: [], battery: !!ld.battery, out: !!this.closed && !ld.work, alarm: ld.alarm, pos, gone: false };
    this.fixtures.push(lamp);
    for (const src of this.tubeSrc) {
      const i = src.createInstance('tube');
      lamp.meshes.push(i);
      if (src === this.tubeSrc[1]) {
        i.instancedBuffers.color = lamp.out ? DEAD : LIT;
        lamp.shine.push({ m: i, c: LIT });
      }
      i.parent = this.root;
      i.position.copyFrom(pos);
      if (ld.along === 'z') i.rotation.y = Math.PI / 2;
      i.isPickable = false;
      i.freezeWorldMatrix();
    }
  }

  private flickerLamp(ld: LightDef, pos: Vector3): void {
    const light: Light = ld.kind === 'spot' && ld.dir ? new SpotLight('l', pos, new Vector3(ld.dir.x, ld.dir.y, ld.dir.z).normalize(), ld.angle ?? 1, 2, this.scene) : new PointLight('l', pos, this.scene);
    light.diffuse = linColor(ld.color);
    light.specular = light.diffuse;
    light.falloffType = 1; // inverse square, like the baked ones
    light.range = ld.range * 1.5;
    this.lights.push(light);
    this.flicker.push({ light, base: ld.intensity * 0.35 * 4 * Math.PI, t: Math.random() * 10 });
    for (const ch of this.chunks) {
      const md = ch.metadata as { min: Vector3; max: Vector3; far: boolean };
      if (md.far) continue;
      const cx = Math.max(md.min.x, Math.min(pos.x, md.max.x)), cy = Math.max(md.min.y, Math.min(pos.y, md.max.y)), cz = Math.max(md.min.z, Math.min(pos.z, md.max.z));
      if (Math.hypot(cx - pos.x, cy - pos.y, cz - pos.z) < ld.range) light.includedOnlyMeshes.push(ch);
    }
    if (!light.includedOnlyMeshes.length) light.setEnabled(false);
  }

  /** Fake volumetric beam: additive cone with a soft vertical gradient. */
  private makeBeam(pos: Vector3, dir: Vector3, angle: number, range: number, color: Color3, lamp: Fixture): void {
    const len = Math.min(range * 0.55, 22);
    const r = Math.tan(angle * 0.45) * len;
    const cone = MeshBuilder.CreateCylinder('beam', { height: len, diameterTop: 0.35, diameterBottom: r * 2, tessellation: 24, cap: Mesh.NO_CAP }, this.scene);
    const dt = new DynamicTexture('beamTex', { width: 4, height: 128 }, this.scene, false);
    const ctx = dt.getContext() as CanvasRenderingContext2D;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    // canvas top = v 1 = the lamp end. Brightest just below the lamp and fading to nothing at
    // the far end: the old ramp peaked at the open far end and drew a hard ellipse in mid-air.
    g.addColorStop(0, 'rgba(255,255,255,0.12)');
    g.addColorStop(0.08, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
    dt.update();
    const m = new StandardMaterial('beamMat', this.scene);
    m.emissiveColor = color.scale(0.22);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.opacityTexture = dt;
    // lit dust has no outline: seen edge-on there is less of it, down to nothing
    m.opacityFresnelParameters = new FresnelParameters({ leftColor: Color3.Black(), rightColor: Color3.White(), power: 4, bias: 0 });
    m.alphaMode = Constants.ALPHA_ADD;
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
    m.disableLighting = true;
    m.fogEnabled = true;
    this.owned.push(m, dt);
    cone.material = m;
    cone.isPickable = false;
    const d = dir.normalize();
    cone.position = pos.add(d.scale(len / 2));
    const q = new Quaternion();
    const from = new Vector3(0, -1, 0);
    const c = Vector3.Cross(from, d);
    q.set(c.x, c.y, c.z, 1 + Vector3.Dot(from, d)).normalize();
    cone.rotationQuaternion = q;
    cone.parent = this.root;
    this.beams.push({ mesh: cone, mat: m, base: m.emissiveColor.clone(), lamp });
  }

  /** Scales the fake beams with how dark the sky is (0 = full daylight, 1 = night) and how much there is in the air to light up. */
  setDarkness(k: number, air = this.dust): void {
    this.darkness = k;
    this.dust = air;
    for (const b of this.beams) {
      b.mesh.setEnabled(k > 0.02 && !b.lamp.gone && this.powered);
      b.mat.emissiveColor.copyFrom(b.base).scaleInPlace(k * air);
    }
  }

  private powered = true;
  /** The current for all lamps, on or off; in a house that locks down `off` is the red light of the alarm. */
  power(on: boolean): void {
    if (this.powered === on) return;
    this.powered = on;
    if (this.house) {
      for (const f of this.fixtures) if (f.alarm) for (const { m, c } of f.shine) m.instancedBuffers.color = on ? c : RED;
      return;
    }
    for (const f of this.fixtures)
      for (const { m, c } of f.shine) m.instancedBuffers.color = f.out ? DEAD : on ? c : f.battery ? RED : DEAD;
    this.setDarkness(this.darkness);
  }

  /** Lamps in an area that nothing carries any more go out and come down. Returns where they hung. */
  dropLamps(a: Aabb, w: CollisionWorld): Vector3[] {
    const out: Vector3[] = [], E = 1.2;
    for (const f of this.fixtures) {
      const p = f.pos;
      if (f.gone || p.x < a.min.x - E || p.x > a.max.x + E || p.y < a.min.y - E || p.y > a.max.y + 9 || p.z < a.min.z - E || p.z > a.max.z + E) continue;
      const near = 0.5, held = f.floor !== undefined ? (w.groundHeight(p.x, p.z, p.y, 10) ?? -1e9) > f.floor - 0.3 : w.query(p.x - near, p.y - near, p.z - near, p.x + near, p.y + near, p.z + near).some((b) => !(b.flags & 2));
      if (held) continue;
      f.gone = true;
      for (const m of f.meshes) m.setEnabled(false);
      out.push(p);
    }
    if (out.length) this.setDarkness(this.darkness);
    return this.lamps ? [...out, ...this.lamps.drop(a, w)] : out;
  }

  /** Every lamp back on its hook (between matches). */
  hangLamps(): void {
    for (const f of this.fixtures)
      if (f.gone) {
        f.gone = false;
        for (const m of f.meshes) m.setEnabled(true);
      }
    this.setDarkness(this.darkness);
    this.lamps?.hang();
  }

  /** Tint for models at a place: none, the light probes in the shader do that now (world/worldLight.ts). */
  sampleLight(p: Vector3, radius = 0): Color3 {
    void p;
    void radius;
    return WHITE;
  }

  /** Brightness of the lamps in this weather, relative to its sky. */
  lampGain = 1;

  /** Large maps: hides box chunks beyond their distance (re-checked every few metres). */
  private cull(cam: Vector3): void {
    if (!this.culled.length || Vector3.DistanceSquared(cam, this.cullAt) < 16) return;
    this.cullAt.copyFrom(cam);
    for (const c of this.culled) {
      const dx = Math.max(c.min.x - cam.x, 0, cam.x - c.max.x), dz = Math.max(c.min.z - cam.z, 0, cam.z - c.max.z);
      const on = dx * dx + dz * dz < c.far * c.far;
      if (c.mesh.isEnabled() !== on) c.mesh.setEnabled(on);
    }
  }

  update(dt: number, flash: number, cam?: Vector3): void {
    this.syncRoof();
    if (cam) {
      this.terrain?.update(dt, cam);
      this.cull(cam);
      this.library?.update(dt, cam);
    }
    for (const f of this.flicker) {
      f.t += dt;
      const on = Math.sin(f.t * 13) + Math.sin(f.t * 7.3) + Math.sin(f.t * 2.1) > -1.4;
      f.light.intensity = this.lampGain * (on ? f.base * (0.85 + Math.random() * 0.15) : f.base * 0.08);
    }
    void flash;
  }

  shadowCasters(): Mesh[] {
    const walls = this.chunks.filter((c) => {
      const md = c.metadata as { vis: string; far: boolean };
      return md.vis !== 'glass' && md.vis !== 'grate' && md.vis !== 'chainlink' && !md.far;
    });
    return [...walls, ...(this.propCasters as unknown as Mesh[]), ...(this.containerCasters as unknown as Mesh[]), ...((this.movers?.casters ?? []) as Mesh[]), ...((this.controls?.casters ?? []) as Mesh[]), ...((this.rig?.casters ?? []) as Mesh[]), ...((this.house?.casters ?? []) as Mesh[])];
  }

  /** Removes everything this map built (shared materials and prop templates stay). */
  dispose(): void {
    this.terrain?.dispose();
    this.terrain = null;
    this.library?.dispose();
    this.library = null;
    this.lamps?.dispose();
    this.movers?.dispose();
    this.shore?.dispose();
    this.movers = null;
    this.controls = null;
    this.surge?.dispose();
    this.surge = null;
    this.rig?.dispose();
    this.rig = null;
    this.house = null;
    this.eyes?.dispose();
    this.eyes = null;
    this.metro?.dispose();
    this.metro = null;
    this.cold?.dispose();
    this.cold = null;
    this.desert?.dispose();
    this.desert = null;
    this.facade?.dispose();
    this.facade = null;
    this.pools = null;
    this.loneKinds.clear();
    this.lamps = null;
    this.standing.length = 0;
    this.culled.length = 0;
    for (const l of this.lights) l.dispose();
    this.root.dispose();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.lights.length = 0;
    this.chunks.length = 0;
    this.loose.clear();
    this.cables.clear();
    this.fixtures.length = 0;
    this.char.dispose();
    this.flicker.length = 0;
    this.beams.length = 0;
    this.pages?.dispose();
    this.pages = null;
    this.hidden.clear();
    this.propCasters.length = this.containerCasters.length = this.tubeSrc.length = 0;
  }
}

/** Grey of something on the plan by how high its top is; on a map with floors over each other by where it stands to the floor shown, or null if it is over it. */
function planShade(bx: { min: { y: number }; max: { y: number }; vis: string }, floor?: number): number | null {
  if (floor === undefined) return Math.round(40 + Math.max(0, Math.min(1, (bx.max.y + 1) / 12)) * 110);
  // cut through at breast height: what goes on above it is a wall, what begins above it is the ceiling, or a lintel over a door
  if (bx.min.y > floor + 1.4) return null;
  const top = bx.max.y - floor;
  return Math.round(top > 1.4 ? 176 : top > 0.35 ? 84 + top * 26 : top > -1.3 ? 62 + top * 12 : Math.max(26, 44 + top * 3));
}

/** Top-down minimap image of the map, of one floor where several lie over each other (`storeys`). */
export function renderMinimap(map: MapDef, px = 512, floor = map.storeys?.find((y) => Math.abs(y) < 0.5)): MapImage & { canvas: HTMLCanvasElement } {
  if (map.terrain) return renderIslandMap(map, px);
  const b = map.bounds;
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  const scale = px / Math.max(w, d);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * scale);
  cv.height = Math.ceil(d * scale);
  const ctx = cv.getContext('2d')!;
  if (map.ground) {
    // sand, and the water over it as it stands half way between low and high; or snow, lighter where it lies higher
    const white = (h: number): number => Math.max(-3, Math.min(2, h));
    const g = map.ground, im = ctx.createImageData(cv.width, cv.height), sea = map.machines?.find((q) => q.kind === 'tide'), level = sea?.kind === 'tide' ? (sea.low + sea.high) / 2 : g.seaY;
    for (let y = 0, i = 0; y < cv.height; y++)
      for (let x = 0; x < cv.width; x++, i += 4) {
        const h = g.heightAt(b.min.x + x / scale, b.min.z + y / scale), deep = Math.min(1, (level - h) / 1.6);
        const [r, q, l] = map.around === 'snow' ? [104 + 10 * white(h), 118 + 10 * white(h), 130 + 9 * white(h)] : h > level ? [96 + 10 * Math.min(1, h - level), 90 + 8 * Math.min(1, h - level), 74] : [58 - 34 * deep, 98 - 40 * deep, 104 - 30 * deep];
        im.data.set([r, q, l, 255], i);
      }
    ctx.putImageData(im, 0, 0);
  }
  const boxes = map.boxes.filter((bx) => bx.vis !== 'invisible' && !bx.far && bx.vis !== 'chainlink' && (floor !== undefined || (bx.max.y > -0.5 && bx.max.y < 12)));
  // walls lie over what stands in the rooms, and that over the floors
  const cut = (bx: MapBox): number => (floor === undefined ? bx.max.y : Math.min(bx.max.y, floor + 1.6));
  for (const bx of boxes.sort((a, c) => cut(a) - cut(c))) {
    const g = planShade(bx, floor);
    if (g === null) continue;
    ctx.fillStyle = bx.vis === 'rail' ? `rgba(${g + 40},${g + 30},${g},0.8)` : `rgb(${g},${g + 8},${g + 14})`;
    ctx.fillRect((bx.min.x - b.min.x) * scale, (bx.min.z - b.min.z) * scale, Math.max(1, (bx.max.x - bx.min.x) * scale), Math.max(1, (bx.max.z - bx.min.z) * scale));
  }
  for (const c of map.containers) {
    if (floor !== undefined && (c.y > floor + 1.5 || c.y < floor - 1.3)) continue;
    const t = Math.max(0, Math.min(1, (c.y + CONTAINER_H + 1) / 12));
    const g = Math.round(60 + t * 120);
    ctx.fillStyle = `rgb(${g},${g + 6},${g + 10})`;
    ctx.fillRect((c.x - c.length / 2 - b.min.x) * scale, (c.z - CONTAINER_W / 2 - b.min.z) * scale, c.length * scale, CONTAINER_W * scale);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeRect((c.x - c.length / 2 - b.min.x) * scale, (c.z - CONTAINER_W / 2 - b.min.z) * scale, c.length * scale, CONTAINER_W * scale);
  }
  const img = { canvas: cv, scale, ox: b.min.x, oz: b.min.z, floor };
  drawSpan(img, map, true);
  return img;
}

/** A bridge that can be blown is no box of the map: it is drawn on the plan by itself, and taken off when it has fallen. */
export function drawSpan(img: MapImage, map: MapDef, there: boolean): void {
  const ctx = (img.canvas as HTMLCanvasElement).getContext('2d')!;
  for (const d of map.machines ?? []) {
    if (d.kind !== 'bridge') continue;
    for (const bx of d.halves.flatMap((h) => h.boxes).filter((q) => (img.floor !== undefined || q.max.y > -0.5) && q.vis !== 'invisible').sort((a, c) => a.max.y - c.max.y)) {
      const g = planShade(bx, img.floor);
      if (g === null) continue;
      const at = [(bx.min.x - img.ox) * img.scale, (bx.min.z - img.oz) * img.scale, Math.max(1, (bx.max.x - bx.min.x) * img.scale), Math.max(1, (bx.max.z - bx.min.z) * img.scale)] as const;
      if (!there) {
        ctx.clearRect(at[0] - 1, at[1] - 1, at[2] + 2, at[3] + 2);
        continue;
      }
      ctx.fillStyle = `rgb(${g},${g + 8},${g + 14})`;
      ctx.fillRect(...at);
    }
  }
}

export type { LightDef };

/** True when another container sits flush against the given long side (±z) of `c`. */
export function sideCovered(all: readonly ContainerPlacement[], c: ContainerPlacement, side: number): boolean {
  for (const o of all) {
    if (o === c || Math.abs(o.y - c.y) > 0.3) continue;
    const dz = (o.z - c.z) * side;
    if (dz < CONTAINER_W - 0.35 || dz > CONTAINER_W + 0.35) continue;
    const overlap = Math.min(c.x + c.length / 2, o.x + o.length / 2) - Math.max(c.x - c.length / 2, o.x - o.length / 2);
    if (overlap > Math.min(c.length, 6.2) * 0.6) return true;
  }
  return false;
}
