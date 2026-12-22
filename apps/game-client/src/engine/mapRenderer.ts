import {
  Color3,
  Color4,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PointLight,
  Quaternion,
  SpotLight,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
  type InstancedMesh,
  type Light,
  type Scene,
} from './babylon';
import { BoxFlag, CONTAINER_H, CONTAINER_W, type CollisionWorld, type ContainerPlacement, type Face, type LightDef, type MapBox, type MapDef } from '@frontline/game-core';
import { HIDDEN_Y, linColor, type BakedPart, type Templates } from './assets';
import { LibraryRenderer } from './libraryRenderer';
import type { MaterialLibrary } from './materials';
import type { QualityProfile } from './quality';
import { TerrainRenderer, VEGETATION } from './terrainRenderer';
import { renderIslandMap } from './islandMap';

const CHUNK = 16;
/** Large maps chunk their boxes on a 2D grid of this size instead (for culling). */
const BIG_CHUNK = 128;

/** Interior surfaces painted in the box's own colour. */
const TINTED = new Set(['plaster', 'floor_lino', 'floor_carpet']);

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

interface Chunk {
  key: string;
  vis: string;
  pos: number[];
  nrm: number[];
  uv: number[];
  col: number[];
  idx: number[];
  min: Vector3;
  max: Vector3;
}

export interface DynamicProp {
  type: string;
  node: TransformNode;
  parts: InstancedMesh[];
  half: Vector3;
  mass: number;
}

const PROP_PHYS: Record<string, { half: [number, number, number]; cy: number; mass: number }> = {
  barrel: { half: [0.3, 0.44, 0.3], cy: 0.44, mass: 30 },
  bottle: { half: [0.04, 0.14, 0.04], cy: 0.14, mass: 0.6 },
  cup: { half: [0.045, 0.045, 0.045], cy: 0.045, mass: 0.3 },
  chair: { half: [0.22, 0.45, 0.22], cy: 0.45, mass: 6 },
  monitor: { half: [0.26, 0.24, 0.08], cy: 0.24, mass: 4 },
  smallcrate: { half: [0.32, 0.3, 0.32], cy: 0.3, mass: 14 },
  extinguisher: { half: [0.08, 0.31, 0.08], cy: 0.31, mass: 6 },
  toolbox: { half: [0.25, 0.14, 0.11], cy: 0.14, mass: 5 },
  gascyl: { half: [0.11, 0.72, 0.11], cy: 0.72, mass: 40 },
};

export class MapRenderer {
  readonly root = new TransformNode('map');
  readonly chunks: Mesh[] = [];
  readonly lights: Light[] = [];
  readonly dynamicProps: DynamicProp[] = [];
  private probeCache = new Map<number, Color3>();
  private flicker: { light: Light; base: number; t: number }[] = [];
  private lamps: { light: Light; base: number }[] = [];
  /** Fake volumetric beams; only visible when the sky is dark enough to justify them. */
  private beams: { mesh: Mesh; mat: StandardMaterial; base: Color3 }[] = [];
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
    private world: CollisionWorld,
  ) {}

  build(): void {
    if (this.map.terrain) {
      this.terrain = new TerrainRenderer(this.scene, this.map, this.mats, this.tpl, this.q);
      this.terrain.build();
      this.terrain.root.parent = this.root;
    }
    this.buildBoxes();
    this.buildContainers();
    this.buildProps();
    this.buildCables();
    this.buildLights();
    if (this.map.library?.items.length) this.library = new LibraryRenderer(this.scene, this.mats.base, this.map, this.map.library, this.q, (p, r) => this.sampleLight(p, r));
  }

  /** Zipline cables (slight sag) with a pulley block at each anchor. */
  private buildCables(): void {
    for (const v of this.map.volumes ?? []) {
      if (v.kind !== 'zipline' || !v.a || !v.b) continue;
      const a = new Vector3(v.a.x, v.a.y, v.a.z), b = new Vector3(v.b.x, v.b.y, v.b.z);
      const len = Vector3.Distance(a, b);
      const path: Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const p = Vector3.Lerp(a, b, t);
        p.y -= Math.sin(t * Math.PI) * len * 0.012; // sag
        path.push(p);
      }
      const tube = MeshBuilder.CreateTube('zipline', { path, radius: 0.022, tessellation: 6 }, this.scene);
      tube.material = this.mats.get('steel_dark');
      tube.parent = this.root;
      tube.isPickable = false;
      tube.freezeWorldMatrix();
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

  // ------------------------------------------------------------------ static geometry
  private buildBoxes(): void {
    const chunks = new Map<string, Chunk>();
    const big = !!this.map.terrain;
    const chunkFor = (key: string, vis: string): Chunk => {
      let c = chunks.get(key);
      if (!c) {
        c = { key, vis, pos: [], nrm: [], uv: [], col: [], idx: [], min: new Vector3(1e9, 1e9, 1e9), max: new Vector3(-1e9, -1e9, -1e9) };
        chunks.set(key, c);
      }
      return c;
    };
    this.map.boxes.forEach((b, i) => {
      if (b.vis === 'invisible') return;
      const cx = Math.floor((b.min.x + b.max.x) / 2 / CHUNK);
      const below = b.far ? 'f' : b.max.y <= 0.3 && b.min.y < -1.5 ? 'h' : 'u';
      const vis = b.vis;
      // large maps: 2D cells, and big parts (walls, towers, decks) apart from small ones so the
      // small ones can be dropped first with distance
      const cell = big
        ? `${Math.floor((b.min.x + b.max.x) / 2 / BIG_CHUNK)}_${Math.floor((b.min.z + b.max.z) / 2 / BIG_CHUNK)}${b.finish ? 'S' : Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > 14 || b.max.y - b.min.y > 9 ? 'L' : 'S'}`
        : String(cx);
      // destructible boxes get a mesh of their own so they can disappear
      const key = (v: string) => (b.flags & BoxFlag.DESTRUCTIBLE ? `${v}|d${i}|u` : `${v}|${cell}|${below}`);
      this.pushBox(chunkFor(key(vis), vis), b, b.faces);
      // faces in another material: interiors are only seen from close by, so they go with the
      // small parts and drop out sooner
      if (b.faces) for (const v of new Set(Object.values(b.faces))) this.pushBox(chunkFor(big ? `${v}|${cell.slice(0, -1)}S|${below}` : key(v), v), b, b.faces, v);
    });
    for (const c of chunks.values()) {
      const m = new Mesh('chunk_' + c.key, this.scene);
      const vd = new VertexData();
      vd.positions = c.pos;
      vd.normals = c.nrm;
      vd.uvs = c.uv;
      vd.colors = c.col;
      vd.indices = c.idx;
      vd.applyToMesh(m, false);
      m.material = this.mats.get(c.vis);
      m.parent = this.root;
      m.isPickable = false;
      const far = c.key.endsWith('|f');
      m.receiveShadows = !far;
      m.freezeWorldMatrix();
      m.metadata = { min: c.min, max: c.max, vis: c.vis, far };
      if (c.vis === 'glass') m.alphaIndex = 10;
      this.chunks.push(m);
      if (big && !c.key.includes('|d')) {
        const large = /L\|/.test(c.key);
        this.culled.push({ mesh: m, min: c.min, max: c.max, far: large ? 1900 : Math.max(320, this.q.viewDistance * 1.5) });
      }
      const d = /\|d(\d+)\|/.exec(c.key);
      if (d) this.destructibles.set(Number(d[1]), m);
    }
  }

  /** Meshes of destructible boxes by map box index. */
  private destructibles = new Map<number, Mesh>();

  /** Hides a destroyed box (idempotent). */
  destroyBox(i: number): void {
    const m = this.destructibles.get(i);
    if (m) m.setEnabled(false);
  }

  /** Adds a box to a chunk: all faces but the `lined` ones, or (with `only`) just those lined in that material. */
  private pushBox(c: Chunk, b: MapBox, lined?: MapBox['faces'], only?: string): void {
    const x0 = b.min.x, y0 = b.min.y, z0 = b.min.z, x1 = b.max.x, y1 = b.max.y, z1 = b.max.z;
    c.min.minimizeInPlaceFromFloats(x0, y0, z0);
    c.max.maximizeInPlaceFromFloats(x1, y1, z1);
    const s = (b.uv ?? 1) / this.mats.metres(c.vis);
    const tint = b.tint && TINTED.has(c.vis) ? linColor(b.tint) : null;
    // paint reflects more light into a room than the outside walls the lighting is tuned for, and
    // ceilings live off what the floor sends back
    const bright = tint && c.vis === 'plaster' ? 1.45 : 1;
    const under = tint && c.vis === 'plaster' ? 1.5 : 0.55;
    const show = (f: Face) => (only ? lined![f] === only : !lined?.[f]);
    const h = y1 - y0;
    // fake AO: darker at the base of tall surfaces and in the hold
    const holdK = y1 < -1 ? 0.82 : 1;
    // plaster: none, a wall is cut into pieces at its windows and each would get its own gradient
    const aoBottom = (b.tint && c.vis === 'plaster' ? 1 : h > 0.6 ? 0.62 : 0.85) * holdK;
    const aoTop = holdK;
    const face = (verts: number[][], n: number[], uvs: number[][], cols: number[]) => {
      const base = c.pos.length / 3;
      for (let i = 0; i < 4; i++) {
        c.pos.push(verts[i]![0]!, verts[i]![1]!, verts[i]![2]!);
        c.nrm.push(n[0]!, n[1]!, n[2]!);
        c.uv.push(uvs[i]![0]!, uvs[i]![1]!);
        const k = cols[i]!;
        if (tint) c.col.push(k * tint.r * bright, k * tint.g * bright, k * tint.b * bright, 1);
        else c.col.push(k, k, k, 1);
      }
      // Winding that makes the outward side the front face under Babylon's left-handed default.
      // The previous order culled every outward face, so all map boxes rendered inside-out.
      c.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    // +Y top
    if (show('+y')) face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], [[x0 * s, z0 * s], [x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s]], [aoTop, aoTop, aoTop, aoTop]);
    // -Y bottom
    if (show('-y') && (y0 > -6.95 || h < 0.5)) face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0 * s, z0 * s], [x1 * s, z0 * s], [x1 * s, z1 * s], [x0 * s, z1 * s]], [under, under, under, under]);
    // +X
    if (show('+x')) face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], [[z0 * s, y0 * s], [z0 * s, y1 * s], [z1 * s, y1 * s], [z1 * s, y0 * s]], [aoBottom, aoTop, aoTop, aoBottom]);
    // -X
    if (show('-x')) face([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], [-1, 0, 0], [[z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s], [z0 * s, y0 * s]], [aoBottom, aoTop, aoTop, aoBottom]);
    // +Z
    if (show('+z')) face([[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]], [0, 0, 1], [[x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s], [x0 * s, y0 * s]], [aoBottom, aoTop, aoTop, aoBottom]);
    // -Z
    if (show('-z')) face([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1], [[x0 * s, y0 * s], [x0 * s, y1 * s], [x1 * s, y1 * s], [x1 * s, y0 * s]], [aoBottom, aoTop, aoTop, aoBottom]);
  }

  // ------------------------------------------------------------------ instancing helpers
  private prepSource(part: BakedPart, materialOverride?: StandardMaterial | null): Mesh {
    const m = part.mesh;
    if (!m.instancedBuffers?.color) {
      m.registerInstancedBuffer('color', 4);
      m.instancedBuffers.color = new Color4(1, 1, 1, 1);
    }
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
    const decals = this.makeBrandDecals();
    const cmat = this.mats.containerMat;
    for (const kind of ['c20', 'c40', 'c20_open', 'c40_open', 'c20_room', 'c40_room']) {
      for (const p of this.tpl.props.get(kind) ?? []) {
        if (p.mat === 'container' || p.mat === 'container_frame') p.mesh.material = cmat;
      }
    }
    for (const c of this.map.containers) {
      const long = c.length > 8;
      const kind = `${long ? 'c40' : 'c20'}${c.kind === 'tunnel' || c.open ? '_open' : c.kind === 'room' ? '_room' : ''}`;
      const parts = this.tpl.props.get(kind);
      if (!parts) continue;
      const node = new TransformNode('cont', this.scene);
      node.parent = this.root;
      node.position.set(c.x, c.y, c.z);
      node.rotation.y = c.flip ? Math.PI : 0;
      const probe = this.sampleLight(new Vector3(c.x, c.y + 1.3, c.z), 2.2);
      const paint = linColor(CONTAINER_COLORS[c.color] ?? '#777777');
      const painted = new Color4(paint.r * probe.r * 1.4, paint.g * probe.g * 1.4, paint.b * probe.b * 1.4, 1);
      const plain = new Color4(probe.r, probe.g, probe.b, 1);
      for (const p of parts) {
        const col = p.mat === 'container' ? painted : p.mat === 'container_frame' ? new Color4(painted.r * 0.8, painted.g * 0.8, painted.b * 0.8, 1) : plain;
        this.instance(p, node, col);
      }
      // brand decal on each long side that is actually exposed. Containers in a row touch, so a
      // decal on a covered side sits 1.5 cm inside the neighbour and shows through its walls when
      // that neighbour is an open tunnel container.
      const dec = decals[c.brand % decals.length]!;
      for (const side of [-1, 1]) {
        if (sideCovered(this.map.containers, c, side)) continue;
        const d = dec.createInstance('brand');
        d.parent = node;
        d.position.set(0, CONTAINER_H * 0.58, side * (CONTAINER_W / 2 + 0.045));
        d.rotation.y = side > 0 ? Math.PI : 0;
        const w = long ? 6.2 : 3.4;
        d.scaling.set(w, w * 0.25, 1);
        d.instancedBuffers.color = new Color4(probe.r, probe.g, probe.b, 1);
      }
      node.freezeWorldMatrix();
    }
  }

  private makeBrandDecals(): Mesh[] {
    const W = 1024, H = 256;
    const out: Mesh[] = [];
    BRANDS.forEach((name, i) => {
      const dt = new DynamicTexture('brand_' + i, { width: W, height: H }, this.scene, true);
      const ctx = dt.getContext() as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(238,238,232,0.92)';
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
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      dt.hasAlpha = true;
      dt.update();
      const m = new StandardMaterial('brandMat' + i, this.scene);
      m.diffuseTexture = dt;
      m.useAlphaFromDiffuseTexture = true;
      m.specularColor = new Color3(0.05, 0.05, 0.05);
      m.backFaceCulling = true;
      m.zOffset = -2;
      m.maxSimultaneousLights = 2;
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
    for (const p of this.map.props) {
      if (this.terrain && VEGETATION.has(p.type)) continue; // thin instances, see TerrainRenderer
      const parts = this.tpl.props.get(p.type);
      if (!parts) continue;
      const node = new TransformNode('prop_' + p.type, this.scene);
      node.position.set(p.pos.x, p.pos.y, p.pos.z);
      node.rotation.y = p.rotY;
      if (p.scale) node.scaling.setAll(p.scale);
      const probe = this.sampleLight(new Vector3(p.pos.x, p.pos.y + 0.6, p.pos.z), 1.2);
      const col = new Color4(probe.r, probe.g, probe.b, 1);
      const insts = parts.map((part) => this.instance(part, node, col));
      const phys = PROP_PHYS[p.type];
      if (p.dynamic && phys && this.q.physicsProps) {
        // physics body node: origin at shape centre; visual offset down
        const body = new TransformNode('dyn_' + p.type, this.scene);
        body.position.set(p.pos.x, p.pos.y + phys.cy + 0.01, p.pos.z);
        body.rotationQuaternion = Quaternion.RotationYawPitchRoll(p.rotY, 0, 0);
        node.parent = body;
        node.position.set(0, -phys.cy, 0);
        node.rotation.y = 0;
        this.dynamicProps.push({ type: p.type, node: body, parts: insts, half: new Vector3(...phys.half), mass: phys.mass });
      } else {
        node.parent = this.root;
        node.freezeWorldMatrix();
      }
    }
  }

  // ------------------------------------------------------------------ lights
  private buildLights(): void {
    const q = this.q;
    const fixtureMap: Record<string, string> = { flood: 'fx_flood', bulkhead: 'fx_bulkhead', hanging: 'fx_hanging', nav: 'fx_nav' };
    const assign = new Map<Mesh, { l: Light; score: number }[]>();
    for (const ld of this.map.lights) {
      const pos = new Vector3(ld.pos.x, ld.pos.y, ld.pos.z);
      let light: Light;
      if (ld.kind === 'spot' && ld.dir) {
        const s = new SpotLight('l', pos, new Vector3(ld.dir.x, ld.dir.y, ld.dir.z).normalize(), ld.angle ?? 1, 2, this.scene);
        light = s;
      } else {
        light = new PointLight('l', pos, this.scene);
      }
      light.diffuse = Color3.FromHexString(ld.color);
      light.specular = light.diffuse.scale(0.6);
      light.intensity = ld.intensity * 1.6;
      light.range = ld.range;
      light.falloffType = 0;
      this.lights.push(light);
      if (ld.flicker) this.flicker.push({ light, base: light.intensity, t: Math.random() * 10 });
      // which chunks does it reach
      for (const ch of this.chunks) {
        const md = ch.metadata as { min: Vector3; max: Vector3; far: boolean };
        if (md.far) continue;
        const cx = Math.max(md.min.x, Math.min(pos.x, md.max.x));
        const cy = Math.max(md.min.y, Math.min(pos.y, md.max.y));
        const cz = Math.max(md.min.z, Math.min(pos.z, md.max.z));
        const d = Math.hypot(cx - pos.x, cy - pos.y, cz - pos.z);
        if (d > ld.range) continue;
        if (!assign.has(ch)) assign.set(ch, []);
        assign.get(ch)!.push({ l: light, score: ld.intensity * (1 - d / ld.range) });
      }
      // fixture mesh
      const fx = ld.fixture && ld.fixture !== 'none' ? this.tpl.props.get(fixtureMap[ld.fixture]!) : null;
      if (fx) {
        const node = new TransformNode('fx', this.scene);
        node.parent = this.root;
        node.position.copyFrom(pos);
        if (ld.dir) {
          const d = new Vector3(ld.dir.x, ld.dir.y, ld.dir.z).normalize();
          node.rotation.y = Math.atan2(d.x, d.z);
          node.rotation.x = -Math.asin(d.y);
        }
        const lc = Color3.FromHexString(ld.color);
        for (const part of fx) {
          const isLamp = part.mat === 'lamp' || part.mat === 'lampcool';
          this.instance(part, node, isLamp ? new Color4(lc.r * 1.2, lc.g * 1.2, lc.b * 1.2, 1) : new Color4(0.6, 0.6, 0.6, 1));
        }
        node.freezeWorldMatrix();
        if (ld.fixture === 'flood' && ld.dir && q.texSize >= 512) this.makeBeam(pos, new Vector3(ld.dir.x, ld.dir.y, ld.dir.z), ld.angle ?? 1, ld.range, lc);
      }
      this.lamps.push({ light, base: light.intensity });
    }
    // keep the strongest N lights per chunk
    for (const [ch, list] of assign) {
      list.sort((a, b) => b.score - a.score);
      for (const { l } of list.slice(0, q.maxLights)) l.includedOnlyMeshes.push(ch);
    }
    for (const l of this.lights) if (l.includedOnlyMeshes.length === 0) l.setEnabled(false);
  }

  /** Fake volumetric beam: additive cone with a soft vertical gradient. */
  private makeBeam(pos: Vector3, dir: Vector3, angle: number, range: number, color: Color3): void {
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
    this.beams.push({ mesh: cone, mat: m, base: m.emissiveColor.clone() });
  }

  /** Scales the fake beams with how dark the sky is (0 = full daylight, 1 = night). */
  setDarkness(k: number): void {
    for (const b of this.beams) {
      b.mesh.setEnabled(k > 0.02);
      b.mat.emissiveColor.copyFrom(b.base).scaleInPlace(k);
    }
  }

  /** Approximate local lighting for instanced/dynamic objects (cached per 1 m cell). */
  sampleLight(p: Vector3, radius = 0): Color3 {
    const key = (Math.round(p.x) + 512) * 1048576 + (Math.round(p.y * 2) + 256) * 2048 + (Math.round(p.z) + 1024);
    const hit = this.probeCache.get(key);
    if (hit) return hit;
    const base = 0.55;
    const c = new Color3(base, base, base * 1.04);
    for (const ld of this.map.lights) {
      const dx = ld.pos.x - p.x, dy = ld.pos.y - p.y, dz = ld.pos.z - p.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > ld.range + radius) continue;
      let k = Math.max(0, 1 - Math.max(0, d - radius) / ld.range) * ld.intensity;
      if (ld.kind === 'spot' && ld.dir) {
        const dl = Math.hypot(ld.dir.x, ld.dir.y, ld.dir.z);
        const cos = -(dx * ld.dir.x + dy * ld.dir.y + dz * ld.dir.z) / (d * dl + 1e-6);
        const lim = Math.cos((ld.angle ?? 1) / 2);
        k *= Math.max(0, Math.min(1, (cos - lim) / 0.15));
      }
      if (k <= 0.01) continue;
      // occlusion test (light shouldn't leak through bulkheads)
      if (d > 1.2) {
        const hitT = this.world.raycast({ x: p.x, y: p.y, z: p.z }, { x: dx / d, y: dy / d, z: dz / d }, d - 0.6, 2 | 1);
        if (hitT) k *= 0.15;
      }
      const lc = Color3.FromHexString(ld.color);
      c.r += lc.r * k * 1.4;
      c.g += lc.g * k * 1.4;
      c.b += lc.b * k * 1.4;
    }
    c.r = Math.min(c.r, 2.6);
    c.g = Math.min(c.g, 2.6);
    c.b = Math.min(c.b, 2.6);
    this.probeCache.set(key, c);
    return c;
  }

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
    if (cam) {
      this.terrain?.update(dt, cam);
      this.cull(cam);
      this.library?.update(dt, cam);
    }
    for (const f of this.flicker) {
      f.t += dt;
      const on = Math.sin(f.t * 13) + Math.sin(f.t * 7.3) + Math.sin(f.t * 2.1) > -1.4;
      f.light.intensity = on ? f.base * (0.85 + Math.random() * 0.15) : f.base * 0.08;
    }
    void flash;
  }

  shadowCasters(): Mesh[] {
    return this.chunks.filter((c) => {
      const md = c.metadata as { vis: string; far: boolean };
      return md.vis !== 'glass' && md.vis !== 'grate' && md.vis !== 'chainlink' && !md.far;
    });
  }

  /** Removes everything this map built (shared materials and prop templates stay). */
  dispose(): void {
    this.terrain?.dispose();
    this.terrain = null;
    this.library?.dispose();
    this.library = null;
    this.culled.length = 0;
    for (const l of this.lights) l.dispose();
    for (const dp of this.dynamicProps) dp.node.dispose();
    this.root.dispose();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.lights.length = 0;
    this.chunks.length = 0;
    this.dynamicProps.length = 0;
    this.flicker.length = 0;
    this.lamps.length = 0;
    this.beams.length = 0;
    this.probeCache.clear();
  }
}

/** Top-down minimap image of the map (heights as brightness). */
export function renderMinimap(map: MapDef, px = 512): { canvas: HTMLCanvasElement; scale: number; ox: number; oz: number } {
  if (map.terrain) return renderIslandMap(map, px);
  const b = map.bounds;
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  const scale = px / Math.max(w, d);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * scale);
  cv.height = Math.ceil(d * scale);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.clearRect(0, 0, cv.width, cv.height);
  const boxes = [...map.boxes].filter((bx) => bx.vis !== 'invisible' && !bx.far && bx.vis !== 'chainlink' && bx.max.y > -0.5 && bx.max.y < 12).sort((a, c) => a.max.y - c.max.y);
  for (const bx of boxes) {
    const t = Math.max(0, Math.min(1, (bx.max.y + 1) / 12));
    const g = Math.round(40 + t * 110);
    ctx.fillStyle = bx.vis === 'rail' ? `rgba(${g + 40},${g + 30},${g},0.8)` : `rgb(${g},${g + 8},${g + 14})`;
    ctx.fillRect((bx.min.x - b.min.x) * scale, (bx.min.z - b.min.z) * scale, Math.max(1, (bx.max.x - bx.min.x) * scale), Math.max(1, (bx.max.z - bx.min.z) * scale));
  }
  for (const c of map.containers) {
    const t = Math.max(0, Math.min(1, (c.y + CONTAINER_H + 1) / 12));
    const g = Math.round(60 + t * 120);
    ctx.fillStyle = `rgb(${g},${g + 6},${g + 10})`;
    ctx.fillRect((c.x - c.length / 2 - b.min.x) * scale, (c.z - CONTAINER_W / 2 - b.min.z) * scale, c.length * scale, CONTAINER_W * scale);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeRect((c.x - c.length / 2 - b.min.x) * scale, (c.z - CONTAINER_W / 2 - b.min.z) * scale, c.length * scale, CONTAINER_W * scale);
  }
  return { canvas: cv, scale, ox: b.min.x, oz: b.min.z };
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
