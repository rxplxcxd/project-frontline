import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { emptyPlayerInput, trainAt, type TrainDef } from '@frontline/game-core';
import { Loopback, type LineOptions, type Peer } from './loopback';

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

const def = (): TrainDef => net!.room.match.machines!.defs.find((d) => d.kind === 'train') as TrainDef;
const start = (a: LineOptions, b: LineOptions): [Peer, Peer] => {
  const n = (net = new Loopback({ map: 'dead_freight' })), p = n.join('alpha', a), q = n.join('bravo', b);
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
