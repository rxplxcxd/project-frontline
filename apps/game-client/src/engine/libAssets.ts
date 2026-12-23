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
  GLTFLoader,
  LoadAssetContainerAsync,
  Material,
  MaterialPluginBase,
  Mesh,
  MeshoptCompression,
  PBRMaterial,
  Texture,
  VertexBuffer,
  type AbstractMesh,
  type MaterialDefines,
  type Scene,
} from './babylon';
import { layOver } from './layers';
import { lightsOn, limitLights } from './lightLimit';
import type { QualityProfile } from './quality';
import { bakeOwn } from './winding';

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

/**
 * Packs what a class's surface is like into one number (the unused fourth colour channel), so
 * distant furniture of all classes can share one draw call: below 0.5 non-metal, from 0.5 metal,
 * the rest of the range its roughness; 1 glows.
 */
export function packSurface(cls: LibClass): number {
  const l = LIB_LOOK[cls];
  if (l.unlit) return 1;
  const rough = cls === 'metal' || cls === 'darkmetal' ? 0.45 : cls === 'paint' ? 0.42 : l.tex ? 0.7 : l.roughness;
  return (l.metallic > 0.5 && cls !== 'paint' ? 0.5 : 0) + rough * 0.48;
}

/** Mean brightness of the shared textures (all neutral grey), for surfaces drawn without them. */
export const FAR_TINT = 0.75;

class PackedSurfacePlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'PackedSurface', 210, { PACKED_SURFACE: true });
    this._enable(true);
  }

  override getClassName(): string {
    return 'PackedSurfacePlugin';
  }

  /** An opaque material leaves the fourth colour channel out (it reads as 1): here it is needed. */
  override prepareDefines(defines: MaterialDefines, _scene: Scene, mesh: AbstractMesh): void {
    if (mesh.isVerticesDataPresent(VertexBuffer.ColorKind)) defines['VERTEXALPHA'] = true;
  }

  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `metallicRoughness.r = vColor.a >= 0.5 && vColor.a < 0.99 ? 1.0 : 0.0;
metallicRoughness.g = clamp((vColor.a >= 0.5 ? vColor.a - 0.5 : vColor.a) / 0.48, 0.05, 1.0);`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `if (vColor.a >= 0.99) { finalEmissive = vColor.rgb * 1.6; }
alpha = 1.0;`,
    };
  }
}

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
        // these pictures are not turned over when they are loaded (glTF corners count v downwards)
        m.invertNormalMapX = true;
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

  private farMat: PBRMaterial | null = null;
  /** One material for every opaque class, for things some metres away (see packSurface). */
  far(): PBRMaterial {
    if (this.farMat) return this.farMat;
    const m = new PBRMaterial('lib_far', this.scene);
    m.albedoColor = Color3.White();
    m.metallic = 0;
    m.roughness = 0.7;
    m.backFaceCulling = true;
    // the fourth colour channel reaches the shader (see merge()), yet nothing is see-through
    m.transparencyMode = Material.MATERIAL_OPAQUE;
    new PackedSurfacePlugin(m);
    this.tune(m);
    return (this.farMat = m);
  }

  private shade: PBRMaterial | null = null;
  /** Soft contact shadows under furniture: black, its strength in the vertices. */
  shadow(): PBRMaterial {
    if (this.shade) return this.shade;
    const m = new PBRMaterial('lib_shadow', this.scene);
    m.albedoColor = Color3.Black();
    m.unlit = true;
    m.transparencyMode = Material.MATERIAL_ALPHABLEND;
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
    layOver(m, 6);
    return (this.shade = m);
  }

  /** Light handling every library material shares with the rest of the map. */
  tune(m: PBRMaterial): void {
    m.usePhysicalLightFalloff = false;
    limitLights(m, lightsOn(this.q));
  }

  dispose(): void {
    for (const m of this.cache.values()) m.dispose(true, true);
    this.cache.clear();
    this.farMat?.dispose();
    this.shade?.dispose();
    this.farMat = this.shade = null;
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
  /** Texture memory in bytes. */
  texels: number;
}

const HIDDEN = -5000;

export interface LibLoaderOptions {
  /** First characters of each file's SHA-256: part of the address, so a cached file never goes stale. */
  hash?: Map<string, string>;
  /** Models smaller than this (metres) keep only their colour texture: a third of the memory. */
  plainBelow?: number;
  /** Longest texture side worth keeping for a model (pixels). */
  texSide?: (id: string) => number;
}

/** Width and height from a WebP file's header. */
function webpSize(b: Uint8Array): [number, number] | null {
  const tag = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
  if (tag === 'VP8X') return [1 + b[24]! + (b[25]! << 8) + (b[26]! << 16), 1 + b[27]! + (b[28]! << 8) + (b[29]! << 16)];
  if (tag === 'VP8 ') return [(b[26]! | (b[27]! << 8)) & 0x3fff, (b[28]! | (b[29]! << 8)) & 0x3fff];
  if (tag === 'VP8L') return [1 + (b[21]! | ((b[22]! & 0x3f) << 8)), 1 + ((b[22]! >> 6) | (b[23]! << 2) | ((b[24]! & 0x0f) << 10))];
  return null;
}

/** Texture limits by library file name, read by the hook below. */
const sideOf = new Map<string, number>();
let hooked = false;
/**
 * Library textures are decoded off the main thread and shrunk on the way in where a profile has
 * no use for all their pixels: Babylon takes the finished bitmap instead of the file.
 */
function hookImages(): void {
  if (hooked || typeof createImageBitmap === 'undefined') return;
  hooked = true;
  type Loader = { _fileName: string; loadImageAsync(context: string, image: { _data?: Promise<unknown>; mimeType?: string }): Promise<ArrayBufferView | ImageBitmap> };
  const proto = GLTFLoader.prototype as unknown as Loader;
  const plain = proto.loadImageAsync;
  proto.loadImageAsync = async function (this: Loader, context, image) {
    const data = (await plain.call(this, context, image)) as ArrayBufferView;
    const max = sideOf.get(this._fileName.split('?')[0]!.split('/').pop()!);
    if (!max || image.mimeType !== 'image/webp') return data;
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), size = webpSize(bytes);
    if (!size) return data;
    const k = Math.min(1, max / Math.max(...size));
    const opt: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    if (k < 1) Object.assign(opt, { resizeWidth: Math.max(4, Math.round(size[0] * k)), resizeHeight: Math.max(4, Math.round(size[1] * k)), resizeQuality: 'medium' });
    return createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/webp' }), opt).catch(() => data);
  };
}

/** Loads models once and keeps them as hidden templates. */
export class LibLoader {
  private models = new Map<string, Promise<LibModel | null>>();
  readonly failed = new Set<string>();

  constructor(private scene: Scene, private base: string, readonly mats: LibMaterials, private q: Pick<QualityProfile, 'aniso'>, private opt: LibLoaderOptions = {}) {
    // the decoder ships with the game instead of coming from Babylon's CDN
    hookImages();
    MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
  }

  load(id: string): Promise<LibModel | null> {
    let p = this.models.get(id);
    if (!p) this.models.set(id, (p = this.fetch(id)));
    return p;
  }

  private async fetch(id: string): Promise<LibModel | null> {
    try {
      const h = this.opt.hash?.get(id);
      if (this.opt.texSide) sideOf.set(`${id}.glb`, this.opt.texSide(id));
      const c = await LoadAssetContainerAsync(`${this.base}assets/lib/${id}.glb${h ? `?h=${h}` : ''}`, this.scene, { pluginExtension: '.glb' });
      const out: LibModel = { id, variants: [], triangles: 0, texels: 0 };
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
      let size = 0;
      for (const v of out.variants) for (const p of v?.lod0 ?? []) size = Math.max(size, p.mesh.getBoundingInfo().boundingSphere.radius * 2);
      for (const m of own) {
        const pbr = m as PBRMaterial;
        if (size < (this.opt.plainBelow ?? 0)) {
          for (const t of [pbr.bumpTexture, pbr.metallicTexture]) t?.dispose();
          pbr.bumpTexture = null;
          if (pbr.metallicTexture) {
            pbr.metallicTexture = null;
            pbr.metallic = 0.1;
            pbr.roughness = 0.7;
          }
        }
        for (const t of pbr.getActiveTextures()) {
          const d = t.getSize(), it = t.getInternalTexture() as unknown as { _buffer?: { close?: () => void } | null } | null;
          out.texels += d.width * d.height * 5.4;
          // the pixels are on the GPU now
          if (it?._buffer?.close) {
            it._buffer.close();
            it._buffer = null;
          }
        }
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
    bakeOwn(m, m.computeWorldMatrix(true).clone());
    m.resetLocalMatrix(true);
  }

  /** Forgets a model and frees its geometry and textures; it loads again when needed. */
  unload(id: string): void {
    const p = this.models.get(id);
    if (!p) return;
    this.models.delete(id);
    void p.then((m) => m && m.variants.forEach((v) => [...v.lod0, ...v.lod1].forEach((x) => x.mesh.dispose(false, x.cls === null))));
  }

  dispose(): void {
    for (const p of this.models.values()) void p.then((m) => m && m.variants.forEach((v) => [...v.lod0, ...v.lod1].forEach((x) => x.mesh.dispose(false, x.cls === null))));
    this.models.clear();
    this.mats.dispose();
  }
}
