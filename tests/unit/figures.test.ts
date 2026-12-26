import { beforeAll, describe, expect, it } from 'vitest';
import { ACTIONS, Actor, theatre, type Theatre } from './actor';

/** What others see of somebody: real rules, the real figure, picture after picture. */
let T: Theatre;
beforeAll(async () => {
  T = await theatre('fcig_0', 'aegis_1');
}, 120_000);

interface Spot { x: number; y: number; z: number }
const act = (name: string, fps: number, who: string, see: (a: Actor, t: number) => void): Actor => {
  const a = new Actor(T, fps, ACTIONS[name]!, 'kv7', who);
  a.run(ACTIONS[name]!.time, (t) => see(a, t));
  a.dispose();
  return a;
};

describe('others on foot', () => {
  it.each(['fwd', 'back', 'right', 'left', 'fwdright', 'backleft', 'sprint', 'crouchwalk', 'crouchright', 'aimwalk', 'aimright'])('%s: a foot that bears the body stays where it stands, and is heard when it comes down', (name) => {
    for (const [who, fps] of [['fcig_0', 60], ['aegis_1', 30]] as const) {
      const path: Record<string, Spot[]> = { ball_l: [], ball_r: [] }, falls: number[] = [], body: Spot[] = [];
      const a = act(name, fps, who, (x, t) => {
        if (t < 1.2) return;
        for (const n of ['ball_l', 'ball_r']) path[n]!.push(x.rig.boneWorld(n).clone());
        body.push({ ...x.pos });
        if (x.rig.landed) falls.push(body.length - 1);
      });
      const speed = Math.hypot(a.me.move.vel.x, a.me.move.vel.z), slides: number[] = [], stood: [number, number][] = [];
      for (const p of Object.values(path)) {
        const low = Math.min(...p.map((q) => q.y));
        for (let i = 1, from = -1; i < p.length; i++) {
          const down = p[i]!.y < low + 0.025;
          if (down && from < 0 && p[i - 1]!.y >= low + 0.025) from = i;
          if (down || from < 0) continue;
          if (i - from > 0.075 * fps) slides.push((Math.hypot(p[i - 1]!.x - p[from]!.x, p[i - 1]!.z - p[from]!.z) / (i - 1 - from)) * fps), stood.push([from, i]);
          from = -1;
        }
      }
      expect(slides.length, `${who}: stances`).toBeGreaterThanOrEqual(3);
      expect(slides.reduce((s, v) => s + v, 0) / slides.length / speed, `${who}: share of the speed a standing foot goes`).toBeLessThan(0.12);
      // every stance has its step, and there is none besides
      for (const [i] of stood) expect(Math.min(...falls.map((f) => Math.abs(f - i))) / fps, `${who}: from the foot on the ground to its sound (s)`).toBeLessThan(0.085);
      const strides = falls.slice(1).map((f, i) => Math.hypot(body[f]!.x - body[falls[i]!]!.x, body[f]!.z - body[falls[i]!]!.z));
      expect(strides.length).toBeGreaterThanOrEqual(2);
      for (const s of strides) expect(s, `${who}: from one step to the next (m)`).toBeGreaterThan(speed * 0.2);
    }
  }, 60_000);

  it('nothing is heard of feet that do not walk', () => {
    for (const name of ['stand', 'slide', 'zip']) {
      let n = 0;
      act(name, 60, 'fcig_0', (a, t) => {
        const m = a.me.move;
        if (t > 0.3 && (name === 'stand' || m.stance === 2 || m.zip)) n += a.rig.landed;
      });
      expect(n, name).toBe(0);
    }
  });
});

describe('others with their hands on something', () => {
  const near = (a: Actor, side: 'r' | 'l', to: Spot): number => {
    const h = a.rig.boneWorld(`middle_01_${side}`);
    return Math.hypot(h.x - to.x, h.y - to.y, h.z - to.z);
  };
  it.each(['climb', 'vault', 'ladder', 'zip'])('%s: the hand is where it holds on', (name) => {
    let held = 0, worst = 0;
    act(name, 60, 'fcig_0', (a) => {
      const g = (a.figure as unknown as { grasps: { out: Record<'R' | 'L', { at: { p: Spot } | null; on: number; k: number; from: unknown }> } }).grasps.out;
      for (const s of ['R', 'L'] as const) {
        const h = g[s];
        if (!h.at || h.on < 1 || (h.from && h.k < 1)) continue;
        // (at the top the body rises past what an arm can reach: then the hand is on its way back)
        const u = a.rig.boneWorld(`upperarm_${s.toLowerCase()}`);
        if (Math.hypot(u.x - h.at.p.x, u.y - h.at.p.y, u.z - h.at.p.z) > 0.62) continue;
        held++;
        worst = Math.max(worst, near(a, s.toLowerCase() as 'r' | 'l', h.at.p));
      }
    });
    expect(held).toBeGreaterThan(5);
    expect(worst, 'knuckles from the hold (m)').toBeLessThan(0.16);
  });
});
