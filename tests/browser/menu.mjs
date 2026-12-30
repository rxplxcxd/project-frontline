/**
 * The main menu: the hall, the ways through it, and everything that can be done at its six places, with
 * mouse, keys, controller and fingers. Runs on the built game.
 *
 *   npm run test:menu                      # apps/game-client/dist
 *   APP=<dir with dist/> node tests/browser/menu.mjs [--only=mouse,ways,guns,people,shop,profile,settings,saving,keys,pad,phone,sizes,play,stash]
 *
 * NOTE: software rendering makes about one picture a second here. What is measured in seconds includes that.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = join(dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(out, { recursive: true });
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',') ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
let last = null;
const part = async (name, run) => {
  if (only && !only.includes(name)) return;
  const t = Date.now();
  try {
    await run();
  } catch (e) {
    check(`${name}: ran to the end`, false, e.stack?.split('\n').slice(0, 3).join(' ') ?? e);
    // what it looked like when it got stuck
    const now = await last?.page.evaluate(() => {
      const F = window.__frontline, m = document.querySelector('.menu');
      return JSON.stringify({ at: m?.dataset.at, fit: m?.dataset.fit, hidden: m?.hidden, hall: F?.hall?.active, resting: F?.hall?.resting, station: F?.hall?.station, game: !!F?.game, page: document.querySelector('.mn-page')?.className, moving: document.querySelector('.mn-page')?.getAnimations({ subtree: true }).map((a) => `${a.animationName ?? a.transitionProperty} ${a.playState}`), modal: document.querySelector('.modal')?.textContent });
    }).catch(String);
    console.log(`      stuck at ${now}; errors: ${last?.errors.join(' | ')}`);
    await last?.shot(`stuck-${name}`).catch(() => {});
  }
  console.log(`      ${name}: ${((Date.now() - t) / 1000).toFixed(0)} s`);
};

const preview = process.env.URL ? null : await startPreview(Number(process.env.PORT ?? 4195), process.env.APP), url = process.env.URL ?? preview.url;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const PROFILE = 'frontline.profile.v2', SETTINGS = 'frontline.settings.v1';

/** A device with the game open. `safe`: what the notch and the home indicator take, as [top, right, bottom, left]. */
async function open({ size = [960, 540], touch = false, profile = {}, settings = {}, safe = null, pad = false, full = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|GPU stall/.test(m.text()) && errors.push(m.text()));
  await quietMouse(page);
  await page.addInitScript(([P, S, p, s, safe, full]) => {
    if (!localStorage.getItem(P)) localStorage.setItem(P, JSON.stringify({ name: 'Marlow', tutorialDone: true, ...p }));
    if (!localStorage.getItem(S)) localStorage.setItem(S, JSON.stringify({ quality: 'mobile-balanced', map: 'blackwater', mode: 'tdm', ...s }));
    if (full) Storage.prototype.setItem = () => { throw new DOMException('no room', 'QuotaExceededError'); };
    if (safe) document.addEventListener('readystatechange', () => ['t', 'r', 'b', 'l'].forEach((k, i) => document.documentElement.style.setProperty(`--safe-${k}`, `${safe[i]}px`)));
  }, [PROFILE, SETTINGS, profile, settings, safe, full]);
  if (pad) {
    await page.addInitScript(() => {
      const p = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), timestamp: 0 };
      window.__pad = p;
      window.__hit = (i, on) => { p.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 }; p.timestamp++; };
      navigator.getGamepads = () => [p, null, null, null];
    });
  }
  const t = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const L = lobby(page, { touch });
  const o = {
    ctx, page, L, errors,
    shot: (n) => page.screenshot({ path: join(out, `menu-${n}.jpg`), type: 'jpeg', quality: 86, timeout: 120000 }),
    profile: () => page.evaluate((P) => JSON.parse(localStorage.getItem(P)), PROFILE),
    settings: () => page.evaluate((S) => JSON.parse(localStorage.getItem(S)), SETTINGS),
    ev: (f, a) => page.evaluate(f, a),
    until: (f, a, ms = 60000) => page.waitForFunction(f, a, { timeout: ms, polling: 120 }),
    async end(name) {
      check(`${name}: no errors on the page`, !errors.length, errors.slice(0, 3).join(' | '));
      await ctx.close();
    },
  };
  last = o;
  await L.ready();
  o.took = (Date.now() - t) / 1000;
  return o;
}
/** Whatever is wider than its box, or hangs out of the screen: nothing of the page may. */
const spills = (page) => page.evaluate(() => {
  const bad = [], W = innerWidth, H = innerHeight;
  if (document.documentElement.scrollWidth > W || document.documentElement.scrollHeight > H) bad.push(`page ${document.documentElement.scrollWidth} x ${document.documentElement.scrollHeight}`);
  for (const e of document.querySelectorAll('.mn-page .mn-p, .mn-page .btn, .mn-top, .mn-back, .mn-me, .mn-page .mn-tabs, .mn-stats')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.left < -1 || r.right > W + 1 || r.top < -1 || (r.bottom > H + 1 && !e.closest('[data-list]'))) bad.push(`${e.className} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    if (e.matches('.btn') && e.scrollWidth > e.clientWidth + 2) bad.push(`"${e.textContent}" cut off`);
  }
  // text that is cut in the middle of a line without an ellipsis
  for (const e of document.querySelectorAll('.mn-page b, .mn-page h2, .mn-page h3, .mn-page dt, .mn-page dd, .mn-page .tx > span')) {
    if (e.clientWidth && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis' && getComputedStyle(e).display !== 'inline') bad.push(`"${e.textContent.slice(0, 30)}" too wide by ${e.scrollWidth - e.clientWidth}`);
  }
  return bad;
});
/**
 * Controls too small for a finger: what can be pressed here and answers to less than 40 px one way or the other.
 * Measured from the middle outwards, because some answer beyond their edge and others are partly covered.
 */
const REACH = `(e) => {
  const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const mine = (px, py) => { const t = document.elementFromPoint(px, py); return !!t && (e === t || e.contains(t) || (t.tagName === 'LABEL' && t.contains(e))); };
  if (!mine(x, y)) return null;
  const far = (dx, dy) => { let n = 0; while (n < 60 && mine(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
  return { w: far(1, 0) + far(-1, 0) + 1, h: far(0, 1) + far(0, -1) + 1 };
}`;
const small = (page, sel = '.menu button, .menu input, .menu .toggle') => page.evaluate(([sel, reach]) => {
  const size = eval(reach);
  // a row that is only half in the picture because its list goes on is no finding
  const whole = (e) => {
    const box = e.parentElement?.closest('[data-list], .mn-tabs, .mn-strip');
    if (!box) return true;
    const a = e.getBoundingClientRect(), b = box.getBoundingClientRect();
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && a.left >= b.left - 1 && a.right <= b.right + 1;
  };
  return [...document.querySelectorAll(sel)].filter((e) => !e.closest('[inert], .mn-calls') && e.offsetParent && !e.disabled && whole(e)).map((e) => ({ e, r: size(e) })).filter(({ r }) => r && (r.h < 40 || r.w < 40)).map(({ e, r }) => `${e.dataset.tab ?? e.dataset.to ?? (e.className || e.type)} ${r.w}x${r.h}`);
}, [sel, REACH]);
const PLACES = ['play', 'operators', 'weapons', 'shop', 'profile', 'settings'];

// ------------------------------------------------------------------ the hall with a mouse
await part('mouse', async () => {
  const o = await open({ size: [1280, 720], settings: { quality: 'pc-performance' } }), { page, L, ev } = o;
  check('the game opens in the hall', true, `${o.took.toFixed(1)} s until the camera is at rest`);
  const lies = await ev(() => {
    const F = window.__frontline, H = F.hall, V = F.stage.renderer.camera.position.constructor, s = H.list3d.spots.signs;
    return [...document.querySelectorAll('.mn-sign')].map((b) => {
      const [x0, y0, x1, y1, z] = s[b.dataset.to], a = { x: 0, y: 0 }, c = { x: 0, y: 0 }, r = b.getBoundingClientRect();
      H.spot(new V(x0, y1 + H.lifted, z), a);
      H.spot(new V(x1, y0 + H.lifted, z), c);
      return { to: b.dataset.to, off: Math.max(Math.abs(r.left - a.x), Math.abs(r.top - a.y), Math.abs(r.right - c.x), Math.abs(r.bottom - c.y)), text: b.textContent };
    });
  });
  check('six signs, each button exactly over its sign in the hall', lies.length === 6 && lies.every((l) => l.off < 6), lies.map((l) => `${l.text} ${l.off.toFixed(1)} px`).join(', '));
  const sign = await L.at('.mn-sign[data-to="weapons"]');
  await page.mouse.move(sign.x, sign.y);
  await o.until(() => window.__frontline.hall.hall.state.hot[2] > 0.5);
  const hot = await ev(() => window.__frontline.hall.hall.state.hot.map((v) => +v.toFixed(2)));
  check('the sign under the mouse has its lamp turned up, no other', hot[2] > 0.5 && hot.every((v, i) => i === 2 || v < 0.05), hot.join(' '));
  await o.shot('01-home');

  const meshes = await ev(() => window.__frontline.hall.hall.meshes.map((m) => m.uniqueId).join());
  for (const place of PLACES) {
    const t = Date.now();
    await L.press(await ev(() => document.querySelector('.menu').dataset.at === 'home') ? `.mn-sign[data-to="${place}"]` : `.mn-strip [data-to="${place}"]`);
    await o.until((p) => document.querySelector(`.p-${p}`), place);
    const seen = (Date.now() - t) / 1000;
    await L.there(place);
    const s = await spills(page);
    check(`${place}: there, and everything is inside the screen`, !s.length, s.length ? s.slice(0, 4).join(' | ') : `controls after ${seen.toFixed(1)} s`);
    await o.shot(`02-${place}`);
  }
  check('the hall is never loaded or built again on the way', meshes === (await ev(() => window.__frontline.hall.hall.meshes.map((m) => m.uniqueId).join())));
  // changed one's mind on the way
  await L.press('.mn-strip [data-to="shop"]');
  await sleep(500);
  await L.press('.mn-strip [data-to="weapons"]');
  await L.there('weapons');
  const now = await ev(() => ({ at: document.querySelector('.menu').dataset.at, station: window.__frontline.hall.station, pages: document.querySelectorAll('.mn-page').length, on: document.querySelector('.mn-strip .on').dataset.to }));
  check('another place chosen on the way: the camera turns off and arrives there', now.at === 'weapons' && now.station === 'weapons' && now.pages === 1 && now.on === 'weapons', JSON.stringify(now));
  await L.home();
  const lifted = await ev(() => +window.__frontline.hall.lifted.toFixed(2));
  await o.until(() => window.__frontline.hall.lifted < 0.05);
  check('back home the signs come down again', true, `were ${lifted} m up`);
  await o.end('mouse');
});

// ------------------------------------------------------------------ the camera on its way
await part('ways', async () => {
  // the clock goes by pictures here, 60 ms each: what a computer with 16 pictures a second would show
  const o = await open({ size: [480, 270] }), { L, ev } = o;
  const travel = (to, change = null) => ev(async ([to, change]) => {
    const F = window.__frontline, H = F.hall, c = F.stage.renderer.camera, scene = F.stage.scene, list = [], now = performance.now.bind(performance);
    let t = now(), at = 0, told = 0;
    performance.now = () => t;
    const add = () => list.push([c.position.x, c.position.y, c.position.z, (c.rotation.y * 180) / Math.PI, (c.rotation.x * 180) / Math.PI]);
    const near = H.near;
    H.near = (id) => { told ||= at; near(id); };
    add();
    const seen = scene.onAfterRenderObservable.add(() => { add(); t += 60; at += 60; });
    F.menu.go(to);
    const end = now() + 150000;
    while (H.flight && now() < end) {
      if (change && at > 600) { F.menu.go(change); change = null; }
      await new Promise((r) => setTimeout(r, 20));
    }
    scene.onAfterRenderObservable.remove(seen);
    H.near = near;
    const back = t - now();
    performance.now = () => now() + back;
    return { list, told, took: at };
  }, [to, change]);
  const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const judge = (name, r) => {
    const T = r.list, step = T.slice(1).map((p, i) => Math.hypot(p[0] - T[i][0], p[1] - T[i][1], p[2] - T[i][2])), bend = T.slice(1).map((p, i) => Math.max(turn(p[3], T[i][3]), Math.abs(p[4] - T[i][4])));
    const all = step.reduce((a, b) => a + b, 0), jerk = Math.max(...step.slice(1).map((s, i) => Math.abs(s - step[i])));
    // a cut would be a step that has nothing to do with the ones beside it: the speed may only change gently
    check(`${name}: one journey without a cut`, all > 3 && jerk < 0.6 && Math.max(...bend) < 14 && r.took < 4000, `${(r.took / 1000).toFixed(1)} s, ${all.toFixed(0)} m, at most ${Math.max(...step).toFixed(2)} m and ${Math.max(...bend).toFixed(1)}° from one picture to the next, steps differ by at most ${jerk.toFixed(2)} m, controls after ${(r.told / 1000).toFixed(1)} s`);
  };
  for (const [from, to] of [['home', 'play'], ['play', 'operators'], ['operators', 'weapons'], ['weapons', 'shop'], ['shop', 'profile'], ['profile', 'settings'], ['settings', 'home']]) judge(`${from} to ${to}`, await travel(to));
  judge('off to the shop, but then to the weapons', await travel('shop', 'weapons'));
  check('and it arrives where one wanted to go last', (await ev(() => [window.__frontline.hall.station, document.querySelector('.menu').dataset.at])).every((x) => x === 'weapons'), await ev(() => `${window.__frontline.hall.station} ${document.querySelector('.menu').dataset.at}`));
  // round and round the hall: nothing may pile up
  const round = async () => {
    for (const p of [...PLACES, 'home']) {
      await ev((to) => window.__frontline.menu.go(to), p);
      await L.there(p);
    }
    return ev(() => { const s = window.__frontline.stage.scene; return { meshes: s.meshes.length, materials: s.materials.length, textures: s.textures.length, nodes: s.transformNodes.length, elements: document.querySelectorAll('.menu *').length }; });
  };
  const a = await round(), b = await round();
  check('nothing piles up when one goes round and round', Object.keys(a).every((k) => b[k] <= a[k] + 1), `${JSON.stringify(a)} then ${JSON.stringify(b)}`);
  await o.end('ways');
});

// ------------------------------------------------------------------ the work bench
await part('blades', async () => {
  const o = await open({ size: [1280, 720], settings: { quality: 'pc-performance' }, profile: { level: 14, owned: ['title_rookie', 'camo_gold', 'camo_ember', 'camo_urban'] } }), { page, L, ev } = o;
  await L.go('weapons');
  await o.until(() => window.__frontline.hall.bench.raised);
  const words = () => ev(() => ({ name: document.querySelector('.mn-stats .hd b').textContent, dl: Object.fromEntries([...document.querySelectorAll('.mn-stats dl > div')].map((d) => [d.querySelector('dt').textContent, d.querySelector('dd').textContent])), mesh: window.__frontline.hall.bench.meshes.map((m) => m.name).join(), worn: window.__frontline.profile?.secondary }));
  for (const [id, name] of [['field', 'Tarpon'], ['claw', 'Gannet'], ['cane', 'Sugarline']]) {
    await L.press(`[data-weapon="${id}"]`);
    await o.until((id) => window.__frontline.hall.bench.raised && window.__frontline.hall.bench.meshes.some((m) => m.name.includes(`w_${id}_`)), id);
    const w = await words();
    check(`${name} lies on the bench, is carried in the second place and says what it does`, w.name.startsWith(name) && w.dl.Damage && w.dl.Reach && (await o.profile()).secondary === id, JSON.stringify(w));
    check(`${name}: nothing hangs out of the page`, !(await spills(page)).length, (await spills(page)).join(' | '));
    await o.shot(`15-${id}`);
  }
  await page.locator('.p-weapons [role="tab"]', { hasText: /camo/i }).click();
  await page.locator('.p-weapons .mn-camo:not(.locked):not([data-camo="none"])').first().click();
  await sleep(1500);
  const p = await o.profile();
  check('a blade wears a camo', !!p.camos.cane, JSON.stringify(p.camos));
  await o.shot('15-camo');
  await o.end('blades');
});

await part('guns', async () => {
  const mastery = { kv7: { level: 7, xp: 0 } };
  const o = await open({ size: [1280, 720], settings: { quality: 'pc-performance' }, profile: { level: 4, mastery } }), { page, L, ev } = o;
  await L.go('weapons');
  await o.until(() => window.__frontline.hall.bench.raised);
  const free = await ev(() => { const r = document.querySelector('.p-weapons [data-free]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  const angle = () => ev(() => { const B = window.__frontline.hall.bench; return { yaw: B.yaw, near: B.near, to: B.nearTo }; });
  const a0 = await angle();
  await page.mouse.move(free.x - 60, free.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(free.x - 60 + i * 30, free.y + i * 3);
  await page.mouse.up();
  const a1 = await angle();
  check('the weapon turns with the mouse', Math.abs(a1.yaw - a0.yaw) > 0.3, `${((a1.yaw - a0.yaw) * 57.3).toFixed(0)}°`);
  await page.mouse.wheel(0, -480);
  await o.until(() => window.__frontline.hall.bench.nearTo > 1.2);
  await o.shot('10-turned');
  await page.mouse.dblclick(free.x, free.y);
  await o.until(() => window.__frontline.hall.bench.nearTo === 1);
  check('the wheel brings it closer, a double click puts it back', true);
  await sleep(1500);
  const k0 = await angle();
  await page.keyboard.down('KeyD');
  await o.until((y) => Math.abs(window.__frontline.hall.bench.yaw - y) > 0.25, k0.yaw);
  await page.keyboard.up('KeyD');
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  const k1 = await angle();
  await page.keyboard.press('KeyR');
  check('the keys do the same: D turns it, + brings it closer, R puts it back', k1.to > 1.3 && (await angle()).to === 1, `${((k1.yaw - k0.yaw) * 57.3).toFixed(0)}°, ${k1.to.toFixed(2)} times as close`);
  check('how to turn it is said the first time', (await o.profile()).settings['hint.turn'] === 1);

  // attachments: tried on by pointing, kept by pressing
  const parts = () => ev(() => window.__frontline.hall.bench.meshes.map((m) => m.name.replace(/_bench$/, '')).sort().join());
  const numbers = () => ev(() => Object.fromEntries([...document.querySelectorAll('.mn-stats dl > div')].map((d) => [d.querySelector('dt').textContent, d.querySelector('dd').textContent])));
  const bare = await parts(), n0 = await numbers();
  await L.press('[data-slot="optic"]');
  const opt = await L.at('[data-att="reddot"]');
  await page.mouse.move(opt.x, opt.y);
  await sleep(400);
  const tried = await parts();
  await page.mouse.move(free.x, 20);
  await sleep(300);
  check('an attachment is tried on by pointing at it, and gone again afterwards', tried !== bare && (await parts()) === bare && !(await o.profile()).loadouts?.kv7?.optic, `${tried.split(',').length} parts, before ${bare.split(',').length}`);
  await L.press('[data-att="reddot"]');
  await sleep(300);
  const kept = await o.profile(), n1 = await numbers();
  check('pressed, it stays on the weapon and in the profile', (await parts()) !== bare && kept.loadouts?.kv7?.optic === 'reddot', JSON.stringify(kept.loadouts?.kv7));
  check('what it changes shows in the numbers', JSON.stringify(n0) !== JSON.stringify(n1), Object.keys(n0).filter((k) => n0[k] !== n1[k]).map((k) => `${k} ${n0[k]} → ${n1[k]}`).join(', '));
  await o.shot('11-optic');
  await L.press('[data-att="ranger3x"]');
  await sleep(300);
  check('one that is not earned yet can be looked at but not taken', (await o.profile()).loadouts?.kv7?.optic === 'reddot' && /mastery/i.test(await ev(() => document.querySelector('.toast')?.textContent ?? '')), await ev(() => document.querySelector('.toast')?.textContent ?? ''));
  // every slot, and what the game itself makes of it
  for (const [slot, att] of [['muzzle', 'comp'], ['underbarrel', 'vgrip'], ['barrel', 'longbarrel']]) {
    if (!(await page.$(`[data-att="${att}"]`))) await L.press(`[data-slot="${slot}"]`);
    await L.press(`[data-att="${att}"]`);
  }
  const full = (await o.profile()).loadouts.kv7;
  check('muzzle, grip and barrel as well', full.muzzle === 'comp' && full.underbarrel === 'vgrip' && full.barrel === 'longbarrel', JSON.stringify(full));
  await L.press(`[data-slot="muzzle"]`).catch(() => {});
  if (!(await page.$('[data-att="none"]'))) await L.press(`[data-slot="muzzle"]`);
  await L.press('[data-att="none"]');
  check('and taken off again', !(await o.profile()).loadouts.kv7.muzzle);

  // camos: tried on by pointing, kept by pressing, and to be seen on every weapon
  const worn = () => ev(() => [...new Set(window.__frontline.hall.bench.meshes.map((m) => m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint).filter((p) => p?.picture.isReady()).map((p) => p.id))].join());
  await L.tab('camo');
  const rust = await L.at('[data-camo="camo_rust"]');
  await page.mouse.move(rust.x, rust.y);
  await o.until(() => window.__frontline.hall.bench.meshes.some((m) => m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint?.picture.isReady()));
  const seen = await worn();
  await page.mouse.move(free.x, 20);
  await sleep(300);
  check('a camo is tried on by pointing at it, and gone again afterwards', seen === 'camo_rust' && !(await worn()) && !(await o.profile()).camos?.kv7, seen);
  await L.press('[data-camo="camo_rust"]');
  await page.mouse.move(free.x, 20);
  await sleep(300);
  check('pressed, it stays on the weapon and in the profile', (await worn()) === 'camo_rust' && (await o.profile()).camos.kv7 === 'camo_rust');
  await o.shot('12-camo');
  const share = await ev(() => {
    const B = window.__frontline.hall.bench, was = B.look, res = {};
    for (const w of ['kv7', 'vx9', 'm12', 'sr3', 'lr50', 'p9']) {
      B.set(w, {}, 'camo_rust');
      // how much of what is drawn wears it, by the area of its triangles
      const area = (m) => { const p = m.getVerticesData('position'), n = m.getIndices(); let a = 0; for (let i = 0; i < n.length; i += 3) { const v = (k) => [0, 1, 2].map((c) => p[n[i + k] * 3 + c]), [A, C, D] = [v(0), v(1), v(2)], e = C.map((x, c) => x - A[c]), f = D.map((x, c) => x - A[c]); a += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2; } return a; };
      const all = B.meshes.map((m) => [area(m), !!m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint]), sum = (l) => l.reduce((s, x) => s + x[0], 0);
      res[w] = Math.round((sum(all.filter((x) => x[1])) / sum(all)) * 100);
    }
    const [id, lo, camo] = JSON.parse(was);
    B.set(id, lo, camo || null);
    return res;
  });
  check('every weapon wears it where one sees it', Object.values(share).every((v) => v >= 20), Object.entries(share).map(([w, v]) => `${w} ${v} %`).join(', '));

  // another weapon, a field kit
  await L.press('[data-weapon="vx9"]');
  await o.until(() => window.__frontline.hall.bench.id === 'vx9');
  check('another weapon lies on the bench and is the one that is carried', (await o.profile()).primary === 'vx9');
  await L.press('[data-weapon="sr3"]');
  await sleep(500);
  check('one that is still locked can be looked at, not carried', (await ev(() => window.__frontline.hall.bench.id)) === 'sr3' && (await o.profile()).primary === 'vx9');
  await L.tab('kit');
  await L.press('[data-kit="medic"]');
  check('the field kit is kept', (await o.profile()).kit === 'medic');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await L.ready();
  await L.go('weapons');
  const again = await o.profile();
  check('all of it is still there after the page was loaded anew', again.camos.kv7 === 'camo_rust' && again.primary === 'vx9' && again.kit === 'medic' && again.loadouts.kv7.optic === 'reddot' && again.loadouts.kv7.barrel === 'longbarrel' && (await ev(() => window.__frontline.hall.bench.id)) === 'vx9');
  await o.end('guns');
});

// ------------------------------------------------------------------ the ready platform
await part('people', async () => {
  const o = await open({ profile: { camos: { kv7: 'camo_tiger' }, owned: ['title_rookie', 'camo_tiger'] } }), { page, L, ev } = o;
  await L.go('operators');
  const coat = await ev(() => [...new Set(window.__frontline.hall.ready.rig.weaponParts.map((p) => p.sourceMesh.material?.pluginManager?.getPlugin('WeaponPaint')?.paint?.id).filter(Boolean))].join());
  check('the operator carries the weapon in its camo', coat === 'camo_tiger', coat);
  if (await page.$('[data-tab="crews"]')) await L.tab('crews');
  // who stands there: only once their body is there and shown
  const who = () => ev(() => window.__frontline.hall.ready.rig?.b.key);
  const w0 = await who();
  await L.press('[data-faction="dockside"]');
  await o.until((w) => window.__frontline.hall.ready.rig?.b.key !== w, w0);
  check('another side stands on the platform', /^dockside_/.test(await who()) && (await o.profile()).settings.viewFaction === 'dockside', await who());
  if (await page.$('[data-tab="look"]')) await L.tab('look');
  const w1 = await who();
  const crew = await ev(async () => {
    const men = [...document.querySelectorAll('.p-operators .mn-man')], pics = men.map((b) => b.querySelector('.face img'));
    await Promise.all(pics.map((i) => i.decode().catch(() => {})));
    return { names: men.map((b) => b.querySelector('b').textContent), faces: pics.map((i) => i.naturalWidth), said: document.querySelector('.p-operators .mn-said').textContent };
  });
  check('three people to choose from, each with a name and a portrait', new Set(crew.names).size === 3 && crew.names.every(Boolean) && crew.faces.every((w) => w >= 200) && crew.said.length > 10, JSON.stringify(crew));
  await L.press('.p-operators .mn-man', crew.names[1]);
  await o.until((w) => window.__frontline.hall.ready.rig?.b.key !== w, w1);
  check('somebody else goes in, and the choice is kept', (await o.profile()).settings['look.dockside'] === 1 && (await who()) === 'dockside_1', `${await who()}: "${await ev(() => document.querySelector('.p-operators .mn-said').textContent)}"`);
  const st = await ev(() => { const b = [...document.querySelectorAll('.p-operators .seg')[0].querySelectorAll('button')]; return b.map((x) => x.textContent); });
  await L.press('.p-operators .seg button', st.at(-1));
  await sleep(600);
  check('and the stance changes', (await ev(() => window.__frontline.hall.ready.stance)) !== 'ease', `${st.join(', ')} → ${await ev(() => window.__frontline.hall.ready.stance)}`);
  const free = await ev(() => { const r = document.querySelector('.p-operators [data-free]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const y0 = await ev(() => window.__frontline.hall.ready.yaw);
  await page.mouse.move(free.x - 50, free.y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(free.x - 50 + i * 25, free.y);
  await page.mouse.up();
  check('the operator turns with the mouse', Math.abs((await ev(() => window.__frontline.hall.ready.yaw)) - y0) > 0.3);
  await page.mouse.wheel(0, -900);
  await o.until(() => window.__frontline.hall.ready.nearTo > 1.8);
  await sleep(3000);
  const face = await ev(() => { const H = window.__frontline.hall, q = { x: 0, y: 0 }; return H.spot(H.ready.head, q) ? [q.x / innerWidth, q.y / innerHeight].map((v) => +v.toFixed(2)) : null; });
  check('coming closer leads up to the face', face && face[0] > 0.1 && face[0] < 0.7 && face[1] > 0.2 && face[1] < 0.75, `face at ${face}`);
  await o.shot('20-operator');
  await o.end('people');
});

// ------------------------------------------------------------------ the stores
await part('shop', async () => {
  const o = await open({ profile: { credits: 1500 } }), { page, L, ev } = o;
  await L.go('shop');
  await L.press('[data-item="camo_signal"]');
  const coat = () => ev(() => [...new Set(window.__frontline.hall.counter.meshes.map((m) => m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint).filter((p) => p?.picture.isReady()).map((p) => p.id))].join());
  await o.until(() => window.__frontline.hall.counter.raised);
  await o.until(() => window.__frontline.hall.counter.meshes.some((m) => m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint?.id === 'camo_signal'));
  check('the own weapon is taken up from the counter and wears the chosen camo', (await ev(() => window.__frontline.hall.counter.id)) === 'kv7' && (await coat()) === 'camo_signal', await coat());
  const free = await ev(() => { const r = document.querySelector('.p-shop [data-free]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const y0 = await ev(() => window.__frontline.hall.counter.yaw);
  await page.mouse.move(free.x - 50, free.y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(free.x - 50 + i * 25, free.y);
  await page.mouse.up();
  check('and can be turned there', Math.abs((await ev(() => window.__frontline.hall.counter.yaw)) - y0) > 0.3);
  const before = await o.profile();
  await L.press('.p-shop .mn-go .btn.primary');
  await L.press('.modal .btn.primary');
  await sleep(400);
  const after = await o.profile();
  const owned = (p) => JSON.stringify(p).includes('"camo_signal"');
  check('bought with credits: paid once, owned', before.credits - after.credits === 1200 && owned(after), `${before.credits} → ${after.credits}`);
  check('the credits at the top are the ones in the profile', (await ev(() => document.querySelector('.mn-cr').textContent)).replace(/\D/g, '') === String(after.credits));
  await L.press('[data-item="camo_arctic"]');
  const short = await ev(() => { const b = document.querySelector('.p-shop .mn-go .btn'); return { off: b.disabled || b.getAttribute('aria-disabled') === 'true', text: b.textContent }; });
  await page.evaluate(() => document.querySelector('.p-shop .mn-go .btn').click());
  await sleep(300);
  check('too expensive: said so, and nothing is taken', /short/.test(short.text) && (await o.profile()).credits === after.credits && !(await page.$('.modal')), short.text);
  await L.tab('card');
  await o.until(() => window.__frontline.hall.counter.height < 0.05);
  check('while cards are looked at it lies on the counter, as it really is', (await coat()) === '' && Object.keys((await o.profile()).camos).length === 0, await coat());
  for (const t of ['title', 'camo']) await L.tab(t);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await L.ready();
  const again = await o.profile();
  check('a page that is loaded anew neither charges again nor forgets', again.credits === after.credits && owned(again));
  await o.shot('30-shop');
  await o.end('shop');
});

// ------------------------------------------------------------------ the lockers
await part('profile', async () => {
  const stats = { matches: 12, wins: 7, kills: 164, deaths: 82, assists: 31, headshots: 41, playtime: 5400 };
  const o = await open({ profile: { level: 9, xp: 300, totalXp: 21000, stats } }), { page, L, ev } = o;
  const have = await ev(() => { const p = window.__frontline.profile; return { level: p.level, kd: (p.stats.kills / p.stats.deaths).toFixed(2), kills: p.stats.kills, matches: p.stats.matches }; });
  await L.go('profile');
  const text = await ev(() => document.querySelector('.p-profile').textContent);
  check('level, matches and kills per death are the ones of the profile', text.includes(String(have.level)) && text.includes(have.kd) && text.includes(String(have.matches)), JSON.stringify(have));
  for (const t of ['challenges', 'progress', 'medals', 'history', 'overview']) {
    await L.tab(t);
    await sleep(250);
    const s = await spills(page);
    check(`profile, ${t}: filled and inside its panel`, (await ev(() => document.querySelector('.p-profile .a-more [data-list], .p-profile .a-more .mn-hold').textContent.trim().length)) > 10 && !s.length, s.slice(0, 3).join(' | '));
  }
  // a list longer than its panel scrolls to its very end
  await L.tab('medals');
  const scr = await L.at('.p-profile .a-more [data-list]');
  await page.mouse.move(scr.x, scr.y);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
  await sleep(1200);
  const end = await ev(() => { const l = document.querySelector('.p-profile .a-more [data-list]'), last = [...l.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().height).at(-1).getBoundingClientRect(), r = l.getBoundingClientRect(); return { rest: Math.round(l.scrollHeight - l.clientHeight - l.scrollTop), under: Math.round(last.bottom - r.bottom), more: l.hasAttribute('data-down') }; });
  check('the last medal can be read in full', end.rest <= 1 && end.under <= 1 && !end.more, JSON.stringify(end));
  await o.end('profile');
});

// ------------------------------------------------------------------ the control room
await part('settings', async () => {
  const o = await open(), { page, L, ev } = o;
  await L.go('settings');
  const names = await ev(() => [...document.querySelectorAll('.p-settings [data-tab]')].map((b) => b.dataset.tab));
  for (const t of names) {
    await L.tab(t);
    await sleep(250);
    const s = await spills(page), n = await ev(() => document.querySelector('.p-settings [data-list]').childElementCount);
    check(`settings, ${t}: there and inside the panel`, n > 0 && !s.length, s.slice(0, 3).join(' | '));
  }
  await L.tab('gameplay');
  const v0 = await ev(() => document.querySelector('.p-settings .toggle').classList.contains('on')), s0 = JSON.stringify(await o.settings());
  await L.press('.p-settings .toggle');
  await sleep(200);
  check('a switch switches and is kept', (await ev(() => document.querySelector('.p-settings .toggle').classList.contains('on'))) !== v0 && JSON.stringify(await o.settings()) !== s0);
  await page.focus('.p-settings input[type=range]');
  const f0 = (await o.settings()).fov ?? 0;
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await sleep(200);
  check('a slider moves with the keys', (await o.settings()).fov > f0, `${f0} → ${(await o.settings()).fov}`);
  // graphics changed while the hall is on: it goes on being drawn
  await L.tab('graphics');
  const n0 = await ev(() => window.__frontline.stage.scene.getFrameId());
  await ev(() => { const F = window.__frontline; F.menu.set('quality', 'pc-performance'); });
  await sleep(4000);
  const g = await ev(() => ({ q: window.__frontline.stage.renderer.quality.id, n: window.__frontline.stage.scene.getFrameId(), far: window.__frontline.stage.renderer.camera.maxZ, active: window.__frontline.hall.active }));
  check('other graphics take effect at once, and the hall stays', g.q === 'pc-performance' && g.n > n0 && g.active, JSON.stringify(g));
  await o.shot('40-settings');
  await o.end('settings');
});

// ------------------------------------------------------------------ with the keys alone
await part('saving', async () => {
  const mine = { level: 14, credits: 7300, mastery: {}, stats: { kills: 5, matches: 9 } };
  let o = await open({ profile: mine, touch: true, size: [844, 390] }), { page, L, ev } = o;
  const row = (t) => `.set-row:has(.lb:text-is("${t}")) button`, saved = () => ev((P) => JSON.parse(localStorage.getItem(P)), PROFILE), press = async (t) => {
    await page.locator(row(t)).evaluate((b) => b.scrollIntoView({ block: 'center' }));
    await page.locator(row(t)).tap({ timeout: 60000 });
  };
  const data = async () => {
    await L.go('settings');
    await L.press('.p-settings [role="tab"], .p-settings button', 'Profile data');
  };
  await data();
  // (no sheet for sharing in here: it comes as a download)
  await ev(() => (navigator.canShare = undefined));
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), press('Export profile')]);
  const path = join(out, 'profile.json');
  await file.saveAs(path);
  check('the profile comes as a file with name and day', /^frontline-Marlow-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), file.suggestedFilename());
  await press('Reset profile');
  await L.press('.modal .btn', 'Reset');
  await o.until(() => window.__frontline.profile.level === 1);
  check('a reset starts over, and offers the old one back', (await saved()).level === 1 && (await page.locator(row('Bring back the old profile')).count()) === 1);
  const choose = async (f) => {
    const [c] = await Promise.all([page.waitForEvent('filechooser', { timeout: 60000 }), press('Import profile')]);
    await c.setFiles(f);
  };
  await choose({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{"level":3,"hello":') });
  await o.until(() => /holds no FRONTLINE profile/.test(document.querySelector('.toasts')?.textContent ?? ''));
  check('a file that is none changes nothing, and is told so', (await saved()).level === 1 && !(await page.locator('.modal').count()));
  await choose(path);
  await o.until(() => document.querySelector('.modal .swap'));
  await o.shot('import');
  const words = await page.locator('.modal .swap').innerText();
  check('before an import one sees what changes', /14/.test(words) && /7,300/.test(words) && /Marlow/.test(words), words.replace(/\s+/g, ' '));
  await L.press('.modal .btn', 'Replace');
  await o.until(() => window.__frontline.profile.level === 14);
  const s = await saved();
  check('the import is there, and saved', s.level === 14 && s.credits === 7300 && s.stats.matches === 9);
  // a second window goes on, the first one follows
  const two = await page.context().newPage();
  await two.goto(new URL('version.json', page.url()).href).catch(() => {});
  await two.evaluate((P) => localStorage.setItem(P, JSON.stringify({ ...JSON.parse(localStorage.getItem(P)), credits: 8888 })), PROFILE);
  await o.until(() => window.__frontline.profile.credits === 8888);
  check('what another window saves is taken over', true);
  // damaged between two visits
  await two.evaluate((P) => localStorage.setItem(P, localStorage.getItem(P).slice(0, 200)), PROFILE);
  await two.close();
  await page.reload();
  await o.until(() => window.__frontline?.menu && document.querySelector('.mn-sign'), undefined, 120000);
  await o.until(() => /damaged/.test(document.querySelector('.toasts')?.textContent ?? ''));
  check('a damaged save is mended from the copy, and that is said', (await ev(() => window.__frontline.profile.level)) >= 1 && (await saved()).name === 'Marlow', `level ${(await saved()).level}`);
  await o.end('saving');

  o = await open({ profile: mine, full: true });
  ({ page, L, ev } = o);
  await o.until(() => /keeps nothing|is full/.test(document.querySelector('.modal')?.textContent ?? ''));
  check('where nothing can be kept, that is said, and the game runs', (await ev(() => window.__frontline.profile.level)) > 0);
  await o.shot('not-kept');
  await L.press('.modal .btn', 'Go on');
  await L.go('settings');
  await o.end('not kept');
});

await part('keys', async () => {
  const o = await open(), { page, L, ev } = o;
  const f = () => ev(() => { const e = document.activeElement; return { to: e?.dataset?.to, mode: e?.dataset?.mode, text: e?.textContent?.slice(0, 40), on: e?.classList.contains('nav-on'), list: document.querySelectorAll('.nav-on').length }; });
  await page.keyboard.press('ArrowRight');
  await sleep(200);
  const seen = [await f()];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowRight');
    await sleep(150);
    seen.push(await f());
  }
  const ids = [...new Set(seen.map((s) => s.to))];
  check('the arrow keys go from sign to sign, with one clear frame', ids.length >= 5 && seen.every((s) => s.on && s.list === 1), ids.join(' '));
  const now = (await f()).to;
  await page.keyboard.press('Enter');
  await L.there(now);
  check('Enter goes there', true, now);
  await page.keyboard.press('KeyE');
  await sleep(300);
  const next = await ev(() => document.querySelector('.menu').dataset.at);
  await L.there(next);
  await page.keyboard.press('KeyQ');
  await L.there(now);
  check('E and Q go to the next place and back', next !== now, `${now} → ${next} → ${now}`);
  await page.keyboard.press('Escape');
  await L.there('home');
  check('Escape leads home, to the sign one came from', (await f()).to === now, JSON.stringify(await f()));
  // to a match without touching the mouse
  await L.go('play');
  const step = () => ev(() => document.querySelector('.p-play').dataset.step), open3 = () => ev(() => document.activeElement?.dataset?.open), steps = [];
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 8 && (await open3()) !== 'mode'; i++) {
    await page.keyboard.press('ArrowUp');
    await sleep(120);
    steps.push(await open3());
  }
  check('the choice of the mode can be reached with the keys', (await open3()) === 'mode', steps.join(' > '));
  await page.keyboard.press('Enter');
  await o.until(() => document.querySelector('.p-play').dataset.step === 'mode');
  check('Enter opens it, with the focus on what is chosen', (await f()).mode === 'tdm', JSON.stringify(await f()));
  await page.keyboard.press('ArrowDown');
  await sleep(150);
  const to = (await f()).mode;
  await page.keyboard.press('Enter');
  await o.until(() => document.querySelector('.p-play').dataset.step === 'match');
  check('Enter chooses and leads back to the match, to the same place', to !== 'tdm' && (await open3()) === 'mode' && (await o.settings()).mode === to, `${to}, ${await open3()}`);
  // (beside it where the cards stand in two columns, below it where they stand in one)
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
    if ((await open3()) === 'map') break;
    await page.keyboard.press(k);
    await sleep(150);
  }
  await page.keyboard.press('Enter');
  await o.until(() => document.querySelector('.p-play').dataset.step === 'map');
  await page.keyboard.press('Escape');
  await o.until(() => document.querySelector('.p-play').dataset.step === 'match');
  check('Escape takes one step back and changes nothing', (await o.settings()).map === 'blackwater' && (await step()) === 'match');
  await o.end('keys');
});

// ------------------------------------------------------------------ with a controller alone
await part('pad', async () => {
  const o = await open({ pad: true }), { L, ev } = o;
  const hit = async (i, ms = 220) => {
    await ev((n) => window.__hit(n, true), i);
    await o.until((n) => window.__frontline.stage.scene.getFrameId() > n + 1, await ev(() => window.__frontline.stage.scene.getFrameId()));
    await sleep(ms);
    await ev((n) => window.__hit(n, false), i);
    await o.until((n) => window.__frontline.stage.scene.getFrameId() > n + 1, await ev(() => window.__frontline.stage.scene.getFrameId()));
  };
  const f = () => ev(() => { const e = document.activeElement; return { to: e?.dataset?.to, slot: e?.dataset?.slot, text: e?.textContent?.slice(0, 40), on: e?.classList.contains('nav-on'), nav: document.documentElement.dataset.nav }; });
  await hit(15);
  await hit(15);
  const a = await f();
  check('the cross goes from sign to sign', a.on && a.to && a.nav === 'pad', JSON.stringify(a));
  while ((await f()).to !== 'weapons') await hit((await ev(() => [...document.querySelectorAll('.mn-sign')].indexOf(document.activeElement))) < 2 ? 15 : 14);
  await hit(0);
  await L.there('weapons');
  check('A goes there', true);
  await o.until(() => window.__frontline.hall.bench.raised);
  const y0 = await ev(() => window.__frontline.hall.bench.yaw);
  await ev(() => { window.__pad.axes[2] = 1; });
  await sleep(2500);
  await ev(() => { window.__pad.axes[2] = 0; });
  const y1 = await ev(() => window.__frontline.hall.bench.yaw);
  check('the right stick turns the weapon', Math.abs(y1 - y0) > 0.3, `${((y1 - y0) * 57.3).toFixed(0)}°`);
  await ev(() => window.__hit(7, true));
  await sleep(1500);
  await ev(() => window.__hit(7, false));
  check('the right trigger brings it closer', (await ev(() => window.__frontline.hall.bench.nearTo)) > 1.2);
  await hit(5);
  await o.until(() => document.querySelector('.menu').dataset.at === 'shop');
  await L.there('shop');
  await hit(4);
  await L.there('weapons');
  check('LB and RB change the place', true);
  await hit(1);
  await L.there('home');
  check('B leads home', (await f()).to === 'weapons', JSON.stringify(await f()));
  await o.shot('50-pad');
  await o.end('pad');
});

// ------------------------------------------------------------------ on a phone and a tablet, sideways
await part('phone', async () => {
  for (const [name, size, safe] of [['held sideways', [844, 390], [0, 47, 21, 47]], ['small, sideways', [667, 375], null], ['a tablet', [1024, 768], [20, 0, 20, 0]]]) {
    const o = await open({ size, touch: true, safe }), { page, L, ev } = o, tag = name.replace(/\W+/g, '-');
    const home = await ev(() => { const b = [...document.querySelectorAll('.mn-sign')].map((e) => e.getBoundingClientRect()); return { fit: document.querySelector('.menu').dataset.fit, n: b.length, in: b.every((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) }; });
    const thin = await small(page, '.mn-sign');
    check(`${name}: six signs on the screen, large enough for a thumb`, home.n === 6 && home.in && !thin.length, [JSON.stringify(home), ...thin].join(' | '));
    await o.shot(`60-${tag}-home`);
    for (const place of PLACES) {
      await L.go(place);
      const s = await spills(page), t = await small(page);
      const under = await ev((safe) => { const b = document.querySelector('.mn-page').getBoundingClientRect(); return { left: b.left >= (safe?.[3] ?? 0), right: innerWidth - b.right >= (safe?.[1] ?? 0), low: innerHeight - b.bottom >= (safe?.[2] ?? 0) * 0.5 }; }, safe);
      check(`${name}, ${place}: inside the screen, clear of notch and corners, targets large enough`, !s.length && !t.length && Object.values(under).every(Boolean), [...s.slice(0, 3), ...t.slice(0, 4), JSON.stringify(under)].join(' | '));
      if (place === 'weapons') {
        // the hint about turning, held still: it must not lie on a label of the weapon
        await o.until(() => window.__frontline.hall.bench.raised);
        await sleep(1500);
        const h = await ev(() => {
          const F = window.__frontline, free = document.querySelector('.p-weapons [data-free]');
          document.querySelector('.mn-hint')?.remove();
          F.profile.settings['hint.turn'] = 0;
          F.menu.howTo(free);
          const el = document.querySelector('.mn-hint');
          el.getAnimations().forEach((a) => { a.pause(); a.currentTime = 3000; });
          const r = el.getBoundingClientRect(), on = [...document.querySelectorAll('.mn-call:not(.off) span')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map((e) => e.textContent);
          return { on, in: r.left >= 0 && r.right <= innerWidth && r.width > 60, labels: document.querySelectorAll('.mn-call:not(.off)').length };
        });
        check(`${name}: the hint about turning lies on none of the labels`, h.in && h.labels > 3 && !h.on.length, JSON.stringify(h));
      }
      await o.shot(`60-${tag}-${place}`);
    }
    // a finger scrolls the lists
    await L.go('settings');
    await L.tab('controls').catch(() => {});
    await sleep(300);
    const box = await ev(() => { const l = document.querySelector('.p-settings [data-list]'), r = l.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.75, h: r.height, max: l.scrollHeight - l.clientHeight }; });
    const cdp = await o.ctx.newCDPSession(page), touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x, y, id: 1 }] });
    await touch('touchStart', box.y);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', box.y - (box.h * 0.6 * i) / 8); await sleep(30); }
    await touch('touchEnd');
    await sleep(700);
    const moved = await ev(() => document.querySelector('.p-settings [data-list]').scrollTop);
    check(`${name}: a finger scrolls the list`, box.max < 4 || moved > 20, `${Math.round(moved)} of ${Math.round(box.max)} px`);
    if (name === 'held sideways') {
      // the weapon with one finger, then the phone turned upright and back
      await L.go('weapons');
      await o.until(() => window.__frontline.hall.bench.raised);
      const fr = await ev(() => { const r = document.querySelector('.p-weapons [data-free]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }), y0 = await ev(() => window.__frontline.hall.bench.yaw);
      const t2 = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: fr.y, id: 1 }] });
      await t2('touchStart', fr.x - 40);
      for (let i = 1; i <= 6; i++) { await t2('touchMove', fr.x - 40 + i * 16); await sleep(20); }
      await t2('touchEnd');
      check('a finger turns the weapon', Math.abs((await ev(() => window.__frontline.hall.bench.yaw)) - y0) > 0.15);
      await page.setViewportSize({ width: 390, height: 844 });
      await sleep(700);
      const card = await ev(() => getComputedStyle(document.querySelector('.turned')).display !== 'none');
      await page.setViewportSize({ width: 844, height: 390 });
      await sleep(1200);
      const s = await spills(page), at = await ev(() => ({ fit: document.querySelector('.menu').dataset.fit, page: !!document.querySelector('.p-weapons'), card: getComputedStyle(document.querySelector('.turned')).display !== 'none' }));
      check('turned upright and back: a card in between, then the same place as before', card && at.fit !== 'tall' && at.page && !at.card && !s.length, JSON.stringify({ card, ...at, s }));
    }
    await o.end(name);
  }
});

// ------------------------------------------------------------------ to a match and back
await part('sizes', async () => {
  // (panels slide in, and here that takes as long as the pictures do)
  const settled = async (page) => { let s = await spills(page); for (let i = 0; i < 12 && s.length; i++) (await sleep(400), (s = await spills(page))); return s; };
  // everything there is to choose, whole and big enough to press, on every size of screen
  for (const [name, size, safe] of [['iPhone 15 Pro Max', [932, 430], [0, 59, 21, 59]], ['iPhone SE', [667, 375], null], ['tablet', [1180, 820], null]]) {
    const o = await open({ size, safe, touch: true }), { L, ev, page } = o;
    await L.go('play');
    await sleep(700);
    const seen = (sel) => ev((sel) => { const l = document.querySelector('.p-play [data-list]')?.getBoundingClientRect(); return [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), in: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= (l?.top ?? 0) - 1 && r.bottom <= (l?.bottom ?? innerHeight) + 1 }; }); }, sel);
    const cards = await seen('.mn-pick');
    check(`${name}: mode, map, setting and opponents stand there at once, with the button below`, cards.length === 4 && cards.every((c) => c.in && c.h >= 48) && !(await settled(page)).length, JSON.stringify(cards));
    await L.press('[data-open="mode"]');
    const modes = await seen('.mn-row');
    check(`${name}: every mode without scrolling`, modes.length >= 9 && modes.every((c) => c.in && c.h >= 44), `${modes.filter((c) => c.in).length} of ${modes.length}, ${modes[0].w} x ${modes[0].h}`);
    await L.press('[data-mode="dom"]');
    await L.press('[data-open="map"]');
    await sleep(700); // panels slide in
    const maps = await seen('.mn-map');
    check(`${name}: maps as pictures one can make out`, maps.length >= 6 && maps.every((c) => c.w >= 140 && c.h >= 78) && maps.slice(0, 6).every((c) => c.in) && !(await settled(page)).length, `${maps.length}, ${maps[0].w} x ${maps[0].h}`);
    await L.press('[data-map="sunfall"]');
    await L.press('[data-open="time"]');
    await sleep(700);
    const sets = await seen('.mn-map'), pics = await ev(() => Promise.all([...document.querySelectorAll('.mn-map img')].map((i) => i.decode().then(() => i.naturalWidth, () => 0))));
    check(`${name}: every setting with its picture, without scrolling`, sets.length === 4 && sets.every((c) => c.in && c.w >= 140 && c.h >= 78) && pics.every((w) => w === 640) && !(await settled(page)).length, `${sets.length}, ${sets[0].w} x ${sets[0].h}, pictures ${pics.join(' ')}`);
    if (name === 'iPhone 15 Pro Max') await o.shot('82-setting');
    await L.press('[data-set="week"]');
    await L.press('[data-open="foes"]');
    await sleep(700);
    check(`${name}: opponents fit`, !(await settled(page)).length, (await settled(page)).join(' | '));
    await L.press('.mn-go .btn.primary');
    const st = await o.settings();
    check(`${name}: what was pressed is chosen`, st.mode === 'dom' && st.map === 'sunfall', `${st.mode}, ${st.map}`);
    await o.end(name);
  }
});

await part('play', async () => {
  const o = await open({ profile: { camos: { kv7: 'camo_signal', p9: 'camo_carbon' }, owned: ['title_rookie', 'camo_signal', 'camo_carbon'] } }), { page, L, ev } = o;
  await L.choose({ mode: 'kc', map: 'dead_freight', skill: 'Veteran' });
  // a day or a night of one's own: another one than this week's
  await L.press('[data-open="time"]');
  const own = await ev(() => [...document.querySelectorAll('.mn-map[data-set]')].map((e) => ({ id: e.dataset.set, name: e.querySelector('b').textContent, on: e.classList.contains('on'), pic: e.querySelector('img').getAttribute('src') })));
  const week = own.find((x) => x.id === 'week'), other = own.find((x) => x.id !== 'week' && x.pic !== week.pic);
  check('without a choice the setting of the week is on', week.on && own.filter((x) => x.on).length === 1, own.map((x) => `${x.id}${x.on ? '*' : ''}`).join(' '));
  await L.press(`[data-set="${other.id}"]`);
  const row = await ev(() => { const c = document.querySelector('[data-open="time"]'); return { name: c.querySelector('b').textContent, pic: c.querySelector('img').getAttribute('src') }; });
  check('the card shows the setting that was chosen', row.name === other.name && row.pic === other.pic, JSON.stringify(row));
  const st = await o.settings();
  check('what is chosen is kept', st.mode === 'kc' && st.map === 'dead_freight' && st.difficulty === 'veteran', JSON.stringify({ mode: st.mode, map: st.map, difficulty: st.difficulty }));
  await o.shot('70-map');
  await L.deploy();
  await o.until(() => document.querySelector('.deploying'));
  await o.until(() => window.__frontline.game?.me?.alive, null, 300000);
  const g = await ev(() => { const F = window.__frontline, s = F.game.session; return { mode: s.mode.id, map: s.map.id, bots: s.players.size, hall: F.hall.active, menu: getComputedStyle(document.querySelector('.menu')).display }; });
  check('the match is the one that was chosen, and nothing of the menu is left over it', g.mode === 'kc' && g.map === 'dead_freight' && g.bots > 4 && !g.hall && g.menu === 'none', JSON.stringify(g));
  const sky = await ev(() => { const F = window.__frontline; return { op: F.game.session.scenario.operation.id, variant: F.stage.atmosphere.variant }; });
  check('it is played in the setting that was chosen', sky.op === other.id && other.pic.includes(sky.variant.id), `${sky.op}, ${sky.variant.id}`);
  await sleep(2500);
  await o.shot('71-match');
  // what the weapon in the hands wears, and whether drawing the other one has to build anything
  const hands = () => ev(() => { const v = window.__frontline.stage.viewmodel; return [...new Set(v.meshes.map((m) => m.material?.pluginManager?.getPlugin('WeaponPaint')?.paint).filter((p) => p?.picture.isReady()).map((p) => p.id))].join(); });
  const first = await hands(), programs = () => ev(() => Object.keys(window.__frontline.stage.renderer.engine._compiledEffects).length), had = await programs();
  await page.keyboard.press('Digit2');
  await o.until(() => window.__frontline.game.me.current === 1);
  await sleep(2500);
  const second = await hands(), then = await programs();
  check('both weapons wear their camo in the match, and no shader is built for it', first === 'camo_signal' && second === 'camo_carbon' && then === had, `${first}, ${second}, ${had} → ${then} shaders`);
  await ev(() => window.__frontline.game.setPaused(true));
  await sleep(500);
  await L.press('.pause .btn', 'Leave match');
  await L.press('.modal .btn.primary', 'Leave');
  await L.ready();
  await L.go('play');
  const kept = await ev(() => document.querySelector('[data-open="time"] b').textContent);
  check('the setting is still chosen after the match', kept === other.name, kept);
  const back = await ev(() => ({ hall: window.__frontline.hall.active, game: !!window.__frontline.game, row: document.querySelector('[data-open="mode"] b')?.textContent, hud: getComputedStyle(document.querySelector('.hud') ?? document.body).display }));
  check('and back in the hall, with the same choice', back.hall && !back.game && back.row === 'Kill Confirmed', JSON.stringify(back));
  await o.shot('72-back');
  // the same way again: the map is still there on a computer, so it is quick
  await L.deploy();
  const t = Date.now();
  await o.until(() => window.__frontline.game?.me?.alive, null, 300000);
  check('a second match on the same map starts', true, `${((Date.now() - t) / 1000).toFixed(1)} s`);
  await o.end('play');
});

// what one lands with in Salvage: put on, bought, sold, a task taken; on a desktop, a phone held sideways and upright
await part('stash', async () => {
  for (const [name, size, touch] of [['wide', [1280, 720], false], ['low', [844, 390], true], ['tablet', [1024, 768], true]]) {
    const o = await open({ size, touch, settings: { mode: 'sv', map: 'meridian_island' } }), { page, L, ev } = o, S = () => ev(() => JSON.parse(localStorage.getItem('frontline.salvage.v1')));
    await ev(() => localStorage.removeItem('frontline.salvage.v1'));
    await L.go('play');
    const card = await ev(() => document.querySelector('[data-open="kit"]')?.textContent ?? '');
    check(`${name}: the match says what is at risk`, /nothing at risk/i.test(card), card);
    await o.shot(`80-${name}-match`);
    await L.press('[data-open="kit"]');
    await L.press('[data-key="dress"]');
    let s = await S();
    check(`${name}: dressed with one press`, s.on.guns[0]?.id === 'vx9' && s.on.vest === 1 && s.on.pack === 1 && s.on.ammo.light === 90, JSON.stringify(s.on));
    await o.shot(`81-${name}-kit`);
    await L.press('[data-key="on-vest"]');
    check(`${name}: one thing taken off lies in the store`, (await S()).store.vests[0] === 1 && !(await S()).on.vest);
    let odd = [...await spills(page), ...(touch ? await small(page, '.sv button') : [])];
    check(`${name}: kit: nothing hangs out or is too small`, !odd.length, odd.slice(0, 5).join(' | '));
    await L.press('[data-tab="office"]');
    const before = (await S()).money;
    await L.press('[data-key="buy-gearplate"]');
    s = await S();
    check(`${name}: bought for its price`, s.store.gear.plate === 1 && s.money === before - 90, `${before} → ${s.money}`);
    await L.press('[data-key="s-plate"]');
    check(`${name}: sold for less`, (await S()).money === before - 90 + 36);
    await o.shot(`82-${name}-office`);
    odd = await spills(page);
    await L.press('[data-tab="tasks"]');
    await L.press('[data-key="task2"]');
    check(`${name}: another task`, (await S()).task === 2 && !odd.length, odd.join(' | '));
    await o.shot(`83-${name}-tasks`);
    await L.press('.mn-go .primary', 'Done');
    const now = await ev(() => document.querySelector('[data-open="kit"]').textContent);
    check(`${name}: and back at the match it says so`, /at risk: [1-9]/i.test(now), now);
    await o.end(`stash ${name}`);
  }
});

await browser.close();
preview?.stop();
const bad = results.filter((r) => !r.ok);
writeFileSync(join(out, 'menu-report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(`\n${results.length - bad.length}/${results.length} menu checks passed`);
process.exit(bad.length ? 1 : 0);
