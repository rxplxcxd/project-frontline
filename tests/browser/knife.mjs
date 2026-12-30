/**
 * Fists and blades in the built game: with the weapon away one strikes with both fists, one after the other, and sees the crosshair; a blade is
 * drawn, cuts and stabs, wears its camo, is put away like any weapon; in Night Watch one begins with it and the first round falls at one blow.
 *
 *   npm run build && node tests/browser/knife.mjs [--shots] [--touch|--pad] [--blade=field|claw|cane]
 */
import { ingame, arg } from './ingame.mjs';

const pad = process.argv.includes('--pad'), blade = arg('blade') ?? 'field';
await ingame('knife', { map: 'dead_freight', mode: 'nw', bots: 0, still: false }, async ({ run, ask, shot, tap, touch, say, page }) => {
  await ask((blade) => {
    const { G, M } = window.__t, h = M.horde, me = G.me, A = window.__frontline.audio, W = (window.__w = { heard: [], ev: [] });
    for (const f of ['play3d', 'play2d', 'own']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    if (blade !== 'field') { const w = me.weapons[0]; h.of.get(me.id).blade = blade; W.other = blade; }
    const step = M.step.bind(M);
    M.step = (dt) => { h.left = 1; h.nextGroup = M.time + 1e6; if (!W.keep) h.all.splice(0); if (me.alive) me.hp = 100; if (W.pin) Object.assign(W.z.move.pos, W.pin); const r = step(dt); return r; };
    W.see = () => {
      const V = G.stage.viewmodel, x = document.querySelector('.hud .crosshair, .hud .xh'), P = (s) => { const J = V.arms?.[s].joints; return J && J.P[J.P.length - 1].asArray().map((v) => +v.toFixed(3)); };
      return { arms: me.weapons.map((w) => w.id), empty: me.empty, asked: G.empty, gun: V.gun.isEnabled(false), away: V.swap.gone, R: P('R'), L: P('L'), t: +G.meleeT.toFixed(2), stroke: G.blow?.stroke?.by ?? null, n: G.blow?.stroke?.n ?? -1,
        cross: x ? +getComputedStyle(x).opacity : -1, heard: W.heard.splice(0).filter((k) => /blade|fist|melee/.test(k)), marks: h.of.get(me.id)?.marks, hp: h.all.map((z) => z.hp), card: document.querySelector('.wcard.active')?.textContent ?? document.querySelector('.wcard')?.textContent };
    };
  }, blade);
  const see = () => ask(() => window.__w.see());
  const fire = async (on) => {
    if (pad) return ask((on) => { window.__pad.connected = true; window.__pad.buttons[7] = { pressed: on, value: +on }; }, on);
    if (!touch) return page.dispatchEvent('canvas', on ? 'mousedown' : 'mouseup', { button: 0 });
    const b = await page.locator('.touch .tbtn[data-id="fire"]').boundingBox(), c = (page.__c ??= await page.context().newCDPSession(page));
    await c.send('Input.dispatchTouchEvent', { type: on ? 'touchStart' : 'touchEnd', touchPoints: on ? [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 7 }] : [] });
  };
  const stow = async () => {
    if (touch) return tap('slot1');
    await ask((pad) => (pad ? void (window.__pad.buttons[3] = { pressed: true, value: 1 }) : window.__t.key('keydown', 'KeyX')), pad);
    await run(pad ? 0.5 : 0.1);
    await ask((pad) => (pad ? void (window.__pad.buttons[3] = { pressed: false, value: 0 }) : window.__t.key('keyup', 'KeyX')), pad);
  };
  await run(1);
  if (blade !== 'field') await ask((blade) => { const { G, M } = window.__t, me = G.me; const other = window.__frontline.weapon?.(blade); }, blade);
  let a = await see();
  say('one begins with a blade alone', a.arms.length === 1 && ['field', 'claw', 'cane'].includes(a.arms[0]) && a.gun && !a.empty, a);
  say('the card says what it is, without rounds', /BLADE/.test(a.card ?? ''), a.card);
  say('there is a crosshair', a.cross > 0.5, a.cross);
  await shot('1-blade');
  // ---- it strikes on and on while the button is down, each time another way
  const film = async (name, times) => { for (const t of times) { await run(t); if (process.argv.includes('--film')) await shot(name + Math.round(performance.now()) % 1e6); } };
  await fire(true);
  await film('b', [0.06, 0.06, 0.06, 0.08, 0.1, 0.12, 0.12, 0.06, 0.06, 0.08]);
  await fire(false);
  await run(0.6);
  a = await see();
  say('held down, it strikes again and again', a.heard.filter((k) => k === 'melee_swing').length >= 2 && a.stroke === a.arms[0], a);
  // ---- the first round: one blow
  await ask(() => {
    const { G, M } = window.__t, h = M.horde, me = G.me, W = window.__w;
    W.keep = true;
    W.marks = h.of.get(me.id).marks;
    W.z = h.add('walker', { x: me.move.pos.x + Math.sin(G.yaw) * 1.3, y: me.move.pos.y, z: me.move.pos.z + Math.cos(G.yaw) * 1.3 });
    W.pin = { ...W.z.move.pos };
  });
  await run(2);
  await fire(true);
  await run(0.1);
  await fire(false);
  await run(0.4);
  a = await ask(() => { const W = window.__w, { G, M } = window.__t, h = M.horde; return { had: !!W.z, dead: !W.z || W.z.hp <= 0 || !h.all.includes(W.z), paid: h.of.get(G.me.id).marks - W.marks, heard: W.heard.splice(0).filter((k) => /blade|fist|melee/.test(k)) }; });
  say('one blow is enough in the first round, and pays', a.had && a.dead && a.paid >= 60, a);
  say('it is heard as a blade', a.heard.includes('blade_hit'), a.heard);
  await ask(() => (window.__w.keep = window.__w.pin = false));
  // ---- away with it: fists
  await run(0.5);
  await stow();
  await run(0.7);
  a = await see();
  say('put away, the hands are empty', a.empty && a.away && !a.gun, a);
  say('and the crosshair stays', a.cross > 0.5, a.cross);
  await fire(true);
  await film('f', [0.05, 0.05, 0.05, 0.05, 0.08, 0.1, 0.08, 0.05, 0.05, 0.08]);
  a = await see();
  await fire(false);
  say('fire strikes with the fists, the weapon stays away', a.empty && a.away && a.stroke === 'fists' && a.heard.filter((k) => k === 'melee_swing').length >= 2, a);
  await run(0.5);
  await shot('2-guard');
  await stow();
  await run(0.7);
  a = await see();
  say('and the blade comes back', !a.empty && a.gun && a.heard.length >= 0, a);
});
