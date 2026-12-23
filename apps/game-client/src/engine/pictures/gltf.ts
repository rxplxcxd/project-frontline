import { GLTFLoader, type Texture } from '../babylon';
import type { Kind } from './blocks';
import { forget, isSqueezed, pictures, SQUEEZED } from './pictures';

type Use = { index: number } | undefined;
interface Gltf {
  textures?: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  materials?: { alphaMode?: string; normalTexture?: Use; pbrMetallicRoughness?: { baseColorTexture?: Use } }[];
}
interface Picture {
  index: number;
  mimeType?: string;
}
interface Loader {
  /** The name of the file and a slash (engine/models.ts). */
  _rootUrl: string;
  _gltf: Gltf;
  loadImageAsync(context: string, image: Picture): Promise<ArrayBufferView | ImageBitmap>;
  _createTextureAsync(context: string, sampler: unknown, image: Picture, assign?: (t: Texture) => void, ...rest: unknown[]): Promise<Texture>;
}

/** What a picture of a model is used for. */
export function kindOf(g: Gltf, image: number): Kind {
  const uses = (u: Use) => {
    const t = u && g.textures?.[u.index];
    return !!t && (t.extensions?.EXT_texture_webp?.source ?? t.source) === image;
  };
  for (const m of g.materials ?? []) {
    if (uses(m.normalTexture)) return 'normal';
    if (m.alphaMode && m.alphaMode !== 'OPAQUE' && uses(m.pbrMetallicRoughness?.baseColorTexture)) return 'alpha';
  }
  return 'colour';
}

/** Width and height from a WebP file's header. */
function webpSize(b: Uint8Array): [number, number] | null {
  const tag = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
  if (tag === 'VP8X') return [1 + b[24]! + (b[25]! << 8) + (b[26]! << 16), 1 + b[27]! + (b[28]! << 8) + (b[29]! << 16)];
  if (tag === 'VP8 ') return [(b[26]! | (b[27]! << 8)) & 0x3fff, (b[28]! | (b[29]! << 8)) & 0x3fff];
  if (tag === 'VP8L') return [1 + (b[21]! | ((b[22]! & 0x3f) << 8)), 1 + ((b[22]! >> 6) | (b[23]! << 2) | ((b[24]! & 0x0f) << 10))];
  return null;
}

/** Longest side worth keeping for the pictures of a model, by file name. */
export const sideOf = new Map<string, number>();

let hooked = false;
/**
 * Pictures inside models take the same way as all others. Where nothing can be squeezed they are at least
 * unpacked off the main thread and shrunk.
 */
export function hookModels(): void {
  if (hooked || typeof createImageBitmap === 'undefined') return;
  hooked = true;
  const proto = GLTFLoader.prototype as unknown as Loader, load = proto.loadImageAsync, create = proto._createTextureAsync;
  proto.loadImageAsync = async function (this: Loader, context, image) {
    const data = (await load.call(this, context, image)) as ArrayBufferView, type = image.mimeType ?? '';
    if (!/^image\/(webp|png|jpeg)$/.test(type)) return data;
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), max = sideOf.get(this._rootUrl.slice(0, -1));
    if (pictures.family)
      try {
        return await pictures.squeeze(new Blob([bytes as BlobPart], { type }), kindOf(this._gltf, image.index), { max });
      } catch (e) {
        console.warn('[pictures] left as it is:', this._rootUrl, e);
      }
    const size = max && type === 'image/webp' ? webpSize(bytes) : null;
    if (!size) return data;
    const k = Math.min(1, max! / Math.max(...size));
    const opt: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    if (k < 1) Object.assign(opt, { resizeWidth: Math.max(4, Math.round(size[0] * k)), resizeHeight: Math.max(4, Math.round(size[1] * k)), resizeQuality: 'medium' });
    return createImageBitmap(new Blob([bytes as BlobPart], { type }), opt).catch(() => data);
  };
  // the engine asks for the kind of file when it makes the texture, before the picture is there
  proto._createTextureAsync = function (this: Loader, context, sampler, image, assign, ...rest) {
    return create.call(
      this,
      context,
      sampler,
      image,
      (t: Texture) => {
        const update = t.updateURL;
        t.updateURL = (url, data, onLoad, ext) => {
          t.updateURL = update;
          update.call(t, url, data, () => (forget(t), onLoad?.()), isSqueezed(data) ? SQUEEZED : ext);
        };
        assign?.(t);
      },
      ...rest,
    );
  };
}
