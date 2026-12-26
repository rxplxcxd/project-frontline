import { beforeAll, describe, expect, it } from 'vitest';
import { BoxFlag, createMoveState, emptyInput, mantleAt, stepMovement, CollisionWorld, makeBox, type PlayerInput } from '@frontline/game-core';
import { Vector3 } from '../../apps/game-client/src/engine/babylon';
import { Bench, type Side } from './bench';
import { built, Mover, wall, type Picture } from './mover';

/** Getting over things: what the hands hold is really there, they stay where they took hold, and the weapon is up again in time. */
let b: Bench;
beforeAll(async () => {
  b = await Bench.open([]);
  await b.wear('fcig_0');
}, 120_000);

const SIDES: Side[] = ['R', 'L'], FPS = [30, 60, 120];
const pulse = (t: number, a: number, z: number): boolean => t >= a && t < z;
const ladder = built((m) => {
  m.box(-3, 0, 0.75, 3, 4, 5, 'concrete', 'concrete');
  m.ladder(0, 0.75, 0, 4, '+z');
}), rope = built((m) => m.zipline({ x: 0, y: 2.6, z: -1 }, { x: 0, y: 2.3, z: 40 }));
/** Where the hand is really drawn, held against the place it should hold (mm). */
const misses = (m: Mover, side: Side, p: Picture): number => {
  const at = p.grasp![side].at!, w = b.wrist(side), g = (b.vm as unknown as { grips: Record<string, Record<string, { p: Vector3 }>> }).grips.free![at.as]!;
  return Math.abs(Vector3.Distance(w, m.before(at.p)) - g.p.length()) * 1000;
};
const arms = (): Record<Side, { joints: { P: Vector3[] } }> => (b.vm as unknown as { arms: Record<Side, { joints: { P: Vector3[] } }> }).arms;
const settled = (g: Picture['grasp'], s: Side): boolean => !!g && g[s].on >= 1 && (g[s].k >= 1 || !g[s].from);

const CLIMBS = [
  ['a wall one metre high', wall(1, 0.3), 0, 'L'],
  ['a crate', wall(1.05), 1.05, 'L'],
  ['a wall higher than the chest', wall(1.7), 1.7, 'RL'],
  ['a wall higher than the head', wall(2.15), 2.15, 'RL'],
  ['a container', wall(2.9, 4, BoxFlag.CLIMBABLE), 2.9, 'RL'],
] as const;

describe('over a wall', () => {
  it.each(CLIMBS)('the hands lie on the edge of %s and stay there', (_, build, ends, which) => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, build), held = new Set<Side>();
      const off: number[] = [];
      let pictures = 0;
      m.run(1.6, (t) => ({ fwd: t < 0.9 ? 1 : 0, jump: pulse(t, 0.05, 0.12) }), (p) => {
        for (const s of SIDES) {
          if (!settled(p.grasp, s)) continue;
          held.add(s);
          pictures++;
          off.push(misses(m, s, p));
          // on the edge: as high as it, and not behind it
          const at = p.grasp![s].at!;
          expect(m.s.world.raycast({ x: at.p.x, y: at.p.y + 0.3, z: at.p.z + 0.01 }, { x: 0, y: -1, z: 0 }, 1)?.t, `${s} at ${p.t.toFixed(2)} s`).toBeCloseTo(0.3, 2);
        }
      });
      expect(m.me.move.pos.y, 'got there').toBeCloseTo(ends, 1);
      expect(m.me.move.pos.z, 'got over it').toBeGreaterThan(1);
      expect([...held].sort().reverse().join(''), `${fps} pictures`).toBe(which);
      expect(pictures).toBeGreaterThan(fps * 0.06 * which.length);
      const most = Math.max(...off);
      // (the first picture may be a little early: the fingers still close)
      expect(most, 'mm off').toBeLessThan(25);
      expect(off.filter((x) => x > 1).length, 'pictures off').toBeLessThanOrEqual(Math.ceil(fps / 30) * which.length);
    }
  });

  it('nobody puts a hand on what one steps over', () => {
    const m = new Mover(b, 60, wall(0.6));
    m.run(1.2, (t) => ({ fwd: 1, jump: pulse(t, 0.05, 0.12) }), (p) => expect(!p.grasp || p.grasp.L.on + p.grasp.R.on === 0).toBe(true));
    expect(m.me.move.pos.y).toBeCloseTo(0.6, 2);
  });

  it.each(CLIMBS)('the weapon is up and both hands are on it before it can be fired: %s', (_, build) => {
    for (const fps of FPS) for (const ads of [false, true]) {
      const m = new Mover(b, fps, build), before: { on: number; off: number; head: number; t: number }[] = [];
      let shot: number | null = null;
      m.run(2, (t) => ({ fwd: t < 0.9 ? 1 : 0, jump: pulse(t, 0.05, 0.12), fire: t > 0.12, ads: ads && t > 0.12 }), (p) => {
        if (shot === null && p.events.some((e) => e.t === 'shot') && before.some((x) => x.off > 0)) {
          shot = p.t;
          const last = before.at(-1)!;
          expect(last.on, `hands, ${fps} pictures, at ${p.t.toFixed(3)} s`).toBe(0);
          expect(last.off, `weapon, ${fps} pictures`).toBeLessThan(0.02);
          expect(Math.abs(last.head), 'the head is up').toBeLessThan(0.03);
        }
        const g = p.grasp;
        before.push({ on: g ? Math.max(g.L.on, g.R.on) : 0, off: g ? Math.max(g.hang, g.lower) : 0, head: p.head, t: p.t });
      });
      expect(shot, `fires again, ${fps} pictures`).not.toBeNull();
    }
  });

  it('a body gets over it without a jerk', () => {
    for (const high of [0.6, 1, 1.3, 1.7, 2.15, 2.9]) for (const deep of [0.3, 4]) {
      const w = new CollisionWorld(), s = createMoveState({ x: 0, y: 0, z: 0 });
      w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
      wall(high, deep, high > 2.5 ? BoxFlag.CLIMBABLE : 0)(w);
      for (let k = 0; k < 5; k++) stepMovement(s, emptyInput(), 1 / 60, w);
      for (let k = 0; k < 60 && !s.mantle; k++) stepMovement(s, { ...emptyInput(), fwd: 1, jump: k > 4 && k < 8 }, 1 / 60, w);
      const m = s.mantle!, at = Array.from({ length: 121 }, (_, i) => mantleAt(m, i / 120)), dt = m.dur / 120;
      expect(m, `${high} m`).toBeTruthy();
      const eye = at.map((p) => p.y + p.eye), ahead = at.map((p) => p.z);
      expect(at[0]!.y).toBeCloseTo(m.fromY, 3);
      expect(at[120]!.y).toBeCloseTo(m.toY, 3);
      expect(ahead[120]).toBeCloseTo(m.toZ, 3);
      for (let i = 2; i <= 120; i++) for (const [what, v] of [['eyes', eye], ['way', ahead]] as const) {
        const now = (v[i]! - v[i - 1]!) / dt, was = (v[i - 1]! - v[i - 2]!) / dt;
        expect(Math.abs(now), `${what} over ${high} m, speed`).toBeLessThan(12);
        expect(Math.abs(now - was), `${what} over ${high} m at ${i}, change of speed`).toBeLessThan(1.2);
      }
      for (let i = 1; i <= 120; i++) expect(ahead[i]!).toBeGreaterThanOrEqual(ahead[i - 1]! - 1e-6);
    }
  });
});

describe('on a ladder', () => {
  it('one hand after the other holds a rung, never both the same one, and the elbow hangs', () => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, ladder);
      const rungs: Record<Side, number[]> = { R: [], L: [] };
      let most = 0, none = 0, n = 0;
      m.run(1.5, () => ({ fwd: 1 }), (p) => {
        if (!m.me.move.ladder) return;
        n++;
        const on = SIDES.filter((s) => settled(p.grasp, s) && p.grasp![s].at!.as === 'rung');
        if (!on.length && p.t > 0.4) none++;
        for (const s of on) {
          const y = p.grasp![s].at!.p.y;
          expect(Math.abs(y / 0.3 - Math.round(y / 0.3)), 'on a rung').toBeLessThan(1e-3);
          if (rungs[s].at(-1) !== y) rungs[s].push(y);
          most = Math.max(most, misses(m, s, p));
          const [, elbow] = arms()[s].joints.P;
          if (b.wrist(s).y > -0.3) expect(elbow!.y, `elbow ${s} at ${p.t.toFixed(2)} s`).toBeLessThan(b.wrist(s).y - 0.05);
        }
        if (on.length === 2) expect(p.grasp!.R.at!.p.y).not.toBeCloseTo(p.grasp!.L.at!.p.y, 2);
      });
      expect(n).toBeGreaterThan(fps * 0.5);
      expect(none / n, 'holding on to nothing').toBeLessThan(0.1);
      for (const s of SIDES) {
        expect(rungs[s].length, `rungs for ${s}`).toBeGreaterThan(2);
        expect(rungs[s]).toEqual([...rungs[s]].sort((x, y) => x - y));
      }
      expect(most, 'mm off').toBeLessThan(1);
    }
  });

  it('up over the top, and the weapon is ready when the rules let it fire', () => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, ladder);
      let last = 1, shot = false;
      m.run(3.2, (t) => ({ fwd: t < 2 ? 1 : 0, fire: true }), (p) => {
        if (m.me.move.pos.y > 3.9 && !shot && p.events.some((e) => e.t === 'shot')) {
          shot = true;
          expect(last, `${fps} pictures`).toBeLessThan(0.02);
        }
        const g = p.grasp;
        last = g ? Math.max(g.L.on, g.R.on, g.hang, g.lower) : 0;
      });
      expect(m.me.move.pos.y).toBeCloseTo(4, 1);
      expect(shot).toBe(true);
    }
  });
});

describe('under a rope', () => {
  it('the left hand holds the crossbar, the right one keeps the weapon and can fire it', () => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, rope);
      let shots = 0, held = 0;
      m.run(1.6, (t) => ({ jump: pulse(t, 0.05, 0.12), fire: t > 0.6 }), (p) => {
        if (!m.me.move.zip) return;
        if (p.events.some((e) => e.t === 'shot')) shots++;
        expect(p.grasp?.R.on ?? 0).toBe(0);
        if (settled(p.grasp, 'L')) {
          held++;
          // straight out from the shoulder it may miss it by a little: nobody sees that far up
          expect(misses(m, 'L', p)).toBeLessThan(60);
        }
      });
      expect(held).toBeGreaterThan(fps * 0.5);
      expect(shots).toBeGreaterThan(3);
    }
  });
});

describe('no arm ends in the picture', () => {
  it.each([[[1280, 720]], [[844, 390]], [[390, 844]]] as [[number, number]][])('%j', (size) => {
    const all: [string, Parameters<typeof wall>[0] | null, Partial<PlayerInput>][] = [['crate', 1.05, {}], ['wall', 1.7, {}], ['high wall', 2.15, {}], ['ladder', null, {}], ['ladder, looking up', null, { pitch: -0.5 }]];
    for (const [name, high, more] of all) {
      const m = new Mover(b, 60, high ? wall(high) : ladder, { size });
      m.run(1.5, (t) => ({ fwd: 1, jump: !!high && pulse(t, 0.05, 0.12), ...more }), (p) => {
        for (const s of SIDES) {
          const [end] = arms()[s].joints.P, x = s === 'L' ? -end!.x : end!.x;
          const inside = end!.z > 0.04 && Math.abs(end!.y / end!.z) < m.tan && Math.abs(x / end!.z) < (m.tan * size[0]) / size[1];
          expect(inside, `${name}, ${s} at ${p.t.toFixed(2)} s: ${[x, end!.y, end!.z].map((v) => v.toFixed(2))}`).toBe(false);
        }
      });
    }
  });
});
