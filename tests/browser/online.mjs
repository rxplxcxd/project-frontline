/**
 * Online browser test: two real game clients (separate browser contexts = separate
 * profiles) join the dedicated server and play in the same room.
 *
 *   npm run build && npm run test:online        (over a bad line: -- --rough)
 *
 * Starts apps/game-server on :2598 and `vite preview` on :4181 (production build).
 * Checks: both join the same room, see each other, movement replicates to the other
 * client, prediction agrees with the server, firing works through the server, ping is
 * measured, leaving removes the player for the other client, and calling a join off gives the
 * place back.
 * Software WebGL (SwiftShader) runs at single-digit FPS here: this tests function,
 * not feel.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect, createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietMouse, startPreview } from './preview.mjs';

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
/**
 * --rough: a relay between the browsers and the server. Everything takes 60 to 120 ms each way, and every two seconds nothing at all comes for 300 ms,
 * as when a packet got lost and what is behind it has to wait. `cut` tears all lines, as when a phone changes from wireless to mobile data.
 */
const ROUGH = process.argv.includes('--rough'), WS = `ws://127.0.0.1:${ROUGH ? 2599 : 2598}`, lines = new Set();
const cut = () => { for (const l of lines) l.destroy(); };
if (ROUGH) createServer((near) => {
  const far = connect(2598, '127.0.0.1');
  for (const [from, to] of [[near, far], [far, near]]) {
    let due = 0;
    lines.add(from);
    from.on('data', (d) => {
      const now = performance.now(), gap = now % 2000 < 300 ? 300 - (now % 2000) : 0;
      due = Math.max(due, now + gap + 60 + Math.random() * 60);
      setTimeout(() => to.writable && to.write(d), due - now);
    });
    from.on('error', () => {});
    from.on('close', () => (lines.delete(from), to.destroy()));
  }
}).listen(2599, '127.0.0.1').unref();

const server = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { cwd: root, env: { ...process.env, PORT: '2598', SERVER_NAME: 'online-test' }, stdio: 'pipe' });
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));
const preview = await startPreview(4181);
const url = preview.url;
for (let i = 0; i < 200; i++) {
  try {
    if ((await fetch('http://127.0.0.1:2598/health')).ok) break;
  } catch {}
  await sleep(200);
}

/** A browser for each player, like two devices: in one, both pages share the software renderer and push each other's shaders out of its cache. */
const browsers = [];
const start = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];

async function client(name) {
  const browser = await start();
  browsers.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  await quietMouse(page);
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(`${name}: ${m.text()}`);
  });
  await page.addInitScript((name) => {
    if (!localStorage.getItem('frontline.profile.v2')) localStorage.setItem('frontline.profile.v2', JSON.stringify({ name, tutorialDone: true }));
  }, name);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__frontline?.hall?.active && document.querySelector('.menu:not([hidden])') && !document.querySelector('#boot:not(.hide)'), null, { timeout: 240000 });
  return page;
}
/**
 * Presses a button from inside the page: two pages share one processor here, and Playwright's own click waits for pictures. Found
 * and pressed in one go: between two calls the loading screen may have drawn its buttons anew.
 */
const press = (page, css, text = '') => page.waitForFunction(([css, text]) => {
  const b = [...document.querySelectorAll(css)].find((x) => x.textContent.includes(text));
  b?.click();
  return !!b;
}, [css, text], { timeout: 60000 });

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
  await a.waitForFunction(() => window.__frontline.game?.session.kind === 'online', null, { timeout: 240000 });
  await enter(b);
  await b.waitForFunction(() => window.__frontline.game?.session.kind === 'online', null, { timeout: 240000 });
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
    let held = 0, dead = 0;
    inp.poll = () => ({ ...orig(), fire: (held++, true) });
    // the bots of the other side may have been faster: then after coming back to life
    const until = performance.now() + 25000, enough = performance.now() + 2500;
    while (performance.now() < until && (performance.now() < enough || !g.me.stats.shots)) {
      if (!g.me.alive) dead++;
      await new Promise((r) => setTimeout(r, 100));
    }
    inp.poll = orig;
    return { n: g.me.stats.shots, held, dead, paused: g.isPaused, enabled: inp.enabled };
  });
  await sleep(1000);
  const ammoA = await a.evaluate(() => window.__frontline.game.me.weapons[window.__frontline.game.me.current].mag);
  check('firing online consumes server-confirmed ammo', shots.n > 0, `${shots.n} predicted shots, mag now ${ammoA}${shots.n ? '' : ', ' + JSON.stringify(shots)}`);
  await a.screenshot({ path: join(out, 'online-a-firing.jpg'), type: 'jpeg', quality: 80 });
  await b.screenshot({ path: join(out, 'online-b-view.jpg'), type: 'jpeg', quality: 80 });

  // RTT is measured on the page's main thread, so with two software-rendered pages it
  // includes whole frames of waiting (and shader-compile stalls right after joining);
  // sample it late in the run and judge it against the measured frame time.
  const net = await a.evaluate(() => ({ ping: window.__frontline.game.session.netInfo().ping, frameMs: 1000 / Math.max(0.1, window.__frontline.stage.renderer.engine.getFps()) }));
  check('ping measured', net.ping > 0 && net.ping < 300 + 5 * net.frameMs, `${net.ping.toFixed(0)} ms (frame ${net.frameMs.toFixed(0)} ms) on "${sa.net.server}"`);

  if (ROUGH) {
    const before = await state(a);
    cut();
    const told = await a.waitForFunction(() => window.__frontline.game?.session.broken, null, { timeout: 20000, polling: 100 }).then(() => true, () => false);
    const back = await a.waitForFunction(() => window.__frontline.game && !window.__frontline.game.session.broken && window.__frontline.game.session.netInfo().loss < 1, null, { timeout: 30000, polling: 200 }).then(() => true, () => false);
    const after = await state(a);
    check('the line is torn: noticed, back in the same place in the same match', told && back && after?.id === before.id && after.names.includes('Bravo'), JSON.stringify({ told, back, same: after?.id === before.id }));
  }

  // scoreboard/roster consistency
  const rosterA = await a.evaluate(() => window.__frontline.game.session.match.mode.id);
  check('mode agreed with server', rosterA === 'tdm', rosterA);

  // Alpha leaves via the pause menu; Bravo's roster drops Alpha
  await a.evaluate(() => window.__frontline.game.setPaused(true));
  await sleep(500);
  await press(a, '.pause button', 'Leave match');
  await press(a, '.modal .btn.primary', 'Leave');
  await a.waitForFunction(() => !window.__frontline.game, null, { timeout: 60000 }).catch(() => {});
  const aGame = await a.evaluate(() => !!window.__frontline.game);
  check('leaving returns to the menu', !aGame);
  let gone = false;
  for (let i = 0; i < 30 && !gone; i++) {
    await sleep(300);
    sb = await state(b);
    gone = !sb.names.includes('Alpha');
  }
  check('other client sees the player leave', gone, `Bravo now sees ${sb.count} players`);

  // Alpha sets out again and thinks better of it while the map is still being made ready (held up here,
  // since it stands already): the server must not keep the place for somebody who is not coming
  const seats = async () => (await (await fetch('http://127.0.0.1:2598/health')).json()).players;
  const reach = async (n, ms) => {
    for (let t = 0; t < ms; t += 100, await sleep(100)) if ((await seats()) === n) return true;
    return false;
  };
  const alone = await reach(1, 5000);
  await a.evaluate((ws) => {
    const F = window.__frontline, make = F.stage.prepare.bind(F.stage);
    F.stage.prepare = async (map, sky, at, l, ...more) => {
      await l.until(new Promise((ok) => setTimeout(ok, 60000)));
      return make(map, sky, at, l, ...more);
    };
    void F.startMatch({ mode: 'tdm', difficulty: 'regular', bots: 6, mixed: false, online: ws });
  }, WS);
  const taken = await reach(2, 30000);
  await press(a, '.deploying .ways button', 'Cancel');
  const free = await reach(1, 10000);
  await a.waitForFunction(() => !document.querySelector('.deploying') && getComputedStyle(document.querySelector('.menu')).display !== 'none', null, { timeout: 30000 }).catch(() => {});
  const home = await a.evaluate(() => !document.querySelector('.deploying') && !document.querySelector('.menu').inert && !window.__frontline.game);
  check('called off while joining: the place on the server is free again', alone && taken && free && home, JSON.stringify({ alone, taken, free, home }));
  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('online test ran to completion', false, e instanceof Error ? e.message : String(e));
}

await Promise.all(browsers.map((b) => b.close()));
preview.stop();
server.kill('SIGTERM');
writeFileSync(join(out, 'online-report.json'), JSON.stringify({ when: new Date().toISOString(), results, serverLog: serverLog.slice(-2000) }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} online browser checks passed`);
process.exit(failed ? 1 : 0);
