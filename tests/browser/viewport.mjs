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
  preview = await startPreview(+(process.env.PORT ?? 4187), process.env.APP);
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
  // turned upright and back: the card is shown, and behind it nothing changes its size, its place or its state
  const state = () => page.evaluate(() => {
    const f = window.__frontline, c = document.getElementById('render');
    return { size: `${c.width}x${c.height}`, built: window.__built ??= Math.random(), alive: !!f.game, paused: f.game?.isPaused, card: getComputedStyle(document.querySelector('.turned')).display !== 'none', clock: f.game?.session.match.timeLeft ?? f.game?.session.now?.() ?? 0 };
  });
  const before = await state();
  await page.setViewportSize({ width: 430, height: 873 });
  await sleep(700);
  l = await layers();
  const up = await state();
  await page.screenshot({ path: join(out, 'v02-upright.jpg'), type: 'jpeg', quality: 84 });
  check('upright: the card is shown, everything behind it keeps its size', up.card && all(l, '0 0 932 430') && up.size === before.size, JSON.stringify({ up, l }));
  await sleep(1600);
  const later = await state();
  check('upright for longer: the match is paused', later.paused && later.alive, JSON.stringify(later));
  await page.setViewportSize({ width: 932, height: 430 });
  await sleep(1300);
  l = await layers();
  const again = await state();
  check('sideways again: same page, same match, same picture size, card gone', all(l, '0 0 932 430') && again.alive && again.built === before.built && again.size === before.size && !again.card, JSON.stringify(again));
  await page.evaluate(() => window.__frontline.game.setPaused(false));
  // sharpness that changes while playing: what is on the screen after every single picture must never be empty
  const flash = await page.evaluate(() => new Promise((ok) => {
    const { stage } = window.__frontline, r = stage.renderer, e = r.engine, c = document.getElementById('render'), t = document.createElement('canvas'), seen = [], sizes = new Set();
    t.width = t.height = 8;
    const g = t.getContext('2d', { willReadFrequently: true });
    let n = 0;
    let drew = false;
    const slow = stage.scene.onAfterRenderObservable.add(() => {
      drew = true;
      const ms = n % 6 < 3 ? 40 : 8;
      for (let i = 0; i < 90 * (ms > 28 ? 1 : 9); i++) r.govern(ms, true, false);
    });
    const look = e.onEndFrameObservable.add(() => {
      if (!drew) return;
      drew = false;
      g.fillStyle = '#000';
      g.fillRect(0, 0, 8, 8);
      g.drawImage(c, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      seen.push(Math.round(sum / 192));
      sizes.add(c.width);
      if (++n < 24) return;
      stage.scene.onAfterRenderObservable.remove(slow);
      e.onEndFrameObservable.remove(look);
      ok({ dark: seen.filter((x) => x < 3).length, seen, sizes: [...sizes] });
    });
  }));
  check('no black picture when the sharpness changes', !flash.dark && flash.sizes.length > 2, JSON.stringify(flash));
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
