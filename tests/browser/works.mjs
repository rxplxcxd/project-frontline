/**
 * What drives on Dead Freight, in the built game (headless Chromium): the train that is announced, heard, ridden and
 * run into, the lever that sets its points, the crane and its desk, and all of it on the small map.
 *
 *   npm run build && node tests/browser/works.mjs [--shots] [--touch]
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
  for (const map of arg('map') ? [arg('map')] : ['dead_freight']) for (const mode of ['tdm']) {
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
    await page.addInitScript(([map, quality]) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality, adaptive: false, tutorialHints: false }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Works', tutorialDone: true }));
    }, [map, process.env.QUALITY ?? 'mobile-balanced']);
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
    const run = (s, draw) => page.evaluate(([s, d]) => window.__t.run(s, d), [s, draw]), ask = (f, a) => page.evaluate(f, a), shot = async (k) => shots && (await page.screenshot({ path: path.join(out, `works${touch ? '-touch' : ''}-${k}.jpg`), type: 'jpeg', quality: 85 }));
    const say = (name, ok, x) => check(name, ok, JSON.stringify(x));
    await ask(() => { window.__t.hold(true); window.dispatchEvent(new Event('pointerdown')); });
    await page.waitForFunction(() => document.documentElement.dataset.audio, null, { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => {
      const { M, G, S, text } = window.__t, W = window.__w = { mc: S.machines, heard: [] };
      W.train = W.mc.defs.findIndex((d) => d.kind === 'train');
      W.crane = W.mc.defs.findIndex((d) => d.kind === 'shuttle');
      W.at = (i, c = 0) => W.mc.defs[i].controls[c].at;
      W.stand = (i, c, off) => { const p = W.at(i, c); window.__t.put({ x: p.x + off[0], y: off[2] ?? 0.02, z: p.z + off[1] }, Math.atan2(-off[0], -off[1])); };
      W.look = () => ({ prompt: text('.ctx-prompt.on'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-2).join(' | '), a: W.mc.state.map((s) => [s.a, s.b]), touch: text('.touch .tbtn[data-id="interact"]') });
      W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
      const A = window.__audio ?? null;
      if (A) { const play = A.play3d.bind(A); A.play3d = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
      G.me.protectUntil = 0;
    });
    const look = () => ask(() => window.__w.look());
    const hold = async (secs) => {
      if (touch) {
        const box = await page.locator('.touch .tbtn[data-id="interact"]').boundingBox();
        const cdp = await ctx.newCDPSession(page), p = [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 7 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p });
        await run(secs * 0.6);
        const mid = await look();
        await shot('hold');
        await run(secs * 0.4 + 0.25);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        return mid;
      }
      await ask(() => window.__t.key('keydown', 'KeyF'));
      await run(secs * 0.6);
      const mid = await look();
      await shot('hold');
      await run(secs * 0.4 + 0.25);
      await ask(() => window.__t.key('keyup', 'KeyF'));
      return mid;
    };
    // ---- the points
    await ask(() => { const { mc, train } = window.__w; window.__w.stand(train, 0, [0, 1.25, mc.defs[train].controls[0].at.y - 0.98]); });
    await run(0.4);
    const a = await look();
    say('at the lever one is told what it does', /Hold to send the next train over the Loading Track/.test(a.prompt) || /Points/.test(a.touch), a);
    await shot('lever');
    const b = await hold(2);
    say('holding it shows how far one is', /Setting the points/.test(b.work), b);
    const c = await look();
    say('then the next train takes the other track', c.a[0][0] === 1 && /Points set/.test(c.said), c);
    // ---- the crane
    await ask(() => { const { crane } = window.__w; window.__w.stand(crane, 0, [-1.1, 0]); });
    await run(0.4);
    const d = await look();
    say('at the desk one is told where the container goes', /Hold to set the container down in the/.test(d.prompt) || /Crane/.test(d.touch), d);
    await hold(1.5);
    const from = await ask(() => ({ ...window.__w.mc.of[window.__w.crane][0].at }));
    await run(4);
    const e = await ask(() => ({ ...window.__w.look(), at: { ...window.__w.mc.of[window.__w.crane][0].at }, blips: window.__t.G.works.blips().length }));
    say('it lifts the container', e.at.y > from.y + 2 && e.a[1][0] !== e.a[1][1], { from, ...e });
    say('who comes to the desk now is told to wait', /is moving/.test(e.prompt), e.prompt);
    await shot('crane');
    // ---- the train
    const t = await ask(() => { const { mc, train } = window.__w, d = mc.defs[train]; window.__w.d = d; window.__t.put({ x: 8, y: 0.02, z: d.tracks[1].z - 3.4 }, -1.3); return { first: d.first, warn: d.warn, speed: d.speed }; });
    await ask((t) => window.__w.until(t), t.first - t.warn + 1);
    const f = await look();
    say('it is announced with its track', /Train coming/.test(f.said) && /Loading Track/.test(f.said), f.said);
    await ask((t) => window.__w.until(t), t.first + 7);
    const g = await ask(() => ({ cars: window.__w.mc.of[0].filter((m) => m.shown).length, blips: window.__t.G.works.blips().length, sounds: document.documentElement.dataset.workSounds, drones: ['roll', 'motor'].map((k) => !!window.__t.G.works[k].v) }));
    say('it comes in, is on the small map and is heard', g.cars >= 4 && g.blips === g.cars + 1 && Number(g.sounds) > 15 && g.drones.every(Boolean), g);
    await shot('train');
    // ---- on it
    const ride = await ask(async () => {
      const { mc, train } = window.__w, { G, run } = window.__t, flat = mc.of[train][2];
      const top = Math.max(...flat.boxes.filter((b) => b.max.y < 1.6).map((b) => b.max.y));
      window.__t.put({ x: flat.at.x - flat.turn * 1.7, y: top + 0.05, z: flat.at.z }, 1.2);
      await run(0.5);
      const rel = () => ({ on: G.me.move.on, x: G.me.move.pos.x - flat.at.x, z: G.me.move.pos.z - flat.at.z, cam: G.stage.renderer.camera.globalPosition.x - flat.show.x, w: G.me.move.pos.x });
      const a = rel();
      await run(3);
      const b = rel();
      return { a, b };
    });
    say('one rides on it and stands still on its boards', ride.b.on >= 0 && Math.abs(ride.b.x - ride.a.x) < 0.02 && Math.abs(ride.b.z - ride.a.z) < 0.02 && Math.abs(ride.b.cam - ride.a.cam) < 0.03 && Math.abs(ride.b.w - ride.a.w) > 15, ride);
    await shot('ride');
    // ---- whoever falls on it lies on it and goes along
    const lies = await ask(async () => {
      const { mc, train } = window.__w, { G, M, run } = window.__t, flat = mc.of[train][2], foes = [...M.players.values()].filter((p) => p.isBot && p.alive && p.team !== G.me.team).slice(0, 3);
      const top = Math.max(...flat.boxes.filter((b) => b.max.y < 1.6).map((b) => b.max.y));
      window.__t.put({ x: flat.at.x + flat.turn * 2.2, y: top + 0.05, z: flat.at.z }, Math.atan2(-flat.turn, 0));
      foes.forEach((bot, k) => {
        Object.assign(bot.move.pos, { x: flat.at.x - flat.turn * (1.2 + k * 0.8), y: top + 0.01, z: flat.at.z + (k - 1) * 0.5 });
        Object.assign(bot.move, { on: flat.index, was: { ...flat.at }, vel: { x: 0, y: 0, z: 0 } });
        bot.protectUntil = 0;
      });
      for (let i = 0; i < 3; i++) window.__clock.tick(50);
      for (const bot of foes) M.applyDamage(bot, G.me, 500, 'torso', 'kv7', 4, G.me.move.pos, false, true);
      await run(1.2);
      const at = () => foes.map((b) => { const rig = G.rigs.get(b.id), p = rig.boneWorld('pelvis'); return { x: +(p.x - flat.show.x).toFixed(2), y: +(p.y - top).toFixed(2), z: +(p.z - flat.show.z).toFixed(2) }; });
      const a = at(), w = flat.show.x;
      await run(1.6);
      return { a, b: at(), way: +Math.abs(flat.show.x - w).toFixed(1), alive: foes.filter((b) => b.alive).length };
    });
    // (one who dies at the edge may well tip over it and stay behind)
    const aboard = lies.a.map((p, i) => i).filter((i) => lies.a[i].y > 0 && Math.abs(lies.a[i].z) < 1.3);
    say('whoever falls on it lies on it and goes along', !lies.alive && lies.way > 5 && aboard.length > 1 && aboard.every((i) => Math.abs(lies.b[i].x - lies.a[i].x) < 0.2 && lies.b[i].y > 0 && lies.b[i].y < 0.7), lies);
    await shot('fallen');
    if (arg('until') === 'fallen') continue;
    // ---- under it: the next one, from the other end
    const under = await ask(async () => {
      const { mc, train, d } = window.__w, { G, M } = window.__t, next = d.first + d.every;
      window.__t.put({ x: 0, y: 0.02, z: d.tracks[1].z - 5 }, 0);
      await window.__w.until(next + (d.yard - 4) / d.speed - 3);
      window.__t.put({ x: 0, y: 0.02, z: d.tracks[mc.coming(train).track].z }, 0);
      G.me.protectUntil = 0;
      G.me.hp = 100;
      await window.__t.run(0.3);
      const said = window.__said.slice(-1)[0];
      for (let i = 0; i < 40 && G.me.alive; i++) await window.__t.run(0.15, false);
      await window.__t.run(0.6);
      return { said, alive: G.me.alive, card: document.querySelector('.death')?.textContent?.slice(0, 160) ?? '' };
    });
    say('on the track one is warned', /Get off the track/.test(under.said), under.said);
    say('and whoever stays is run over by "A train"', !under.alive && /train/i.test(under.card), under);
    await shot('under');
    check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.stop?.();
}
console.log(`${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
