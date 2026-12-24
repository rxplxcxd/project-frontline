import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { reloadPhase, SLIP_TIME } from '@frontline/game-core';
import { Loopback, type LineOptions } from './loopback';

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

/** Two players in a match, both alive; nobody else. */
const two = (line: LineOptions = {}, o: ConstructorParameters<typeof Loopback>[0] = {}) => {
  const n = (net = new Loopback(o)), a = n.join('alpha', line), b = n.join('bravo', line);
  expect(n.run(5, () => a.me?.alive && b.me?.alive)).toBe(true);
  n.run(2.5); // (protection at the start is over)
  return { n, a, b };
};

describe('online: the body and the hands', () => {
  it('everybody is told how their own body does, and nothing about anybody else', () => {
    const { n, a, b } = two();
    Object.assign(a.there.body, { effort: 0.5, stress: 0.8, cold: 0.3, tense: n.room.match.time + 9 });
    n.run(0.3);
    expect(a.me.body.stress).toBeGreaterThan(0.7);
    expect(Math.abs(a.me.body.stress - a.there.body.stress)).toBeLessThan(0.05);
    expect(Math.abs(a.me.body.effort - a.there.body.effort)).toBeLessThan(0.05);
    expect(Math.abs(a.me.body.cold - a.there.body.cold)).toBeLessThan(0.02);
    expect(b.me.body.stress).toBeLessThan(0.05);
    for (const [p, other] of [[a, 'bravo'], [b, 'alpha']] as const) for (const s of p.snaps) for (const x of s.players) if (x.id === other) expect(x.bd).toBeUndefined();
  });

  it.each([[0, 0, 60], [60, 0, 60], [60, 20, 30], [180, 40, 120]])('ping %i ms, jitter %i ms, %i pictures a second: a magazine that slips does so for the player as on the server', (ping, jitter, fps) => {
    const { n, a, b } = two({ ping, jitter, fps }, { slips: 99 });
    for (const again of [0, 0.12]) {
      const w = a.me.weapons[0]!, t = a.there.weapons[0]!;
      a.me.weapons[0]!.mag = a.there.weapons[0]!.mag = 5;
      a.there.body.slipped = -99;
      const calm = setAfraid(a.there, n), from = n.now;
      a.press({ reload: true });
      // both ends: when the magazine slips, and when the weapon is loaded
      const seen = { slip: 0, done: 0, slipT: 0, doneT: 0, pushed: false };
      n.run(5, () => {
        calm();
        const mine = reloadPhase(w, a.session.time), its = reloadPhase(t, n.room.match.time);
        if (mine.slip > 0 && !seen.slip) seen.slip = n.now;
        if (its.slip > 0 && !seen.slipT) seen.slipT = n.now;
        if (again && seen.slip && !seen.pushed && n.now > seen.slip + again * 1000) (a.press({ reload: true }), (seen.pushed = true));
        if (seen.slip && !w.reloading && !seen.done) seen.done = n.now;
        if (seen.slipT && !t.reloading && !seen.doneT) seen.doneT = n.now;
        return !!seen.done && !!seen.doneT;
      });
      const took = (seen.done - from) / 1000 - w.def.reloadTime, took2 = (seen.doneT - from - ping / 2) / 1000 - w.def.reloadTime;
      expect(seen.slip).toBeGreaterThan(0);
      expect(took).toBeGreaterThan(again ? 0.15 : SLIP_TIME - 0.03);
      expect(took).toBeLessThan((again ? 0.35 : SLIP_TIME) + 0.06 + 1 / fps);
      expect(Math.abs(took - took2)).toBeLessThan(0.05 + (jitter + 1000 / fps) / 1000);
      expect([w.mag, w.reserve]).toEqual([t.mag, t.reserve]);
      expect(w.mag).toBe(w.def.magSize);
      n.run(0.5);
    }
    // nobody else hears that the hands failed
    expect(b.snaps.flatMap((s) => s.ev).filter((e) => e.t === 'reload' && e.slip)).toHaveLength(0);
  });
});

describe('online: the weapon', () => {
  it.each([['kv7', 60, 20, 30], ['vx9', 60, 60, 45], ['vx9', 200, 80, 60], ['sr3', 120, 40, 30], ['m12', 60, 20, 60], ['lr50', 120, 60, 120]])('%s at ping %i ms, jitter %i ms and %i pictures a second: what is fired here is fired there, and the rounds that are left are the same', (primary, ping, jitter, fps) => {
    const { n, a } = two({ primary, ping, jitter, fps });
    let there = 0;
    const m = n.room.match, drain = m.drainEvents.bind(m);
    m.drainEvents = () => {
      const e = drain();
      there += e.filter((x) => x.t === 'shot' && x.id === 'alpha').length;
      return e;
    };
    a.events.length = 0;
    const w = a.me.weapons[0]!, t = a.there.weapons[0]!;
    for (const [hold, rest] of [[0.7, 0.4], [0.05, 0.3], [0.05, 1.1], [0.7, 0.4], [1.2, 0.4]] as const) {
      a.input.fire = true;
      n.run(hold);
      a.input.fire = false;
      n.run(rest);
    }
    n.run(0.6);
    const here = a.events.filter((e) => e.t === 'shot' && e.id === 'alpha').length;
    expect(here).toBeGreaterThan(primary === 'lr50' ? 1 : 3);
    expect(there).toBe(here);
    if (!w.reloading) a.press({ reload: true });
    n.run(6);
    expect([w.mag, w.reserve]).toEqual([t.mag, t.reserve]);
    expect(w.mag).toBe(w.def.magSize);
  });
});

/** Keeps somebody as afraid as one can be. */
function setAfraid(p: { body: { stress: number; tense: number } }, n: Loopback): () => void {
  return () => void Object.assign(p.body, { stress: 1, tense: n.room.match.time + 1 });
}
