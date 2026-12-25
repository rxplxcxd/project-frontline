import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { MEDS, PLATE, THROW_RECOVER, THROW_WINDUP, type PlayerInput } from '@frontline/game-core';
import { InHand } from '../../apps/game-client/src/game/inHand';
import type { HoldState } from '../../apps/game-client/src/engine/viewmodel';
import { field } from './field';
import { Loopback, type LineOptions, type Peer } from './loopback';

/** What the picture is told about the hands comes from the rules: when it begins, when it works, when it is given up. */
type Seen = { t: number; h: HoldState | null };
const alone = () => {
  const f = field(), hands = new InHand(), seen: Seen[] = [];
  const run = (n: number, i: Partial<PlayerInput> = {}): void => {
    for (let k = 0; k < n; k++) {
      f.step(i);
      const h = hands.at(f.me, f.m.time);
      seen.push({ t: f.m.time, h: h && { ...h } });
    }
  };
  Object.assign(f.me.gear.count, { bandage: 2, plate: 2, frag: 2, drink: 1 });
  f.me.lastDamageTime = 1e9;
  f.me.gear.armor = 0;
  return { ...f, hands, seen, run };
};
/** Every picture goes on from the last one by the time that has passed. */
const steady = (seen: Seen[], within: number): string[] =>
  seen.flatMap(({ t, h }, i) => {
    const l = seen[i - 1];
    if (!h || !l?.h || h.phase !== l.h.phase || h.item !== l.h.item) return [];
    const off = h.t - l.h.t - (t - l.t);
    return Math.abs(off) > within ? [`${t.toFixed(3)}: ${h.item} ${h.phase} goes from ${l.h.t.toFixed(3)} to ${h.t.toFixed(3)} in ${(t - l.t).toFixed(3)} s`] : [];
  });
const phases = (seen: Seen[]): string[] => seen.map((s) => (s.h ? `${s.h.item} ${s.h.phase}` : '-')).filter((x, i, a) => x !== a[i - 1]);

describe('what is in the hands, offline', () => {
  it('a bandage: from the first moment until the weapon is back', () => {
    const { me, run, seen } = alone();
    me.hp = 50;
    run(1, { heal: true, med: 0 });
    expect(seen.at(-1)!.h).toMatchObject({ item: 'bandage', phase: 'use' });
    run(130);
    expect(phases(seen)).toEqual(['bandage use', '-']);
    expect(steady(seen, 1e-6)).toEqual([]);
    const last = seen.filter((s) => s.h).at(-1)!;
    expect(last.h!.t).toBeGreaterThan(MEDS.bandage.time + 0.2);
    expect(me.hp).toBeGreaterThanOrEqual(80);
  });

  it('given up: gone at once, whatever has worked before', () => {
    const { me, run, seen } = alone();
    run(1, { equip: true });
    run(Math.ceil((PLATE.time + 0.3) * 60));
    expect(me.gear.armor).toBe(PLATE.armor);
    seen.length = 0;
    me.hp = 50;
    run(1, { heal: true, med: 0 });
    run(40);
    run(1, { fire: true });
    expect(seen.at(-1)!.h).toBeNull();
    run(30);
    expect(phases(seen)).toEqual(['bandage use', '-']);
    expect(me.gear.count.bandage).toBe(2);
  });

  it('a grenade: held ready, thrown, and the hands go back; a short press winds up first', () => {
    for (const held of [60, 1]) {
      const { run, seen, me } = alone();
      run(held, { throwing: true });
      run(90);
      expect(phases(seen), `${held} steps`).toEqual(['frag ready', 'frag throw', '-']);
      expect(steady(seen, 1e-6)).toEqual([]);
      const out = seen.find((s) => s.h?.phase === 'throw')!, first = seen[0]!, end = seen.filter((s) => s.h).at(-1)!;
      expect(out.h!.t).toBeLessThan(1 / 60 + 1e-6);
      expect(out.t - first.t).toBeCloseTo(Math.max(held / 60, THROW_WINDUP), 1);
      expect(end.h!.t).toBeGreaterThan(THROW_RECOVER - 0.03);
      expect(me.gear.count.frag).toBe(1);
    }
  });

  it('a grenade put away again is not thrown', () => {
    const { run, seen, me } = alone();
    run(30, { throwing: true });
    run(1, { throwing: true, slot: 1 });
    run(60, { slot: 1 });
    expect(phases(seen)).toEqual(['frag ready', '-']);
    expect(me.gear.count.frag).toBe(2);
  });

  it('whoever falls holds nothing', () => {
    const { run, me, hands, m } = alone();
    run(20, { throwing: true });
    me.alive = false;
    expect(hands.at(me, m.time)).toBeNull();
    me.alive = true;
    me.gear.ready = null;
    expect(hands.at(me, m.time)).toBeNull();
  });
});

describe('what is in the hands, online', () => {
  let net: Loopback | null = null;
  afterEach(() => {
    net?.close();
    net = null;
  });
  const one = (line: LineOptions): { n: Loopback; a: Peer; seen: Seen[] } => {
    const n = (net = new Loopback({})), a = n.join('alpha', line), hands = new InHand(), seen: Seen[] = [];
    n.join('bravo');
    expect(n.run(5, () => a.me?.alive)).toBe(true);
    n.run(2.5);
    for (const p of [a.me, a.there]) {
      Object.assign(p.gear.count, { bandage: 2, plate: 2, frag: 2 });
      p.gear.armor = 0;
    }
    a.play = () => {
      const h = hands.at(a.me, a.session.own.time);
      seen.push({ t: n.now / 1000, h: h && { ...h } });
    };
    return { n, a, seen };
  };
  // a picture may be up to a step of the rules early or late, and the clocks draw together slowly
  const STEP = 1 / 60 + 0.004;

  for (const line of [{ ping: 40 }, { ping: 180, jitter: 40, fps: 30 }, { ping: 90, jitter: 60, fps: 120 }])
    it(`everything runs through once and without a jump (${line.ping} ms, ${line.fps ?? 60} pictures)`, () => {
      const { n, a, seen } = one(line);
      a.press({ equip: true });
      n.run(PLATE.time + 0.7);
      expect(phases(seen)).toEqual(['-', 'plate use', '-']);
      expect(a.me.gear.armor).toBe(PLATE.armor);
      a.input.throwing = true;
      n.run(0.6);
      a.input.throwing = false;
      n.run(1.2);
      expect(phases(seen)).toEqual(['-', 'plate use', '-', 'frag ready', 'frag throw', '-']);
      expect(steady(seen, STEP)).toEqual([]);
      expect(a.there.gear.count.frag).toBe(1);
    });

  it('a clock that is set right in the middle of it changes nothing', () => {
    const { n, a, seen } = one({ ping: 60 });
    a.press({ equip: true });
    n.run(0.7);
    const s = a.session as unknown as { clockOffset: number; match: { time: number } }, before = s.match.time;
    s.clockOffset += 5;
    n.run(0.1);
    expect(s.match.time - before).toBeGreaterThan(4.5);
    n.run(PLATE.time);
    expect(phases(seen)).toEqual(['-', 'plate use', '-']);
    expect(steady(seen.slice(0, -1), STEP)).toEqual([]);
  });
});
