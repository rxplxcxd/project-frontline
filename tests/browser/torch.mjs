/**
 * The lamp in the hand in the built game: taken out and put away by one key, late at turns, swinging on the run, at the belt while both hands are
 * at something else, beside a pistol one aims with; in Night Watch it fades, gives out by a blow, comes on again by a hand on it, gets a battery.
 *
 *   npm run build && node tests/browser/torch.mjs [--shots] [--touch|--pad] [--map=…] [--fps=30|60|120]
 */
import { ingame, arg } from './ingame.mjs';

const map = arg('map') ?? 'dead_freight', pad = process.argv.includes('--pad');
await ingame('torch', { map, mode: 'nw', bots: 0, still: false, operation: 'night_shift' }, async ({ run, ask, shot, tap, touch, say, page }) => {
  await ask((map) => {
    const { G, M } = window.__t, h = M.horde, me = G.me, A = window.__frontline.audio, W = (window.__w = { heard: [] });
    for (const f of ['play3d', 'play2d', 'own']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    const step = M.step.bind(M);
    M.step = (dt) => { h.left = 1; h.nextGroup = M.time + 1e6; h.all.splice(0); if (me.alive) me.hp = 100; return step(dt); };
    W.see = () => {
      const V = G.stage.viewmodel, L = V.torch, T = G.stage.torches, l = V.torchLight(G.pitch), v = G.viewDir(), t = me.torch;
      const hand = V.arms?.L.joints, P = hand && hand.P[hand.P.length - 1];
      return { on: G.lamp, lit: me.lamp, hand: me.empty, up: +L.on.toFixed(2), glow: +t.glow.toFixed(2), left: +t[me.empty ? 'hand' : 'gun'].toFixed(3), cells: t.cells, fault: t.fault, use: me.gear.use?.item ?? null,
        off: +((Math.acos(Math.min(1, l.dir.x * v.x + l.dir.y * v.y + l.dir.z * v.z)) * 180) / Math.PI).toFixed(2), down: +(-l.dir.y).toFixed(2), sign: (() => { const e = document.querySelector('.hud .lampbat'); return e && e.style.display !== 'none' ? [e.className, e.querySelectorAll('i.on').length, e.textContent].join('/') : null; })(),
        prompt: [...document.querySelectorAll('.hud .ctx-prompt')].map((e) => e.textContent).join(), free: V.swap.gone && !V.gun.isEnabled(false), gun: me.weapons[me.current].def.id, uses: V.gear.holding, model: V.torchNode.isEnabled(false), power: +T.own.toFixed(2) };
    };
  }, map);
  const see = () => ask(() => window.__w.see());
  const press = async (secs) => {
    if (touch) {
      const b = await page.locator('.touch .tbtn[data-id="lamp"]').boundingBox(), c = await page.context().newCDPSession(page);
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 5 }] });
      await run(secs);
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      const go = (on) => ask(([on, pad]) => { if (!pad) return window.__t.key(on ? 'keydown' : 'keyup', 'KeyL'); window.__pad.connected = true; window.__pad.buttons[13] = { pressed: on, value: +on }; }, [on, pad]);
      await go(true);
      await run(secs + (pad ? 0.4 : 0));
      await go(false);
    }
    await run(0.1);
  };
  await run(1);
  let a = await see();
  say('one begins with the light on the weapon', a.on && a.lit && !a.hand && a.up === 0, a);
  await press(0.12);
  a = await see();
  say('a press puts it out', !a.on && !a.lit, a);
  await press(0.12);
  // ---- into the hand
  await press(0.5);
  await run(0.6);
  a = await see();
  say('held, the lamp comes into the hand', a.hand && a.lit && a.up === 1 && a.model, a);
  say('its light falls where one looks', a.off < 4, a.off);
  await shot('1-pistol');
  // ---- late at a turn, and settled soon after
  const lag = await ask(() => { const { G } = window.__t, W = window.__w; W.lag = []; const u = G.stage.viewmodel.update.bind(G.stage.viewmodel); G.stage.viewmodel.update = (s, f) => { if (W.spin) s = { ...s, turnYaw: W.spin * s.dt }; u(s, f); W.lag.push(G.stage.viewmodel.torch.lag.y); }; W.spin = 4; });
  await run(0.25);
  await ask(() => (window.__w.spin = 0));
  const n0 = await ask(() => window.__w.lag.length);
  await run(0.5);
  const l = await ask((n0) => { const L = window.__w.lag.map((v) => (v * 180) / Math.PI); return { most: Math.min(...L), over: Math.max(...L.slice(n0)), end: L.at(-1) }; }, n0);
  say('at a quick turn it comes after, goes past by a little and settles', l.most < -3 && l.most > -9.5 && l.over > 0.3 && l.over < 5 && Math.abs(l.end) < 0.3, l);
  // ---- aimed: the weapon is back, with its own light
  if (touch) await tap('ads');
  else await page.dispatchEvent('canvas', 'mousedown', { button: 2 });
  await run(0.6);
  a = await see();
  if (!pad) say('whoever aims has the weapon in both hands, and the light is on that', !a.hand && a.up === 0 && a.lit && !a.free, a);
  await shot('2-aimed');
  // (on touch the aim is latched, and stays so: the weapon goes away all the same)
  if (!touch) await page.dispatchEvent('canvas', 'mouseup', { button: 2 });
  await run(0.4);
  // ---- away with it again, as it is done in any mode: another push on the weapon that is in the hands
  if (touch) await tap('slot1');
  else await ask((pad) => { if (!pad) return window.__t.key('keydown', 'Digit1'); window.__pad.buttons[3] = { pressed: true, value: 1 }; }, pad);
  await run(pad ? 0.5 : 0.1);
  if (!touch) await ask((pad) => (pad ? void (window.__pad.buttons[3] = { pressed: false, value: 0 }) : window.__t.key('keyup', 'Digit1')), pad);
  await run(0.9);
  a = await see();
  say('a push on the weapon in the hands puts it away', a.hand && a.free && a.lit && a.up === 1, a);
  // without the lamp: two hands with nothing in them
  await press(0.12);
  await run(0.6);
  a = await see();
  say('with the lamp out both hands are empty', a.free && !a.lit && a.up === 0 && !a.model, a);
  await shot('3-empty');
  // ---- on the run (a key would hide the buttons of the touch screen)
  if (!touch) {
  await ask(() => { const { G, M } = window.__t; let best = 0; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, d = M.world.raycast({ x: G.me.move.pos.x, y: G.me.move.pos.y + 0.6, z: G.me.move.pos.z }, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 30)?.t ?? 30; if (d > best) (best = d), (G.yaw = a); } window.__t.key('keydown', 'KeyW'); window.__t.key('keydown', 'ShiftLeft'); });
  await run(0.7);
  await shot('4-run-empty-a');
  await run(0.15);
  await shot('4-run-empty-b');
  await ask(() => (window.__t.G.lamp = true));
  await run(0.5);
  await shot('4-run');
  const s = [];
  for (let i = 0; i < 12; i++) (await run(0.05)), s.push(await ask(() => window.__w.see().down));
  await ask(() => { window.__t.key('keyup', 'KeyW'); window.__t.key('keyup', 'ShiftLeft'); });
  say('on the run the arm swings it', Math.max(...s) - Math.min(...s) > 0.15, [Math.min(...s), Math.max(...s)]);
  await run(0.8);
  }
  await ask(() => (window.__t.G.lamp = true));
  await run(0.5);
  // ---- it gives out
  await ask(() => { const { G, M } = window.__t; G.me.torch.fault = true; M.events.push({ t: 'torch', id: G.me.id, k: 'fault' }); });
  await run(0.3);
  a = await see();
  say('a loose contact puts it out, and one is told what to do', a.fault && !a.lit && /strike/i.test(a.prompt) && /fault/.test(a.sign ?? ''), a);
  await shot('5-fault');
  await ask(() => { window.__t.M.rand = () => 0; window.__w.heard.length = 0; });
  await press(0.08);
  a = await see();
  say('a press: the other hand comes to it', a.use === 'knock' && a.uses === 'knock use', a);
  await run(0.03);
  await shot('6-knock-a');
  await run(0.13);
  await shot('6-knock-b');
  await run(0.14);
  await shot('6-knock-c');
  await run(0.12);
  await shot('6-knock-d');
  await run(0.2);
  a = await see();
  say('and it shines again', !a.fault && a.lit, a);
  say('one hears both blows', (await ask(() => window.__w.heard.filter((k) => k === 'lamp_hit').length)) === 2, await ask(() => window.__w.heard.slice()));
  await run(1);
  // ---- it runs low
  await ask(() => Object.assign(window.__t.G.me.torch, { hand: 0.12, gun: 0.12, cells: 1 }));
  await run(0.3);
  a = await see();
  say('it grows weak, and one is told of the battery', a.glow < 0.9 && a.glow > 0.5 && /battery/i.test(a.prompt) && /low/.test(a.sign ?? ''), a);
  await shot('7-low');
  await press(0.5);
  for (const [k, t] of [['a', 0.0], ['b', 0.25], ['c', 0.3], ['d', 0.35], ['e', 0.25], ['f', 0.25], ['g', 0.2]]) (await run(t || 0.01)), await shot(`8-cell-${k}`);
  await run(1);
  a = await see();
  say('a fresh battery, and it is as bright as ever', a.glow === 1 && a.cells === 0 && a.left > 0.97 && a.use === null, a);
  // ---- back on the weapon, and the same there
  await press(0.5);
  await run(0.6);
  a = await see();
  say('held again, it is the light on the weapon', !a.hand && a.lit && a.up === 0, a);
  await ask(() => (window.__t.G.me.torch.fault = true));
  await run(0.2);
  await press(0.08);
  await run(0.12);
  await shot('9-rap');
  await run(0.7);
  a = await see();
  say('a rap on that one helps as well', !a.fault && a.lit, a);
});
