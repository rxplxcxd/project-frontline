/**
 * The revolving stage (Final Cut), in the built game: it is called for at the desk, a bell warns, it turns a quarter with whoever stands
 * on it, they go on looking at what they were looking at, sights and hits agree while it turns, and the fog machine fills the hall.
 *
 *   npm run build && node tests/browser/stage.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('stage', { map: 'final_cut' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, i = mc.defs.findIndex((d) => d.kind === 'stage'), def = mc.defs[i], W = (window.__w = { heard: [] }), A = window.__frontline.audio;
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    W.look = () => {
      const st = mc.stage(M.time), v = G.me, mv = mc.of[i][1], b = G.stage.renderer.camera, mesh = G.stage.scene?.getTransformNodeByName?.(mv.id);
      return { phase: st.at.phase, n: st.at.n, set: st.at.set, left: +st.at.left.toFixed(1), show: +mv.showAngle.toFixed(4), me: [+v.move.pos.x.toFixed(3), +v.move.pos.z.toFixed(3)], on: v.move.on, yaw: +G.yaw.toFixed(4), cam: b.globalPosition ? [+b.globalPosition.x.toFixed(2), +b.globalPosition.z.toFixed(2)] : null, alive: v.alive,
        prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-5).join(' | '), heard: [...new Set(W.heard)], node: mesh ? +mesh.rotation.y.toFixed(4) : null };
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    const step = M.step.bind(M);
    M.step = (dt) => (G.me.alive && (G.me.hp = 1000), step(dt));
    const v = mc.defs.findIndex((d) => d.kind === 'vent' && d.id === 'fog');
    return { first: def.first, bell: def.bell, turn: def.turn, names: def.names, at: def.at, r: def.r, desk: def.controls[0].at, vent: mc.defs[v].controls[0].at, ventYaw: mc.defs[v].controls[0].yaw ?? 0 };
  });
  const look = () => ask(() => window.__w.look()), until = (t) => ask((t) => window.__w.until(t), t), put = (p, yaw = 0) => ask(([p, y]) => window.__t.put(p, y), [p, yaw]), clear = () => ask(() => { window.__w.heard.length = 0; window.__said.length = 0; });
  // ---- the desk
  const side = d.desk.x > 0 ? 1 : -1;
  await put({ x: d.desk.x - side * 0.8, y: 0.02, z: d.desk.z }, side * Math.PI / 2);
  await run(0.4);
  // (a take that has only just begun is left alone)
  await until(24);
  const a = await look();
  await shot('desk');
  say('at the desk one reads what it does', touch ? /Next take/.test(a.prompt) : /call the next take/i.test(a.prompt), { prompt: a.prompt });
  const early = await ask(() => window.__t.M.time);
  if (early > d.first - 14) say('there is time to call it', false, { early });
  await clear();
  const h = await hold(2.3, () => window.__w.look());
  await run(0.3);
  const b = await look();
  say('called for, the bell rings before the stage turns', h.work.length > 3 && b.phase === 'bell' && b.heard.includes('studio_bell') && b.heard.includes('studio_lever') && /Quiet, please/.test(b.said), b);
  // ---- on the stage
  await put({ x: d.at.x + 9.5, y: d.at.y + 0.2, z: d.at.z }, 0.4);
  await clear();
  const go = (await ask(() => window.__t.M.time)) + b.left;
  await until(go - 0.4);
  const c = await look();
  say('one stands on it', c.on >= 0 && c.phase === 'bell' && Math.hypot(c.me[0] - d.at.x, c.me[1] - d.at.z) < d.r, c);
  await until(go + d.turn / 2);
  const e = await look();
  await shot('turning');
  const around = (p) => Math.atan2(p[0] - d.at.x, p[1] - d.at.z), near = (x) => Math.abs(x - Math.round(x / (2 * Math.PI)) * 2 * Math.PI);
  say('it turns and takes one along, and one keeps looking at the same thing', e.phase === 'turn' && near(around(e.me) - around(c.me) - (e.show - c.show)) < 0.03 && near(e.yaw - c.yaw - (e.show - c.show)) < 0.03 && Math.abs(e.show - c.show) > 0.5, { c, e });
  say('one hears it go', e.heard.includes('studio_go') && e.heard.includes('studio_creak') && /You go round/.test(e.said), { heard: e.heard, said: e.said });
  const map = await ask(() => { const G = window.__t.G; return G.works ? G.works.blips().filter((b) => b.kind === 'block').length : -1; });
  say('its walls are on the small map', map > 10, { map });
  await until(go + d.turn + 0.6);
  const f = await look();
  await shot('stands');
  say('it stands again after a quarter', f.phase === 'take' && Math.abs(near(f.show - c.show) - Math.PI / 2) < 0.002 && f.heard.includes('studio_lock') && f.heard.includes('studio_clap') && f.said.includes(d.names[f.set]), f);
  // ---- fog
  await put({ x: d.vent.x, y: 0.02, z: d.vent.z - 0.7 }, 0);
  for (const [dx, dz, yaw] of [[0, -0.8, 0], [0, 0.8, Math.PI], [-0.8, 0, Math.PI / 2], [0.8, 0, -Math.PI / 2]]) {
    await put({ x: d.vent.x + dx, y: 0.02, z: d.vent.z + dz }, yaw);
    await run(0.2);
    if (/fog/i.test((await look()).prompt)) break;
  }
  const g = await look();
  await clear();
  await hold(1.7, () => window.__w.look());
  await run(4);
  const i = await look();
  await shot('fog');
  const thick = await ask(() => { const mc = window.__t.S.machines, i = mc.defs.findIndex((d) => d.id === 'fog'); return mc.state[i].a; });
  say('the fog machine says what it does and runs', /fog/i.test(g.prompt) && thick > 0 && /fog/i.test(i.said), { prompt: g.prompt, said: i.said, thick });
});
