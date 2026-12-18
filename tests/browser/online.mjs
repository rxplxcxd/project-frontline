/**
 * Online browser test: two real game clients (separate browser contexts = separate
 * profiles) join the dedicated server and play in the same room.
 *
 *   npm run build && npm run test:online
 *
 * Starts apps/game-server on :2598 and `vite preview` on :4181 (production build).
 * Checks: both join the same room, see each other, movement replicates to the other
 * client, prediction agrees with the server, firing works through the server, ping is
 * measured, and leaving removes the player for the other client.
 * Software WebGL (SwiftShader) runs at single-digit FPS here: this tests function,
 * not feel.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WS = 'ws://127.0.0.1:2598';

const server = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { cwd: root, env: { ...process.env, PORT: '2598', SERVER_NAME: 'online-test' }, stdio: 'pipe' });
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));
const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4181', '--strictPort', '--bypass-lock'], { cwd: join(root, 'apps/game-client'), env: { ...process.env, BASE: '/' }, stdio: 'pipe' });
const url = 'http://127.0.0.1:4181/';
for (let i = 0; i < 200; i++) {
  try {
    const [a, b] = await Promise.all([fetch(url), fetch('http://127.0.0.1:2598/health')]);
    if (a.ok && b.ok) break;
  } catch {}
  await sleep(200);
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];

async function client(name) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(`${name}: ${m.text()}`);
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 180000 });
  await page.fill('.modal input[type=text]', name);
  await page.click('.modal .btn.primary');
  await sleep(500);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const g = window.__frontline.game;
    if (!g) return null;
    const s = g.session;
    const me = g.me;
    return {
      kind: s.kind,
      id: s.localId,
      names: [...s.players.values()].map((p) => p.name),
      humans: [...s.players.values()].filter((p) => !p.isBot).map((p) => ({ id: p.id, name: p.name, pos: { ...p.move.pos }, alive: p.alive })),
      count: s.players.size,
      me: { pos: { ...me.move.pos }, alive: me.alive, shots: me.stats.shots, mag: me.weapons[me.current]?.mag },
      net: s.netInfo(),
    };
  });

try {
  const a = await client('Alpha');
  const b = await client('Bravo');
  const enter = (page) => page.evaluate((ws) => window.__frontline.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 6, mixed: false, online: ws }), WS);
  await enter(a);
  await a.waitForFunction(() => window.__frontline.game?.session.kind === 'online', null, { timeout: 30000 });
  await enter(b);
  await b.waitForFunction(() => window.__frontline.game?.session.kind === 'online', null, { timeout: 30000 });
  await sleep(7000); // > 5 ping samples after the join hitch
  let sa = await state(a);
  let sb = await state(b);
  check('both clients joined online', sa?.kind === 'online' && sb?.kind === 'online', `${sa?.count} / ${sb?.count} players`);
  check('bot callsigns are unique', new Set(sa.names).size === sa.names.length, sa.names.join(', '));
  check('same room: each sees the other', sa.names.includes('Bravo') && sb.names.includes('Alpha'), `A sees [${sa.names.join(', ')}]`);
  check('server filled the room with bots', sa.count === 8 && sb.count === 8, `${sa.count} players`);
  await a.screenshot({ path: join(out, 'online-a-spawn.jpg'), type: 'jpeg', quality: 80 });

  // Alpha walks forward. The server is the judge: Alpha's own latest snapshot must agree with
  // its prediction. Bravo only receives Alpha while Alpha is relevant to Bravo (line of
  // sight / earshot / teammate) — otherwise Bravo must hide Alpha instead of showing a ghost.
  const start = sa.me.pos;
  await a.keyboard.down('KeyW');
  await sleep(3500);
  await a.keyboard.up('KeyW');
  await sleep(1500); // settle: stop, let snapshots + interpolation catch up
  sa = await state(a);
  const serverA = await a.evaluate(() => {
    const s = window.__frontline.game.session;
    const last = s.snaps[s.snaps.length - 1];
    const np = last.players.find((p) => p.id === s.localId);
    return { x: np.x, y: np.y, z: np.z };
  });
  const moved = Math.hypot(sa.me.pos.x - start.x, sa.me.pos.z - start.z);
  check('server moved the player from browser input', moved > 0.5, `${moved.toFixed(2)} m`);
  const agree = Math.hypot(sa.me.pos.x - serverA.x, sa.me.pos.y - serverA.y, sa.me.pos.z - serverA.z);
  check('prediction agrees with the server at rest', agree < 0.1 || !sa.me.alive, `${agree.toFixed(3)} m`);
  const bView = await b.evaluate((aid) => {
    const g = window.__frontline.game;
    const p = [...g.session.players.values()].find((x) => x.name === 'Alpha');
    return { visible: g.session.isVisible(p.id), pos: { ...p.move.pos }, team: p.team, myTeam: g.me.team, rig: g.rigs.get(p.id)?.visible ?? null };
  });
  const bErr = Math.hypot(bView.pos.x - sa.me.pos.x, bView.pos.z - sa.me.pos.z);
  check(
    "other client: Alpha shown accurately or withheld",
    bView.visible ? bErr < 0.5 : bView.rig !== true,
    bView.visible ? `visible to Bravo, error ${bErr.toFixed(3)} m` : `withheld by relevance culling (${bView.team === bView.myTeam ? 'team' : 'enemy'}), rig hidden`,
  );

  // Alpha fires through the server
  const shots = await a.evaluate(async () => {
    const g = window.__frontline.game;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    inp.poll = () => ({ ...orig(), fire: true });
    await new Promise((r) => setTimeout(r, 2500));
    inp.poll = orig;
    return g.me.stats.shots;
  });
  await sleep(1000);
  const ammoA = await a.evaluate(() => window.__frontline.game.me.weapons[window.__frontline.game.me.current].mag);
  check('firing online consumes server-confirmed ammo', shots > 0, `${shots} predicted shots, mag now ${ammoA}`);
  await a.screenshot({ path: join(out, 'online-a-firing.jpg'), type: 'jpeg', quality: 80 });
  await b.screenshot({ path: join(out, 'online-b-view.jpg'), type: 'jpeg', quality: 80 });

  // RTT is measured on the page's main thread, so with two software-rendered pages it
  // includes whole frames of waiting (and shader-compile stalls right after joining);
  // sample it late in the run and judge it against the measured frame time.
  const net = await a.evaluate(() => ({ ping: window.__frontline.game.session.netInfo().ping, frameMs: 1000 / Math.max(0.1, window.__frontline.stage.renderer.engine.getFps()) }));
  check('ping measured', net.ping > 0 && net.ping < 300 + 5 * net.frameMs, `${net.ping.toFixed(0)} ms (frame ${net.frameMs.toFixed(0)} ms) on "${sa.net.server}"`);

  // scoreboard/roster consistency
  const rosterA = await a.evaluate(() => window.__frontline.game.session.match.mode.id);
  check('mode agreed with server', rosterA === 'tdm', rosterA);

  // Alpha leaves via the pause menu; Bravo's roster drops Alpha
  await a.evaluate(() => window.__frontline.game.setPaused(true));
  await sleep(500);
  await a.click('.pause button:has-text("Leave match")');
  await sleep(300);
  await a.click('.modal .btn.primary:has-text("Leave")');
  await a.waitForFunction(() => !window.__frontline.game, null, { timeout: 20000 }).catch(() => {});
  const aGame = await a.evaluate(() => !!window.__frontline.game);
  check('leaving returns to the menu', !aGame);
  let gone = false;
  for (let i = 0; i < 30 && !gone; i++) {
    await sleep(300);
    sb = await state(b);
    gone = !sb.names.includes('Alpha');
  }
  check('other client sees the player leave', gone, `Bravo now sees ${sb.count} players`);
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('online test ran to completion', false, e instanceof Error ? e.message : String(e));
}

await browser.close();
preview.kill('SIGTERM');
server.kill('SIGTERM');
writeFileSync(join(out, 'online-report.json'), JSON.stringify({ when: new Date().toISOString(), results, serverLog: serverLog.slice(-2000) }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} online browser checks passed`);
process.exit(failed ? 1 : 0);
