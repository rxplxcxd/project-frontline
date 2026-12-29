/**
 * The last train (Last Train), in the built game: it comes in and stands with its doors open, one boards it, it shuts them and rides to
 * the other platform with whoever is in it, the signal that holds it back, the word to whoever stands on the track, and what it does to them.
 *
 *   npm run build && node tests/browser/metro.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('metro', { map: 'last_train' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, i = mc.defs.findIndex((d) => d.kind === 'metro'), def = mc.defs[i], W = (window.__w = { heard: [], tough: true }), A = window.__frontline.audio;
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    W.look = () => {
      const t = mc.metro(M.time), v = G.me, p = mc.of[i][0].show, l = mc.of[i][1].show;
      return { phase: t.at.phase, stop: t.at.stop, left: +t.at.left.toFixed(1), speed: +t.speed.toFixed(1), train: [+p.x.toFixed(2), +p.y.toFixed(2)], leaf: +Math.abs(l.x - p.x).toFixed(2), me: [+v.move.pos.x.toFixed(2), +v.move.pos.y.toFixed(2), +v.move.pos.z.toFixed(2)], alive: v.alive,
        car: G.stage.mapRenderer.light?.car ? 1 : 0, prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-6).join(' | '), heard: [...new Set(W.heard)] };
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    const step = M.step.bind(M);
    M.step = (dt) => (G.me.alive && W.tough && (G.me.hp = 1000), step(dt));
    return { first: def.first, open: def.open, close: def.close, ride: def.ride, hold: def.hold, floor: def.floor, stops: def.stops, control: def.controls[0].at, doors: def.doors, slide: def.slide };
  });
  const look = () => ask(() => window.__w.look()), until = (t) => ask((t) => window.__w.until(t), t), put = (p, yaw = 0) => ask(([p, y]) => window.__t.put(p, y), [p, yaw]), clear = () => ask(() => { window.__w.heard.length = 0; });
  const y0 = d.stops[0].at.y, y1 = d.stops[1].at.y;
  // ---- it comes in
  await put({ x: 4, y: y0 + 0.02, z: 5 }, Math.PI);
  await until(d.first - 6);
  const a = await look();
  await shot('arriving');
  say('a gong tells of the train before it is there', /Train coming/.test(a.said) && a.heard.includes('metro_gong'), { said: a.said, heard: a.heard });
  await until(d.first + 1.6);
  const b = await look();
  await shot('open');
  say('it stands at the platform with its doors open', b.phase === 'open' && b.speed === 0 && Math.abs(b.train[0]) < 0.05 && Math.abs(b.leaf - d.slide) < 0.03 && b.heard.includes('metro_open'), b);
  // ---- the signal
  const c = d.control;
  await put({ x: c.x, y: y0 + 0.02, z: c.z - 0.7 }, 0);
  await run(0.3);
  const s = await look();
  say('at the signal one reads what it does', touch ? /Signal/.test(s.prompt) : /keep the train here/i.test(s.prompt), { prompt: s.prompt });
  await clear();
  const h = await hold(2.1, () => window.__w.look());
  const e = await look();
  say('pulled to red it holds the train', h.work.length > 3 && /Signal at red/.test(e.said) && e.heard.includes('metro_lever'), { work: h.work, said: e.said });
  await until(d.first + d.open + 4);
  const f = await look();
  say('so the train still stands there when it should have left', f.phase === 'open' && f.speed === 0, f);
  // ---- aboard
  await put({ x: d.doors[0], y: y0 + 0.02, z: 2.4 }, Math.PI);
  await run(0.2);
  await put({ x: d.stops[0].at.x + 1.5, y: y0 + 0.02, z: 0 }, Math.PI / 2);
  await clear();
  await until(d.first + d.open + d.hold + d.close + 6);
  const g = await look();
  await shot('aboard');
  say('it takes along whoever is in it', g.phase === 'ride' && g.speed > 4 && Math.abs(g.me[0] - g.train[0] - 1.5) < 0.6 && ['metro_tones', 'metro_shut', 'metro_release', 'metro_joint'].every((k) => g.heard.includes(k)), g);
  await until(d.first + d.open + d.hold + d.close + d.ride + 1.6);
  const j = await look();
  await shot('lower');
  say('and sets them down on the other level', j.phase === 'open' && j.stop === 1 && Math.abs(j.me[1] - y1) < 0.2 && Math.abs(j.me[0] - 1.5) < 0.8 && j.alive && /Lower Platform/.test(j.said), j);
  // ---- on the track
  const back = d.first + d.hold + 2 * (d.open + d.close + d.ride);
  await until(back - 9);
  await put({ x: -10, y: y0 - d.floor + 0.05, z: 0.2 }, -Math.PI / 2);
  await ask(() => { window.__w.tough = false; window.__t.G.me.hp = 100; window.__w.died = window.__t.G.me.stats.deaths; });
  await until(back - 5.2);
  const k = await look();
  await shot('track');
  say('whoever stands on the track is told to leave it', /Get off the track/.test(k.said) || !k.alive, { said: k.said, alive: k.alive });
  await until(back - 0.5);
  const l = await look();
  // (whoever fell under it may be back on a platform by now)
  const died = await ask(() => window.__t.G.me.stats.deaths - window.__w.died);
  say('and does not survive it', !l.alive || died === 1, { alive: l.alive, died, me: l.me });
});
