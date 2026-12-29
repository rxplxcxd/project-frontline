/**
 * What one can lay hands on in a map moves, and hands are on it (documentation/LIVING_WORLDS_AUDIT.md): the levers of the signal box and the
 * crane's desks on Dead Freight, in the built game (headless Chromium). Own hands and those of others, letting go half way, 30, 60 and 120 pictures.
 *
 *   npm run build && node tests/browser/hands.mjs [--shots] [--touch | --pad]
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { before } from './clock.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const has = (n) => process.argv.includes('--' + n), out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'), touch = has('touch'), pad = has('pad');
let bad = 0, n = 0;
const check = (name, ok, x = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${x ? `  — ${typeof x === 'string' ? x : JSON.stringify(x)}` : ''}`); };

const srv = await startPreview(Number(process.env.PORT ?? 4198), process.env.APP), browser = await chromium.launch();
mkdirSync(out, { recursive: true });
try {
  const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || /not every shader/.test(m.text())) && errors.push(m.text()));
  await quietMouse(page);
  await page.addInitScript(before);
  await page.addInitScript((quality) => {
    localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: 'dead_freight', quality, adaptive: false, tutorialHints: false }));
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Hands', tutorialDone: true }));
  }, process.env.QUALITY ?? 'mobile-balanced');
  await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
  await page.evaluate(() => void window.__frontline.startMatch({ map: 'dead_freight', mode: 'tdm', difficulty: 'regular', bots: 1, mixed: false }));
  await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
  await page.evaluate(() => {
    const G = window.__frontline.game, S = G.session, M = S.match, mc = S.machines, V = G.stage.mapRenderer.controls;
    if (G.isPaused) G.setPaused(false);
    window.__clock.hold();
    window.dispatchEvent(new Event('pointerdown'));
    const bot = [...M.players.values()].find((p) => p.isBot), text = (q) => { const e = document.querySelector(q); return e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : ''; };
    // the other one does as told
    let does = null;
    M.bots.get(bot.id).update = (_, p) => void Object.assign(p.input, does ?? { take: false, fire: false, fwd: 0, right: 0, jump: false });
    const spot = (i, c, far) => { const q = mc.defs[i].controls[c]; return { pos: { x: q.at.x - Math.sin(q.yaw) * far, y: q.at.y - (q.as === 'lever' ? 1.449 : 1.2), z: q.at.z - Math.cos(q.yaw) * far }, yaw: q.yaw }; };
    const W = window.__h = {
      G, S, M, mc, V, bot, fps: 60, calls: [],
      ti: mc.defs.findIndex((d) => d.kind === 'train'), ci: mc.defs.findIndex((d) => d.kind === 'shuttle'),
      put(p, i, c, far = 0.95) { const s = spot(i, c, far); Object.assign(p.move.pos, s.pos); Object.assign(p.move.vel, { x: 0, y: 0, z: 0 }); p.hp = 1e6; if (p === G.me) (G.yaw = s.yaw), (G.pitch = 0.42); else (p.yaw = s.yaw), (p.pitch = 0.2), (p.input.yaw = s.yaw); },
      make(on) { does = on; },
      async run(secs, each) {
        for (let k = 0, m = Math.round(secs * W.fps); k < m; k++) {
          bot.hp = G.me.hp = 1e6;
          window.__dry = k !== m - 1;
          window.__clock.tick(1000 / W.fps);
          each?.();
        }
        await new Promise((r) => setTimeout(r, 120));
      },
      /** Middle of the hand in the world, and how far it is from the axis of what it should hold. */
      own(i, c) {
        const h = G.stage.viewmodel?.hands ?? G.vm?.hands ?? G.stage.vm?.hands, inv = G.stage.renderer.camera.getWorldMatrix(), g = V.hands(i, c, W.t(i, c), 1), o = {};
        for (const s of ['R', 'L']) {
          if (!g?.[s].at) continue;
          const p = h[s].p.clone();
          if (s === 'L') p.x = -p.x;
          const w = p.constructor.TransformCoordinates(p, inv), a = g[s].at.p;
          o[s] = +Math.hypot(w.x - a.x, w.y - a.y, w.z - a.z).toFixed(3);
        }
        return o;
      },
      t: (i, c) => mc.at(i, c, S.time)?.t ?? 0,
      v: (i, c) => +V.list.find((q) => q.i === i && q.c === c).v.toFixed(3),
      hud: () => ({ prompt: text('.ctx-prompt.on'), work: text('.usebar.on'), touch: text('.touch .tbtn[data-id="interact"]') }),
    };
    const A = window.__audio;
    if (A) { const play = A.play3d.bind(A); A.play3d = (k, ...r) => { W.calls.push(k); return play(k, ...r); }; }
    G.me.protectUntil = 0;
  });
  const ask = (f, a) => page.evaluate(f, a), shot = async (k) => has('shots') && (await page.screenshot({ path: path.join(out, `hands${touch ? '-touch' : pad ? '-pad' : ''}-${k}.png`) }));
  let cdp = null;
  const press = async (on) => {
    if (touch) {
      cdp ??= await ctx.newCDPSession(page);
      if (on) {
        const box = await page.locator('.touch .tbtn[data-id="interact"]').boundingBox();
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 7 }] });
      } else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else await ask(([on, pad]) => {
      if (!pad) return void window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyF', bubbles: true, cancelable: true }));
      window.__pad.connected = true;
      window.__pad.buttons[2] = { pressed: on, value: +on, touched: on };
    }, [on, pad]);
  };
  const run = (s) => ask((s) => window.__h.run(s), s);
  /** From taking hold to the end: how the thing goes, how near the hands are to it. */
  const pull = async (which, c, fps) => {
    await ask(([w, c, fps]) => { const W = window.__h; W.fps = fps; W.i = w === 'train' ? W.ti : W.ci; W.c = c; W.put(W.G.me, W.i, c); W.calls.length = 0; }, [which, c, fps]);
    await run(0.5);
    const hud = await ask(() => window.__h.hud());
    await press(true);
    const r = await ask(async () => {
      const W = window.__h, { i, c } = W, from = W.v(i, c), vs = [], off = [];
      let jump = 0, last = from;
      await W.run(1.74, () => { const v = W.v(i, c), t = W.t(i, c); vs.push(v); jump = Math.max(jump, Math.abs(v - last)); last = v; if (t > (W.mc.defs[i].kind === 'train' ? 0.6 : 0.85) && t < 1.7) off.push(W.own(i, c)); });
      const all = off.flatMap((o) => Object.values(o));
      return { from, to: last, back: vs.some((v, k) => k && Math.abs(v - from) < Math.abs(vs[k - 1] - from) - 0.02), jump: +(jump * W.fps).toFixed(2), near: Math.min(...all), far: Math.max(...all), hud: W.hud() };
    });
    await shot(`${which}${c}`);
    await run(0.35);
    await press(false);
    await run(1.0);
    return { ...r, before: hud, ...(await ask(() => { const W = window.__h, { i, c } = W; return { stays: W.v(i, c), a: { ...W.mc.state[i] }, called: W.mc.called(W.ti), heard: [...new Set(W.calls)], hands: !!W.G.works.grasp(W.G.me, W.G.stage.renderer.camera.position, 0) }; })) };
  };
  const held = (r) => r.near > 0.04 && r.far < 0.16;

  for (const fps of [30, 60, 120]) {
    const r = await pull('train', 0, fps);
    check(`${fps} pictures: the points' lever goes over with both hands on it, and stays`, Math.abs(r.to - r.from) > 0.9 && !r.back && r.jump < 4 && held(r) && Math.abs(r.stays - r.to) < 0.1 && !r.hands, r);
  }
  const half = await (async () => {
    await ask(() => { const W = window.__h; W.fps = 60; W.i = W.ti; W.c = 0; W.put(W.G.me, W.i, 0); });
    await run(0.4);
    const from = await ask(() => window.__h.v(window.__h.ti, 0)), b = await ask(() => window.__h.mc.state[window.__h.ti].b);
    await press(true);
    await run(1.15);
    const mid = await ask(() => window.__h.v(window.__h.ti, 0));
    await press(false);
    await run(0.8);
    return { from, mid, ...(await ask(() => ({ end: window.__h.v(window.__h.ti, 0), b: window.__h.mc.state[window.__h.ti].b, hands: !!window.__h.G.works.grasp(window.__h.G.me, window.__h.G.stage.renderer.camera.position, 0) }))), was: b };
  })();
  check('whoever lets go half way sees it fall back, and nothing has happened', Math.abs(half.mid - half.from) > 0.15 && Math.abs(half.end - half.from) < 0.03 && half.b === half.was && !half.hands, half);
  const desk = await pull('crane', 0, 60);
  check('at the crane a finger presses, then the hand draws the handle, and the crane goes', desk.to > 0.9 && held(desk) && desk.stays < 0.05 && desk.a.a !== desk.a.b, desk);
  // (one cannot call a train while one comes)
  await ask(async () => { const W = window.__h; W.fps = 20; for (let k = 0; k < 90 && !W.mc.free(W.ti, 1); k++) await W.run(1); });
  const call = await pull('train', 1, 60);
  check('the red lever calls the train: it says so before, and what it does', /call the next train/.test(call.before.prompt) || /Signal/.test(call.before.touch), call.before);
  check('and it stays down until the train is there', call.to > 0.9 && call.stays > 0.95 && call.called, call);
  const came = await ask(async () => { const W = window.__h, t0 = W.M.time; W.fps = 20; while (!W.mc.coming(W.ti) && W.M.time - t0 < 40) await W.run(1); await W.run(1.5); return { after: +(W.M.time - t0).toFixed(1), coming: W.mc.coming(W.ti), v: W.v(W.ti, 1) }; });
  check('it comes, and the lever goes back', came.coming && came.after < 24, came);
  await ask(async () => { const W = window.__h; W.fps = 20; while (W.mc.coming(W.ti)) await W.run(1); await W.run(0.5); });
  // ---- somebody else (measured at the wrist, a hand's length from what the hand holds)
  const other = await ask(async () => {
    const W = window.__h, { G, bot, ti } = W, s = W.mc.defs[ti].controls[0];
    W.fps = 60;
    W.put(bot, ti, 0, 0.62);
    W.put(G.me, ti, 0, 0.62);
    Object.assign(G.me.move.pos, { x: s.at.x + 1.7, z: s.at.z + 1.5 });
    G.yaw = Math.atan2(s.at.x - G.me.move.pos.x, s.at.z + 0.3 - G.me.move.pos.z);
    G.pitch = 0.12;
    await W.run(0.5);
    const from = W.v(ti, 0);
    W.make({ take: true, yaw: s.yaw, pitch: 0.3, fire: false, fwd: 0, right: 0, slot: bot.current });
    await W.run(1.1);
    const rig = G.rigs.get(bot.id), g = W.V.hands(ti, 0, W.t(ti, 0), 1), at = W.mc.at(ti, 0, W.S.time), hand = {};
    for (const [k, name] of [['R', 'hand_r'], ['L', 'hand_l']]) {
      const b = rig.skeleton.bones.find((x) => x.name.toLowerCase().endsWith(name));
      if (!b || !g) continue;
      const p = b.getAbsolutePosition(rig.root), a = g[k].at.p;
      hand[k] = +Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z).toFixed(3);
    }
    return { from, v: W.v(ti, 0), who: at?.id === bot.id, hand, names: Object.keys(hand).length ? undefined : rig.skeleton.bones.slice(0, 80).map((b) => b.name).filter((x) => /hand/i.test(x)) };
  });
  await shot('other');
  check('one sees another do it: the lever moves, and their hands are on it', other.who && Math.abs(other.v - other.from) > 0.1 && other.hand.R < 0.38 && other.hand.L < 0.38, other);
  check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  srv.stop?.();
}
console.log(`${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
