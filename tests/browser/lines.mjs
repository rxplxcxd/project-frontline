/**
 * What happens to a match when the line fails: `npm run build && npm run test:lines`. A real game client plays on a real server through a little
 * relay that this test can cut, hold up and close:
 *   - cut and back after a few seconds: said, and the same player goes on in the same match;
 *   - silent (nothing arrives and nobody hangs up, like a phone in a lift): noticed, said, and mended as soon as the line lives again;
 *   - from Wi-Fi to mobile data: the old line stays silent for ever, a new one would work, and the server still believes in the old one;
 *   - the server is gone for good: said, what was earned is kept, the menu is back and a match against bots starts.
 */
import { spawn } from 'node:child_process';
import { connect, createServer } from 'node:net';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), PORT = Number(process.env.PORT ?? 4183), BACK = PORT + 1000, FRONT = PORT + 1001;
const results = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, ok, detail = '') => (results.push(!!ok), console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`));

const server = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { cwd: root, env: { ...process.env, PORT: String(BACK), SERVER_NAME: 'line-test' }, stdio: process.env.LOUD ? ['ignore', 'inherit', 'inherit'] : 'ignore' });
process.on('exit', () => server.kill('SIGKILL'));
/**
 * The relay. `open`: new lines are let in. `silent`: nothing gets through either way, not even that somebody hung up; it is all kept and comes
 * when the line lives again, as in a real net. `lost`: lines of the net one has left, silent for good.
 */
const line = { open: true, silent: false, all: new Set() };
const relay = createServer((a) => {
  if (!line.open) return a.destroy();
  const b = connect(BACK, '127.0.0.1'), l = { lost: false, waiting: [], cut: () => (a.destroy(), b.destroy(), line.all.delete(l)) };
  const pass = (what) => (line.silent || l.lost ? l.waiting.push(what) : what());
  line.all.add(l);
  for (const [from, to] of [[a, b], [b, a]]) from.on('data', (d) => pass(() => to.write(d))).on('error', () => {}).on('close', () => pass(l.cut));
}).listen(FRONT, '127.0.0.1');
const cut = () => [...line.all].forEach((l) => l.cut());
const speak = () => ((line.silent = false), line.all.forEach((l) => !l.lost && l.waiting.splice(0).forEach((f) => f())));

const preview = await startPreview(PORT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  for (let i = 0; i < 200 && !(await fetch(`http://127.0.0.1:${BACK}/health`).then((r) => r.ok, () => false)); i++) await sleep(200);
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  await quietMouse(page);
  process.env.LOUD && page.on('console', (m) => /olyseus|onnect/.test(m.text()) && console.log('   ', Math.round(performance.now()), m.text().slice(0, 170)));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.getItem('frontline.profile.v2') ?? localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Alpha', tutorialDone: true }));
    // everything the player is told, with its time
    window.__told = [];
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => n.textContent && n.nodeType === 1 && /onnect|server|line|inactiv/i.test(n.textContent) && window.__told.push([Math.round(performance.now()), n.textContent.slice(0, 90)]))))
      .observe(document, { childList: true, subtree: true });
  });
  await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__frontline?.hall?.active && document.querySelector('.menu:not([hidden])') && !document.querySelector('#boot:not(.hide)'), null, { timeout: 240000 });
  const enter = (online) => page.evaluate((o) => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 5, mixed: false, ...o }), online ? { online: `ws://127.0.0.1:${FRONT}` } : {});
  await enter(true);
  await page.waitForFunction(() => window.__frontline.game?.session.kind === 'online' && window.__frontline.game.me.alive, null, { timeout: 240000 });
  await sleep(5000);
  const now = () => page.evaluate(() => { const g = window.__frontline.game; return g && { id: g.session.localId, time: g.session.time, count: g.session.players.size, others: [...g.session.players.values()].filter((p) => p.isBot).reduce((n, p) => n + p.move.pos.x + p.move.pos.z, 0) }; });
  const told = async (since, re) => (await page.evaluate(() => window.__told)).filter(([t, s]) => t >= since && re.test(s));
  const clock = () => page.evaluate(() => performance.now());
  const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) if (await f()) return (Date.now() - t) / 1000; return null; };
  /** Whether the world of the server moves on this screen. */
  const alive = async () => { const a = await now(); await sleep(2500); const b = await now(); return !!a && !!b && a.others !== b.others; };

  const was = await now();
  check('playing on the server', await alive(), JSON.stringify(was));

  let t = await clock();
  line.open = false;
  cut();
  const heard = await until(async () => (await told(t, /interrupted|reconnect/i)).length, 8000);
  await sleep(4000);
  check('a cut line is said at once', heard !== null, `after ${heard} s`);
  line.open = true;
  const back = await until(async () => (await told(t, /restored/i)).length, 20000), after = await now();
  check('it comes back by itself, as the same player in the same match', back !== null && after?.id === was.id && (await alive()), `${back} s after the line was there again, ${JSON.stringify(after)}`);

  await sleep(3000);
  t = await clock();
  line.silent = true;
  const noticed = await until(async () => (await told(t, /interrupted|reconnect|lost/i)).length, 25000);
  check('a line that only falls silent is noticed', noticed !== null && noticed < 8, `after ${noticed} s`);
  await sleep(1500);
  speak();
  const mended = await until(alive, 25000), again = await now();
  check('and mended when it lives again', mended !== null && again?.id === was.id, `after ${mended} s, ${JSON.stringify(again)}`);

  await sleep(6000);
  t = await clock();
  line.all.forEach((l) => (l.lost = true));
  const moved = await until(async () => (await told(t, /restored/i)).length, 30000), there = await now();
  check('from one net to another: back within seconds, as the same player', moved !== null && moved < 14 && there?.id === was.id && (await alive()), `after ${moved} s, ${JSON.stringify(there)}`);
  check('and once in the match, not twice', there?.count === was.count, `${there?.count} players`);

  await sleep(3000);
  t = await clock();
  line.open = false;
  server.kill('SIGKILL');
  cut();
  const over = await until(() => page.evaluate(() => !window.__frontline.game || !!document.querySelector('.results, .end-screen, .ending')), 60000);
  check('a server that is gone ends the match, and says so', over !== null && (await told(t, /server lost/i)).length > 0 && !(await told(t, /inactivity/i)).length, `after ${over} s; told: ${JSON.stringify((await told(t, /./)).map((x) => x[1]))}`);
  const home = await until(() => page.evaluate(() => {
    [...document.querySelectorAll('button')].find((b) => b.offsetParent && /main menu$/i.test(b.innerText.trim()))?.click();
    return window.__frontline.hall.active && !window.__frontline.game && getComputedStyle(document.querySelector('.menu')).display !== 'none';
  }), 90000);
  check('the menu is back', home !== null, `after ${home} s`);
  await enter(false);
  check('and a match against bots starts from there', await page.waitForFunction(() => window.__frontline.game?.session.kind === 'offline' && window.__frontline.game.me.alive, null, { timeout: 120000 }).then(() => true, () => false));
  check('no uncaught errors in the page', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('ran to the end', false, e instanceof Error ? e.message : String(e));
}
await browser.close();
preview.stop();
relay.close();
cut();
server.kill('SIGKILL');
console.log(`\n${results.filter(Boolean).length}/${results.length} line checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
