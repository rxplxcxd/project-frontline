/**
 * Desktop control profiles (headless Chromium, no touch): key rebinding in Settings → Controls,
 * the binding used in a match, prone / melee / inspect keys, Aim-on-Fire off for keyboard and
 * mouse, the laptop touchpad profile (Aim-on-Fire on, keyboard fire), an emulated standard
 * gamepad (aim and fire on separate triggers, no Aim-on-Fire), settings surviving a reload.
 *
 *   npm run build && npm run test:controls
 *
 * The gamepad is a script-made object behind navigator.getGamepads(): it tests the mapping and
 * the game's handling, not a physical controller. Writes controls-report.json to tests/browser/out/.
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
  preview = await startPreview(+(process.env.PORT ?? 4186));
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await quietMouse(page);
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(m.text());
});
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });
const g = (fn, arg) => page.evaluate(fn, arg);
// software rendering draws about one frame a second: waiting ends when the thing happens, and gives up late
const waitT = (fn, arg, ms = 3000) => page.waitForFunction(fn, arg, { timeout: Math.max(ms, 15000) }).then(() => true).catch(() => false);
/** Lets the game draw (and so take in what is pressed) so many times. */
const frames = (n) => g((n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok(null)); requestAnimationFrame(f); }), n);
const stored = () => g(() => JSON.parse(localStorage.getItem('frontline.settings.v1') || '{}'));

// a standard-mapping gamepad the page sees through navigator.getGamepads()
await page.addInitScript(() => {
  const pad = { id: 'Test pad (STANDARD GAMEPAD)', index: 0, connected: false, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  window.__pad = pad;
  window.__setPad = (i, on) => {
    pad.connected = true;
    pad.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 };
    pad.timestamp++;
  };
  navigator.getGamepads = () => [pad.connected ? pad : null, null, null, null];
});

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  if (await page.$('.modal input[type=text]')) {
    await page.fill('.modal input[type=text]', 'Keys');
    await page.click('.modal .btn.primary');
  }
  await sleep(500);
  const L = lobby(page);
  await L.go('settings');
  await L.tab('controls');
  await sleep(300);
  const general = await page.textContent('.p-settings');
  check('Controls → General names the input in use', /now: Keyboard & mouse/.test(general), general.match(/now: [^)]+/)?.[0] ?? '');
  // Aiming: keyboard profile defaults (Aim-on-Fire off)
  await page.click('.ctl-sections button:has-text("Aiming")');
  await page.click('.seg button:has-text("Keyboard & mouse")');
  const aimRow = await g(() => [...document.querySelectorAll('.set-row')].find((r) => /Aim-on-Fire/.test(r.textContent)).querySelector('.toggle').classList.contains('on'));
  check('Aim-on-Fire is off by default for keyboard and mouse', aimRow === false, String(aimRow));
  await shot('k01-aiming');
  // Keyboard: rebind melee to K
  await page.click('.ctl-sections button:has-text("Keyboard")');
  await sleep(200);
  await page.click('.set-row:has-text("Melee") .kchip >> nth=0');
  await sleep(100);
  const capturing = await g(() => !!document.querySelector('.kchip.capturing'));
  await page.keyboard.press('KeyK');
  await sleep(200);
  let st = await stored();
  check('key capture rebinds an action (melee → K)', capturing && st.binds?.kbm?.melee?.[0] === 'KeyK', JSON.stringify(st.binds?.kbm?.melee));
  // binding a key that another action uses moves it
  await page.click('.set-row:has-text("Inspect weapon") .kchip >> nth=0');
  await sleep(100);
  await page.keyboard.press('KeyR');
  await sleep(200);
  st = await stored();
  check('a key taken from another action is moved, not duplicated', st.binds.kbm.inspect[0] === 'KeyR' && !st.binds.kbm.reload.includes('KeyR'), JSON.stringify({ inspect: st.binds.kbm.inspect, reload: st.binds.kbm.reload }));
  await shot('k02-keys');
  // put reload back on R, inspect on I
  await page.click('.set-row:has-text("Reload") .kchip >> nth=0');
  await page.keyboard.press('KeyR');
  await page.click('.set-row:has-text("Inspect weapon") .kchip >> nth=0');
  await page.keyboard.press('KeyI');
  await sleep(200);
  // controller section lists the standard buttons
  await page.click('.ctl-sections button:has-text("Controller")');
  const padTxt = await page.textContent('.p-settings');
  check('controller bindings listed (aim LT, fire RT)', /Aim down sights\s*LT/.test(padTxt) && /Fire\s*RT/.test(padTxt), '');

  // match
  await L.play({ mode: 'training' });
  await page.waitForFunction(() => !!window.__frontline.game?.me?.alive, null, { timeout: 180000 });
  await frames(2);
  await g(() => { window.__frontline.game.input.locked = true; });
  const time = () => g(() => window.__frontline.game.session.time);
  // rebound melee key; no blow while the weapon is still being drawn after the start
  await waitT(() => window.__frontline.game.session.time > window.__frontline.game.me.equipEnd, null, 6000);
  // (a blow is over in less than a picture of a busy computer takes: what counts is that there was one)
  const blow = await g(() => window.__frontline.game.me.meleeNext);
  await page.keyboard.press('KeyK');
  // (counted in pictures: right after the start one can take a second and more, drawn in software)
  await frames(4);
  const meleeOk = (await g(() => window.__frontline.game.me.meleeNext)) > blow;
  check('rebound key works in the match (K strikes)', meleeOk, '');
  // prone and inspect
  await page.keyboard.press('KeyZ');
  const prone = await waitT(() => window.__frontline.game.me.move.stance === 3, null, 1500);
  await page.keyboard.down('KeyW');
  await frames(4);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyZ');
  const up = await waitT(() => window.__frontline.game.me.move.stance === 0, null, 1500);
  check('Z goes prone and back up', prone && up, JSON.stringify({ prone, up }));
  await frames(2);
  await page.keyboard.press('KeyI');
  const insp = await waitT(() => window.__frontline.game.inspectT > 0, null, 1000);
  check('I inspects the weapon', insp, '');
  // keyboard + mouse: firing stays at the hip (Aim-on-Fire off)
  await waitT(() => !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 6000);
  const s0 = await g(() => window.__frontline.game.me.stats.shots);
  await page.dispatchEvent('canvas', 'mousedown', { button: 0 });
  await frames(4);
  const kbmFire = await g(() => ({ adsT: window.__frontline.game.me.adsT, shots: window.__frontline.game.me.stats.shots }));
  await page.mouse.up();
  await g(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 0 })));
  check('mouse fire shoots from the hip (no Aim-on-Fire on keyboard and mouse)', kbmFire.shots > s0 && kbmFire.adsT < 0.1, JSON.stringify(kbmFire));
  // right mouse aims (hold)
  await waitT(() => !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 6000);
  await page.dispatchEvent('canvas', 'mousedown', { button: 2 });
  const rmb = await waitT(() => window.__frontline.game.me.adsT > 0.8, null, 3000);
  const rmbDbg = await g(() => { const G = window.__frontline.game; return { keys: [...G.input.keys], adsT: +G.me.adsT.toFixed(2), aim: G.lastAim.source, rl: G.me.weapons[G.me.current].reloading }; });
  await g(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 2 })));
  const rmbOff = await waitT(() => window.__frontline.game.me.adsT < 0.2, null, 1500);
  check('right mouse button aims while held', rmb && rmbOff, JSON.stringify({ rmb, rmbOff, ...rmbDbg }));

  // laptop touchpad profile: chosen in the pause menu, Aim-on-Fire on, E fires
  await g(() => window.__frontline.game.setPaused(true));
  await sleep(400);
  await page.click('.pause .p-tabs button:has-text("Controls")');
  await page.click('.pause .ctl-sections button:has-text("General")');
  await page.click('.pause .seg button:has-text("Laptop touchpad")');
  await sleep(200);
  await shot('k03-pause-controls');
  await page.click('.pause .btn:has-text("Resume")');
  await sleep(500);
  await g(() => { window.__frontline.game.input.locked = true; });
  const prof = await g(() => document.documentElement.dataset.input);
  await waitT(() => !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 6000);
  const t0 = await g(() => window.__frontline.game.me.stats.shots);
  await page.keyboard.down('KeyE');
  const tpAds = await waitT(() => window.__frontline.game.me.adsT > 0.6 && window.__frontline.game.lastAim.source === 'fire', null, 2000);
  await page.keyboard.up('KeyE');
  const tpShots = (await g(() => window.__frontline.game.me.stats.shots)) - t0;
  const tpDown = await waitT(() => window.__frontline.game.me.adsT < 0.25, null, 2000);
  check('touchpad profile: E fires and Aim-on-Fire raises the sights', prof === 'touchpad' && tpAds && tpShots > 0 && tpDown, JSON.stringify({ prof, tpAds, tpShots, tpDown }));

  // back to Auto, then an emulated controller
  await g(() => {
    const F = window.__frontline;
    F.settings.inputProfile = 'auto';
    localStorage.setItem('frontline.settings.v1', JSON.stringify(F.settings));
    F.game.input.refreshBinds();
  });
  await waitT(() => !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 6000);
  const p0 = await g(() => window.__frontline.game.me.stats.shots);
  await g(() => window.__setPad(7, true)); // RT
  await frames(4);
  const padFire = await g(() => ({ input: document.documentElement.dataset.input, adsT: window.__frontline.game.me.adsT, shots: window.__frontline.game.me.stats.shots }));
  await g(() => window.__setPad(7, false));
  check('controller: RT fires from the hip (aim stays on its own trigger)', padFire.input === 'gamepad' && padFire.shots > p0 && padFire.adsT < 0.1, JSON.stringify(padFire));
  await g(() => window.__setPad(6, true)); // LT
  const padAds = await waitT(() => window.__frontline.game.me.adsT > 0.8, null, 1500);
  await g(() => window.__setPad(6, false));
  check('controller: LT aims', padAds, '');
  await frames(2);
  // D-pad down: prone. Let go in the picture that saw it, held for longer it is the weapon light
  await g(() => new Promise((ok) => { window.__setPad(13, true); const f = () => (window.__frontline.game.input.gpPrev[13] ? (window.__setPad(13, false), ok(null)) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const padProne = await waitT(() => window.__frontline.game.me.move.stance === 3, null, 1500);
  check('controller: D-pad down goes prone', padProne, '');
  // a scope that turns: the d-pad behind it, by steps and held; the wheel and its key on the keyboard
  await g(() => {
    const G = window.__frontline.game, m = G.session.match, me = G.me;
    m.setLoadout(me.id, 'sr3', 'p9', { sr3: { optic: 'pilot' } }, me.kit);
    me.current = G.slot = 0;
    G.applyLocalWeapon(me);
  });
  const by = () => g(() => window.__frontline.stage.viewmodel.by), near = (v) => waitT((v) => Math.abs(window.__frontline.stage.viewmodel.by / v - 1) < 0.03, v, 3000);
  await waitT(() => window.__frontline.game.session.time > window.__frontline.game.me.equipEnd, null, 6000);
  await g(() => window.__setPad(6, true));
  await waitT(() => window.__frontline.game.me.adsT > 0.95, null, 3000);
  // let go in the very picture that saw it: at one picture a second everything longer is a hold
  const tapPad = () => g(() => new Promise((ok) => { window.__setPad(15, true); const f = () => (window.__frontline.game.input.padTurn ? (window.__setPad(15, false), ok(null)) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const first = await by();
  await tapPad();
  const second = await near(4);
  await g(() => window.__setPad(14, true)); // held: turns back smoothly, all the way; no picture turns it by more than 50 ms, so what counts is pictures
  await frames(24);
  const low = await near(1);
  await g(() => window.__setPad(14, false));
  check('controller: behind a scope the d-pad turns it, by a step or smoothly', Math.abs(first - 1) < 0.01 && second && low, JSON.stringify({ first, second, low }));
  await g(() => window.__setPad(6, false));
  await waitT(() => window.__frontline.game.me.adsT < 0.2, null, 3000);
  // back from the touchpad's keys to those of the mouse; a headless page cannot hold the mouse, so it is told it does
  await g(() => { const F = window.__frontline; F.settings.inputProfile = 'kbm'; localStorage.setItem('frontline.settings.v1', JSON.stringify(F.settings)); F.game.input.refreshBinds(); F.game.input.locked = true; });
  await page.dispatchEvent('canvas', 'mousedown', { button: 2 });
  await waitT(() => window.__frontline.game.me.adsT > 0.95, null, 3000);
  const gun = await g(() => window.__frontline.game.me.current);
  for (let i = 0; i < 3; i++) await g(() => window.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })));
  await waitT(() => window.__frontline.stage.viewmodel.by > 1.7, null, 3000);
  await frames(12);
  const wheeled = await by(), told = await g(() => document.querySelector('.glass-by').textContent);
  await page.keyboard.press('KeyB');
  const step = await near(4), same = (await g(() => window.__frontline.game.me.current)) === gun;
  await g(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 2 })));
  check('behind a scope the wheel turns it smoothly, B goes on to the next step, and the weapon stays', Math.abs(wheeled / 2 ** 0.9 - 1) < 0.05 && step && same && /1\.9x/.test(told), JSON.stringify({ wheeled: +wheeled.toFixed(2), told, step, same }));
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  // settings survive a reload
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  st = await stored();
  check('bindings and aim settings persist across a reload', st.binds?.kbm?.melee?.[0] === 'KeyK' && st.aim?.touch?.aimOnFire === true && Array.isArray(st.touchLayouts) && st.touchLayouts.length === 5, JSON.stringify({ melee: st.binds?.kbm?.melee, aim: !!st.aim, slots: st.touchLayouts?.length }));
  void time;
} catch (e) {
  check('unexpected error', false, e && e.stack ? e.stack : String(e));
  await shot('k99-error').catch(() => {});
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(out, 'controls-report.json'), JSON.stringify({ date: new Date().toISOString(), url, results }, null, 2));
console.log(`\n${results.length - failed}/${results.length} control checks passed`);
process.exit(failed ? 1 : 0);
