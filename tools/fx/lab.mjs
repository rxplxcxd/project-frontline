/**
 * Pictures of effects and hands at exact moments on a real map (page: apps/game-client/fx-lab.html).
 *   node tools/fx/lab.mjs --out dir [--map blackwater] [--size 1280x590] [--q "variant=…&quality=…"] '<name>={"do":"frag","cam":[x,z,yaw,pitch,eye],"at":6,"t":0.1}' …
 */
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const out = path.resolve(opt('out', '.asset-cache/fx'));
const port = Number(opt('port', 5201));
const [w, h] = opt('size', '1280x590').split('x').map(Number);
const map = opt('map', 'blackwater');
const extra = opt('q', '');
await mkdir(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: path.join(root, 'apps/game-client'), stdio: 'ignore' });
process.on('exit', () => srv.kill());
const url = `http://127.0.0.1:${port}/fx-lab.html?map=${map}&${extra}`;
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(url)).ok) break;
  } catch {
    await new Promise((r) => setTimeout(r, 150));
  }
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
let bad = 0;
page.on('pageerror', (e) => (bad++, console.log('page error:', e.message.slice(0, 400))));
page.on('console', (c) => c.type() === 'error' && console.log('console:', c.text().slice(0, 400)));
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__fx, null, { timeout: 240000 });
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const a of args) {
  const i = a.indexOf('=');
  const name = a.slice(0, i);
  const png = await page.evaluate(async (s) => {
    await window.__fx.shot(s);
    // read back in the same task as the render, before the browser clears the canvas
    window.__fx.render(1);
    return document.getElementById('render').toDataURL('image/jpeg', 0.92);
  }, JSON.parse(a.slice(i + 1)));
  await (await import('node:fs/promises')).writeFile(path.join(out, `${name}.jpg`), Buffer.from(png.split(',')[1], 'base64'));
}
console.log(`${args.length} pictures in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${bad} page errors`);
await browser.close();
srv.kill();
process.exit(bad ? 1 : 0);
