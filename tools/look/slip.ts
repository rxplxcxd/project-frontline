/**
 * How far a foot that bears somebody slides over the ground, for every way of walking. Run: npx tsx tools/look/slip.ts [who] [action,…]
 */
import { ACTIONS, Actor, theatre } from '../../tests/unit/actor.js';

const [who = 'fcig_0', acts = 'fwd,back,right,left,fwdright,backleft,sprint,crouchwalk,crouchright,aimwalk,aimright'] = process.argv.slice(2);
const T = await theatre(who), FPS = 60;
for (const act of acts.split(',')) {
  const a = new Actor(T, FPS, ACTIONS[act]!, 'kv7'), way: Record<string, { x: number; y: number; z: number }[]> = { ball_l: [], ball_r: [] };
  a.run(ACTIONS[act]!.time, (t) => {
    if (t > 1.2) for (const n of ['ball_l', 'ball_r']) way[n]!.push(a.rig.boneWorld(n).clone());
  });
  const slides: number[] = [], speed = Math.hypot(a.me.move.vel.x, a.me.move.vel.z);
  for (const p of Object.values(way)) {
    const low = Math.min(...p.map((q) => q.y));
    // one stance after the other: down to within 2.5 cm of its lowest
    let from = -1;
    p.forEach((q, i) => {
      const down = q.y < low + 0.025;
      if (down && from < 0) from = i;
      if ((!down || i === p.length - 1) && from >= 0) {
        if (i - from > 4 && from > 0 && i < p.length - 1) slides.push(Math.hypot(p[i - 1]!.x - p[from]!.x, p[i - 1]!.z - p[from]!.z) / ((i - 1 - from) / FPS));
        from = -1;
      }
    });
  }
  const mean = slides.reduce((s, v) => s + v, 0) / Math.max(1, slides.length);
  console.log(`${act.padEnd(12)} ${speed.toFixed(1)} m/s, ${slides.length} stances, a standing foot goes ${mean.toFixed(2)} m/s (${Math.round((mean / speed) * 100)} %), worst ${Math.max(0, ...slides).toFixed(2)}`);
  a.dispose();
}
process.exit(0);
