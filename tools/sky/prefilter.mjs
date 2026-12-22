/**
 * Prefilters the light panoramas of tools/sky/build.py into Babylon .env files (roughness mip chain
 * and spherical harmonics), so that the game does not have to do it on the player's device.
 *   node tools/sky/prefilter.mjs <work dir> <out dir> [--size 128] [ids…]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const si = args.indexOf('--size');
const size = si < 0 ? 128 : +args.splice(si, 2)[1];
const [work, out, ...ids] = args;
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '../..'), port = 5207;
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: path.join(root, 'apps/game-client'), stdio: 'ignore' });
process.on('exit', () => srv.kill());
const url = `http://127.0.0.1:${port}/sky-lab.html`;
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(url)).ok) break; } catch { await new Promise((r) => setTimeout(r, 150)); }
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message.slice(0, 300)));
await page.goto(url);
await page.waitForFunction(() => window.__sky, null, { timeout: 120000 });
for (const f of readdirSync(work).filter((f) => f.endsWith('_ibl.hdr'))) {
  const id = f.replace('_ibl.hdr', '');
  if (ids.length && !ids.includes(id)) continue;
  const b64 = await page.evaluate(([d, s]) => window.__sky.convert(d, s), [readFileSync(path.join(work, f)).toString('base64'), size]);
  const buf = Buffer.from(b64, 'base64');
  writeFileSync(path.join(out, `${id}.env`), buf);
  console.log(id, (buf.length / 1024).toFixed(0), 'KB');
}
await browser.close();
process.exit(0);
