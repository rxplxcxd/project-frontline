/**
 * Pictures of fixed places on every map, for judging the look by eye and comparing before and after.
 *
 *   node tools/look/shots.mjs <map> [--out dir] [--quality pc-high] [--variant id] [--size 1280x720]
 *                             [--port 4170] [--gun] [--only a,b] [--ads] [name=x,z,yaw,pitch[,eyeY]] …
 *
 * Places come from places.json (x, z, yaw, pitch and the height of the eye; on the island the eye
 * stands on the ground, and `room:<use>[#n]` stands in a corner of such a room). The interface is
 * hidden, the first-person weapon too unless --gun is given. Needs a finished client build.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../../tests/browser/preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && !!args.splice(i, 1); };
const quality = opt('quality', 'pc-high'), variant = opt('variant'), only = opt('only')?.split(','), port = +opt('port', 4170), app = opt('app');
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const gun = flag('gun'), ads = flag('ads'), stats = flag('stats');
const map = args.shift(), out = resolve(opt('out', `tests/browser/out/shots/${map}`));
const places = args.length ? Object.fromEntries(args.map((a) => a.split('='))) : JSON.parse(readFileSync(join(here, 'places.json'), 'utf8'))[map];
mkdirSync(out, { recursive: true });
const pv = await startPreview(port, app);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => /error|warning/.test(m.type()) && !/favicon|GPU stall/.test(m.text()) && console.log('console:', m.text().slice(0, 300)));
let code = 0;
try {
  await page.addInitScript(([map, quality]) => {
    localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality, adaptive: false }));
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Look', welcomed: true }));
  }, [map, quality]);
  await page.goto(`${pv.url}?assumeGpu=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000 });
  await page.evaluate((map) => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 1, mixed: false, map }), map);
  await page.waitForFunction((map) => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === map, map, { timeout: 280000 });
  await page.addStyleTag({ content: '#ui{visibility:hidden!important}' });
  await page.evaluate(([gun, ads, variant]) => {
    const F = window.__frontline, g = F.game, s = F.stage, e = s.scene.getEngine();
    if (variant) s.setVariant(variant);
    const loops = [...e.activeRenderLoops];
    window.__run = (on) => loops.forEach((f) => (on ? e.runRenderLoop(f) : e.stopRenderLoop(f)));
    const poll = g.input.poll.bind(g.input);
    g.input.poll = (...a) => {
      const r = poll(...a), v = window.__view, me = g.me;
      if (v) {
        me.move.pos.x = v.x; me.move.pos.y = v.y; me.move.pos.z = v.z;
        me.move.vel.x = me.move.vel.y = me.move.vel.z = 0; me.hp = 100; g.yaw = v.yaw; g.pitch = v.pitch;
      }
      for (const p of g.session.match.players.values?.() ?? g.session.match.players) if (p.id !== me.id) p.move.pos.y = -400;
      return Object.assign(r, { ads });
    };
    const m = g.session.match, hurt = m.applyDamage.bind(m);
    m.applyDamage = (v, ...rest) => (v.id === g.me.id ? false : hurt(v, ...rest));
    if (!gun) s.scene.onBeforeRenderObservable.add(() => s.viewmodel.root?.setEnabled(false));
  }, [gun, ads, variant]);
  for (const [name, v] of Object.entries(places)) {
    if (only && !only.includes(name)) continue;
    const ok = await page.evaluate((v) => {
      const map = window.__frontline.stage.map, eye = 1.62;
      const m = /^room:([^#]+)(?:#(\d+))?$/.exec(v);
      if (m) {
        const r = map.rooms.filter((r) => r.theme === m[1])[+(m[2] ?? 0)];
        if (!r) return false;
        const near = map.boxes.filter((b) => !b.noCollide && b.min.x < r.x1 && b.max.x > r.x0 && b.min.z < r.z1 && b.max.z > r.z0 && b.min.y < r.y + 1.8 && b.max.y > r.y + 0.3);
        const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
        let best = [cx, cz], bd = -1;
        for (let x = r.x0 + 0.45; x < r.x1 - 0.4; x += 0.2) for (let z = r.z0 + 0.45; z < r.z1 - 0.4; z += 0.2) {
          if (near.some((b) => x + 0.36 > b.min.x && x - 0.36 < b.max.x && z + 0.36 > b.min.z && z - 0.36 < b.max.z)) continue;
          const d = Math.hypot(x - cx, z - cz);
          if (d > bd) (bd = d), (best = [x, z]);
        }
        window.__view = { x: best[0], z: best[1], y: r.y + 0.02, yaw: Math.atan2(cx - best[0], cz - best[1]), pitch: 0.12 };
        return true;
      }
      const [x, z, yaw, pitch = 0, y] = v.split(',').map(Number);
      window.__view = { x, z, yaw, pitch, y: y !== undefined ? y - eye : map.terrain ? map.terrain.floorAt(x, z) + 0.02 : 0.02 };
      return true;
    }, v);
    if (!ok) { console.log(name, 'not found'); continue; }
    const frames = (n) => page.evaluate((n) => { const e = window.__frontline.stage.scene.getEngine(), f = e.frameId; return new Promise((r) => { const t = setInterval(() => { if (e.frameId > f + n) clearInterval(t), r(); }, 40); }); }, n);
    await page.waitForTimeout(500);
    await frames(1);
    await page.evaluate(async () => {
      const s = window.__frontline.stage, lib = s.mapRenderer.library;
      if (!lib) return;
      window.__run(false); // software rendering is slow: nothing else while the models load
      await lib.prime(s.scene.activeCamera.globalPosition, 90000);
      window.__run(true);
    });
    await frames(3);
    await page.evaluate(() => window.__run(false)); // the last frame stays on the screen
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88, timeout: 90000 });
    await page.evaluate(() => window.__run(true));
    const info = stats ? await page.evaluate(async () => {
      const s = window.__frontline.stage, e = s.scene.getEngine();
      const frame = () => new Promise((r) => s.scene.onAfterRenderObservable.addOnce(() => r(e._drawCalls.current)));
      await frame(); const a = await frame(), b = await frame();
      return `draws ${b - a}, triangles ${Math.round(s.scene.getActiveIndices() / 3000)}k`;
    }) : '';
    console.log(name, info);
  }
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await browser.close();
pv.stop();
process.exit(code);
