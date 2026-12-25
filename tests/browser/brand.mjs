/**
 * Branding test: app icons, favicon, manifest (as Chrome parses it, plus its installability
 * verdict), the boot banner and the menu / loading-screen wordmark, on desktop and on a phone.
 * Checks the images load, have the declared sizes and are never drawn distorted.
 *
 *   npm run build && node tests/browser/brand.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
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
  preview = await startPreview(4188);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
/** Rendered vs natural aspect ratio of every visible brand image. */
const imgs = (page, sel) =>
  page.evaluate((sel) =>
    [...document.querySelectorAll(sel)].map((i) => {
      const r = i.getBoundingClientRect();
      return { src: i.currentSrc.split('/').slice(-2).join('/'), ok: i.complete && i.naturalWidth > 0, w: Math.round(r.width), h: Math.round(r.height), distortion: i.naturalWidth ? Math.abs(r.width / r.height / (i.naturalWidth / i.naturalHeight) - 1) : 1 };
    }), sel);

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await quietMouse(page);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await sleep(300);
  const boot = await imgs(page, '.boot-banner');
  await page.screenshot({ path: join(out, 'brand-01-boot.jpg'), type: 'jpeg', quality: 85 });
  check('boot screen shows the banner, undistorted', boot.length === 1 && boot[0].ok && boot[0].distortion < 0.02 && boot[0].w > 300, JSON.stringify(boot));
  // manifest as Chrome reads it, and whether Chrome would install the app
  const cdp = await ctx.newCDPSession(page);
  const man = await cdp.send('Page.getAppManifest');
  const parsed = JSON.parse(man.data || '{}');
  check('manifest parses without errors', man.errors.length === 0 && parsed.short_name === 'FRONTLINE', JSON.stringify(man.errors));
  const icons = parsed.icons ?? [];
  const sizes = {};
  for (const ic of icons) {
    const u = new URL(ic.src, url).href;
    const r = await page.evaluate(async (u) => {
      const res = await fetch(u);
      if (!res.ok) return { status: res.status };
      const b = await createImageBitmap(await res.blob());
      return { status: res.status, w: b.width, h: b.height };
    }, u);
    sizes[`${ic.src} ${ic.purpose ?? 'any'}`] = r;
  }
  const iconOk = Object.entries(sizes).every(([k, r]) => r.status === 200 && `${r.w}x${r.h}` === icons.find((i) => k.startsWith(i.src)).sizes);
  check('every manifest icon loads at its declared size (any + maskable, 192 and 512)', iconOk && icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512') && icons.some((i) => (i.purpose ?? 'any') === 'any' && i.sizes === '512x512'), JSON.stringify(sizes));
  const inst = await cdp.send('Page.getInstallabilityErrors').catch((e) => ({ installabilityErrors: [{ errorId: 'cdp:' + e.message }] }));
  // headless preview runs on http://127.0.0.1 (a secure context); a service worker with a fetch handler is required
  const instErr = inst.installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'no-matching-service-worker' && e !== 'not-offline-capable');
  check('Chrome finds no installability problem in manifest and icons', instErr.length === 0, JSON.stringify(inst.installabilityErrors));
  const head = await page.evaluate(async () => {
    const links = [...document.querySelectorAll('link[rel~=icon], link[rel=apple-touch-icon]')].map((l) => ({ rel: l.rel, href: l.getAttribute('href'), sizes: l.getAttribute('sizes') }));
    const st = await Promise.all(links.map(async (l) => (await fetch(l.href)).status));
    return { links, st, theme: document.querySelector('meta[name=theme-color]')?.content, title: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content };
  });
  check('favicon and iOS home-screen icons linked and served', head.links.some((l) => l.href.endsWith('favicon.ico')) && head.links.some((l) => l.rel === 'apple-touch-icon' && l.sizes === '180x180') && head.st.every((x) => x === 200) && head.title === 'FRONTLINE', JSON.stringify(head));
  const apple = await page.evaluate(async () => {
    const b = await createImageBitmap(await (await fetch('./icons/apple-touch-icon.png')).blob());
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d');
    c.drawImage(b, 0, 0);
    const d = c.getImageData(0, 0, b.width, b.height).data;
    let transparent = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) transparent++;
    return { w: b.width, h: b.height, transparent };
  });
  check('iOS icon is 180×180 and opaque (iOS rounds it itself)', apple.w === 180 && apple.h === 180 && apple.transparent === 0, JSON.stringify(apple));
  // menu
  await page.waitForSelector('.menu', { timeout: 300000 });
  const modal = await page.$('.modal input[type=text]');
  if (modal) {
    await page.fill('.modal input[type=text]', 'Brand Test');
    await page.click('.modal .btn.primary');
    await sleep(500);
  }
  await sleep(600);
  // at home the name hangs in the hall itself; everywhere else it is in the corner
  const L = lobby(page);
  await L.ready();
  await page.screenshot({ path: join(out, 'brand-02-menu-desktop.jpg'), type: 'jpeg', quality: 85, timeout: 120000 });
  await L.go('play');
  const logo = await imgs(page, '.mn-back img');
  check('menu bar shows the wordmark, undistorted (desktop)', logo.length === 1 && logo[0].ok && logo[0].distortion < 0.02 && logo[0].h >= 28, JSON.stringify(logo));
  await L.choose({ mode: 'tdm', map: 'dead_freight' });
  // (a picture that has only just been asked for has no size yet: look once it is there, while the card is still up)
  const depWait = page.waitForFunction(() => { const i = document.querySelector('.deploying .deploy-mark'); return i?.complete && i.naturalWidth > 0; }, null, { timeout: 60000, polling: 50 }).then(() => imgs(page, '.deploying .deploy-mark')).catch(() => []);
  await L.deploy();
  const dep = await depWait;
  await page.screenshot({ path: join(out, 'brand-03-loading.jpg'), type: 'jpeg', quality: 85 });
  check('loading screen shows the wordmark, undistorted', dep.length === 1 && dep[0].ok && dep[0].distortion < 0.02, JSON.stringify(dep));
  await ctx.close();

  // phone (landscape)
  const phone = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
  const pp = await phone.newPage();
  await quietMouse(pp);
  pp.on('pageerror', (e) => errors.push(e.message));
  await pp.goto(url, { waitUntil: 'domcontentloaded' });
  await sleep(300);
  const pboot = await imgs(pp, '.boot-banner');
  check('boot banner fits a phone, undistorted', pboot.length === 1 && pboot[0].ok && pboot[0].distortion < 0.02 && pboot[0].w <= 844, JSON.stringify(pboot));
  await pp.waitForSelector('.menu', { timeout: 300000 });
  const pm = await pp.$('.modal input[type=text]');
  if (pm) {
    await pp.fill('.modal input[type=text]', 'Brand Test');
    await pp.locator('.modal .btn.primary').tap();
    await sleep(500);
  }
  await sleep(600);
  // a phone has no room for the name in the bar: there it is the plate that hangs in the hall
  const PL = lobby(pp, { touch: true });
  await PL.ready();
  await pp.screenshot({ path: join(out, 'brand-04-menu-phone.jpg'), type: 'jpeg', quality: 85, timeout: 120000 });
  const plate = await pp.evaluate(() => {
    const H = window.__frontline.hall, [x0, y0, x1, y1, z] = H.list3d.spots.plate, V = window.__frontline.stage.renderer.camera.position.constructor;
    return [[x0, y1], [x1, y0]].map(([x, y]) => { const o = { x: 0, y: 0 }; return H.spot(new V(x, y, z), o) ? [Math.round(o.x), Math.round(o.y)] : null; });
  });
  check('the plate with the name hangs in full view on a phone', plate[0] && plate[1] && plate[0][0] >= 0 && plate[1][0] <= 844 && plate[0][1] >= 0 && plate[1][1] <= 390, JSON.stringify(plate));
  await PL.go('settings');
  const topFits = await pp.evaluate(() => document.querySelector('.mn-top').scrollWidth <= document.querySelector('.mn-top').clientWidth + 1);
  check('the bar does not overflow on a phone', topFits);
  await phone.close();
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, e && e.stack ? e.stack : String(e));
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(out, 'brand-report.json'), JSON.stringify({ date: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.length - failed}/${results.length} branding checks passed`);
process.exit(failed ? 1 : 0);
