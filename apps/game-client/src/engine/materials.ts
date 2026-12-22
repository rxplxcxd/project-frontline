import { Color3, Constants, PBRMaterial, RawTexture, Texture, type Scene } from './babylon';
import type { QualityProfile } from './quality';
import { TexPool } from './texPool';
import type { TexSet } from './textures';

/** World-space metres covered by one texture repeat, per visual material. */
export const TEX_METRES: Record<string, number> = {
  deck: 4,
  deck_wet: 4,
  hull: 8,
  hull_red: 8,
  superstructure: 4,
  wall_inner: 4,
  floor_inner: 4,
  steel_dark: 3,
  steel_yellow: 3,
  rail: 2,
  glass: 3,
  crate: 2.4,
  hatch: 4,
  concrete: 4,
  rubber: 1,
  grate: 2,
  pipe: 2,
  ceiling: 4,
  gravel: 3,
  ballast: 2,
  sleeper: 2.6,
  asphalt: 6,
  brick: 3,
  corrugated: 2,
  wagon: 3,
  wagon_alt: 3,
  chainlink: 1,
  plaster: 2.6,
  floor_wood: 1.7,
  floor_parquet: 3,
  floor_tile: 1.9,
  floor_checker: 2.4,
  floor_white: 1.27,
  floor_lino: 2,
  floor_carpet: 0.9,
};

/** What stands in for a scanned interior surface that did not load. */
const STAND_IN: Record<string, string> = {
  plaster: 'superstructure', floor_wood: 'crate', floor_parquet: 'crate', floor_tile: 'floor_inner', floor_checker: 'floor_inner', floor_white: 'superstructure', floor_lino: 'floor_inner', floor_carpet: 'floor_inner',
};

/**
 * CC0 photo scans (Poly Haven, see content/asset-library.json) that replace the procedural painter
 * for a material when they load. `metres` is the world size of one repeat (the scan's physical size,
 * stretched a little where that hides repetition), `tint` pulls the scan towards the map palette the
 * procedural version was tuned for. Files live in public/assets/textures/<name>/ (1024 px) and
 * <name>/512/ (phones and the 512 px profiles).
 */
export const SCANNED: Record<string, { metres: number; tint: [number, number, number]; bump: number; source: string }> = {
  concrete: { metres: 3, tint: [1.02, 1.12, 1.36], bump: 1, source: 'polyhaven:concrete_floor_02' },
  brick: { metres: 1.25, tint: [1.3, 1.18, 1.12], bump: 1, source: 'polyhaven:red_brick_03' },
  corrugated: { metres: 2.7, tint: [1.45, 1.55, 1.8], bump: 1, source: 'polyhaven:corrugated_iron_02' },
  asphalt: { metres: 4, tint: [1, 1, 1.04], bump: 0.8, source: 'polyhaven:asphalt_02' },
  gravel: { metres: 2.5, tint: [0.86, 0.9, 1.02], bump: 1, source: 'polyhaven:rocks_ground_02' },
  crate: { metres: 1.8, tint: [1.3, 1.22, 1.12], bump: 1, source: 'polyhaven:weathered_brown_planks' },
  // interiors: plaster, lino and carpet are greyed so that the box tint sets their colour
  plaster: { metres: 2.6, tint: [1, 1, 1], bump: 0.5, source: 'polyhaven:painted_plaster_wall' },
  floor_wood: { metres: 1.7, tint: [1, 0.98, 0.94], bump: 0.9, source: 'polyhaven:laminate_floor_02' },
  floor_parquet: { metres: 3, tint: [1.05, 1, 0.95], bump: 0.9, source: 'polyhaven:herringbone_parquet' },
  floor_tile: { metres: 1.9, tint: [1, 1, 1], bump: 0.8, source: 'polyhaven:interior_tiles' },
  floor_checker: { metres: 2.4, tint: [1.15, 1.15, 1.15], bump: 0.6, source: 'polyhaven:floor_tiles_06' },
  floor_white: { metres: 1.27, tint: [1, 1.01, 1.04], bump: 0.7, source: 'polyhaven:long_white_tiles' },
  floor_lino: { metres: 2, tint: [1, 1, 1], bump: 0.5, source: 'polyhaven:linoleum_brown' },
  floor_carpet: { metres: 0.9, tint: [1, 1, 1], bump: 1, source: 'polyhaven:dirty_carpet' },
};

/**
 * Detail maps (Babylon layout: R albedo, G normal Y, B roughness, A normal X) built from the high
 * frequencies of a scan. They sit on top of the procedural materials so surfaces stay crisp up close,
 * where the 512/1024 px procedural texture covers 3-8 m and would otherwise smear.
 */
const DETAIL: Record<string, 'metal' | 'mineral'> = {
  deck: 'metal', deck_wet: 'metal', hull: 'metal', hull_red: 'metal', superstructure: 'metal', wall_inner: 'metal',
  floor_inner: 'metal', steel_dark: 'metal', steel_yellow: 'metal', rail: 'metal', hatch: 'metal', pipe: 'metal',
  ceiling: 'metal', wagon: 'metal', wagon_alt: 'metal', ballast: 'mineral', sleeper: 'mineral',
};
/** World metres per detail-map repeat. */
const DETAIL_METRES = 0.6;

/** Materials every map needs (fallbacks, shared props). */
const CORE_MATS = ['steel_dark', 'container_paint'];

function loadTex(scene: Scene, url: string, gamma: boolean, aniso: number): Promise<Texture> {
  return new Promise((res, rej) => {
    const t: Texture = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, () => res(t), (msg) => {
      t.dispose();
      rej(new Error(`${url}: ${msg ?? 'load failed'}`));
    });
    t.gammaSpace = gamma;
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = aniso;
  });
}

export function texFromSet(scene: Scene, set: TexSet, name: string, aniso: number): { albedo: Texture; normal: Texture; orm: Texture } {
  const mk = (data: Uint8Array, gamma: boolean, n: string) => {
    const t = RawTexture.CreateRGBATexture(data, set.size, set.size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.name = n;
    t.gammaSpace = gamma;
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = aniso;
    return t;
  };
  return { albedo: mk(set.albedo, true, name + '_a'), normal: mk(set.normal, false, name + '_n'), orm: mk(set.orm, false, name + '_orm') };
}

export function pbrFromSet(scene: Scene, set: TexSet, name: string, q: QualityProfile, opts: { alpha?: 'test' | 'blend'; bump?: number } = {}): PBRMaterial {
  const t = texFromSet(scene, set, name, q.aniso);
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = t.albedo;
  m.bumpTexture = t.normal;
  m.bumpTexture.level = opts.bump ?? 1;
  m.metallicTexture = t.orm;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  m.metallic = 1;
  m.roughness = 1;
  m.usePhysicalLightFalloff = false;
  m.maxSimultaneousLights = q.maxLights + 2;
  if (opts.alpha === 'test') {
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    m.albedoTexture.hasAlpha = true;
    m.useAlphaFromAlbedoTexture = true;
    m.alphaCutOff = 0.5;
    m.backFaceCulling = false;
  } else if (opts.alpha === 'blend') {
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    m.albedoTexture.hasAlpha = true;
    m.useAlphaFromAlbedoTexture = true;
    m.alphaMode = Constants.ALPHA_COMBINE;
    m.backFaceCulling = false;
  }
  return m;
}

export class MaterialLibrary {
  readonly mats = new Map<string, PBRMaterial>();
  containerMat!: PBRMaterial;
  wetness = 0;

  /** Per-material albedo tint (scans), multiplied with the wetness darkening. */
  private tints = new Map<string, Color3>();
  /** Materials that ended up on a scanned texture set (the rest use the procedural painter). */
  readonly scanned = new Set<string>();
  private detailTex = new Map<string, Promise<Texture | null>>();
  /** Island ground: the four photo layers of the splat material and the mineral detail map. */
  terrain: { layers: Texture[]; detail: Texture | null } | null = null;

  constructor(
    private scene: Scene,
    private q: QualityProfile,
    readonly base = './',
  ) {}

  /** World metres one texture repeat covers for a visual material (scan or procedural). */
  metres(vis: string): number {
    return (this.scanned.has(vis) ? SCANNED[vis]?.metres : undefined) ?? TEX_METRES[vis] ?? 4;
  }

  private async scan(n: string): Promise<PBRMaterial | null> {
    const spec = SCANNED[n];
    if (!spec) return null;
    const dir = `${this.base}assets/textures/${n}/${this.q.texSize >= 1024 ? '' : '512/'}`;
    const a = this.q.aniso;
    try {
      const [albedo, normal, orm] = await Promise.all([loadTex(this.scene, dir + 'albedo.jpg', true, a), loadTex(this.scene, dir + 'normal.jpg', false, a), loadTex(this.scene, dir + 'orm.jpg', false, a)]);
      const m = new PBRMaterial('m_' + n, this.scene);
      m.albedoTexture = albedo;
      m.bumpTexture = normal;
      normal.level = spec.bump;
      m.metallicTexture = orm;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = true;
      m.useAmbientOcclusionFromMetallicTextureRed = true;
      m.metallic = 1;
      m.roughness = 1;
      m.usePhysicalLightFalloff = false;
      m.maxSimultaneousLights = this.q.maxLights + 2;
      this.tints.set(n, new Color3(...spec.tint));
      this.scanned.add(n);
      return m;
    } catch (e) {
      console.warn('[materials] scan unavailable, using procedural', n, e);
      return null;
    }
  }

  private detail(kind: 'metal' | 'mineral'): Promise<Texture | null> {
    let p = this.detailTex.get(kind);
    if (!p) {
      p = loadTex(this.scene, `${this.base}assets/textures/detail_${kind}.png`, false, this.q.aniso).catch((e) => {
        console.warn('[materials] detail map unavailable', kind, e);
        return null;
      });
      this.detailTex.set(kind, p);
    }
    return p;
  }

  private async addDetail(n: string, m: PBRMaterial): Promise<void> {
    const kind = DETAIL[n];
    if (!kind || !this.q.detailMaps) return;
    const src = await this.detail(kind);
    if (!src) return;
    // clone shares the GPU texture; only the repeat differs per material
    const t = src.clone();
    t.uScale = t.vScale = this.metres(n) / DETAIL_METRES;
    m.detailMap.texture = t;
    m.detailMap.isEnabled = true;
    m.detailMap.diffuseBlendLevel = kind === 'metal' ? 0.3 : 0.4;
    m.detailMap.roughnessBlendLevel = 0.35;
    m.detailMap.bumpLevel = kind === 'metal' ? 0.6 : 0.8;
  }

  /**
   * Loads the island's ground layers (CC0 Poly Haven scans, see content/asset-library.json):
   * grass, rock, sand, forest ground. Without them the ground keeps its vertex colours.
   */
  async ensureTerrain(): Promise<void> {
    if (this.terrain) return;
    const dir = `${this.base}assets/textures/terrain/${this.q.texSize >= 1024 ? '' : '512/'}`;
    let layers: Texture[] = [];
    try {
      layers = await Promise.all(['grass', 'rock', 'sand', 'ground'].map((n) => loadTex(this.scene, `${dir}${n}.jpg`, true, Math.max(this.q.aniso, 4))));
    } catch (e) {
      console.warn('[materials] terrain layers unavailable, plain ground colours', e);
    }
    const detail = this.q.detailMaps ? await this.detail('mineral') : null;
    this.terrain = { layers, detail };
  }

  /** Paints the materials a map uses (plus the core set); later maps add theirs via ensure(). */
  async init(needed: Iterable<string>, onProgress: (f: number) => void): Promise<void> {
    await this.ensure(needed, onProgress);
    this.containerMat = this.mats.get('container_paint')!;
  }

  async ensure(needed: Iterable<string>, onProgress: (f: number) => void = () => {}): Promise<void> {
    const names = [...new Set([...CORE_MATS, ...needed])].filter((n) => n !== 'invisible' && !this.mats.has(n));
    if (!names.length) return;
    const pool = new TexPool();
    let done = 0;
    try {
      await Promise.all(
        names.map(async (n) => {
          let m = await this.scan(n);
          if (!m) {
            const set = await pool.get(STAND_IN[n] ?? n, n === 'rubber' ? Math.min(256, this.q.texSize) : this.q.texSize);
            const alpha = n === 'grate' || n === 'chainlink' ? 'test' : n === 'glass' ? 'blend' : undefined;
            m = pbrFromSet(this.scene, set, 'm_' + n, this.q, { alpha, bump: n === 'glass' ? 0.2 : 0.8 });
            if (n === 'glass') {
              m.metallic = 0.2;
              m.alpha = 1;
              m.environmentIntensity = 1.4;
            }
            await this.addDetail(n, m);
          }
          this.mats.set(n, m);
          onProgress(++done / names.length);
        }),
      );
    } finally {
      pool.dispose();
    }
    this.setWetness(this.wetness);
  }

  get(vis: string): PBRMaterial {
    return this.mats.get(vis) ?? this.mats.get('steel_dark')!;
  }

  /** Rain darkens and smooths outdoor paint. */
  setWetness(w: number): void {
    this.wetness = w;
    for (const [n, m] of this.mats) {
      if (n === 'glass') continue;
      const outdoor = !['wall_inner', 'floor_inner', 'ceiling'].includes(n);
      if (!outdoor) continue;
      m.roughness = 1 - w * 0.3;
      const t = this.tints.get(n);
      m.albedoColor = new Color3((1 - w * 0.1) * (t?.r ?? 1), (1 - w * 0.09) * (t?.g ?? 1), (1 - w * 0.08) * (t?.b ?? 1));
    }
  }
}
