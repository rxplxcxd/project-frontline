import { describe, expect, it } from 'vitest';
import { BoxFlag, buildCollision, callable, createMoveState, getMap, Machines, stageAt, stepMovement, type MapBox, type MapDef, type StageDef } from '../../packages/game-core/src/index.js';
import { off } from '../../packages/game-core/src/world.js';

const DT = 1 / 60;
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): MapBox => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, mat: 'wood', vis: 'concrete', flags: 0 }) as unknown as MapBox;
// a round floor of strips, a long thin wall through its middle with a gap, a crate
const strips = (r: number): MapBox[] => Array.from({ length: 2 * r }, (_, k) => k - r).map((x) => box(x, -0.3, -Math.sqrt(r * r - Math.min(x * x, (x + 1) * (x + 1))), x + 1, 0, Math.sqrt(r * r - Math.min(x * x, (x + 1) * (x + 1)))));
const def = (): StageDef => ({ id: 'stage', name: 'Stage', kind: 'stage', controls: [{ at: { x: 30, y: 1, z: 0 }, secs: 2 }], at: { x: 5, y: 0, z: 3 }, r: 13, high: 6, floor: { boxes: strips(13) }, sets: { boxes: [box(-0.05, 0, 1.5, 0.05, 3, 11), box(4, 0, 4, 5.2, 1.2, 5.2)] }, names: ['a', 'b', 'c', 'd'], bell: 8, turn: 12, every: 110, first: 30, rest: 15 });
const world = () => {
  const map = { ...getMap('blackwater_terminal'), boxes: [box(-60, -1, -60, 60, -0.35, 60)], containers: [], props: [], machines: [] } as unknown as MapDef, w = buildCollision(map), d = def(), m = new Machines([d], w);
  return { w, d, m };
};

describe('the revolving stage', () => {
  it('rings, turns a quarter and stands again exactly where it belongs', () => {
    const { d, m } = world(), s = m.state[0]!;
    expect(stageAt(d, s, 29).phase).toBe('take');
    expect(stageAt(d, s, 31).phase).toBe('bell');
    expect(stageAt(d, s, 40).phase).toBe('turn');
    expect(stageAt(d, s, 50.01)).toMatchObject({ phase: 'take', set: 1, angle: Math.PI / 2 });
    m.place(50.01);
    // the crate stood at +x +z of the middle: a quarter to the right it stands at +x -z, to the centimetre
    expect(m.movers[1]!.boxes[1]!.min.x).toBeCloseTo(5 + 4, 9);
    expect(m.movers[1]!.boxes[1]!.min.z).toBeCloseTo(3 - 5.2, 9);
    expect(m.movers[1]!.slant).toBe(false);
    // after four of them everything is where it was
    m.place(30 + 3 * 110 + 21);
    expect(m.movers[1]!.boxes[1]!.min).toEqual({ x: 9, y: 0, z: 7 });
  });
  it('can be called early once in a take', () => {
    const { d, m } = world(), s = m.state[0]!;
    m.place(20);
    expect(callable(d, s, 20)).toBe(true);
    m.use(0, 'x', { time: 20, events: [] } as never);
    expect(stageAt(d, s, 20.01).phase).toBe('bell');
    expect(callable(d, s, 60)).toBe(false);
    expect(callable(d, s, 170)).toBe(true);
  });
  it('is hit by a ray and stands in the way where it is seen, at every angle', () => {
    const { w, m } = world();
    for (let t = 38; t < 50.2; t += 0.37) {
      m.place(t);
      const mv = m.movers[1]!, a = off(mv, { x: -3, y: 1, z: 6 }), b = off(mv, { x: 3, y: 1, z: 6 }), l = Math.hypot(b.x - a.x, b.z - a.z);
      const hit = w.raycast(a, { x: (b.x - a.x) / l, y: 0, z: (b.z - a.z) / l }, l)!;
      expect(hit.t).toBeCloseTo(2.95, 6);
      const n = off(mv, { x: -1, y: 0, z: 0 }), n0 = off(mv, { x: 0, y: 0, z: 0 });
      expect(hit.normal.x).toBeCloseTo(n.x - n0.x, 6);
      expect(hit.normal.z).toBeCloseTo(n.z - n0.z, 6);
      // through the gap at its foot nothing is hit
      const p = off(mv, { x: -3, y: 1, z: 0.8 });
      expect(w.raycast(p, { x: (b.x - a.x) / l, y: 0, z: (b.z - a.z) / l }, l)).toBeNull();
      // and for a body: in the wall there is something, a hand's breadth beside it there is not
      const q = off(mv, { x: 0, y: 1, z: 7 }), r = off(mv, { x: 0.45, y: 1, z: 7 });
      expect(w.overlaps(q.x - 0.05, 1, q.z - 0.05, q.x + 0.05, 1.5, q.z + 0.05)).toBe(true);
      expect(w.overlaps(r.x - 0.2, 1, r.z - 0.2, r.x + 0.2, 1.5, r.z + 0.2)).toBe(false);
    }
  });
  it('takes along whoever stands on it, and nobody ends up in a wall', () => {
    const { w, m } = world();
    for (const at of [{ x: 6, z: 2 }, { x: 0.38, z: 6 }, { x: 5.55, z: 4.6 }, { x: -11, z: 4 }]) {
      m.place(37);
      const s = createMoveState({ x: 5 + at.x, y: 0.01, z: 3 + at.z });
      for (let t = 37; t < 51; t += DT) {
        m.place(t);
        stepMovement(s, { fwd: 0, right: 0, jump: false, crouch: false, sprint: false, ads: false, yaw: 0 } as never, DT, w);
      }
      const q = off(m.movers[1]!, { x: at.x, y: 0, z: at.z });
      expect(s.on).toBe(0);
      expect(Math.hypot(s.pos.x - q.x, s.pos.z - q.z), JSON.stringify(at)).toBeLessThan(0.3);
      expect(w.overlaps(s.pos.x - 0.26, 0.05, s.pos.z - 0.26, s.pos.x + 0.26, 1.7, s.pos.z + 0.26, BoxFlag.INVISIBLE)).toBe(false);
    }
  });
});
