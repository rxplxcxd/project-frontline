/**
 * Deepwater's machines in the built game: the flare and its light, the generator and the blackout, mist, the steam valve, the raft, and the
 * bridge with its warning and its fall.
 *
 *   npm run build && node tests/browser/rig.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('rig', { map: 'deepwater', operation: 'red_flare' }, async ({ page, run, ask, shot, hold, tap, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, mc = S.machines, W = (window.__w = { mc, heard: [] }), A = window.__frontline.audio;
    W.no = (id) => mc.defs.findIndex((d) => d.id === id);
    W.look = () => ({ prompt: text('.ctx-prompt.on'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-3).join(' | '), touch: text('.touch .tbtn[data-id="interact"]') });
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    W.seen = (n) => G.stage.scene.meshes.some((m) => m.name.startsWith(n) && m.isEnabled() && m.isVisible);
    // how bright the picture is: mean of what the camera sees now
    W.bright = (mid = false) => { const c = document.querySelector('canvas#game, canvas'), k = document.createElement('canvas'); k.width = 64; k.height = 36; G.stage.scene.render(); const x = k.getContext('2d'); x.drawImage(c, 0, 0, 64, 36); const p = (mid ? x.getImageData(24, 12, 16, 12) : x.getImageData(0, 0, 64, 36)).data; let r = 0, g = 0, b = 0; for (let i = 0; i < p.length; i += 4) (r += p[i]), (g += p[i + 1]), (b += p[i + 2]); const n = p.length / 4; return { r: +(r / n).toFixed(1), g: +(g / n).toFixed(1), b: +(b / n).toFixed(1) }; };
    if (A) { const play = A.play3d.bind(A); A.play3d = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    G.me.protectUntil = 0;
    const f = mc.defs[W.no('flare')];
    let t0 = M.time; while (!(mc.flare(t0)?.since >= 0)) t0 += 0.05;
    return { launch: t0, first: f.first };
  });
  const look = () => ask(() => window.__w.look()), at = (p, yaw = 0, pitch = 0) => ask(([p, y, q]) => { window.__t.put(p, y); window.__t.G.pitch = q; window.__t.G.me.hp = 100; }, [p, yaw, pitch]), until = (t) => ask((t) => window.__w.until(t), t);
  const now = () => ask(() => window.__t.M.time), bright = (mid = false) => ask((m) => window.__w.bright(m), mid), offers = (a, re) => (touch ? re.test(a.touch + a.prompt) : re.test(a.prompt));
  const press = async () => {
    if (touch) return tap('lamp');
    await ask(() => window.__t.key('keydown', 'KeyL'));
    await run(0.1);
    await ask(() => window.__t.key('keyup', 'KeyL'));
  };
  // ---- a flare
  await at({ x: -41, y: 4.82, z: 4 }, Math.PI / 2, 0.02);
  await until(d.launch - 6);
  const a = await look(), dark = await bright();
  await shot('before');
  say('two tones and a line announce a flare', /Flare going up/.test(a.said) && (await ask(() => window.__w.heard.includes('tone'))), a);
  await until(d.launch + 3);
  await shot('climb');
  await until(d.launch + 10);
  const lit = await bright(), f = await ask(() => { const s = window.__t.G.stage, r = s.mapRenderer.rig.flare, m = s.atmosphere.moon; return { k: r.k, same: m.direction.x === r.dir.x && m.direction.y === r.dir.y, red: m.diffuse.r > m.diffuse.b * 5, heard: [...new Set(window.__w.heard)] }; });
  await shot('flare');
  say('under it the deck is lit red, from where it hangs', lit.r > dark.r * 1.5 && lit.r - dark.r > (lit.b - dark.b) * 2 && f.same && f.red && f.heard.includes('launch') && f.heard.includes('catch'), { dark, lit, f });
  await at({ x: -41, y: 4.82, z: 4 }, Math.PI / 2, -0.75);
  await run(0.3);
  await shot('up');
  await at({ x: -41, y: 4.82, z: 4 }, Math.PI / 2, 0.02);
  await until(d.launch + 41);
  const out = await bright();
  say('then it is dark again', Math.abs(out.r - dark.r) < 4, { dark, out });
  // ---- the generator
  await at({ x: 32.1, y: -4.78, z: 0 }, Math.PI / 2);
  await run(0.4);
  const g = await look(), hall = await bright();
  await shot('generator');
  say('at the generator one is told what the hand does', offers(g, /Shut down|shut the generator down/), g);
  await hold(3.2, () => window.__w.look());
  await run(0.4);
  const h = await look(), black = await bright(), s = await ask(() => ({ lamps: window.__t.M.machines.lamps, out: !window.__t.G.stage.mapRenderer.rig.lamps, heard: window.__w.heard.includes('breaker') }));
  await shot('blackout');
  say('every lamp goes out but the red ones on batteries', /Blackout/.test(h.said) && black.g < hall.g * 0.5 && black.r + black.g + black.b > 2 && !s.lamps && s.out && s.heard, { hall, black, s, h });
  await at({ x: 16.6, y: 0.02, z: -9 }, 0.2, 0);
  await run(0.4);
  await shot('blackout-deck');
  // ---- one's own light: on the weapon, along the bore
  await at({ x: 24, y: -4.78, z: 6 }, 2.6, 0);
  await run(0.4);
  const off = await bright(true);
  await shot('lamp-off');
  await press();
  await run(0.3);
  const shone = await bright(true), l = await ask(() => { const G = window.__t.G, v = G.stage.viewmodel, b = v.boreDir(), c = G.viewDir(); return { lamp: G.me.lamp, off: (Math.acos(Math.min(1, b.x * c.x + b.y * c.y + b.z * c.z)) * 180) / Math.PI }; });
  await shot('lamp-on');
  say('the light on the weapon shows one the way', l.lamp && shone.g > off.g * 1.6, { off, shone, l });
  // with the aim taken, its middle is where the shot goes
  if (!touch) {
    await page.dispatchEvent('canvas', 'mousedown', { button: 2 });
    await run(0.9);
    const worst = [];
    for (let k = 0; k < 8; k++) {
      await run(0.15);
      worst.push(await ask(() => { const G = window.__t.G, b = G.stage.viewmodel.boreDir(), c = G.viewDir(); return (Math.acos(Math.min(1, b.x * c.x + b.y * c.y + b.z * c.z)) * 180) / Math.PI; }));
    }
    await shot('lamp-aimed');
    await page.dispatchEvent('canvas', 'mouseup', { button: 2 });
    await run(0.5);
    say('with the aim taken it shines where the shot goes, within 0.2 degrees', Math.max(...worst) < 0.2, worst.map((w) => +w.toFixed(3)));
  }
  await at({ x: 32.1, y: -4.78, z: 0 }, Math.PI / 2);
  await run(1.4);
  await press();
  await hold(6.3, () => window.__w.look());
  await run(1.6);
  const i = await bright(), j = await look();
  say('starting it again takes longer, and the light is as it was', /light is back/.test(j.said) && Math.abs(i.g - hall.g) < 5, { hall, i, j });
  // ---- mist and steam
  await at({ x: -18.7, y: 0.02, z: -0.6 }, -Math.PI / 2);
  await run(0.3);
  const m0 = await look();
  await hold(3.2, () => window.__w.look());
  await run(4);
  await at({ x: -23.5, y: 0.02, z: 6 }, 2.4, 0);
  await run(0.4);
  const m = await ask(() => ({ n: window.__t.S.smokes.length, left: window.__t.S.smokes[0] ? window.__t.S.smokes[0].until - window.__t.M.time : 0 }));
  await shot('mist');
  say('the emergency shutdown fills the hall with mist for twenty seconds', offers(m0, /Shutdown|emergency/i) && m.n === 3 && m.left > 12 && m.left < 20, { m0, m });
  // ---- the raft
  await at({ x: -14.2, y: -9.58, z: -6 }, Math.PI / 2);
  const cross = await ask(async () => {
    const { M, G } = window.__t;
    let off = 0, x0 = 1e9, x1 = -1e9;
    for (let k = 0; k < 14; k++) { await window.__t.run(2, false); const v = window.__w.mc.of[window.__w.no('raft')][0], p = G.me.move.pos; off = Math.max(off, Math.abs(p.y + 9.6)); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); if (Math.abs(p.x) < 5 && !window.__mid) { window.__mid = 1; } void v; void M; }
    return { off, x0, x1, alive: G.me.alive };
  });
  await at({ x: await ask(() => window.__t.G.me.move.pos.x), y: -9.58, z: -6.6 }, -0.9, -0.35);
  await run(0.3);
  await shot('raft');
  say('the raft carries one across under the bridge', cross.alive && cross.x1 - cross.x0 > 20 && cross.off < 0.1, cross);
  // ---- the bridge
  await at({ x: 17.7, y: 4.82, z: -4.4 }, Math.PI / 2);
  await run(0.3);
  const b0 = await look();
  await shot('keys');
  say('in the control room there are the keys of the bridge', offers(b0, /Bridge|blow the bridge/), b0);
  await hold(9.3, () => window.__w.look());
  const t1 = await ask(() => window.__w.mc.state[window.__w.no('bridge')]), sag = await look();
  say('turning one for nine seconds sets it off, and everybody is told', t1.a === 1 && /bridge will be blown/i.test(sag.said), { t1, sag });
  await at({ x: 4, y: 0.02, z: -0.8 }, -Math.PI / 2);
  await until(t1.t + 9);
  const on = await ask(() => ({ y: window.__t.G.me.move.pos.y, eye: window.__t.G.stage.renderer.camera.position.y, said: window.__w.look().said, horn: window.__w.heard.includes('horn') }));
  await shot('sagging');
  say('it sags under whoever stands on it, who is told to get off', on.y < -0.1 && on.y > -0.45 && /Get off the bridge/.test(on.said) && on.horn, on);
  await at({ x: 17.4, y: 0.02, z: 5.2 }, -2.0, -0.1);
  await until(t1.t + 12.9);
  await shot('falls');
  await until(t1.t + 14.4);
  await shot('strikes');
  const fall = await ask(() => ({ hinge: window.__w.seen('mover_bridge_gone0'), standing: window.__w.mc.movers.filter((v) => v.steady && v.shown).length, heard: ['bolts', 'tear', 'plunge'].every((k) => window.__w.heard.includes(k)) }));
  await until(t1.t + 20);
  await shot('gone');
  const gone = await ask(() => { const n = window.__t.M.nav, w = n.findPath(n.nearest({ x: -18, y: 0, z: 0 }), n.nearest({ x: 18, y: 0, z: 0 })); return w ? w.map((c) => n.pos(c)).some((p) => Math.abs(p.x) < 12 && Math.abs(p.y) < 1.5) : null; });
  say('then it falls: one half hangs, the other is in the sea, and the bots go round', fall.hinge && fall.standing === 0 && fall.heard && gone === false, { fall, gone });
  void now;
});
