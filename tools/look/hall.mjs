/**
 * Pictures of the menu's hall as the game draws it, without the game around it.
 * With --scene 1 the way the menu shows it: with the weapon on the bench, the operator and the live camera
 * (views are then places; "place!js" runs something there first, "place:tall" is an upright picture).
 *   node tools/look/hall.mjs --out dir [--scene 1] [--size 960x540] [--q pc-high] [--port 5211] [--expose 1.5] [--set "js"] [--part 1..8] [--eval "js whose result is printed"] <view | name=x,y,z,yaw,pitch,fov | view:tall> …
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), opt = {}, views = [];
for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (opt[args[i].slice(2)] = args[++i]) : views.push(args[i]);
const [w, h] = (opt.size ?? '960x540').split('x').map(Number), port = +(opt.port ?? 5211), out = opt.out ?? 'hall-pictures';
mkdirSync(out, { recursive: true });
const root = path.resolve(import.meta.dirname, '../..');
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: path.join(root, 'apps/game-client'), stdio: 'ignore' });
process.on('exit', () => srv.kill());
const url = `http://127.0.0.1:${port}/hall-lab.html?assumeGpu=1&q=${opt.q ?? 'pc-high'}&expose=${opt.expose ?? 1.5}${opt.scene ? '&scene=1' : ''}${opt.pics ? `&pics=${opt.pics}` : ''}`;
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(url)).ok) break; } catch { await new Promise((r) => setTimeout(r, 150)); }
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(opt.dpr ?? 1) });
page.on('pageerror', (e) => console.log('page error:', e.message.slice(0, 600)));
page.on('console', (m) => {
  if (!['error', 'warning'].includes(m.type()) || /GPU stall|GroupMarker/.test(m.text())) return;
  console.log(m.type(), m.text().slice(0, 900));
  // nothing gets ready with a shader that cannot be built
  if (/SHADER ERROR/.test(m.text())) setTimeout(() => process.exit(1), 1500);
});
await page.goto(url);
await page.waitForFunction(() => document.title === 'hall ready', null, { timeout: 280000 });
console.log(await page.evaluate(() => `loaded in ${(window.__hall.took / 1000).toFixed(1)} s, ${window.__hall.hall.meshes.length} meshes`));
if (opt.set) await page.evaluate(opt.set);
if (opt.part) await page.evaluate((n) => (window.__hall.hall.part = n), +opt.part);
for (const v of opt.scene ? views : []) {
  const [head, js] = [v.split('!')[0], v.split('!').slice(1).join('!')], [name, place] = head.includes('=') ? head.split('=') : [head.replace(':', '-'), head], [id, tall] = place.split(':');
  await page.setViewportSize(tall ? { width: Math.round(h * 0.5), height: h } : { width: w, height: h });
  const t = await page.evaluate(async ([id, js]) => {
    const H = window.__hall;
    H.r.engine.resize();
    await H.go(id);
    if (js) await (0, eval)(`(async (H) => { ${js} })`)(H);
    await H.settle(14);
    return [H.frame(2), H.draws(), document.getElementById('render').toDataURL('image/png')];
  }, [id, js]);
  writeFileSync(path.join(out, `${name}.png`), Buffer.from(t[2].split(',')[1], 'base64'));
  console.log(name, `${t[0].toFixed(0)} ms a frame, ${t[1]} meshes drawn`);
}
for (const v of opt.scene ? [] : views) {
  const [name, at] = v.split('='), [id, tall] = name.split(':');
  if (tall) await page.setViewportSize({ width: Math.round(h * 0.5), height: h });
  else await page.setViewportSize({ width: w, height: h });
  const t = await page.evaluate(([id, tall, at]) => {
    const H = window.__hall;
    if (at) { const [x, y, z, yaw, pitch, fov] = at.split(',').map(Number); H.go({ at: [x, y, z], yaw, pitch, fov }); } else H.go(id, !!tall);
    H.r.engine.resize();
    return [H.frame(2), H.draws(), document.getElementById('render').toDataURL('image/png')];
  }, [id, tall, at]);
  writeFileSync(path.join(out, `${id}${tall ? '-tall' : ''}.png`), Buffer.from(t[2].split(',')[1], 'base64'));
  console.log(id, tall ?? '', `${t[0].toFixed(0)} ms a frame, ${t[1]} meshes drawn`);
}
if (opt.eval) console.log(JSON.stringify(await page.evaluate(opt.eval), null, 1));
await browser.close();
process.exit(0);
