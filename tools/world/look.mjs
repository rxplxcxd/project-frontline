/**
 * Pictures of places on Meridian Island, for checking interiors and yards by eye.
 *
 *   node tools/world/look.mjs [--out dir] [--w 1280 --h 720] [--quality high] <view> …
 *
 * A view is `room:<theme>[#n]` (stands in a free corner of the n-th room of that use and looks
 * across it), `site:<number>.<floor>[#n]` (the n-th room of that floor) or `x,z,yaw[,pitch[,y]]`.
 * Needs a finished client build (apps/game-client/dist).
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { startPreview } from '../../tests/browser/preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const out = resolve(opt('out', 'tests/browser/out/look')), w = +opt('w', 1280), h = +opt('h', 720), quality = opt('quality', undefined), port = +opt('port', 4190), wait = +opt('wait', 2500);
mkdirSync(out, { recursive: true });
const preview = await startPreview(port);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
page.on('crash', () => console.log('the page crashed'));
browser.on('disconnected', () => console.log('browser gone'));
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => /error|warning/.test(m.type()) && !/favicon|GPU stall/.test(m.text()) && console.log('console:', m.text().slice(0, 300)));
try {
  await page.addInitScript((s) => localStorage.setItem('frontline.settings.v1', JSON.stringify(s)), { quality, map: 'meridian_island' });
  await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  if (await page.$('.modal input[type=text]')) {
    await page.fill('.modal input[type=text]', 'Look');
    await page.click('.modal .btn.primary');
    await page.waitForTimeout(500);
  }
  await page.click('.play-cta .btn.primary');
  await page.waitForFunction(() => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === 'meridian_island', null, { timeout: 300000 });
  if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
  for (const v of args) {
    const at = await page.evaluate((v) => {
      const map = window.__frontline.stage.map;
      let m;
      if ((m = /^(room|site):([^#]+)(?:#(\d+))?$/.exec(v))) {
        const list = map.rooms.filter((r) => (m[1] === 'room' ? r.theme === m[2] : `${r.site}.${r.floor}` === m[2]));
        const r = list[+(m[3] ?? 0)];
        if (!r) return null;
        const near = map.boxes.filter((b) => !b.noCollide && b.min.x < r.x1 && b.max.x > r.x0 && b.min.z < r.z1 && b.max.z > r.z0 && b.min.y < r.y + 1.8 && b.max.y > r.y + 0.3);
        const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
        let best = null, bd = -1;
        for (let x = r.x0 + 0.45; x < r.x1 - 0.4; x += 0.2) for (let z = r.z0 + 0.45; z < r.z1 - 0.4; z += 0.2) {
          if (near.some((b) => x + 0.36 > b.min.x && x - 0.36 < b.max.x && z + 0.36 > b.min.z && z - 0.36 < b.max.z)) continue;
          const d = Math.hypot(x - cx, z - cz);
          if (d > bd) (bd = d), (best = [x, z]);
        }
        const [x, z] = best ?? [cx, cz];
        return { x, z, y: r.y, yaw: Math.atan2(cx - x, cz - z), pitch: 0.12, room: `${r.theme} ${r.site}.${r.floor}` };
      }
      const [x, z, yaw, pitch = 0, y] = v.split(',').map(Number);
      return { x, z, yaw, pitch, y: y ?? map.terrain.floorAt(x, z) };
    }, v);
    if (!at) { console.log(v, 'not found'); continue; }
    const place = () => page.evaluate((a) => {
      const g = window.__frontline.game, p = g.me.move.pos;
      [p.x, p.y, p.z] = [a.x, a.y + 0.03, a.z];
      g.me.move.vel.x = g.me.move.vel.y = g.me.move.vel.z = 0;
      g.yaw = a.yaw; g.pitch = a.pitch;
    }, at);
    await place();
    await page.waitForTimeout(wait);
    // the models around, all at once
    await page.evaluate(async () => {
      const s = window.__frontline.stage, e = s.scene.getEngine(), loops = [...e.activeRenderLoops];
      loops.forEach((f) => e.stopRenderLoop(f)); // software rendering is slow: nothing else while loading
      await s.mapRenderer.library?.prime(s.scene.activeCamera.globalPosition, 90000);
      loops.forEach((f) => e.runRenderLoop(f));
    });
    await place();
    await page.waitForTimeout(700);
    await page.evaluate(() => { const f = window.__frontline.stage.scene.getEngine().frameId; return new Promise((r) => { const t = setInterval(() => { if (window.__frontline.stage.scene.getEngine().frameId > f + 2) clearInterval(t), r(); }, 50); }); });
    const file = join(out, `${v.replace(/[^\w.-]+/g, '_')}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 85 });
    if (process.env.EVAL2) console.log(JSON.stringify(await page.evaluate(process.env.EVAL2)));
    console.log(file, at.room ?? '', await page.evaluate(async () => {
      const s = window.__frontline.stage, e = s.scene.getEngine();
      const frame = () => new Promise((r) => s.scene.onAfterRenderObservable.addOnce(() => r(e._drawCalls.current)));
      const calls = async () => { await frame(); const a = await frame(); return (await frame()) - a; };
      const lib = s.scene.meshes.filter((m) => /^lib/.test(m.name) && m.isEnabled()), all = await calls();
      lib.forEach((m) => (m.isVisible = false));
      const bare = await calls();
      lib.forEach((m) => (m.isVisible = true));
      return `${all} draw calls (${bare} without library), ${s.scene.getActiveMeshes().length} meshes, ${s.scene.getActiveIndices() / 3 | 0} triangles, ${JSON.stringify(s.mapRenderer.library?.stats() ?? {})}`; }));
  }
} finally {
  await browser.close();
  preview.stop();
}
process.exit(0);
