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
};

/** Materials every map needs (fallbacks, shared props). */
const CORE_MATS = ['steel_dark', 'container_paint'];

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

  constructor(private scene: Scene, private q: QualityProfile) {}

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
          const set = await pool.get(n, n === 'rubber' ? Math.min(256, this.q.texSize) : this.q.texSize);
          const alpha = n === 'grate' || n === 'chainlink' ? 'test' : n === 'glass' ? 'blend' : undefined;
          const m = pbrFromSet(this.scene, set, 'm_' + n, this.q, { alpha, bump: n === 'glass' ? 0.2 : 0.8 });
          if (n === 'glass') {
            m.metallic = 0.2;
            m.alpha = 1;
            m.environmentIntensity = 1.4;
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
      m.albedoColor = new Color3(1 - w * 0.1, 1 - w * 0.09, 1 - w * 0.08);
    }
  }
}
