/**
 * Full screen test: the picture must cover the whole screen, also in an app started from the home screen of
 * an iPhone, which is told a page height one status bar too short (core/viewport.ts).
 *
 *   npm run build && npm run test:viewport
 *
 * Chromium cannot be an iPhone. It is given the numbers the phone gives (page 932 × 371, screen 430 × 932,
 * navigator.standalone), and every full-screen layer is measured. Whether iOS paints that far can only be
 * seen on the phone.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = join(dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let preview = null, url = process.env.URL;
if (!url) {
  preview = await startPreview(+(process.env.PORT ?? 4187));
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 932, height: 371 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Look', tutorialDone: true }));
    window.__app = true;
    Object.defineProperty(navigator, 'standalone', { get: () => window.__app });
    Object.defineProperty(screen, 'width', { get: () => 430 });
    Object.defineProperty(screen, 'height', { get: () => 932 });
    // notch on both sides, home indicator below, as in landscape; set before the game's own script runs
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      for (const [k, v] of [['--safe-l', '59px'], ['--safe-r', '59px'], ['--safe-b', '21px']]) document.documentElement.style.setProperty(k, v);
    });
  });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__frontline, null, { timeout: 300000 });
  const layers = () => page.evaluate(() => Object.fromEntries(['#render', '#ui', '.menu', '.hud', '.touch'].map((q) => {
    const r = document.querySelector(q)?.getBoundingClientRect();
    return [q, r?.width ? [r.left, r.top, r.width, r.height].map(Math.round).join(' ') : null]; // null: not shown now
  })));
  const all = (l, want) => Object.values(l).filter(Boolean).every((v) => v === want);
  let l = await layers();
  check('menu: every layer as high as the screen, not as high as the page', all(l, '0 0 932 430'), JSON.stringify(l));
  await page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 2, map: 'dead_freight' }));
  await page.waitForFunction(() => window.__frontline.game, null, { timeout: 300000 });
  await sleep(1500);
  l = await layers();
  check('match: the same', all(l, '0 0 932 430') && l['.hud'] && l['.touch'], JSON.stringify(l));
  const low = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.tbtn')].map((b) => b.getBoundingClientRect()).filter((r) => r.width).map((r) => r.bottom)));
  check('the lowest button stands above the home indicator of the real screen', low > 371 && low <= 430 - 21, `bottom ${Math.round(low)} px`);
  const gl = await page.evaluate(() => { const c = document.getElementById('render'); return c.width / c.height; });
  check('the picture is drawn in the right shape', Math.abs(gl - 932 / 430) < 0.02, gl.toFixed(3));
  await page.screenshot({ path: join(out, 'v01-app.jpg'), type: 'jpeg', quality: 84, fullPage: true });
  // turned to portrait and back: this is where iOS starts to tell the truth
  await page.setViewportSize({ width: 430, height: 873 });
  await sleep(1300);
  l = await layers();
  check('portrait: up to the lower edge', all(l, '0 0 430 932'), JSON.stringify(l));
  await page.setViewportSize({ width: 932, height: 430 });
  await sleep(1300);
  l = await layers();
  check('landscape again, now with the right numbers', all(l, '0 0 932 430'), JSON.stringify(l));
  // the same page in a browser tab: toolbars take their share
  await page.evaluate(() => (window.__app = false));
  await page.setViewportSize({ width: 932, height: 360 });
  await sleep(1300);
  l = await layers();
  check('browser tab: as high as the browser leaves', all(l, '0 0 932 360'), JSON.stringify(l));
} catch (e) {
  check('ran to the end', false, e.message);
}
await browser.close();
await preview?.stop?.();
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} full-screen checks passed`);
process.exit(ok === results.length ? 0 : 1);
