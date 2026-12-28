/**
 * The way into a match and everything that can go wrong on it (headless Chromium, software WebGL2).
 *
 *   npm run build && npm run test:loading
 *
 * Calls the wait off at every step on the way to the island, breaks the connection, takes the graphics
 * away, breaks the drawing, and looks at what the player is told and whether the game goes on afterwards.
 * Pictures of every message go to tests/browser/out/loading-*.jpg.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url)), out = join(here, 'out');
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const part = async (name, run) => {
  if (only && !only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name}: ran to the end`, false, e.message.split('\n')[0]);
  }
};

const preview = process.env.URL ? null : await startPreview(4189, process.env.APP);
const url = process.env.URL ?? preview.url;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const DIARY = 'frontline.diary.v1', SETTINGS = 'frontline.settings.v1';
/** A fresh device. `phone`: held sideways, with a finger instead of a mouse. `plain`: without the service worker, whose requests cannot be broken from here. */
async function open({ phone = false, settings = {}, diary = null, map = 'blackwater', wait = true, plain = false } = {}) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 740, height: 342 } : { width: 960, height: 540 }, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone, serviceWorkers: plain ? 'block' : 'allow' });
  const page = await ctx.newPage();
  await quietMouse(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([s, d, S, D]) => {
    if (!localStorage.getItem(S)) localStorage.setItem(S, JSON.stringify(s));
    if (!localStorage.getItem('frontline.profile.v2')) localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Loader', tutorialDone: true }));
    // only for the first page of this device
    if (d && !sessionStorage.getItem('told')) localStorage.setItem(D, JSON.stringify(d));
    sessionStorage.setItem('told', '1');
  }, [{ quality: 'mobile-balanced', map, mode: 'tdm', ...settings }, diary, SETTINGS, DIARY]);
  const o = { ctx, page, errors, shot: (n) => page.screenshot({ path: join(out, `loading-${n}.jpg`), type: 'jpeg', quality: 88 }), close: () => ctx.close() };
  o.menu = async () => {
    await page.waitForFunction(() => window.__frontline?.hall?.active && document.querySelector('.menu:not([hidden])') && !document.querySelector('.deploying') && !document.querySelector('#boot:not(.hide)'), null, { timeout: 240000 });
    if (await page.$('.modal input[type=text]')) await page.click('.modal .btn.primary');
  };
  if (wait) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await o.menu();
  }
  return o;
}
/** What the scene holds, for finding things that are left behind. */
const holds = (page) => page.evaluate(() => {
  const s = window.__frontline.stage.scene, e = s.getEngine();
  const names = [...s.meshes.map((m) => 'mesh ' + m.name), ...s.materials.map((m) => 'material ' + m.name), ...s.textures.map((t) => 'texture ' + (t.name || t.url || '?').split('/').slice(-2).join('/')), ...s.transformNodes.map((n) => 'node ' + n.name)];
  return { meshes: s.meshes.length, materials: s.materials.length, textures: s.textures.length, inner: e._internalTexturesCache.length, nodes: s.transformNodes.length, names };
});
/** What is in the second account and not in the first, by name. */
const more = (a, b) => {
  const left = new Map();
  for (const n of a.names) left.set(n, (left.get(n) ?? 0) + 1);
  const out = new Map();
  for (const n of b.names) (left.get(n) ?? 0) > 0 ? left.set(n, left.get(n) - 1) : out.set(n.replace(/\d+/g, '#'), (out.get(n.replace(/\d+/g, '#')) ?? 0) + 1);
  return [...out].map(([n, k]) => (k > 1 ? `${k} x ${n}` : n));
};
const sums = ({ names, ...n }) => JSON.stringify(n);
/** Starts a match and presses Cancel when the card shows this step (and at least so many of the things counted there). */
const callOff = (page, map, label, count = 0, later = 0) => page.evaluate(([map, label, count, later]) => new Promise((ok) => {
  const t0 = performance.now(), end = setTimeout(() => (mo.disconnect(), ok({ seen: false, last: document.querySelector('.deploying .what')?.textContent })), 200000);
  const look = () => {
    const text = document.querySelector('.deploying .what')?.textContent ?? '';
    if (!text.startsWith(label) || Number(/(\d+) of/.exec(text)?.[1] ?? 0) < count) return;
    const b = [...document.querySelectorAll('.deploying .ways button')].find((x) => /Cancel/.test(x.textContent));
    if (!b) return;
    mo.disconnect();
    clearTimeout(end);
    setTimeout(() => {
      b.click();
      ok({ seen: true, text, after: Math.round(performance.now() - t0) / 1000 });
    }, later);
  };
  const mo = new MutationObserver(look);
  mo.observe(document.getElementById('ui'), { childList: true, subtree: true, characterData: true });
  void window.__frontline.startMatch({ mode: map === 'meridian_island' ? 'training' : 'tdm', difficulty: 'regular', bots: map === 'meridian_island' ? 0 : 3, mixed: false, map });
}), [map, label, count, later]);
const state = (page) => page.evaluate(async () => {
  const F = window.__frontline, s = F.stage.scene, n = s.getFrameId();
  for (let i = 0; i < 100 && s.getFrameId() < n + 2; i++) await new Promise((r) => setTimeout(r, 100));
  return { map: F.stage.standing ?? 'none', whole: !F.stage.standing || F.stage.whole, hall: F.hall.active, game: !!F.game, drawn: s.getFrameId() > n, inert: document.querySelector('.menu').inert, menu: getComputedStyle(document.querySelector('.menu')).display !== 'none', card: !!document.querySelector('.deploying') };
});

// ------------------------------------------------------------------ called off at every step
await part('cancel', async () => {
  const o = await open({ phone: true }), { page } = o;
  const steps = [
    ['Drawing up the map'], ['Materials', 8], ['Walls and floors', 0, 500], ['Sky and light', 0, 150], ['Furniture', 4], ['Both teams'], ['Surfaces and shadows', 30], ['First look around', 1], ['Paths for the bots'],
  ];
  let first = null;
  for (const [label, count = 0, later = 0] of steps) {
    const was = o.errors.length, r = await callOff(page, 'meridian_island', label, count, later);
    if (label === 'Materials') await o.shot('01-back-to-the-menu');
    await o.menu();
    const s = await state(page);
    check(`called off at "${r.text ?? label}"`, r.seen && s.whole && s.hall && !s.game && s.drawn && !s.inert && s.menu && !s.card && o.errors.length === was, `${r.after ?? '–'} s, map kept: ${s.map}${o.errors.length > was ? `, errors: ${o.errors.slice(was).join(' | ')}` : ''}${r.seen ? '' : `, never seen (last: ${r.last})`}`);
    // on a phone nothing but the hall is there after any of them
    first = await holds(page);
  }
  // the first way through leaves what every match needs (materials, smoke, debris); a second one must leave nothing
  for (const [label, count = 0, later = 0] of steps.slice(-2)) {
    await callOff(page, 'meridian_island', label, count, later);
    await o.menu();
  }
  o.last = await holds(page);
  if (process.env.NAMES) console.log(more(first, o.last).join('\n'));
  const grown = Object.keys(first).filter((k) => k !== 'names' && o.last[k] > first[k] * 1.03 + 4);
  check('nothing is left behind by what was called off', !grown.length, `${sums(first)} then ${sums(o.last)}`);

  // the way through, with pictures of the card
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'blackwater' }));
  await page.waitForFunction(() => /of/.test(document.querySelector('.deploying .what')?.textContent ?? ''), null, { timeout: 120000 });
  await o.shot('02-card-phone');
  await page.waitForFunction(() => window.__frontline.game?.me, null, { timeout: 240000 });
  await sleep(1500);
  await o.shot('03-match-phone');
  const s = await page.evaluate(() => ({ map: window.__frontline.stage.map.id, alive: window.__frontline.game.me.alive, card: !!document.querySelector('.deploying') }));
  check('after all of that a match starts', s.map === 'blackwater' && s.alive && !s.card, JSON.stringify(s));
  check('no errors on the page', !o.errors.length, o.errors.join(' | '));
  await o.close();
});

// ------------------------------------------------------------------ Escape on a computer
await part('escape', async () => {
  const o = await open(), { page } = o;
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'dead_freight' }));
  await page.waitForFunction(() => /of/.test(document.querySelector('.deploying .what')?.textContent ?? ''), null, { timeout: 120000 });
  await o.shot('04-card-desktop');
  await page.keyboard.press('Escape');
  await o.menu();
  const s = await state(page);
  check('Escape calls the wait off', s.whole && s.hall && !s.game && s.drawn && s.menu, JSON.stringify(s));
  // the same through the mouse: browsers take it back with Escape and never tell the page about the key
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'dead_freight' }));
  await page.waitForFunction(() => /of/.test(document.querySelector('.deploying .what')?.textContent ?? ''), null, { timeout: 120000 });
  await page.bringToFront();
  await page.evaluate(() => document.exitPointerLock());
  await o.menu();
  check('giving the mouse back calls it off as well', !(await state(page)).game);
  // a computer keeps the last map: called off just when it is taken down for the next one
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'blackwater' }));
  await page.waitForFunction(() => window.__frontline.game?.me, null, { timeout: 240000 });
  await page.evaluate(() => void window.__frontline.leaveMatch());
  await o.menu();
  const kept = await state(page), c = await callOff(page, 'dead_freight', 'Clearing the last map');
  await o.menu();
  const after = await state(page);
  check('called off while the last map is taken down', kept.map === 'blackwater' && c.seen && after.whole && after.hall && !after.game && after.drawn && !after.inert && after.menu, `${kept.map} stood, then ${after.map}`);
  check('no errors on the page (Escape)', !o.errors.length, o.errors.join(' | '));
  await o.close();
});

// ------------------------------------------------------------------ the connection breaks
await part('line', async () => {
  const o = await open({ phone: true, plain: true }), { page, ctx } = o;
  // every picture of the walls fails twice and comes the third time: nobody notices
  const asked = new Map();
  await page.route('**/assets/textures/*/512/*', (r) => {
    const u = r.request().url(), n = (asked.get(u) ?? 0) + 1;
    asked.set(u, n);
    return n < 3 ? r.abort('connectionreset') : r.continue();
  });
  // then the line is gone for good
  await page.route('**/assets/light/df_*', (r) => (o.dead ? r.abort('internetdisconnected') : r.continue()));
  o.dead = true;
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'dead_freight' }));
  await page.waitForSelector('.deploying.failed', { timeout: 200000 });
  const text = await page.textContent('.deploying');
  check('a broken line is said in plain words, with a way on', /Could not start the match/.test(text) && /connection broke off/i.test(text) && /Try again/.test(text) && /Back to menu/.test(text), text);
  await o.shot('05-line-broken');
  await page.click('.deploying .ways .btn:not(.primary)');
  await o.menu();
  const back = await state(page).catch((e) => ({ error: e.message }));
  check('back in the hall', back.menu && back.hall && back.drawn, JSON.stringify(back));
  o.dead = true;
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'dead_freight' }));
  await page.waitForSelector('.deploying.failed', { timeout: 200000 });
  o.dead = false;
  await page.click('.deploying .ways .btn.primary');
  await page.waitForFunction(() => window.__frontline.game?.me, null, { timeout: 240000 });
  const s = await page.evaluate(() => ({ map: window.__frontline.stage.map.id, painted: [...window.__frontline.stage.mats.mats.keys()].filter((n) => !window.__frontline.stage.mats.scanned.has(n)) }));
  check('Try again gets through once the line is back', s.map === 'dead_freight', JSON.stringify(s));
  check('pictures that failed twice arrived in the end', asked.size > 20 && [...asked.values()].every((n) => n >= 3) && s.painted.every((n) => ['glass', 'rubber', 'grate', 'chainlink'].includes(n)), `${asked.size} pictures, painted by code: ${s.painted.join(', ')}`);
  check('no errors on the page (broken line)', !o.errors.length, o.errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ the game does not start
await part('start', async () => {
  const o = await open({ phone: true, wait: false, plain: true }), { page } = o;
  let dead = true;
  await page.route('**/assets/weapons/kit.glb*', (r) => (dead ? r.abort('connectionreset') : r.continue()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.boot-why', { timeout: 240000 });
  const text = await page.textContent('#boot');
  check('a start that fails says why, with a way on', /connection broke off/i.test(text) && /Try again/.test(text) && /Copy details/.test(text), text.replace(/\s+/g, ' ').trim());
  await o.shot('06-start-failed');
  dead = false;
  await page.click('.boot-ways .btn.primary');
  await o.menu();
  const told = await page.evaluate(() => ({ dialog: document.querySelector('.modal')?.textContent ?? '', hall: window.__frontline.hall.active }));
  check('the next try gets to the menu, without talk of a crash', !/closed by your device/.test(told.dialog), JSON.stringify(told));
  await o.close();
});

// ------------------------------------------------------------------ the device closed the game
const fallen = (doing, step, falls = 0) => ({ version: 'x', at: Date.now() - 60000, device: 'test', quality: 'mobile-high', doing, map: 'meridian_island', step, lines: [[0, 'start'], [20, `${doing} meridian_island`], [31.4, step]], seen: true, falls, fell: falls ? Date.now() - 90000 : undefined, restarts: [], took: {} });
await part('fall', async () => {
  const o = await open({ phone: true, settings: { quality: 'mobile-high', map: 'meridian_island' }, diary: fallen('loading', 'Furniture') }), { page } = o;
  const s = await page.evaluate(() => ({ text: document.querySelector('.modal')?.textContent ?? '', map: window.__frontline.stage.standing ?? 'none' }));
  check('after a fall the game says where it happened', /closed by your device/.test(s.text) && /Meridian Island was loading \("Furniture", after 11 s\)/.test(s.text), s.text);
  check('and starts with the hall alone', s.map === 'none', s.map);
  await o.shot('07-after-a-fall');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }), page.click('.modal .btn.primary')]);
  await o.menu();
  const n = await page.evaluate((S) => ({ quality: JSON.parse(localStorage.getItem(S)).quality, used: window.__frontline.stage.renderer.quality.id, modal: !!document.querySelector('.modal') }), SETTINGS);
  check('lighter graphics are taken over, and the question is not asked again', n.quality === 'mobile-balanced' && n.used === 'mobile-balanced' && !n.modal, JSON.stringify(n));
  await o.close();
});

// ------------------------------------------------------------------ the graphics are taken away
const during = async (name, brk, told) => {
  const o = await open({ phone: true }), { page } = o;
  void page.evaluate(() => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'blackwater' }));
  await page.waitForFunction(() => window.__frontline.game?.me, null, { timeout: 240000 });
  await sleep(1500);
  // two kills first: what they brought has to be there after the restart
  const before = await page.evaluate(() => {
    const F = window.__frontline, s = F.game.session, p = F.profile, me = s.match.players.get(s.localId);
    const foes = [...s.match.players.values()].filter((x) => x.team !== me.team && x.alive);
    for (const v of foes.slice(0, 2)) s.match.kill(v, me, 'kv7', false, 12, false);
    return { matches: p.stats.matches, history: p.history.length, xp: p.totalXp, kills: me.stats.kills, earned: me.stats.xp };
  });
  const gone = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(brk);
  await page.waitForSelector('.deploying.over', { timeout: 60000 });
  const text = await page.textContent('.deploying.over');
  await sleep(450);
  await o.shot(`08-${name}`);
  await gone;
  await o.menu();
  const s = await page.evaluate((D) => ({ why: JSON.parse(localStorage.getItem(D)).restarts.length, matches: window.__frontline.profile.stats.matches, history: window.__frontline.profile.history.length, last: window.__frontline.profile.history[0], xp: window.__frontline.profile.totalXp, dialog: document.querySelector('.modal')?.textContent ?? '' }), DIARY);
  check(`${name}: the player is told, and the game starts again by itself`, told.test(text) && s.why === 1 && !s.dialog, text);
  // it is in the history with everything it brought, but a win rate does not suffer from it
  check(`${name}: the match counts as far as it went`, before.kills >= 1 && before.earned > 0 && s.history === before.history + 1 && s.last?.result === 'cut' && s.last.kills >= before.kills && s.xp >= before.xp + before.earned && s.matches === before.matches,
    `${before.kills} kills and ${before.earned} XP before, then ${JSON.stringify({ result: s.last?.result, kills: s.last?.kills, xp: s.xp - before.xp, counted: s.matches - before.matches })}`);
  await o.close();
};
await part('graphics', () => during('graphics-lost', () => window.__frontline.stage.renderer.engine._gl.getExtension('WEBGL_lose_context').loseContext(), /graphics stopped/i));
await part('frame', () => during('broken-frame', () => { window.__frontline.stage.scene.render = () => { throw new Error('test'); }; }, /something went wrong/i));

// ------------------------------------------------------------------ the match is there and cannot be put on the screen
await part('entry', async () => {
  const o = await open({ phone: true }), { page } = o;
  const gone = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 240000 });
  gone.catch(() => {});
  await page.evaluate(() => {
    window.__frontline.stage.beginMatch = () => { throw new Error('test'); };
    void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 3, mixed: false, map: 'blackwater' });
  });
  await page.waitForSelector('.deploying.over', { timeout: 200000 });
  const text = await page.textContent('.deploying.over');
  await gone;
  await o.menu();
  check('a match that cannot be shown does not leave the card up for ever', /something went wrong/i.test(text) && /Start again/.test(text), text);
  await o.close();
});

await browser.close();
preview?.stop();
const bad = results.filter((r) => !r.ok);
writeFileSync(join(out, 'loading-report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
process.exit(bad.length ? 1 : 0);
