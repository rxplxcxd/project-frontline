/**
 * Pictures of the HUD over real game scenes: the actual components with invented match states.
 *   node tools/hud/lab.mjs [--out dir] [--bg dir] [--port n] <name>=<query>@<w>x<h>[*dpr] …
 * `--bg` holds <name>.jpg (scenes without HUD) and <map>-mm.json (minimap image), see tools/world/look.mjs.
 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const out = path.resolve(opt('out', 'documentation/hud'));
const bg = path.resolve(opt('bg', 'tools/hud/scenes'));
const port = Number(opt('port', 5199));
void createServer;
await mkdir(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: path.join(root, 'apps/game-client'), stdio: 'ignore' });
const stop = () => srv.kill();
process.on('exit', stop);
const url = `http://127.0.0.1:${port}/hud-lab.html`;
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(url)).ok) break;
  } catch {
    await new Promise((r) => setTimeout(r, 150));
  }
}
const browser = await chromium.launch();
let bad = 0;
const jobs = args.map((a) => /^([^=]+)=(.*)@(\d+)x(\d+)(?:\*([\d.]+))?$/.exec(a) ?? (console.error('bad job', a), process.exit(1)));
async function run(m) {
  const [, name, query, w, h, dpr] = m;
  const touch = !/device=(kbm|gamepad)/.test(query);
  const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(dpr ?? 2), hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    bad++;
    console.log(`${name}: ${e.message}`);
  });
  page.on('console', (c) => c.type() === 'error' && console.log(`${name}: ${c.text().slice(0, 300)}`));
  await page.route('**/lab/*', async (r) => {
    const f = path.join(bg, path.basename(new URL(r.request().url()).pathname));
    const type = f.endsWith('.json') ? 'application/json' : 'image/jpeg';
    await r.fulfill({ body: await readFile(f), contentType: type });
  });
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => window.__lab, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(Number(new URLSearchParams(query).get('wait') ?? 700));
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  await ctx.close();
}
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(run));
await browser.close();
stop();
console.log(`${jobs.length} pictures in ${path.relative(process.cwd(), out)}${bad ? `, ${bad} page errors` : ''}`);
process.exit(bad ? 1 : 0);
