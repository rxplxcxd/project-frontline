/**
 * Search and Destroy in the built game (headless Chromium), with somebody at the keys: held before the start,
 * setting the charge and letting go of it, the clock of the charge, taking it apart, being out and watching
 * the others, the next round, and the change of sides.
 *
 *   npm run build && node tests/browser/siege.mjs [--map=dead_freight] [--shots] [--touch]
 *
 * The page's clock is wound by the test (clock.mjs). Bots stand still where a check is about the player alone.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { before } from './clock.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3), out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'), shots = process.argv.includes('--shots'), touch = process.argv.includes('--touch');
let bad = 0, n = 0;
const check = (name, ok, detail = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

const srv = await startPreview(Number(process.env.PORT ?? 4198), process.env.APP), browser = await chromium.launch();
mkdirSync(out, { recursive: true });
try {
  for (const map of arg('map') ? [arg('map')] : ['blackwater', 'dead_freight']) {
    const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await quietMouse(page);
    await page.addInitScript(before);
    await page.addInitScript(() => {
      window.__said = [];
      new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((e) => e.classList?.contains('co') && window.__said.push(e.textContent)))).observe(document, { childList: true, subtree: true });
    });
    await page.addInitScript((map) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality: 'mobile-balanced', adaptive: false, tutorialHints: false }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Rounds', tutorialDone: true }));
    }, map);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
    await page.evaluate((o) => void window.__frontline.startMatch({ ...o, difficulty: 'regular', bots: 9, mixed: false }), { map, mode: 'sd' });
    await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
    await page.evaluate(() => {
      const G = window.__frontline.game, S = G.session, M = S.match, R = M.rounds;
      if (G.isPaused) G.setPaused(false);
      window.__clock.hold();
      const key = (t, code) => window.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true, cancelable: true }));
      const text = (q) => { const e = document.querySelector(q); return e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : ''; };
      let away = null;
      window.__t = {
        G, S, M, R, key, text,
        /** Winds on; draws the last picture only. Transitions of the page run in real time: waits a little for them. */
        async run(secs, draw = true) {
          for (let k = 0, m = Math.round(secs / 0.05); k < m; k++) {
            if (away) for (const p of M.players.values()) if (p.id !== S.localId && p.alive) Object.assign(p.move.pos, away.get(p.id) ?? (away.set(p.id, { ...p.move.pos }), p.move.pos));
            window.__dry = !(draw && k === m - 1);
            window.__clock.tick(50);
          }
          await new Promise((r) => setTimeout(r, 260));
        },
        state: () => JSON.parse(JSON.stringify(R.state)),
        /** Everybody else stays where they are. */
        hold(on) { away = on ? new Map() : null; },
        put(at, yaw = 0) { const p = G.me; Object.assign(p.move.pos, at); Object.assign(p.move.vel, { x: 0, y: 0, z: 0 }); G.yaw = yaw; G.pitch = 0; },
        hud: () => ({ clock: text('.hud .tb-clock, .hud .clock'), use: document.querySelector('.hud .usebar')?.classList.contains('on') ? text('.hud .usebar') : '', say: (window.__said ?? []).slice(-2).join(' | '), prompt: document.querySelector('.hud .ctx-prompt.on')?.textContent ?? '', watch: document.querySelector('.hud .watch.on')?.textContent ?? '', top: document.querySelector('.hud .topbar')?.textContent ?? '' }),
      };
    });
    const run = (s) => page.evaluate((s) => window.__t.run(s), s), ask = (f, a) => page.evaluate(f, a), shot = async (k) => shots && (await page.screenshot({ path: path.join(out, `siege-${map}${touch ? '-touch' : ''}-${k}.png`) }));
    // the hand on the key, or the finger on the button that offers it
    const cdp = touch ? await ctx.newCDPSession(page) : null;
    const press = async () => {
      if (!cdp) return ask(() => window.__t.key('keydown', 'KeyF'));
      const b = await page.locator('.touch .tbtn[data-id="interact"]').boundingBox();
      if (!b) throw new Error('no button to hold');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    };
    // forwards: the key, or the thumb on the stick
    const go = async (on) => {
      if (!cdp) return ask((on) => window.__t.key(on ? 'keydown' : 'keyup', 'KeyW'), on);
      if (!on) return cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      for (const [type, y] of [['touchStart', 290], ['touchMove', 262], ['touchMove', 235]]) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ id: 1, x: 120, y }] });
    };
    const release = () => (cdp ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : ask(() => window.__t.key('keyup', 'KeyF')));
    const T = () => ask(() => ({ ...window.__t.state(), t: window.__t.M.time, hud: window.__t.hud(), alive: window.__t.G.me.alive, team: window.__t.G.me.team, score: [...window.__t.M.teamScore], me: window.__t.S.localId }));
    await page.waitForFunction(() => window.__clock.waiting > 0, null, { polling: 50, timeout: 60000 });

    // -------------------------------------------------- before the start
    await ask(() => { const { G } = window.__t; window.__from = { ...G.me.move.pos }; });
    await go(true);
    await run(1.5);
    let s = await T();
    const went = await ask(() => { const { G } = window.__t; return Math.hypot(G.me.move.pos.x - window.__from.x, G.me.move.pos.z - window.__from.z); });
    await go(false);
    check(`${map}: nobody runs off before the start`, s.phase === 'prep' && went < 0.3, `${s.phase}, ${went.toFixed(2)} m`);
    check(`${map}: the player is told the round and the side`, /Round 1|Get ready/.test(s.hud.say + s.hud.top) && /Attack|Defend/.test(s.hud.say), JSON.stringify(s.hud));
    await shot('1-prep');

    // -------------------------------------------------- setting it
    await ask(() => { const { M, R, S, G } = window.__t; G.me.team !== undefined && (R.state.attack = G.me.team); R.state.carrier = S.localId; R.state.at = null; window.__sleep = []; for (const p of M.players.values()) if (p.id !== S.localId) window.__sleep.push(p.id); });
    await ask(() => window.__t.hold(true));
    await run(8);
    s = await T();
    check(`${map}: the round starts by itself`, s.phase === 'live', `${s.phase} at ${s.t.toFixed(1)} s`);
    const site = await ask(() => { const { R, M, S, put } = window.__t, a = R.sites[0]; for (const p of M.players.values()) if (p.id !== S.localId) { p.hp = 1e6; } put({ x: a.pos.x, y: a.pos.y + 0.05, z: a.pos.z }); return a; });
    await ask(() => { const { G } = window.__t; G.me.hp = 1e6; });
    await run(0.6);
    s = await T();
    check(`${map}: at a site the hands are offered the charge`, /charge/i.test(s.hud.prompt), JSON.stringify(s.hud.prompt));
    await shot('2-site');
    await press();
    await run(2);
    s = await T();
    check(`${map}: holding the key sets it, with a bar`, s.work.some((w) => w.id === s.me) && /Setting/.test(s.hud.use), JSON.stringify([s.work, s.hud.use]));
    await shot('3-setting');
    await release();
    await run(0.4);
    s = await T();
    check(`${map}: letting go stops it`, s.phase === 'live' && !s.work.length && !s.hud.use, JSON.stringify([s.phase, s.work, s.hud.use]));
    await press();
    await run(4.3);
    await release();
    s = await T();
    check(`${map}: held to the end, it is set`, s.phase === 'armed' && s.site === site.id && s.until - s.t > 38, JSON.stringify([s.phase, s.site, s.until - s.t]));
    await ask(() => { const { G, R, put } = window.__t, a = R.state.at, me = G.me.move.pos; const w = Math.atan2(a.x - me.x, a.z - me.z); G.yaw = w; G.pitch = 0.62; });
    await run(0.6);
    s = await T();
    check(`${map}: everybody hears of it, and the clock is that of the charge`, /Charge/.test(s.hud.say + s.hud.top), JSON.stringify(s.hud));
    await shot('4-armed');

    if (shots) {
      await ask(() => { const { G, R, put } = window.__t, a = R.state.at; put({ x: a.x + 2, y: a.y + 0.05, z: a.z - 0.4 }, -1.4); G.pitch = 0.5; });
      await run(0.5);
      await shot('4b-near');
      await ask(() => { const { R, put } = window.__t, a = R.state.at; put({ x: a.x - 0.6, y: a.y + 0.05, z: a.z }, 1.57); });
    }
    // -------------------------------------------------- taking it apart
    await ask(() => { const { G, R } = window.__t; R.state.attack = 1 - G.me.team; });
    await run(0.3);
    await press();
    await run(3);
    s = await T();
    check(`${map}: the other side can take it apart`, /apart/i.test(s.hud.use), JSON.stringify(s.hud.use));
    await shot('5-cutting');
    await run(4.6);
    await release();
    s = await T();
    check(`${map}: taken apart, the round is won`, s.phase === 'over' && s.why === 'disarm' && s.score[s.team] === 1, JSON.stringify([s.phase, s.why, s.score]));
    await run(0.4);
    await shot('6-won');

    // -------------------------------------------------- the next round, and being out
    await run(6.5);
    s = await T();
    check(`${map}: the next round begins with everybody back`, s.n === 2 && s.phase === 'prep' && s.alive && (await ask(() => [...window.__t.M.players.values()].every((p) => p.alive))), JSON.stringify([s.n, s.phase]));
    await ask(() => window.__t.hold(false));
    await run(9);
    await ask(() => { const { G, M } = window.__t; for (const p of M.players.values()) p.hp = p.isBot ? 1e6 : p.hp; M.kill?.(G.me, null, 'fall', false, 0) ?? (G.me.move.pos.y = -500); });
    await run(1.2);
    s = await T();
    check(`${map}: out of the round, and it says when one is back`, !s.alive && /next round/i.test(await ask(() => document.querySelector('.death, .dead, .d-re')?.textContent ?? '')), JSON.stringify([s.alive, await ask(() => document.querySelector('.d-re')?.textContent)]));
    await shot('7-out');
    await run(3);
    s = await T();
    const seen = await ask(() => { const { G, S } = window.__t, cam = window.__frontline.stage.renderer.camera.position, w = G.watched; return w && { name: w.name, team: w.team, far: Math.hypot(cam.x - w.move.pos.x, cam.z - w.move.pos.z), dead: document.querySelector('.d-re')?.offsetParent !== null }; });
    check(`${map}: then one looks over a teammate's shoulder`, !!seen && seen.team === s.team && seen.far < 3.6 && s.hud.watch.includes(seen.name), JSON.stringify([seen, s.hud.watch]));
    await shot('8-watching');
    await page.evaluate(() => document.querySelector('.hud .watch').click());
    await run(0.3);
    const next = await ask(() => window.__t.G.watched?.name);
    check(`${map}: and at the next one when asked to`, !!next && next !== seen?.name, `${seen?.name} -> ${next}`);
    // -------------------------------------------------- sides
    await ask(() => { const { R, M } = window.__t; R.state.n = R.rule.half; R.state.phase = 'over'; R.state.until = M.time + 0.5; });
    await run(1.5);
    s = await T();
    check(`${map}: after half of it the sides change`, s.n === 4 && s.attack === 1 && s.alive && /Sides change/.test(s.hud.say), JSON.stringify([s.n, s.attack, s.hud.say]));
    await shot('9-sides');
    check(`${map}: no errors in the page`, !errors.length, [...new Set(errors)].slice(0, 3).join(' | '));
    await ctx.close();
  }
} catch (e) {
  check('runs', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
  srv.stop();
}
console.log(`\n${n - bad}/${n} siege checks passed`);
process.exit(bad ? 1 : 0);
