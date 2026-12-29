/**
 * The end of a match (headless Chromium): the moment it is decided, the results, the rewards.
 *
 *   npm run build && npm run test:results            [--only=lines,skip,hand,keys,pad,touch,moment,game]
 *
 * The first parts run on the lab page (the sources, no 3D): invented matches of every outcome, but
 * booked for real, on every kind of screen. No reward may be out of sight when its turn comes, none may
 * be out of reach afterwards. The last part plays matches in the built game to their end.
 * Pictures go to tests/browser/out/results-*.jpg.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..'), out = path.join(here, 'out');
mkdirSync(out, { recursive: true });
let bad = 0, n = 0;
const check = (name, ok, detail = '') => {
  n++;
  if (!ok) bad++;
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
const needs = (...names) => !only || names.some((x) => only.includes(x));

const LAB = 4193, browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let vite = null;
if (needs('lines', 'skip', 'hand', 'keys', 'pad', 'touch', 'moment')) {
  vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(LAB), '--strictPort', '--bypass-lock'], { cwd: path.join(root, 'apps/game-client'), stdio: 'ignore', env: { ...process.env, BASE: '/' } });
  for (let i = 0; i < 200; i++) if (await fetch(`http://127.0.0.1:${LAB}/hud-lab.html`).then((r) => r.ok).catch(() => false)) break; else await sleep(200);
}
process.on('exit', () => vite?.kill());

/** Follows the rewards frame by frame: when each came, and when it could be seen whole. */
const follow = () => {
  const W = (window.__watch = { rows: [], from: performance.now() });
  const look = () => {
    const list = document.querySelector('.rw-list'), t = performance.now();
    if (list) {
      const box = list.getBoundingClientRect();
      [...list.querySelectorAll('.rw-l')].forEach((el, i) => {
        const w = (W.rows[i] ??= { born: t, seen: 0 }), r = el.getBoundingClientRect();
        if (!w.seen && box.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1) w.seen = t;
      });
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
async function lab(query, size, touch = false, init = null) {
  const [width, height] = size.split('x').map(Number), ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // the pictures behind it belong to the lab, not to the test
  const dot = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  await page.route('**/lab/*', (r) => (r.request().url().endsWith('.json') ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: dot, x0: -80, z0: -80, x1: 80, z1: 80 }) }) : r.fulfill({ contentType: 'image/gif', body: Buffer.from(dot.split(',')[1], 'base64') })));
  await page.addInitScript(follow);
  if (init) await page.addInitScript(init);
  await page.goto(`http://127.0.0.1:${LAB}/hud-lab.html?${query}`);
  await page.waitForFunction(() => window.__results, null, { timeout: 60000 });
  return { page, errors, close: () => ctx.close(), shot: (name) => page.screenshot({ path: path.join(out, `results-${name}.jpg`), type: 'jpeg', quality: 88 }) };
}
const settled = (page) => page.waitForFunction(() => document.querySelector('.rw.done') && !document.querySelector('.rw-list').getAnimations({ subtree: true }).some((a) => a.playState === 'running'), null, { timeout: 40000 });

/** Everything that has to be true of the finished screen, whatever its size. */
const reach = (page, touch) => page.evaluate((touch) => {
  const R = window.__results, p = R.report.progress, list = document.querySelector('.rw-list'), W = innerWidth, H = innerHeight, wrong = [];
  const inside = (r) => r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1;
  const free = (el) => {
    const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return inside(r) && !!at && (el.contains(at) || at.contains(el));
  };
  const rows = [...list.querySelectorAll('.rw-l')];
  if (rows.length !== p.rewards.length) wrong.push(`${rows.length} lines for ${p.rewards.length} rewards`);
  // each of them can be brought into sight, whole and with nothing on top of it
  const box = () => list.getBoundingClientRect();
  for (const [i, el] of rows.entries()) {
    const r = el.getBoundingClientRect(), b = box();
    if (r.top < b.top || r.bottom > b.bottom) list.scrollTop += r.top + r.height / 2 - (b.top + b.height / 2);
    const q = el.getBoundingClientRect(), c = box();
    if (q.top < c.top - 1 || q.bottom > c.bottom + 1 || !free(el)) wrong.push(`line ${i} (${el.className}) at ${Math.round(q.top)}–${Math.round(q.bottom)} in ${Math.round(c.top)}–${Math.round(c.bottom)}`);
  }
  const high = Math.round(box().height);
  list.scrollTop = 1e6;
  const next = list.querySelector('.rw-next');
  if (R.report.goals.length && (!next || next.getBoundingClientRect().bottom > box().bottom + 1)) wrong.push('"Next up" is not in reach');
  // sums
  const num = (q) => Number(document.querySelector(q).textContent.replace(/[^\d]/g, '')), sums = [num('.rw-sums div:nth-child(1) b'), num('.rw-sums div:nth-child(2) b'), num('.rw-lvl .rw-lv')];
  if (String(sums) !== String([p.xpGained, p.creditsGained, p.levelAfter])) wrong.push(`the head says ${sums}, booked were ${[p.xpGained, p.creditsGained, p.levelAfter]}`);
  // the two ways on
  const go = [...document.querySelectorAll('.r-foot .btn')];
  if (go.length !== 2) wrong.push(`${go.length} ways on`);
  for (const b of go) {
    const r = b.getBoundingClientRect();
    if (!free(b)) wrong.push(`"${b.textContent}" is covered or off the screen`);
    if (r.height < (touch ? 44 : 34)) wrong.push(`"${b.textContent}" is ${Math.round(r.height)} px high`);
  }
  if (document.documentElement.scrollWidth > W + 1 || document.documentElement.scrollHeight > H + 1) wrong.push('the page scrolls');
  // nothing sticks out at the side
  for (const el of document.querySelectorAll('.results *')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && !el.closest('.r-tabs') && !el.closest('svg') && getComputedStyle(el).visibility !== 'hidden' && (r.left < -2 || r.right > W + 2) && !el.closest('.r-scr')) wrong.push(`${el.className || el.tagName} sticks out: ${Math.round(r.left)}–${Math.round(r.right)}`);
  }
  // every panel opens and shows something
  for (const t of document.querySelectorAll('.r-tabs button')) {
    if (!t.getClientRects().length) continue;
    t.click();
    const pn = document.querySelector(`.results .r-p[data-p="${t.dataset.t}"]`), r = pn?.getBoundingClientRect();
    if (!r || r.height < 60 || !inside(r) || !pn.textContent.trim()) wrong.push(`panel ${t.dataset.t}: ${r ? `${Math.round(r.width)}x${Math.round(r.height)}` : 'missing'}`);
  }
  return { wrong: wrong.slice(0, 4), lines: rows.length, list: high, fit: document.querySelector('.results').dataset.fit, out: document.querySelector('.results').dataset.out };
}, touch);

// ---------------------------------------------------------------- every outcome, few and many rewards, every screen
await part('lines', async () => {
  const D = '1600x900', CASES = [
    ['victory, few rewards, desktop', 'out=win&amount=few&device=kbm', D],
    ['victory, everything at once (level 1 to 7), desktop', 'out=win&amount=huge&device=kbm', D],
    ['defeat, few rewards, desktop', 'out=loss&amount=few&device=kbm', D],
    ['defeat, everything at once, ultra-wide', 'out=loss&amount=huge&device=kbm', '2560x1080'],
    ['draw, controller, small desktop', 'out=draw&amount=some&device=gamepad', '1280x720'],
    ['podium without teams, 50 players, controller', 'out=podium&ffa&players=50&amount=many&device=gamepad', '1366x768'],
    ['nothing earned but the bonus, desktop', 'out=win&amount=none&device=kbm', '1280x800'],
    ['training, desktop', 'out=training&amount=few&device=kbm', '1440x900'],
    ['victory, everything at once, phone sideways with a notch', 'out=win&amount=huge&device=touch&l=59&r=59&b=21', '932x430', true],
    ['defeat, everything at once, small phone sideways', 'out=loss&amount=huge&device=touch', '667x375', true],
    ['victory, everything at once, narrow window', 'out=win&amount=huge&device=kbm', '390x844'],
    ['defeat, few rewards, narrow window', 'out=loss&amount=few&device=kbm', '390x844'],
    ['interrupted match, small phone', 'out=cut&amount=some&device=touch', '667x375', true],
    ['victory, many rewards, tablet', 'out=win&amount=many&device=touch', '1180x820', true],
    ['victory, many rewards, tablet sideways, 50 players', 'out=win&players=50&amount=many&device=touch', '1024x768', true],
  ];
  const run = async ([name, q, size, touch], k) => {
    const L = await lab(`scene=end&${q}`, size, touch);
    await settled(L.page);
    await sleep(500);
    await L.shot(`lines-${k + 1}`);
    const w = await L.page.evaluate(() => {
      const rows = window.__watch.rows, hits = window.__results.heard.filter((x) => x.rows > 0), late = [];
      rows.forEach((r, i) => {
        const next = rows[i + 1]?.born ?? Infinity;
        if (!r.seen || r.seen > next || r.seen - r.born > 900) late.push(`${i}: ${r.seen ? Math.round(r.seen - r.born) + ' ms' : 'never'}`);
      });
      return { late, sounds: new Set(hits.map((x) => x.rows)).size, all: rows.length, slow: Math.max(0, ...rows.map((r) => r.seen - r.born)), took: rows.length ? rows[rows.length - 1].born - rows[0].born : 0 };
    });
    const r = await reach(L.page, touch);
    check(`${name}: each reward is seen whole when it comes`, !w.late.length && w.sounds === w.all, `${w.all} lines in ${(w.took / 1000).toFixed(1)} s, at most ${Math.round(w.slow)} ms until seen, ${w.sounds} heard${w.late.length ? `; late: ${w.late.slice(0, 5).join(', ')}` : ''}`);
    check(`${name}: all of it stays in reach, the sums are right`, !r.wrong.length && !L.errors.length, [`${r.lines} lines in a list of ${r.list} px (${r.fit}, ${r.out})`, ...r.wrong, ...L.errors].join('; '));
    check(`${name}: nobody waits longer than ten seconds`, w.took < 10000);
    await L.close();
    return r.out;
  };
  const outs = [];
  for (let i = 0; i < CASES.length; i += 3) outs.push(...(await Promise.all(CASES.slice(i, i + 3).map((c, k) => run(c, i + k)))));
  check('victory, defeat, draw and practice each have their own face', outs[0] === 'won' && outs[2] === 'lost' && outs[4] === 'even' && outs[7] === 'calm', outs.join(', '));
});

// ---------------------------------------------------------------- impatient
await part('skip', async () => {
  const L = await lab('scene=end&out=win&amount=huge&device=kbm', '1600x900'), { page } = L;
  await page.waitForFunction(() => document.querySelectorAll('.rw-l').length >= 1);
  const before = await page.$$eval('.rw-l', (x) => x.length);
  await sleep(700);
  await page.click('.rw-skip');
  await sleep(120);
  const s = await page.evaluate(() => ({ rows: document.querySelectorAll('.rw-l').length, all: window.__results.report.progress.rewards.length, xp: document.querySelector('.rw-sums b').textContent, want: window.__results.report.progress.xpGained, next: !!document.querySelector('.rw-next'), up: document.querySelector('.rw-bar .rw-more.down[data-on]')?.textContent, heard: window.__results.heard.length }));
  check('"Show all" puts everything on the table at once', before < s.rows && s.rows === s.all && s.next && Number(s.xp.replace(/\D/g, '')) === s.want, `${before} -> ${s.rows} of ${s.all}, ${s.xp} XP`);
  check('and the bar below says how much more there is', /\d+ more/.test(s.up ?? ''), s.up);
  await sleep(1500);
  check('without a volley of sounds', (await page.evaluate(() => window.__results.heard.length)) - s.heard <= 1);
  const r = await reach(page, false);
  check('nothing is lost on the way', !r.wrong.length && !L.errors.length, [...r.wrong, ...L.errors].join('; ') || `${r.lines} lines`);
  await L.close();
  const Q = await lab('scene=end&out=win&amount=huge&device=kbm&still', '1600x900'), q = await Q.page.evaluate(() => ({ rows: document.querySelectorAll('.rw-l').length, all: window.__results.report.progress.rewards.length, busy: window.__results.screen.rewards.busy }));
  check('with reduced motion nothing has to be waited for', q.rows === q.all && !q.busy, `${q.rows} of ${q.all}`);
  await Q.close();
});

// ---------------------------------------------------------------- the player takes the list in hand
await part('hand', async () => {
  const L = await lab('scene=end&out=win&amount=huge&device=kbm', '1280x720'), { page } = L;
  await page.waitForFunction(() => document.querySelectorAll('.rw-l').length >= 14, null, { timeout: 20000 });
  const at = await page.evaluate(() => { const r = document.querySelector('.rw-list').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await page.mouse.move(...at);
  await page.mouse.wheel(0, -4000);
  await sleep(150);
  const a = await page.evaluate(() => ({ top: document.querySelector('.rw-list').scrollTop, rows: document.querySelectorAll('.rw-l').length, heard: window.__results.heard.filter((x) => x.rows).length }));
  await page.waitForFunction((k) => document.querySelectorAll('.rw-l').length >= k + 4, a.rows, { timeout: 20000 });
  const b = await page.evaluate(() => ({ top: document.querySelector('.rw-list').scrollTop, rows: document.querySelectorAll('.rw-l').length, heard: window.__results.heard.filter((x) => x.rows).length }));
  // a last step of its own that falls into the same picture as the wheel is added to the browser's scrolling: then it stands
  // a few pixels lower, and stays there
  check('whoever scrolls up while it runs is left in peace', a.top <= 40 && Math.abs(b.top - a.top) <= 2 && b.rows >= a.rows + 4, `${a.rows} -> ${b.rows} lines, list at ${a.top}, then at ${b.top}`);
  check('and hears nothing of lines that are out of sight', b.heard === a.heard, `${b.heard - a.heard} sounds`);
  const says = await page.evaluate(() => [...document.querySelectorAll('.rw-bar > *')].filter((e) => e.getClientRects().length && e.textContent).map((e) => e.textContent));
  check('but is told how many wait below', says.some((t) => /^\d+ more$/.test(t)), says.join(' | '));
  await L.shot('hand');
  await page.mouse.wheel(0, 9000);
  await page.waitForFunction(() => { const l = document.querySelector('.rw-list'); return l.scrollHeight - l.clientHeight - l.scrollTop < 60; }, null, { timeout: 5000 });
  const k = await page.evaluate(() => (window.__was = window.__results.heard.filter((x) => x.rows).length, document.querySelectorAll('.rw-l').length));
  await page.waitForFunction((n) => document.querySelectorAll('.rw-l').length >= n, k + 6, { timeout: 20000 });
  const c = await page.evaluate((k) => { const W = window.__watch.rows; return { missed: W.slice(k + 1, k + 4).filter((r, i) => !r.seen || r.seen > W[k + 2 + i].born).length, heard: window.__results.heard.filter((x) => x.rows).length - window.__was }; }, k);
  check('back at the end it follows again', !c.missed && c.heard >= 5, `${c.missed} missed, ${c.heard} heard`);
  await settled(page);
  await page.click('.rw-bar .rw-more[data-on]');
  await sleep(700);
  const up = await page.evaluate(() => { const l = document.querySelector('.rw-list'); return l.scrollHeight - l.clientHeight - l.scrollTop; });
  check('the bar takes the player back up', up > 60, `${Math.round(up)} px above the end`);
  // turning the device in the middle of it loses nothing
  await L.close();
  const T = await lab('scene=end&out=win&amount=huge&device=touch', '932x430', true);
  await T.page.waitForFunction(() => document.querySelectorAll('.rw-l').length >= 6);
  await T.page.setViewportSize({ width: 430, height: 932 });
  await T.page.waitForTimeout(500);
  await T.page.setViewportSize({ width: 932, height: 430 });
  await settled(T.page);
  const w = await T.page.evaluate(() => window.__watch.rows.filter((r) => !r.seen).length), r = await reach(T.page, true);
  check('turning the phone in the middle of it loses nothing', !w && !r.wrong.length && r.fit !== 'tall', [`${r.lines} lines, ${w} never seen`, ...r.wrong].join('; '));
  await T.close();
});

// ---------------------------------------------------------------- keyboard
const focused = (page) => page.evaluate(() => { const a = document.activeElement; const say = a?.cloneNode(true); say?.querySelectorAll?.('.ngs').forEach((x) => x.remove()); return { text: say?.textContent?.trim().slice(0, 40), cls: a?.className, frame: a?.classList.contains('nav-on'), tab: document.querySelector('.r-tabs .on')?.dataset.t, top: document.querySelector('.rw-list')?.scrollTop, calls: window.__results.calls.join(), nav: document.documentElement.dataset.nav }; });
await part('keys', async () => {
  const L = await lab('scene=end&out=win&amount=huge&device=kbm&keys&still', '1600x900'), { page } = L, key = async (k, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(k); return focused(page); };
  let f = await focused(page);
  check('keyboard: "Play again" has the focus, with a frame around it', /^Play again/.test(f.text) && f.frame, f.text);
  const tabs = [(await focused(page)).tab];
  for (let i = 0; i < 4; i++) tabs.push((await key('e')).tab);
  check('keyboard: Q and E change the page and come round', new Set(tabs.slice(0, 4)).size === 4 && tabs[4] === tabs[0] && (await key('q')).tab === tabs[3], tabs.join(' > '));
  // from the button up into the list, through it to its top, and back down
  await page.focus('.r-foot .btn.primary');
  let steps = 0;
  for (; steps < 60 && !(await page.evaluate(() => document.querySelector('.rw').contains(document.activeElement))); steps++) await key('ArrowUp');
  const inList = await focused(page);
  for (let i = 0; i < 80 && (await focused(page)).top > 0; i++) await key('ArrowUp');
  f = await focused(page);
  check('keyboard: the arrows walk through the whole list of rewards', steps < 6 && f.top === 0 && f.frame, `in after ${steps}, from "${inList.text}" to the top`);
  for (let i = 0; i < 120 && !/^(Play again|Main menu)/.test((await focused(page)).text); i++) await key('ArrowDown');
  f = await focused(page);
  check('keyboard: and down again to the buttons', /^(Play again|Main menu)/.test(f.text), f.text);
  await page.focus('.r-foot .btn.primary');
  await key('Enter');
  await sleep(60);
  await key('Enter');
  check('keyboard: Enter plays again, once', (await focused(page)).calls === 'again');
  await L.close();
  const E = await lab('scene=end&out=loss&amount=few&device=kbm&still', '1600x900');
  await E.page.keyboard.press('Escape');
  await E.page.keyboard.press('Escape');
  check('keyboard: Escape goes to the menu, once', (await focused(E.page)).calls === 'back');
  await E.close();
});

// ---------------------------------------------------------------- controller
const PAD = () => {
  const b = () => ({ pressed: false, touched: false, value: 0 }), pad = { connected: true, mapping: 'standard', id: 'Xbox Wireless Controller', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, b), timestamp: 0 };
  navigator.getGamepads = () => [pad, null, null, null];
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.__pad = pad;
  window.__press = async (i) => { pad.buttons[i].pressed = true; await frame(); pad.buttons[i].pressed = false; await frame(); };
  window.__stick = async (k, v, ms) => { pad.axes[k] = v; await new Promise((r) => setTimeout(r, ms)); pad.axes[k] = 0; await frame(); };
};
await part('pad', async () => {
  const L = await lab('scene=end&out=win&amount=huge&device=gamepad', '1280x720', false, PAD), { page } = L, press = (i) => page.evaluate((i) => window.__press(i), i);
  await page.waitForFunction(() => document.querySelectorAll('.rw-l').length >= 3);
  await sleep(600);
  let f = await focused(page);
  check('controller: while the rewards run, A shows all of them', /Show all/.test(f.text), f.text);
  await press(0);
  await sleep(100);
  const s = await page.evaluate(() => [document.querySelectorAll('.rw-l').length, window.__results.report.progress.rewards.length]);
  f = await focused(page);
  check('controller: then the focus is on "Play again"', s[0] === s[1] && /Play again/.test(f.text) && f.frame && f.nav === 'pad', `${s.join(' of ')}, "${f.text}"`);
  const tabs = [f.tab];
  for (const b of [5, 5, 4, 4]) { await press(b); tabs.push((await focused(page)).tab); }
  check('controller: the shoulder buttons change the page', tabs[1] !== tabs[0] && tabs[2] !== tabs[1] && tabs[3] === tabs[1] && tabs[4] === tabs[0], tabs.join(' > '));
  // the right stick scrolls the page in the middle; on a phone that is the list of rewards itself
  await page.click('.r-tabs [data-t="match"]');
  const scr = () => page.evaluate(() => { const l = document.querySelector('.r-p[data-p="match"] [data-list]'); return [l.scrollTop, l.scrollHeight - l.clientHeight]; }), s0 = await scr();
  await page.evaluate(() => window.__stick(3, 1, 500));
  const s1 = await scr();
  check('controller: the right stick scrolls', s0[1] < 4 || s1[0] > s0[0] + 40, `${s0[0]} -> ${Math.round(s1[0])} of ${Math.round(s0[1])}`);
  // from the button up into the list of rewards, which starts at its end, and through it to its top
  await page.focus('.r-foot .btn.primary');
  await page.evaluate(() => { const l = document.querySelector('.rw-list'); l.scrollTop = l.scrollHeight; l.dispatchEvent(new CustomEvent('userscroll')); });
  const from = (await focused(page)).top, inside = () => page.evaluate(() => document.querySelector('.rw').contains(document.activeElement));
  let steps = 0, ups = 0;
  for (; steps < 8 && !(await inside()); steps++) await press(12);
  for (; ups < 90 && (await inside()) && (await focused(page)).top > 0; ups++) await press(12);
  const up = await focused(page);
  check('controller: the d-pad gets into the list and to its top', from > 1000 && steps < 6 && up.top === 0 && up.frame && (await inside()), `in after ${steps}, from ${Math.round(from)} to ${up.top} in ${ups}`);
  await page.focus('.r-foot .btn.primary');
  await press(0);
  await press(0);
  check('controller: A plays again, once', (await focused(page)).calls === 'again');
  await L.close();
  const B = await lab('scene=end&out=loss&amount=few&device=gamepad&still', '1280x720', false, PAD);
  await sleep(200);
  await B.page.evaluate(() => window.__press(1));
  check('controller: B goes to the menu', (await focused(B.page)).calls === 'back');
  await B.close();
});

// ---------------------------------------------------------------- finger
await part('touch', async () => {
  const L = await lab('scene=end&out=win&amount=huge&device=touch&still', '844x390', true), { page } = L, cdp = await page.context().newCDPSession(page);
  const box = await page.evaluate(() => { const r = document.querySelector('.rw-list').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; });
  const swipe = async (dy) => {
    const at = (k) => [{ x: box.x, y: box.y - dy * 0.5 + dy * k }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
  };
  await page.evaluate(() => (document.querySelector('.rw-list').scrollTop = 0));
  await swipe(-box.h * 0.6);
  await sleep(300);
  const a = await page.evaluate(() => [document.querySelector('.rw-list').scrollTop, scrollY, document.querySelector('.rw-bar .rw-more[data-on]')?.textContent, document.querySelectorAll('.nav-on').length]);
  check('touch: a swipe moves the list and not the page', a[0] > 80 && a[1] === 0, `${Math.round(a[0])} px`);
  check('touch: no focus frame, no key prompts', a[3] === 0 && (await page.evaluate(() => ![...document.querySelectorAll('.results .ngs *')].some((e) => e.getClientRects().length))));
  for (let i = 0; i < 60 && (await page.evaluate(() => { const l = document.querySelector('.rw-list'); return l.scrollHeight - l.clientHeight - l.scrollTop; })) > 2; i++) await swipe(-box.h * 0.8);
  check('touch: swiping reaches the very end', await page.evaluate(() => document.querySelector('.rw-next').getBoundingClientRect().bottom <= document.querySelector('.rw-list').getBoundingClientRect().bottom + 1));
  const small = await page.evaluate(() => [...document.querySelectorAll('.results button')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && !b.closest('.rw-bar')).map((b) => ({ t: b.textContent.slice(0, 20), r: b.getBoundingClientRect() })).filter((b) => b.r.height < 43.5 || b.r.width < 43.5).map((b) => `${b.t} ${Math.round(b.r.width)}x${Math.round(b.r.height)}`));
  check('touch: every button is big enough for a thumb', !small.length, small.slice(0, 3).join(', '));
  // something new is put on from here
  await page.evaluate(() => document.querySelector('.rw-new .btn.small').scrollIntoView({ block: 'center' }));
  await page.tap('.rw-new .btn.small');
  const worn = await page.evaluate(() => ({ t: document.querySelector('.rw-new .btn.small').textContent, kept: JSON.parse(localStorage.getItem('frontline.profile.v2') ?? '{}').loadouts, id: window.__results.report.progress.rewards.find((r) => r.kind === 'attachment') }));
  check('touch: what is new can be put on at once', worn.t === 'Equipped' && Object.values(worn.kept?.[worn.id.weapon] ?? {}).includes(worn.id.item), `${worn.id.item} on the ${worn.id.weapon}`);
  await page.tap('.r-foot .btn:not(.primary)');
  check('touch: "Main menu" answers', (await focused(page)).calls === 'back' && !L.errors.length, L.errors.join('; '));
  await L.close();
});

// ---------------------------------------------------------------- the moment it is decided
await part('moment', async () => {
  for (const [how, q, size, touch] of [['victory', 'out=win&device=kbm', '1600x900'], ['defeat', 'out=loss&device=touch', '932x430', true]]) {
    const L = await lab(`scene=moment&amount=some&${q}`, size, touch), { page } = L;
    await sleep(150);
    await page.keyboard.press('Enter');
    await sleep(150);
    const a = await page.evaluate(() => { const m = document.querySelector('.moment'), b = m?.querySelector('.mo-out b').getBoundingClientRect(); return { m: m?.className, word: m?.querySelector('.mo-out').textContent, fits: b && b.left >= 0 && b.right <= innerWidth, results: !!document.querySelector('.results') }; });
    check(`${how}: its moment comes first, and a finger still on the trigger does not end it`, !!a.m && !a.results && a.fits && new RegExp(how, 'i').test(a.word), `${a.m}: ${a.word}`);
    await sleep(1100);
    await L.shot(`moment-${how}`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.results', { timeout: 3000 });
    await sleep(500);
    check(`${how}: a key goes on to the results and presses nothing there`, (await focused(page)).calls === '' && !(await page.$('.moment')) && !L.errors.length, L.errors.join('; '));
    await L.close();
  }
  const T = await lab('scene=moment&out=win&amount=some&device=kbm', '1280x720'), t0 = Date.now();
  await T.page.waitForSelector('.results', { timeout: 8000 });
  const took = Date.now() - t0;
  check('left alone it goes on by itself', took > 1500 && took < 5500, `${(took / 1000).toFixed(1)} s`);
  await T.close();
});
vite?.kill();

// ---------------------------------------------------------------- the built game
await part('game', async () => {
  const srv = process.env.URL ? null : await startPreview(4194, process.env.APP), url = process.env.URL ?? srv.url;
  const ctx = await browser.newContext({ viewport: { width: 740, height: 342 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await quietMouse(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify({ quality: 'mobile-balanced', map: 'blackwater', mode: 'tdm' }));
    if (!localStorage.getItem('frontline.profile.v2')) localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Tester', tutorialDone: true }));
  });
  const menu = async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.hall?.resting && document.querySelector('.menu') && !document.querySelector('#boot:not(.hide)'), null, { timeout: 240000 });
  };
  const alive = () => page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 300000 });
  /** Fights a little and lets the clock run out. */
  const fight = (how, kills) => page.evaluate(({ how, kills }) => {
    const g = window.__frontline.game, m = g.session.match, me = g.me, foes = [...m.players.values()].filter((x) => x.team !== me.team);
    for (let i = 0; i < kills; i++) { const v = foes[i % foes.length]; v.alive = true; m.kill(v, me, 'kv7', i % 3 === 0, 15 + i, false); }
    m.teamScore[me.team] = how === 'win' ? 40 : 12;
    m.teamScore[1 - me.team] = how === 'win' ? 22 : 41;
    m.timeLimit = m.time + 0.2;
  }, { how, kills });
  const kept = () => page.evaluate(() => { const p = JSON.parse(localStorage.getItem('frontline.profile.v2')), r = JSON.parse(localStorage.getItem('frontline.matches.v1') ?? '[]'); return { xp: p.totalXp ?? 0, credits: p.credits ?? window.__frontline?.profile.credits ?? 0, matches: p.stats?.matches ?? 0, wins: p.stats?.wins ?? 0, history: p.history?.length ?? 0, reports: r.length, gained: r[0]?.progress.xpGained, brought: r[0]?.progress.creditsGained, outcome: r[0]?.outcome, booked: p.booked?.length ?? 0 }; });
  const there = (sel, ms) => page.waitForFunction((s) => document.querySelector(s), sel, { timeout: ms });
  /** Pressed by the page itself: a picture takes seconds here, and a real click waits for two. */
  const push = (sel, text) => page.evaluate(([s, t]) => [...document.querySelectorAll(s)].find((b) => b.textContent.includes(t)).click(), [sel, text]);
  try {
    await menu();
    await page.evaluate(() => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 5, map: 'blackwater' }));
    await alive();
    const k0 = await kept();
    await fight('win', 6);
    await there('.moment', 120000);
    const k1 = await kept();
    check('game: booked before anything is shown', k1.reports === 1 && k1.outcome === 'win' && k1.gained > 0 && k1.xp - k0.xp === k1.gained && k1.credits - k0.credits === k1.brought && k1.wins === k0.wins + 1, `+${k1.gained} XP, +${k1.brought} credits`);
    // the worst moment for a page to go away
    await menu();
    const k2 = await kept();
    check('game: a page that goes away right then loses nothing and books nothing twice', k2.xp === k1.xp && k2.credits === k1.credits && k2.matches === k1.matches && k2.booked === 1);

    await page.evaluate(() => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 5, map: 'blackwater' }));
    await alive();
    await fight('win', 9);
    await there('.results', 120000);
    await page.waitForFunction(() => document.querySelectorAll('.rw-l').length > 2, null, { timeout: 60000 });
    const w = await page.evaluate(() => { const F = window.__frontline, S = F.ending, cam = F.stage.renderer.camera; const r = S.rigs.map(({ rig, at }) => ({ gun: rig.weapon?.id, at: at.side ?? 0 })); return { rigs: r, after: S.active, game: !!F.game, hud: getComputedStyle(document.querySelector('.hud') ?? document.body).display, touch: getComputedStyle(document.querySelector('.touch')).display, cam: [cam.position.x, cam.position.y, cam.position.z].every(Number.isFinite) }; });
    check('game: after a victory the player stands there with the two best of the squad, armed', w.after && w.rigs.length === 3 && w.rigs.every((r) => r.gun) && w.cam, JSON.stringify(w.rigs));
    check('game: nothing of the match is left on the screen', !w.game && w.touch === 'none', `touch ${w.touch}`);
    await page.screenshot({ path: path.join(out, 'results-game-win.jpg'), type: 'jpeg', quality: 88, timeout: 90000 });
    await push('.r-foot .btn', 'Play again');
    await there('.deploying', 20000);
    await alive();
    const again = await page.evaluate(() => { const s = window.__frontline.game.session; return { mode: s.mode.id, map: s.map.id, left: !!document.querySelector('.results, .moment'), t: s.time }; });
    check('game: "Play again" is the same match from the start', again.mode === 'tdm' && again.map === 'blackwater' && !again.left && again.t < 60, JSON.stringify(again));
    const k3 = await kept();

    await fight('loss', 3);
    await there('.moment.lost', 120000);
    await there('.results', 120000);
    const l = await page.evaluate(() => ({ out: document.querySelector('.results').dataset.out, rigs: window.__frontline.ending.rigs.length }));
    const k4 = await kept();
    check('game: a defeat looks different and still brings what was earned', l.out === 'lost' && l.rigs === 1 && k4.outcome === 'loss' && k4.xp - k3.xp === k4.gained && k4.gained > 0 && k4.wins === k3.wins && k4.matches === k3.matches + 1, `+${k4.gained} XP`);
    await page.screenshot({ path: path.join(out, 'results-game-loss.jpg'), type: 'jpeg', quality: 88, timeout: 90000 });
    await push('.r-foot .btn', 'Main menu');
    const L = lobby(page, { touch: true });
    await L.ready();
    const m = await page.evaluate(() => ({ after: window.__frontline.ending.active, active: window.__frontline.hall.active, left: document.querySelectorAll('.moment, .results, .deploying').length, cls: document.getElementById('render')?.className ?? '' }));
    check('game: "Main menu" leads back into the hall', !m.after && m.active && !m.left && !/mo-/.test(m.cls), JSON.stringify(m));

    // read again, from the career
    await L.go('profile');
    await L.tab('history');
    await there('button.mn-hist', 30000);
    const rows = await page.evaluate(() => document.querySelectorAll('button.mn-hist').length);
    await L.press('button.mn-hist');
    await there('.mn-review .results', 30000);
    const v = await page.evaluate(() => ({ out: document.querySelector('.results').dataset.out, lines: document.querySelectorAll('.rw-l').length, all: JSON.parse(localStorage.getItem('frontline.matches.v1'))[0].progress.rewards.length, equip: document.querySelectorAll('.rw-new .btn').length, foot: [...document.querySelectorAll('.r-foot .btn')].map((b) => [...b.childNodes].filter((c) => !c.classList?.contains('ngs')).map((c) => c.textContent).join('').trim()).join() }));
    check('game: a past match can be read again with all it brought', rows === 3 && v.out === 'lost' && v.lines === v.all && !v.equip && v.foot === 'Close', JSON.stringify({ rows, ...v }));
    await push('.r-foot .btn', 'Close');
    await page.waitForFunction(() => !document.querySelector('.mn-review'), null, { timeout: 30000 });
    const k5 = await kept();
    check('game: reading it changes nothing on the books', k5.xp === k4.xp && k5.credits === k4.credits && k5.booked === k4.booked && k5.reports === 3);
    check('game: no errors on the page', !errors.length, errors.slice(0, 2).join('; '));
  } finally {
    await ctx.close();
    srv?.stop();
  }
});

await browser.close();
console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
