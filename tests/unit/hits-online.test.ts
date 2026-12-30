/**
 * What is under the sights is what gets hit, over a line with delay and jitter: two clients and the real room.
 * The shooter aims at the middle of the head as their own picture shows it; the server decides.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@colyseus/core', () => import('./loopbackRoom'));
import { CollisionWorld, MAX_REWIND, makeBox, type Match } from '@frontline/game-core';
import { Loopback } from './loopback';

let net: Loopback | null = null;
afterEach(() => { net?.close(); net = null; });

type Way = 'still' | 'run' | 'weave' | 'jump' | 'duck';

function duel(way: Way, line: { ping: number; jitter: number; fps: number }, hold = 0) {
  const n = (net = new Loopback({ map: 'dead_freight', mode: 'ffa' }));
  const a = n.join('alpha', { ping: 60 }), b = n.join('bravo', { ...line, primary: 'sr3' });
  n.run(5, () => !!a.me?.alive && !!b.me?.alive);
  n.run(2.5);
  // nothing but a floor
  const plain = new CollisionWorld();
  plain.add(makeBox(-300, -1, -300, 300, 0, 300, 'concrete'));
  for (const s of [n.room, a.session, b.session]) (s as unknown as { match: Match }).match.world = plain;
  const put = (p: typeof a, x: number, z: number) => {
    for (const q of [p.me, p.there]) {
      Object.assign(q.move.pos, { x, y: 0.001, z });
      Object.assign(q.move.vel, { x: 0, y: 0, z: 0 });
      q.move.onGround = true;
    }
  };
  put(a, 0, 40);
  put(b, 0, 0);
  (n.room as unknown as { relevance: { visibleTo: () => Set<string> } }).relevance.visibleTo = () => new Set(['alpha', 'bravo']);
  const seen = { shots: 0, hits: 0, heads: 0, back: 0 };
  const m = n.room.match, drain = m.drainEvents.bind(m);
  m.drainEvents = () => {
    const events = drain();
    for (const e of events) {
      if (e.t === 'shot' && e.id === 'bravo') { seen.shots++; seen.back = Math.max(seen.back, b.there.rewind); }
      if (e.t === 'hit' && e.a === 'bravo') { seen.hits++; if (e.zone === 'head') seen.heads++; }
    }
    return events;
  };
  a.play = (t) => {
    a.there.hp = 100;
    const k = Math.floor(t / 0.7) % 2 ? 1 : -1;
    Object.assign(a.input, { right: way === 'still' ? 0 : way === 'run' ? Math.sign(Math.sin(t / 2)) : k, crouch: way === 'duck' && k > 0 });
    if (way === 'jump') a.press({ jump: Math.floor(t * 10) % 8 === 0 });
  };
  const aim = () => {
    b.there.weapons[0]!.mag = b.me.weapons[0]!.mag = 15;
    b.there.hp = 100;
    const p = b.session.players.get('alpha')!, me = b.me;
    const eye = { x: me.move.pos.x, y: me.move.pos.y + me.move.eye, z: me.move.pos.z };
    const d = { x: p.move.pos.x - eye.x, y: p.move.pos.y + p.move.height - 0.17 - eye.y, z: p.move.pos.z - eye.z };
    Object.assign(b.input, { yaw: Math.atan2(d.x, d.z), pitch: -Math.atan2(d.y, Math.hypot(d.x, d.z)), ads: true });
    b.input.at = { x: eye.x + d.x * 6, y: eye.y + d.y * 6, z: eye.z + d.z * 6 };
  };
  b.play = aim;
  n.run(1.1);
  Object.assign(seen, { shots: 0, hits: 0, heads: 0, back: 0 });
  let next = n.now + 700;
  b.play = (t) => { aim(); b.input.fire = Math.floor(t * 8) % 2 === 0; if (hold && n.now > next) (b.held = n.now + hold), (next = n.now + 1000); };
  n.run(4);
  return seen;
}

describe('hits over a network', () => {
  const LINES = [
    { ping: 0, jitter: 0, fps: 60 },
    { ping: 60, jitter: 30, fps: 30 },
    { ping: 120, jitter: 20, fps: 60 },
    { ping: 200, jitter: 40, fps: 60 },
    { ping: 90, jitter: 10, fps: 120 },
  ];
  for (const line of LINES) {
    it(`the head in the picture is the head that is hit: ${line.ping} ms, ±${line.jitter}, ${line.fps} pictures`, () => {
      for (const way of ['still', 'run', 'weave', 'jump', 'duck'] as const) {
        const r = duel(way, line), text = `${way}: ${r.heads} heads, ${r.hits} hits of ${r.shots}`;
        expect(r.shots, text).toBeGreaterThan(12);
        expect(r.hits / r.shots, text).toBeGreaterThan(0.9);
        expect(r.heads / r.shots, text).toBeGreaterThan(0.85);
        net!.close();
      }
    }, 60_000);
  }

  it.each([150, 250, 400])('shots still land when nothing comes for %i ms every second', (hold) => {
    const r = duel('run', { ping: 60, jitter: 10, fps: 60 }, hold), text = `${r.heads} heads, ${r.hits} hits of ${r.shots}`;
    expect(r.shots, text).toBeGreaterThan(12);
    expect(r.hits / r.shots, text).toBeGreaterThan(0.75);
    expect(r.back, text).toBeLessThanOrEqual(MAX_REWIND);
  }, 60_000);

  it('nobody is shot further back than the limit, however slow the line', () => {
    const r = duel('run', { ping: 600, jitter: 0, fps: 60 });
    expect(r.shots).toBeGreaterThan(8);
    expect(r.back).toBeLessThanOrEqual(MAX_REWIND);
    expect(r.hits).toBeLessThan(r.shots * 0.2);
  }, 60_000);
});
