import { Color3, Constants, PBRMaterial, RawTexture, Texture, type Scene } from './babylon';
import { lightsOn, limitLights } from './lightLimit';
import type { QualityProfile } from './quality';
import { TexPool } from './texPool';
import type { TexSet } from './textures';
import { BREAK_MATS, SIDE_OF, SURFACES } from './world/materialTable';
import { surfaceParams, worldPlugin } from './world/worldLight';

/** Repeat in metres of the surfaces that are still painted by code. */
const TEX_METRES: Record<string, number> = { glass: 3, rubber: 1, grate: 2, chainlink: 1 };

/** What the painter offers when a scan did not load. */
const STAND_IN: Record<string, string> = {
  plaster: 'superstructure', floor_wood: 'crate', floor_parquet: 'crate', floor_tile: 'floor_inner', floor_checker: 'floor_inner', floor_white: 'superstructure', floor_lino: 'floor_inner', floor_carpet: 'floor_inner', concrete_wall: 'concrete', container: 'container_paint',
};

/** Scans from before tools/materials/build.py. */
const OLD_SCANS = new Set(['floor_wood', 'floor_parquet', 'floor_tile', 'floor_checker', 'floor_white', 'floor_carpet']);

/** Materials every map needs (fallbacks, shared props). */
const CORE_MATS = ['steel_dark', 'steel_yellow', 'container', 'crate', 'rubber', ...BREAK_MATS, ...Object.keys(SURFACES).filter((k) => k.startsWith('prop_'))];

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

/**
 * Which way the relief of a picture runs. OpenGL normal maps have x along u and y along v; the
 * engine reads both the other way round unless told so, and joints would stand out of the wall.
 */
export function reliefUp(m: PBRMaterial): void {
  m.invertNormalMapX = m.invertNormalMapY = true;
}

export function pbrFromSet(scene: Scene, set: TexSet, name: string, q: QualityProfile, opts: { alpha?: 'wire' | 'blend'; bump?: number } = {}): PBRMaterial {
  const t = texFromSet(scene, set, name, q.aniso);
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = t.albedo;
  m.bumpTexture = t.normal;
  m.bumpTexture.level = opts.bump ?? 1;
  reliefUp(m);
  m.metallicTexture = t.orm;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  m.metallic = 1;
  m.roughness = 1;
  m.usePhysicalLightFalloff = false;
  limitLights(m, lightsOn(q));
  if (opts.alpha === 'wire') {
    // near by one sees wires, far away the thin grey veil they blur into; cut out hard they would
    // break up into dots there and vanish
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATESTANDBLEND;
    m.albedoTexture.hasAlpha = true;
    m.useAlphaFromAlbedoTexture = true;
    m.alphaCutOff = 0.03;
    m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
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
  /** Materials that ended up on a scanned texture set (the rest use the procedural painter). */
  readonly scanned = new Set<string>();
  /** Several materials share one scan (all painted steel does): each picture is loaded once. */
  private scans = new Map<string, Promise<[Texture, Texture, Texture]>>();
  private detailTex = new Map<string, Promise<Texture | null>>();
  /** Island ground: the four photo layers of the splat material and the mineral detail map. */
  terrain: { layers: Texture[]; detail: Texture | null } | null = null;

  constructor(
    private scene: Scene,
    private q: QualityProfile,
    readonly base = './',
  ) {}

  /** World metres one texture repeat covers for a visual material. */
  metres(vis: string): number {
    return (this.scanned.has(vis) ? SURFACES[vis]?.metres : undefined) ?? TEX_METRES[vis] ?? 4;
  }

  private pictures(tex: string): Promise<[Texture, Texture, Texture]> {
    let p = this.scans.get(tex);
    if (!p) {
      const dir = `${this.base}assets/textures/${tex}/${this.q.texSize >= 1024 ? '' : '512/'}`, a = this.q.aniso;
      const albedo = OLD_SCANS.has(tex) ? 'albedo.jpg' : 'albedo.webp';
      p = Promise.all([loadTex(this.scene, dir + albedo, true, a), loadTex(this.scene, dir + 'normal.jpg', false, a), loadTex(this.scene, dir + 'orm.jpg', false, a)]);
      this.scans.set(tex, p);
    }
    return p;
  }

  /** A material from a CC0 scan (Poly Haven, see content/asset-library.json and world/materialTable.ts). */
  private async scan(n: string): Promise<PBRMaterial | null> {
    if (n === 'core_glass') return this.glassEdge();
    const spec = SURFACES[n];
    if (!spec) return null;
    try {
      const [albedo, normal, orm] = await this.pictures(spec.tex);
      const m = new PBRMaterial('m_' + n, this.scene);
      m.albedoTexture = albedo;
      m.bumpTexture = normal;
      reliefUp(m);
      if (spec.bump !== undefined) normal.level = spec.bump;
      m.metallicTexture = orm;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = true;
      // painted scans keep the paint's mask where the others have their occlusion
      m.useAmbientOcclusionFromMetallicTextureRed = !spec.paint;
      m.metallic = 1;
      m.roughness = 1;
      m.usePhysicalLightFalloff = false;
      limitLights(m, lightsOn(this.q));
      const t = spec.tone ?? [1, 1, 1];
      m.albedoColor = new Color3(t[0], t[1], t[2]);
      const pl = worldPlugin(m);
      if (pl) pl.surface = surfaceParams(spec);
      this.scanned.add(n);
      return m;
    } catch (e) {
      console.warn('[materials] scan unavailable, using procedural', n, e);
      return null;
    }
  }

  /** Glass seen from its broken edge: green and clear. */
  private glassEdge(): PBRMaterial {
    const m = new PBRMaterial('m_core_glass', this.scene);
    m.albedoColor = new Color3(0.4, 0.6, 0.54);
    m.metallic = 0;
    m.roughness = 0.12;
    m.usePhysicalLightFalloff = false;
    limitLights(m, lightsOn(this.q));
    m.backFaceCulling = false;
    this.scanned.add('core_glass');
    return m;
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
    this.containerMat = this.mats.get('container')!;
  }

  async ensure(needed: Iterable<string>, onProgress: (f: number) => void = () => {}): Promise<void> {
    const all = [...CORE_MATS, ...needed];
    const names = [...new Set([...all, ...all.flatMap((n) => SIDE_OF[n] ?? [])])].filter((n) => n !== 'invisible' && !this.mats.has(n));
    if (!names.length) return;
    const pool = new TexPool();
    let done = 0;
    try {
      await Promise.all(
        names.map(async (n) => {
          let m = await this.scan(n);
          if (!m) {
            const set = await pool.get(STAND_IN[n] ?? n, n === 'rubber' ? Math.min(256, this.q.texSize) : this.q.texSize);
            const alpha = n === 'grate' || n === 'chainlink' ? 'wire' : n === 'glass' ? 'blend' : undefined;
            m = pbrFromSet(this.scene, set, 'm_' + n, this.q, { alpha, bump: n === 'glass' ? 0.2 : 0.8 });
            if (n === 'glass') {
              m.metallic = 0.2;
              m.alpha = 1;
            }
          }
          this.mats.set(n, m);
          onProgress(++done / names.length);
        }),
      );
    } finally {
      pool.dispose();
    }
  }

  get(vis: string): PBRMaterial {
    return this.mats.get(vis) ?? this.mats.get('steel_dark')!;
  }
}
