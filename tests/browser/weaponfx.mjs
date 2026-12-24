/**
 * Weapon effects check: fires the rifle and the pistol from the hip and aiming down sights,
 * checks the flash sizes the viewmodel used, that gun smoke appears and clears again, and takes
 * screenshots with the flash held on screen (a real flash lasts 2–3 frames, too short to catch
 * under software rendering).
 *
 *   npm run build && node tests/browser/weaponfx.mjs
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
  preview = await startPreview(4189);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await quietMouse(page);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (name) => page.screenshot({ path: join(out, `weaponfx-${name}.jpg`), type: 'jpeg', quality: 86 });

/** Holds `buttons` for `ms` (merged into every input poll). */
const hold = (buttons, ms) =>
  page.evaluate(async ([buttons, ms]) => {
    const inp = window.__frontline.game.input;
    const orig = inp.poll.bind(inp);
    inp.poll = () => ({ ...orig(), ...buttons });
    await new Promise((r) => setTimeout(r, ms));
    inp.poll = orig;
  }, [buttons, ms]);

/** Aims (or not), fires one shot, then freezes the flash for a screenshot. Returns the flash used. */
async function fireAndFreeze(ads) {
  if (ads) await hold({ adsHeld: true }, 2500);
  const f = await page.evaluate(async (ads) => {
    const g = window.__frontline.game;
    const vm = window.__frontline.stage.viewmodel;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    const shots0 = g.me.stats.shots;
    // aim first (in this same call, so no frame without the aim button slips in), then fire
    inp.poll = () => ({ ...orig(), adsHeld: ads });
    const ta = performance.now();
    while (ads && (g.me.adsT < 0.98 || g.visAds < 0.95) && performance.now() - ta < 5000) await new Promise((r) => setTimeout(r, 30));
    let n = 0;
    inp.poll = () => ({ ...orig(), adsHeld: ads, fire: n++ < 2 });
    const t0 = performance.now();
    while (g.me.stats.shots === shots0 && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 20));
    // hold the flash of that shot on screen (and keep aiming until unfreeze())
    vm.flashT = 99;
    inp.poll = () => ({ ...orig(), adsHeld: ads });
    window.__fxRestore = () => (inp.poll = orig);
    let smoke = 0;
    // a picture can take a second here
    for (const until = performance.now() + 8000; !smoke && performance.now() < until; ) {
      smoke = Math.max(smoke, window.__frontline.stage.effects.stats().smoke);
      await new Promise((r) => setTimeout(r, 75));
    }
    return { ...vm.lastFlash, shots: g.me.stats.shots - shots0, weapon: g.me.weapons[g.me.current].id, adsT: g.me.adsT, smoke };
  }, ads);
  return f;
}
const unfreeze = () =>
  page.evaluate(() => {
    window.__frontline.stage.viewmodel.flashT = 0;
    window.__fxRestore?.();
  });

try {
  await page.addInitScript(() => {
    localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: 'blackwater', bots: 0, mode: 'ffa' }));
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'FX Test', welcomed: true }));
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  if (await page.$('.modal input[type=text]')) {
    await page.fill('.modal input[type=text]', 'FX Test');
    await page.click('.modal .btn.primary');
    await sleep(600);
  }
  await lobby(page).play({ mode: 'ffa' });
  await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 240000 });
  await sleep(2500);
  // look along open ground at a wall a few metres away so the flash has a background
  await page.evaluate(() => {
    const g = window.__frontline.game;
    g.pitch = 0.04;
  });

  const hip = await fireAndFreeze(false);
  check('rifle fires from the hip and shows a flash', hip.shots > 0 && hip.core > 0, JSON.stringify(hip));
  await shot('01-rifle-hip');
  await unfreeze();
  const ads = await fireAndFreeze(true);
  check('rifle aimed: the flash core is smaller than from the hip', ads.adsT > 0.9 && ads.core < hip.core * 0.6, `hip ${hip.core?.toFixed(3)} m, ads ${ads.core?.toFixed(3)} m, adsT ${ads.adsT?.toFixed(2)}`);
  await shot('02-rifle-ads');
  await unfreeze();
  check('gun smoke drifts from the muzzle', Math.max(hip.smoke, ads.smoke) > 0, `${hip.smoke} / ${ads.smoke} puffs`);

  // pistol (second slot)
  await hold({ slot: 1 }, 400);
  await sleep(2500);
  const pHip = await fireAndFreeze(false);
  check('pistol from the hip: small flash', pHip.weapon === 'p9' && pHip.core > 0 && pHip.core < 0.075, JSON.stringify(pHip));
  await shot('03-pistol-hip');
  await unfreeze();
  const pAds = await fireAndFreeze(true);
  // angular size of the core at the muzzle while aiming (eye → sight 0.36 m, sight → muzzle ≈ 0.2 m)
  const angle = (2 * Math.atan((pAds.core ?? 1) / 2 / 0.56) * 180) / Math.PI;
  check('pistol aimed: flash core under 4° of the view (IMG_6459 showed a star over ~20°)', pAds.adsT > 0.9 && angle < 4, `${angle.toFixed(1)}° (core ${pAds.core?.toFixed(3)} m, flash ads ${pAds.ads?.toFixed(2)}, adsT ${pAds.adsT?.toFixed(2)})`);
  // how much of the screen centre the pistol itself covers while aiming
  await sleep(300);
  await shot('04-pistol-ads');
  await unfreeze();
  // smoke clears
  await sleep(4500);
  const left = await page.evaluate(() => window.__frontline.stage.effects.stats().smoke);
  check('all gun smoke is gone a few seconds later', left === 0, `${left} puffs left`);
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('weapon fx test ran to the end', false, e.message);
  await shot('error').catch(() => {});
} finally {
  writeFileSync(join(out, 'weaponfx-results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  preview?.stop();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
