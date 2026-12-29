import { describe, expect, it } from 'vitest';
import { emptyPlayerInput, front, getMap, lean, listing, Match, OPERATIONS, selectScenario, sideOf, waveAt, type MachineState, type PlayerState, type StormDef } from '@frontline/game-core';

const MAP = getMap('blackwater'), I = MAP.machines!.findIndex((d) => d.kind === 'storm'), D = MAP.machines![I] as StormDef, DT = 1 / 60;
const BREAK = D.first;

const game = (op = 'low_tide') => new Match(MAP, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 5, scenario: { ...selectScenario('blackwater', 'tdm', 1), operation: OPERATIONS.find((o) => o.id === op)! } });

/** A match on the ship with one player and nobody else, shortly before a wave. */
function aboard(at: { x: number; y: number; z: number }, from: number, op?: string): { m: Match; p: PlayerState; go: (secs: number, each?: () => void, inp?: object) => void } {
  const m = game(op), p = m.addPlayer({ id: 'me', name: 'Me', isBot: false, primary: 'kv7' });
  m.open();
  m.step(DT);
  m.time = from;
  let seq = 1;
  Object.assign(p.move.pos, at);
  Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
  p.protectUntil = 0;
  return {
    m, p, go: (secs, each, inp = {}) => {
      for (let i = 0; i < Math.round(secs / DT); i++) {
        p.input = { ...emptyPlayerInput(), seq: ++seq, slot: p.current, yaw: p.yaw, ...inp };
        m.step(DT);
        each?.();
      }
    },
  };
}
const st = (over: Partial<MachineState> = {}): MachineState => ({ a: 0, b: 0, t: 0, h: -9, ...over });

describe('the wave', () => {
  it('comes when the table says, and runs from the bow aft', () => {
    expect(waveAt(D, 0)).toEqual({ n: -1, at: BREAK - D.every, next: BREAK });
    expect(waveAt(D, BREAK + 1).n).toBe(0);
    expect(front(D, BREAK - 0.1)).toBeNull();
    expect(front(D, BREAK + 1)).toBeCloseTo(D.from - D.speed);
    expect(front(D, BREAK + Math.abs(D.to - D.from) / D.speed + 0.1)).toBeNull();
  });

  it('throws whoever stands in the open to the side it leans to, and hurts nobody', () => {
    const w = aboard({ x: 40, y: 0.02, z: 11.2 }, BREAK - 1);
    const from = w.p.move.pos.z, hp = w.p.hp;
    w.go(6);
    expect(w.p.move.pos.z - from).toBeGreaterThan(1.8);
    expect(Math.abs(w.p.move.pos.x - 40)).toBeLessThan(0.1);
    expect(w.p.alive && w.p.hp === hp).toBe(true);
  });

  it('does nothing to those behind something, below deck, or beyond where it runs out', () => {
    // behind bay F in the centre lane's row, in the hold, on the apron
    for (const at of [{ x: 42.2, y: 0.02, z: 8 }, { x: 20, y: -5.98, z: 0 }, { x: -46, y: 0.02, z: 2.5 }]) {
      const w = aboard(at, BREAK - 1), from = { ...w.p.move.pos };
      w.go(6);
      expect(Math.hypot(w.p.move.pos.x - from.x, w.p.move.pos.z - from.z), JSON.stringify(at)).toBeLessThan(0.05);
    }
  });

  it('takes nobody over the rail, wherever they stand on the walkways', () => {
    for (const [x, z] of [[30, 13.2], [30, -13.2], [66, 12.5], [79, 0], [8, 12]] as const) {
      const w = aboard({ x, y: x > 62 ? 2.42 : 0.02, z }, BREAK - 1);
      w.go(6);
      expect(w.p.alive && w.p.move.pos.y > -0.1, `${x},${z}`).toBe(true);
    }
  });
});

describe('the list', () => {
  it('leans to one side after a wave and comes up again; before that it only rolls', () => {
    for (let t = 0; t < BREAK - 20; t += 0.5) expect(Math.abs(lean(D, st(), t))).toBeLessThan(0.027);
    for (let t = BREAK - 6; t < BREAK; t += 0.1) expect(Math.abs(lean(D, st(), t))).toBeLessThan(0.071);
    expect(listing(D, st(), BREAK + 20)).toEqual({ k: 1, side: 1 });
    expect(lean(D, st(), BREAK + 20)).toBeGreaterThan(0.07);
    expect(listing(D, st(), BREAK + D.lean.secs + 10).k).toBe(0);
    expect(listing(D, st(), BREAK + D.every + 20).side).toBe(-1);
  });

  it('never jerks: not at a wave, not when it comes up, not when the pumps start', () => {
    let was = lean(D, st(), 0);
    for (let t = DT; t < BREAK + D.every + 60; t += DT) {
      const on = t > BREAK + 12, k = lean(D, st(on ? { a: 0, b: 1, h: 0, t: BREAK + 12 } : {}), t);
      expect(Math.abs(k - was), String(t)).toBeLessThan(0.0022);
      was = k;
    }
  });

  it('puts water on the low side of the hold only, deepest at its wall, and who wades is slower', () => {
    const w = aboard({ x: 20, y: -5.98, z: 9.9 }, BREAK + 15);
    w.m.machines!.place(w.m.time);
    const wet = (z: number) => w.m.machines!.wet({ x: 20, y: -6, z });
    expect(wet(10.4)).toBeCloseTo(0.59, 1);
    expect(wet(10.4)).toBeGreaterThan(wet(8));
    expect(wet(2)).toBe(0);
    expect(wet(-10)).toBe(0);
    expect(w.m.machines!.weather({ x: 20, y: -6, z: 10 }, 1.8).slow).toBeLessThan(0.65);
    expect(w.m.machines!.weather({ x: 20, y: -6, z: 0 }, 1.8).slow).toBe(1);
    // on a crate one stands dry
    expect(w.m.machines!.weather({ x: 20, y: -4.8, z: 10 }, 1.8).slow).toBe(1);
  });
});

describe('the ballast pumps', () => {
  it('turn the side round from the next wave on and take the water out sooner, once for each wave', () => {
    const w = aboard({ x: -64.9, y: 0.02, z: -3.2 }, BREAK + 10), mc = w.m.machines!;
    w.p.yaw = Math.PI / 2;
    w.go(0.2);
    expect(mc.near(w.p)?.i).toBe(I);
    expect(mc.free(I)).toBe(true);
    const before = [0, 1, 2].map((n) => sideOf(mc.state[I]!, n));
    w.go(3.4, undefined, { take: true });
    expect(mc.free(I)).toBe(false);
    const s = mc.state[I]!;
    expect(sideOf(s, 0)).toBe(before[0]);
    expect([1, 2].map((n) => sideOf(s, n))).toEqual(before.slice(1).map((x) => -x));
    expect(listing(D, s, BREAK + D.lean.secs - D.lean.pumped + 10).k).toBe(0);
    // over the line it is the same
    const far = game().machines!;
    far.read(JSON.parse(JSON.stringify(mc.wire())));
    const { t, ...rest } = s;
    expect(far.state[I]).toMatchObject(rest);
    expect(far.state[I]!.t).toBeCloseTo(t, 2);
    w.m.time = BREAK + D.every - 20;
    w.go(0.1);
    expect(mc.free(I)).toBe(false);
    w.m.time = BREAK + D.every + 1;
    w.go(0.1);
    expect(mc.free(I)).toBe(true);
  });
});

describe('what breaks loose', () => {
  const box = MAP.machines!.findIndex((d) => d.id === 'loose_box');

  it('goes two metres with a wave, and back with the next', () => {
    const w = aboard({ x: -66, y: 0.02, z: -7 }, BREAK - 1), at = () => w.m.machines!.of[box]![0]!.at.x, from = at();
    w.go(2);
    expect(at()).toBeCloseTo(from, 5);
    w.go(6);
    expect(at()).toBeCloseTo(from - 2, 5);
    w.m.time = BREAK + D.every - 1;
    w.go(8);
    expect(at()).toBeCloseTo(from, 5);
  });

  it('waits for somebody in its way instead of crushing them', () => {
    const w = aboard({ x: 0.1, y: 0.02, z: 7.6 }, BREAK - 1), hp = w.p.hp;
    // (sheltered by the container itself)
    w.go(9);
    expect(w.p.hp).toBe(hp);
    expect(w.m.machines!.state[box]!.h).toBeGreaterThanOrEqual(0);
    Object.assign(w.p.move.pos, { x: -10, z: 0 });
    w.go(3);
    expect(w.m.machines!.state[box]).toMatchObject({ a: 1, b: 1 });
  });
});

describe('calm weather', () => {
  it('has no wave that breaks over the bow: a wake rolls the ship, and less water stands in the hold', () => {
    const w = aboard({ x: 40, y: 0.02, z: 11.2 }, BREAK - 1, 'salt_line'), mc = w.m.machines!, d = mc.defs[I] as StormDef, from = { ...w.p.move.pos }, box = mc.of[mc.defs.findIndex((o) => o.id === 'loose_box')]![0]!, was = box.at.x;
    expect(mc.exposed(w.p.move.pos, 1.8)).toBe(false);
    w.go(8, () => expect(front(d, w.m.time)).toBeNull());
    expect(Math.hypot(w.p.move.pos.x - from.x, w.p.move.pos.z - from.z)).toBeLessThan(0.01);
    expect(box.at.x).toBe(was);
    w.go(10);
    expect(mc.wet({ x: 20, y: -6, z: 10.4 })).toBeGreaterThan(0.3);
    expect(mc.wet({ x: 20, y: -6, z: 10.4 })).toBeLessThan(0.4);
    expect(lean(d, mc.state[I]!, w.m.time, 0.3)).toBeLessThan(0.062);
  });

  it('is what the weather of the match says', () => {
    const wake = Object.fromEntries(OPERATIONS.filter((o) => o.map === 'blackwater').map((o) => [o.variant, !!(game(o.id).machines!.defs[I] as StormDef).wake]));
    expect(wake).toEqual({ storm_night: false, overcast_day: false, fog_dawn: true, clear_dusk: true, clear_night: true });
  });
});
