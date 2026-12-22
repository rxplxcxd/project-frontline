/**
 * The asset library: 3D models streamed in one by one when a player comes near them.
 *
 * Files: public/assets/lib/<id>.glb, written by tools/asset-manager/optimize.mjs. Two kinds:
 *  - flat models: colour and baked occlusion in vertex colours, materials named lib_<class>. All
 *    of them share the few materials below, so a furnished room merges into a handful of draws.
 *  - textured models (scans and hand-painted PBR): their own materials, drawn as instances.
 * Every file has the full mesh and, above 700 triangles, a light one named <id>_lod1.
 */
import {
  Color3,
  LoadAssetContainerAsync,
  Material,
  Mesh,
  MeshoptCompression,
  PBRMaterial,
  Texture,
  VertexBuffer,
  type AbstractMesh,
  type Scene,
} from './babylon';
import type { QualityProfile } from './quality';

export type LibClass =
  | 'metal' | 'darkmetal' | 'chrome' | 'paint' | 'plastic' | 'rubber' | 'wood' | 'fabric' | 'leather'
  | 'stone' | 'ceramic' | 'paper' | 'foliage' | 'glass' | 'light';

interface LibLook {
  /** Texture set in assets/textures/lib/ (none: plain surface). */
  tex?: string;
  /** World metres of one texture repeat. */
  metres?: number;
  roughness: number;
  metallic: number;
  bump?: number;
  alpha?: number;
  unlit?: boolean;
  twoSided?: boolean;
  clearCoat?: number;
}

/** How the shared materials look. Roughness and metallic scale the texture when there is one. */
export const LIB_LOOK: Record<LibClass, LibLook> = {
  metal: { tex: 'metal', metres: 0.8, roughness: 1, metallic: 1, bump: 0.2 },
  darkmetal: { tex: 'darkmetal', metres: 0.7, roughness: 1, metallic: 0.85, bump: 0.22 },
  chrome: { roughness: 0.12, metallic: 1 },
  paint: { tex: 'paint', metres: 1.1, roughness: 0.95, metallic: 1, bump: 0.18 },
  plastic: { tex: 'plastic', metres: 0.6, roughness: 1, metallic: 0, bump: 0.3 },
  rubber: { tex: 'plastic', metres: 0.3, roughness: 1.6, metallic: 0, bump: 0.8 },
  wood: { tex: 'wood', metres: 0.9, roughness: 1, metallic: 0 },
  fabric: { tex: 'fabric', metres: 0.32, roughness: 1, metallic: 0, bump: 0.7 },
  leather: { tex: 'leather', metres: 0.45, roughness: 1, metallic: 0, bump: 0.8 },
  stone: { tex: 'stone', metres: 1.6, roughness: 1, metallic: 0, bump: 0.9 },
  ceramic: { roughness: 0.2, metallic: 0 },
  paper: { tex: 'paper', metres: 0.5, roughness: 1, metallic: 0, bump: 0.4 },
  foliage: { roughness: 0.75, metallic: 0, twoSided: true },
  glass: { roughness: 0.06, metallic: 0, alpha: 0.34 },
  light: { roughness: 1, metallic: 0, unlit: true },
};

/** The shared materials, created on first use. */
export class LibMaterials {
  private cache = new Map<LibClass, PBRMaterial>();

  constructor(private scene: Scene, private base: string, private q: Pick<QualityProfile, 'aniso' | 'maxLights'>) {}

  private tex(name: string, gamma: boolean, metres: number): Texture {
    const t = new Texture(`${this.base}assets/textures/lib/${name}.webp`, this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.gammaSpace = gamma;
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = this.q.aniso;
    t.uScale = t.vScale = 1 / metres;
    return t;
  }

  get(cls: LibClass): PBRMaterial {
    const hit = this.cache.get(cls);
    if (hit) return hit;
    const l = LIB_LOOK[cls];
    const m = new PBRMaterial('lib_' + cls, this.scene);
    m.albedoColor = Color3.White();
    m.roughness = l.roughness;
    m.metallic = l.metallic;
    if (l.tex) {
      const metres = l.metres ?? 1;
      m.albedoTexture = this.tex(l.tex + '_a', true, metres);
      if (l.bump) {
        m.bumpTexture = this.tex(l.tex + '_n', false, metres);
        m.bumpTexture.level = l.bump;
      }
      m.metallicTexture = this.tex(l.tex + '_m', false, metres);
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useRoughnessFromMetallicTextureAlpha = false;
      m.useMetallnessFromMetallicTextureBlue = true;
    }
    if (l.alpha !== undefined) {
      m.alpha = l.alpha;
      m.transparencyMode = Material.MATERIAL_ALPHABLEND;
      m.backFaceCulling = false;
    }
    if (l.twoSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    if (l.unlit) {
      m.unlit = true;
      m.albedoColor = new Color3(1.6, 1.6, 1.6);
    }
    this.tune(m);
    this.cache.set(cls, m);
    return m;
  }

  /** Light handling every library material shares with the rest of the map. */
  tune(m: PBRMaterial): void {
    m.usePhysicalLightFalloff = false;
    m.maxSimultaneousLights = this.q.maxLights + 2;
    m.environmentIntensity = 0.9;
  }

  dispose(): void {
    for (const m of this.cache.values()) m.dispose(true, true);
    this.cache.clear();
  }
}

/** One drawable part of a library model: geometry template plus its material. */
export interface LibPart {
  mesh: Mesh;
  /** Shared class of flat models, null for textured ones. */
  cls: LibClass | null;
}

export interface LibVariant {
  lod0: LibPart[];
  /** Empty when the variant has no light version. */
  lod1: LibPart[];
}

export interface LibModel {
  id: string;
  /** One entry; sets (rocks, plants, kit pieces) have several. */
  variants: LibVariant[];
  /** All variants together. */
  triangles: number;
}

const HIDDEN = -5000;

/** Loads models once and keeps them as hidden templates. */
export class LibLoader {
  private models = new Map<string, Promise<LibModel | null>>();
  readonly failed = new Set<string>();

  constructor(private scene: Scene, private base: string, readonly mats: LibMaterials, private q: Pick<QualityProfile, 'aniso'>) {
    // the decoder ships with the game instead of coming from Babylon's CDN
    MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
  }

  load(id: string): Promise<LibModel | null> {
    let p = this.models.get(id);
    if (!p) this.models.set(id, (p = this.fetch(id)));
    return p;
  }

  private async fetch(id: string): Promise<LibModel | null> {
    try {
      const c = await LoadAssetContainerAsync(`${this.base}assets/lib/${id}.glb`, this.scene);
      const out: LibModel = { id, variants: [], triangles: 0 };
      const own = new Set<Material>();
      for (const am of [...c.meshes]) {
        if (!(am instanceof Mesh) || !am.getTotalVertices()) continue;
        const [index, lod1] = this.slot(am, id);
        this.bake(am);
        const mat = am.material;
        const cls = mat?.name.startsWith('lib_') ? (mat.name.slice(4).split('.')[0] as LibClass) : null;
        if (cls && LIB_LOOK[cls]) {
          am.material = this.mats.get(cls);
        } else if (mat instanceof PBRMaterial) {
          own.add(mat);
          this.mats.tune(mat);
          for (const t of mat.getActiveTextures()) t.anisotropicFilteringLevel = Math.min(4, this.q.aniso);
        }
        // four-channel vertex colours (baked occlusion) make the glTF loader treat a mesh as
        // see-through: no depth writes, far sides drawn over near ones
        am.hasVertexAlpha = false;
        am.name = `lib_${id}`;
        am.isPickable = false;
        am.parent = null;
        am.position.y = HIDDEN;
        am.setEnabled(false);
        this.scene.addMesh(am);
        const v = (out.variants[index] ??= { lod0: [], lod1: [] });
        (lod1 ? v.lod1 : v.lod0).push({ mesh: am, cls: cls && LIB_LOOK[cls] ? cls : null });
        if (!lod1) out.triangles += (am.getTotalIndices() || am.getTotalVertices()) / 3;
      }
      for (const m of c.materials) if (own.has(m)) this.scene.addMaterial(m);
      for (const m of [...c.materials]) if (!own.has(m)) m.dispose(false, false);
      for (const n of [...c.transformNodes]) n.dispose(true);
      out.variants = out.variants.filter((v) => v?.lod0.length);
      if (!out.variants.length) throw new Error('no meshes');
      return out;
    } catch (e) {
      this.failed.add(id);
      console.warn(`[lib] ${id}: ${(e as Error).message}`);
      return null;
    }
  }

  /** Which variant and level of detail a mesh belongs to, from its node: <id>[_v2][_lod1]. */
  private slot(m: AbstractMesh, id: string): [number, boolean] {
    for (let n: { name: string; parent: unknown } | null = m; n; n = n.parent as typeof n) {
      const r = n.name.startsWith(id) ? /^(?:_v(\d+))?(_lod1)?(?:_primitive\d+)?$/.exec(n.name.slice(id.length)) : null;
      if (r) return [Number(r[1] ?? 0), !!r[2]];
    }
    return [0, false];
  }

  /** World transform (quantisation scale, handedness) into plain float vertices. */
  private bake(m: Mesh): void {
    m.computeWorldMatrix(true);
    for (const k of [VertexBuffer.PositionKind, VertexBuffer.NormalKind, VertexBuffer.UVKind]) {
      const d = m.getVerticesData(k); // converts quantised data to floats
      if (d) m.setVerticesData(k, new Float32Array(d), false);
    }
    m.bakeCurrentTransformIntoVertices();
  }

  dispose(): void {
    for (const p of this.models.values()) void p.then((m) => m && m.variants.forEach((v) => [...v.lod0, ...v.lod1].forEach((x) => x.mesh.dispose(false, x.cls === null))));
    this.models.clear();
    this.mats.dispose();
  }
}
