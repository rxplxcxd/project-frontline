#!/usr/bin/env node
/**
 * Loads every library file in the game's own loader (headless Chromium), renders it from three
 * angles and lays the pictures out on contact sheets for review.
 *
 *   node tools/asset-manager/preview.mjs [--only prefix|id,id] [--shard 0/2] [--sheet 40] [--lod 1] [--out dir]
 *
 * Single pictures are cached in .asset-cache/preview/; load results go to .asset-cache/preview/<id>.json.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import sharp from 'sharp';
import { createServer } from 'vite';
import { CACHE, ROOT } from './lib/store.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const [k, n] = opt('shard', '0/1').split('/').map(Number);
const only = opt('only'), per = Number(opt('sheet', 40)), lod = Number(opt('lod', 0));
const PV = join(CACHE, 'preview'), OUT = opt('out', PV);
mkdirSync(PV, { recursive: true });
mkdirSync(OUT, { recursive: true });
const LIB = join(ROOT, 'apps/game-client/public/assets/lib');
let ids = JSON.parse(readFileSync(join(ROOT, 'content/assets/plan.json'), 'utf8')).assets.map((a) => a.id).filter((id) => existsSync(join(LIB, `${id}.glb`)));
if (only) ids = only.includes(',') || ids.includes(only) ? ids.filter((i) => only.split(',').includes(i)) : ids.filter((i) => i.startsWith(only));
const mine = ids.filter((_, i) => i % n === k);
const pic = (id) => join(PV, `${id}${lod ? '_lod' + lod : ''}.jpg`);
const stale = (id) => !existsSync(pic(id)) || statSync(pic(id)).mtimeMs < statSync(join(LIB, `${id}.glb`)).mtimeMs;
const todo = mine.filter((id) => args.includes('--force') || stale(id));
if (todo.length) {
  const server = await createServer({ configFile: join(ROOT, 'apps/game-client/vite.config.ts'), root: join(ROOT, 'apps/game-client'), server: { port: 5190 + k, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error', cacheDir: join(CACHE, `vite-preview-${k}`) });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const url = `http://127.0.0.1:${server.config.server.port}/dev/assets.html`;
  let page;
  const fresh = async () => {
    await page?.close();
    page = await browser.newPage({ viewport: { width: 480, height: 160 } });
    page.on('pageerror', (e) => console.log('page error:', e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.ready, null, { timeout: 180000 });
  };
  await fresh();
  let i = 0, bad = 0;
  const t0 = Date.now();
  for (const id of todo) {
    if (++i % 120 === 0) await fresh(); // a new page returns all GPU memory
    let r;
    try {
      r = await page.evaluate(([a, b]) => window.showAsset(a, b), [id, lod]);
    } catch (e) {
      r = { error: String(e.message).slice(0, 200) };
      await fresh();
    }
    if (r.error) (bad++, console.log(`FAIL ${id}: ${r.error}`));
    else writeFileSync(pic(id), Buffer.from(r.png.split(',')[1], 'base64'));
    writeFileSync(join(PV, `${id}.json`), JSON.stringify({ ok: !r.error, error: r.error ?? null, triangles: r.tris, draws: r.draws, dims: r.dims, at: new Date().toISOString() }));
  }
  await browser.close();
  await server.close();
  console.log(`preview ${k}/${n}: ${todo.length} rendered, ${bad} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
}
if (opt('sheets', 'yes') !== 'no') {
  const cols = 4, W = 390, H = 130;
  for (let s = 0; s * per < mine.length; s++) {
    const part = mine.slice(s * per, (s + 1) * per);
    const layers = [];
    for (const [i, id] of part.entries()) {
      const left = (i % cols) * W, top = Math.floor(i / cols) * (H + 16);
      if (existsSync(pic(id))) layers.push({ input: await sharp(pic(id)).resize(W, H).toBuffer(), left, top: top + 16 });
      layers.push({ input: Buffer.from(`<svg width="${W}" height="16"><rect width="${W}" height="16" fill="#111"/><text x="3" y="12" font-size="11" font-family="sans-serif" fill="#ffe27a">${id}</text></svg>`), left, top });
    }
    const f = join(OUT, `sheet_${(only ?? 'all').replace(/[^a-z0-9_]/gi, '').slice(0, 20)}${n > 1 ? `_${k}` : ''}_${String(s).padStart(2, '0')}.jpg`);
    await sharp({ create: { width: cols * W, height: Math.ceil(part.length / cols) * (H + 16), channels: 3, background: '#111' } }).composite(layers).jpeg({ quality: 82 }).toFile(f);
  }
}
