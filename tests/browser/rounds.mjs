/**
 * Whole rounds in the built game (headless Chromium): every mode on every map from the first second to the
 * result, "Play again" and back to the menu, with somebody at the keys who does everything a player may do.
 *
 *   npm run build && node tests/browser/rounds.mjs [--only=blackwater/tdm,…] [--secs=<shorter time limit>]
 *
 * The clock of the page is wound by the test, twenty pictures a second, and only every fortieth is drawn: a
 * match of ten minutes takes about one. Rules, bots, sounds, effects and the display run as they always do.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { before } from './clock.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3), out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
const ROUNDS = ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'].flatMap((map) => ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd'].map((mode) => ({ map, mode }))).filter((r) => !arg('only') || arg('only').split(',').some((o) => o === r.map || o === `${r.map}/${r.mode}`));
let bad = 0, n = 0;
const check = (name, ok, detail = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

/** Somebody who runs, jumps, aims, shoots, reloads, throws, heals, changes weapons and looks at the table. */
const play = () => {
  const F = window.__frontline, T = window.__clock, G = F.game, S = G.session, M = S.match, scene = F.stage.renderer.scene, cam = F.stage.renderer.camera, draw = scene.render.bind(scene);
  scene.render = (...a) => (window.__dry ? void cam.getViewMatrix(true) : draw(...a));
  const key = (t, code) => window.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true, cancelable: true })), mouse = (t, button) => (t === 'mousedown' ? F.stage.renderer.engine.getRenderingCanvas() : window).dispatchEvent(new MouseEvent(t, { button, bubbles: true, cancelable: true }));
  let seed = 7;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647, held = new Map(), R = { ticks: 0, deaths: 0, back: 0, odd: [], shots: 0, slow: 0, longest: 0 };
  const KEYS = [['KeyW', 2.5, 5], ['KeyW', 3, 5], ['ShiftLeft', 2, 3], ['KeyA', 0.8, 2], ['KeyD', 0.8, 2], ['KeyS', 0.6, 1], ['Space', 0.1, 2], ['ControlLeft', 0.8, 1.5], ['KeyR', 0.1, 2], ['Digit1', 0.1, 1], ['Digit2', 0.1, 1], ['KeyG', 0.6, 1], ['KeyE', 0.3, 1], ['KeyF', 0.3, 1], ['KeyV', 0.1, 0.7], ['Tab', 0.5, 0.6], ['KeyQ', 0.1, 0.6], ['KeyH', 0.4, 0.7], ['KeyX', 0.1, 0.6], ['KeyB', 0.1, 0.4]];
  const sum = KEYS.reduce((a, k) => a + k[2], 0), places = new Map(), start = S.time;
  let was = true, next = 0;
  window.__round = R;
  R.run = (ticks) => {
    for (let i = 0; i < ticks && F.game === G && !G.ended; i++) {
      const t = S.time, me = G.me;
      for (const [k, until] of held) if (t > until) { held.delete(k); k.startsWith('m') ? mouse('mouseup', +k[1]) : key('keyup', k); }
      if (t > next && !G.isPaused) {
        next = t + 0.15 + dice() * 0.4;
        let at = dice() * sum, k = KEYS[0];
        for (const c of KEYS) if ((at -= c[2]) < 0) { k = c; break; }
        if (!held.has(k[0])) { held.set(k[0], t + k[1]); key('keydown', k[0]); }
        for (const [b, share, secs] of [[0, 0.35, 0.5], [2, 0.2, 1.2]]) if (dice() < share && !held.has('m' + b)) { held.set('m' + b, t + secs); mouse('mousedown', b); }
      }
      // looks at the nearest opponent now and then, wanders otherwise
      if (me?.alive) {
        const foe = R.ticks % 100 < 60 && [...M.players.values()].filter((p) => p.alive && p.id !== me.id && (!M.mode.teams || p.team !== me.team)).sort((a, b) => Math.hypot(a.move.pos.x - me.move.pos.x, a.move.pos.z - me.move.pos.z) - Math.hypot(b.move.pos.x - me.move.pos.x, b.move.pos.z - me.move.pos.z))[0];
        if (foe) { const w = Math.atan2(foe.move.pos.x - me.move.pos.x, foe.move.pos.z - me.move.pos.z), d = Math.atan2(Math.sin(w - G.yaw), Math.cos(w - G.yaw)); G.yaw += Math.max(-0.25, Math.min(0.25, d)); G.pitch += (Math.atan2(me.move.pos.y - foe.move.pos.y + 0.3, Math.hypot(foe.move.pos.x - me.move.pos.x, foe.move.pos.z - me.move.pos.z)) - G.pitch) * 0.5; } else G.yaw += Math.sin(t * 0.7) * 0.05;
      }
      window.__dry = R.ticks % 40 !== 0;
      const a = performance.timeOrigin + performance.now();
      T.tick(50);
      R.ticks++;
      if (F.game !== G) break;
      if (was && !me.alive) R.deaths++;
      if (!was && me.alive) R.back++;
      was = me.alive;
      const c = cam.position;
      if (![c.x, c.y, c.z, G.yaw, G.pitch, me.hp].every(Number.isFinite)) R.odd.push(`${t.toFixed(1)}: not a number`);
      for (const p of M.players.values()) {
        const q = p.move.pos;
        if (![q.x, q.y, q.z].every(Number.isFinite)) R.odd.push(`${p.name} is nowhere`);
        else if (p.alive && q.y < -60) R.odd.push(`${p.name} fell out of the world`);
        const o = places.get(p.id) ?? { x: q.x, z: q.z, far: 0, still: 0, worst: 0, t };
        const d = Math.hypot(q.x - o.x, q.z - o.z);
        if (d > 1 || !p.alive) { o.far += p.alive ? d : 0; o.x = q.x; o.z = q.z; o.t = t; } else o.worst = Math.max(o.worst, t - o.t);
        places.set(p.id, o);
      }
      if (R.odd.length > 5) break;
    }
    for (const k of held.keys()) if (G.ended || F.game !== G) k.startsWith('m') ? mouse('mouseup', +k[1]) : key('keyup', k);
    return { ended: G.ended || F.game !== G, time: S.time - start, ticks: R.ticks };
  };
  R.report = () => {
    const ps = [...M.players.values()], bots = ps.filter((p) => p.id !== S.localId).map((p) => places.get(p.id));
    return { deaths: R.deaths, back: R.back, odd: R.odd, scores: [...M.teamScore], limit: M.scoreLimit ?? M.mode.scoreLimit, time: M.time, timeLimit: M.timeLimit, kills: ps.reduce((a, p) => a + p.stats.kills, 0), died: ps.reduce((a, p) => a + p.stats.deaths, 0), players: ps.length, best: Math.max(...ps.map((p) => p.stats.score)), least: Math.min(...bots.map((b) => b.far)), stood: Math.max(...bots.map((b) => b.worst)), mine: (({ shots, hits, damage, kills }) => ({ shots, hits, damage: Math.round(damage), kills }))(M.players.get(S.localId).stats) };
  };
};

const srv = await startPreview(Number(process.env.PORT ?? 4197), process.env.APP), browser = await chromium.launch();
mkdirSync(out, { recursive: true });
try {
  for (const [i, { map, mode }] of ROUNDS.entries()) {
    const name = `${map}/${mode}`, ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [], from = Date.now();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await quietMouse(page);
    await page.addInitScript(before);
    await page.addInitScript((map) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality: 'mobile-performance', adaptive: false, tutorialHints: false }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Rounds', tutorialDone: true }));
    }, map);
    try {
      await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
      await page.evaluate((o) => void window.__frontline.startMatch({ ...o, difficulty: 'regular', bots: 9, mixed: true }), { map, mode });
      await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
      await page.evaluate((secs) => { const G = window.__frontline.game; if (G.isPaused) G.setPaused(false); if (secs) G.session.match.timeLimit = secs; window.__clock.hold(); }, Number(arg('secs') ?? 0));
      await page.waitForFunction(() => window.__clock.waiting > 0, null, { polling: 50, timeout: 60000 });
      await page.evaluate(play);
      let s = { ended: false, time: 0 };
      const long = Date.now() + 900000;
      while (!s.ended && Date.now() < long) {
        s = await page.evaluate(() => window.__round.run(200));
        // once in the middle: a pause must hold the match, and going on must go on
        if (i % 2 === 0 && s.ticks === 1000) {
          const held = await page.evaluate(() => { const G = window.__frontline.game, a = G.session.time; G.setPaused(true); for (let k = 0; k < 40; k++) window.__clock.tick(50); const b = G.session.time; G.setPaused(false); for (let k = 0; k < 4; k++) window.__clock.tick(50); return { stood: b - a, on: G.session.time - b, paused: G.isPaused }; });
          check(`${name}: a pause stops the match, and it goes on afterwards`, held.stood < 0.11 && held.on > 0.1 && !held.paused, JSON.stringify(held));
        }
        if ((await page.evaluate(() => window.__round.odd.length)) > 5) break;
      }
      const r = await page.evaluate(() => window.__round.report());
      check(`${name}: played to the end`, s.ended, `${r.time.toFixed(0)} s of at most ${r.timeLimit}, ${mode === 'ffa' ? `best ${r.best}` : r.scores.map((x) => Math.floor(x)).join(' : ')}, ${r.kills} kills, ${((Date.now() - from) / 1000).toFixed(0)} s here`);
      check(`${name}: nothing impossible on the way`, !r.odd.length, r.odd.slice(0, 3).join(' | '));
      check(`${name}: whoever dies comes back`, r.deaths > 0 && r.deaths - r.back <= 1, `${r.deaths} times down, ${r.back} times back`);
      check(`${name}: whoever plays shoots and does damage`, r.mine.shots > 20 && r.mine.damage > 0, JSON.stringify(r.mine));
      check(`${name}: every other player is on the move`, r.least > 60 && r.stood < 60, `least ${r.least.toFixed(0)} m, longest in one place ${r.stood.toFixed(0)} s`);
      check(`${name}: it was a fight`, r.kills >= r.players && r.died >= r.kills, `${r.kills} kills, ${r.died} deaths`);
      // the ending has its own clockwork: wind on until the results stand
      const there = await page.evaluate(async () => { window.__dry = true; for (let k = 0; k < 1500 && !document.querySelector('.results .r-foot .btn'); k++) { window.__clock.tick(50); await new Promise((ok) => setTimeout(ok, 4)); } return { shown: !!document.querySelector('.results'), out: document.querySelector('.results')?.dataset.out, reports: JSON.parse(localStorage.getItem('frontline.matches.v1') ?? '[]').length }; });
      check(`${name}: the result is shown and kept`, there.shown && !!there.out && there.reports === 1, JSON.stringify(there));
      const [text, next] = i % 2 ? ['Main menu', 'menu'] : ['Play again', 'match'];
      const went = await page.evaluate(async ([text, next]) => {
        const F = window.__frontline, until = Date.now() + 280000, ok = () => (next === 'match' ? F.game?.me?.alive && F.game.session.time < 60 : !F.game && F.hall.active && !document.querySelector('.results'));
        window.__dry = false; // loading waits for drawn pictures
        // while the rewards are still being counted a first press only hurries them: pressed again until it leads away
        for (let k = 0; !ok() && Date.now() < until; k++) {
          if (k % 40 === 0) [...document.querySelectorAll('.r-foot .btn')].find((b) => b.textContent.includes(text))?.click();
          window.__clock.tick(50);
          await new Promise((r) => setTimeout(r, 10));
        }
        return { ok: ok(), game: !!F.game, alive: !!F.game?.me?.alive, time: F.game?.session.time, said: document.querySelector('.deploying, #boot:not(.hide)')?.textContent?.slice(0, 80) };
      }, [text, next]);
      check(`${name}: "${text}" leads there`, went.ok, JSON.stringify(went));
    } catch (e) {
      check(`${name}: runs`, false, e.message.split('\n')[0]);
    }
    check(`${name}: no errors in the page`, !errors.length, [...new Set(errors)].slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.stop();
}
check('something was played', ROUNDS.length > 0);
console.log(`\n${n - bad}/${n} round checks passed`);
process.exit(bad ? 1 : 0);
