import { describe, expect, it } from 'vitest';
import {
  buildCollision, createMoveState, emptyInput, halfRound, Machines, MapBuilder, sendable, sendOff, hold, metroAt, metroDue, MoveEvent, stepMovement, stepProjectile,
  type CollisionWorld, type MapDef, type MetroDef, type MoveInput, type MoveState, type Projectile,
} from '@frontline/game-core';

const DT = 1 / 60;
const DOORS = [-15, -9, -3, 3, 9, 15];

/** Two platforms over each other, a track in the middle of each, tunnels on both sides; a train of 38 m. */
function station(): { world: CollisionWorld; mc: Machines; d: MetroDef } {
  const m = new MapBuilder();
  for (const y of [0, -7]) {
    m.box(-110, y - 1.6, -10, 110, y - 1.1, 10, 'concrete');
    for (const s of [-1, 1]) {
      m.box(-44, y - 1.1, s > 0 ? 1.6 : -10, 44, y, s > 0 ? 10 : -1.6, 'concrete');
      for (const e of [-1, 1]) m.box(e > 0 ? 44 : -110, y - 1.1, s > 0 ? 1.8 : -10, e > 0 ? 110 : -44, y + 3.5, s > 0 ? 10 : -1.8, 'concrete');
    }
    m.box(-110, y + 5.2, -10, 110, y + 5.4, 10, 'concrete');
  }
  const b = new MapBuilder();
  b.box(-19, -0.9, -1.4, 19, 0, 1.4, 'steel_dark');
  b.box(-19, 2.35, -1.4, 19, 2.6, 1.4, 'steel_dark');
  for (const e of [-1, 1]) b.box(e > 0 ? 18.8 : -19, 0, -1.4, e > 0 ? 19 : -18.8, 2.35, 1.4, 'steel_dark');
  for (const z of [-1.4, 1.3]) {
    const at = [-18.8, ...DOORS.flatMap((x) => [x - 0.8, x + 0.8]), 18.8];
    for (let i = 0; i < at.length; i += 2) b.box(at[i]!, 0, z, at[i + 1]!, 2.35, z + 0.1, 'steel_dark');
  }
  const leaf = (dir: 1 | -1) => {
    const q = new MapBuilder();
    for (const x of DOORS) for (const z of [-1.4, 1.35]) q.box(Math.min(x, x + dir * 0.8), 0, z, Math.max(x, x + dir * 0.8), 2.2, z + 0.05, 'steel_dark');
    return { part: { boxes: q.boxes }, dir };
  };
  const d: MetroDef = {
    kind: 'metro', id: 'metro', name: 'Signal', controls: [{ at: { x: 0, y: 1, z: 5 }, secs: 1 }], body: { boxes: b.boxes }, leaves: [leaf(1), leaf(-1)], doors: DOORS, slide: 0.78, half: 19, wide: 1.45, floor: 1.1,
    stops: [{ name: 'Upper', at: { x: 0, y: 0, z: 0 } }, { name: 'Lower', at: { x: 0, y: -7, z: 0 } }], reach: 75, open: 14, close: 3, ride: 24, start: 5, brake: 6, first: 10, hold: 20, rest: 40,
  };
  const world = buildCollision({ boxes: m.boxes, volumes: [] } as unknown as MapDef);
  return { world, mc: new Machines([d], world), d };
}
const man = (x: number, y: number, z: number): MoveState => Object.assign(createMoveState({ x, y, z }), { onGround: true });
function run(w: ReturnType<typeof station>, s: MoveState, from: number, to: number, inp: (t: number) => Partial<MoveInput> = () => ({}), each?: (t: number, ev: number) => void): number {
  let all = 0;
  for (let i = 1; from + i * DT <= to + 1e-6; i++) {
    const t = from + i * DT;
    w.mc.place(t);
    const ev = stepMovement(s, { ...emptyInput(), ...inp(t) }, DT, w.world);
    all |= ev;
    each?.(t, ev);
  }
  return all;
}

describe('the train one rides on', () => {
  it('keeps its timetable: stands, shuts, rides to the other level without a jerk', () => {
    const w = station(), { d, mc } = w, s = mc.state[0]!;
    expect(metroAt(d, s, 10.1)).toMatchObject({ phase: 'open', stop: 0 });
    expect(metroAt(d, s, 25)).toMatchObject({ phase: 'closing', stop: 0 });
    expect(metroAt(d, s, 10 + halfRound(d) + 1)).toMatchObject({ phase: 'open', stop: 1 });
    expect(metroDue(d, s, 1, 30)).toBeCloseTo(21, 5);
    expect(metroDue(d, s, 0, 30)).toBeCloseTo(21 + 41, 5);
    let v = 0, leaps = 0;
    for (let t = 27; t < 52; t += DT) {
      mc.place(t);
      const m = mc.movers[0]!, now = m.d.x / DT;
      expect(Math.abs(now - v), `at ${t.toFixed(2)}`).toBeLessThan(0.08);
      v = now;
      leaps += +!!mc.leapt(t - DT, t);
    }
    expect(leaps).toBe(1);
    expect(mc.movers[0]!.at).toMatchObject({ x: 0, y: -7, z: 0 });
  });

  it('can be sent off early, held back or not, and goes on by its timetable from there', () => {
    for (const held of [false, true]) {
      const { d, mc } = station(), s = mc.state[0]!, all = halfRound(d);
      // it stands open from 10 on; whoever wants to get on has time to
      expect(sendable(d, s, 12)).toBe(false);
      if (held) hold(d, s, 13);
      expect(sendable(d, s, 17)).toBe(true);
      const was = metroAt(d, s, 17);
      sendOff(d, s, 17);
      const now = metroAt(d, s, 17);
      expect(now).toMatchObject({ n: was.n, stop: was.stop, phase: 'closing', doors: 1 });
      expect(sendable(d, s, 17.1)).toBe(false);
      expect(metroDue(d, s, 1, 17)).toBeCloseTo(all - d.open, 4);
      // nothing else is left of the hold
      expect(metroDue(d, s, 0, 17)).toBeCloseTo(2 * all - d.open, 4);
      let v = 0;
      for (let t = 17 + DT; t < 17 + all; t += DT) {
        mc.place(t);
        const x = mc.movers[0]!.d.x / DT;
        expect(Math.abs(x - v), `at ${t.toFixed(2)}`).toBeLessThan(0.08);
        v = x;
      }
      expect(mc.movers[0]!.at).toMatchObject({ x: 0, y: -7, z: 0 });
    }
  });

  it('takes one along who stands in it, and who walks about in it', () => {
    const w = station(), s = man(3, 0, -4);
    // through the open door, then stand still
    run(w, s, 11, 14, () => ({ yaw: 0, fwd: s.pos.z < -0.3 ? 1 : 0 }));
    expect(w.mc.aboard(s.pos)).toBe(true);
    const at = w.mc.local(0, s.pos);
    run(w, s, 14, 60);
    expect(w.mc.local(0, s.pos).x).toBeCloseTo(at.x, 3);
    expect(s.pos.y).toBeCloseTo(-7, 1);
    // back and forth through all of it for a whole round
    const q = man(-15, 0, 0), t0 = 10 + 2 * halfRound(w.d);
    let far = 0;
    run(w, q, t0 + 2, t0 + 2 + 2 * halfRound(w.d), (t) => ({ yaw: (Math.floor(t / 6) % 2 ? 1 : -1) * Math.PI / 2, fwd: 1 }), () => {
      const l = w.mc.local(0, q.pos);
      far = Math.max(far, Math.abs(l.x));
      expect(Math.abs(l.x)).toBeLessThan(19);
      expect(Math.abs(l.z)).toBeLessThan(1.4);
      expect(Math.abs(l.y)).toBeLessThan(0.05);
    });
    expect(far).toBeGreaterThan(17);
  });

  it('shuts nobody in its doors: they are inside or outside, and not hurt', () => {
    for (const z of [-1.6, -1.45, -1.35, -1.2, 1.2, 1.35, 1.5]) for (const x of [2.5, 3, 3.6]) {
      const w = station(), s = man(x, 0, z);
      const ev = run(w, s, 20, 45);
      expect(ev & MoveEvent.Struck, `${x} ${z}`).toBe(0);
      expect(s.pos.y > -0.1 || w.mc.aboard(s.pos), `${x} ${z}: ${JSON.stringify(s.pos)}`).toBe(true);
    }
  });

  it('runs over whoever stands on its track', () => {
    const w = station(), s = man(4, -1.1, 0);
    expect(run(w, s, 0, 10) & MoveEvent.Struck).toBeTruthy();
    expect(s.struck).toBe(2);
    const b = station();
    b.mc.place(5);
    expect(b.mc.danger({ x: 4, y: -1.1, z: 0 }, 4)).toBe(true);
    expect(b.mc.danger({ x: 4, y: -8.1, z: 0 }, 4)).toBe(false);
    expect(b.mc.danger({ x: 4, y: 0, z: 2.4 }, 4)).toBe(false);
  });

  it('keeps a grenade that lies in it, and a cloud', () => {
    const w = station(), p: Projectile = { pid: 1, kind: 'frag', by: '', pos: { x: 6, y: 1.2, z: 0 }, vel: { x: 1, y: 0, z: 0.4 }, fuse: 99, rest: false };
    w.mc.place(15);
    const cloud = w.mc.hang({ pos: { x: 3, y: 0.2, z: 0 } });
    for (let t = 15 + DT; t < 55; t += DT) {
      w.mc.place(t);
      const l = w.mc.leapt(t - DT, t);
      if (l?.has(p.pos)) (p.pos.x += l.by.x), (p.pos.y += l.by.y), (p.pos.z += l.by.z);
      stepProjectile(w.world, p, DT);
      w.mc.drift([cloud]);
      expect(w.mc.aboard(p.pos), `at ${t.toFixed(2)} ${JSON.stringify(w.mc.local(0, p.pos))}`).toBe(true);
    }
    expect(p.pos.y).toBeLessThan(-6.5);
    expect(cloud.pos).toMatchObject({ x: 3, y: -6.8, z: 0 });
    // what falls in the tunnel is found on the platform it comes to
    w.mc.place(38);
    const at = w.mc.movers[0]!.at, f = w.mc.firm({ x: at.x + 5, y: at.y, z: 0.4 });
    expect(f).toMatchObject({ y: -7, z: 2.25 });
    expect(f.x).toBeCloseTo(5, 5);
  });
});
