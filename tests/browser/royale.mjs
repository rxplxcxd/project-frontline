/**
 * Battle Royale in the built game: fifty in a plane over the island, the jump, the dive, the canopy, the landing, things one takes up and lays
 * down, the bag, the ring that closes, being out, looking on, the result with the place one reached.
 *
 *   npm run build && node tests/browser/royale.mjs [--shots] [--touch]
 */
import { ingame, arg } from './ingame.mjs';

await ingame('royale', { map: 'meridian_island', mode: 'br', bots: Number(arg('bots') ?? 49), still: false, operation: arg('operation') ?? 'fifty_tickets' }, async ({ run, ask, shot, tap, touch, say, page }) => {
  await ask(() => {
    const { G, M, S, text } = window.__t, R = M.royale, W = (window.__w = { heard: [], late: 0 }), A = window.__frontline.audio, me = G.me;
    for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    // (nobody ends the test before it is through)
    const step = M.step.bind(M);
    M.step = (dt) => (me.alive && !W.mortal && (me.hp = 900), step(dt));
    W.look = () => {
      const r = R.of.get(me.id), p = me.move.pos, cam = G.stage.renderer.camera, V = G.stage.royale, pad = document.querySelector('.touch .tbtn[data-id="interact"]');
      return { t: +M.time.toFixed(1), stage: r.stage, y: +p.y.toFixed(1), high: +R.over(p).toFixed(1), v: [+Math.hypot(me.move.vel.x, me.move.vel.z).toFixed(1), +me.move.vel.y.toFixed(1)], alive: me.alive, hp: +me.hp.toFixed(1),
        off: +Math.hypot(cam.position.x - p.x, cam.position.y - p.y, cam.position.z - p.z).toFixed(1), prompt: pad ? pad.textContent.trim() : text('.hud .ctx-prompt'), line: text('.hud .top .lim'), clock: text('.hud .top .clk'), alti: document.querySelector('.hud .alti').classList.contains('on') ? text('.hud .alti .hg') : '',
        left: text('.hud .score .s.f b'), sails: V.sails, things: V.shown, rigs: [...G.rigs.values()].filter((x) => x.root?.isEnabled?.()).length, plane: V.plane.isEnabled(), said: window.__said.slice(-3).join(' | '), heard: [...new Set(W.heard)].join(' '), guns: me.weapons.map((w) => w.id), bag: r.bag, out: text('.hud .outside b') };
    };
    W.near = (k) => {
      let best = null;
      // (one that lies by itself, as far as there is one)
      for (const room of [2.4, 0.9, 0.3]) {
        let d = 1e9;
        for (const i of R.items.values()) if (i.what.k === k && !R.near(i.pos, room).some((o) => o !== i)) { const q = Math.hypot(i.pos.x - me.move.pos.x, i.pos.z - me.move.pos.z); if (q < d && [[0, -1.2], [1.2, 0], [0, 1.2], [-1.2, 0]].some(([x, z]) => Math.abs((S.world.groundHeight(i.pos.x + x, i.pos.z + z, i.pos.y + 0.6, 4) ?? 99) - i.pos.y) < 0.45)) (d = q), (best = i); }
        if (best) break;
      }
      return best && { id: best.id, what: best.what, n: best.n, pos: { ...best.pos } };
    };
    W.go = (i) => {
      const w = [[0, -1.2], [1.2, 0], [0, 1.2], [-1.2, 0]].find(([x, z]) => Math.abs((S.world.groundHeight(i.pos.x + x, i.pos.z + z, i.pos.y + 0.6, 4) ?? 99) - i.pos.y) < 0.45 && !S.world.raycast({ x: i.pos.x + x, y: i.pos.y + 1.2, z: i.pos.z + z }, { x: -x / 1.2, y: 0, z: -z / 1.2 }, 1.1, 3)) ?? [0, -1.2];
      window.__t.put({ x: i.pos.x + w[0], y: i.pos.y + 0.05, z: i.pos.z + w[1] }, Math.atan2(-w[0], -w[1]));
      me.hp = 100;
      G.pitch = Math.atan2(1.55, 1.2);
    };
  });
  const look = () => ask(() => window.__w.look()), go = (i) => ask((i) => window.__w.go(i), i), near = (k) => ask((k) => window.__w.near(k), k);
  // --pad: the same with a controller (A jumps, opens and cuts loose, X takes, View opens the bag, B shuts it)
  const pad = process.argv.includes('--pad'), PAD = { Space: 0, KeyF: 2, Tab: 8, KeyM: 12 };
  const key = (c, d = 'keydown') => ask(([c, d, b]) => {
    if (b === false) return window.__t.key(d, c);
    const p = window.__pad, on = d === 'keydown';
    p.connected = true;
    if (c === 'KeyW') p.axes[1] = on ? -1 : 0;
    else if (c === 'KeyD') p.axes[0] = on ? 1 : 0;
    else p.buttons[b] = { pressed: on, value: on ? 1 : 0, touched: on };
  }, [c, d, pad ? PAD[c] ?? -1 : false]);
  const press = async (c, id) => (touch ? (await run(0.1), tap(id)) : (await key(c), await run(pad && c === 'KeyM' ? 0.5 : 0.1), await key(c, 'keyup'), await run(0.05)));
  // (a key would take the buttons off the glass)
  let finger = null;
  const lean = async (code, on) => {
    if (!touch) return key(code, on ? 'keydown' : 'keyup');
    if (!on) return void (await finger?.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }), (finger = null));
    const b = await page.locator('.touch .stick').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, [dx, dy] = code === 'KeyW' ? [0, -b.height * 0.5] : [b.width * 0.5, 0];
    finger = await page.context().newCDPSession(page);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 3 }] });
    await run(0.05);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy, id: 3 }] });
  };
  const turn = (yaw, pitch) => ask(([y, p]) => { if (y !== null) window.__t.G.yaw = y; window.__t.G.pitch = p; }, [yaw, pitch]);

  // ---- in the plane
  await run(2);
  let a = await look();
  await shot('1-plane');
  say('it begins in the plane, seen from outside, with the way to the doors', a.stage === 'plane' && a.plane && a.off > 15 && /doors/i.test(a.line) && a.left === '50' && !!a.alti, a);
  for (let n = 0; n < 40 && !/jump/i.test((a = await look()).prompt); n++) await run(1, false);
  await run(0.6);
  await turn(null, 0.35);
  await run(0.5);
  a = await look();
  await shot('2-doors');
  say('over the island the doors open, and one is told how to leave', /jump/i.test(a.prompt), a);
  await run(6, false);
  await press('Space', 'interact');
  await run(1.4);
  a = await look();
  await shot('3-fall');
  say('out of the door one falls, and sees and hears it', a.stage === 'fall' && a.v[1] < -8 && a.heard.includes('leap') && a.off > 2 && a.off < 8, a);
  // ---- the dive
  const flat = a.v[1];
  await turn(null, 1.1);
  await lean('KeyW', true);
  await run(4);
  a = await look();
  await shot('4-dive');
  await lean('KeyW', false);
  say('looking down and pushing forward is a dive', a.v[1] < flat - 6 && a.v[1] < -35, { flat, a });
  await turn(null, 0.3);
  for (let n = 0; n < 30 && (await look()).high > 330; n++) await run(0.5, false);
  await press('Space', 'interact');
  await run(1.6);
  a = await look();
  await shot('5-canopy');
  say('the canopy opens, is over one, and brakes', a.stage === 'glide' && a.v[1] > -14 && a.heard.includes('canopy_open') && a.sails > 0, a);
  await lean('KeyD', true);
  await run(1.5);
  await shot('6-steer');
  await lean('KeyD', false);
  for (let n = 0; n < 160 && (a = await look()).stage !== 'down'; n++) await run(n % 4 ? 0.5 : 0.5, false);
  await run(0.15);
  const b = await look();
  await run(0.8);
  a = await look();
  await shot('7-landed');
  say('one lands, and is back in one’s own eyes', a.stage === 'down' && a.alive && a.off < 2.2 && !a.alti, { b, a });

  // ---- what lies about
  let i = null;
  for (const [k, sound] of [['gun', 'take_gun'], ['ammo', 'take_ammo'], ['part', 'take_part'], ['vest', 'take_soft'], ['pack', 'take_soft'], ['gear', 'take_soft']]) {
    await ask(() => void (window.__w.heard.length = 0));
    i = await near(k);
    await go(i);
    await run(0.6);
    const p = await look();
    await shot(`8-${k}`);
    await press('KeyF', 'interact');
    await run(0.3);
    const q = await look(), gone = await ask((id) => !window.__t.M.royale.items.has(id), i.id);
    // (on a phone what fits comes along by itself)
    say(`${k}: it lies there, its name is on the screen, and one takes it`, (touch && k !== 'gun' ? gone || /take|carry/i.test(p.prompt) : p.things > 0 && /take|swap/i.test(p.prompt)) && (gone || (touch && !/take/i.test(p.prompt))) && (q.heard.includes(sound) || !gone), { i, p: p.prompt, gone, heard: q.heard, guns: q.guns, bag: q.bag, me: await ask((i) => { const p = window.__t.G.me.move.pos; return [p.x - i.pos.x, p.y - i.pos.y, p.z - i.pos.z].map((v) => +v.toFixed(2)); }, i) });
  }
  // ---- the bag
  if (touch) await tap('score'); else await press('Tab', '');
  await run(0.4);
  await shot('9-bag');
  let g = await ask(() => ({ open: document.querySelector('.bagp').style.display !== 'none', guns: document.querySelectorAll('.bagp .gun:not(.none)').length, ui: document.documentElement.dataset.ui, h: [...document.querySelectorAll('.bagp button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width).reduce((a, r) => Math.min(a, r.height), 99) }));
  say('the bag shows both weapons', g.open && g.guns === 2 && g.ui === 'INVENTORY_OPEN' && (!touch || g.h >= 28), g);
  const n0 = (await look()).guns.length;
  await page.locator('.bagp .gun .dr').first().click();
  await run(0.5);
  let q = await look();
  if (pad) {
    await ask(() => void (window.__pad.buttons[1] = { pressed: true, value: 1, touched: true }));
    await run(0.15);
    await ask(() => void (window.__pad.buttons[1] = { pressed: false, value: 0, touched: false }));
  } else await page.locator('.bagp .x').click();
  await run(0.3);
  g = await ask(() => document.querySelector('.bagp').style.display);
  say('what is dropped lies on the ground', q.guns.length === n0 - 1 && g === 'none' && !!(await near('gun')), { q: q.guns, g });

  // ---- the ring
  await ask(() => void (window.__said.length = 0));
  for (let n = 0; n < 60 && !(await ask(() => window.__t.M.royale.ring.closing)); n++) await run(4, false);
  a = await look();
  say('the ring was announced, and closes', /closes in|closing/i.test(await ask(() => window.__said.join('|'))) && /closing/i.test(a.line), { a, said: await ask(() => window.__said) });
  // (it begins wider than the island: some of it has to pass before there is ground outside)
  let edge = null;
  for (let n = 0; n < 14 && !edge; n++) {
    await run(6, false);
    edge = await ask(() => { const R = window.__t.M.royale, z = R.ring.now, w = window.__t.S.world.terrain; for (let k = 0; k < 64; k++) { const an = k * 0.098, x = z.x + Math.sin(an) * (z.r + 25), zz = z.z + Math.cos(an) * (z.r + 25), y = w.heightAt(x, zz); if (y > 1 && y < 90) return { x, y: y + 0.1, z: zz, yaw: an + Math.PI }; } return null; });
  }
  if (edge) {
    await ask((e) => { window.__t.put(e, e.yaw); window.__t.G.me.hp = 900; window.__w.mortal = true; }, edge); // (more than a bot takes in three seconds)
    await run(3);
    a = await look();
    await shot('10-ring');
    say('outside one is told so and loses health', /outside/i.test(a.out) && a.alive && (await ask(() => window.__t.G.me.hp)) < 900, { edge, a, hp: await ask(() => window.__t.G.me.hp) });
  }
  if (!touch) {
    await press('KeyM', '');
    await run(0.4);
    await shot('11-map');
    await press('KeyM', '');
  }
  // ---- out
  const left = Number((await look()).left);
  await ask(() => { const { M, G } = window.__t; M.damage ? 0 : 0; window.__w.mortal = true; G.me.hp = 1; });
  const c = await ask(() => { const R = window.__t.M.royale, z = R.ring.now; return { x: z.x + z.r + 700, y: 60, z: z.z }; });
  await ask((c) => { window.__t.put(c); window.__t.G.me.hp = 1; }, c);
  for (let n = 0; n < 40 && (await look()).alive; n++) await run(0.5, false);
  await run(1);
  a = await look();
  await shot('12-out');
  let o = await ask(() => ({ place: document.querySelector('.hud .placed.on b')?.textContent, want: window.__t.M.royale.of.get(window.__t.S.localId).place }));
  say('whoever is out sees the place', !a.alive && !!o.want && o.place === `#${o.want}`, { left, o, a });
  await run(4.5);
  await shot('13-watch');
  const w = await ask(() => window.__t.text('.hud .watch'));
  say('and looks on over somebody’s shoulder', w.length > 3, { w });
  await page.locator('.hud .placed button').click({ force: true });
  await run(1);
  await ask(() => window.__clock.free?.());
  for (let n = 0; n < 30 && !(await page.locator('.results').count()); n++) await run(0.5);
  await run(2);
  await shot('14-result');
  const r = await ask(() => document.querySelector('.results .r-out')?.textContent);
  say('the result says which place it was', new RegExp(`^${o.want}(st|nd|rd|th) place|Victory`).test(r ?? ''), { r, o });
});
