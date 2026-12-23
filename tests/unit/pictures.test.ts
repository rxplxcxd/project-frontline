import { describe, expect, it } from 'vitest';
import type { Family, Kind } from '../../apps/game-client/src/engine/pictures/blocks';
import { HEAD, headOf, pack, packExact } from '../../apps/game-client/src/engine/pictures/pack';
import { readBack } from './readBlocks';

// The blocks are read back by a reader written after the standards (readBlocks.ts), not by the encoder's own tables.
// What a real graphics card makes of them: tests/browser/pictures.mjs.

let seed = 7;
const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296;
type Paint = (x: number, y: number) => [number, number, number, number?];
const picture = (w: number, h: number, f: Paint) => {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const [r, g, b, a = 255] = f(x, y);
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
    px[i + 3] = a;
  }
  return px;
};
/** Signal to noise in dB over the channels that count: where each is in the picture, and where in the blocks. */
function noise(px: Uint8Array, w: number, back: { w: number; h: number; px: Float32Array }, channels: [number, number][]): number {
  let e = 0, n = 0;
  for (let y = 0; y < back.h; y++) for (let x = 0; x < back.w; x++) for (const [c, at] of channels) {
    const d = px[(y * w + x) * 4 + c]! - back.px[(y * back.w + x) * 4 + at]!;
    e += d * d;
    n++;
  }
  return 10 * Math.log10(65025 / (e / n + 1e-9));
}

const SCENES: Record<string, { kind: Kind; paint: Paint; least: number }> = {
  'one colour': { kind: 'colour', paint: () => [93, 17, 201], least: 48 },
  'a slow gradient': { kind: 'colour', paint: (x, y) => [x * 2, y * 2, 255 - x - y], least: 44 },
  'two colours with a hard edge': { kind: 'colour', paint: (x, y) => (x * 3 + y > 90 ? [230, 120, 20] : [12, 30, 44]), least: 40 },
  'grey grain': { kind: 'colour', paint: () => { const v = 90 + rnd() * 50; return [v, v * 0.96, v * 0.9]; }, least: 38 },
  'leaves cut out of nothing': { kind: 'alpha', paint: (x, y) => ((x >> 2) + (y >> 2)) % 3 ? [60, 120, 40, 255] : [60, 120, 40, 0], least: 40 },
  'a relief': { kind: 'normal', paint: (x, y) => [128 + 60 * Math.sin(x / 5), 128 + 60 * Math.cos(y / 7), 220], least: 40 },
};

describe.each(['astc', 'bc'] as Family[])('squeezed pictures, %s', (family) => {
  it.each(Object.entries(SCENES))('%s', (_, s) => {
    const px = picture(64, 64, s.paint), d = pack(new Uint8Array(px), 64, 64, s.kind, family), head = headOf(d);
    expect(head).toMatchObject({ w: 64, h: 64, levels: 7, fit: [1, 1] });
    // of a relief only two directions are kept; ASTC has the second in its alpha, which gets weights of its own
    const channels: [number, number][] = s.kind === 'normal' ? [[0, 0], [1, family === 'astc' ? 3 : 1]] : [[0, 0], [1, 1], [2, 2], ...(s.kind === 'alpha' ? [[3, 3] as [number, number]] : [])];
    expect(noise(px, 64, readBack(d), channels)).toBeGreaterThan(s.least);
  });

  it('smaller sizes show the same picture', () => {
    const px = picture(64, 64, (x) => (x < 32 ? [200, 40, 40] : [40, 40, 200])), d = pack(px, 64, 64, 'colour', family);
    for (let l = 0; l < 6; l++) {
      const b = readBack(d, l);
      expect([b.w, b.h]).toEqual([64 >> l, 64 >> l]);
      expect(b.px[0]!).toBeGreaterThan(150);
      expect(b.px[(b.w - 1) * 4]!).toBeLessThan(90);
    }
  });

  it('an exact picture of any size stays where it is, and its edge goes on to whole blocks', () => {
    for (const [w, h] of [[64, 64], [61, 130], [30, 257], [5, 3]] as const) {
      const paint: Paint = (x, y) => [60 + 90 * Math.sin(x / 9) ** 2, 40 + (y % 128), 128];
      const all = picture(w, h, paint), d = packExact(w, h, (y, rows, W) => {
        const part = new Uint8Array(rows * W * 4);
        for (let r = 0; r < rows; r++) part.set(all.subarray((y + r) * w * 4, (y + r + 1) * w * 4), r * W * 4);
        return part;
      }, 'colour', family), head = headOf(d), b = readBack(d);
      expect(head.levels).toBe(1);
      expect([head.w % 4, head.h % 4]).toEqual([0, 0]);
      expect([Math.round(head.fit[0] * head.w), Math.round(head.fit[1] * head.h)], 'where the picture ends').toEqual([w, h]);
      expect(d.byteLength).toBe(HEAD + head.w * head.h);
      let worst = 0;
      for (let y = 0; y < head.h; y++) for (let x = 0; x < head.w; x++) for (let c = 0; c < 3; c++) {
        const want = all[(Math.min(y, h - 1) * w + Math.min(x, w - 1)) * 4 + c]!;
        worst = Math.max(worst, Math.abs(want - b.px[(y * head.w + x) * 4 + c]!));
      }
      expect(worst, `${w}x${h}`).toBeLessThan(12);
    }
  });
});
