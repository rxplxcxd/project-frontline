#!/usr/bin/env node
/**
 * Builds the textures of the shared library materials from CC0 Poly Haven scans.
 *
 * The flat-coloured library models carry their colour (and baked occlusion) in vertex colours,
 * so these textures only add what is missing: grain, weave, scratches and roughness. The scan's
 * albedo is turned into a neutral multiplier (its own colour and large stains divided out).
 *
 *   node tools/asset-manager/lib-materials.mjs
 *   -> apps/game-client/public/assets/textures/lib/<class>_{a,n,m}.webp
 */
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { CACHE, ROOT } from './lib/store.mjs';

const SIZE = 512;
/** class -> scan, contrast of the albedo grain, roughness target (mean) and spread, metal 0/1 */
const SETS = {
  metal: { scan: 'metal_plate_02', grain: 0.3, rough: 0.4, spread: 0.3, metal: 1 },
  darkmetal: { scan: 'rusty_metal_04', grain: 0.22, rough: 0.5, spread: 0.28, metal: 0.9 },
  paint: { scan: 'blue_metal_plate', grain: 0.16, rough: 0.42, spread: 0.3, metal: 0.05 },
  plastic: { scan: 'weathered_pvc_tank', grain: 0.22, rough: 0.55, spread: 0.35, metal: 0 },
  wood: { scan: 'oak_veneer_01', grain: 1.5, rough: 0.6, spread: 0.8, metal: 0 },
  fabric: { scan: 'hessian_230', grain: 0.75, rough: 0.92, spread: 0.4, metal: 0 },
  leather: { scan: 'leather_white', grain: 0.9, rough: 0.55, spread: 0.8, metal: 0 },
  stone: { scan: 'concrete_floor_02', grain: 1, rough: 0.88, spread: 0.6, metal: 0 },
  paper: { scan: 'painted_plaster_wall', grain: 0.35, rough: 0.9, spread: 0.3, metal: 0 },
};
const out = join(ROOT, 'apps/game-client/public/assets/textures/lib');
mkdirSync(out, { recursive: true });
let total = 0;
for (const [cls, s] of Object.entries(SETS)) {
  const t = join(CACHE, `polyhaven__${s.scan}`, 'textures');
  const pick = (k) => [`${s.scan}_${k}_1k.jpg`].map((f) => join(t, f)).find(existsSync);
  const grey = async (p, ch) => {
    let im = sharp(p).resize(SIZE, SIZE).removeAlpha();
    im = ch === undefined ? im.greyscale() : im.extractChannel(ch);
    return Float32Array.from(await im.raw().toBuffer());
  };
  const low = async (a) => {
    // wrap-around blur: repeat the tile so the large-scale part stays seamless
    const b = Buffer.from(Uint8Array.from(a));
    const big = await sharp({ create: { width: SIZE * 3, height: SIZE * 3, channels: 3, background: '#808080' } }).composite([{ input: await sharp(b, { raw: { width: SIZE, height: SIZE, channels: 1 } }).png().toBuffer(), tile: true, gravity: 'northwest' }]).png().toBuffer();
    return Float32Array.from(await sharp(big).greyscale().blur(48).extract({ left: SIZE, top: SIZE, width: SIZE, height: SIZE }).raw().toBuffer());
  };
  const a = await grey(pick('diff')), al = await low(a);
  const px = SIZE * SIZE, alb = Buffer.alloc(px);
  for (let i = 0; i < px; i++) alb[i] = Math.max(60, Math.min(255, 226 * (1 + ((a[i] - al[i]) / Math.max(24, al[i])) * s.grain)));
  const rp = pick('arm') ?? pick('rough');
  const r = await grey(rp, pick('arm') ? 1 : undefined), rl = await low(r);
  const m = Buffer.alloc(px * 3);
  for (let i = 0; i < px; i++) {
    m[i * 3] = 255;
    m[i * 3 + 1] = Math.max(20, Math.min(255, s.rough * 255 + (r[i] - rl[i]) * s.spread));
    m[i * 3 + 2] = s.metal * 255;
  }
  const w = (k, im, q) => im.webp({ quality: q, effort: 6 }).toFile(join(out, `${cls}_${k}.webp`));
  await w('a', sharp(alb, { raw: { width: SIZE, height: SIZE, channels: 1 } }).toColourspace('srgb'), 80);
  await w('m', sharp(m, { raw: { width: SIZE, height: SIZE, channels: 3 } }), 78);
  const n = pick('nor_gl');
  if (n) await w('n', sharp(n).resize(SIZE, SIZE).removeAlpha(), 84);
  const kb = ['a', 'n', 'm'].map((k) => join(out, `${cls}_${k}.webp`)).filter(existsSync).reduce((q, f) => q + statSync(f).size, 0) / 1000;
  total += kb;
  console.log(`${cls.padEnd(10)} ${s.scan.padEnd(22)} ${kb.toFixed(0)} KB${n ? '' : ' (no normal map in the scan)'}`);
}
console.log(`total ${total.toFixed(0)} KB`);
