import { describe, expect, it } from 'vitest';
import { buildCollision, createMoveState, gateUp, getMap, gustAt, Machines, platformAt, platformDue, roundTime, platformStep, stepMovement, emptyInput, swayAt, type GustDef, type PlatformDef } from '../../packages/game-core/src/index.js';

const DT = 1 / 60, map = getMap('skyhook');
const make = () => {
  const world = buildCollision(map), m = new Machines(map.machines!, world);
  return { world, m };
};
const no = (id: string): number => map.machines!.findIndex((d) => d.id === id);
const def = (id: string): PlatformDef => map.machines![no(id)] as PlatformDef;
const wind = map.machines!.find((d) => d.kind === 'gust') as GustDef;
const fresh = () => ({ a: 0, b: 0, t: 0, h: -1 });
const use = (m: Machines, i: number, c: number, t: number): boolean => (m.place(t), m.use(i, 'x', { time: t, events: [] } as never, c));

describe('platforms on the façade', () => {
  it('go round by the clock: every floor up and every floor down, never with a jump', () => {
    const { m } = make(), i = no('lift_west'), d = def('lift_west'), at = m.of[i]![0]!, seen: number[] = [];
    let y = NaN;
    for (let t = 0; t < roundTime(d); t += DT) {
      m.place(t);
      const p = platformAt(d, m.state[i]!, t);
      if (p.phase === 'hold' && seen.at(-1) !== p.stop) seen.push(p.stop);
      if (!Number.isNaN(y)) expect(Math.abs(at.at.y - y)).toBeLessThan(0.08);
      y = at.at.y;
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('carries whoever stands on it from floor to floor', () => {
    const { world, m } = make(), i = no('lift_west'), d = def('lift_west'), a = d.stops[0]!.at, s = createMoveState({ x: a.x, y: 0.05, z: a.z });
    for (let t = 0; t < 19; t += DT) {
      m.place(t);
      stepMovement(s, emptyInput(), DT, world);
      expect(Math.abs(s.pos.y - m.of[i]![0]!.at.y)).toBeLessThan(0.12);
    }
    expect(s.pos.y).toBeGreaterThan(7);
  });
  it('has a gate before every place, open only while it stands there', () => {
    for (const d of map.machines!) if (d.kind === 'platform') {
      const s = fresh();
      for (let t = 0; t < roundTime(d); t += 0.25) {
        const p = platformAt(d, s, t);
        for (const g of d.gates) {
          const here = p.phase === 'hold' && d.stops[p.stop]!.at.y === d.stops[g.stop]!.at.y && d.stops[p.stop]!.at.x === d.stops[g.stop]!.at.x;
          if (!here) expect(gateUp(d, s, g, t)).toBe(0);
          else if (p.since > 0.8 && p.left > 0.8) expect(gateUp(d, s, g, t)).toBe(1);
        }
      }
    }
  });
  it('comes when it is called, sooner than by itself, and is sent on by whoever is aboard', () => {
    const { m } = make(), i = no('gondola_red'), d = def('gondola_red');
    // stands below in the beginning of a round
    const t0 = roundTime(d) - d.first + 9.5;
    m.place(t0);
    expect(platformAt(d, m.state[i]!, t0).phase).toBe('ride');
    const alone = platformDue(d, m.state[i]!, 3, t0);
    expect(use(m, i, 3, t0)).toBe(true);
    let t = t0;
    for (; t < t0 + 60; t += DT) {
      m.place(t);
      platformStep(d, m.state[i]!, t);
      if (platformAt(d, m.state[i]!, t).phase === 'hold' && platformAt(d, m.state[i]!, t).stop === 3) break;
    }
    expect(t - t0).toBeLessThan(alone - 8);
    expect(m.state[i]!.h).toBe(-1);
    // aboard: the last control
    const p = platformAt(d, m.state[i]!, t + 2);
    expect(p.left).toBeGreaterThan(4);
    expect(use(m, i, 4, t + 2)).toBe(true);
    expect(platformAt(d, m.state[i]!, t + 2).left).toBeLessThan(0.9);
  });
});

describe('gusts', () => {
  it('are told six seconds before, last five and come every seventy', () => {
    const t = wind.first;
    expect([t - 1, t + 1, t + 6.5, t + 11.5, t + 70 + 6.5].map((q) => gustAt(wind, q).phase)).toEqual(['calm', 'warn', 'blow', 'calm', 'blow']);
    expect(gustAt(wind, t + 8).k).toBeCloseTo(1, 6);
  });
  it('push whoever stands on an open edge, and nobody who ducks or stands behind something', () => {
    const { m } = make(), t = wind.first + 8;
    m.place(t);
    const w = m.weather({ x: -20, y: 11.4, z: -8 }, 1.8);
    expect(Math.hypot(w.push, w.side ?? 0)).toBeCloseTo(2.2, 2);
    expect(m.weather({ x: -20, y: 11.4, z: -8 }, 1.2)).toMatchObject({ slow: 1, push: 0 });
    // in the core there is no wind
    expect(m.weather({ x: -22, y: 11.4, z: -0.2 }, 1.8)).toMatchObject({ slow: 1, push: 0 });
    expect(m.weather({ x: 20, y: 3.8, z: -8 }, 1.8)).toMatchObject({ slow: 1, push: 0 });
  });
  it('set what hangs on ropes swinging without a jerk, and it comes to rest', () => {
    let was = 0, v = 0, far = 0;
    for (let t = 0; t < 150; t += DT) {
      const x = swayAt(wind, 'z', t), dv = (x - was) / DT - v;
      expect(Math.abs(dv)).toBeLessThan(0.12);
      v += dv; was = x; far = Math.max(far, Math.abs(x));
    }
    expect(far).toBeGreaterThan(0.7);
    expect(far).toBeLessThan(1.2);
    expect(swayAt(wind, 'z', wind.first + 40)).toBe(0);
  });
});
