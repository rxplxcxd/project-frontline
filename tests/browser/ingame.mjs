/**
 * A match in the built game (headless Chromium) that a test winds by hand (clock.mjs): the page with its errors, `run` to wind on,
 * a finger or a key held down, pictures. Everybody else stands still.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { before } from './clock.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
export const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');

/** Opens the match and hands it to `play`; prints how many checks passed and ends the process. */
export async function ingame(name, { map, mode = 'tdm', operation, bots = 9, still = true, storage = {} }, play) {
  const touch = process.argv.includes('--touch'), shots = process.argv.includes('--shots');
  let bad = 0, n = 0;
  const check = (name, ok, detail = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
  const srv = await startPreview(Number(process.env.PORT ?? 4198), process.env.APP), browser = await chromium.launch();
  mkdirSync(out, { recursive: true });
  try {
    const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => (errors.push(e.message), console.log('page error', e.stack?.slice(0, 600))));
    page.on('console', (m) => m.type() === 'error' && (errors.push(m.text()), console.log('console error', m.text().slice(0, 700))));
    // the loading waits for every shader; one that never gets ready costs everybody 20 seconds
    page.on('console', (m) => /not every shader/.test(m.text()) && errors.push(m.text()));
    // (a match that cannot begin says so and leaves; waiting for it would take minutes)
    page.on('console', (m) => /^no match/.test(m.text()) && (console.log('FAIL ', m.text().slice(0, 900)), srv.stop?.(), process.exit(1)));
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
    // (what lies on the device before the page opens)
    await page.addInitScript((all) => { for (const k in all) localStorage.getItem(k) ?? localStorage.setItem(k, JSON.stringify(all[k])); }, storage);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
    await page.evaluate((o) => void window.__frontline.startMatch({ ...o, difficulty: 'regular', mixed: false }), { map, mode, operation, bots });
    await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
    const played = await page.evaluate(() => window.__frontline.game.session.scenario.operation.id);
    if (operation && played !== operation) throw new Error(`${played} is played instead of ${operation}`);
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
    const run = (s, draw) => page.evaluate(([s, d]) => window.__t.run(s, d), [s, draw]), ask = (f, a) => page.evaluate(f, a);
    const shot = async (k) => shots && (await page.screenshot({ path: path.join(out, `${name}${touch ? '-touch' : ''}-${k}.jpg`), type: 'jpeg', quality: 82 }));
    await ask((still) => { window.__t.hold(still); window.dispatchEvent(new Event('pointerdown')); }, still);
    await page.waitForFunction(() => document.documentElement.dataset.audio, null, { timeout: 30000 }).catch(() => {});
    /** Holds the button for so many seconds; what `look` says halfway comes back. */
    const hold = async (secs, look) => {
      if (touch) {
        const box = await page.locator('.touch .tbtn[data-id="interact"]').boundingBox();
        const cdp = await ctx.newCDPSession(page), p = [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 7 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p });
        await run(secs * 0.6);
        const mid = await ask(look);
        await shot('hold');
        await run(secs * 0.4 + 0.25);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        return mid;
      }
      await ask(() => window.__t.key('keydown', 'KeyF'));
      await run(secs * 0.6);
      const mid = await ask(look);
      await shot('hold');
      await run(secs * 0.4 + 0.25);
      await ask(() => window.__t.key('keyup', 'KeyF'));
      return mid;
    };
    /** Pushes a button on the glass once. */
    const tap = async (id) => {
      const box = await page.locator(`.touch .tbtn[data-id="${id}"]`).boundingBox();
      if (!box) return void console.log(`(no button ${id})`);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 8 }] });
      await run(0.1);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await run(0.1);
    };
    await play({ page, ctx, run, ask, shot, hold, tap, touch, say: (name, ok, x) => check(name, ok, JSON.stringify(x)) });
    check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
    await ctx.close();
  } finally {
    await browser.close();
    srv.stop?.();
  }
  console.log(`${n - bad}/${n} checks passed`);
  process.exit(bad ? 1 : 0);
}
