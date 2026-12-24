import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { COSMETICS, WEAPONS } from '@frontline/game-core';

const DIR = 'apps/game-client/public/assets/camos/';

describe('camos', () => {
  const camos = COSMETICS.filter((c) => c.kind === 'camo');

  it('each has its picture, and no two are the same', async () => {
    const all = camos.map((c) => readFileSync(`${DIR}${c.id.replace('camo_', '')}.webp`).toString('base64'));
    expect(camos.length).toBeGreaterThan(9);
    expect(new Set(all).size).toBe(camos.length);
  });

  it('every weapon has parts that take one, and parts that stay bare metal', () => {
    for (const id of Object.keys(WEAPONS)) {
      const b = readFileSync(`apps/game-client/public/assets/weapons/w_${id}.glb`), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { materials: { name: string }[] };
      // engine/paint.ts goes by these names
      expect(json.materials.map((m) => m.name).sort(), id).toEqual([`mat_wpn_body_${id}`, `mat_wpn_metal_${id}`]);
    }
  });

  it('runs on over its edges without a seam', async () => {
    for (const c of camos) {
      const { data, info } = await sharp(`${DIR}${c.id.replace('camo_', '')}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { width: w, height: h } = info;
      expect([w, h], c.id).toEqual([512, 512]);
      const at = (x: number, y: number, k: number) => data[(((y + h) % h) * w + ((x + w) % w)) * 3 + k]!;
      // how much the four rows before a line differ from the four behind it (packing blurs single steps inside the picture, not at its edges)
      const step = (i: number, n: number, of: (a: number, b: number, k: number) => number) => {
        let s = 0;
        for (let b = 0; b < n; b++) for (let k = 0; k < 3; k++) s += Math.abs([0, 1, 2, 3].reduce((t, d) => t + of(i - d, b, k) - of(i + 1 + d, b, k), 0)) / 4;
        return s / n / 3;
      };
      for (const [name, of, len, n] of [['across', at, w, h], ['up', (a: number, b: number, k: number) => at(b, a, k), h, w]] as const) {
        const usual = Math.max(...Array.from({ length: len / 8 - 1 }, (_, i) => step(i * 8 + 7, n, of)));
        expect(step(len - 1, n, of), `${c.id} ${name}`).toBeLessThan(usual * 1.1 + 0.5);
      }
    }
  });
});
