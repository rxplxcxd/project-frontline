import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { emptyPlayerInput, selectScenario, sideOf, trainAt, waveAt, type HouseDef, type StormDef, type TrainDef } from '@frontline/game-core';
import { Loopback, type LineOptions, type Peer } from './loopback';

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

const def = (): TrainDef => net!.room.match.machines!.defs.find((d) => d.kind === 'train') as TrainDef;
const start = (a: LineOptions, b: LineOptions, map = 'dead_freight', date?: number): [Peer, Peer] => {
  const n = (net = new Loopback({ map, date })), p = n.join('alpha', a), q = n.join('bravo', b);
  expect(n.run(5, () => p.me?.alive && q.me?.alive)).toBe(true);
  n.run(2);
  // (ten trains take longer than a match)
  for (const r of [n.room.match, ...[p, q].map((x) => (x.session as unknown as { match: typeof n.room.match }).match)]) r.timeLimit = 1e6;
  (n.room as unknown as { relevance: { visibleTo: () => Set<string> } }).relevance.visibleTo = () => new Set(['alpha', 'bravo']);
  for (const x of [p, q]) x.there.hp = 1e5;
  return [p, q];
};
/** Puts somebody somewhere on both ends of the line. */
const put = (p: Peer, x: number, y: number, z: number, yaw: number): void => {
  for (const q of [p.there, p.me]) {
    Object.assign(q.move.pos, { x, y, z });
    Object.assign(q.move.vel, { x: 0, y: 0, z: 0 });
    q.move.mantle = null;
    q.move.on = -1;
  }
  p.input = { ...emptyPlayerInput(), yaw };
};
const worst = (p: Peer): { corrected: number } => p.session as unknown as { corrected: number };

describe('a train, with the server 150 ms away', () => {
  it('is in the same place for both ends', () => {
    const [p] = start({ ping: 150, jitter: 20 }, { ping: 40 }), m = net!.room.match;
    net!.run(trainAt(def(), m.time).at - m.time);
    // what the player sees when their input leaves is what the server has when it gets there
    const seen: { seq: number; x: number }[] = [], there: { seq: number; x: number }[] = [];
    const mv = p.session.machines!.movers[0]!;
    p.play = () => void seen.push({ seq: p.there.lastSeq, x: mv.at.x });
    net!.run(4);
    void there;
    const now = m.machines!.movers[0]!.at.x, ahead = mv.at.x - now;
    // (half the way there and back, and the time inputs wait on the other side)
    expect(ahead).toBeGreaterThan(def().speed * 0.06);
    expect(ahead).toBeLessThan(def().speed * 0.22);
  });

  it.each([{ ping: 150, jitter: 0, fps: 60 }, { ping: 150, jitter: 30, fps: 30 }, { ping: 60, jitter: 10, fps: 120 }, { ping: 230, jitter: 30, fps: 30 }])('ten trains: on and off, jumping, shooting; $ping ms, $fps pictures', (line) => {
    const [p, q] = start(line, { ping: 40 }), m = net!.room.match, d = def(), z = d.tracks[0]!.z;
    const log: string[] = [];
    let rode = 0, shots = 0;
    for (let n = 0; n < 10; n++) {
      const k = Math.ceil((m.time + 6 - d.first) / d.every), at = d.first + k * d.every, dir = k % 2 ? -1 : 1;
      const meet = [6, 9, 14, 17][n % 4]!, x = dir * -meet, flat = m.machines!.movers[2]!;
      net!.run(Math.max(0, at - m.time));
      p.there.hp = q.there.hp = 1e5;
      put(p, x, 0.02, z - 2.1, 0);
      put(q, x + dir * 6, 0.02, z - 6, 0);
      // between the first two crates of the flat wagon
      expect(net!.run(30, () => flat.on && flat.turn * (x - flat.at.x) < -0.9 && Math.abs(x - flat.at.x) < 2)).toBe(true);
      worst(p).corrected = 0;
      // up onto it
      p.input.fwd = 1;
      p.press({ jump: true });
      const up = net!.run(2.2, () => p.there.move.on >= 0 && !p.there.move.mantle);
      p.input.fwd = 0;
      if (!up) {
        log.push(`${n} missed at ${p.there.move.pos.x.toFixed(1)}, ${p.there.move.pos.z.toFixed(1)}; ${m.machines!.movers.filter((v) => v.on && Math.abs(v.at.x - x) < 12).map((v) => (v.at.x - x).toFixed(1))}, ${p.there.move.struck} ${p.there.alive} hp${p.there.hp.toFixed(0)}`);
        continue;
      }
      net!.run(0.8);
      const rel = p.there.move.pos.x - m.machines!.movers[p.there.move.on]!.at.x;
      // walks a step, jumps, shoots
      p.input.right = n % 2 ? 0.5 : -0.5;
      net!.run(0.25);
      p.input.right = 0;
      p.press({ jump: true });
      net!.run(0.9);
      const mag = p.there.weapons[p.there.current]!.mag;
      p.input.fire = true;
      net!.run(0.5);
      p.input.fire = false;
      net!.run(0.6);
      shots += mag - p.there.weapons[p.there.current]!.mag;
      if (p.there.move.on >= 0) rode++;
      void rel;
      // what the other one is shown stands on the same boards
      const seen = q.session.players.get('alpha')!, on = seen.move.on;
      if (on >= 0) {
        const mv = q.session.machines!.movers[on]!, a = seen.move.pos.x - mv.show.x, b = p.there.move.pos.x - m.machines!.movers[p.there.move.on]!.at.x;
        if (Math.abs(a - b) > 0.05) log.push(`${n} seen ${a.toFixed(2)} beside ${b.toFixed(2)}`);
      } else log.push(`${n} not seen riding; ${p.there.move.on} ${p.there.move.onGround} ${p.there.move.pos.y.toFixed(2)}, seen ${seen.move.pos.y.toFixed(2)} ${seen.alive}`);
      // and off again, to the south
      p.input.yaw = Math.PI;
      p.input.fwd = 1;
      net!.run(1.6);
      p.input.fwd = 0;
      net!.run(0.8);
      if (worst(p).corrected > 0.1) log.push(`${n} corrected by ${worst(p).corrected.toFixed(2)}`);
      const e = Math.hypot(p.me.move.pos.x - p.there.move.pos.x, p.me.move.pos.z - p.there.move.pos.z);
      if (e > 0.05) log.push(`${n} apart by ${e.toFixed(2)}`);
    }
    expect(log).toEqual([]);
    expect(rode).toBe(10);
    expect(shots).toBeGreaterThan(20);
  }, 120000);
});

describe('a wave over the ship, with a slow line', () => {
  // a week in which this mode is played in the storm
  const WEEK = 7 * 864e5, STORM = ['low_tide', 'grey_ledger'];
  const date = (() => {
    const real = Date.now;
    try {
      for (let k = 0; k < 40; k++) {
        const t = 1.7e12 + k * WEEK;
        Date.now = () => t;
        if (STORM.includes(selectScenario('blackwater', 'tdm').operation.id)) return t;
      }
    } finally {
      Date.now = real;
    }
    throw new Error('never a storm');
  })();

  it.each([{ ping: 150, jitter: 0, fps: 60 }, { ping: 200, jitter: 30, fps: 30 }, { ping: 60, jitter: 10, fps: 120 }])('takes one along without a jerk, three waves in turn; $ping ms, $fps pictures', (line) => {
    const [p, q] = start(line, { ping: 40 }, 'blackwater', date), m = net!.room.match, mc = m.machines!, i = mc.defs.findIndex((d) => d.kind === 'storm'), d = mc.defs[i] as StormDef;
    expect(d.wake).toBeUndefined();
    const log: string[] = [];
    for (let n = 0; n < 3; n++) {
      const w = waveAt(d, m.time), side = sideOf(mc.state[i]!, w.n + 1);
      net!.run(w.next - 1 - m.time);
      p.there.hp = q.there.hp = 1e5;
      put(p, 34, 0.02, 11 * side, 0);
      put(q, 20, 0.02, 11 * side, 0);
      // stands, walks into it, and jumps while it pulls
      if (n) p.input.fwd = 1;
      net!.run(0.5);
      worst(p).corrected = 0;
      const from = p.there.move.pos.z;
      net!.run(1 + 0.5 + (d.from - 34) / d.speed - 0.4);
      if (n === 2) p.press({ jump: true });
      let gap = 0;
      p.play = () => void (gap = Math.max(gap, Math.abs((q.session.players.get('alpha')?.move.pos.z ?? 0) - p.there.move.pos.z)));
      net!.run(2.4);
      p.play = null as never;
      p.input.fwd = 0;
      net!.run(1);
      const went = (p.there.move.pos.z - from) * side;
      if (!n && (went < 1.2 || went > 4.5)) log.push(`${n} went ${went.toFixed(2)}`);
      if (worst(p).corrected > 0.1) log.push(`${n} corrected by ${worst(p).corrected.toFixed(2)}`);
      const e = Math.hypot(p.me.move.pos.x - p.there.move.pos.x, p.me.move.pos.z - p.there.move.pos.z), s = q.session.players.get('alpha')!.move.pos.z - p.there.move.pos.z;
      if (e > 0.05 || Math.abs(s) > 0.05) log.push(`${n} apart by ${e.toFixed(2)}, seen ${s.toFixed(2)}`);
      if (gap > 2.5) log.push(`${n} shown ${gap.toFixed(2)} away`);
    }
    expect(log).toEqual([]);
  }, 120000);
});

describe('what Deepwater does, with a slow line', () => {
  // the week's weather depends on the date: one of the coming weeks has the night
  const date = (() => {
    const real = Date.now;
    try {
      for (let w = 0; w < 60; w++) {
        const t = 1.7e12 + w * 7 * 864e5;
        Date.now = () => t;
        if (selectScenario('deepwater', 'tdm').operation.variant === 'clear_night') return t;
      }
    } finally {
      Date.now = real;
    }
    throw new Error('never a night');
  })();
  const no = (m: { machines: { defs: readonly { id: string }[] } | null }, id: string) => m.machines!.defs.findIndex((d) => d.id === id);

  it.each([{ ping: 150, jitter: 0, fps: 60 }, { ping: 200, jitter: 30, fps: 30 }])('the bridge goes for everybody at the same moment, and holds whoever is on it until then; $ping ms, $fps pictures', (line) => {
    const [p, q] = start(line, { ping: 40 }, 'deepwater', date), m = net!.room.match, mc = m.machines!, i = no(m, 'bridge');
    put(p, -6, 0.02, 0, 0);
    put(q, 24, 0.02, -4, 0);
    net!.run(1);
    worst(p).corrected = 0;
    mc.use(i, 'bravo', m);
    // walks to and fro while it sags
    p.input.yaw = Math.PI / 2;
    for (let k = 0; k < 4; k++) {
      p.input.fwd = k % 2 ? -1 : 1;
      net!.run(2);
    }
    p.input.fwd = 0;
    net!.run(2);
    expect(p.there.move.pos.y).toBeLessThan(-0.1);
    expect(worst(p).corrected).toBeLessThan(0.1);
    expect(Math.hypot(p.me.move.pos.x - p.there.move.pos.x, p.me.move.pos.z - p.there.move.pos.z)).toBeLessThan(0.05);
    for (const x of [p, q]) expect(x.session.machines!.state[i]!.t).toBeCloseTo(mc.state[i]!.t, 1);
    // gone
    net!.run(3);
    for (const x of [p, q]) expect(x.session.machines!.movers.filter((v) => v.id.startsWith('bridge')).every((v) => !v.on)).toBe(true);
    expect(p.there.move.pos.y).toBeLessThan(-1);
  }, 60000);

  it('a light on the weapon and a blackout reach the other end', () => {
    const [p, q] = start({ ping: 150, jitter: 20 }, { ping: 40 }, 'deepwater', date), m = net!.room.match, i = no(m, 'power');
    expect(m.weather!.dark).toBeGreaterThan(0.5);
    put(p, -40, 0.02, 3, 0);
    put(q, -36, 0.02, 3, 0);
    p.input.lamp = true;
    net!.run(1);
    expect(p.there.lamp).toBe(true);
    expect(q.session.players.get('alpha')!.lamp).toBe(true);
    expect(p.session.players.get('bravo')!.lamp).toBe(false);
    p.input.lamp = false;
    m.machines!.use(i, 'bravo', m);
    net!.run(1);
    expect(q.session.players.get('alpha')!.lamp).toBe(false);
    for (const x of [p, q]) expect(x.session.machines!.state[i]!.a).toBe(1);
  }, 60000);
});

describe('what the casino does, with a slow line', () => {
  const no = (id: string) => net!.room.match.machines!.defs.findIndex((d) => d.id === id);
  it.each([{ ping: 150, jitter: 0, fps: 60 }, { ping: 200, jitter: 30, fps: 30 }])('shutters come down in the same place for both ends, whoever ducks under one or is in its way; $ping ms, $fps pictures', (line) => {
    const [p, q] = start(line, { ping: 40 }, 'high_stakes'), m = net!.room.match, mc = m.machines!, d = mc.defs[0] as HouseDef;
    // from now on the house is a moment before it grows suspicious
    Object.assign(mc.state[0]!, { a: 0, b: 0, t: m.time - d.open + 1.5 });
    put(p, -13, 0.02, 6.4, -Math.PI / 2);
    put(q, -20, 0.02, 12.4, Math.PI / 2);
    net!.run(1);
    for (const x of [p, q]) expect(x.session.machines!.state[0]!.t).toBeCloseTo(mc.state[0]!.t, 1);
    // half shut: walking stops at it, ducking gets through
    net!.run(6);
    worst(p).corrected = 0;
    p.input.fwd = 1;
    net!.run(2);
    expect(p.there.move.pos.x).toBeGreaterThan(-16);
    p.input.crouch = true;
    net!.run(2.5);
    expect(p.there.move.pos.x).toBeLessThan(-16.5);
    expect(worst(p).corrected).toBeLessThan(0.1);
    // and stands under the next one as it falls
    p.input = { ...emptyPlayerInput(), yaw: 0, crouch: true };
    put(p, -16, 0.02, 6.4, 0);
    p.input.crouch = true;
    net!.run(0.6);
    worst(p).corrected = 0;
    net!.run(d.open + d.suspect + 4 - (m.time - mc.state[0]!.t));
    expect(mc.house()!.phase).toBe('lockdown');
    expect(Math.abs(p.there.move.pos.x + 16)).toBeGreaterThan(0.3);
    expect(Math.hypot(p.me.move.pos.x - p.there.move.pos.x, p.me.move.pos.z - p.there.move.pos.z)).toBeLessThan(0.05);
    expect(worst(p).corrected).toBeLessThan(0.35);
    // a wall for shots at both ends
    for (const w of [m.world, ...[p, q].map((x) => (x.session as unknown as { match: typeof m }).match.world)]) expect(w.raycast({ x: -13, y: 1, z: 6.4 }, { x: -1, y: 0, z: 0 }, 6, 0)).not.toBeNull();
  }, 60000);

  it('the desk, a slot machine and the chandelier reach the other end', () => {
    const [p, q] = start({ ping: 150, jitter: 20 }, { ping: 40 }, 'high_stakes'), m = net!.room.match, mc = m.machines!;
    put(p, 10.4, 0.02, -4, 0);
    put(q, 0, 4.82, -8.6, 0);
    for (const id of ['chandelier', 'jackpot2']) mc.use(no(id), 'bravo', m);
    net!.run(5.5);
    for (const x of [p, q]) {
      const c = x.session.machines!;
      expect(c.state[no('jackpot2')]!.a).toBe(1);
      expect(c.of[no('chandelier')]![0]!.at.y).toBeCloseTo(mc.of[no('chandelier')]![0]!.at.y, 1);
    }
    expect(mc.of[no('chandelier')]![0]!.at.y).toBeLessThan(-3.5);
    mc.use(no('house'), 'bravo', m);
    net!.run(1);
    for (const x of [p, q]) expect(x.session.machines!.house()!.phase).toBe('lockdown');
  }, 60000);
});
