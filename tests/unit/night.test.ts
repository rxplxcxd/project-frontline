import { beforeEach, describe, expect, it } from 'vitest';
import '../../tools/world/given';
import { emptyPlayerInput, getMap, Match, NIGHT, PERKS, roundXp, selectScenario, strength, toughness, type PlayerInput, type PlayerState, type Station } from '../../packages/game-core/src/index.js';

/** The rules of Night Watch (game-core/horde.ts), without anybody drawing them. */
const map = getMap('dead_freight');
const begin = (people = 1, seed = 3): { m: Match; me: PlayerState; all: PlayerState[] } => {
  const m = new Match(map, { mapId: map.id, mode: 'nw', botDifficulty: 'regular', seed, scenario: selectScenario(map.id, 'tdm', seed) });
  const all = Array.from({ length: people }, (_, i) => m.addPlayer({ id: `p${i}`, name: `P${i}`, isBot: false }));
  for (let i = 0; i < 3; i++) m.step(1 / 60); // (they are on the watch from the first step on)
  return { m, me: all[0]!, all };
};
let held: Partial<PlayerInput> = {};
beforeEach(() => void (held = {}));
const run = (m: Match, p: PlayerState, secs: number, each?: () => boolean | void): void => {
  for (let i = 0; i < secs * 60 && !each?.(); i++) {
    m.setInput(p.id, { ...emptyPlayerInput(), yaw: p.yaw, pitch: p.pitch, slot: p.current, ...held });
    m.step(1 / 60);
  }
};
/** In front of a thing one can use, looking at it: on the floor, where nothing else stands. */
const face = (m: Match, p: PlayerState, q: Station): void => {
  for (const back of [1, 0.8, 1.2, 1.45, 1.7]) for (const side of [0, 0.4, -0.4, 0.8, -0.8]) {
    const x = q.at.x - Math.sin(q.yaw) * back + Math.cos(q.yaw) * side, z = q.at.z - Math.cos(q.yaw) * back - Math.sin(q.yaw) * side, y = m.world.groundHeight(x, z, q.at.y, 3);
    if (y === null || Math.abs(q.at.y - 1.2 - y) > 0.8 || m.world.overlaps(x - 0.33, y + 0.05, z - 0.33, x + 0.33, y + 1.8, z + 0.33)) continue;
    Object.assign(p.move.pos, { x, y, z });
    Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
    p.yaw = Math.atan2(q.at.x - x, q.at.z - z);
    return;
  }
  throw new Error(`nowhere to stand in front of ${q.k} ${q.i} at ${JSON.stringify(q.at)}`);
};
const still = (m: Match): void => {
  // nobody comes: what is tried is what one does with one's hands
  m.horde!.left = 0;
  for (const i of [...m.horde!.all]) m.horde!.all.splice(m.horde!.all.indexOf(i), 1);
};

describe('a night', () => {
  it('begins with a blade alone, 500 marks and ten seconds to look round', () => {
    const { m, me } = begin(), h = m.horde!;
    expect(me.weapons.map((w) => w.id)).toEqual(['field']);
    expect(h.of.get('p0')!.marks).toBe(NIGHT.start);
    expect(h.openings.every((o) => o.boards === NIGHT.boards)).toBe(true);
    run(m, me, NIGHT.first - 0.5);
    expect(h.phase).toBe('pause');
    run(m, me, 1);
    expect([h.phase, h.round]).toEqual(['live', 1]);
  });

  it('grows by the round and by the number of people, their health up to a limit', () => {
    for (let r = 1; r < 30; r++) {
      expect(strength(r + 1, 1)).toBeGreaterThan(strength(r, 1));
      expect(strength(r, 4)).toBeGreaterThan(strength(r, 1) * 2);
      expect(toughness(r + 1)).toBeGreaterThanOrEqual(toughness(r));
    }
    expect(toughness(60)).toBe(1000);
  });

  it('they find their way in from every place they rise at, once the boards are off', () => {
    const { m, me } = begin(), h = m.horde!;
    m.setInvulnerable?.(me.id, true);
    for (const o of h.openings) o.boards = 0;
    h.phase = 'live';
    h.round = 1;
    h.left = 0;
    for (const at of h.def.holes) h.add('walker', at, 0);
    const inside = new Set<string>();
    run(m, me, 150, () => {
      me.hp = 100;
      for (const i of h.all) if (Math.hypot(i.move.pos.x - me.move.pos.x, i.move.pos.z - me.move.pos.z) < 2.5) inside.add(i.id);
      for (const i of [...h.all]) if (inside.has(i.id)) h.harm(i, null, 9999, 'torso', 'p9', me.move.pos);
      return h.all.length === 0;
    });
    // (somebody who gets nowhere is taken away and comes back elsewhere: that must stay the exception)
    expect(inside.size).toBeGreaterThanOrEqual(h.def.holes.length - 3);
  }, 60000);
});

describe('what one can do with marks', () => {
  it('every place can be stood at, and offers what it is for', () => {
    const { m, me } = begin(), h = m.horde!;
    const wrong: string[] = [];
    for (const q of h.stations) {
      if (q.k === 'crate') h.crate.at = q.i;
      if (q.k === 'board') h.openings[q.i]!.boards = 2;
      try { face(m, me, q); } catch (e) { wrong.push(String(e)); continue; }
      run(m, me, 0.2);
      still(m);
      const o = h.offer(me);
      if (o?.k !== q.k || o.i !== q.i) wrong.push(`${q.k} ${q.i} at ${JSON.stringify(q.at)}: ${o?.k} ${o?.i}`);
      if (q.k === 'board') h.openings[q.i]!.boards = NIGHT.boards;
    }
    expect(wrong).toEqual([]);
  });

  it('a door costs what it says, stays open, and lets one through', () => {
    const { m, me } = begin(), h = m.horde!, q = h.stations.find((s) => s.k === 'door')!, d = h.doors[q.i]!, w = h.of.get('p0')!;
    w.marks = d.def.cost - 1;
    face(m, me, q);
    held = { take: true };
    run(m, me, 1.5);
    expect(d.open).toBe(false);
    held = {};
    run(m, me, 0.1);
    w.marks = d.def.cost + 5;
    held = { take: true };
    run(m, me, 1.5);
    expect([d.open, w.marks]).toEqual([true, 5]);
    expect(m.world.isDisabled(d.box) || !m.world.query(d.box.min.x, d.box.min.y, d.box.min.z, d.box.max.x, d.box.max.y, d.box.max.z).includes(d.box)).toBe(true);
  });

  it('a weapon off the wall, a machine with and without power, and never more than one pays for', () => {
    const { m, me } = begin(), h = m.horde!, w = h.of.get('p0')!, gun = h.stations.find((s) => s.k === 'gun')!, perk = h.stations.find((s) => s.k === 'perk')!, id = h.def.perks[perk.i]!.id;
    w.marks = 9000;
    face(m, me, gun);
    held = { take: true };
    run(m, me, 1);
    expect(me.weapons.map((x) => x.id)).toContain(h.def.guns[gun.i]!.id);
    expect(w.marks).toBe(9000 - h.def.guns[gun.i]!.cost);
    held = {};
    face(m, me, perk);
    run(m, me, 0.2);
    expect(h.offer(me)!.no).toBe('power');
    h.power = true;
    held = { take: true };
    const had = w.marks;
    run(m, me, 6);
    expect(w.perks).toEqual([id]);
    expect(w.marks).toBe(had - PERKS[id].cost);
    // the bench takes the gun, not the blade
    held = {};
    face(m, me, h.stations.find((s) => s.k === 'bench')!);
    run(m, me, 0.2);
    me.current = me.weapons.findIndex((x) => x.id !== 'field');
    expect(h.offer(me)!.no).toBe('');
    me.current = me.weapons.findIndex((x) => x.id === 'field');
    expect(h.offer(me)!.no).toBe('most');
  });

  it('boards go back on one after the other while one holds on', () => {
    const { m, me } = begin(), h = m.horde!, q = h.stations.find((s) => s.k === 'board')!, o = h.openings[q.i]!;
    o.boards = 1;
    face(m, me, q);
    held = { take: true };
    run(m, me, NIGHT.nail * 4 + 0.6);
    expect(o.boards).toBe(NIGHT.boards);
    expect(h.of.get('p0')!.marks).toBeGreaterThan(NIGHT.start);
  });
});

describe('falling', () => {
  it('somebody else can help one up; with nobody left the night is over', () => {
    const { m, me, all } = begin(2), h = m.horde!, other = all[1]!;
    run(m, me, 0.5);
    m.damage?.(other, 9999, null as never);
    if (!h.downed(other.id)) h.falls(other);
    expect(h.downed(other.id)).toBe(true);
    Object.assign(me.move.pos, { x: other.move.pos.x + 1, y: other.move.pos.y, z: other.move.pos.z });
    held = { take: true };
    run(m, me, NIGHT.revive + 0.5);
    expect(h.downed(other.id)).toBe(false);
    expect(h.of.get('p0')!.revived).toBe(1);
    held = {};
    h.of.get('p0')!.alone = h.of.get('p1')!.alone = 0;
    h.falls(me);
    h.falls(other);
    run(m, me, NIGHT.bleed + 2, () => m.ended);
    expect(m.ended).toBe(true);
  });

  it('experience comes by the round, never by the body', () => {
    const { m, me } = begin(), h = m.horde!;
    run(m, me, NIGHT.first + 0.5);
    const xp = me.xp ?? 0;
    for (let k = 0; k < 20; k++) h.harm(h.add('walker', h.def.holes[0]!, 0), me, 9999, 'head', 'p9', me.move.pos);
    expect(me.xp ?? 0).toBe(xp);
    expect(h.of.get('p0')!.marks).toBeGreaterThan(NIGHT.start);
    expect(roundXp(10)).toBeGreaterThan(roundXp(1));
  });
});
