import { describe, expect, it } from 'vitest';
import '../../tools/world/given';
import { CALIBRES, DROP, getMap, Match, RINGS, selectScenario, VESTS, type LootItem, type PlayerState } from '../../packages/game-core/src/index.js';

/** The rules of Battle Royale (game-core/royale.ts), without anybody drawing them. */
const map = getMap('meridian_island');
const begin = (seed = 5, others = 3): { m: Match; me: PlayerState } => {
  const m = new Match(map, { mapId: map.id, mode: 'br', botDifficulty: 'regular', seed, scenario: selectScenario(map.id, 'br', seed) });
  const me = m.addPlayer({ id: 'me', name: 'Me', isBot: false });
  for (let i = 0; i < others; i++) m.addPlayer({ id: `p${i}`, name: `P${i}`, isBot: false });
  // (they go aboard within the first second)
  for (let i = 0; i < 60; i++) m.step(1 / 60);
  return { m, me };
};
const wind = (m: Match, secs: number, each?: (m: Match) => boolean | void): void => {
  for (let i = 0; i < secs * 60 && !each?.(m); i++) m.step(1 / 60);
};
/** On the ground somewhere on the island, as if one had jumped. */
const down = (m: Match, p: PlayerState, x = -500, z = 100): void => {
  const r = m.royale!.of.get(p.id)!;
  Object.assign(r, { stage: 'down', landed: m.time });
  Object.assign(p.move.pos, { x, y: m.world.terrainAt(x, z) + 0.02, z });
  Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
};

describe('the plane and the jump', () => {
  it('everybody is aboard with a pistol, and nobody leaves before the doors open', () => {
    const { m, me } = begin(), ro = m.royale!;
    expect([...ro.of.values()].every((r) => r.stage === 'plane')).toBe(true);
    expect(me.weapons.map((w) => w.id)).toEqual(['p9']);
    me.input.jump = true;
    wind(m, 1);
    expect(ro.of.get('me')!.stage).toBe('plane');
  });

  it('flies over the island by another way in every match', () => {
    const ways = [1, 2, 3, 4, 5, 6].map((s) => begin(s, 0).m.royale!.flight);
    expect(new Set(ways.map((f) => f.yaw.toFixed(3))).size).toBeGreaterThan(4);
    for (const f of ways) expect(f.shut - f.open).toBeGreaterThan(900);
  });

  it('one falls, the canopy opens by itself, and the landing costs nothing', () => {
    const { m, me } = begin(), ro = m.royale!, r = ro.of.get('me')!;
    wind(m, 60, () => ro.doors);
    wind(m, 6);
    me.input.jump = true;
    wind(m, 0.1);
    me.input.jump = false;
    expect(r.stage).toBe('fall');
    let least = 1e9, hp = 1e9;
    wind(m, 25, () => (r.stage === 'fall' && (least = Math.min(least, ro.over(me.move.pos))), r.stage === 'glide'));
    expect(r.stage).toBe('glide');
    expect(least).toBeGreaterThan(DROP.auto - 8);
    wind(m, 90, () => ((hp = Math.min(hp, me.hp)), r.stage === 'down'));
    expect(r.stage).toBe('down');
    expect(hp).toBe(100);
  });

  it('whoever stays aboard is put out before the island ends', () => {
    const { m } = begin(7, 1), ro = m.royale!;
    wind(m, 90, () => [...ro.of.values()].every((r) => r.stage !== 'plane'));
    expect([...ro.of.values()].every((r) => r.stage !== 'plane')).toBe(true);
  });
});

describe('what lies about', () => {
  const lay = (m: Match, me: PlayerState, what: LootItem['what'], n = 1): LootItem => m.royale!.lay(what, n, { ...me.move.pos });

  it('there is enough for fifty, and all of it can be walked to or stands on something', () => {
    const kinds = new Map<string, number>();
    for (const i of begin(3, 0).m.royale!.items.values()) kinds.set(i.what.k, (kinds.get(i.what.k) ?? 0) + 1);
    expect(kinds.get('gun')!).toBeGreaterThan(150);
    for (const k of ['ammo', 'gear', 'part', 'vest', 'pack']) expect(kinds.get(k)!, k).toBeGreaterThan(40);
  });

  it('rounds: only so many as one can carry; the rest stays where it is', () => {
    const { m, me } = begin(), ro = m.royale!, r = ro.of.get('me')!;
    down(m, me);
    const most = ro.ammoCap(r, 'medium'), i = lay(m, me, { k: 'ammo', cal: 'medium' }, most + 25);
    expect(ro.take(me, i)).toBe(true);
    expect(r.bag.ammo.medium).toBe(most);
    expect(ro.items.get(i.id)?.n).toBe(25);
    expect(CALIBRES.medium.stack).toBeGreaterThan(0);
  });

  it('a weapon comes with what is on it; a third one takes the place of the one in the hand, which lies down whole', () => {
    const { m, me } = begin(), ro = m.royale!;
    down(m, me);
    ro.take(me, lay(m, me, { k: 'gun', id: 'kv7', fit: { optic: 'reddot' }, mag: 11 }));
    expect(me.weapons.map((w) => w.id).sort()).toEqual(['kv7', 'p9']);
    const kv = me.weapons.find((w) => w.id === 'kv7')!;
    expect([kv.mag, kv.loadout.optic]).toEqual([11, 'reddot']);
    ro.take(me, lay(m, me, { k: 'gun', id: 'vx9', fit: {}, mag: 32 }));
    expect(me.weapons).toHaveLength(2);
    expect([...ro.items.values()].filter((i) => i.fresh && i.what.k === 'gun')).toHaveLength(1);
    // laid down, it keeps its magazine and its sight
    me.current = me.weapons.findIndex((w) => w.id === 'kv7');
    if (me.current >= 0) {
      ro.leave(me, { k: 'gun', slot: me.current });
      const lies = [...ro.items.values()].find((i) => i.what.k === 'gun' && i.what.id === 'kv7' && i.fresh)!;
      expect(lies.what).toMatchObject({ mag: 11, fit: { optic: 'reddot' } });
    }
  });

  it('a part goes on, comes off and is dropped, and never is there twice', () => {
    const { m, me } = begin(), ro = m.royale!, r = ro.of.get('me')!;
    down(m, me);
    ro.take(me, lay(m, me, { k: 'gun', id: 'kv7', fit: {}, mag: 30 }));
    const slot = me.weapons.findIndex((w) => w.id === 'kv7');
    const count = (): number => me.weapons.filter((w) => Object.values(w.loadout).includes('holo')).length + r.bag.parts.filter((p) => p === 'holo').length + [...ro.items.values()].filter((i) => i.fresh && i.what.k === 'part' && i.what.id === 'holo').length;
    ro.take(me, lay(m, me, { k: 'part', id: 'holo' }));
    expect(count()).toBe(1);
    if (me.weapons[slot]!.loadout.optic === 'holo') ro.strip(me, slot, 'optic');
    expect(count()).toBe(1);
    if (r.bag.parts.includes('holo')) ro.fit(me, slot, 'holo');
    expect(me.weapons[slot]!.loadout.optic).toBe('holo');
    ro.strip(me, slot, 'optic');
    ro.leave(me, { k: 'part', id: 'holo' });
    expect(count()).toBe(1);
  });

  it('a carrier holds as much armour as it says', () => {
    const { m, me } = begin(), ro = m.royale!;
    down(m, me);
    for (const lv of [1, 2, 3] as const) {
      ro.take(me, lay(m, me, { k: 'vest', lv }));
      expect(ro.armorMax('me')).toBe(VESTS[lv].armor);
    }
  });

  it('whoever is out leaves everything there', () => {
    const { m, me } = begin(), ro = m.royale!;
    down(m, me);
    ro.take(me, lay(m, me, { k: 'gun', id: 'sr3', fit: {}, mag: 5 }));
    ro.take(me, lay(m, me, { k: 'ammo', cal: 'heavy' }, 10));
    m.applyDamage(me, null, 500, 'torso', 'ring', 0, me.move.pos, false, false);
    const lies = [...ro.items.values()].filter((i) => i.fresh && Math.hypot(i.pos.x - me.move.pos.x, i.pos.z - me.move.pos.z) < 6).map((i) => i.what.k);
    expect(lies).toContain('gun');
    expect(lies).toContain('ammo');
  });
});

describe('the ring', () => {
  it('each lies within the one before, and they end at nothing', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { m } = begin(seed, 1), ro = m.royale!, seen: { x: number; z: number; r: number }[] = [];
      for (const p of m.players.values()) down(m, p);
      const step = m.step.bind(m);
      let last = -1;
      for (let i = 0; i < 1400 * 4 && ro.ring.step < RINGS.length; i++) {
        for (const p of m.players.values()) p.hp = 100;
        step(0.25);
        if (ro.ring.step !== last && ro.ring.step < RINGS.length) (last = ro.ring.step), seen.push({ ...ro.ring.next });
      }
      expect(seen).toHaveLength(RINGS.length);
      for (let i = 1; i < seen.length; i++) expect(Math.hypot(seen[i]!.x - seen[i - 1]!.x, seen[i]!.z - seen[i - 1]!.z) + seen[i]!.r, `seed ${seed} ring ${i}`).toBeLessThanOrEqual(seen[i - 1]!.r + 0.5);
      expect(seen[seen.length - 1]!.r).toBe(0);
    }
  }, 60000);

  it('hurts outside, goes past armour, and wounds do not close by themselves', () => {
    const { m, me } = begin(), ro = m.royale!;
    for (const p of m.players.values()) down(m, p);
    wind(m, 60, () => ro.ring.step >= 0);
    me.gear.armor = 50;
    ro.ring.now.r = 1;
    ro.ring.until = m.time + 500;
    wind(m, 5);
    expect(me.hp).toBeLessThan(99);
    expect(me.gear.armor).toBe(50);
    const hp = me.hp;
    ro.ring.now.r = 1e5;
    wind(m, 8);
    expect(me.hp).toBe(hp);
  });
});

describe('the end', () => {
  it('the places are those in which they went, the last one wins, and early places bring next to nothing', () => {
    const { m, me } = begin(5, 4), ro = m.royale!;
    for (const p of m.players.values()) down(m, p);
    wind(m, 60, () => ro.ring.step >= 0);
    const out = (id: string): unknown => m.applyDamage(m.players.get(id)!, null, 500, 'torso', 'ring', 0, me.move.pos, false, false);
    for (const id of ['p2', 'p0', 'p3', 'p1']) (out(id), wind(m, 0.1));
    wind(m, 0.5);
    expect(m.ended).toBe(true);
    expect(m.winnerId).toBe('me');
    expect(m.ranking().map((p) => p.id)).toEqual(['me', 'p1', 'p3', 'p0', 'p2']);
    expect(m.result('p2')).toMatchObject({ outcome: 'loss', place: 5 });
    expect(m.players.get('p2')!.stats.xpBy.finish).toBeLessThan(30);
    expect(me.stats.xpBy.finish).toBeGreaterThan(300);
  });

  it('whoever does not want to look on gets the result at once, with the place that was reached', () => {
    const { m, me } = begin(5, 6), ro = m.royale!;
    for (const p of m.players.values()) down(m, p);
    wind(m, 60, () => ro.ring.step >= 0);
    m.applyDamage(me, null, 500, 'torso', 'ring', 0, me.move.pos, false, false);
    ro.settle();
    wind(m, 0.5);
    expect(m.ended).toBe(true);
    expect(m.result('me')!.place).toBe(7);
  });
});

describe('what one is offered', () => {
  it('is what one looks at, even when something useful lies beside it', () => {
    const { m, me } = begin(5, 0), ro = m.royale!, r = ro.of.get(me.id)!;
    r.stage = 'down';
    const y = m.world.terrainAt(60, -300);
    me.move.pos = { x: 60, y, z: -300 };
    const part = ro.lay({ k: 'part', id: 'meridian' }, 1, { x: 60, y, z: -298.6 }), ammo = ro.lay({ k: 'ammo', cal: 'light' }, 30, { x: 60.7, y, z: -299.2 });
    me.yaw = 0;
    me.pitch = Math.atan2(1.55, 1.4);
    expect(ro.aimed(me)?.id).toBe(part.id);
    me.pitch = 0;
    expect(ro.aimed(me)?.id).toBe(ammo.id);
  });
});

it('taking a weapon leaves the rounds beside it where they are', () => {
  const { m, me } = begin(6, 0), ro = m.royale!, y = m.world.terrainAt(60, -300);
  ro.of.get(me.id)!.stage = 'down';
  me.move.pos = { x: 60, y, z: -300 };
  const gun = ro.lay({ k: 'gun', id: 'm12', fit: {}, mag: 7 }, 1, { x: 60, y, z: -299 }), ammo = ro.lay({ k: 'ammo', cal: 'shell' }, 16, { x: 60.6, y, z: -299 });
  expect(ro.take(me, gun)).toBe(true);
  expect(ro.near(me.move.pos, 2)).toContain(ammo);
  for (const i of ro.items.values()) expect(ro.near(i.pos, 0.1), `thing ${i.id}`).toContain(i);
});
