/**
 * The wind over a map: what grows and hangs is drawn a little differently half a second later, and nothing else is.
 *
 *   npm run build && node tests/browser/wind.mjs --map=sunfall [--shots]
 */
import { arg, ingame } from './ingame.mjs';

const map = arg('map') ?? 'sunfall';
await ingame(`wind-${map}`, { map, mode: 'tdm', bots: 1 }, async ({ run, ask, shot, say }) => {
  // what moves on this map, and the one nearest to the middle
  const got = await ask(() => {
    const all = window.__t.G.stage.scene.meshes.filter((m) => (m.sourceMesh ?? m).metadata?.sway && m.isEnabled() && m.getAbsolutePosition().y > -1000);
    const kinds = {};
    for (const m of all) (kinds[m.name] ??= []).push(m.getAbsolutePosition().asArray().map((v) => +v.toFixed(1)));
    return Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, { n: v.length, at: v.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]))[0] }]));
  });
  console.log(JSON.stringify(got));
  say('something moves on this map', Object.keys(got).length > 0, Object.keys(got).length);
  let i = 0;
  const seen = new Set();
  for (const [name, { at }] of Object.entries(got)) {
    const key = at.join();
    if (!at || seen.has(key) || i > 3 || (name.includes('fx_') && Object.keys(got).some((k) => !k.includes('fx_')))) continue;
    seen.add(key);
    await ask(([x, y, z]) => {
      const T = window.__t, W = T.M.world, d = 7;
      // stand some metres off, on the ground, looking at it
      for (let a = 0; a < 16; a++) {
        const px = x + Math.sin(a * 0.4) * d, pz = z - Math.cos(a * 0.4) * d, hit = W.raycast({ x: px, y: y + 3, z: pz }, { x: 0, y: -1, z: 0 }, 9);
        if (!hit) continue;
        T.put({ x: px, y: hit.point.y + 0.02, z: pz }, Math.atan2(x - px, z - pz));
        T.G.pitch = -0.45;
        break;
      }
    }, at);
    await run(0.6);
    await shot(`${i}-a`);
    await run(0.8);
    await shot(`${i++}-b`);
  }
  const w = await ask(() => { const a = window.__t.G.stage.atmosphere; return { k: a.wind?.k, lean: a.wind?.lean }; });
  say('the wind blows, and what hangs is plumb', w.k > 0.02 && w.k < 1.3 && Math.hypot(...w.lean) < 0.3, w);
});
