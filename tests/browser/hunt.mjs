/**
 * Prop Hunt in the built game: from behind one is a thing, becomes what one looks at, leaves a copy, whistles; standing it is drawn by the same
 * means as the furniture round it. On the other side: the dark, a shot that costs, a thing that is found.
 *
 *   npm run build && node tests/browser/hunt.mjs [--shots] [--touch|--pad] [--map=dead_freight]
 */
import { ingame, arg } from './ingame.mjs';

const pad = process.argv.includes('--pad'), map = arg('map') ?? 'dead_freight', BTN = { fire: 7, reload: 2, melee: 11 };
await ingame('hunt', { map, mode: 'ph', bots: 5, still: false }, async ({ run, ask, shot, tap, touch, say, page }) => {
  await ask(() => {
    const { G, M } = window.__t, W = (window.__w = { heard: [], ev: [] }), A = window.__frontline.audio, K = M.hunt;
    for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    // everybody else stays where they are, so that the test looks at one thing at a time
    const step = M.step.bind(M), on = G.onEvent.bind(G);
    G.onEvent = (e) => { if (['hunt', 'shape', 'whistle', 'found', 'innocent', 'trick'].includes(e.t)) W.ev.push(e.t + (e.t === 'trick' ? `:${e.k}` : '')); return on(e); };
    M.step = (dt) => { for (const p of M.players.values()) if (p.id !== G.me.id && !W.free) { p.hp = Math.max(p.hp, W.hp ?? 1e6); } G.me.alive && !W.mortal && (G.me.hp = 100); if (W.fix) Object.assign(W.fix.p.move.pos, W.fix.at); return step(dt); };
    W.side = (hide) => { K.state.n = hide ? G.me.team : 1 - G.me.team; K.begin(); };
    W.hunt = () => { K.state.until = M.time; };
    W.see = () => {
      const s = K.shape(G.me.id), t = G.hunt.things.get(G.me.id), c = G.stage.renderer.camera.position, p = G.me.move.pos, rig = G.rigs.get(G.me.id);
      return { hiding: G.hunt.hiding, phase: K.state.phase, n: K.state.n, as: s?.as, id: s && K.things[s.as].id, set: s?.set, swaps: s?.swaps, tricks: s?.tricks, guest: !!t?.guest, shown: !!t?.guest?.shown, node: !!t?.node, far: Math.hypot(c.x - p.x, c.z - p.z),
        body: !!rig?.root?.isEnabled?.() && !!rig?.visible, dark: getComputedStyle(document.querySelector('.hunt-dark')).display, xh: getComputedStyle(document.querySelector('.hud .xh')).display, strip: [...document.querySelectorAll('.hs-t > span:not(.key, .glyph)')].map((e) => e.textContent), own: document.querySelector('.hs-own b')?.textContent ?? '',
        decoys: K.state.decoys.length, heard: W.heard.splice(0).filter((k) => k.startsWith('prop_')), ev: W.ev.splice(0), hp: Math.round(G.me.hp), at: [p.x, p.z], left: K.state.left, dark0: document.querySelector('.hunt-dark b')?.textContent };
    };
  });
  const see = () => ask(() => window.__w.see());
  const KEY = { reload: 'KeyR', melee: 'KeyV', throw: 'KeyG', plate: 'KeyB', heal: 'KeyH' }, IDS = { throw: 'nade', plate: 'plate', heal: 'heal' };
  const push = async (act) => {
    if (touch) return tap(IDS[act] ?? act);
    if (pad && act in BTN) { await ask((b) => { window.__pad.connected = true; window.__pad.buttons[b] = { pressed: true, value: 1 }; }, BTN[act]); await run(0.1); await ask((b) => (window.__pad.buttons[b] = { pressed: false, value: 0 }), BTN[act]); return run(0.1); }
    if (act === 'fire') { await page.dispatchEvent('canvas', 'mousedown', { button: 0 }); await run(0.1); await page.dispatchEvent('canvas', 'mouseup', { button: 0 }); return run(0.1); }
    const code = await ask((a) => window.__t.G.input.binds?.kbm?.[a]?.[0] ?? window.__t.G.input.prompts.binds[a][0], act).catch(() => KEY[act]);
    await ask((c) => window.__t.key('keydown', c), code); await run(0.1); await ask((c) => window.__t.key('keyup', c), code); await run(0.1);
  };

  // ---------------------------------------------------------------- one hides
  await ask(() => window.__w.side(true));
  await run(1.6);
  let a = await see();
  say('whoever hides is a thing, seen from behind, without a body', a.hiding && a.far > 1.2 && a.node + a.guest > 0 && !a.body, a);
  say('no crosshair, and the display says what one is and what the buttons do', a.xh === 'none' && a.own.length > 2 && (touch || a.strip.length === 7), a);
  // to a place in the open with something beside it
  const near = await ask(() => {
    const { G, M, put } = window.__t, K = M.hunt, s = K.shape(G.me.id), all = K.places();
    for (const q of all) for (let i = 0; i < 8; i++) {
      const x = q.at.x + Math.sin((i * Math.PI) / 4) * 1.9, z = q.at.z + Math.cos((i * Math.PI) / 4) * 1.9;
      if (q.as === s.as || M.world.overlaps(x - 0.6, q.at.y + 0.1, z - 0.6, x + 0.6, q.at.y + 1.8, z + 0.6)) continue;
      const back = (r) => M.world.overlaps(x + ((x - q.at.x) / 1.9) * r - 0.3, q.at.y + 0.5, z + ((z - q.at.z) / 1.9) * r - 0.3, x + ((x - q.at.x) / 1.9) * r + 0.3, q.at.y + 1.8, z + ((z - q.at.z) / 1.9) * r + 0.3);
      if (K.things[q.as].max.x > 0.6) continue;
      if (back(1) || back(2) || back(3)) continue;
      put({ x, y: q.at.y + 0.05, z }, Math.atan2(q.at.x - x, q.at.z - z)); G.pitch = 0.25;
      Object.assign(G.me, { yaw: Math.atan2(q.at.x - x, q.at.z - z), pitch: -0.25 });
      if (K.offer(G.me) !== q.as) continue;
      return { as: q.as, id: K.things[q.as].id };
    }
    return null;
  });
  await run(1);
  await shot('1-beside');
  a = await see();
  await push('fire');
  await run(0.5);
  let b = await see();
  say('fire makes it what one looks at, and costs a change', b.as !== a.as && b.swaps === a.swaps - 1 && b.ev.includes('shape'), { near, was: a.id, now: b.id, swaps: b.swaps, ev: b.ev });
  say('it is heard', b.heard.includes('prop_turn'), b.heard);
  await run(1.2);
  b = await see();
  say('standing it is furniture like all other', b.set && b.guest && b.shown && !b.node, b);
  await shot('2-is-it');
  await push('reload');
  await run(0.4);
  a = await see();
  say('reload draws another shape', a.as !== b.as && a.swaps === b.swaps - 1, a);
  // ---- on its way
  const from = a.at;
  await ask((touch) => (touch ? void (window.__t.M.players.get(window.__t.G.me.id).move.vel.x = 0) : window.__t.key('keydown', 'KeyW')), touch);
  if (touch) await ask(() => { const G = window.__t.G, poll = G.input.poll.bind(G.input); window.__w.fwd = 1; G.input.poll = () => { const r = poll(); if (window.__w.fwd) r.fwd = 1; return r; }; });
  await run(0.5);
  await shot('3-moves');
  a = await see();
  say('on its way it is a model that moves, and bumps are heard', a.node && Math.hypot(a.at[0] - from[0], a.at[1] - from[1]) > 0.4, a);
  await run(0.7);
  if (!touch) await ask(() => window.__t.key('keyup', 'KeyW')); else await ask(() => (window.__w.fwd = 0));
  await run(1.5);
  a = await see();
  say('it comes to rest again', a.set && a.guest && a.heard.some((k) => /prop_(hop|roll|slide|shuffle)/.test(k)), a);
  // ---- the hunt is on
  await ask(() => window.__w.hunt());
  await run(0.5);
  await push('melee');
  await run(0.2);
  a = await see();
  say('one whistles when one wants to', a.phase === 'hunt' && a.ev.includes('whistle') && a.heard.includes('prop_whistle'), a);
  await push('throw');
  await run(0.5);
  a = await see();
  say('a copy stands where one was', a.decoys === 1 && a.tricks === 1, a);
  await push('plate');
  await run(1);
  a = await see();
  say('and smoke', a.tricks === 0 && a.ev.includes('trick:smoke'), a);
  await shot('4-smoke');

  // ---------------------------------------------------------------- one hunts
  await ask(() => window.__w.side(false));
  await run(1);
  a = await see();
  say('while they hide one sees nothing but the time', !a.hiding && a.dark === 'flex' && +a.dark0 > 5, a);
  await shot('5-dark');
  await ask(() => window.__w.hunt());
  await run(1);
  a = await see();
  say('then the hunt is on, weapon in hand', a.phase === 'hunt' && a.dark === 'none' && a.xh !== 'none', a);
  const aim = (what) => ask((what) => {
    const { G, M, put } = window.__t, K = M.hunt, th = K.state.shapes.map((s) => M.players.get(s.id)).filter((p) => p.alive);
    window.__w.fix = null;
    let q;
    if (what === 'thing') { const p = K.places().find((x) => { for (let i = 0; i < 8; i++) { const X = x.at.x + Math.sin((i * Math.PI) / 4) * 3, Z = x.at.z + Math.cos((i * Math.PI) / 4) * 3, h = 0.3; if (!M.world.overlaps(X - 0.5, x.at.y + 0.1, Z - 0.5, X + 0.5, x.at.y + 1.8, Z + 0.5) && M.world.raycast({ x: X, y: x.at.y + 1.65, z: Z }, { x: -Math.sin((i * Math.PI) / 4) * 3 / Math.hypot(3, 1.65 - h), y: (h - 1.65) / Math.hypot(3, 1.65 - h), z: -Math.cos((i * Math.PI) / 4) * 3 / Math.hypot(3, 1.65 - h) }, 3.2)?.t > Math.hypot(3, 1.65 - h) - Math.min(K.things[x.as].max.x, K.things[x.as].max.z) * 1.12 - 0.05) { q = { X, Z, i }; return true; } } return false; });
      put({ x: q.X, y: p.at.y + 0.03, z: q.Z }, Math.atan2(p.at.x - q.X, p.at.z - q.Z)); G.pitch = Math.atan2(1.65 - 0.3, 3); return K.things[p.as].id; }
    const p = th[0], s = K.shape(p.id), h = K.things[s.as].max.y / 2; window.__w.fix = { p, at: { ...p.move.pos } }; p.hp = 1;
    for (let i = 0; i < 16; i++) { const X = p.move.pos.x + Math.sin((i * Math.PI) / 8) * 3, Z = p.move.pos.z + Math.cos((i * Math.PI) / 8) * 3; if (!M.world.overlaps(X - 0.45, p.move.pos.y + 0.1, Z - 0.45, X + 0.45, p.move.pos.y + 1.8, Z + 0.45) && M.los({ x: X, y: p.move.pos.y + 1.65, z: Z }, { x: p.move.pos.x, y: p.move.pos.y + h, z: p.move.pos.z })) { put({ x: X, y: p.move.pos.y + 0.03, z: Z }, Math.atan2(p.move.pos.x - X, p.move.pos.z - Z)); G.pitch = Math.atan2(1.65 - h, 3); return p.name + ' ' + K.things[s.as].id; } }
    return null;
  }, what);
  await ask(() => (window.__w.mortal = true));
  let what = await aim('thing');
  await run(0.8);
  await ask(() => (window.__t.G.me.hp = 100));
  await shot('6-only-a-thing');
  await see();
  await push('fire');
  await run(0.4);
  a = await see();
  say('a shot at a mere thing costs health', a.ev.includes('innocent') && a.hp < 100, { what, ...a });
  await ask(() => { const M = window.__t.M; for (const p of M.players.values()) if (p.id !== window.__t.G.me.id) { p.bot && (p.bot = p.bot); p.move.vel.x = p.move.vel.z = 0; } window.__w.hp = 1; });
  for (let i = 0; i < 6; i++) {
    what = await aim('one');
    await run(0.15);
    if (i === 0) await shot('7-one-of-them');
    await push('fire');
    await run(0.25);
    b = await see();
    if (b.ev.includes('found')) break;
  }
  say('a thing that is none is found', b.ev.includes('found') && b.heard.includes('prop_found'), { what, ...b });
  await shot('8-found');
  await push('plate');
  await run(0.6);
  a = await see();
  say('one can listen for what moves', a.ev.includes('trick:listen'), a);
  await shot('9-listen');
});
