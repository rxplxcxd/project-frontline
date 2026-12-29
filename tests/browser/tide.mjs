/**
 * Ebb and flood on Sunfall, in the built game: at high water one swims in the lagoon and the weapon is out of the hands, at low water one
 * stands there and shoots; the clock on the tower, the wheel of the sluice, the boats that lie on the sand and float again.
 *
 *   npm run build && node tests/browser/tide.mjs [--shots] [--touch]
 */
import { ingame } from './ingame.mjs';

await ingame('tide', { map: 'sunfall', operation: 'low_season' }, async ({ run, ask, shot, hold, touch, say }) => {
  const d = await ask(() => {
    const { G, M, S, text } = window.__t, R = G.stage.mapRenderer, mc = S.machines, i = mc.defs.findIndex((d) => d.kind === 'tide'), d = mc.defs[i], W = (window.__w = { heard: [] }), A = window.__frontline.audio;
    if (A) { const play = A.play3d.bind(A); A.play3d = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
    // the middle of the lagoon where the sand lies lowest, nothing over it
    let deep = { x: 0, y: 9, z: 0 };
    for (let x = -14; x <= 14; x += 0.5) for (let z = -6; z <= 6; z += 0.5) {
      const y = S.map.ground.heightAt(x, z);
      if (y < deep.y && !S.map.boxes.some((b) => x > b.min.x - 1.5 && x < b.max.x + 1.5 && z > b.min.z - 1.5 && z < b.max.z + 1.5 && b.max.y > y)) deep = { x, y, z };
    }
    W.deep = deep;
    W.look = () => {
      const t = mc.tide(), v = G.me, w = v.weapons[v.current];
      return { phase: t.phase, left: +t.left.toFixed(1), level: +t.level.toFixed(3), drawn: +R.shore.level.toFixed(3), feet: +(v.move.pos.y - S.map.ground.heightAt(v.move.pos.x, v.move.pos.z)).toFixed(2), mag: w.mag,
        prompt: text('.ctx-prompt.on') || text('.touch .tbtn[data-id="interact"]'), work: text('.usebar.on'), said: (window.__said ?? []).slice(-3).join(' | '),
        hand: +(((R.shore.hand?.rotation.z ?? -9) / Math.PI / 2 + 1) % 1).toFixed(3) };
    };
    W.until = async (t) => { while (M.time < t - 3.05) await window.__t.run(Math.min(4, t - 3 - M.time), false); await window.__t.run(Math.max(0.05, t - M.time)); };
    W.boats = () => mc.of[i].map((v, k) => ({ name: d.floats[k].name, y: +v.show.y.toFixed(2), rest: d.floats[k].rest, off: +Math.max(...v.node ? [Math.abs(v.node.position.y - v.show.y)] : [0]).toFixed(3) }));
    G.me.protectUntil = 0;
    // the others go on shooting: whoever is asked about the sea must not fall meanwhile
    const step = M.step.bind(M);
    M.step = (dt) => (G.me.alive && (G.me.hp = 1000), step(dt));
    return { deep, start: d.start, secs: d.secs, low: d.low, high: d.high, hold: d.hold, wheel: d.controls[0].at };
  });
  const { secs } = d, turn = secs.high + secs.fall + secs.low + secs.rise, when = (u) => ((u - d.start) % turn + turn) % turn;
  const look = () => ask(() => window.__w.look()), at = (p, yaw = 0) => ask(([p, y]) => { window.__t.put(p, y); window.__t.G.me.hp = 100; }, [p, yaw]), until = (t) => ask((t) => window.__w.until(t), t);
  const shoot = async () => {
    const a = await look();
    await ask(() => { const c = document.querySelector('canvas'); c.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); });
    await run(0.5);
    await ask(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })));
    return a.mag - (await look()).mag;
  };
  // ---- the water goes out
  const a = await look();
  say('the match begins while the water goes out, and it is drawn as high as it is', a.phase === 'falling' && Math.abs(a.level - a.drawn) < 0.02, a);
  // ---- low water: one stands on the ground of the lagoon and shoots
  await until(when(secs.high + secs.fall + 6));
  await at(d.deep, 0);
  await run(0.8);
  const b = await look(), shotLow = touch ? 1 : await shoot();
  await shot('low');
  say('at low water one stands on the ground of the lagoon, weapon in hand, and shoots', b.phase === 'low' && Math.abs(b.level - d.low) < 0.01 && b.feet < 0.2 && shotLow > 0, { b, shotLow });
  say('the clock on the tower shows it', Math.abs(b.hand - (secs.high + secs.fall + 7) / turn) < 0.03, { hand: b.hand });
  const lie = await ask(() => window.__w.boats());
  say('boats lie on the sand', lie.some((v) => Math.abs(v.y - v.rest) < 0.02 && v.y > d.low + 0.1), lie);
  // ---- the sluice
  await at({ x: d.wheel.x, y: 2.02, z: d.wheel.z + 0.9 }, Math.PI);
  await run(0.4);
  const c = await look();
  await shot('sluice');
  say('at the sluice one is told what it would do', touch ? /Sluice/.test(c.prompt) : /Hold to keep the water low/.test(c.prompt), c);
  const h = await hold(4.2, () => window.__w.look());
  say('holding it shows how far one is', /Turning the sluice/.test(h.work) || h.work.length > 3, { work: h.work });
  const e = await ask(() => ({ ...window.__w.look(), heard: [...new Set(window.__w.heard)] }));
  say('then the water stays, one is told and hears it, and once is enough', /stays low/.test(e.said) && e.heard.includes('lever') && !/Hold to/.test(e.prompt), e);
  await until(when(secs.high + secs.fall + secs.low) + 20);
  const f = await look();
  say('twenty seconds after its time it still stands low', f.phase === 'low' && Math.abs(f.level - d.low) < 0.01, f);
  // ---- flood
  await until(when(secs.high + secs.fall + secs.low) + d.hold + 3);
  const g = await look();
  say('then it comes in, and one is told', g.phase === 'rising' && /coming in/.test(g.said), g);
  await until(when(0) + d.hold + 5);
  await at({ ...d.deep, y: d.high - 1.3 }, 0.6);
  await run(1.5);
  const k = await look(), shotHigh = touch ? 0 : await shoot();
  await shot('high');
  say('at high water one swims there, without a weapon', k.phase === 'high' && k.feet > 0.4 && shotHigh === 0, { k, shotHigh });
  const up = await ask(() => window.__w.boats());
  say('the boats float', up.every((v) => Math.abs(v.y - d.high) < 0.06 || v.y > d.low + 1), up);
});
