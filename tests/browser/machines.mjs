/**
 * Every control of a map that has parts that move: one steps up to it, takes hold, and lets go. Is the hand on the part all the while, does the part
 * move, does the machine answer? With --shots a picture of each at rest and in work (also of controls that have no such part yet).
 *
 *   npm run build && node tests/browser/machines.mjs --map=deepwater [--shots] [--touch] [--only=0,3]
 */
import { arg, ingame } from './ingame.mjs';

const map = arg('map') ?? 'deepwater', only = arg('only')?.split(',').map(Number);
const PI = Math.PI;
/** Which way one looks at those that do not say so themselves. */
const LOOK = { flare: -PI / 2, bridge: -PI / 2, mist: -PI / 2, power: PI / 2, steam: PI, storm: PI / 2, chandelier: -PI / 2, tide: PI, drill: PI / 2, engine: PI, fog: 0, snow: PI };
await ingame(`machine-${map}`, { map, mode: 'tdm', bots: 1 }, async ({ run, ask, shot, say }) => {
  const list = await ask(() => window.__t.M.machines.defs.flatMap((d, i) => d.controls.map((q, c) => ({ i, c, id: d.id, kind: d.kind, as: q.as ?? '', yaw: q.yaw, aboard: !!q.aboard, secs: q.secs }))));
  let n = -1;
  for (const q of list) {
    n++;
    if ((only && !only.includes(n)) || q.kind === 'gate' || (!q.as && !process.argv.includes('--shots'))) continue;
    const yaw = q.yaw ?? LOOK[q.id] ?? 0;
    await ask(([i, c, yaw]) => {
      const T = window.__t, at = T.M.machines.hold(i, c), from = { x: at.x - Math.sin(yaw) * 0.72, z: at.z - Math.cos(yaw) * 0.72 };
      // the floor under where one stands
      const hit = T.M.world.raycast({ x: from.x, y: at.y + 0.15, z: from.z }, { x: 0, y: -1, z: 0 }, 3), y = hit ? hit.point.y + 0.02 : at.y - 1.2;
      T.put({ x: from.x, y, z: from.z }, yaw);
      T.G.pitch = Math.atan2(y + 1.62 - at.y, 0.45) * 0.9;
    }, [q.i, q.c, yaw]);
    await run(0.8);
    const name = `${n}-${q.id}${q.c}`;
    await shot(`${name}-a`);
    if (!q.as) continue;
    // (what is not to be moved just now, water that runs, a train that stands: here it lets one at it all the same; a bridge that is gone does not)
    const free = await ask(([i, c]) => window.__t.M.machines.free(i, c), [q.i, q.c]);
    if (!free && q.kind === 'bridge') { console.log(`(${q.id} ${q.c} is gone)`); continue; }
    if (!free) await ask(() => { const m = window.__t.M.machines; m.__free = m.free; m.free = () => true; });
    const before = await ask(() => window.__t.text('.hud .prompt') || window.__t.text('.hud .use')), marks = [];
    await ask(() => window.__t.key('keydown', 'KeyF'));
    for (const [k, at] of [0.42, 0.6, 0.85].entries()) {
      await run(q.secs * (at - ([0, 0.42, 0.6][k] ?? 0)));
      if (k !== 1) await shot(`${name}-${'bxc'[k]}`);
      marks.push(await ask(([i, c]) => {
        const G = window.__t.G, V = G.works.controls(), w = window.__t.M.machines.doing(G.me.id, G.session.time), p = G.me.move.pos, q = V?.list.find((x) => x.i === i && x.c === c);
        return { on: !!w && w.i === i && w.c === c, v: q ? +q.v.toFixed(2) : null, off: +Math.hypot(p.x - q.pivot.x, p.z - q.pivot.z).toFixed(2) };
      }, [q.i, q.c]));
    }
    await run(q.secs * 0.15 + 0.5);
    await ask(() => window.__t.key('keyup', 'KeyF'));
    const done = await ask(([i]) => ({ busy: !!window.__t.M.machines.doing(window.__t.G.me.id, window.__t.G.session.time), state: window.__t.M.machines.state[i] }), [q.i]);
    say(`${q.id} ${q.c} (${q.as}): in hand from beginning to end, and it moves`, marks.every((m) => m.on) && new Set(marks.map((m) => m.v)).size > (q.as === 'push' || q.as === 'pair' ? 0 : 1) && marks[1].v > 0.02 && !done.busy, { before, marks, done });
    if (!free) await ask(() => { const m = window.__t.M.machines; m.free = m.__free; });
    await run(1);
  }
});
