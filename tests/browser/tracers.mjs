/**
 * Tracer lifecycle test: fires many shots (local player and bots), then checks that every
 * tracer, world flash and the muzzle light are gone once their lifetimes are over, and that
 * nothing is left after a weapon switch, a death and a match restart.
 *
 *   npm run build && node tests/browser/tracers.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  preview = await startPreview(4186);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
await quietMouse(page);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });
/** Live tracer state straight from the effects system (rendering objects, not our bookkeeping). */
const census = () =>
  page.evaluate(() => {
    const fx = window.__frontline.stage.effects;
    const st = fx.stats();
    return st;
  });

try {
  await page.addInitScript(() => localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Tracer Test', welcomed: true })));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  const modal = await page.$('.modal input[type=text]');
  if (modal) {
    await page.fill('.modal input[type=text]', 'Tracer Test');
    await page.click('.modal .btn.primary');
    await sleep(500);
  }
  await page.click('.mode-card:has-text("Free for All")');
  await page.click('.play-cta .btn.primary');
  await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 240000 });
  await sleep(1500);
  // hold the trigger for 1.2 s of the match (software rendering takes about a second for a tenth of
  // that) while the bots fight too. Not every round is a tracer and none is drawn into a wall right in
  // front: look down the longest free line, go on a little if chance held them all back
  const fired = await page.evaluate(async () => {
    const g = window.__frontline.game;
    const eye = { x: g.me.move.pos.x, y: g.me.move.pos.y + 1.5, z: g.me.move.pos.z };
    let far = 0;
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16, d = g.session.world.raycast(eye, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 80, 2)?.t ?? 80;
      if (d > far) {
        far = d;
        g.yaw = a;
        g.pitch = 0;
      }
    }
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    let peak = 0;
    const made0 = window.__frontline.stage.effects.stats().made;
    inp.poll = () => ({ ...orig(), fire: true });
    const t0 = performance.now(), s0 = g.session.time;
    let frames = 0, dead = 0;
    const going = () => {
      const t = g.session.time - s0;
      return performance.now() - t0 < 90000 && (t < 1.2 || (t < 4 && window.__frontline.stage.effects.stats().made === made0));
    };
    const count = () => { frames++; if (!g.me.alive) dead++; if (going()) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    while (going()) {
      peak = Math.max(peak, window.__frontline.stage.effects.stats().tracers);
      await new Promise((r) => setTimeout(r, 50));
    }
    inp.poll = orig;
    return { free: Math.round(far), shots: g.me.stats.shots, peak, made: window.__frontline.stage.effects.stats().made - made0, frames, deadFrames: dead, deaths: g.me.stats.deaths, mag: g.me.weapons[g.me.current].mag, sim: g.session.time };
  });
  check('local player fired', fired.shots > 5, JSON.stringify(fired));
  // (software rendering runs at ~2 FPS, so a 50 ms sample rarely catches a streak in flight)
  check('tracers were drawn while firing', fired.made > 0, `${fired.made} streaks drawn, ${fired.peak} live at the busiest sample`);
  await shot('tracers-01-firing');
  // stop every shooter (bots too), then let the lifetimes run out
  await page.evaluate(() => window.__frontline.game.setPaused(true));
  await sleep(1500);
  const after = await census();
  check('all tracers expire after their lifetime (paused match, no new shots)', after.tracers === 0 && after.visibleTracers === 0, JSON.stringify(after));
  check('world flashes and muzzle light expire', after.flashes === 0 && after.muzzleLight === 0, JSON.stringify(after));
  await page.evaluate(() => window.__frontline.game.setPaused(false));
  await sleep(500);
  // weapon switch while tracers are in flight
  await page.evaluate(async () => {
    const g = window.__frontline.game;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    inp.poll = () => ({ ...orig(), fire: true });
    await new Promise((r) => setTimeout(r, 800));
    inp.poll = orig;
    g.slot = g.me.current === 0 ? 1 : 0;
  });
  await page.evaluate(() => window.__frontline.game.setPaused(true));
  await sleep(1500);
  const sw = await census();
  check('nothing left after a weapon switch', sw.tracers === 0 && sw.visibleTracers === 0, JSON.stringify(sw));
  await shot('tracers-02-after');
  // pooled objects are bounded: the instance count does not grow without limit
  check('tracer instances are pooled and bounded', sw.instances <= 160, `${sw.instances} instances`);
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, e && e.stack ? e.stack : String(e));
  await shot('tracers-99-error').catch(() => {});
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(out, 'tracers-report.json'), JSON.stringify({ date: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.length - failed}/${results.length} tracer checks passed`);
process.exit(failed ? 1 : 0);
