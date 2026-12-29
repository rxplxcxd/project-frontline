/**
 * Field 9 (Paper Wings), in the built game: the engine is started at the desk, warns, lights, blows whoever stands in its lane along
 * it and the sand off the hatch; a front of dust stands on the horizon, comes over the field, hides it, and leaves other ways open.
 *
 *   npm run build && node tests/browser/desert.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('desert', { map: 'paper_wings' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, i = mc.defs.findIndex((d) => d.kind === 'front'), front = mc.defs[i], jet = mc.defs.find((d) => d.kind === 'jet'), W = (window.__w = { heard: [] }), A = window.__frontline.audio;
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    W.look = () => {
      const f = mc.front(M.time), e = mc.engine(M.time), v = G.me.move.pos, R = G.stage.mapRenderer, fan = R.desert?.fan;
      return { t: +M.time.toFixed(1), front: f.phase, k: +f.k.toFixed(2), engine: e.phase, push: +e.k.toFixed(2), me: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)], fan: +(fan?.rotation.z ?? -1).toFixed(3),
        prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-4).join(' | '), heard: [...new Set(W.heard)],
        drifts: front.drifts.map((o, n) => { const v = mc.of[i][n], node = G.stage.mapRenderer.movers.parts[i][n]; return { turn: o.turn, y: +v.show.y.toFixed(2), off: node ? +Math.abs(node.position.y - v.show.y).toFixed(3) : 9 }; }), fog: +G.stage.scene.fogDensity.toFixed(4) };
    };
    /** How much of the picture still differs from its mean: what one can tell apart. */
    W.sees = () => {
      const c = document.querySelector('canvas'), q = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }), x = q.getContext('2d', { willReadFrequently: true });
      G.stage.renderer.engine.scenes[0].render();
      x.drawImage(c, 0, 0, 64, 36);
      const p = x.getImageData(0, 4, 64, 24).data, l = [];
      for (let k = 0; k < p.length; k += 4) l.push(p[k] * 0.3 + p[k + 1] * 0.59 + p[k + 2] * 0.11);
      const m = l.reduce((a, b) => a + b, 0) / l.length;
      return +Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / l.length).toFixed(1);
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    const step = M.step.bind(M);
    M.step = (dt) => (G.me.alive && (G.me.hp = 1000), step(dt));
    return { desk: jet.controls[0].at, lane: jet.lane, secs: jet.secs, first: front.first, wind: front.secs, every: front.every, low: front.low };
  });
  const look = () => ask(() => window.__w.look()), sees = () => ask(() => window.__w.sees()), until = (t) => ask((t) => window.__w.until(t), t), put = (p, yaw = 0) => ask(([p, y]) => window.__t.put(p, y), [p, yaw]);
  const clear = () => ask(() => { window.__w.heard.length = 0; window.__said.length = 0; });
  // ---- the engine
  await put({ x: 0, y: 0.1, z: d.desk.z + 0.9 }, Math.PI);
  await run(0.4);
  const a = await look();
  await shot('desk');
  say('at the desk one reads what it does', touch ? /Engine/.test(a.prompt) : /start the engine/i.test(a.prompt), { prompt: a.prompt });
  await clear();
  const h = await hold(2.3, () => window.__w.look());
  await run(0.4);
  const b = await look();
  say('held, it warns: a horn, and everybody is told', h.work.length > 3 && b.engine === 'warn' && b.heard.includes('jet_lever') && b.heard.includes('jet_horn') && /Engine starting/.test(b.said), b);
  const on = b.t;
  // in the lane before it, a little beside its middle
  await put({ x: 1.2, y: 0.1, z: 6 }, 0);
  await run(3, false);
  await shot('warn');
  const c = await look();
  say('whoever stands before it is told to get out', /Get out of the lane/.test(c.said) && Math.abs(c.me[2] - 6) < 0.3, c);
  await until(on + d.secs.warn + d.secs.light + 0.4);
  await put({ x: 1.2, y: 0.1, z: 8 }, 0);
  await run(1.2);
  const e = await look();
  await shot('thrust');
  say('at full thrust it blows one along the lane, and one hears it', e.engine === 'thrust' && e.me[2] < 5 && Math.abs(e.me[0] - 1.2) < 1.2 && e.heard.includes('jet_light'), e);
  await put({ x: 8.6, y: 0.1, z: 8 }, -1.4);
  await run(1);
  const g = await look();
  await shot('beside');
  say('beside the lane one stands still, and its fan turns', Math.abs(g.me[2] - 8) < 0.1 && g.fan !== e.fan && g.engine === 'thrust', g);
  await until(on + d.secs.warn + d.secs.light + 7);
  const f = await look(), hatch = f.drifts.find((o) => o.turn === 2);
  say('it blows the sand off the hatch, and one is told', hatch.y < -d.low * 0.8 + 0.1 && hatch.off < 0.05 && /hatch is free/i.test(f.said) && f.heard.includes('sand_blown'), { hatch, said: f.said });
  // ---- the front
  await put({ x: -14, y: 0.1, z: 14 }, Math.PI / 2 + 0.5);
  await until(d.first - 3);
  const calm = await sees(), before = await look();
  await shot('calm');
  await clear();
  await until(d.first + 14);
  const s = await look();
  await shot('seen');
  say('dust stands on the horizon, and one is told how long it takes', s.front === 'seen' && /Dust front from the east/.test(s.said) && /55 seconds/.test(s.said), s);
  await until(d.first + d.wind.seen + d.wind.rise - 6);
  await shot('close');
  await until(d.first + d.wind.seen + d.wind.rise + 4);
  await put({ x: -14, y: 0.1, z: 14 }, Math.PI / 2 + 0.5);
  await run(0.3);
  const i = await look(), blind = await sees();
  await shot('inside');
  say('in it one hardly sees anything any more', i.front === 'in' && blind < calm * 0.45 && /In the dust/.test(i.said), { calm, blind, said: i.said });
  await put({ x: -29.5, y: 0.5, z: 14 }, Math.PI);
  await run(2);
  const roof = await look();
  await shot('roof');
  say('under a roof one sees farther', roof.fog < i.fog * 0.75, { out: i.fog, roof: roof.fog });
  await until(d.first + d.wind.seen + d.wind.rise + d.wind.inside + d.wind.leave + 2);
  await put({ x: -14, y: 0.1, z: 14 }, Math.PI / 2 + 0.5);
  await run(1);
  const j = await look(), again = await sees();
  await shot('after');
  const turned = [0, 1].map((t) => [before, j].map((l) => l.drifts.find((o) => o.turn === t).y));
  say('it passes, and one sees as before', j.front === 'calm' && again > calm * 0.85 && /dust passes/i.test(j.said), { calm, again, said: j.said });
  say('sand has moved: the open way is shut, the shut one is open', turned[0][0] - turned[0][1] > d.low * 0.9 && turned[1][1] - turned[1][0] > d.low * 0.9 && j.drifts.every((o) => o.off < 0.05), turned);
  say('and the hatch is buried again', j.drifts.find((o) => o.turn === 2).y > hatch.y + d.low * 0.9, j.drifts);
});
