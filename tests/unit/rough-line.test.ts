/**
 * Online over a bad line: what comes late, and what does not come for a while (a lost packet holds up all behind it). Others keep moving in the
 * picture, one's own steps are not taken back, and what is under the sights is what gets hit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { CollisionWorld, makeBox, type Match } from '@frontline/game-core';
import { Loopback, type LineOptions } from './loopback';

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

/** Two on a wide floor, one running in curves; every `every` seconds the line of the other holds everything back for `hold` ms. */
function rough(line: LineOptions, hold: number, every = 2) {
  const n = (net = new Loopback({ map: 'dead_freight', mode: 'ffa' })), a = n.join('alpha', { ping: 40 }), b = n.join('bravo', line);
  n.run(5, () => !!a.me?.alive && !!b.me?.alive);
  n.run(2.5);
  const plain = new CollisionWorld();
  plain.add(makeBox(-300, -1, -300, 300, 0, 300, 'concrete'));
  for (const s of [n.room, a.session, b.session]) (s as unknown as { match: Match }).match.world = plain;
  for (const [p, z] of [[a, 40], [b, 0]] as const) for (const q of [p.me, p.there]) Object.assign(q.move.pos, { x: 0, y: 0.001, z }), Object.assign(q.move.vel, { x: 0, y: 0, z: 0 }), (q.move.onGround = true);
  (n.room as unknown as { relevance: { visibleTo: () => Set<string> } }).relevance.visibleTo = () => new Set(['alpha', 'bravo']);
  a.play = (t) => Object.assign(a.input, { fwd: 1, yaw: t * 0.8 });
  let next = n.now + 3000, still = 0, jump = 0, frozen = 0, steps = 0, back = 0, own: { x: number; z: number } | null = null, last: { x: number; z: number } | null = null;
  const took: number[] = [];
  b.play = (t) => {
    Object.assign(b.input, { fwd: 1, yaw: -t * 0.7 });
    if (n.now > next) (b.held = n.now + hold), (next = n.now + every * 1000);
  };
  n.run(2);
  const update = b.session.update.bind(b.session), out = { x: 0, y: 0, z: 0 };
  b.session.update = (dt, inp) => {
    update(dt, inp);
    const p = b.session.players.get('alpha')!, q = { x: p.move.pos.x, z: p.move.pos.z };
    if (last) {
      const v = Math.hypot(q.x - last.x, q.z - last.z) / dt;
      took.push(v);
      steps++;
      if (v < 0.5) (still += dt), (frozen = Math.max(frozen, still));
      else still = 0;
      jump = Math.max(jump, v * dt);
    }
    last = q;
    b.session.renderPos('bravo', out);
    if (own) back = Math.max(back, Math.hypot(out.x - own.x, out.z - own.z) / dt);
    own = { x: out.x, z: out.z };
  };
  n.run(12);
  return { frozen: Math.round(frozen * 1000), jump: +jump.toFixed(2), own: +back.toFixed(1), usual: +(took.sort((x, y) => x - y)[took.length >> 1]!).toFixed(1) };
}

describe('a bad line', () => {
  // [line, held back for (ms), longest standstill of the other (ms), longest leap in one picture (m)]
  it.each<[LineOptions, number, number, number]>([
    [{ ping: 60 }, 0, 0, 0.15],
    [{ ping: 60, jitter: 120 }, 0, 0, 0.2],
    [{ ping: 120, jitter: 60, fps: 30 }, 0, 0, 0.3],
    [{ ping: 60 }, 150, 0, 0.2],
    [{ ping: 60 }, 250, 40, 0.2],
    [{ ping: 60 }, 400, 120, 0.3],
    [{ ping: 150, jitter: 60 }, 300, 60, 0.25],
  ])('%o, nothing comes for %i ms every two seconds: others keep moving, one is not put back', (line, hold, still, leap) => {
    const r = rough(line, hold);
    expect(r.usual).toBeGreaterThan(4);
    expect(r.frozen).toBeLessThanOrEqual(still);
    expect(r.jump).toBeLessThan(leap);
    expect(r.own).toBeLessThan(r.usual * 1.3);
  });
  it('a gap that is too long for that ends where the server says', () => {
    const r = rough({ ping: 60 }, 800);
    expect(r.frozen).toBeLessThan(600);
    expect(r.jump).toBeLessThan(1);
  });
});
