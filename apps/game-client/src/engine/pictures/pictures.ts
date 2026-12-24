/**
 * Every picture a material uses goes through here: loaded, shrunk and squeezed into blocks in a few workers
 * (blocks.ts), then handed to the graphics card. Neither the page's memory nor its main thread ever holds an
 * unpacked picture, and only as many are unpacked at the same time as there are workers.
 *
 * Without a format the graphics card knows, or without workers that can unpack pictures, the engine loads the
 * files itself as it always did.
 */
import { FileLost, getFile } from '../../core/files';
import { RawTexture, registerTextureLoader, Texture, type BaseTexture, type InternalTexture, type Scene } from '../babylon';
import { blockBytes, type Family, type Kind } from './blocks';
import { readRelief } from './normals';
import { free, HEAD, headOf, MARK, type Answer, type Job } from './pack';
import { enable, trial } from './trial';

/** Name the engine knows squeezed pictures by. */
export const SQUEEZED = '.fl4';
/** The same formats for colours that are stored as sRGB. */
const SRGB: Record<number, number> = { 0x93b0: 0x93d0, 0x8e8c: 0x8e8d };
/** Workers nobody needs any more are sent home after this many seconds. */
const REST = 4;

export const isSqueezed = (d: unknown): d is Uint8Array => d instanceof Uint8Array && d.byteLength > HEAD && d.byteOffset % 4 === 0 && new Uint32Array(d.buffer, d.byteOffset, 1)[0] === MARK;

interface Order {
  job: Job;
  done(d: Uint8Array): void;
  fail(e: Error): void;
}

class Pictures {
  family: Family | null = null;
  /** For the render overlay and tools: how many pictures were squeezed, and how many failed. */
  readonly count = { squeezed: 0, plain: 0, texels: 0, ms: 0 };
  private readonly size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
  private free: Worker[] = [];
  private busy = new Map<Worker, Order>();
  private queue: Order[] = [];
  private seq = 1;
  private rest: ReturnType<typeof setTimeout> | null = null;
  private bytes = new WeakMap<InternalTexture, number>();
  private fits = new WeakMap<InternalTexture, [number, number]>();

  /** Asks the graphics card what it can read. `?pics=off|astc|bc` overrides it for tests. */
  start(gl: WebGL2RenderingContext): void {
    readRelief();
    const wish = new URLSearchParams(location.search).get('pics');
    if (wish === 'off' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined' || typeof Worker === 'undefined') return;
    for (const f of (wish === 'astc' ? ['astc'] : ['bc', 'astc']) as Family[])
      if (enable(gl, f) && trial(f)) {
        this.family = f;
        break;
      }
    if (!this.family) {
      console.info('[pictures] no block format this device reads correctly: plain pictures');
      return;
    }
    registerTextureLoader(SQUEEZED, () => ({
      supportCascades: false,
      loadCubeData: () => {
        throw new Error('squeezed pictures are flat');
      },
      loadData: (data: ArrayBufferView, texture: InternalTexture, callback: (w: number, h: number, mips: boolean, compressed: boolean, done: () => void, failed?: boolean) => void) => {
        const head = headOf(data), { w, h, levels } = head;
        callback(w, h, levels > 1, true, () => {
          const format = (texture._useSRGBBuffer && SRGB[head.format]) || head.format;
          // room for all sizes at once: written one by one, some drivers keep two copies for a while
          gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
          let at = HEAD;
          for (let i = 0; i < levels; i++) {
            const lw = Math.max(1, w >> i), lh = Math.max(1, h >> i), n = blockBytes(lw, lh);
            gl.compressedTexSubImage2D(gl.TEXTURE_2D, i, 0, 0, lw, lh, format, new Uint8Array(data.buffer, data.byteOffset + at, n));
            at += n;
          }
          this.bytes.set(texture, at - HEAD);
          this.fits.set(texture, head.fit);
          free(data.buffer);
        });
      },
    }));
  }

  /** Memory of a texture on the graphics card. */
  sizeOf(t: BaseTexture): number {
    const it = t.getInternalTexture();
    return it ? this.bytes.get(it) ?? it.width * it.height * (it.generateMipMaps ? 16 / 3 : 4) : 0;
  }

  /** Which part of a texture is the picture, across and up: exact ones are filled up to whole blocks. */
  fitOf(t: BaseTexture | null): [number, number] {
    const it = t?.getInternalTexture();
    return (it && this.fits.get(it)) ?? [1, 1];
  }

  /**
   * Loads a picture file. The texture can be used at once and fills itself; `ready` tells when. No kind: left as it is.
   * `exact`: no smaller sizes, and no texel is moved (see fitOf). `format`: how one that is left as it is lies on the graphics card.
   * `srgb`: the graphics card itself turns its colours into light, as it does for the pictures inside models.
   */
  load(scene: Scene, url: string, kind: Kind | null, o: { flip?: boolean; max?: number; exact?: boolean; format?: number; srgb?: boolean } = {}): { texture: Texture; ready: Promise<Texture> } {
    const flip = o.flip ?? true;
    return this.fill(scene, url, kind && (() => this.squeeze(new URL(url, document.baseURI).href, kind, { ...o, flip })), flip, true, !o.exact, o.format, o.srgb);
  }

  /** The same for pixels painted by code (first row at the bottom). */
  paint(scene: Scene, name: string, px: Uint8Array, w: number, h: number, kind: Kind): { texture: Texture; ready: Promise<Texture> } {
    return this.fill(scene, name, () => this.squeeze({ px, w, h }, kind, { flip: false }), false, false, true);
  }

  /** A picture drawn by code. Unlike the engine's own way no canvas is kept for it. */
  draw(scene: Scene, name: string, w: number, h: number, kind: Kind, art: (g: CanvasRenderingContext2D) => void): Texture {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    art(g);
    const top = g.getImageData(0, 0, w, h).data, px = new Uint8Array(top.length);
    cv.width = cv.height = 0;
    for (let y = 0; y < h; y++) px.set(top.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
    if (!this.family) {
      const t = RawTexture.CreateRGBATexture(px, w, h, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
      t.name = name;
      return t;
    }
    const { texture, ready } = this.paint(scene, name, px, w, h, kind);
    ready.catch((e) => console.warn('[pictures]', e));
    return texture;
  }

  private fill(scene: Scene, url: string, make: (() => Promise<Uint8Array>) | null, flip: boolean, file: boolean, mips: boolean, format?: number, srgb = false): { texture: Texture; ready: Promise<Texture> } {
    let texture!: Texture, local = '';
    const ready = new Promise<Texture>((res, rej) => {
      texture = new Texture(null, scene, {
        noMipmap: !mips,
        invertY: flip,
        samplingMode: mips ? Texture.TRILINEAR_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE,
        format,
        useSRGBBuffer: srgb,
        onLoad: () => {
          forget(texture);
          res(texture);
        },
        onError: (m) => rej(new Error(`${url}: ${m ?? 'cannot be read'}`)),
      });
      texture.name = url;
      const plain = () => {
        this.count.plain++;
        if (!file) return rej(new Error(`${url}: could not be squeezed`));
        // the engine would give up at the first hiccup of the line
        getFile(url).then((b) => texture.updateURL((local = URL.createObjectURL(b))), rej);
      };
      if (!this.family || !make) plain();
      else
        make().then(
          (d) => texture.updateURL(url, d as unknown as string, undefined, SQUEEZED),
          (e) => {
            // what did not arrive in three tries does not come this way either
            if (e instanceof FileLost) return rej(e);
            console.warn('[pictures] left as it is:', url, e);
            plain();
          },
        );
    }).finally(() => URL.revokeObjectURL(local));
    return { texture, ready };
  }

  /** Unpacks, shrinks and squeezes a picture in a worker. */
  squeeze(src: Job['src'], kind: Kind, o: { flip?: boolean; max?: number; exact?: boolean } = {}): Promise<Uint8Array> {
    if (!this.family) return Promise.reject(new Error('no block format'));
    const job: Job = { id: this.seq++, src, kind, family: this.family, flip: o.flip ?? false, max: o.max ?? 4096, exact: o.exact ?? false };
    return new Promise((done, fail) => {
      this.queue.push({ job, done, fail });
      this.next();
    });
  }

  private next(): void {
    if (this.rest) clearTimeout(this.rest);
    this.rest = null;
    while (this.queue.length) {
      const w = this.free.pop() ?? (this.busy.size < this.size ? this.hire() : null);
      if (!w) return;
      const o = this.queue.shift()!, s = o.job.src;
      this.busy.set(w, o);
      w.postMessage(o.job, typeof s === 'object' && 'px' in s ? [s.px.buffer] : []);
    }
    if (!this.busy.size && this.free.length)
      this.rest = setTimeout(() => {
        for (const w of this.free) w.terminate();
        this.free = [];
      }, REST * 1000);
  }

  private hire(): Worker {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const finish = (then: (o: Order) => void, again: boolean) => {
      const o = this.busy.get(w);
      this.busy.delete(w);
      if (again) this.free.push(w);
      else w.terminate();
      if (o) then(o);
      this.next();
    };
    w.onmessage = (e: MessageEvent<Answer>) =>
      finish((o) => {
        const { data, error = 'no answer', lost } = e.data;
        if (!data) return o.fail(lost ? new FileLost(String(o.job.src), error, lost.final) : new Error(error));
        this.count.squeezed++;
        o.done(data);
      }, true);
    w.onerror = (e) => {
      e.preventDefault();
      finish((o) => o.fail(new Error(e.message || 'worker failed')), false);
    };
    return w;
  }
}

/** The engine keeps the file next to the texture, in case it has to load it once more. */
export function forget(t: Texture): void {
  (t as unknown as { _buffer: unknown })._buffer = null;
  const it = t.getInternalTexture() as unknown as { _buffer?: { close?: () => void } | null } | null;
  if (!it) return;
  it._buffer?.close?.();
  it._buffer = null;
}

export const pictures = new Pictures();
