import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { INTERP_DELAY, MEDS, PLATE, THROW_RECOVER, type MantleState, type PlayerInput, type ZipState } from '@frontline/game-core';
import { InHand } from '../../apps/game-client/src/game/inHand';
import type { HoldState } from '../../apps/game-client/src/engine/viewmodel';
import { Loopback, type LineOptions } from './loopback';

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

/** What there is to see of somebody at one moment: as the server has it, or as another player is shown it. */
interface Look {
  t: number;
  x: number; y: number; z: number;
  eye: number;
  over: MantleState | null;
  ladder: boolean;
  zip: ZipState | null;
  sprint: boolean;
  hold: HoldState | null;
}

/** Alpha does something on the server's word; bravo watches from the same map. */
const watch = (line: LineOptions, map = 'dead_freight') => {
  const n = (net = new Loopback({ map })), a = n.join('alpha', { ping: 60 }), b = n.join('bravo', line);
  expect(n.run(5, () => a.me?.alive && b.me?.alive)).toBe(true);
  n.run(2.5);
  // (whoever is far off is not sent)
  (n.room as unknown as { relevance: { visibleTo: () => Set<string> } }).relevance.visibleTo = () => new Set(['alpha', 'bravo']);
  const truth: Look[] = [], seen: Look[] = [], sim = n.room.simulate.bind(n.room), its = new InHand(), shown = new InHand();
  const look = (p: typeof a.me, t: number, hands: InHand, now: number): Look => {
    const m = p.move, hold = hands.at(p, now);
    return { t, ...m.pos, eye: m.eye, over: m.mantle && { ...m.mantle }, ladder: m.ladder, zip: m.zip && { ...m.zip }, sprint: m.sprinting, hold: hold && { ...hold } };
  };
  n.room.simulate = () => {
    sim();
    const t = n.room.match.time;
    truth.push(look(a.there, t, its, t));
  };
  b.play = () => {
    const s = b.session as unknown as { serverNow(): number; match: { time: number } };
    const p = b.session.players.get('alpha')!;
    seen.push(look(p, s.serverNow() - INTERP_DELAY - 1 / b.o.fps, shown, s.match.time));
  };
  const put = (x: number, y: number, z: number, yaw: number): void => {
    for (const p of [a.there, a.me]) Object.assign(p.move.pos, { x, y, z }), Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
    a.input.yaw = yaw;
    n.run(0.6);
    truth.length = seen.length = 0;
  };
  return { n, a, b, truth, seen, put };
};
const phases = (l: Look[]): string[] => l.map((s) => (s.hold ? `${s.hold.item} ${s.hold.phase}` : '-')).filter((x, i, all) => x !== all[i - 1]);
const LINES: LineOptions[] = [{ ping: 40 }, { ping: 180, jitter: 40, fps: 30 }, { ping: 90, jitter: 60, fps: 120 }];

/** The moments of `seen` beside what was true then. */
const beside = (seen: Look[], truth: Look[]): [Look, Look][] => seen.flatMap((s) => {
  const i = truth.findIndex((x) => x.t >= s.t);
  return i < 1 ? [] : [[s, truth[i]!] as [Look, Look]];
});

describe.each(LINES)('others, as one is shown them ($ping ms, $fps pictures)', (line) => {
  it('getting over something: the same movement at the same moment, with the eyes where they are', () => {
    const { n, a, truth, seen, put } = watch(line);
    // the first obstacle one gets over: found by trying
    const boxes = n.room.match.world.boxes.filter((b) => b.max.y - b.min.y > 0.8 && b.max.y - b.min.y < 1.15 && Math.abs(b.min.y) < 0.05 && b.max.x - b.min.x > 1 && b.max.z - b.min.z < 1.2);
    let over = false;
    for (const b of boxes.slice(0, 40)) {
      put((b.min.x + b.max.x) / 2, 0.01, b.min.z - 1.1, 0);
      Object.assign(a.input, { fwd: 1 } as Partial<PlayerInput>);
      n.run(0.12);
      a.press({ jump: true });
      over = n.run(0.5, () => !!a.there.move.mantle);
      n.run(over ? 1.2 : 0);
      a.input.fwd = 0;
      if (over) break;
    }
    expect(over).toBe(true);
    const both = beside(seen, truth), at = both.filter(([s, t]) => s.over && t.over);
    expect(at.length).toBeGreaterThan(5);
    for (const [s, t] of at) {
      expect(Math.abs(s.over!.t - t.over!.t)).toBeLessThan(0.045);
      expect(Math.hypot(s.over!.toX - t.over!.toX, s.over!.toZ - t.over!.toZ, s.over!.topY - t.over!.topY)).toBeLessThan(0.02);
      expect(s.over!.vault).toBe(t.over!.vault);
      expect(Math.abs(s.y + s.eye - t.y - t.eye)).toBeLessThan(0.16);
    }
  });

  it('a ladder, a rope and a sprint are known as such', () => {
    const { n, a, truth, seen, put } = watch(line);
    /** From when to when it was so, on both sides. */
    const alike = (is: (l: Look) => boolean): void => {
      const [s0, t0] = [seen, truth].map((l) => l.filter(is)) as [Look[], Look[]];
      expect(t0.length).toBeGreaterThan(10);
      expect(Math.abs(s0[0]!.t - t0[0]!.t)).toBeLessThan(0.06);
      expect(Math.abs(s0.at(-1)!.t - t0.at(-1)!.t)).toBeLessThan(0.06);
    };
    put(-43.6, 0.01, 18.6, Math.PI / 2);
    a.input.fwd = 1;
    n.run(2);
    a.input.fwd = 0;
    a.press({ jump: true });
    n.run(1.2);
    alike((l) => l.ladder);
    put(-39.5, 12.61, 17.1, Math.atan2(41, -29.8));
    a.press({ jump: true });
    n.run(6);
    alike((l) => !!l.zip);
    const [s, t] = [seen, truth].map((l) => l.find((x) => x.zip)!.zip!) as [ZipState, ZipState];
    expect(Math.hypot(s.ax - t.ax, s.ay - t.ay, s.az - t.az, s.bx - t.bx, s.by - t.by, s.bz - t.bz)).toBeLessThan(0.02);
    put(-46, 0.01, 0, 0);
    Object.assign(a.input, { fwd: 1, sprint: true });
    n.run(0.7);
    a.input.sprint = false;
    n.run(0.5);
    alike((l) => l.sprint);
  });

  it('plate, bandage and grenade: which one, since when, and the way back to the weapon', () => {
    const { n, a, truth, seen } = watch(line);
    Object.assign(a.there.gear.count, { bandage: 2, plate: 2, frag: 2 });
    Object.assign(a.me.gear.count, { bandage: 2, plate: 2, frag: 2 });
    a.there.gear.armor = a.me.gear.armor = 0;
    a.there.hp = a.me.hp = 50;
    a.there.lastDamageTime = 1e9;
    n.run(0.3);
    a.press({ equip: true });
    n.run(PLATE.time + 0.8);
    a.press({ heal: true, med: 0 });
    n.run(MEDS.bandage.time + 0.8);
    a.input.throwing = true;
    n.run(0.7);
    a.input.throwing = false;
    n.run(THROW_RECOVER + 0.6);
    const want = ['-', 'plate use', '-', 'bandage use', '-', 'frag ready', 'frag throw', '-'];
    expect(phases(truth)).toEqual(want);
    expect(phases(seen)).toEqual(want);
    for (const [s, t] of beside(seen, truth)) if (s.hold && t.hold && s.hold.phase === t.hold.phase) expect(Math.abs(s.hold.t - t.hold.t), `${s.hold.item} ${s.hold.phase} ${t.hold.t}`).toBeLessThan(0.06);
    // no jump while it goes on
    seen.forEach((s, i) => {
      const l = seen[i - 1];
      if (s.hold && l?.hold && s.hold.phase === l.hold.phase) expect(Math.abs(s.hold.t - l.hold.t - (s.t - l.t))).toBeLessThan(0.03);
    });
  });
});
