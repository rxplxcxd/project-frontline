import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  ParticleSystem,
  RawTexture,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  Vector4,
  VertexData,
  type Material,
  type Scene,
} from './babylon';
import { SLEEPER, Sleepers, stripMaterial } from './world/sleepers';
import { setSway, swayFor } from './world/wind';
import { worldPlugin } from './world/worldLight';
import { TMAT, type Heightfield, type MapDef, type MapFeature, type MapLine, type PropPlacement } from '@frontline/game-core';
import type { Templates } from './assets';
import { copyMaterial } from './copyMaterial';
import { layOver } from './layers';
import { mapMesh } from './mapMesh';
import type { Pace } from '../core/pace';
import { Layout, PLACES, Pages, Pool, boundsOf, crowd, dress, weave, type Slot } from './world/pages';
import { limitLights } from './lightLimit';
import type { MaterialLibrary } from './materials';
import type { QualityProfile } from './quality';
import { TerrainSplatPlugin } from './terrainSplat';

/**
 * Meridian Island in the client: the heightfield as chunks with three levels of detail (the
 * finest streamed around the camera), the splat material, inland water, roads and rail laid on
 * the ground, vegetation as thin instances and the volcano, dam and beacon effects.
 * MapRenderer owns one when the map has terrain.
 */

/** Cells per chunk side (64 x 4 m = 256 m). */
const CH = 64;
/** Sample step per level of detail, and how far a coarse level sinks so it never pokes through
 *  roads and kerbs laid on the true surface. */
const LOD_STEP = [1, 2, 4] as const;
const LOD_DROP = [0, 0.15, 0.5] as const;
/** Ground deeper than this under (opaque) water is never drawn. */
const DEEP = 2.6;
/** Vegetation instances are bucketed on this grid for culling. */
const VEG_BUCKET = 160;
/** Props this renderer draws (MapRenderer skips them). */
export const VEGETATION = new Set(['tree_pine', 'tree_broad', 'tree_dead', 'rock', 'rock_small', 'rock_shore', 'bush', 'grass_clump', 'log', 'stump']);

/** A corner of the ground: 36 bytes. */
const GROUND = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2], ['color', 'ushort', 4], ['splat', 'ubyte', 4]);
/** A corner of a road or a rail, and of still water, which has no picture of its own. */
const ROAD = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2]), WATER = ROAD.without('uv');
/** Colour of a plant. */
const TINT = new Layout(['instanceColor', 'ubyte', 4]);

type RGB = [number, number, number];
const srgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Ground colours (sRGB, two ends of the noise) and photo layer weights per terrain material. */
const PAL: { a: RGB; b: RGB; s: [number, number, number, number] }[] = [];
PAL[TMAT.sand] = { a: srgb('#cdbb8e'), b: srgb('#baa47a'), s: [0, 0, 1, 0] };
PAL[TMAT.grass] = { a: srgb('#67803d'), b: srgb('#506a37'), s: [1, 0, 0, 0] };
PAL[TMAT.rock] = { a: srgb('#8d887e'), b: srgb('#6d685f'), s: [0, 1, 0, 0] };
PAL[TMAT.mud] = { a: srgb('#5e4c39'), b: srgb('#4c3f30'), s: [0, 0, 0.2, 0.8] };
PAL[TMAT.road] = { a: srgb('#5b5c5f'), b: srgb('#505154'), s: [0, 0, 1, 0] };
PAL[TMAT.pad] = { a: srgb('#9a978f'), b: srgb('#8d8a83'), s: [0, 0, 0, 0] }; // paving (procedural slabs)
PAL[TMAT.basalt] = { a: srgb('#4a4643'), b: srgb('#34312f'), s: [0, 1, 0, 0] };
PAL[TMAT.lava] = { a: srgb('#2c2422'), b: srgb('#3b2a22'), s: [0, 1, 0, 0] };
PAL[TMAT.forest] = { a: srgb('#4a5e2e'), b: srgb('#3a4b26'), s: [0.35, 0, 0, 0.65] };
PAL[TMAT.field] = { a: srgb('#82653f'), b: srgb('#6e5337'), s: [0, 0, 0, 1] };
PAL[TMAT.crop] = { a: srgb('#bea957'), b: srgb('#a69048'), s: [1, 0, 0, 0] };
PAL[TMAT.ballast] = { a: srgb('#746c62'), b: srgb('#655f57'), s: [0, 1, 0.5, 0] };
PAL[TMAT.dirt] = { a: srgb('#8e7657'), b: srgb('#7a634a'), s: [0, 0, 0.4, 0.6] };
const ROCK = PAL[TMAT.rock]!;
const DRY = srgb('#8c8b57');
const WARM = srgb('#8a9142'), COOL = srgb('#3f6236');
/** Materials that turn to rock on steep slopes. */
const NATURAL = new Set<number>([TMAT.sand, TMAT.grass, TMAT.mud, TMAT.forest, TMAT.field, TMAT.crop, TMAT.dirt]);

// value noise (deterministic, cheap)
function hash2(x: number, z: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  let tx = x - xi, tz = z - zi;
  tx = tx * tx * (3 - 2 * tx);
  tz = tz * tz * (3 - 2 * tz);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

interface TChunk {
  i0: number;
  j0: number;
  ci: number;
  cj: number;
  min: Vector3;
  max: Vector3;
  lods: (Mesh | null | false)[];
  shown: number;
}

interface Acc {
  pos: number[];
  nrm: number[];
  uv: number[];
  idx: number[];
}

/** The source colours are pastel: leaves go deeper and vary in hue, bark and stone darker. `v`: 0..1 per plant. */
export function vegTint(mat: string, v: number): [number, number, number, number] {
  const leafy = mat === 'leaf', k = leafy ? 0.5 + v * 0.28 : mat === 'wood' ? 0.55 + v * 0.2 : 0.75 + v * 0.2;
  return [k * (leafy ? 0.78 + (1 - v) * 0.22 : 1), k, k * (leafy ? 0.62 + v * 0.12 : mat === 'wood' ? 0.9 : 1), 1];
}

/** Every plant has a shade of its own, always the same. */
const tintAt = (p: PropPlacement): number => hash2(Math.round(p.pos.x * 3), Math.round(p.pos.z * 3));
/** Writes where a plant stands into a list of matrices. */
function stand(p: PropPlacement, to: Float32Array, at: number): void {
  const k = p.scale ?? 1, c = Math.cos(p.rotY) * k, s = Math.sin(p.rotY) * k;
  to.set([c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, p.pos.x, p.pos.y, p.pos.z, 1], at);
}

export class TerrainRenderer {
  readonly root = new TransformNode('terrain');
  readonly t: Heightfield;
  /** Water surfaces of the lake, the river and the pools (the material comes from Atmosphere). */
  readonly water: Mesh[] = [];
  /** Water depth under every sample (R, 0..1 = 0..16 m) for shallows and shore foam. */
  depthTex: RawTexture | null = null;
  /** World rectangle the depth texture covers: x, z of its corner, size x, size z. */
  readonly depthRect: Vector4;
  private chunks: TChunk[] = [];
  private mat: PBRMaterial;
  private plugin: TerrainSplatPlugin;
  private veg: { mesh: Mesh; cx: number; cz: number; far: number }[] = [];
  private fx: { update(dt: number, cam: Vector3): void }[] = [];
  private owned: { dispose(): void }[] = [];
  private lastCam = new Vector3(1e9, 0, 1e9);
  private time = 0;
  private r0: number;
  private r1: number;
  private vegDist: number;
  /** Corners of the coarse ground, of roads and of still water. */
  private pages: Pages[] = [];
  /** Where the plants stand and their colours. */
  private pool: Pool;

  constructor(
    private scene: Scene,
    private map: MapDef,
    private mats: MaterialLibrary,
    private tpl: Templates,
    private q: QualityProfile,
  ) {
    this.t = map.terrain!;
    this.pool = new Pool(scene);
    const T = this.t;
    const mobile = q.family === 'mobile';
    this.r0 = mobile ? 190 : q.viewDistance >= 420 ? 330 : 260;
    this.r1 = Math.max(mobile ? 640 : 760, q.viewDistance * 2);
    this.vegDist = mobile ? 300 : Math.min(720, Math.max(380, q.viewDistance * 1.3));
    this.depthRect = new Vector4(T.x0 - T.cell / 2, T.z0 - T.cell / 2, T.nx * T.cell, T.nz * T.cell);

    const m = new PBRMaterial('terrainMat', scene);
    m.albedoColor = new Color3(1, 1, 1);
    m.metallic = 0;
    m.roughness = 0.94;
    m.usePhysicalLightFalloff = false;
    limitLights(m, 2);
    const tex = mats.terrain;
    if (tex?.detail && q.detailMaps) {
      const d = tex.detail.clone();
      d.uScale = d.vScale = 1 / 1.2;
      m.detailMap.texture = d;
      m.detailMap.isEnabled = true;
      m.detailMap.diffuseBlendLevel = 0.3;
      m.detailMap.roughnessBlendLevel = 0.2;
      m.detailMap.bumpLevel = 0.9;
      this.owned.push(d);
    }
    this.plugin = new TerrainSplatPlugin(m);
    if (tex && tex.layers.length === 4) this.plugin.layers = tex.layers;
    worldPlugin(m)!.ground = true;
    this.mat = m;
    this.owned.push(m);
  }

  async build(pace: Pace): Promise<void> {
    const T = this.t;
    const ncx = Math.ceil((T.nx - 1) / CH), ncz = Math.ceil((T.nz - 1) / CH);
    for (let cz = 0; cz < ncz; cz++)
      for (let cx = 0; cx < ncx; cx++) {
        const i0 = cx * CH, j0 = cz * CH;
        const ci = Math.min(CH, T.nx - 1 - i0), cj = Math.min(CH, T.nz - 1 - j0);
        let lo = Infinity, hi = -Infinity, dry = false;
        for (let j = j0; j <= j0 + cj; j++)
          for (let i = i0; i <= i0 + ci; i++) {
            const k = j * T.nx + i, h = T.h[k]!;
            if (h < lo) lo = h;
            if (h > hi) hi = h;
            if (h > (T.w ? T.w[k]! : T.seaY) - DEEP) dry = true;
          }
        if (!dry) continue; // all deep water
        this.chunks.push({
          i0, j0, ci, cj,
          min: new Vector3(T.x0 + i0 * T.cell, lo - 30, T.z0 + j0 * T.cell),
          max: new Vector3(T.x0 + (i0 + ci) * T.cell, hi + 2, T.z0 + (j0 + cj) * T.cell),
          lods: [null, null, null],
          shown: -1,
        });
      }
    // the coarsest level everywhere up front; finer levels stream in around the camera
    const ground = this.page(GROUND);
    for (const [i, c] of this.chunks.entries()) {
      c.lods[2] = this.buildLod(c, 2, ground);
      if (pace.due) await pace.pause(0.15 + (i / this.chunks.length) * 0.1);
    }
    ground.close();
    this.buildDepth();
    this.buildWater();
    await pace.pause(0.27);
    this.buildRoads();
    await pace.pause(0.34);
    this.buildVegetation();
    this.pool.close();
    await pace.pause(0.38);
    this.buildFeatures();
  }

  private page(layout: Layout): Pages {
    const p = new Pages(this.scene, layout, false);
    this.pages.push(p);
    return p;
  }

  // ---------------------------------------------------------------- ground
  private shade(ix: number, iz: number, col: Float32Array, spl: Float32Array, k: number): void {
    const T = this.t, c = T.cell;
    const i = iz * T.nx + ix;
    const h = T.h[i]!;
    const mat = T.m[i]!;
    const w = T.w ? T.w[i]! : T.seaY;
    const x = T.x0 + ix * c, z = T.z0 + iz * c;
    const hl = T.sample(ix - 1, iz), hr = T.sample(ix + 1, iz), hd = T.sample(ix, iz - 1), hu = T.sample(ix, iz + 1);
    const gx = (hr - hl) / (2 * c), gz = (hu - hd) / (2 * c);
    const slope = Math.sqrt(gx * gx + gz * gz);
    const lap = (hl + hr + hd + hu) / 4 - h;
    const p = PAL[mat] ?? PAL[TMAT.grass]!;
    const n = vnoise(x * 0.012 + 3.1, z * 0.012 - 7.7) * 0.7 + vnoise(x * 0.05, z * 0.05) * 0.3;
    let r = p.a[0] + (p.b[0] - p.a[0]) * n, g = p.a[1] + (p.b[1] - p.a[1]) * n, b = p.a[2] + (p.b[2] - p.a[2]) * n;
    let s0 = p.s[0], s1 = p.s[1], s2 = p.s[2], s3 = p.s[3];
    if (NATURAL.has(mat)) {
      const kr = smooth(0.72, 1.25, slope);
      if (kr > 0) {
        r += (ROCK.a[0] - r) * kr;
        g += (ROCK.a[1] - g) * kr;
        b += (ROCK.a[2] - b) * kr;
        s0 *= 1 - kr;
        s2 *= 1 - kr;
        s3 *= 1 - kr;
        s1 += kr;
      }
    }
    if (mat === TMAT.grass || mat === TMAT.forest) {
      // broad patches: warm meadow against cooler, lusher hollows
      const mv = vnoise(x * 0.0026 + 11.3, z * 0.0026 - 4.1) * 0.65 + vnoise(x * 0.009 - 2.2, z * 0.009 + 5.7) * 0.35;
      const warm = smooth(0.45, 0.85, mv), cool = smooth(0.45, 0.12, mv);
      r += (WARM[0] - r) * warm * 0.55 + (COOL[0] - r) * cool * 0.5;
      g += (WARM[1] - g) * warm * 0.55 + (COOL[1] - g) * cool * 0.5;
      b += (WARM[2] - b) * warm * 0.55 + (COOL[2] - b) * cool * 0.5;
    }
    if (mat === TMAT.grass && h > 50) {
      const kd = smooth(50, 115, h) * 0.55 * (0.6 + n * 0.8);
      r += (DRY[0] - r) * kd;
      g += (DRY[1] - g) * kd;
      b += (DRY[2] - b) * kd;
    }
    if (mat === TMAT.sand && h < T.seaY + 1.2) {
      const kw = smooth(T.seaY + 1.2, T.seaY + 0.1, h) * 0.25;
      r *= 1 - kw;
      g *= 1 - kw;
      b *= 1 - kw * 0.9;
    }
    const depth = w - h;
    if (depth > 0) {
      const kd = Math.min(1, depth / 5);
      r *= 1 - 0.5 * kd;
      g *= 1 - 0.38 * kd;
      b *= 1 - 0.28 * kd;
    }
    const ao = Math.max(0.8, Math.min(1.1, 1 - lap * 0.06));
    const v = (0.93 + vnoise(x * 0.31, z * 0.31) * 0.14) * ao;
    col[k * 4] = lin(Math.min(1, r * v));
    col[k * 4 + 1] = lin(Math.min(1, g * v));
    col[k * 4 + 2] = lin(Math.min(1, b * v));
    col[k * 4 + 3] = mat === TMAT.lava ? 0 : 1;
    spl[k * 4] = s0;
    spl[k * 4 + 1] = s1;
    spl[k * 4 + 2] = s2;
    spl[k * 4 + 3] = s3;
  }

  /** `into`: shares a buffer with others (levels that stay). */
  private buildLod(c: TChunk, lod: number, into?: Pages): Mesh | false {
    const T = this.t, cell = T.cell;
    const step = LOD_STEP[lod]!, drop = LOD_DROP[lod]!;
    const nI = Math.ceil(c.ci / step), nJ = Math.ceil(c.cj / step);
    const vx = nI + 1, vz = nJ + 1;
    const grid = vx * vz;
    const skirtN = 2 * (vx + vz);
    const nv = grid + skirtN;
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const col = new Float32Array(nv * 4), spl = new Float32Array(nv * 4);
    const deep = new Uint8Array(grid);
    for (let b = 0; b < vz; b++)
      for (let a = 0; a < vx; a++) {
        const k = b * vx + a;
        const ix = c.i0 + Math.min(a * step, c.ci), iz = c.j0 + Math.min(b * step, c.cj);
        const si = iz * T.nx + ix;
        const h = T.h[si]!;
        const x = T.x0 + ix * cell, z = T.z0 + iz * cell;
        pos[k * 3] = x;
        pos[k * 3 + 1] = h - drop;
        pos[k * 3 + 2] = z;
        const hl = T.sample(ix - step, iz), hr = T.sample(ix + step, iz), hd = T.sample(ix, iz - step), hu = T.sample(ix, iz + step);
        const nx = (hl - hr) / (2 * step * cell), nz = (hd - hu) / (2 * step * cell);
        const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        nrm[k * 3] = nx * inv;
        nrm[k * 3 + 1] = inv;
        nrm[k * 3 + 2] = nz * inv;
        uv[k * 2] = x;
        uv[k * 2 + 1] = z;
        this.shade(ix, iz, col, spl, k);
        deep[k] = h < (T.w ? T.w[si]! : T.seaY) - DEEP ? 1 : 0;
      }
    const idx: number[] = [];
    for (let b = 0; b < nJ; b++)
      for (let a = 0; a < nI; a++) {
        const v00 = b * vx + a, v10 = v00 + 1, v01 = v00 + vx, v11 = v01 + 1;
        if (deep[v00] && deep[v10] && deep[v01] && deep[v11]) continue;
        idx.push(v00, v11, v01, v00, v10, v11);
      }
    if (!idx.length) return false;
    // skirts hang under every edge and hide the cracks between neighbours at other levels
    const depth = step * cell * 1.5 + 1;
    let sk = grid;
    const edge = (list: number[]) => {
      const first = sk;
      for (const g of list) {
        pos[sk * 3] = pos[g * 3]!;
        pos[sk * 3 + 1] = pos[g * 3 + 1]! - depth;
        pos[sk * 3 + 2] = pos[g * 3 + 2]!;
        for (let q = 0; q < 3; q++) nrm[sk * 3 + q] = nrm[g * 3 + q]!;
        for (let q = 0; q < 2; q++) uv[sk * 2 + q] = uv[g * 2 + q]!;
        for (let q = 0; q < 4; q++) {
          col[sk * 4 + q] = col[g * 4 + q]!;
          spl[sk * 4 + q] = spl[g * 4 + q]!;
        }
        sk++;
      }
      for (let e = 0; e < list.length - 1; e++) {
        const a = list[e]!, b = list[e + 1]!;
        if (deep[a] && deep[b]) continue;
        const sa = first + e, sb = first + e + 1;
        idx.push(a, b, sb, a, sb, sa, a, sb, b, a, sa, sb); // both windings
      }
    };
    const row = (b: number) => Array.from({ length: vx }, (_, a) => b * vx + a);
    const colm = (a: number) => Array.from({ length: vz }, (_, b) => b * vx + a);
    edge(row(0));
    edge(row(vz - 1));
    edge(colm(0));
    edge(colm(vx - 1));
    const mesh = mapMesh(`terrain_${c.i0}_${c.j0}_${lod}`, this.scene);
    const data = weave(GROUND, nv, { position: pos, normal: nrm, uv, color: col, splat: spl }), [min, max] = boundsOf(pos, nv);
    if (into) into.put(mesh, data, nv, min, max, idx);
    else dress(mesh, GROUND, data, nv, min, max, idx);
    mesh.hasVertexAlpha = false;
    mesh.material = this.mat;
    mesh.parent = this.root;
    mesh.isPickable = false;
    mesh.receiveShadows = !!this.q.shadows;
    mesh.freezeWorldMatrix();
    mesh.setEnabled(false);
    return mesh;
  }

  // ---------------------------------------------------------------- water
  private buildDepth(): void {
    const T = this.t;
    const data = new Uint8Array(T.nx * T.nz);
    for (let i = 0; i < data.length; i++) {
      const w = T.w ? T.w[i]! : T.seaY;
      data[i] = Math.max(0, Math.min(255, Math.round(((w - T.h[i]!) / 16) * 255)));
    }
    const t = RawTexture.CreateLuminanceTexture(data, T.nx, T.nz, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    t.name = 'waterDepth';
    this.depthTex = t;
    this.owned.push(t);
  }

  /** Lake, river and pool surfaces, one mesh per chunk that has any. */
  private buildWater(): void {
    const T = this.t;
    if (!T.w) return;
    const pages = this.page(WATER);
    const ncx = Math.ceil((T.nx - 1) / CH), ncz = Math.ceil((T.nz - 1) / CH);
    for (let cz = 0; cz < ncz; cz++)
      for (let cx = 0; cx < ncx; cx++) {
        const pos: number[] = [], idx: number[] = [];
        const vid = new Map<number, number>();
        const v = (i: number, j: number) => {
          const k = j * T.nx + i;
          let id = vid.get(k);
          if (id === undefined) {
            id = pos.length / 3;
            pos.push(T.x0 + i * T.cell, T.w![k]!, T.z0 + j * T.cell);
            vid.set(k, id);
          }
          return id;
        };
        const i1 = Math.min(T.nx - 1, (cx + 1) * CH), j1 = Math.min(T.nz - 1, (cz + 1) * CH);
        for (let j = cz * CH; j < j1; j++)
          for (let i = cx * CH; i < i1; i++) {
            const k = j * T.nx + i;
            const ks = [k, k + 1, k + T.nx, k + T.nx + 1];
            let wet = false, inland = false;
            for (const q of ks) {
              if (T.w[q]! > T.h[q]! + 0.02) wet = true;
              if (T.w[q]! > T.seaY + 0.05) inland = true;
            }
            if (!wet || !inland) continue;
            const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1);
            idx.push(a, d, c, a, b, d);
          }
        if (!idx.length) continue;
        const m = mapMesh(`inlandWater_${cx}_${cz}`, this.scene), n = pos.length / 3, nrm: number[] = [];
        VertexData.ComputeNormals(pos, idx, nrm);
        pages.put(m, weave(WATER, n, { position: pos, normal: nrm }), n, ...boundsOf(pos, n), idx);
        m.parent = this.root;
        m.isPickable = false;
        m.freezeWorldMatrix();
        this.water.push(m);
      }
    pages.close();
  }

  // ---------------------------------------------------------------- roads and rail
  private buildRoads(): void {
    const T = this.t;
    const accs = new Map<string, Acc>();
    const acc = (mat: string, x: number, z: number): Acc => {
      const key = `${mat}|${Math.floor(x / 512)}|${Math.floor(z / 512)}`;
      let a = accs.get(key);
      if (!a) accs.set(key, (a = { pos: [], nrm: [], uv: [], idx: [] }));
      return a;
    };
    const metres = (vis: string) => this.mats.metres(vis);
    /** Vertex pairs of a strip are carried into the next tile's mesh so the strip has no gap. */
    type Pair = { acc: Acc; l: number; r: number; v: number[] };
    const emit = (ac: Acc, v: number[]): number => {
      const base = ac.pos.length / 3;
      ac.pos.push(v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!);
      ac.nrm.push(v[6]!, v[7]!, v[8]!, v[9]!, v[10]!, v[11]!);
      ac.uv.push(v[12]!, v[13]!, v[14]!, v[15]!);
      return base;
    };
    const link = (prev: Pair | null, ac: Acc, v: number[], both: boolean): Pair => {
      if (prev && prev.acc !== ac) {
        const b = emit(ac, prev.v);
        prev = { acc: ac, l: b, r: b + 1, v: prev.v };
      }
      const base = emit(ac, v);
      if (prev) {
        ac.idx.push(prev.l, base + 1, prev.r, prev.l, base, base + 1);
        if (both) ac.idx.push(prev.l, prev.r, base + 1, prev.l, base + 1, base);
      }
      return { acc: ac, l: base, r: base + 1, v };
    };
    /** A strip from `a` to `b` (offsets across the line, metres), lifted `lift` above the ground. */
    const strip = (samples: Sample[], mat: string, vis: string | null, a: number, b: number, lift: number, turned = false) => {
      const mU = vis ? metres(vis) : 1;
      let prev: Pair | null = null;
      for (const sm of samples) {
        if (!sm.ok) {
          prev = null;
          continue;
        }
        const xa = sm.x + sm.nx * a * sm.miter, za = sm.z + sm.nz * a * sm.miter;
        const xb = sm.x + sm.nx * b * sm.miter, zb = sm.z + sm.nz * b * sm.miter;
        const v = [xa, T.heightAt(xa, za) + lift, za, xb, T.heightAt(xb, zb) + lift, zb, 0, 1, 0, 0, 1, 0, ...(turned ? [sm.s / mU, a / mU, sm.s / mU, b / mU] : [a / mU, sm.s / mU, b / mU, sm.s / mU])];
        prev = link(prev, acc(mat, sm.x, sm.z), v, false);
      }
    };
    /** Goes along a line whose surface is `hw` wide to each side; null where it does not lie on the ground. */
    const along = (samples: Sample[], hw: number) => {
      let i = 0;
      const mid = (p: Sample) => (T.heightAt(p.x + p.nx * hw, p.z + p.nz * hw) + T.heightAt(p.x - p.nx * hw, p.z - p.nz * hw)) / 2;
      return (s: number): { x: number; y: number; z: number; nx: number; nz: number } | null => {
        while (i < samples.length - 2 && samples[i + 1]!.s < s) i++;
        const a = samples[i], b = samples[i + 1];
        if (!a?.ok || !b?.ok || s > b.s + 1e-4) return null;
        const t = (s - a.s) / Math.max(1e-6, b.s - a.s), nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, l = Math.hypot(nx, nz) || 1;
        return { x: a.x + (b.x - a.x) * t, y: mid(a) * (1 - t) + mid(b) * t, z: a.z + (b.z - a.z) * t, nx: nx / l, nz: nz / l };
      };
    };
    /** Broken centre line: strokes of three metres, six metres between them. */
    const dashes = (samples: Sample[], hw: number, lift: number) => {
      const at = along(samples, hw), end = samples[samples.length - 1]?.s ?? 0;
      for (let s = 3; s + 3 < end; s += 9) {
        let prev: Pair | null = null;
        const first = at(s);
        if (!first) continue;
        const ac = acc('paint', first.x, first.z);
        for (const q of [first, at(s + 1.5), at(s + 3)]) {
          if (!q) break;
          prev = link(prev, ac, [q.x - q.nx * 0.08, q.y + lift, q.z - q.nz * 0.08, q.x + q.nx * 0.08, q.y + lift, q.z + q.nz * 0.08, 0, 1, 0, 0, 1, 0, 0, 0, 1, 1], false);
        }
      }
    };
    const timbers: number[] = [];
    /** A rail: top and both sides of a thin bar along the line. */
    const bar = (samples: Sample[], off: number, w: number, hgt: number, lift: number) => {
      const faces: [number, number, number][] = [[off - w / 2, off + w / 2, 0], [off - w / 2, off - w / 2, -1], [off + w / 2, off + w / 2, 1]];
      for (const [a, b, side] of faces) {
        let prev: Pair | null = null;
        for (const sm of samples) {
          if (!sm.ok) {
            prev = null;
            continue;
          }
          const xa = sm.x + sm.nx * a, za = sm.z + sm.nz * a, xb = sm.x + sm.nx * b, zb = sm.z + sm.nz * b;
          const y = T.heightAt(sm.x, sm.z) + lift;
          const v = side === 0
            ? [xa, y + hgt, za, xb, y + hgt, zb, 0, 1, 0, 0, 1, 0, 0, sm.s, 1, sm.s]
            : [xa, y, za, xb, y + hgt, zb, sm.nx * side, 0, sm.nz * side, sm.nx * side, 0, sm.nz * side, 0, sm.s, 1, sm.s];
          prev = link(prev, acc(side ? 'railside' : 'rail', sm.x, sm.z), v, true);
        }
      }
    };
    for (const l of this.map.lines ?? []) {
      if (l.kind === 'river' || !l.prof) continue;
      const hw = (typeof l.width === 'number' ? l.width : 8) / 2;
      const sm = this.samplesOf(l);
      if (l.kind === 'rail') {
        strip(sm, 'ballast', 'ballast', -2.3, 2.3, 0.05);
        strip(sm, 'sleeper', 'sleeper', -SLEEPER.long / 2, SLEEPER.long / 2, 0.06, true);
        const at = along(sm, SLEEPER.long / 2), end = sm[sm.length - 1]?.s ?? 0;
        for (let s = SLEEPER.gap; s < end; s += SLEEPER.gap) {
          const q = at(s);
          if (q) timbers.push(q.x, q.y, q.z, q.nx, q.nz);
        }
        bar(sm, -0.72, 0.08, 0.15, 0.1);
        bar(sm, 0.72, 0.08, 0.15, 0.1);
      } else if (l.kind === 'dirt') {
        strip(sm, 'gravel', 'gravel', -hw + 0.6, hw - 0.6, 0.05);
      } else {
        strip(sm, 'asphalt', 'asphalt', -hw + 0.15, hw - 0.15, 0.06);
        dashes(sm, hw - 0.15, 0.075);
        if (l.kind === 'highway')
          for (const s of [-1, 1]) strip(sm, 'paint', null, s * (hw - 0.75) - 0.08, s * (hw - 0.75) + 0.08, 0.075);
      }
    }
    const matFor = new Map<string, Material>();
    const get = (k: string): Material => {
      let m = matFor.get(k);
      if (m) return m;
      if (k === 'paint') {
        const p = new PBRMaterial('roadPaint', this.scene);
        p.albedoColor = new Color3(0.72, 0.72, 0.68);
        p.metallic = 0;
        p.roughness = 0.75;
        p.usePhysicalLightFalloff = false;
        layOver(p, 14, 1);
        m = p;
      } else if (k === 'railside') {
        // only the running surface is kept bright by the wheels
        const p = new PBRMaterial('railSide', this.scene);
        p.albedoColor = new Color3(0.15, 0.092, 0.058);
        p.metallic = 0;
        p.roughness = 0.9;
        p.usePhysicalLightFalloff = false;
        m = p;
      } else {
        const src = this.mats.get(k === 'rail' ? 'steel_dark' : k === 'timber' ? 'sleeper' : k);
        const c = copyMaterial(src, `road_${k}`);
        if (k !== 'rail' && k !== 'timber') layOver(c, k === 'sleeper' ? 9 : 5, k === 'sleeper' ? 0.8 : 0.6);
        if (k === 'sleeper' && c instanceof PBRMaterial) this.owned.push(stripMaterial(this.scene, c, metres('sleeper'), this.q.aniso));
        m = c;
      }
      worldPlugin(m)!.ground = true;
      this.owned.push(m);
      matFor.set(k, m);
      return m;
    };
    const pages = this.page(ROAD);
    for (const [key, a] of accs) {
      if (!a.idx.length) continue;
      const mesh = mapMesh('road_' + key, this.scene), n = a.pos.length / 3;
      pages.put(mesh, weave(ROAD, n, { position: a.pos, normal: a.nrm, uv: a.uv }), n, ...boundsOf(a.pos, n), a.idx);
      mesh.material = get(key.split('|')[0]!);
      mesh.parent = this.root;
      mesh.isPickable = false;
      mesh.receiveShadows = !!this.q.shadows;
      if (key.startsWith('sleeper')) mesh.alphaIndex = 1;
      mesh.freezeWorldMatrix();
    }
    pages.close();
    if (timbers.length) {
      const s = new Sleepers(this.scene, get('timber'), metres('sleeper'), new Float32Array(timbers), this.q.family === 'mobile' ? 32 : 60, this.root, !!this.q.shadows);
      this.fx.push(s);
      this.owned.push(s);
    }
  }

  /** Points every 4 m along a road with direction, miter and whether it lies on the ground. */
  private samplesOf(l: MapLine): Sample[] {
    const T = this.t;
    const pts = l.pts;
    const out: Sample[] = [];
    const step = l.step ?? 8;
    const prof = l.prof!;
    let s0 = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-3) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k <= n; k++) {
        if (k === 0 && i > 0) continue; // shared with the previous segment's end
        const t = k / n;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        let tx = dx, tz = dz, miter = 1;
        if (k === 0 && i === 0) {
          // first point
        } else if (k === n && i < pts.length - 2) {
          const [cx, cz] = pts[i + 2]!;
          const l2 = Math.hypot(cx - bx, cz - bz) || 1;
          const ex = (cx - bx) / l2, ez = (cz - bz) / l2;
          tx = dx + ex;
          tz = dz + ez;
          const tl = Math.hypot(tx, tz) || 1;
          tx /= tl;
          tz /= tl;
          miter = Math.min(1.6, 1 / Math.max(0.3, tx * dx + tz * dz));
        }
        const s = s0 + len * t;
        const f = s / step;
        const pk = Math.max(0, Math.min(prof.length - 2, Math.floor(f)));
        const py = prof[pk]! + (prof[pk + 1]! - prof[pk]!) * Math.max(0, Math.min(1, f - pk));
        const g = T.heightAt(x, z);
        const ok = Math.abs(py - g) < 0.6 && T.waterAt(x, z) < g - 0.2;
        out.push({ x, z, s, nx: -tz, nz: tx, miter, ok });
      }
      s0 += len;
    }
    return out;
  }

  // ---------------------------------------------------------------- vegetation
  private buildVegetation(): void {
    const buckets = new Map<string, { type: string; bx: number; bz: number; of: number[] }>();
    for (const [n, p] of (this.map.props as PropPlacement[]).entries()) {
      if (!VEGETATION.has(p.type) || !this.tpl.props.get(p.type)) continue;
      const bx = Math.floor(p.pos.x / VEG_BUCKET), bz = Math.floor(p.pos.z / VEG_BUCKET), key = `${p.type}|${bx}|${bz}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { type: p.type, bx, bz, of: [] }));
      b.of.push(n);
    }
    for (const b of buckets.values()) {
      const n = b.of.length, mats = new Float32Array(n * 16), tints = b.of.map((i) => tintAt(this.map.props[i]!)), tree = b.type.startsWith('tree');
      b.of.forEach((p, i) => stand(this.map.props[p]!, mats, i * 16));
      const places = this.pool.add(mats);
      if (tree) b.of.forEach((p, at) => this.trees.set(p, { type: b.type, tint: tints[at]!, places, at }));
      const min = new Vector3(), max = new Vector3();
      for (const part of this.tpl.props.get(b.type)!) {
        const box = part.mesh.getBoundingInfo(), r = Math.hypot(Math.max(-box.minimum.x, box.maximum.x), Math.max(-box.minimum.z, box.maximum.z));
        min.setAll(1e9);
        max.setAll(-1e9);
        for (const i of b.of) {
          const { pos: p, scale: k = 1 } = this.map.props[i]!;
          min.minimizeInPlaceFromFloats(p.x - r * k, p.y + box.minimum.y * k, p.z - r * k);
          max.maximizeInPlaceFromFloats(p.x + r * k, p.y + box.maximum.y * k, p.z + r * k);
        }
        const mesh = crowd(`${b.type}_${b.bx}_${b.bz}`, part.mesh, n, [[places, PLACES], [this.pool.add(weave(TINT, n, { instanceColor: tints.flatMap((v) => vegTint(part.mat, v)) })), TINT]], min, max);
        mesh.material = part.mesh.material;
        setSway(mesh, swayFor(b.type, part.mat));
        mesh.parent = this.root;
        mesh.receiveShadows = !!this.q.shadows;
        mesh.setEnabled(false);
        this.veg.push({ mesh, cx: (b.bx + 0.5) * VEG_BUCKET, cz: (b.bz + 0.5) * VEG_BUCKET, far: tree ? this.vegDist : this.vegDist * 0.6 });
      }
    }
  }

  /** Every tree by its index in MapDef.props. */
  readonly trees = new Map<number, { type: string; tint: number; places: Slot; at: number }>();

  /** Takes a tree out of the wood, or puts it back. */
  showTree(n: number, on: boolean): void {
    const t = this.trees.get(n), m = new Float32Array(16);
    if (!t) return;
    if (on) stand(this.map.props[n]!, m, 0);
    this.pool.write(t.places, t.at * 64, m);
  }

  // ---------------------------------------------------------------- effects
  private buildFeatures(): void {
    for (const f of this.map.features ?? []) {
      if (f.kind === 'waterfall') this.waterfall(f);
      else if (f.kind === 'spray') this.spray(f);
      else if (f.kind === 'lava') this.lavaPool(f);
      else if (f.kind === 'smoke') this.smoke(f);
      else if (f.kind === 'beacon') this.beacon(f);
    }
  }

  private streakTexture(name: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): DynamicTexture {
    const dt = new DynamicTexture(name, { width: w, height: h }, this.scene, true);
    const ctx = dt.getContext() as CanvasRenderingContext2D;
    draw(ctx);
    dt.hasAlpha = true;
    dt.update();
    dt.wrapU = dt.wrapV = Texture.WRAP_ADDRESSMODE;
    this.owned.push(dt);
    return dt;
  }

  private waterfall(f: MapFeature): void {
    const h = f.height ?? 20;
    const tex = this.streakTexture('fallTex', 128, 256, (c) => {
      c.clearRect(0, 0, 128, 256);
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * 128, y = Math.random() * 256, len = 30 + Math.random() * 90;
        const g = c.createLinearGradient(x, y, x, y + len);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(240,248,255,${0.35 + Math.random() * 0.45})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(x, y, 1 + Math.random() * 3, len);
        c.fillRect(x, y - 256, 1 + Math.random() * 3, len);
      }
    });
    const mat = new StandardMaterial('fallMat', this.scene);
    mat.diffuseColor = new Color3(0.75, 0.82, 0.86);
    mat.emissiveColor = new Color3(0.35, 0.4, 0.44);
    mat.opacityTexture = tex;
    mat.diffuseTexture = tex;
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    this.owned.push(mat);
    const plane = MeshBuilder.CreatePlane('waterfall', { width: f.size, height: h }, this.scene);
    plane.position.set(f.pos.x, f.pos.y - h / 2, f.pos.z - 0.6);
    plane.material = mat;
    plane.parent = this.root;
    plane.isPickable = false;
    tex.vScale = h / 18;
    tex.uScale = f.size / 9;
    this.fx.push({ update: (dt) => (tex.vOffset += dt * 0.9) });
  }

  private puff(): DynamicTexture {
    return this.streakTexture('puffTex', 64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    });
  }

  private spray(f: MapFeature): void {
    const ps = new ParticleSystem('spray', Math.round(60 * Math.min(1, this.q.particles / 8)), this.scene);
    ps.particleTexture = this.puff();
    ps.emitter = new Vector3(f.pos.x, f.pos.y, f.pos.z);
    ps.minEmitBox = new Vector3(-f.size / 2, 0, -2);
    ps.maxEmitBox = new Vector3(f.size / 2, 1, 2);
    ps.color1 = new Color4(0.9, 0.95, 1, 0.35);
    ps.color2 = new Color4(0.85, 0.9, 0.95, 0.2);
    ps.colorDead = new Color4(1, 1, 1, 0);
    ps.minSize = 3;
    ps.maxSize = 7;
    ps.minLifeTime = 1.5;
    ps.maxLifeTime = 3;
    ps.emitRate = 24;
    ps.direction1 = new Vector3(-1, 1.5, -2);
    ps.direction2 = new Vector3(1, 3, -0.5);
    ps.minEmitPower = 1;
    ps.maxEmitPower = 2;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    this.owned.push(ps);
  }

  private smoke(f: MapFeature): void {
    const ps = new ParticleSystem('volcanoSmoke', Math.round(70 * Math.min(1, this.q.particles / 8)), this.scene);
    ps.particleTexture = this.puff();
    ps.emitter = new Vector3(f.pos.x, f.pos.y, f.pos.z);
    ps.minEmitBox = new Vector3(-f.size * 0.4, 0, -f.size * 0.4);
    ps.maxEmitBox = new Vector3(f.size * 0.4, 6, f.size * 0.4);
    ps.color1 = new Color4(0.55, 0.53, 0.52, 0.5);
    ps.color2 = new Color4(0.42, 0.4, 0.4, 0.4);
    ps.colorDead = new Color4(0.6, 0.6, 0.62, 0);
    ps.minSize = f.size * 0.5;
    ps.maxSize = f.size * 1.1;
    ps.minLifeTime = 14;
    ps.maxLifeTime = 24;
    ps.emitRate = 3.5;
    ps.direction1 = new Vector3(0.4, 5, -0.2);
    ps.direction2 = new Vector3(1.6, 8, 0.6);
    ps.minEmitPower = 1;
    ps.maxEmitPower = 1.4;
    ps.addSizeGradient(0, f.size * 0.4);
    ps.addSizeGradient(1, f.size * 1.8);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.preWarmCycles = 200;
    ps.preWarmStepOffset = 10;
    ps.start();
    this.owned.push(ps);
  }

  private lavaPool(f: MapFeature): void {
    const tex = this.streakTexture('lavaTex', 256, 256, (c) => {
      c.fillStyle = '#ff5a10';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 70; i++) {
        c.fillStyle = `rgba(${40 + Math.random() * 30},${18 + Math.random() * 10},12,${0.5 + Math.random() * 0.4})`;
        c.beginPath();
        c.ellipse(Math.random() * 256, Math.random() * 256, 8 + Math.random() * 30, 5 + Math.random() * 18, Math.random() * 3, 0, Math.PI * 2);
        c.fill();
      }
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(255,${180 + Math.random() * 60},80,${0.3 + Math.random() * 0.4})`;
        c.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 2 + Math.random() * 6);
      }
    });
    const mat = new StandardMaterial('lavaMat', this.scene);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(1.6, 1.1, 0.9);
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    this.owned.push(mat);
    const disc = MeshBuilder.CreateDisc('lava', { radius: f.size, tessellation: 48 }, this.scene);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(f.pos.x, f.pos.y, f.pos.z);
    disc.material = mat;
    disc.parent = this.root;
    disc.isPickable = false;
    tex.uScale = tex.vScale = f.size / 24;
    let t = Math.random() * 10;
    this.fx.push({
      update: (dt) => {
        t += dt;
        tex.uOffset = Math.sin(t * 0.05) * 0.2;
        tex.vOffset += dt * 0.004;
        const k = 1 + Math.sin(t * 1.7) * 0.08 + Math.sin(t * 4.3) * 0.04;
        mat.emissiveColor.set(1.6 * k, 1.1 * k, 0.9 * k);
      },
    });
  }

  private beacon(f: MapFeature): void {
    const mat = new StandardMaterial('beaconMat', this.scene);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    mat.emissiveColor = new Color3(1, 0.1, 0.05);
    this.owned.push(mat);
    const s = MeshBuilder.CreateSphere('beacon', { diameter: 0.6 * f.size + 0.4, segments: 8 }, this.scene);
    s.position.set(f.pos.x, f.pos.y, f.pos.z);
    s.material = mat;
    s.parent = this.root;
    s.isPickable = false;
    let t = hash2(Math.round(f.pos.x), Math.round(f.pos.z)) * 2;
    this.fx.push({
      update: (dt) => {
        t += dt;
        const on = t % 1.6 < 0.5;
        mat.emissiveColor.set(on ? 2.2 : 0.15, on ? 0.25 : 0.02, on ? 0.12 : 0.01);
      },
    });
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, cam: Vector3): void {
    this.time += dt;
    this.plugin.time = this.time;
    for (const f of this.fx) f.update(dt, cam);
    const moved = Math.abs(cam.x - this.lastCam.x) + Math.abs(cam.z - this.lastCam.z) + Math.abs(cam.y - this.lastCam.y) * 0.3;
    if (moved < 3 && this.pending === 0) return;
    if (moved >= 3) this.lastCam.copyFrom(cam);
    // a jump (spawn, respawn, map screen) builds the ground around the camera in one go
    this.refresh(cam, moved > 150 ? 12 : 1);
  }

  /** Levels still to build after the last refresh (the frame budget ran out). */
  private pending = 0;

  /** Picks each chunk's level, building the nearest missing ones first, at most `budget`. */
  refresh(cam: Vector3, budget: number): void {
    const r0 = this.r0, r1 = this.r1;
    const want: { c: TChunk; lvl: number; d: number }[] = [];
    for (const c of this.chunks) {
      const dx = Math.max(c.min.x - cam.x, 0, cam.x - c.max.x), dz = Math.max(c.min.z - cam.z, 0, cam.z - c.max.z);
      const dy = Math.max(0, cam.y - c.max.y) * 0.5;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      // hysteresis: keep a finer level a little beyond its radius
      let lvl = d < r0 ? 0 : d < r1 ? 1 : 2;
      if (c.shown === 0 && d < r0 + 30) lvl = 0;
      if (c.shown === 1 && lvl === 2 && d < r1 + 40) lvl = 1;
      want.push({ c, lvl, d });
    }
    const missing = want.filter((w) => w.lvl < 2 && w.c.lods[w.lvl] === null).sort((a, b) => a.d - b.d);
    for (const w of missing.slice(0, budget)) w.c.lods[w.lvl] = this.buildLod(w.c, w.lvl);
    this.pending = Math.max(0, missing.length - budget);
    for (const { c, lvl: wl, d } of want) {
      let lvl = wl;
      while (lvl < 2 && !c.lods[lvl]) lvl++;
      if (lvl !== c.shown) {
        for (let k = 0; k < 3; k++) {
          const mm = c.lods[k];
          if (mm) mm.setEnabled(k === lvl);
        }
        c.shown = lvl;
      }
      // free fine levels far behind
      for (const [k, keep] of [[0, r0 * 1.8], [1, r1 * 1.5]] as const) {
        const mm = c.lods[k];
        if (mm && k !== c.shown && d > keep) {
          mm.dispose();
          c.lods[k] = null;
        }
      }
    }
    for (const v of this.veg) {
      const dx = v.cx - cam.x, dz = v.cz - cam.z;
      const on = Math.sqrt(dx * dx + dz * dz) < v.far + VEG_BUCKET * 0.7;
      if (v.mesh.isEnabled() !== on) v.mesh.setEnabled(on);
    }
  }

  /** Chunks drawn right now (for tests and the debug overlay). */
  stats(): { chunks: number; lod: number[]; veg: number; vegOn: number; water: number } {
    const lod = [0, 0, 0];
    for (const c of this.chunks) if (c.shown >= 0) lod[c.shown]!++;
    return { chunks: this.chunks.length, lod, veg: this.veg.length, vegOn: this.veg.filter((v) => v.mesh.isEnabled()).length, water: this.water.length };
  }

  dispose(): void {
    this.root.dispose();
    for (const p of this.pages) p.dispose();
    this.pages.length = 0;
    this.pool.dispose();
    this.trees.clear();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.chunks.length = 0;
    this.veg.length = 0;
    this.fx.length = 0;
    this.water.length = 0;
  }
}

interface Sample {
  x: number;
  z: number;
  /** Arc length from the line's start. */
  s: number;
  /** Unit vector across the line (to its left). */
  nx: number;
  nz: number;
  miter: number;
  /** On the ground (not on a bridge deck, an overpass or over water). */
  ok: boolean;
}

