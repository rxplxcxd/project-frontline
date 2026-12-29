/**
 * Meridian One (Skyhook), in the built game: a hoist is called and comes, its gate opens, it carries whoever stands on it and is drawn where it
 * is; a gust announces itself, pushes whoever stands up straight outside and leaves whoever crouches; whoever goes over the edge at the gap lies
 * in the net; pigeons and window cleaners mind a shot.
 *
 *   npm run build && node tests/browser/facade.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('facade', { map: 'skyhook' }, async ({ run, ask, shot, hold, tap, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, no = (id) => mc.defs.findIndex((d) => d.id === id), wind = mc.defs.find((d) => d.kind === 'gust'), W = (window.__w = { heard: [] }), A = window.__frontline.audio;
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    W.look = (id = 'lift_west') => {
      const i = no(id), p = mc.platform(i, M.time), g = mc.gust(M.time), v = G.me.move.pos, car = mc.of[i][0], parts = G.stage.mapRenderer.movers.parts[i], F = G.stage.mapRenderer.facade, at = parts[0]?.getAbsolutePosition?.() ?? parts[0]?.position;
      return { t: +M.time.toFixed(1), phase: p.phase, stop: p.stop, y: +car.show.y.toFixed(2), off: +Math.abs(at.y - car.show.y).toFixed(3), gates: mc.of[i].slice(1).map((q, n) => +(parts[n + 1].getAbsolutePosition().y - mc.defs[i].gates[n].at.y).toFixed(2)),
        gust: g.phase, k: +g.k.toFixed(2), dir: g.dir, me: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)], alive: G.me.alive, stance: G.me.move.stance, down: F.people.filter((q) => q.duck.isEnabled()).length,         flap: +F.flap.toFixed(2), prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), said: (window.__said ?? []).slice(-4).join(' | '), heard: [...new Set(W.heard)] };
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    const step = M.step.bind(M);
    M.step = (dt) => (G.me.alive && !W.mortal && (G.me.hp = 1000), step(dt));
    const l = mc.defs[no('lift_west')];
    return { stops: l.stops, controls: l.controls.filter((c) => !c.aboard).map((c) => c.at), first: wind.first, warn: wind.warn, lasts: wind.lasts, every: wind.every, dirs: wind.dirs, people: G.stage.mapRenderer.facade.people.length };
  });
  const look = (id) => ask((id) => window.__w.look(id), id), until = (t) => ask((t) => window.__w.until(t), t), put = (p, yaw = 0) => ask(([p, y]) => window.__t.put(p, y), [p, yaw]);
  const clear = () => ask(() => { window.__w.heard.length = 0; window.__said.length = 0; });
  // ---- the hoist is on 41 in the beginning; one stands on 43 and calls it
  await run(6.5, false);
  const c = d.controls[2];
  await put({ x: c.x - 0.1, y: 7.65, z: c.z - 0.9 }, 0);
  await run(0.4);
  const a = await look();
  await shot('call');
  say('at the box one reads what it does', touch ? /Hoist/.test(a.prompt) : /call the west hoist to Floor 43/i.test(a.prompt), { prompt: a.prompt });
  say('its gate is shut as long as it is not there', a.gates[2] < 0.05 && a.off < 0.05, a);
  await clear();
  await hold(0.9, () => window.__w.look());
  await run(0.4);
  const b = await look();
  say('held, it is on its way, and one is told', b.heard.includes('button') && /under way/i.test(b.said), b);
  let e = b;
  for (let n = 0; n < 12 && !(e.phase === 'hold' && Math.abs(e.y - 7.6) < 0.05); n++) (await run(1, false), (e = await look()));
  await run(1.2);
  e = await look();
  await shot('gate');
  say('it comes to this floor, its gate goes up, and one hears both', e.phase === 'hold' && Math.abs(e.y - 7.6) < 0.05 && e.gates[2] > 0.8 && e.gates[1] < 0.05 && e.heard.includes('gate') && e.heard.includes('hoist_stop'), e);
  await put({ x: d.stops[2].at.x, y: 7.65, z: d.stops[2].at.z }, Math.PI);
  await run(0.2);
  let up = await look(), most = 0;
  for (let n = 0; n < 14; n++) (await run(0.8, n % 3 === 0), (up = await look()), (most = Math.max(most, Math.abs(up.me[1] - up.y), up.off)));
  await shot('ride');
  say('it carries whoever stands on it, and is drawn where it is', Math.abs(up.y - 7.6) > 2 && most < 0.15, { most, up });
  // ---- a gust: standing up straight at the edge of the open floor, and crouched
  const g = d.first + Math.ceil((up.t - d.first + 4) / d.every) * d.every, dir = d.dirs[Math.round((g - d.first) / d.every) % d.dirs.length];
  await put({ x: -22, y: 11.45, z: 8 }, Math.atan2(dir[0], dir[1]) + Math.PI);
  await clear();
  await until(g - 1);
  const calm = await look();
  await until(g + d.warn - 0.6);
  const w = await look();
  await shot('warn');
  say('sheets begin to beat, and one is told where it comes from', w.gust === 'warn' && /Gust from the/.test(w.said) && w.flap > calm.flap * 2 && w.heard.includes('sheet_crack'), { calm: calm.flap, w });
  await put({ x: -22, y: 11.45, z: 8 }, 0);
  const from = (await look()).me;
  await until(g + d.warn + d.lasts - 0.8);
  const s = await look();
  await shot('gust');
  const moved = (s.me[0] - from[0]) * dir[0] + (s.me[2] - from[2]) * dir[1];
  say('it pushes whoever stands up straight', s.gust === 'blow' && moved > 1.5, { moved, dir, s });
  say('those at the glass go down on their heels', d.people === 2 && s.down === 2, { people: d.people, down: s.down });
  await put({ x: -22, y: 11.45, z: 8 }, 0);
  const low = () => (touch ? tap('crouch') : ask(() => window.__t.key('keydown', 'KeyC')));
  await low();
  await until(g + d.every - 0.5);
  const from2 = (await look()).me;
  await until(g + d.every + d.warn + d.lasts - 0.8);
  const q = await look(), slid = Math.hypot(q.me[0] - from2[0], q.me[2] - from2[2]);
  await (touch ? low() : ask(() => window.__t.key('keyup', 'KeyC')));
  await ask(() => { const { G } = window.__t; G.me.move.stance = 'stand'; });
  say('and leaves whoever crouches where they are', q.gust === 'blow' && slid < 0.35, { slid, stance: q.stance });
  // ---- over the edge at the gap
  await ask(() => { window.__w.mortal = true; });
  await put({ x: -6.4, y: 0.4, z: 3 }, Math.PI / 2);
  await ask(() => { window.__t.G.me.hp = 100; });
  await run(2.5);
  const n = await look();
  await shot('net');
  say('under the gap a net catches whoever falls', n.alive && Math.abs(n.me[1] + 2.4) < 0.15, n);
  await ask(() => { window.__w.mortal = false; });
  // ---- a shot
  await put({ x: 31, y: 0.05, z: 0 }, Math.PI / 2);
  await run(5);
  const rest = await look('gondola_blue');
  await shot('cleaners');
  await clear();
  await ask(() => { const { G, M } = window.__t, F = G.stage.mapRenderer.facade, b = F.pos.gondola_blue; F.bang({ x: b.x - 2, y: b.y + 1, z: b.z }); });
  await run(0.6);
  const bang = await look('gondola_blue');
  say('they duck at a bang and work on otherwise', rest.down === 0 && bang.down === 2, { rest: rest.down, bang: bang.down });
});
