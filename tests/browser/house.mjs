/**
 * The casino's lockdown in the built game: suspicion with shutters half down, the lockdown with its red light and the vault that opens, the
 * piano that breaks off and begins again, all clear, and the desk of the security office.
 *
 *   npm run build && node tests/browser/house.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('house', { map: 'high_stakes', mode: 'tdm' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, i = mc.defs.findIndex((q) => q.kind === 'house'), W = (window.__w = { mc, i, d: mc.defs[i], heard: [] }), A = window.__frontline.audio;
    W.look = () => ({ prompt: text('.ctx-prompt.on'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-3).join(' | '), touch: text('.touch .tbtn[data-id="interact"]') });
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    // what is drawn of the shutters: slats in the picture, and how high the lowest bar hangs
    W.slats = () => G.stage.scene.transformNodes.filter((n) => n.name === 'prop_slat' && n.isEnabled()).length;
    W.bars = () => G.stage.scene.transformNodes.filter((n) => n.name === 'prop_slatfoot' && n.isEnabled()).map((n) => +n.position.y.toFixed(2)).sort();
    W.vault = () => { const n = G.stage.scene.transformNodes.find((q) => q.name === 'vault_hub'); return n && { z: +n.position.z.toFixed(2), turned: +n.rotation.x.toFixed(2) }; };
    W.bright = () => { const c = document.querySelector('canvas#game, canvas'), k = document.createElement('canvas'); k.width = 64; k.height = 36; G.stage.scene.render(); const x = k.getContext('2d'); x.drawImage(c, 0, 0, 64, 36); const p = x.getImageData(0, 0, 64, 36).data; let r = 0, g = 0, b = 0; for (let q = 0; q < p.length; q += 4) (r += p[q]), (g += p[q + 1]), (b += p[q + 2]); const n = p.length / 4; return { r: r / n, g: g / n, b: b / n }; };
    if (A) for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    W.band = () => { const h = G.works?.house; return h ? h.band.some((q) => q.v) : null; };
    const { open, suspect, lock, clear, rest } = W.d;
    G.me.protectUntil = 0;
    return { t: mc.state[i].t, open, suspect, lock, clear, rest };
  });
  const look = () => ask(() => window.__w.look()), until = (t) => ask((t) => window.__w.until(t), t), bright = () => ask(() => window.__w.bright());
  const at = (p, yaw = 0, pitch = 0) => ask(([p, y, q]) => { window.__t.put(p, y); window.__t.G.pitch = q; window.__t.G.me.hp = 100; }, [p, yaw, pitch]);
  const seen = () => ask(() => ({ slats: window.__w.slats(), bars: window.__w.bars(), vault: window.__w.vault(), blips: window.__t.G.works?.blips?.().length ?? null, band: window.__w.band() }));
  const offers = (a, re) => (touch ? re.test(a.touch + a.prompt) : re.test(a.prompt));
  const HALL = { x: 1.4, y: 0.02, z: 14.6 };
  // ---- open
  await at(HALL, 3.3, -0.06);
  await until(d.t + 6);
  // (its recording is fetched when the match begins)
  for (let n = 0; n < 40 && (await seen()).band === false; n++) await run(0.5);
  const gold = await bright(), open = await seen();
  await shot('open');
  say('open: no slat in the way, the piano plays', open.slats === 0 && open.bars.every((y) => y > 2.5) && open.band !== false, open);
  // ---- suspicion
  await until(d.t + d.open + 5);
  const half = await seen(), a = await look();
  await at({ x: -12, y: 0.02, z: 13 }, -1.4, 0);
  await run(0.3);
  await shot('half');
  say('suspicion: every shutter hangs half down, and everybody is told', half.slats > 20 && half.bars.every((y) => y > 1.3 && y < 1.5) && /Security alert/.test(a.said), { half, a });
  await until(d.t + d.open + d.suspect - 4);
  say('five seconds before, it is said again', /Lockdown in 5/.test((await look()).said), await look());
  // ---- lockdown
  await at(HALL, 3.3, -0.06);
  await until(d.t + d.open + d.suspect + 4);
  const red = await bright(), shut = await seen(), b = await look(), heard = await ask(() => [...new Set(window.__w.heard)]);
  await shot('lockdown');
  say('lockdown: shutters on the floor, the hall turns red', shut.slats > half.slats && shut.bars.every((y) => y < 0.05) && red.r / red.g > (gold.r / gold.g) * 1.25 && /Lockdown/.test(b.said), { shut, gold, red, b });
  say('the piano breaks off, bells ring, steel strikes the floor', shut.band === false && ['alarm', 'slam', 'unbolt'].every((k) => heard.includes(k)), { band: shut.band, heard });
  say('the round door has rolled away from the vault', !!shut.vault && Math.abs(shut.vault.z - open.vault.z) > 2.5 && Math.abs(shut.vault.turned) > 1.5, shut.vault);
  await at({ x: -3.6, y: -4.18, z: -16.4 }, 1.57, 0);
  await run(0.3);
  await shot('vault');
  await at({ x: -12, y: 0.02, z: 13 }, -1.4, 0);
  await run(0.3);
  await shot('shut');
  // ---- all clear
  await until(d.t + d.open + d.suspect + d.lock + d.clear - 1);
  const back = await seen(), c = await look();
  await at(HALL, 3.3, -0.06);
  await until(d.t + d.open + d.suspect + d.lock + d.clear + 6);
  const again = await bright(), free = await seen();
  say('all clear: they rise, the vault closes, the light and the piano come back', /All clear/.test(c.said) && free.slats === 0 && Math.abs(free.vault.z - open.vault.z) < 0.05 && Math.abs(again.g - gold.g) < 6 && free.band !== false, { back, free, gold, again });
  // ---- the desk
  await at({ x: 0, y: 4.22, z: -11.9 }, 0, 0.3);
  await run(0.4);
  const e = await look();
  await shot('desk');
  say('at the desk one is told what the hand does', offers(e, /Lock down|lock the house down/i), e);
  await hold(2.3, () => window.__w.look());
  await run(3.2);
  const f = await look(), g = await seen();
  say('a hand on it locks the house down at once', /Lockdown/.test(f.said) && g.bars.every((y) => y < 0.05), { f, g });
  await until((await ask(() => window.__t.M.time)) + 1);
  const h = await look();
  say('then the desk rests', offers(h, /locked down/i), h);
  // ---- what one can use
  const use = async (id, p, yaw, pitch, secs) => {
    await at(p, yaw, pitch);
    await run(0.4);
    const o = await look();
    await hold(secs + 0.3, () => window.__w.look());
    return o;
  };
  const state = (id) => ask((id) => { const { mc } = window.__w, i = mc.defs.findIndex((d) => d.id === id); return { a: mc.state[i].a, y: mc.of[i][0]?.at.y ?? null }; }, id);
  const j = await use('jackpot2', { x: 8.9, y: 0.02, z: 9.4 }, 0, 0.1, 1.5);
  await run(0.5);
  await shot('jackpot');
  say('a marked slot machine pays out, loudly', offers(j, /pay out|jackpot/i) && (await state('jackpot2')).a === 1 && (await ask(() => window.__w.heard)).includes('payout'), { j, s: await state('jackpot2') });
  const w = await use('chandelier', { x: -14.6, y: 4.82, z: 3.6 }, -Math.PI / 2, 0.1, 1.5);
  await run(4.5);
  await shot('chandelier');
  const y = (await state('chandelier')).y;
  say('the winch lets the chandelier down', offers(w, /chandelier/i) && y < -4 && y > -4.6, { w, y });
  // ---- the small map shows the floor one is on
  const plan = async (y) => { await at({ x: y < -1 ? -7 : -13, y, z: y < -1 ? -17 : 6 }); await run(0.3); return ask(() => window.__t.G.hud.minimap.img.floor); };
  const floors = [await plan(-4.78), await plan(0.02), await plan(4.82)];
  say('the small map shows the floor one is on', floors.join() === '-4.8,0,4.8', floors);
});
