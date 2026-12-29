import { Color3, Constants, PBRMaterial, RawTexture, Texture, type BaseTexture, type Material, type Scene } from './babylon';
import { FileLost } from '../core/files';
import { lightsOn, limitLights } from './lightLimit';
import type { Kind } from './pictures/blocks';
import { pictures } from './pictures/pictures';
import type { QualityProfile } from './quality';
import { TexPool } from './texPool';
import type { TexSet } from './textures';
import { BREAK_MATS, SIDE_OF, SURFACES } from './world/materialTable';
import { surfaceParams, worldPlugin } from './world/worldLight';

/** Repeat in metres of the surfaces that are still painted by code. */
const TEX_METRES: Record<string, number> = { glass: 3, rubber: 1, grate: 2, chainlink: 1 };

/** What the painter offers when a scan did not load. */
const STAND_IN: Record<string, string> = {
  glazed: 'superstructure', panel: 'superstructure', panel_frost: 'superstructure', panel_a: 'superstructure', panel_b: 'superstructure', panel_c: 'superstructure', vinyl_a: 'floor_inner', vinyl_b: 'floor_inner', slab_c: 'concrete', cladding: 'corrugated', roofing: 'steel_dark', vinyl: 'floor_inner', floor_steel: 'hatch', crust: 'superstructure', ice: 'floor_inner',
  sand_steps: 'concrete', plank: 'crate', planking: 'superstructure', pile: 'crate', bamboo: 'crate', coral: 'brick', terrazzo: 'floor_inner', rock: 'concrete', thatch: 'crate',
  marble: 'floor_inner', marble_floor: 'floor_inner', marble_dark: 'floor_inner', casino_carpet: 'floor_inner', damask: 'superstructure', wood_panel: 'crate', pine_board: 'crate', veneer: 'crate', velvet: 'floor_inner', coffer: 'superstructure', brass: 'steel_dark', steel_fine: 'steel_dark',
  plaster: 'superstructure', floor_wood: 'crate', floor_parquet: 'crate', floor_tile: 'floor_inner', floor_checker: 'floor_inner', floor_white: 'superstructure', floor_lino: 'floor_inner', floor_carpet: 'floor_inner', concrete_wall: 'concrete', container: 'container_paint',
};

/** Photographs of the ground (terrainSplat.ts) and what lends it its relief: earth and beach, or snow (tools/materials/snowground.py). */
const GROUND_SETS = {
  land: { layers: ['grass', 'rock', 'sand', 'ground'], detail: 'detail_mineral' },
  snow: { layers: ['powder', 'rock', 'packed', 'ice'], detail: 'detail_snow' },
};
export type GroundSet = keyof typeof GROUND_SETS;

/** Scans from before tools/materials/build.py. */
const OLD_SCANS = new Set(['floor_wood', 'floor_parquet', 'floor_tile', 'floor_checker', 'floor_white', 'floor_carpet']);

/** Materials every map needs (fallbacks, shared props). */
const CORE_MATS = ['steel_dark', 'steel_yellow', 'container', 'crate', 'rubber', ...BREAK_MATS, ...Object.keys(SURFACES).filter((k) => k.startsWith('prop_'))];

/** The line broke: without these pictures the world would stand there grey, so it is better to say so and try again. */
const onTheWay = (e: unknown): boolean => e instanceof FileLost && !e.final;

/** All of them or none: when one fails, the others are thrown away. */
function together<T extends Texture[]>(all: Promise<Texture>[]): Promise<T> {
  const p = Promise.all(all) as Promise<T>;
  p.catch(() => {
    for (const x of all) x.then((t) => t.dispose(), () => {});
  });
  return p;
}

function loadTex(scene: Scene, url: string, kind: Kind | null, gamma: boolean, aniso: number): Promise<Texture> {
  const { texture: t, ready } = pictures.load(scene, url, kind);
  t.gammaSpace = gamma;
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = aniso;
  return ready.catch((e) => {
    t.dispose();
    throw e;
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

/** Hands painted pictures over to be squeezed: the pixels are gone from this thread afterwards. */
async function squeezeSet(scene: Scene, set: TexSet, name: string, aniso: number, alpha: boolean): Promise<{ albedo: Texture; normal: Texture; orm: Texture }> {
  const mk = (px: Uint8Array, kind: Kind, gamma: boolean, n: string) => {
    const { texture: t, ready } = pictures.paint(scene, name + n, px, set.size, set.size, kind);
    t.gammaSpace = gamma;
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = aniso;
    return ready;
  };
  const [albedo, normal, orm] = await Promise.all([mk(set.albedo, alpha ? 'alpha' : 'colour', true, '_a'), mk(set.normal, 'normal', false, '_n'), mk(set.orm, 'colour', false, '_orm')]);
  return { albedo, normal, orm };
}

export function pbrFromSet(scene: Scene, t: { albedo: Texture; normal: Texture; orm: Texture }, name: string, q: QualityProfile, opts: { alpha?: 'wire' | 'blend'; bump?: number } = {}): PBRMaterial {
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
      p = together<[Texture, Texture, Texture]>([loadTex(this.scene, dir + albedo, 'colour', true, a), loadTex(this.scene, dir + 'normal.jpg', 'normal', false, a), loadTex(this.scene, dir + 'orm.jpg', 'colour', false, a)]);
      this.scans.set(tex, p);
      // the next time it is worth asking again
      p.catch(() => this.scans.delete(tex));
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
      if (onTheWay(e)) throw e;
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

  /**
   * Loads the island's ground layers (CC0 Poly Haven scans, see content/asset-library.json):
   * grass, rock, sand, forest ground. Without them the ground keeps its vertex colours.
   */
  ensureTerrain(set: GroundSet = 'land'): Promise<void> {
    if (set !== this.groundSet) this.ground = null;
    this.groundSet = set;
    return (this.ground ??= this.loadTerrain(set).catch((e) => {
      this.ground = null;
      throw e;
    }));
  }
  private ground: Promise<void> | null = null;
  private groundSet: GroundSet = 'land';

  private async loadTerrain(set: GroundSet): Promise<void> {
    const dir = `${this.base}assets/textures/`, near = `${dir}terrain/${this.q.texSize >= 1024 ? '' : '512/'}`;
    const layers = await together(GROUND_SETS[set].layers.map((n) => loadTex(this.scene, `${near}${n}.jpg`, 'colour', true, Math.max(this.q.aniso, 4)))).catch((e) => {
      if (onTheWay(e)) throw e;
      console.warn('[materials] terrain layers unavailable, plain ground colours', e);
      return [] as Texture[];
    });
    // four channels that have nothing to do with each other: left as they are
    const detail = this.q.detailMaps
      ? await loadTex(this.scene, `${dir}${GROUND_SETS[set].detail}.png`, null, false, this.q.aniso).catch((e) => {
          if (!onTheWay(e)) return console.warn('[materials] detail map unavailable', e), null;
          for (const t of layers) t.dispose();
          throw e;
        })
      : null;
    this.terrain = { layers, detail };
  }

  /** The names of all materials a map needs: its own, those of its sides and the core set. */
  private wanted(needed: Iterable<string>): Set<string> {
    const all = [...CORE_MATS, ...needed];
    return new Set([...all, ...all.flatMap((n) => SIDE_OF[n] ?? [])].filter((n) => n !== 'invisible'));
  }

  /** Materials on their way. */
  private coming = new Map<string, Promise<void>>();

  /** Loads what a map uses (plus the core set) and is not there yet; `told`: so many of so many. */
  async ensure(needed: Iterable<string>, told: (n: number, of: number) => void = () => {}): Promise<void> {
    const names = [...this.wanted(needed)];
    let pool: TexPool | null = null, done = 0;
    const make = async (n: string) => {
      let m = await this.scan(n);
      if (!m) {
        const paint = () => (pool ??= new TexPool()).get(STAND_IN[n] ?? n, n === 'rubber' ? Math.min(256, this.q.texSize) : this.q.texSize), id = 'm_' + n, a = this.q.aniso;
        const alpha = n === 'grate' || n === 'chainlink' ? 'wire' : n === 'glass' ? 'blend' : undefined;
        const plain = async () => texFromSet(this.scene, await paint(), id, a);
        const t = pictures.family ? await squeezeSet(this.scene, await paint(), id, a, !!alpha).catch(plain) : await plain();
        m = pbrFromSet(this.scene, t, id, this.q, { alpha, bump: n === 'glass' ? 0.2 : 0.8 });
        if (n === 'glass') {
          m.metallic = 0.2;
          m.alpha = 1;
        }
      }
      this.mats.set(n, m);
    };
    try {
      await Promise.all(
        names.map(async (n) => {
          if (!this.mats.has(n)) {
            let p = this.coming.get(n);
            if (!p) this.coming.set(n, (p = make(n).finally(() => this.coming.delete(n))));
            await p;
          }
          told(++done, names.length);
        }),
      );
    } finally {
      // called off or broken in the middle, some are still being painted: whoever waits for them next would wait for ever
      void Promise.allSettled([...this.coming.values()]).then(() => (pool as TexPool | null)?.dispose());
    }
    this.containerMat = this.mats.get('container')!;
  }

  /** Frees the materials and pictures the next map has no use for, unless something still shows them. */
  async release(needed: Iterable<string>, terrain: GroundSet | null): Promise<void> {
    const stay = this.wanted(needed), used = new Set<Material | null>(this.scene.meshes.map((m) => m.material)), own: BaseTexture[] = [];
    await Promise.allSettled(this.coming.values());
    for (const [n, m] of this.mats) {
      if (stay.has(n) || used.has(m)) continue;
      own.push(...m.getActiveTextures());
      this.mats.delete(n);
      this.scanned.delete(n);
      m.dispose(false, false);
    }
    if (terrain !== this.groundSet && this.ground) {
      await this.ground.catch(() => {});
      if (this.terrain) own.push(...this.terrain.layers, ...(this.terrain.detail ? [this.terrain.detail] : []));
      this.ground = this.terrain = null;
    }
    const shown = new Set<BaseTexture>(this.scene.materials.flatMap((m) => m.getActiveTextures()));
    for (const t of new Set(own)) if (!shown.has(t)) t.dispose();
    for (const [tex, p] of [...this.scans]) if ((await p.catch(() => null))?.every((t) => !shown.has(t)) ?? true) this.scans.delete(tex);
  }

  has(vis: string): boolean {
    return this.mats.has(vis);
  }

  get(vis: string): PBRMaterial {
    return this.mats.get(vis) ?? this.mats.get('steel_dark')!;
  }
}
