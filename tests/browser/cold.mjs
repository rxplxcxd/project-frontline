/**
 * The station that cannot be warm everywhere (Cold Storage), in the built game: a valve shuts one loop and opens another, the rooms on it
 * go cold (ice on the floor, frost on the panes, breath), the plugs of ice in the tunnel, the deep store that shuts and freezes, its
 * emergency lever, the drill, and the generator that stops it all.
 *
 *   npm run build && node tests/browser/cold.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('cold', { map: 'cold_storage' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, R = G.stage.mapRenderer, mc = S.machines, of = (k) => mc.defs.findIndex((d) => d.kind === k), W = (window.__w = { heard: [] }), A = window.__frontline.audio;
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    const puffs = G.stage.effects.breath.bind(G.stage.effects);
    W.puffs = 0;
    G.stage.effects.breath = (...a) => (W.puffs++, puffs(...a));
    const heat = mc.defs[of('thermal')], store = mc.defs[of('freeze')], gate = mc.defs.find((d) => d.kind === 'gate' && !d.at.y), drill = mc.defs[of('drill')], power = mc.defs[of('power')];
    W.look = () => {
      const f = mc.frozen(M.time), v = G.me;
      return { air: [0, 1, 2].map((l) => Math.round(mc.air(l))), store: Math.round(mc.air('store')), phase: f.phase, left: +f.left.toFixed(1), fog: +f.fog.toFixed(2), slippery: v.move.slippery, under: v.move.groundMat,
        plugs: mc.of[of('thermal')].map((p) => +p.show.y.toFixed(2)), wall: +mc.of[of('drill')][0].show.y.toFixed(2), gate: +mc.of[mc.defs.indexOf(gate)][0].show.x.toFixed(2), hp: Math.round(v.hp),
        rime: R.light?.rime ?? null, prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-4).join(' | '), heard: [...new Set(W.heard)] };
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    const step = M.step.bind(M);
    W.tough = true;
    M.step = (dt) => (G.me.alive && W.tough && (G.me.hp = 1000), step(dt));
    const at = (c) => mc.defs.indexOf(c);
    return { rest: heat.rest, cools: heat.cools, heats: heat.heats, plugs: heat.plugs.map((p) => p.at), valves: heat.controls.map((c) => c.at), first: store.first, warn: store.warn, shut: store.shut, vent: store.vent, after: store.after, gate: { ...gate.controls[0].at, axis: gate.axis, i: at(gate), door: gate.at }, drill: drill.controls[0].at, power: power.controls[0].at };
  });
  const look = () => ask(() => window.__w.look()), until = (t) => ask((t) => window.__w.until(t), t), put = (p, yaw = 0) => ask(([p, y]) => window.__t.put(p, y), [p, yaw]), time = () => ask(() => window.__t.M.time);
  // ---- the board: loop C is cold at the beginning
  const board = (l) => put({ x: d.valves[l].x, y: 0.02, z: d.valves[l].z - 0.75 }, 0);
  await board(1);
  await run(0.4);
  const a = await look();
  await shot('board');
  say('at the beginning the vehicle bay and the tunnel are cold, the rest is warm, and ice shuts the arms of the tunnel', a.air[2] < -10 && a.air[0] > 10 && a.air[1] > 10 && a.plugs.every((y) => y > -0.2), a);
  say('at the valve one reads what it does', touch ? /Shut B/.test(a.prompt) : /shut loop B .*loop C is heated/i.test(a.prompt), { prompt: a.prompt });
  const h = await hold(2.1, () => window.__w.look()), turned = await time();
  say('holding it shows how far one is', h.work.length > 3, { work: h.work });
  const b = await look();
  say('everybody is told which loop was shut, and hears the valve', /Loop B shut off/.test(b.said) && b.heard.includes('valve'), { said: b.said });
  await board(0);
  await run(0.4);
  const stuck = await look();
  say('the valves are stuck for a while afterwards', touch ? !/Shut A/.test(stuck.prompt) : /stuck/.test(stuck.prompt), { prompt: stuck.prompt });
  // ---- what goes cold and what thaws
  await until(turned + d.cools + 3);
  await put({ x: 0, y: 0.02, z: -10.6 }, Math.PI / 2);
  await ask(() => { window.__w.puffs = 0; });
  await run(5);
  const c = await look(), puffs = await ask(() => window.__w.puffs);
  await shot('ring_cold');
  say('the ring is cold now: ice underfoot, one sees one\'s breath', c.air[1] < -5 && c.slippery && c.under === 'ice' && puffs > 0, { ...c, puffs });
  say('the bay is warm and the ice in the tunnel has gone', c.air[2] > 5 && c.plugs.every((y) => y < -1) && c.heard.includes('ice_fall'), { air: c.air, plugs: c.plugs });
  // ---- the deep store
  const t0 = await time(), cyc = 170;
  let warnAt = d.first;
  while (warnAt < t0 + 2) warnAt += cyc;
  await until(warnAt + 1);
  await put({ x: 0, y: 0.02, z: 0 }, 0);
  await run(0.4);
  const e = await look();
  say('the store says so before it shuts', e.phase === 'warn' && /Deep store freezes/.test(e.said) && e.heard.includes('store_horn'), { phase: e.phase, said: e.said });
  await until(warnAt + d.warn + d.after + 3);
  const f = await look();
  await shot('store_frozen');
  say('then its doors are shut, there is fog, and it is far below zero', f.phase === 'shut' && f.fog > 0.8 && f.store < -30 && Math.abs(f.gate) < 0.05, { phase: f.phase, fog: f.fog, store: f.store, gate: f.gate });
  const harm = await ask(async () => { const W = window.__w, me = window.__t.G.me; W.tough = false; me.hp = 100; me.armor = 0; await window.__t.run(3); const hp = me.hp; W.tough = true; return hp; });
  say('it takes health from whoever stays in it', harm < 95 && harm > 50, { harm });
  const side = d.gate.axis === 'x' ? { x: d.gate.x, y: 0.02, z: d.gate.z - Math.sign(d.gate.z) * 0.75 } : { x: d.gate.x - Math.sign(d.gate.x) * 0.75, y: 0.02, z: d.gate.z };
  await put(side, d.gate.axis === 'x' ? (d.gate.z > 0 ? 0 : Math.PI) : d.gate.x > 0 ? Math.PI / 2 : -Math.PI / 2);
  await run(0.3);
  const g = await look();
  say('beside the door hangs a lever', touch ? /Lever/.test(g.prompt) : /Hold to open the pressure door/.test(g.prompt), { prompt: g.prompt });
  await hold(1.6, () => window.__w.look());
  await run(1.2);
  const o = await look();
  await shot('lever');
  say('it opens the door for a moment', Math.abs(o.gate) > 1 && o.heard.includes('gate_lever'), { gate: o.gate });
  await until(warnAt + d.warn + d.shut + d.vent + 3);
  const q = await look();
  say('then the store is open again and the fog is gone', q.phase === 'calm' && q.fog < 0.05 && Math.abs(q.gate) > 1, { phase: q.phase, fog: q.fog, gate: q.gate });
  // ---- the drill
  await put({ x: d.drill.x - 0.7, y: d.drill.y - 1.08, z: d.drill.z }, Math.PI / 2);
  await run(0.4);
  const i = await look();
  await shot('drill');
  say('the wall of ice in the tunnel can be drilled', touch ? /drill/i.test(i.prompt) : /Hold to drill/.test(i.prompt), { prompt: i.prompt });
  await hold(5.1, () => window.__w.look());
  await run(4);
  const j = await look();
  say('then it falls in and the way is open', j.wall < -1, { wall: j.wall });
  // ---- no generator, no pump
  await put({ x: d.power.x, y: 0.02, z: d.power.z - 0.8 }, 0);
  await run(0.4);
  await hold(3.1, () => window.__w.look());
  const p = await time();
  await until(p + d.cools + 2);
  const r = await look();
  await shot('dark');
  say('without the generator every loop goes cold', r.air.every((t) => t < 0), { air: r.air });
});
