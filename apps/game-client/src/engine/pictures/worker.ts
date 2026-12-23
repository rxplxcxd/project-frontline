/// <reference lib="webworker" />
import { FileLost, getFile } from '../../core/files';
import type { Family, Kind } from './blocks';
import { free, pack, packExact, type Answer, type Job } from './pack';

/** One canvas for all pictures: a new one each time would keep its memory until the next clean-up. */
let cx: OffscreenCanvasRenderingContext2D | null = null;
function room(w: number, h: number): OffscreenCanvasRenderingContext2D {
  cx ??= new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  const cv = cx.canvas;
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  cx.globalCompositeOperation = 'copy';
  cx.imageSmoothingQuality = 'high';
  return cx;
}
const open = async (src: string | Blob) => createImageBitmap(typeof src === 'string' ? await getFile(src) : src, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

async function exact(src: string | Blob, kind: Kind, family: Family, flip: boolean): Promise<Uint8Array> {
  const bmp = await open(src), W = bmp.width, H = bmp.height;
  const data = packExact(W, H, (y, rows, w) => {
    const g = room(w, rows);
    g.setTransform(1, 0, 0, flip ? -1 : 1, 0, flip ? H - y : -y);
    g.drawImage(bmp, 0, 0);
    return new Uint8Array(g.getImageData(0, 0, w, rows).data.buffer);
  }, kind, family);
  bmp.close();
  return data;
}

async function pixels(src: string | Blob, max: number, flip: boolean): Promise<{ px: Uint8Array; w: number; h: number }> {
  const bmp = await open(src);
  // whole blocks only
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), whole = (v: number) => Math.max(4, Math.round((v * k) / 4) * 4);
  const w = whole(bmp.width), h = whole(bmp.height);
  const g = room(w, h);
  g.setTransform(1, 0, 0, flip ? -1 : 1, 0, flip ? h : 0);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { px: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), w, h };
}

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, src, kind, family, flip, max } = e.data, me = self as unknown as Worker;
  try {
    const file = typeof src === 'string' || src instanceof Blob;
    let data: Uint8Array;
    if (file && e.data.exact) data = await exact(src, kind, family, flip);
    else {
      const p = file ? await pixels(src, max, flip) : src;
      data = pack(p.px, p.w, p.h, kind, family);
      free(p.px.buffer);
    }
    me.postMessage({ id, data } satisfies Answer, [data.buffer]);
  } catch (err) {
    me.postMessage({ id, error: (err as Error)?.message ?? String(err), lost: err instanceof FileLost ? { final: err.final } : undefined } satisfies Answer);
  }
};
