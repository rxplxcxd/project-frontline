/**
 * Browser smoke test (headless Chromium, software WebGL2 via SwiftShader).
 *
 *   npm run build && npm run test:browser            # tests the production build
 *   URL=http://localhost:5173/ npm run test:browser  # or any running dev server
 *
 * Covers: boot, all menu screens, gunsmith changes, offline match start, player input
 * (movement + firing), pause, forced match end → end screen, progression persisted.
 * Writes screenshots + report.json to tests/browser/out/.
 * NOTE: software rendering runs at ~1–5 FPS; this checks function, not performance.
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
  preview = await startPreview(4180);
  url = preview.url;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(process.env.DPR ?? 1) });
const page = await ctx.newPage();
await quietMouse(page);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(m.text());
});
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });

try {
  const t0 = Date.now();
  // QUALITY=ultra (etc.) forces a profile so shadows, SSAO, bloom, physics props and
  // ragdolls are exercised too; the default (auto) resolves to Performance under SwiftShader.
  if (process.env.QUALITY) await page.addInitScript((q) => localStorage.setItem('frontline.settings.v1', JSON.stringify({ quality: q })), process.env.QUALITY);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  check('boots to main menu', true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const welcome = await page.$('.modal');
  check('first-run welcome shown', !!welcome);
  await shot('01-welcome');
  await page.fill('.modal input[type=text]', 'Smoke Test');
  await page.click('.modal .btn.primary');
  await sleep(800);
  const name = await page.textContent('.player-chip .nm');
  check('callsign saved', name === 'Smoke Test', name);
  await shot('02-menu-play');

  for (const [label, file] of [['Gunsmith', '03-gunsmith'], ['Operators', '04-operators'], ['Challenges', '05-challenges'], ['Armory', '06-armory'], ['Career', '07-career'], ['Settings', '08-settings']]) {
    await page.click(`.menu-nav button:has-text("${label}")`);
    await sleep(label === 'Gunsmith' || label === 'Operators' ? 2500 : 700);
    await shot(file);
    check(`menu screen: ${label}`, (await page.$('.screen h2')) !== null);
  }
  // locked attachment must be refused, unlocked weapon selectable
  await page.click('.menu-nav button:has-text("Gunsmith")');
  await sleep(1200);
  await page.click('.att.locked >> nth=0');
  await sleep(300);
  const toastTxt = await page.textContent('.toast').catch(() => '');
  check('locked attachment refused with explanation', /unlocks at|mastery/i.test(toastTxt ?? ''), toastTxt);
  await page.click('.wl-card:has-text("VX-9")');
  await sleep(1500);
  const primary = await page.evaluate(() => window.__frontline.profile.primary);
  check('equip unlocked weapon', primary === 'vx9', primary);

  // offline match
  await page.click('.menu-nav button:has-text("Play")');
  await sleep(500);
  await page.click('.mode-card:has-text("Team Deathmatch")');
  await page.click('.seg button:has-text("Recruit")');
  await page.click('.play-cta .btn.primary');
  await page.waitForFunction(() => !!window.__frontline.game, null, { timeout: 60000 });
  // frame-rate independent: the subtitle itself is only on screen for ~3.5 s
  const radio = await page.waitForFunction(() => window.__frontline.game?.hud.lastRadio, null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => '');
  check('faction radio line on first spawn', !!radio, radio);
  await shot('09-match-radio');
  await sleep(2500);
  const m0 = await page.evaluate(() => {
    const g = window.__frontline.game;
    const me = g.me;
    return { players: g.session.players.size, alive: me.alive, pos: { ...me.move.pos }, weapon: me.weapons[0].id, mode: g.session.mode.id };
  });
  check('offline match running', m0.players >= 6 && m0.alive, JSON.stringify(m0));
  check('match uses equipped weapon', m0.weapon === 'vx9', m0.weapon);
  // a click on the game must reach the canvas (it re-captures the mouse); HUD layers pass through
  const onTop = await page.evaluate(() => [[0.5, 0.5], [0.25, 0.7], [0.8, 0.3]].map(([x, y]) => document.elementFromPoint(innerWidth * x, innerHeight * y)?.tagName));
  check('clicks reach the game canvas through the HUD', onTop.every((t) => t === 'CANVAS'), onTop.join(', '));
  await shot('10-match-spawn');

  // input: walk forward + fire (keyboard works without pointer lock; mouse fire needs lock, so use the session input path)
  // by the clock of the match: in software rendering a frame can take a second
  await page.keyboard.down('KeyW');
  await page.waitForFunction((t) => window.__frontline.game.session.time > t, (await page.evaluate(() => window.__frontline.game.session.time)) + 1.2, { timeout: 90000 });
  await page.keyboard.up('KeyW');
  const m1 = await page.evaluate(() => ({ ...window.__frontline.game.me.move.pos }));
  const walked = Math.hypot(m1.x - m0.pos.x, m1.z - m0.pos.z);
  check('keyboard movement moves the player', walked > 0.5, `${walked.toFixed(2)} m`);
  const shots = await page.evaluate(async () => {
    const g = window.__frontline.game;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    inp.poll = () => ({ ...orig(), fire: true });
    await new Promise((r) => setTimeout(r, 2500));
    inp.poll = orig;
    return g.me.stats.shots;
  });
  check('firing consumes ammo / counts shots', shots > 0, `${shots} shots`);
  await shot('11-match-firing');

  // scoreboard (desktop: held Tab): shown while held, no shooting behind it
  const tab = await page.evaluate(async () => {
    const g = window.__frontline.game;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    const s0 = g.me.stats.shots;
    inp.poll = () => ({ ...orig(), scoreboard: true, fire: true });
    await new Promise((r) => setTimeout(r, 1500));
    const open = { ui: document.documentElement.dataset.ui, shown: getComputedStyle(document.querySelector('.scoreboard')).display !== 'none', shots: g.me.stats.shots - s0 };
    inp.poll = orig;
    await new Promise((r) => setTimeout(r, 800));
    return { ...open, after: document.documentElement.dataset.ui, hidden: getComputedStyle(document.querySelector('.scoreboard')).display === 'none' };
  });
  check('Tab shows the scoreboard and blocks firing; release closes it', tab.ui === 'SCOREBOARD_OPEN' && tab.shown && tab.shots === 0 && tab.after === 'NORMAL_GAMEPLAY' && tab.hidden, JSON.stringify(tab));

  // pause
  await page.evaluate(() => window.__frontline.game.setPaused(true));
  await sleep(600);
  check('pause menu opens', (await page.$('.pause')) !== null);
  await shot('12-pause');
  await page.evaluate(() => window.__frontline.game.setPaused(false));
  await sleep(300);

  // the clock runs out → its moment, the results, everything on the books (more in results.mjs)
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('frontline.profile.v2')).stats.matches);
  await page.evaluate(() => {
    const m = window.__frontline.game.session.match;
    m.timeLimit = m.time + 0.5;
  });
  // asked by the page itself: a picture takes long here, and the driver would wait for several of them
  await page.waitForFunction(() => document.querySelector('.results'), null, { timeout: 240000 });
  await sleep(3500);
  await shot('13-results');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('frontline.profile.v2')).stats.matches);
  check('results are shown and the match is in the profile', after === before + 1, `${before} → ${after}`);
  await page.click('.results .btn:has-text("Main menu")');
  await sleep(1000);
  check('back to menu after match', (await page.$('.menu')) !== null);

  // second map: pick it on the play screen, deploy, and check the world actually switched
  await page.click('.menu-nav button:has-text("Play")');
  await sleep(400);
  await page.click('.map-chip:has-text("Dead Freight")');
  await sleep(300);
  const chipOn = await page.$eval('.map-chip.on', (e) => e.textContent);
  check('map picker selects Dead Freight', /Dead Freight/i.test(chipOn ?? ''), chipOn);
  await page.click('.mode-card:has-text("Team Deathmatch")');
  await page.click('.play-cta .btn.primary');
  await page.waitForFunction(() => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === 'dead_freight', null, { timeout: 240000 });
  const df = await page.evaluate(() => {
    const g = window.__frontline.game;
    return { map: g.session.map.id, stage: window.__frontline.stage.map.id, players: g.session.players.size, y: g.me.move.pos.y };
  });
  check('Dead Freight deploys and spawns players', df.map === 'dead_freight' && df.stage === 'dead_freight' && df.players >= 6 && df.y > -1, JSON.stringify(df));
  // the models everything is copied from lie far below the map and must not be sent to the graphics card,
  // and neither must whole rows of the map behind one's back
  const seen = await page.evaluate(() => {
    const s = window.__frontline.stage.scene, l = s.getActiveMeshes().data.slice(0, s.getActiveMeshes().length).filter((m) => m.getTotalVertices() > 0);
    const far = s.meshes.filter((m) => m.name.startsWith('far_') && m.name.includes('|'));
    return { active: l.length, templates: l.filter((m) => !m.sourceMesh && m.getAbsolutePosition().y < -400).map((m) => m.name).slice(0, 5), horizon: far.filter((m) => l.includes(m)).length, of: far.length };
  });
  check('only what is in view is drawn', seen.templates.length === 0 && seen.of >= 15 && seen.horizon < seen.of, JSON.stringify(seen));
  await shot('13-dead-freight');
  // render debug overlay (F3): real resolution numbers on screen
  await page.keyboard.press('F3');
  await sleep(1300);
  const ov = await page.$eval('.render-overlay', (e) => ({ shown: e.style.display !== 'none', text: e.textContent }));
  check('render overlay shows resolution, DPR and draw calls', ov.shown && /Render \d+×\d+/.test(ov.text) && /DPR/.test(ov.text) && /Draw calls \d+/.test(ov.text), (ov.text ?? '').split('\n').slice(2, 4).join(' | '));
  await shot('14-render-overlay');
  await page.keyboard.press('F3');
  await page.keyboard.press('Escape');
  await sleep(600);
  await page.click('.pause .btn:has-text("Leave match")');
  await sleep(500);
  await page.click('.modal .btn.primary:has-text("Leave")');
  await page.waitForSelector('.menu', { timeout: 30000 });
  check('leave match returns to the menu', (await page.$('.menu')) !== null);

  // perf snapshot (software renderer – informational)
  const perf = await page.evaluate(() => {
    const st = window.__frontline.stage;
    return { fps: Math.round(st.renderer.engine.getFps() * 10) / 10, quality: st.renderer.quality.id, device: st.renderer.device.renderer, software: st.renderer.device.software };
  });
  check('performance snapshot (informational)', true, JSON.stringify(perf));
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, e && e.stack ? e.stack : String(e));
  await shot('99-error').catch(() => {});
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(out, 'report.json'), JSON.stringify({ date: new Date().toISOString(), url, results }, null, 2));
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
