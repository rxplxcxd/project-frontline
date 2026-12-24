// Pictures of the main menu in the finished client build, on any size of screen, with whatever is pressed before.
// Usage: node tools/look/menu.mjs --app <dir with dist> --out <dir> [--size 1600x900] [--dpr 1] [--touch] [--q pc-high]
//        [--port 4310] [--safe t,r,b,l] [--profile '<json>'] [--settings '<json>'] [--fly] step …
// Steps: go=<place>  tab=<text>  press=<text or .css>  hover=<.css>  key=<Key>  wait=<ms>  until=<js>  eval=<js>  shot=<name>
// until=there waits for whoever was chosen for the platform.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { quietMouse, startPreview } from '../../tests/browser/preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args.splice(args.indexOf(`--${n}`), 2)[1] : d), flag = (n) => args.includes(`--${n}`) && !!args.splice(args.indexOf(`--${n}`), 1);
const touch = flag('touch'), fly = flag('fly'), app = path.resolve(opt('app', 'apps/game-client')), out = path.resolve(opt('out', 'menu')), [w, h] = opt('size', '1600x900').split('x').map(Number), dpr = Number(opt('dpr', 1)), quality = opt('q', touch ? 'mobile-high' : 'pc-high'), port = Number(opt('port', 4310)), safe = opt('safe', ''), profile = JSON.parse(opt('profile', '{}')), settings = JSON.parse(opt('settings', '{}'));
mkdirSync(out, { recursive: true });
const pv = await startPreview(port, app), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' })).newPage();
  await quietMouse(page);
  page.on('pageerror', (e) => console.log('page error:', e.stack?.slice(0, 500) ?? e.message));
  page.on('console', (m) => /error|warning/.test(m.type()) && !/favicon|GPU stall/.test(m.text()) && console.log('console:', m.text().slice(0, 300)));
  await page.addInitScript(([s, p]) => {
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify(s));
    if (!localStorage.getItem('frontline.profile.v2')) localStorage.setItem('frontline.profile.v2', JSON.stringify(p));
  }, [{ quality, ...(touch ? { inputProfile: 'touch' } : {}), ...settings }, { name: 'Marlow', tutorialDone: true, ...profile }]);
  const t0 = Date.now();
  await page.goto(`${pv.url}?assumeGpu=1`, { waitUntil: 'domcontentloaded' });
  if (safe) {
    const [t, r, b, l] = safe.split(',');
    await page.addStyleTag({ content: `:root{--safe-t:${t}px!important;--safe-r:${r}px!important;--safe-b:${b}px!important;--safe-l:${l}px!important}` });
  }
  await page.waitForFunction(() => window.__frontline?.menu, null, { timeout: 240000 });
  console.log(`menu after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // flights take minutes in a software renderer: pictures are taken with the short way of reduced motion
  if (!fly) await page.evaluate(() => (window.__frontline.hall.calm = true));
  const still = () => page.waitForFunction(() => window.__frontline.hall.resting && window.__frontline.menu.page !== undefined, null, { timeout: 150000, polling: 200 });
  for (const step of args) {
    const i = step.indexOf('='), k = step.slice(0, i), v = step.slice(i + 1);
    if (k === 'go') {
      await page.evaluate((v) => window.__frontline.menu.go(v), v);
      await still();
    } else if (k === 'press' || k === 'tab') {
      const ok = await page.evaluate(([v, tab]) => {
        const el = /^[.#[]/.test(v) ? document.querySelector(v) : [...document.querySelectorAll(tab ? '[role=tab]' : 'button')].find((b) => b.offsetParent && b.textContent.trim().toLowerCase().startsWith(v.toLowerCase()));
        el?.click();
        return !!el;
      }, [v, k === 'tab']);
      if (!ok) console.log(`nothing to press: ${v}`);
      await page.waitForTimeout(400);
    } else if (k === 'hover') await page.evaluate((v) => document.querySelector(v)?.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })), v);
    else if (k === 'key') await page.keyboard.press(v);
    else if (k === 'wait') await page.waitForTimeout(Number(v));
    else if (k === 'until') await page.waitForFunction(v === 'there' ? '!window.__frontline.hall.ready.coming' : v, null, { timeout: 150000, polling: 200 });
    else if (k === 'eval') console.log(JSON.stringify(await page.evaluate(v)));
    else if (k === 'shot') {
      await page.screenshot({ path: path.join(out, `${v}.png`), timeout: 120000 });
      console.log(`${v}.png`);
    }
  }
} finally {
  await browser.close();
  pv.stop();
}
