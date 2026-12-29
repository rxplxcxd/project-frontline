/**
 * The storm on Blackwater, in the built game: the ballast desk, the warning, the wave that takes hold of whoever stands in the open, the list
 * and the water in the hold, what breaks loose, and the wave after it on the side the pumps have chosen.
 *
 *   npm run build && node tests/browser/storm.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('storm', { map: 'blackwater', operation: 'low_tide' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, W = (window.__w = { mc: S.machines, heard: [] }), i = S.machines.storm, d = S.machines.defs[i], A = window.__frontline.audio;
    Object.assign(W, { i, d });
    W.look = () => ({ prompt: text('.ctx-prompt.on'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-3).join(' | '), touch: text('.touch .tbtn[data-id="interact"]'), lean: +G.stage.atmosphere.lean.toFixed(3) });
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    W.seen = (n) => G.stage.scene.meshes.some((m) => m.name === n && m.isEnabled() && m.isVisible);
    if (A) { const play = A.play3d.bind(A); A.play3d = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    G.me.protectUntil = 0;
    return { first: d.first, every: d.every, warn: d.warn, speed: d.speed, from: d.from };
  });
  const look = () => ask(() => window.__w.look()), at = (p, yaw = 0) => ask(([p, y]) => { window.__t.put(p, y); window.__t.G.me.hp = 100; }, [p, yaw]), until = (t) => ask((t) => window.__w.until(t), t);
  // ---- the desk
  await at({ x: -64.95, y: 0.02, z: -3.2 }, Math.PI / 2);
  await run(0.4);
  const a = await look();
  say('at the ballast desk one is told which side the pumps would flood', touch ? /Pumps/.test(a.touch) : /Hold to start the pumps: the next wave floods the (port|starboard) side/.test(a.prompt), a);
  await shot('desk');
  const b = await hold(3, () => window.__w.look());
  say('holding it shows how far one is', b.work.length > 3, b);
  const c = await look();
  say('then the pumps run, and once is enough until the next wave', /Pumps running/.test(c.said) && !/Hold to/.test(c.prompt), c);
  const side = /port side/.test(c.said) ? 1 : -1;
  // ---- the warning
  await at({ x: 34, y: 0.02, z: 11 * side }, Math.PI / 2);
  await until(d.first - d.warn + 2.5);
  const e = await ask(() => ({ ...window.__w.look(), heard: [...new Set(window.__w.heard)] }));
  say('it is announced, and the bell rings', /Wave coming/.test(e.said) && e.heard.includes('bell'), e);
  await until(d.first - 2);
  const f = await look();
  say('whoever stands in the open is told so', /in the open/.test(f.said), f);
  await shot('coming');
  // ---- the wave
  const from = await ask(() => ({ ...window.__t.G.me.move.pos }));
  await until(d.first + (d.from - 34) / d.speed - 0.25);
  const g = await ask(() => ({ wash: window.__w.seen('wash'), rush: !!window.__t.G.works.storm.rush.v, heard: window.__w.heard.includes('break') }));
  say('it breaks over the bow, is seen and heard', g.wash && g.rush && g.heard, g);
  await shot('front');
  await run(0.45);
  const k = await ask(() => ({ grip: window.__t.G.works.storm.grip }));
  await shot('in');
  await run(4);
  const h = await ask(() => ({ ...window.__t.G.me.move.pos, hp: window.__t.G.me.hp, alive: window.__t.G.me.alive }));
  say('it takes hold of one and sweeps one to the low side, unhurt', k.grip > 0.3 && (h.z - from.z) * side > 1.2 && Math.abs(h.x - from.x) < 0.2 && h.alive && h.hp === 100, { k, from, h, side });
  // ---- what broke loose is where it is shown
  await run(3);
  const m = await ask(() => window.__w.mc.defs.map((o, i) => [o, i]).filter(([o]) => o.what === 'cargo').map(([o, i]) => { const v = window.__w.mc.of[i][0]; return { id: o.id, went: +Math.hypot(v.at.x - o.stops[0].at.x, v.at.z - o.stops[0].at.z).toFixed(2), off: +Math.hypot(v.at.x - v.show.x, v.at.z - v.show.z).toFixed(3) }; }));
  say('the loose cargo has slid, and is where one sees it', m.length === 4 && m.every((x) => x.went > 1.5 && x.off < 0.01), m);
  // ---- the list and the hold
  await until(d.first + 16);
  const l = await look();
  say('the ship lies over to the side of the water', l.lean * side > 0.06, l);
  await shot('list');
  // ---- aiming and seasickness: the sea leans, the eyes do not
  const aim = await ask(() => {
    const G = window.__t.G, c = G.stage.renderer.camera, m = c.getWorldMatrix().m, cp = Math.cos(G.pitch), v = { x: Math.sin(G.yaw) * cp, y: Math.sin(G.pitch), z: Math.cos(G.yaw) * cp };
    const len = Math.hypot(m[8], m[9], m[10]);
    return { roll: Math.abs(m[1]), off: (Math.acos(Math.min(1, (m[8] * v.x + m[9] * v.y + m[10] * v.z) / len)) * 180) / Math.PI, sea: G.stage.atmosphere.horizon.rotation.x };
  });
  say('one looks exactly where one aims while the ship lies over', aim.roll < 0.002 && aim.off < 0.25 && Math.abs(aim.sea) > 0.06, aim);
  const calm = await ask(async () => {
    const G = window.__t.G, P = G.motion.prefs, was = P.moveSway, air = G.stage.atmosphere;
    P.moveSway = 0;
    return { was, air: !!air };
  });
  await run(0.1);
  const low = await ask((was) => { const G = window.__t.G, x = G.stage.atmosphere.horizon.rotation.x; G.motion.prefs.moveSway = was; return x; }, calm.was);
  say('with a steady picture chosen the sea rolls a third as much', Math.abs(low / aim.sea - 0.3) < 0.04, { low, sea: aim.sea });
  const pace = async (z) => {
    await at({ x: 24, y: -5.98, z }, -Math.PI / 2);
    await ask(() => window.__t.key('keydown', 'KeyW'));
    await run(0.6, false);
    const x = await ask(() => window.__t.G.me.move.pos.x);
    await run(0.6);
    const r = await ask((x) => ({ v: (x - window.__t.G.me.move.pos.x) / 0.6, wet: window.__w.mc.wet(window.__t.G.me.move.pos), step: window.__t.G.wetAt(window.__t.G.me), pool: window.__w.seen('pool') }), x);
    await ask(() => window.__t.key('keyup', 'KeyW'));
    return r;
  };
  const wade = await pace(9.7 * side);
  await shot('hold-pool');
  const dry = await pace(0);
  say('in the hold one wades on that side, slower and splashing', wade.wet > 0.3 && wade.step === 1 && wade.pool && wade.v < dry.v * 0.75 && dry.wet === 0 && dry.step < 1, { wade, dry });
  // ---- the next one, from below: nothing reaches one there
  await at({ x: 20, y: -5.98, z: 0 });
  await until(d.first + d.every - 1);
  const p0 = await ask(() => ({ ...window.__t.G.me.move.pos }));
  await run(6);
  const p = await ask(() => ({ ...window.__t.G.me.move.pos, ...window.__w.look(), pos: { ...window.__t.G.me.move.pos } }));
  say('below deck the next wave moves nobody, and it throws the ship to the other side', Math.hypot(p.pos.x - p0.x, p.pos.z - p0.z) < 0.02, p);
  await run(10);
  const q = await look();
  say('the other side is the low one now', q.lean * side < -0.06, q);
});
