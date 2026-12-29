import { describe, expect, it } from 'vitest';
import { blast, buildCollision, createMoveState, driftAt, frontAt, getMap, jetAt, Machines, stepProjectile, type FrontDef, type JetDef, type MapBox, type MapDef, type Projectile } from '../../packages/game-core/src/index.js';

const DT = 1 / 60;
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): MapBox => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, mat: 'wood', vis: 'concrete', flags: 0 });
const pile = (x: number, turn: 0 | 1 | 2) => ({ part: { boxes: [box(x - 1, 0, 9, x + 1, 1.8, 10)] }, at: { x, y: 0, z: 9.5 }, w: 2, axis: 'x' as const, turn });
const front: FrontDef = { kind: 'front', id: 'dust', name: 'Dust', controls: [], every: 240, first: 60, secs: { seen: 40, rise: 15, inside: 35, leave: 12 }, sight: { out: 9, in: 20 }, drifts: [pile(20, 0), pile(25, 1), pile(30, 2)], low: 2 };
const jet: JetDef = { kind: 'jet', id: 'jet', name: 'Engine', controls: [{ at: { x: 8, y: 1, z: 15 }, secs: 2 }], lane: { min: { x: -3.5, y: 0, z: -26 }, max: { x: 3.5, y: 4, z: 14 } }, secs: { warn: 6, light: 3, thrust: 12, down: 7, rest: 90 }, speed: 7 };
const world = () => {
  const map = { ...getMap('blackwater_terminal'), boxes: [box(-60, -1, -60, 60, 0, 60), box(-3, 0, -10, -1, 2, -9)], containers: [], props: [], machines: [] } as unknown as MapDef, w = buildCollision(map), m = new Machines([front, jet], w);
  return { w, m };
};
const start = (m: Machines, t: number): void => void (m.place(t), m.use(1, 'x', { time: t, events: [] } as never));

describe('the dust front', () => {
  it('is seen, rises, is there and leaves by the clock', () => {
    expect([10, 70, 105, 130, 155, 170].map((t) => frontAt(front, t).phase)).toEqual(['calm', 'seen', 'rise', 'in', 'leave', 'calm']);
    expect(frontAt(front, 109).k).toBe(0);
    expect(frontAt(front, 115).k).toBeCloseTo(1, 6);
    expect(frontAt(front, 130 + 240)).toMatchObject({ phase: 'in', n: 1, k: 1 });
    // never a jump that one could see
    for (let t = 50, was = 0; t < 420; t += DT) {
      const { k } = frontAt(front, t);
      expect(Math.abs(k - was)).toBeLessThan(0.02);
      was = k;
    }
  });
  it('hides whoever is twelve metres away, everywhere, and nobody near by', () => {
    const { m } = world(), a = { x: 10, y: 1.6, z: 0 };
    m.place(130);
    expect(m.dusty(a, { x: 22, y: 1.6, z: 0 }, false)).toBe(true);
    expect(m.dusty(a, { x: 18, y: 1.6, z: 0 }, false)).toBe(false);
    expect(m.dusty(a, { x: 25, y: 1.6, z: 0 }, true)).toBe(false);
    m.place(50);
    expect(m.dusty(a, { x: 80, y: 1.6, z: 0 }, false)).toBe(false);
  });
  it('moves the sand between two shapes, only while nobody can see it', () => {
    const at = (k: number, t: number): number => driftAt(front, front.drifts[k]!, t, jet, null);
    expect([at(0, 0), at(1, 0), at(0, 200), at(1, 200), at(0, 440), at(1, 440)]).toEqual([1, 0, 0, 1, 1, 0]);
    for (let t = 0; t < 700; t += 0.1) if (Math.abs(at(0, t) - at(0, t + 0.1)) > 1e-6) expect(frontAt(front, t).k).toBeGreaterThan(0.99);
  });
  it('pushes aside whoever stands where sand comes to lie, and never buries them', () => {
    const { w, m } = world(), s = createMoveState({ x: 25, y: 0, z: 9.6 });
    for (let t = 120; t < 142; t += DT) {
      m.place(t);
      stepIdle(s, w);
    }
    expect(m.movers[1]!.on).toBe(true);
    expect(s.pos.z > 10.2 || s.pos.z < 8.8 || s.pos.y > 1.7).toBe(true);
    expect(w.overlapsCapsule?.(s.pos, 0.3, 1.8) ?? false).toBe(false);
  });
});

import { stepMovement } from '../../packages/game-core/src/index.js';
const still = { fwd: 0, right: 0, jump: false, crouch: false, sprint: false, ads: false, yaw: 0, pitch: 0, prone: false } as never;
const stepIdle = (s: ReturnType<typeof createMoveState>, w: ReturnType<typeof world>['w']): void => void stepMovement(s, still, DT, w, 1);

describe('the engine on its stand', () => {
  it('warns, lights, blows and runs down, and rests before it can be started again', () => {
    const { m } = world();
    start(m, 10);
    expect([12, 17, 25, 33, 60].map((t) => jetAt(jet, m.state[1]!, t).phase)).toEqual(['warn', 'light', 'thrust', 'down', 'off']);
    m.place(60);
    expect(m.free(1)).toBe(false);
    m.place(101);
    expect(m.free(1)).toBe(true);
  });
  it('blows only in its lane, and not behind something solid', () => {
    const { m } = world();
    start(m, 10);
    m.place(25);
    expect(m.weather({ x: 0, y: 0, z: 0 }, 1.8).push).toBeLessThan(-5.5);
    expect(m.weather({ x: 6, y: 0, z: 0 }, 1.8).push).toBe(0);
    expect(m.weather({ x: -2, y: 0, z: -10.6 }, 1.8).push).toBe(0);
    m.place(14);
    expect(m.weather({ x: 0, y: 0, z: 0 }, 1.8).push).toBe(0);
  });
  it('blows a grenade along with it', () => {
    const { w, m } = world(), p: Projectile = { pid: 1, kind: 'frag', by: 'x', pos: { x: 1, y: 1, z: 5 }, vel: { x: 0, y: 0, z: 6 }, fuse: 9, rest: false };
    start(m, 10);
    for (let t = 22; t < 24; t += DT) m.place(t), stepProjectile(w, p, DT);
    expect(p.pos.z).toBeLessThan(-8);
    expect(blast(jet, m.state[1]!, { x: 0, y: 1, z: 0 }, 24)).toBeGreaterThan(0.8);
  });
  it('clears the lane of dust, and the sand off the hatch until the next front', () => {
    const { m } = world(), a = { x: 0, y: 1.6, z: 10 }, b = { x: 0, y: 1.6, z: -20 };
    start(m, 100);
    m.place(115);
    expect(m.dusty(a, b, false)).toBe(false);
    expect(m.dusty(a, { x: 14, y: 1.6, z: 10 }, false)).toBe(true);
    const lies = (t: number): number => driftAt(front, front.drifts[2]!, t, jet, m.state[1]!);
    expect(lies(108)).toBe(1);
    expect(lies(118)).toBe(0);
    expect(lies(150)).toBe(1);
  });
});
