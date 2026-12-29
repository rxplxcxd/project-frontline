/**
 * King of the Hill and Capture the Flag in the built game (headless Chromium): the hill that opens, counts, is fought
 * for and moves on; the flags that are taken, seen on a back, lost, brought back and brought home.
 *
 *   npm run build && node tests/browser/goals.mjs [--map=dead_freight] [--mode=ctf] [--shots] [--touch]
 *
 * The page's clock is wound by the test (clock.mjs). Bots stand still.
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
  for (const map of arg('map') ? [arg('map')] : ['blackwater', 'dead_freight']) for (const mode of arg('mode') ? [arg('mode')] : ['koth', 'ctf']) {
    const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // the loading waits for every shader; one that never gets ready costs everybody 20 seconds
    page.on('console', (m) => /not every shader/.test(m.text()) && errors.push(m.text()));
    await quietMouse(page);
    await page.addInitScript(before);
    await page.addInitScript(() => {
      window.__said = [];
      new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((e) => e.classList?.contains('co') && window.__said.push(e.textContent)))).observe(document, { childList: true, subtree: true });
    });
    await page.addInitScript((map) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality: 'mobile-balanced', adaptive: false, tutorialHints: false }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Goals', tutorialDone: true }));
    }, map);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
    await page.evaluate((o) => void window.__frontline.startMatch({ ...o, difficulty: 'regular', bots: 9, mixed: false }), { map, mode });
    await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
    await page.evaluate(() => {
      const G = window.__frontline.game, S = G.session, M = S.match;
      if (G.isPaused) G.setPaused(false);
      window.__clock.hold();
      const key = (t, code) => window.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true, cancelable: true }));
      const text = (q) => { const e = document.querySelector(q); return e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : ''; };
      let away = null;
      window.__t = {
        G, S, M, key, text,
        /** Winds on; draws the last picture only. Transitions of the page run in real time: waits a little for them. */
        async run(secs, draw = true) {
          for (let k = 0, m = Math.round(secs / 0.05); k < m; k++) {
            if (away) for (const p of M.players.values()) if (p.id !== S.localId && p.alive) Object.assign(p.move.pos, away.get(p.id) ?? (away.set(p.id, { ...p.move.pos }), p.move.pos));
            window.__dry = !(draw && k === m - 1);
            window.__clock.tick(50);
          }
          await new Promise((r) => setTimeout(r, 260));
        },
        /** Everybody else stays where they are. */
        hold(on) { away = on ? new Map() : null; },
        away: () => away,
        put(at, yaw = 0) { const p = G.me; Object.assign(p.move.pos, at); Object.assign(p.move.vel, { x: 0, y: 0, z: 0 }); p.hp = 1e6; G.yaw = yaw; G.pitch = 0; },
        hud: () => ({ line: text('.hud .top .lim'), say: (window.__said ?? []).slice(-2).join(' | '), chips: [...document.querySelectorAll('.hud .points .point')].map((e) => e.className.replace('point', '').trim()), tags: [...document.querySelectorAll('.hud .wtag.obj')].map((e) => e.textContent + ':' + e.className.replace('wtag obj', '').trim()), score: [M.teamScore[G.me.team], M.teamScore[1 - G.me.team]] }),
      };
    });
    const run = (s) => page.evaluate((s) => window.__t.run(s), s), ask = (f, a) => page.evaluate(f, a), shot = async (k) => shots && (await page.screenshot({ path: path.join(out, `goals-${map}${touch ? '-touch' : ''}-${k}.png`) }));
    const say = (name, ok, x) => check(`${map}/${mode}: ${name}`, ok, JSON.stringify(x));
    await ask(() => window.__t.hold(true));
    if (mode === 'koth') {
      const first = await ask(() => { const { M, G } = window.__t, h = M.hill; window.__t.put({ ...h.place.pos }); return { place: h.place.name, wait: h.wait, team: G.me.team }; });
      await run(1);
      const early = await ask(() => window.__t.hud());
      say('the first hill is announced and does not count yet', /Opens in/.test(early.line) && early.score[0] === 0, { ...first, ...early });
      await run(first.wait);
      const a = await ask(() => window.__t.hud());
      await run(5);
      const b = await ask(() => window.__t.hud());
      say('alone in it every second counts', b.score[0] - a.score[0] >= 4 && b.score[0] - a.score[0] <= 6 && /\bf\b/.test(b.chips[0]) && /ours/.test(b.say), b);
      await shot('hill');
      await ask(() => { const { M, G } = window.__t, o = [...M.players.values()].find((p) => p.team !== G.me.team && p.alive); window.__t.foe = o.id; o.protectUntil = G.me.protectUntil = Infinity; o.hp = 1e6; window.__t.away().set(o.id, { x: M.hill.place.pos.x + 2, y: M.hill.place.pos.y, z: M.hill.place.pos.z + 1.5 }); });
      await run(0.5);
      const c = await ask(() => window.__t.hud());
      await run(3);
      const d = await ask(() => ({ ...window.__t.hud(), who: [window.__t.S.localId, window.__t.foe].map((id) => { const p = window.__t.M.players.get(id); return [p.alive, p.hp, p.move.pos.x.toFixed(1), p.move.pos.y.toFixed(1), p.move.pos.z.toFixed(1)].join(' '); }) }));
      say('with both sides in it nobody scores', c.score[0] === d.score[0] && d.score[1] === c.score[1] && /contested/.test(d.chips[0]), d);
      await ask(() => { const { M } = window.__t; M.players.get(window.__t.foe).protectUntil = 0; const s = M.hill.place.pos; window.__t.put({ x: s.x - 14, y: s.y, z: s.z }); });
      await run(3);
      const e = await ask(() => window.__t.hud());
      say('left to the others it is theirs', e.score[1] > d.score[1] && /\be\b/.test(e.chips[0]) && /They hold/.test(e.say), e);
      const left = await ask(() => window.__t.M.points[0].until - window.__t.M.time);
      await run(left - 5);
      const f = await ask(() => ({ ...window.__t.hud(), on: [...window.__t.G.stage.objectives.beacons].filter(([, b]) => b.ring.isEnabled()).map(([k]) => k), next: window.__t.M.hill.next.name }));
      say('the next one is said and shown before it counts', f.line === `Next: ${f.next}` && f.on.length === 2, f);
      await shot('next');
      await run(6);
      const g = await ask(() => ({ ...window.__t.hud(), on: [...window.__t.G.stage.objectives.beacons].filter(([, b]) => b.ring.isEnabled()).map(([k]) => k), id: window.__t.M.points[0].id }));
      say('then it counts, and the old one is gone', g.id === '2' && g.on.join() === '2' && /new hill/i.test(g.say), g);
    } else {
      const look = (team, far, turn = 0) => ask(([team, far, turn]) => { const { M, G } = window.__t, f = M.flags, s = team < 0 ? M.players.get(window.__t.foe).move.pos : f.state[team].at ?? f.stand(team).pos, a = turn, p = { x: s.x - Math.sin(a) * far, y: s.y, z: s.z - Math.cos(a) * far }; window.__t.put(p, a); G.pitch = 0.12; }, [team, far, turn]);
      const us = await ask(() => window.__t.G.me.team);
      await run(1);
      await look(us, 3.4, us === 0 ? 1.2 : -1.2);
      await run(1.2);
      const a = await ask(() => ({ ...window.__t.hud(), shown: window.__t.G.stage.flags.flags.map((f) => f.node.isEnabled()) }));
      say('both flags stand at home', a.shown.every(Boolean) && a.chips.length === 2 && !a.chips.some((c) => /contested/.test(c)), a);
      await shot('home');
      if (shots) {
        await look(us, 2.2, us === 0 ? -1.9 : 1.9);
        await run(0.8);
        await shot('home-near');
      }
      await ask(() => { const { M, G } = window.__t; window.__t.put({ ...M.flags.stand(1 - G.me.team).pos }); });
      await run(0.6);
      const b = await ask(() => ({ ...window.__t.hud(), mine: window.__t.M.flags.carried(window.__t.S.localId)?.team, seen: window.__t.G.stage.flags.flags.map((f) => f.node.isEnabled()) }));
      say('touching theirs takes it', b.mine === 1 - us && /You have their flag/.test(b.say) && b.line === 'Bring it home', b);
      await shot('have');
      // one of theirs takes ours in the meantime
      await ask(() => { const { M, G } = window.__t, o = [...M.players.values()].find((p) => p.team !== G.me.team && p.alive); window.__t.foe = o.id; const s = M.flags.stand(G.me.team).pos; window.__t.away().set(o.id, { ...s }); });
      await run(0.4);
      const c = await ask(() => window.__t.hud());
      say('ours is taken, and that is said', /Our flag is taken/.test(c.say) && c.line === 'Hold on to it' && /contested/.test(c.chips[0]), c);
      await ask(() => { const { M, G } = window.__t, s = M.flags.stand(G.me.team).pos; window.__t.away().set(window.__t.foe, { x: s.x + 4, y: s.y, z: s.z + 3 }); window.__t.put({ ...s }); });
      await run(1);
      const d = await ask(() => window.__t.hud());
      say('without our own at home it does not count', d.score[0] === 0, d);
      await ask(() => { const { M } = window.__t; M.players.get(window.__t.foe).yaw = 0.6; });
      await look(-1, 3.2, 0.9);
      await run(0.5);
      await ask(() => { window.__t.G.pitch = 0.05; });
      await run(0.3);
      await shot('carried');
      if (shots) {
        await look(-1, 3, 2.3);
        await run(0.5);
        await shot('carried-side');
      }
      say('it is seen on the back of whoever has it', await ask(() => window.__t.G.stage.flags.flags[window.__t.G.me.team].node.isEnabled()), {});
      await ask(() => { const { M, G } = window.__t; M.players.get(window.__t.foe).protectUntil = 0; M.applyDamage(M.players.get(window.__t.foe), G.me, 500, 'torso', 'kv7', 3, G.me.move.pos, false, true); });
      await run(0.6);
      const e = await ask(() => ({ ...window.__t.hud(), f: window.__t.M.flags.state[window.__t.G.me.team] }));
      say('whoever falls loses it', !e.f.carrier && !e.f.home && /Our flag is down/.test(e.say) && /Our flag lies|Hold on/.test(e.line), e);
      await look(us, 2.8, 0.4);
      await ask(() => { window.__t.G.pitch = 0.2; });
      await run(2);
      await shot('down');
      await ask(() => { const { M, G } = window.__t; window.__t.put({ ...M.flags.state[G.me.team].at }); });
      await run(0.4);
      const f = await ask(() => ({ ...window.__t.hud(), f: window.__t.M.flags.state[window.__t.G.me.team] }));
      say('a touch brings our own back', f.f.home && /Our flag is back/.test(f.say), f);
      await ask(() => { const { M, G } = window.__t; window.__t.put({ ...M.flags.stand(G.me.team).pos }); });
      await run(0.6);
      const g = await ask(() => window.__t.hud());
      say('brought home it counts', g.score[0] === 1 && /Flag brought home/.test(g.say) && !g.chips.some((c) => /contested/.test(c)), g);
    }
    check(`${map}/${mode}: no errors in the page`, !errors.length, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.stop?.();
}
console.log(`${n - bad}/${n} goal checks passed`);
process.exit(bad ? 1 : 0);
