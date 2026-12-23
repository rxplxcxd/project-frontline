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
  Material,
  MaterialPluginBase,
  Mesh,
  MeshoptCompression,
  PBRMaterial,
  Texture,
  Vector3,
  VertexBuffer,
  type AbstractMesh,
  type MaterialDefines,
  type Scene,
} from './babylon';
import { FileLost } from '../core/files';
import { layOver } from './layers';
import { lightsOn, limitLights } from './lightLimit';
import type { Kind } from './pictures/blocks';
import { sideOf } from './pictures/gltf';
import { loadModel } from './models';
import { pictures } from './pictures/pictures';
import type { QualityProfile } from './quality';
import { Layout, boundsOf, dress, weave } from './world/pages';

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

  private tex(name: string, kind: Kind, gamma: boolean, metres: number): Texture {
    const { texture: t, ready } = pictures.load(this.scene, `${this.base}assets/textures/lib/${name}.webp`, kind, { flip: false });
    ready.catch((e) => console.warn('[lib]', e));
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
      m.albedoTexture = this.tex(l.tex + '_a', 'colour', true, metres);
      if (l.bump) {
        m.bumpTexture = this.tex(l.tex + '_n', 'normal', false, metres);
        m.bumpTexture.level = l.bump;
        // these pictures are not turned over when they are loaded (glTF corners count v downwards)
        m.invertNormalMapX = true;
      }
      m.metallicTexture = this.tex(l.tex + '_m', 'colour', false, metres);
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

/** A corner of a library model: 28 bytes. */
export const MODEL = new Layout(['position', 'f32', 3], ['normal', 'byte', 3], ['uv', 'f32', 2], ['color', 'ubyte', 4]);
const BARE = MODEL.without('color');

/** The corners of one surface of a model in its own space, all values side by side. */
export class Shape {
  readonly f32: Float32Array;
  readonly i8: Int8Array;
  readonly u8: Uint8Array;
  /** `painted`: the corners have colours. */
  constructor(bytes: ArrayBuffer, readonly n: number, readonly idx: Uint16Array | Uint32Array, readonly painted: boolean, readonly min: Vector3, readonly max: Vector3) {
    this.f32 = new Float32Array(bytes);
    this.i8 = new Int8Array(bytes);
    this.u8 = new Uint8Array(bytes);
  }

  /** The same as separate lists of numbers, for taking the model apart. */
  spread(): Geo {
    const { n, f32, i8, u8, idx, painted } = this, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = painted ? new Float32Array(n * 4) : null;
    for (let i = 0; i < n; i++) {
      const w = i * 7;
      for (let k = 0; k < 3; k++) (pos[i * 3 + k] = f32[w + k]!), (nrm[i * 3 + k] = i8[w * 4 + 12 + k]! / 127);
      uv[i * 2] = f32[w + 4]!;
      uv[i * 2 + 1] = f32[w + 5]!;
      if (col) for (let k = 0; k < 4; k++) col[i * 4 + k] = u8[w * 4 + 24 + k]! / 255;
    }
    return { pos, nrm, uv, col, idx };
  }
}

export interface Geo {
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  idx: Uint32Array | Uint16Array | Int32Array | number[];
}

/**
 * Many library models are painted in pure white, brighter than anything outside a paint shop and
 * twice as bright as the maps' own painted steel. Light colours are pulled down to used paint.
 */
function agePaint(col: Float32Array): void {
  for (let i = 0; i < col.length; i += 4) {
    const top = Math.max(col[i]!, col[i + 1]!, col[i + 2]!);
    if (top <= 0.45) continue;
    const k = (0.45 + (Math.min(1, top) - 0.45) * 0.4) / top;
    col[i]! *= k;
    col[i + 1]! *= k;
    col[i + 2]! *= k;
  }
}

/** One drawable part of a library model. */
export interface LibPart {
  shape: Shape;
  /** Shared class of flat models, null for textured ones. */
  cls: LibClass | null;
  /** What copies of a textured model are made from. Flat ones are only ever drawn merged and have none. */
  mesh: Mesh | null;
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
  /** Memory of its corners in bytes (those of textured models lie on the graphics card as well). */
  corners: number;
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

/** Loads models once and keeps them as hidden templates. */
export class LibLoader {
  private models = new Map<string, Promise<LibModel | null>>();
  /** Models that will never come: no such file, or one that cannot be read. */
  readonly failed = new Set<string>();

  constructor(private scene: Scene, private base: string, readonly mats: LibMaterials, private q: Pick<QualityProfile, 'aniso'>, private opt: LibLoaderOptions = {}) {
    // the decoder ships with the game instead of coming from Babylon's CDN
    MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
  }

  /** Null when the file did not arrive (then it is worth asking again) or is no good (`failed`). */
  load(id: string): Promise<LibModel | null> {
    let p = this.models.get(id);
    if (!p) this.models.set(id, (p = this.fetch(id)));
    return p;
  }

  private async fetch(id: string): Promise<LibModel | null> {
    try {
      const h = this.opt.hash?.get(id);
      if (this.opt.texSide) sideOf.set(`${id}.glb`, this.opt.texSide(id));
      const c = await loadModel(`${this.base}assets/lib/${id}.glb${h ? `?h=${h}` : ''}`, this.scene);
      const out: LibModel = { id, variants: [], triangles: 0, texels: 0, corners: 0 };
      const own = new Set<Material>();
      for (const am of [...c.meshes]) {
        if (!(am instanceof Mesh) || !am.getTotalVertices()) continue;
        const [index, lod1] = this.slot(am, id), mat = am.material;
        const cls = mat?.name.startsWith('lib_') && LIB_LOOK[mat.name.slice(4).split('.')[0] as LibClass] ? (mat.name.slice(4).split('.')[0] as LibClass) : null;
        const shape = shapeOf(am, cls !== null && cls !== 'light');
        const v = (out.variants[index] ??= { lod0: [], lod1: [] });
        (lod1 ? v.lod1 : v.lod0).push({ shape, cls, mesh: cls ? null : this.template(am, id, shape) });
        if (!lod1) out.triangles += shape.idx.length / 3;
        out.corners += (shape.u8.byteLength + shape.idx.byteLength) * (cls ? 1 : 2);
        if (cls) {
          c.meshes.splice(c.meshes.indexOf(am), 1);
          am.dispose(true, false);
        } else if (mat instanceof PBRMaterial) {
          own.add(mat);
          this.mats.tune(mat);
          for (const t of mat.getActiveTextures()) t.anisotropicFilteringLevel = Math.min(4, this.q.aniso);
        }
      }
      let size = 0;
      for (const v of out.variants) for (const p of v?.lod0 ?? []) size = Math.max(size, Vector3.Distance(p.shape.min, p.shape.max));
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
        for (const t of pbr.getActiveTextures()) out.texels += pictures.sizeOf(t);
      }
      for (const m of c.materials) if (own.has(m)) this.scene.addMaterial(m);
      for (const m of [...c.materials]) if (!own.has(m)) m.dispose(false, false);
      for (const n of [...c.transformNodes]) n.dispose(true);
      out.variants = out.variants.filter((v) => v?.lod0.length);
      if (!out.variants.length) throw new Error('no meshes');
      return out;
    } catch (e) {
      // the line broke: whoever asks again later gets another try
      if (e instanceof FileLost && !e.final) this.models.delete(id);
      else this.failed.add(id);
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

  /** The mesh of a textured model, out of sight: what stands on the map are copies of it. */
  private template(m: Mesh, id: string, s: Shape): Mesh {
    m.parent = null;
    m.resetLocalMatrix(true);
    dress(m, BARE, s.u8, s.n, s.min, s.max, s.idx);
    m.sideOrientation = Material.CounterClockWiseSideOrientation;
    m.hasVertexAlpha = false;
    m.name = `lib_${id}`;
    m.isPickable = false;
    m.position.y = HIDDEN;
    m.setEnabled(false);
    this.scene.addMesh(m);
    return m;
  }

  /** Forgets a model and frees its geometry and textures; it loads again when needed. */
  unload(id: string): void {
    const p = this.models.get(id);
    if (!p) return;
    this.models.delete(id);
    void p.then(free);
  }

  dispose(): void {
    for (const p of this.models.values()) void p.then(free);
    this.models.clear();
    this.mats.dispose();
  }
}

const free = (m: LibModel | null): void => m?.variants.forEach((v) => [...v.lod0, ...v.lod1].forEach((x) => x.mesh?.dispose(false, true)));

/**
 * Takes a loaded mesh apart into plain corners: its place in the file (scale of the packed numbers,
 * handedness) is worked in, and its triangles run the engine's way round (see winding.ts).
 */
function shapeOf(m: Mesh, aged: boolean): Shape {
  const w = m.computeWorldMatrix(true), a = w.m, n = m.getTotalVertices(), f = (k: string) => m.getVerticesData(k), P = f(VertexBuffer.PositionKind)!, N = f(VertexBuffer.NormalKind), C = f(VertexBuffer.ColorKind);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), wide = C ? C.length / n : 0, col = C ? new Float32Array(n * 4).fill(1) : null;
  for (let i = 0; i < n * 3; i += 3) {
    const x = P[i]!, y = P[i + 1]!, z = P[i + 2]!;
    for (let k = 0; k < 3; k++) pos[i + k] = x * a[k]! + y * a[4 + k]! + z * a[8 + k]! + a[12 + k]!;
    if (!N) continue;
    const nx = N[i]!, ny = N[i + 1]!, nz = N[i + 2]!;
    for (let k = 0; k < 3; k++) nrm[i + k] = nx * a[k]! + ny * a[4 + k]! + nz * a[8 + k]!;
    const l = Math.hypot(nrm[i]!, nrm[i + 1]!, nrm[i + 2]!) || 1;
    for (let k = 0; k < 3; k++) nrm[i + k]! /= l;
  }
  if (col) {
    for (let i = 0; i < n; i++) for (let k = 0; k < Math.min(4, wide); k++) col[i * 4 + k] = C![i * wide + k]!;
    if (aged) agePaint(col);
  }
  const list = m.getIndices(), count = list ? list.length : n, idx = n > 65532 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) idx[i] = list ? list[i]! : i;
  if (w.determinant() < 0 !== (m.sideOrientation !== Material.CounterClockWiseSideOrientation))
    for (let t = 0; t + 2 < count; t += 3) {
      const x = idx[t + 1]!;
      idx[t + 1] = idx[t + 2]!;
      idx[t + 2] = x;
    }
  return new Shape(weave(MODEL, n, { position: pos, normal: nrm, uv: f(VertexBuffer.UVKind) ?? new Float32Array(n * 2), color: col ?? new Float32Array(n * 4).fill(1) }).buffer as ArrayBuffer, n, idx, !!col, ...boundsOf(pos, n));
}
