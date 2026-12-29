/** King of the Hill and Capture the Flag: each rule by itself, the places on both maps, and both modes on line. */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { emptyPlayerInput, FLAG, getMap, HILL, Match, RelevanceTracker, selectScenario, type GameEvent, type ModeId, type PlayerState, type Vec3 } from '@frontline/game-core';
import { Loopback } from './loopback';

const DT = 1 / 60, MAPS = ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'] as const;

/** Two people against two: nobody moves on their own. */
function four(mode: ModeId, mapId = 'blackwater') {
  const m = new Match(getMap(mapId), { mapId, mode, botDifficulty: 'regular', seed: 5, scenario: selectScenario(mapId, mode) }), log: GameEvent[] = [];
  for (const [id, team] of [['a1', 0], ['a2', 0], ['b1', 1], ['b2', 1]] as const) m.addPlayer({ id, name: id, team });
  m.open();
  const p = (id: string) => m.players.get(id)!;
  let seq = 0;
  const step = (s: number) => {
    for (let t = 0; t < s; t += DT) {
      for (const q of m.players.values()) m.setInput(q.id, { ...emptyPlayerInput(), yaw: q.yaw, slot: q.current, seq: ++seq });
      m.step(DT);
      log.push(...m.drainEvents());
    }
  };
  const put = (q: PlayerState, at: Vec3, dx = 0) => {
    const y = m.world.groundHeight(at.x + dx, at.z, at.y + 1, 4) ?? at.y;
    Object.assign(q.move.pos, { x: at.x + dx, y, z: at.z });
    Object.assign(q.move.vel, { x: 0, y: 0, z: 0 });
    q.move.onGround = true;
  };
  const down = (q: PlayerState, by: PlayerState) => {
    q.protectUntil = 0;
    m.applyDamage(q, by, 500, 'torso', 'kv7', 5, by.move.pos, false, true);
  };
  // everybody is there
  while ([...m.players.values()].some((q) => !q.alive)) step(DT);
  return { m, p, step, put, down, log, said: (t: GameEvent['t']) => log.filter((e) => e.t === t) };
}

describe('the places', () => {
  for (const id of MAPS) it(`${id}: every hill and flag is on ground one can stand on, with a way to it from both sides`, () => {
    const map = getMap(id), m = new Match(map, { mapId: id, mode: 'koth', botDifficulty: 'regular', seed: 1, scenario: selectScenario(id, 'koth') });
    m.step(DT); // (a hill can lie on something that moves: the machines stand where they belong from the first step on)
    expect(map.hills!.length).toBeGreaterThanOrEqual(4);
    expect(new Set(map.hills!.map((h) => h.id)).size).toBe(map.hills!.length);
    expect(map.flags!.map((f) => f.team)).toEqual([0, 1]);
    const from = [0, 1].map((t) => map.spawns.filter((s) => s.team === t).map((s) => m.nav.nearest(s.pos))), one = (a: number, to: Vec3) => {
      const way = m.nav.findPath(a, m.nav.nearest(to, 2));
      expect(way?.length).toBeGreaterThan(1);
      return way!.slice(1).reduce((d, c, i) => d + Math.hypot(m.nav.pos(c).x - m.nav.pos(way![i]!).x, m.nav.pos(c).z - m.nav.pos(way![i]!).z), 0);
    }, long = (a: number[], to: Vec3) => a.reduce((d, n) => d + one(n, to), 0) / a.length; // (on the average of all places a side starts from)
    const sum = [0, 0];
    for (const h of map.hills!) {
      expect(Math.abs((m.world.groundHeight(h.pos.x, h.pos.z, h.pos.y + 1, 3) ?? -99) - h.pos.y), h.name).toBeLessThan(0.6);
      for (const t of [0, 1]) sum[t]! += long(from[t]!, h.pos);
    }
    // over all hills neither side has more than a tenth farther to go
    expect(Math.max(...sum) / Math.min(...sum)).toBeLessThan(1.1);
    const a = long(from[0]!, map.flags![1]!.pos), b = long(from[1]!, map.flags![0]!.pos);
    expect(Math.max(a, b) / Math.min(a, b)).toBeLessThan(1.15);
  });
});

describe('King of the Hill', () => {
  it('counts for whoever stands in it alone, a point a second, and not before it opens', () => {
    const { m, p, step, put, said } = four('koth'), at = m.hill!.place.pos;
    put(p('a1'), at);
    step(HILL.opens - 1);
    expect(m.teamScore).toEqual([0, 0]);
    step(1.1);
    const s = m.teamScore[0]!;
    step(10);
    expect(m.teamScore[0]! - s).toBeGreaterThanOrEqual(9);
    expect(m.teamScore[0]! - s).toBeLessThanOrEqual(11);
    expect(m.teamScore[1]).toBe(0);
    expect(said('capture')).toHaveLength(1);
    expect(p('a1').stats.captures).toBe(1);
    // two in it are no faster
    put(p('a2'), at, 1.5);
    const two = m.teamScore[0]!;
    step(5);
    expect(m.teamScore[0]! - two).toBeLessThanOrEqual(6);
  });

  it('counts for nobody with both sides in it, and stepping out and in again is no new hill', () => {
    const { m, p, step, put, said } = four('koth'), at = m.hill!.place.pos, off = m.map.spawns.find((s) => s.team === 0)!.pos;
    put(p('a1'), at);
    step(HILL.opens + 2);
    put(p('b1'), at, 1.5);
    step(0.1);
    const s = [...m.teamScore];
    step(4);
    expect(m.teamScore).toEqual(s);
    expect(m.points[0]!.contested).toBe(true);
    for (let i = 0; i < 4; i++) {
      put(p('b1'), m.map.spawns.find((x) => x.team === 1)!.pos);
      put(p('a1'), i % 2 ? at : off);
      step(0.5);
    }
    expect(said('capture')).toHaveLength(1);
    expect(p('a1').stats.medals.hill).toBe(1);
    put(p('a1'), off);
    put(p('b1'), at);
    step(0.5);
    expect(said('capture')).toHaveLength(2);
    expect(m.points[0]!.owner).toBe(1);
  });

  it('moves on after its time, in the order of the map and back to the first', () => {
    const { m, step, said } = four('koth'), order = m.map.hills!.map((h) => h.id);
    step(HILL.opens + HILL.stays * order.length + 0.5);
    expect(said('hill').map((e) => (e as { id: string }).id)).toEqual([...order.slice(1), order[0]]);
    expect(m.hill!.next.id).toBe(order[1]);
  }, 30000);
});

describe('Capture the Flag', () => {
  it('is won by bringing theirs to one\'s own', () => {
    const { m, p, step, put, said } = four('ctf'), f = m.flags!, a = p('a1');
    expect(f.state.every((s) => s.home)).toBe(true);
    // one's own is not taken
    put(a, f.stand(0).pos);
    step(0.2);
    expect(f.state[0]!.home).toBe(true);
    for (let i = 1; i <= m.scoreLimit; i++) {
      put(a, f.stand(1).pos);
      step(0.1);
      expect(f.carried('a1')?.team).toBe(1);
      expect(f.state[1]!.at).toBeNull();
      put(a, f.stand(0).pos);
      step(0.1);
      expect(m.teamScore[0]).toBe(i);
      expect(f.state[1]!.home).toBe(true);
    }
    expect(m.ended).toBe(true);
    expect(m.winner).toBe(0);
    expect(a.stats.captures).toBe(3);
    expect(said('flag').filter((e) => (e as { how: string }).how === 'scored')).toHaveLength(3);
  });

  it('does not count while one\'s own is away; a touch brings that back', () => {
    const { m, p, step, put, down } = four('ctf'), f = m.flags!, a = p('a1'), b = p('b1');
    put(a, f.stand(1).pos);
    put(b, f.stand(0).pos);
    step(0.1);
    expect(f.carried('a1')?.team).toBe(1);
    expect(f.carried('b1')?.team).toBe(0);
    put(b, f.stand(0).pos, 8);
    put(a, f.stand(0).pos);
    step(1);
    expect(m.teamScore).toEqual([0, 0]);
    down(b, p('a2'));
    step(0.1);
    expect(f.state[0]!.home).toBe(false);
    expect(f.state[0]!.at!.x).toBeCloseTo(f.stand(0).pos.x + 8, 0);
    expect(p('a2').stats.medals.flag_stop).toBe(1);
    put(p('a2'), f.state[0]!.at!);
    step(0.1);
    expect(f.state[0]!.home).toBe(true);
    expect(p('a2').stats.medals.flag_back).toBe(1);
    step(0.1);
    expect(m.teamScore).toEqual([1, 0]);
  });

  it('lies where its carrier fell or left, for one of theirs to go on with, and is home by itself after a while', () => {
    const { m, p, step, put, down } = four('ctf'), f = m.flags!;
    put(p('a1'), f.stand(1).pos);
    step(0.1);
    put(p('a1'), f.stand(1).pos, -10);
    step(0.1);
    down(p('a1'), p('b1'));
    step(0.1);
    put(p('a2'), f.state[1]!.at!);
    step(0.1);
    expect(f.carried('a2')?.team).toBe(1);
    // the one who carries it goes for good
    m.removePlayer('a2');
    expect(f.state[1]!.carrier).toBe('');
    expect(f.state[1]!.at).not.toBeNull();
    step(FLAG.lies - 0.5);
    expect(f.state[1]!.home).toBe(false);
    step(0.8);
    expect(f.state[1]!.home).toBe(true);
  });

  it('nobody who takes it is protected from fire, and where a carrier is only those know who see them, until it is a stand-off', () => {
    const { m, p, step, put } = four('ctf'), f = m.flags!, rel = new RelevanceTracker(m);
    p('a1').protectUntil = 1e9;
    put(p('a1'), f.stand(1).pos);
    step(0.1);
    expect(p('a1').protectUntil).toBeLessThanOrEqual(m.time);
    put(p('b1'), f.stand(0).pos);
    step(0.1);
    // each hides far from everybody else, on their own floor
    const hold = m.map.hills!.find((h) => h.pos.y < -3)!.pos;
    put(p('a1'), hold);
    put(p('b1'), m.map.spawns.filter((s) => s.team === 1).at(-1)!.pos);
    put(p('b2'), m.map.spawns.filter((s) => s.team === 1)[0]!.pos);
    step(3);
    expect(rel.visibleTo(p('b2')).has('a1')).toBe(false);
    step(FLAG.standoff);
    expect(f.shown).toBe(true);
    expect(rel.visibleTo(p('b2')).has('a1')).toBe(true);
    expect(rel.visibleTo(p('a2')).has('b1')).toBe(true);
    expect(rel.visibleTo(p('b2')).has('a2')).toBe(false);
  }, 30000);
});

describe('on line', () => {
  let net: Loopback | null = null;
  afterEach(() => {
    net?.close();
    net = null;
  });
  const two = (mode: string) => {
    const n = (net = new Loopback({ mode, map: 'dead_freight' })), a = n.join('alpha'), b = n.join('bravo', { ping: 120 });
    expect(n.run(5, () => !!a.me?.alive && !!b.me?.alive)).toBe(true);
    n.run(1.8);
    const put = (id: string, at: Vec3) => {
      const q = n.room.match.players.get(id)!;
      Object.assign(q.move.pos, { ...at, y: n.room.match.world.groundHeight(at.x, at.z, at.y + 1, 4) ?? at.y });
      Object.assign(q.move.vel, { x: 0, y: 0, z: 0 });
    };
    return { n, a, b, put };
  };

  it('both know the hill, whose it is and when it moves', () => {
    const { n, a, b, put } = two('koth'), M = n.room.match;
    put('alpha', M.hill!.place.pos);
    n.run(HILL.opens + 1);
    for (const s of [a.session, b.session]) {
      expect(s.points[0]).toMatchObject({ id: '1', owner: a.there.team, contested: false });
      expect(s.points[0]!.until).toBeCloseTo(HILL.opens + HILL.stays, 1);
      expect(s.hill!.place.name).toBe('Level Crossing');
      expect(s.teamScore[a.there.team]).toBeGreaterThan(0);
    }
  });

  it('both see who has which flag, and the score when it is brought home', () => {
    const { n, a, b, put } = two('ctf'), M = n.room.match, us = a.there.team;
    expect(b.there.team).toBe(1 - us);
    put('alpha', M.flags!.stand(1 - us).pos);
    n.run(0.5);
    for (const s of [a.session, b.session]) {
      expect(s.flags!.carried('alpha')?.team).toBe(1 - us);
      expect(s.flags!.state[1 - us]!.at).toBeNull();
    }
    put('alpha', M.flags!.stand(us).pos);
    n.run(0.6);
    for (const s of [a.session, b.session]) {
      expect(s.teamScore[us]).toBe(1);
      expect(s.flags!.state.every((f) => f.home)).toBe(true);
    }
  });
});
