/**
 * Night Watch in the built game: the infected get up, tear boards off and come in; one shoots them, nails boards back on, buys a weapon off
 * the wall and a door, starts the generator, drinks from a machine, opens the chest, goes down and is helped up; rounds, marks, sounds; the result.
 *
 *   npm run build && node tests/browser/night.mjs [--shots] [--touch|--pad]
 */
import { ingame, arg } from './ingame.mjs';

await ingame('night', { map: 'dead_freight', mode: 'nw', bots: Number(arg('bots') ?? 1), still: false, operation: 'night_shift' }, async ({ run, ask, shot, tap, touch, say, page }) => {
  await ask(() => {
    const { G, M, S, text } = window.__t, h = M.horde, me = G.me, A = window.__frontline.audio, W = (window.__w = { heard: [], safe: true, shots: 0 });
    for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    const step = M.step.bind(M);
    M.step = (dt) => { if (W.safe) for (const p of M.players.values()) if (!h.downed(p.id)) p.hp = M.horde.maxHp(p.id); return step(dt); };
    W.w = () => h.of.get(me.id);
    W.look = () => {
      const V = G.stage.night, pad = document.querySelector('.touch .tbtn[data-id="interact"]'), w = W.w();
      return { t: +M.time.toFixed(1), phase: h.phase, round: h.round, all: h.all.length, left: h.left, marks: w.marks, down: w.down > 0, power: h.power, guns: me.weapons.map((x) => x.id), perks: w.perks, at: [me.move.pos.x, me.move.pos.y, me.move.pos.z].map((n) => +n.toFixed(1)),
        score: text('.hud .top .score') || text('.hud .score'), line: text('.hud .top .lim'), prompt: pad ? pad.textContent.trim() : text('.hud .ctx-prompt'), work: text('.hud .work') || text('.hud .use') || '', drawn: V.shown ?? -1, heard: [...new Set(W.heard)].join(' '), said: window.__said.slice(-4).join(' | ') };
    };
    /** In front of the thing, where one can stand, looking at it. */
    W.face = (k, i) => {
      const q = h.stations.find((s) => s.k === k && s.i === (i ?? s.i)), w = S.world;
      for (const b of [1, 0.8, 1.2, 1.4, 0.6]) for (const d of [0, 0.4, -0.4, 0.7, -0.7]) {
        const x = q.at.x - Math.sin(q.yaw) * b + Math.cos(q.yaw) * d, z = q.at.z - Math.cos(q.yaw) * b - Math.sin(q.yaw) * d, y = w.groundHeight(x, z, q.at.y, 3);
        if (y === null || Math.abs(q.at.y - 1.2 - y) > 0.7 || w.overlaps(x - 0.33, y + 0.05, z - 0.33, x + 0.33, y + 1.8, z + 0.33)) continue;
        window.__t.put({ x, y, z }, Math.atan2(q.at.x - x, q.at.z - z));
        G.pitch = 0.15;
        return q.i;
      }
      return -1;
    };
    /** Nobody disturbs what the hands do. */
    W.quiet = () => { h.left = 1; h.nextGroup = M.time + 1e6; h.all.splice(0); };
  });
  const look = () => ask(() => window.__w.look()), pad = process.argv.includes('--pad');
  const hold = async (secs) => {
    if (touch) {
      const b = await page.locator('.touch .tbtn[data-id="interact"]').boundingBox().catch(() => null);
      if (!b) return false;
      const c = await page.context().newCDPSession(page);
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 5 }] });
      await run(secs);
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      const press = (on) => ask(([on, pad]) => { if (!pad) return window.__t.key(on ? 'keydown' : 'keyup', 'KeyF'); window.__pad.connected = true; window.__pad.buttons[2] = { pressed: on, value: on ? 1 : 0, touched: on }; }, [on, pad]);
      await press(true);
      await run(secs);
      await press(false);
    }
    await run(0.15);
    return true;
  };
  const face = async (k, i) => { const n = await ask(([k, i]) => window.__w.face(k, i), [k, i ?? null]); await run(0.4); return n; };

  let a = await look();
  say('it begins at night in the shed with a knife and 500 marks', a.marks === 500 && a.guns.join() === 'field' && a.phase === 'pause' && /500/.test(a.score), a);
  say('one’s light is on from the start', await ask(() => !!window.__t.G.lamp), {});
  await shot('1-shed');

  // ---- they come
  for (let n = 0; n < 60 && (await look()).phase !== 'live'; n++) await run(0.5, false);
  await run(5);
  a = await look();
  say('a round is announced and they get up out of the ground', a.round === 1 && a.all > 0 && /Round 1/.test(a.said) && /inf_rise/.test(a.heard), a);
  // one of them at a window, seen from inside
  const o = await ask(() => {
    const { M } = window.__t, h = M.horde, k = 2, q = h.stations.find((s) => s.k === 'board' && s.i === k), i = h.all[0], op = h.openings[k];
    Object.assign(i.move.pos, { x: q.at.x + Math.sin(q.yaw) * 1.3, z: q.at.z + Math.cos(q.yaw) * 1.3 });
    i.state = 'walk';
    window.__w.i = i;
    window.__t.put({ x: q.at.x - Math.sin(q.yaw) * 2.6, y: 0.15, z: q.at.z - Math.cos(q.yaw) * 2.6 }, q.yaw);
    window.__w.back = { x: q.at.x - Math.sin(q.yaw) * 2.6, y: 0.15, z: q.at.z - Math.cos(q.yaw) * 2.6 };
    // (the companion looks on: the test is to see them come in)
    for (const p of M.players.values()) if (p.isBot) (p.weapons.forEach((w) => ((w.mag = 0), (w.reserve = 0))));
    return { k, boards: op.boards };
  });
  let least = o.boards;
  for (let n = 0; n < 40 && least > 2; n++) { await run(0.5, false); least = Math.min(least, await ask((k) => window.__t.M.horde.openings[k].boards, o.k)); }
  await run(0.1);
  await shot('2-window');
  a = await look();
  say('they tear the boards off, board by board, and one hears it', least < o.boards && /board_off/.test(a.heard), { o, least });
  for (let n = 0; n < 60 && !(await ask(() => window.__t.M.horde.all.some((i) => i.state === 'climb'))); n++) await run(0.3, false);
  await run(0.4);
  await shot('3-climb');
  for (let n = 0; n < 40 && !(await ask(() => window.__t.M.horde.all.some((i) => i.state === 'swing'))); n++) await run(0.3, false);
  await run(0.3);
  await shot('4-close');
  a = await look();
  say('they climb in and strike', /inf_swing/.test(a.heard), a);

  // ---- shooting them
  const s = await ask(async () => {
    const { G, M } = window.__t, h = M.horde, me = G.me, i = h.all.slice().sort((p, q) => Math.hypot(p.move.pos.x - me.move.pos.x, p.move.pos.z - me.move.pos.z) - Math.hypot(q.move.pos.x - me.move.pos.x, q.move.pos.z - me.move.pos.z))[0];
    window.__w.i = i;
    return { hp: i.hp, marks: window.__w.w().marks, kills: window.__w.w().kills };
  });
  const aim = () => ask(() => { const { G } = window.__t, i = window.__w.i, me = G.me.move.pos, e = G.stage.renderer.camera.position, dx = i.move.pos.x - me.x, dz = i.move.pos.z - me.z; G.yaw = Math.atan2(dx, dz); G.pitch = Math.atan2(e.y - (i.move.pos.y + 1.1), Math.hypot(dx, dz)); return i.hp > 0; });
  for (let n = 0; n < 24 && (await aim()); n++) {
    if (touch) { await tap('fire'); await run(0.15); } else { await page.dispatchEvent('canvas', 'mousedown', { button: 0 }); await run(0.07); await page.dispatchEvent('canvas', 'mouseup', { button: 0 }); await run(0.15); }
  }
  a = await look();
  const k = await ask(() => window.__w.w().kills);
  await run(0.5);
  await shot('5-down');
  say('shots stop them, and pay in marks', k > s.kills && a.marks > s.marks && /inf_hit/.test(a.heard) && /inf_die/.test(a.heard), { s, k, a });

  // ---- work with the hands
  await ask(() => window.__w.quiet());
  const b0 = await ask((k) => (window.__t.M.horde.openings[k].boards = 1), o.k);
  await face('board', o.k);
  a = await look();
  await hold(0.85 * 4 + 0.5);
  const b1 = await ask((k) => window.__t.M.horde.openings[k].boards, o.k);
  await shot('6-boards');
  say('boards go back on while one holds on', b0 === 1 && b1 === 5 && /[Bb]oard/.test(a.prompt), { b0, b1, p: a.prompt });

  await ask(() => (window.__w.w().marks = 30000));
  await face('gun', 0);
  a = await look();
  await shot('7-gun');
  await hold(0.9);
  let q = await look();
  say('a weapon off the wall for marks', q.guns.includes('m12') && q.marks === 29000 && a.prompt.length > 2, { p: a.prompt, q });

  const door = await face('door', 0);
  await hold(1.3);
  say('a door is cleared', await ask((i) => window.__t.M.horde.doors[i].open, door), { door });

  await face('perk', 0);
  a = await look();
  say('without power a machine says so', touch || /power/.test(a.prompt), a.prompt);
  await face('power');
  await hold(5.4);
  a = await look();
  await shot('8-power');
  say('the generator brings the power back, and one hears it', a.power && /power/.test(a.heard + a.said.toLowerCase()), a);
  await face('perk', 0);
  await hold(2.9);
  await run(0.4);
  q = await look();
  await shot('9-machine');
  say('a machine gives what it promises', q.perks.length === 1, q.perks);

  const c = await ask(() => window.__t.M.horde.crate.at), stood = await face('crate', c);
  await hold(0.9);
  await run(1.5);
  await shot('10-chest');
  await run(3.2);
  a = await look();
  const got = await ask(() => window.__t.M.horde.crate.gun);
  await hold(0.9);
  q = await look();
  say('the chest thinks for a while, then one takes what it offers', !!got && q.guns.includes(got), { c, stood, got, p: a.prompt, q });

  // ---- down, and up again (back in the shed: the chest may stand behind doors nobody has opened)
  await ask(() => { const { M, G } = window.__t; window.__w.safe = false; window.__t.put(window.__w.back); M.horde.falls(G.me); });
  await run(0.8);
  a = await look();
  await shot('11-down');
  say('whoever falls lies there and can still shoot', a.down && (await ask(() => window.__t.G.me.alive)) && /down/i.test(a.said + a.line), a);
  for (let n = 0; n < 90 && (await look()).down; n++) await run(0.4, false);
  a = await look();
  say('a companion comes and helps one up', !a.down && a.guns.length > 0 && (await ask(() => window.__t.G.me.alive)), a);

  // ---- the end
  await ask(() => { const { M } = window.__t, h = M.horde; window.__w.safe = false; for (const w of h.of.values()) w.alone = 0; for (const p of M.players.values()) h.falls(p); });
  await ask(() => window.__clock.free?.());
  for (let n = 0; n < 160 && !(await page.locator('.results').count()); n++) await run(0.5);
  await run(2);
  await shot('12-result');
  const r = await ask(() => document.querySelector('.results')?.textContent.slice(0, 200));
  say('when nobody is left standing the night is over, and the result says how far one got', /[Rr]ound/.test(r ?? ''), r);
});
