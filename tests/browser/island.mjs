/**
 * Meridian Island in the browser (headless Chromium, software WebGL2 via SwiftShader).
 *
 *   npm run build && npm run test:island
 *
 * Picks the island on the play screen, explores it (offline free roam, no bots) and checks that
 * the ground streams in at three levels of detail, that roads, inland water and vegetation exist,
 * and that standing at several places works. Screenshots go to tests/browser/out/island-*.jpg.
 * NOTE: software rendering runs at a few frames per second; this checks function, not speed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let preview = null;
let url = process.env.URL;
if (!url) {
  preview = await startPreview(4184);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await quietMouse(page);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(m.text());
});
const shot = (name) => page.screenshot({ path: join(out, `island-${name}.jpg`), type: 'jpeg', quality: 84 });

/** Stands the player at (x, z) on the ground (or `y`), facing `yaw` (0 = north), looking `pitch` down. */
async function standAt(x, z, yaw, pitch = 0, y = null) {
  await page.evaluate(([x, z, yaw, pitch, y]) => {
    const g = window.__frontline.game;
    const t = g.session.map.terrain;
    const gy = y ?? t.floorAt(x, z);
    const p = g.me.move.pos;
    p.x = x;
    p.y = gy + 0.05;
    p.z = z;
    g.me.move.vel.x = g.me.move.vel.y = g.me.move.vel.z = 0;
    g.yaw = yaw;
    g.pitch = pitch;
  }, [x, z, yaw, pitch, y]);
}

try {
  const settings = { quality: process.env.QUALITY ?? undefined, map: 'meridian_island' };
  await page.addInitScript((s) => {
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify(s));
  }, settings);
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  check('boots to the menu', true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (await page.$('.modal input[type=text]')) {
    await page.fill('.modal input[type=text]', 'Island Test');
    await page.click('.modal .btn.primary');
    await sleep(600);
  }
  const L = lobby(page);
  await L.go('play');
  const row = await page.$eval('[data-open="mode"] b', (e) => e.textContent).catch(() => '');
  check('the island is still chosen from last time', row === 'Explore the island', row);
  const cta = await page.textContent('.mn-go .btn.primary');
  check('play button offers free roam', /Explore/i.test(cta ?? ''), cta);
  await shot('01-menu');

  await L.deploy();
  await page.waitForFunction(() => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === 'meridian_island', null, { timeout: 300000 });
  const st0 = await page.evaluate(() => {
    const g = window.__frontline.game;
    return { mode: g.session.mode.id, players: g.session.players.size, pos: { ...g.me.move.pos } };
  });
  check('free roam starts on the island without bots', st0.mode === 'training' && st0.players === 1, JSON.stringify(st0));
  await sleep(2500);

  const views = [
    ['02-harborview', -40, -300, Math.PI, 0.05, null],
    ['03-river-bridge', 30, -210, -Math.PI / 2, 0.08, null],
    ['04-dam', 200, 560, 0, -0.12, null],
    ['05-volcano-rim', 980, 760, Math.PI * 1.15, 0.12, null],
    ['06-beach-suncrest', -1150, -1160, 0.4, 0.02, null],
    ['07-airport', 1380, -520, 0, 0.02, null],
    ['08-pinecrest', -1000, 640, 0.6, 0.02, null],
    ['09-port', 980, -1010, Math.PI, 0.05, null],
  ];
  for (const [name, x, z, yaw, pitch, y] of views) {
    await standAt(x, z, yaw, pitch, y);
    await sleep(3500);
    await standAt(x, z, yaw, pitch, y);
    await sleep(1200);
    const s = await page.evaluate(() => {
      const g = window.__frontline.game;
      const tr = window.__frontline.stage.mapRenderer.terrain;
      return { stats: tr.stats(), pos: { ...g.me.move.pos }, fps: Math.round(window.__frontline.stage.renderer.engine.getFps()) };
    });
    check(`view ${name}: ground streams around the player`, s.stats.lod[0] >= 1 && s.stats.lod[2] >= 1, JSON.stringify(s));
    await shot(name);
  }
  // full-screen map: M opens it north-up with the places named, M closes it again
  await page.keyboard.press('KeyM');
  await sleep(1500);
  const big = await page.evaluate(() => {
    const el = document.querySelector('.hud .bigmap');
    const cv = [...(el?.querySelectorAll('canvas') ?? [])].at(-1);
    if (!el || !cv) return { exists: false };
    const r = cv.getBoundingClientRect();
    // the player marker is white, on the sheet above the picture: count near-white pixels around the player's spot
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let white = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245) white++;
    return { exists: true, shown: getComputedStyle(el).display !== 'none', w: Math.round(r.width), h: Math.round(r.height), white };
  });
  check('M opens the full-screen island map', big.exists && big.shown && big.w > 300 && big.white > 50, JSON.stringify(big));
  await shot('10-map');
  await page.keyboard.press('KeyM');
  await sleep(800);
  const closed = await page.evaluate(() => getComputedStyle(document.querySelector('.hud .bigmap')).display === 'none');
  check('M closes the map again', closed);

  const fin = await page.evaluate(() => {
    const tr = window.__frontline.stage.mapRenderer.terrain;
    const scene = window.__frontline.stage.scene;
    return {
      stats: tr.stats(),
      roads: scene.meshes.filter((m) => m.name.startsWith('road_')).length,
      water: tr.water.length,
      thin: scene.meshes.filter((m) => m.thinInstanceCount > 0).length,
      lava: scene.meshes.some((m) => m.name === 'lava'),
      fall: scene.meshes.some((m) => m.name === 'waterfall'),
    };
  });
  check('roads and rail laid on the ground', fin.roads > 10, fin.roads);
  check('lake, river and pools have water surfaces', fin.water > 5, fin.water);
  check('vegetation drawn as thin instances', fin.thin > 20, fin.thin);
  check('volcano lava and dam waterfall exist', fin.lava && fin.fall, JSON.stringify({ lava: fin.lava, fall: fin.fall }));
  const minimap = await page.evaluate(() => {
    const c = document.querySelector('.minimap canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 0) lit++;
    return lit / (d.length / 16);
  });
  check('minimap shows the island around the player', minimap > 0.3, minimap.toFixed(2));
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) {
  check('island run completed', false, e instanceof Error ? e.stack : String(e));
  await shot('zz-failure').catch(() => {});
} finally {
  writeFileSync(join(out, 'island-report.json'), JSON.stringify({ when: new Date().toISOString(), results, errors }, null, 2));
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
