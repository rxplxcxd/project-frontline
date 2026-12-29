import { Color3, Constants, PBRMaterial, RawTexture, Texture, ToHalfFloat, TransformNode, Vector4, type Scene } from '../babylon';
import { TMAT, turnOf, type Heightfield, type Machines, type MapDef, type TideDef, type TidePhase } from '@frontline/game-core';
import { limitLights } from '../lightLimit';
import { mapMesh } from '../mapMesh';
import type { MaterialLibrary } from '../materials';
import type { QualityProfile } from '../quality';
import { TerrainSplatPlugin } from '../terrainSplat';
import { Layout, boundsOf, dress, weave } from './pages';
import { worldLight } from './worldLight';

/** Corners along one side of a piece of ground, less one. */
const PIECE = 48;
const FORMAT = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2], ['color', 'ushort', 4], ['splat', 'ubyte', 4]);
/** How fast wet sand dries once the sea has left it (m of beach height per second). */
const DRIES = 0.0055;

type V3 = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hex = (s: string): V3 => [1, 3, 5].map((i) => lin(parseInt(s.slice(i, i + 2), 16) / 255)) as V3;

/** Two ends of the noise, and the weights of the photographs (grass, rock, sand, soil). */
interface Soil {
  a: V3;
  b: V3;
  s: [number, number, number, number];
}
const SAND: Soil = { a: hex('#eadfc4'), b: hex('#d6c5a0'), s: [0, 0, 1, 0] };
const SOIL: Record<number, Soil> = {
  [TMAT.sand]: SAND,
  [TMAT.grass]: { a: hex('#6f8a3c'), b: hex('#4c6a2c'), s: [1, 0, 0, 0] },
  [TMAT.forest]: { a: hex('#4a4a2b'), b: hex('#33381f'), s: [0.35, 0, 0, 0.65] },
  [TMAT.mud]: { a: hex('#6a5a45'), b: hex('#4d4133'), s: [0, 0, 0.3, 0.7] },
  [TMAT.dirt]: { a: hex('#a08a66'), b: hex('#857050'), s: [0, 0, 0.5, 0.5] },
  [TMAT.basalt]: { a: hex('#b8a58c'), b: hex('#7f6a62'), s: [0, 1, 0, 0] },
  // here the layers are powder, rock, trodden snow and ice
  [TMAT.snow]: { a: hex('#f3f6f9'), b: hex('#e4eaf0'), s: [1, 0, 0, 0] },
  [TMAT.crust]: { a: hex('#e3e7ea'), b: hex('#cfd6db'), s: [0, 0, 1, 0] },
  [TMAT.ice]: { a: hex('#b4ccd5'), b: hex('#93b3c1'), s: [0, 0, 0, 1] },
  [TMAT.pad]: { a: hex('#b6b0a2'), b: hex('#a39d90'), s: [0, 0, 0.6, 0] },
};

/** Field 9 (Paper Wings): red dust in the sand, and concrete the sun has bleached. */
const DESERT: Record<number, Soil> = {
  [TMAT.sand]: { a: hex('#dcbf90'), b: hex('#c39f6b'), s: [0, 0, 1, 0] },
  [TMAT.dirt]: { a: hex('#b89463'), b: hex('#977547'), s: [0, 0, 0.6, 0.4] },
  [TMAT.pad]: { a: hex('#a79c89'), b: hex('#8c8171'), s: [0, 0, 0.6, 0] },
};

/** Snow lies on it: other photographs (materials.ts), no sea, and what is steep is a drift and no rock. */
export const snowy = (t: Heightfield): boolean => t.m.includes(TMAT.snow);

const hash = (x: number, z: number): number => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, z: number): number => {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};

/**
 * The ground of an arena that is no floor: beach, lagoon, mud (MapDef.ground), and how high the sea stands on it. The
 * light on it is that of the arena's probes and shadow maps, like on everything else; what the water does to a surface
 * (darkens what it left, tints what lies under it) is part of worldLight.ts and so the same for sand, piles and boats.
 * The water itself is drawn by atmosphere.ts, which asks here how deep it is.
 */
export class ShoreView {
  readonly root: TransformNode;
  /** Height of the ground at each place (m), and the corner and size of that picture. */
  readonly heights: RawTexture;
  readonly rect: Vector4;
  level: number;
  private wet: number;
  private readonly t: Heightfield;
  private tide: TideDef | null = null;
  private readonly mat: PBRMaterial;
  private readonly snow: boolean;
  private readonly soils: Record<number, Soil>;
  private readonly owned: { dispose(): void }[] = [];

  constructor(private readonly scene: Scene, map: MapDef, mats: MaterialLibrary, private readonly q: QualityProfile, parent: TransformNode) {
    const T = (this.t = map.ground!);
    this.snow = snowy(T);
    worldLight.dusty = map.around === 'desert';
    this.soils = worldLight.dusty ? { ...SOIL, ...DESERT } : SOIL;
    this.root = new TransformNode('shore', scene);
    this.root.parent = parent;
    this.level = this.wet = T.seaY;
    const tide = map.machines?.find((d) => d.kind === 'tide');
    if (tide?.kind === 'tide') (this.wet = tide.high), (this.tide = tide);
    const half = new Uint16Array(T.nx * T.nz);
    for (let i = 0; i < half.length; i++) half[i] = ToHalfFloat(T.h[i]!);
    this.heights = RawTexture.CreateRTexture(half, T.nx, T.nz, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT);
    this.heights.wrapU = this.heights.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.heights.name = 'shoreHeights';
    this.owned.push(this.heights);
    this.rect = new Vector4(T.x0 - T.cell / 2, T.z0 - T.cell / 2, T.nx * T.cell, T.nz * T.cell);
    worldLight.sea = this.snow ? null : [this.level, this.wet];

    const m = (this.mat = new PBRMaterial('shoreMat', scene));
    m.albedoColor = Color3.White();
    m.metallic = 0;
    m.roughness = 0.93;
    m.usePhysicalLightFalloff = false;
    limitLights(m, 2);
    const tex = mats.terrain;
    if (tex?.detail && q.detailMaps) {
      const d = tex.detail.clone();
      d.uScale = d.vScale = 1 / (this.snow ? 2.7 : 0.9);
      m.detailMap.texture = d;
      m.detailMap.isEnabled = true;
      m.detailMap.diffuseBlendLevel = this.snow ? 0.12 : 0.25;
      m.detailMap.roughnessBlendLevel = 0.2;
      m.detailMap.bumpLevel = this.snow ? 1.1 : 0.8;
      this.owned.push(d);
    }
    const splat = new TerrainSplatPlugin(m);
    if (tex && tex.layers.length === 4) splat.layers = tex.layers;
    splat.metres = [2.6, 4.2, 2.4, 2.8];
    if (this.snow) {
      splat.metres = [3.1, 4.2, 2.6, 3.4];
      splat.means = [[0.859, 0.89, 0.917], splat.means[1]!, [0.705, 0.72, 0.736], [0.392, 0.542, 0.615]];
      splat.gloss = 0.16;
    }
    this.owned.push(m);
    this.build(map);
  }

  private build(map: MapDef): void {
    const T = this.t, b = map.bounds;
    for (let j = 0; j < T.nz - 1; j += PIECE)
      for (let i = 0; i < T.nx - 1; i += PIECE) {
        const i1 = Math.min(i + PIECE, T.nx - 1), j1 = Math.min(j + PIECE, T.nz - 1), x0 = T.x0 + i * T.cell, x1 = T.x0 + i1 * T.cell, z0 = T.z0 + j * T.cell, z1 = T.z0 + j1 * T.cell;
        // beyond the fence every other corner will do; the seam lies on the coarse edge's own line
        this.piece(i, j, i1, j1, x1 < b.min.x || x0 > b.max.x || z1 < b.min.z || z0 > b.max.z ? 2 : 1);
      }
  }

  private piece(i0: number, j0: number, i1: number, j1: number, step: number): void {
    const T = this.t, c = T.cell, nx = Math.ceil((i1 - i0) / step) + 1, nz = Math.ceil((j1 - j0) / step) + 1, n = nx * nz + 2 * (nx + nz);
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 4), spl = new Float32Array(n * 4), idx: number[] = [];
    for (let q = 0; q < nz; q++)
      for (let p = 0; p < nx; p++) {
        const k = q * nx + p, i = Math.min(i1, i0 + p * step), j = Math.min(j1, j0 + q * step), x = T.x0 + i * c, z = T.z0 + j * c;
        const gx = (T.sample(i + 1, j) - T.sample(i - 1, j)) / (2 * c), gz = (T.sample(i, j + 1) - T.sample(i, j - 1)) / (2 * c), l = 1 / Math.hypot(gx, 1, gz);
        pos.set([x, T.sample(i, j), z], k * 3);
        nrm.set([-gx * l, l, -gz * l], k * 3);
        uv.set([x, z], k * 2);
        this.soil(i, j, x, z, Math.hypot(gx, gz), k, col, spl);
      }
    for (let q = 0; q < nz - 1; q++)
      for (let p = 0; p < nx - 1; p++) {
        const a = q * nx + p, e = a + nx;
        idx.push(a, e + 1, e, a, a + 1, e + 1);
      }
    // a hem under every edge closes the cracks between coarse and fine
    let at = nx * nz;
    const hem = (list: number[]) => {
      const first = at;
      for (const g of list) {
        for (const [arr, w] of [[pos, 3], [nrm, 3], [uv, 2], [col, 4], [spl, 4]] as const) arr.copyWithin(at * w, g * w, g * w + w);
        pos[at++ * 3 + 1]! -= 0.5;
      }
      for (let e = 0; e + 1 < list.length; e++) {
        const a = list[e]!, d = list[e + 1]!, s = first + e;
        idx.push(a, d, s + 1, a, s + 1, s, a, s + 1, d, a, s, s + 1);
      }
    };
    const row = (q: number) => Array.from({ length: nx }, (_, p) => q * nx + p), side = (p: number) => Array.from({ length: nz }, (_, q) => q * nx + p);
    hem(row(0));
    hem(row(nz - 1));
    hem(side(0));
    hem(side(nx - 1));
    const mesh = mapMesh(`shore_${i0}_${j0}`, this.scene), [min, max] = boundsOf(pos, n);
    dress(mesh, FORMAT, weave(FORMAT, n, { position: pos, normal: nrm, uv, color: col, splat: spl }), n, min, max, idx);
    mesh.hasVertexAlpha = false;
    mesh.material = this.mat;
    mesh.parent = this.root;
    mesh.isPickable = false;
    mesh.receiveShadows = !!this.q.shadows;
    mesh.freezeWorldMatrix();
  }

  /** Colour and photographs of the ground at one corner: neighbours of another soil run into each other. */
  private soil(i: number, j: number, x: number, z: number, slope: number, k: number, col: Float32Array, spl: Float32Array): void {
    const T = this.t, n = noise(x * 0.16 + 3.1, z * 0.16 - 7.7) * 0.6 + noise(x * 0.7, z * 0.7) * 0.4, c: V3 = [0, 0, 0], s = [0, 0, 0, 0];
    let sum = 0;
    for (let dj = -2; dj <= 2; dj++)
      for (let di = -2; di <= 2; di++) {
        const w = 1 / (1 + di * di + dj * dj), ii = Math.max(0, Math.min(T.nx - 1, i + di)), jj = Math.max(0, Math.min(T.nz - 1, j + dj)), p = this.soils[T.m[jj * T.nx + ii]!] ?? SAND;
        sum += w;
        for (let q = 0; q < 3; q++) c[q]! += w * (p.a[q]! + (p.b[q]! - p.a[q]!) * n);
        for (let q = 0; q < 4; q++) s[q]! += w * p.s[q]!;
      }
    // too steep for soil: rock
    const rock = Math.max(0, Math.min(1, (slope - (this.snow ? 1.5 : 0.9)) / 0.7)), R = SOIL[TMAT.basalt]!;
    // ripples that the sea left in the sand of the lagoon
    const h = T.sample(i, j), v = 0.95 + 0.1 * noise(x * 1.3, z * 1.3), weed = Math.max(0, noise(x * 0.09 + 40, z * 0.09) - 0.62) * 2.2 * (h < -0.7 && h > -3 ? 1 : 0);
    for (let q = 0; q < 3; q++) col[k * 4 + q] = Math.min(1, (((c[q]! / sum) * (1 - rock) + R.b[q]! * rock) * (1 - weed) + [0.07, 0.09, 0.035][q]! * weed) * v);
    col[k * 4 + 3] = 1;
    for (let q = 0; q < 4; q++) spl[k * 4 + q] = (s[q]! / sum) * (1 - rock) + (q === 1 ? rock : 0);
  }

  /** The sea of this moment. */
  update(dt: number, m: Machines | null): void {
    const t = m?.tide();
    if (t) (this.level = t.level), this.tell(t);
    if (this.snow) return;
    this.wet = Math.max(this.level, this.wet - DRIES * dt);
    worldLight.sea = [this.level, this.wet];
  }

  /** The hand of the clock on the lifeguard's tower: once round from high water to high water, and it waits while the sluice holds the sea. */
  hand: TransformNode | null = null;
  private tell(at: { phase: TidePhase; since: number }): void {
    const d = this.tide;
    if (!this.hand || !d) return;
    const len = [d.secs.high, d.secs.fall, d.secs.low, d.secs.rise], i = (['high', 'falling', 'low', 'rising'] as const).indexOf(at.phase);
    this.hand.rotation.z = ((len.slice(0, i).reduce((s, l) => s + l, 0) + Math.min(at.since, len[i]!)) / turnOf(d)) * Math.PI * 2;
  }

  dispose(): void {
    worldLight.sea = null;
    worldLight.dusty = false;
    this.root.dispose(false, false);
    for (const o of this.owned) o.dispose();
  }
}
