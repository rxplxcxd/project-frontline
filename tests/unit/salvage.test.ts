import { describe, expect, it } from 'vitest';
import '../../tools/world/given';
import {
  abandoned, BACK, bareKit, buy, CELLS, depart, doff, getMap, GOODS, GOOD_IDS, homecoming, kgOf, Match, newStash, outfit, paceOf, priceOf, RAID, readStash, riskOf, rollGood, selectScenario, sell, sellGoods, sizeOf, stock, tasksFor, taskDone, vdist2d, WARES, wear, worthOf,
  type Kit, type Stash,
} from '@frontline/game-core';

const map = getMap('meridian_island');
/** Everything there is of a stash, told as one text: things must neither double nor vanish. */
const all = (s: Stash): string => {
  const g = (k: Kit | Stash['store']) => k.guns.map((x) => x.id + JSON.stringify(x.fit)), ammo = (['light', 'medium', 'heavy', 'shell'] as const).map((c) => s.on.ammo[c] + s.store.ammo[c]);
  const v = [1, 2, 3].map((l) => s.store.vests[l - 1]! + +(s.on.vest === l)), p = [1, 2, 3].map((l) => s.store.packs[l - 1]! + +(s.on.pack === l)), ids = [...new Set([...Object.keys(s.on.gear), ...Object.keys(s.store.gear)])].sort();
  const gear = ids.map((i) => [i, ((s.on.gear as never)[i] ?? 0) + ((s.store.gear as never)[i] ?? 0)]).filter((x) => x[1]);
  const parts = [...s.store.parts, ...s.parts, ...[...s.on.guns, ...s.store.guns].flatMap((x) => Object.values(x.fit))].sort();
  return JSON.stringify([[...g(s.on), ...g(s.store)].map((x) => x.replace(/\{.*/, '')).sort(), ammo, v, p, gear, parts]);
};
const did = { safes: 0, places: [], loud: 0 };

describe('Salvage: the stash', () => {
  it('putting on and taking off moves things, never makes or loses one', () => {
    const s = newStash(map);
    s.store.parts.push('reddot', 'reddot');
    s.store.guns.push({ id: 'kv7', fit: { optic: 'holo' }, mag: 3 } as never, { id: 'sr3', fit: {}, mag: 0 });
    s.store.packs = [1, 1, 0];
    const was = all(s);
    let r = 1;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const wares = [...WARES, { k: 'part', id: 'reddot' } as const];
    for (let i = 0; i < 4000; i++) {
      const w = wares[Math.floor(rnd() * wares.length)]!, at = Math.floor(rnd() * 3);
      if (rnd() < 0.55) wear(s, w, at);
      else doff(s, w, at);
      if (i % 200 === 0) outfit(s);
      expect(all(s)).toBe(was);
      expect(s.on.guns.length).toBeLessThanOrEqual(2);
    }
  });
  it('what goes along is gone, and comes back once', () => {
    const s = newStash(map);
    outfit(s);
    const risk = riskOf(s), kit = depart(s, 'r1');
    expect(risk).toBeGreaterThan(300);
    expect(kit.guns[0]!.mag).toBeGreaterThan(0);
    expect(s.on.guns).toEqual([]);
    expect(riskOf(s)).toBe(0);
    expect(homecoming(s, 'other', { kit, goods: ['gold'], parts: [], did }, map, 1)).toBeNull();
    expect(homecoming(s, 'r1', { kit, goods: ['gold', 'books'], parts: ['reddot'], did }, map, 1)!.worth).toBe(1690);
    expect(homecoming(s, 'r1', { kit, goods: ['gold', 'books'], parts: [], did }, map, 1)).toBeNull();
    expect(s.store.goods).toEqual(['gold', 'books']);
    expect(s.on.guns.length).toBe(kit.guns.length);
    const m = s.money;
    expect(sellGoods(s)).toBe(1690);
    expect(s.money).toBe(m + 1690);
    expect(sellGoods(s)).toBe(0);
  });
  it('dead, or the page closed: lost, and there is always something to start with', () => {
    const s = newStash(map);
    outfit(s);
    const risk = riskOf(s);
    depart(s, 'a');
    expect(homecoming(s, 'a', null, map, 1)!.lost).toBe(risk);
    depart(s, 'b');
    const back = readStash(JSON.parse(JSON.stringify(s)))!;
    expect(abandoned(back)!.out).toBe(false);
    expect(abandoned(back)).toBeNull();
    expect(depart(back, 'c').guns[0]!.id).toBe('p9');
    homecoming(back, 'c', null, map, 1);
    const better = depart(back, 'd');
    expect(better.guns[0]!.id).toBe('vx9');
    expect(back.raid!.risk).toBe(0);
  });
  it('buying and selling never makes money out of nothing', () => {
    for (const w of WARES) {
      const s = newStash(map);
      s.money = 5000;
      const n = stock(s, w);
      expect(buy(s, w)).toBe(true);
      expect(stock(s, w)).toBeGreaterThan(n);
      expect(sell(s, w, w.k === 'gun' ? s.store.guns.length - 1 : 0)).toBe(Math.floor(priceOf(w) * BACK));
      expect(s.money).toBeLessThan(5000);
      s.money = priceOf(w) - 1;
      expect(buy(s, w)).toBe(false);
    }
    const s = newStash(map);
    expect(buy(s, { k: 'vest', lv: 3 })).toBe(false);
    expect(sell(s, { k: 'good', id: 'gold' })).toBe(0);
    // the free pistol is worth nothing, however often it is carried home
    s.store.guns = [{ id: 'p9', fit: {}, mag: 14 }];
    expect(sell(s, { k: 'gun', id: 'p9' })).toBe(0);
  });
  it('tasks: three kinds, each can be done, and paid once', () => {
    for (let i = 0; i < 40; i++) {
      const t = tasksFor({ raids: i, out: i }, map, 5);
      expect(new Set(t.map((x) => x.kind)).size).toBe(3);
      for (const x of t) {
        expect(x.pay).toBeGreaterThan(200);
        const goods = x.kind === 'bring' ? Array(x.n).fill(x.what) : x.kind === 'worth' || x.kind === 'quiet' ? ['gold', 'gold', 'gold'] : [];
        expect(taskDone(x, [], did)).toBe(false);
        expect(taskDone(x, goods, { safes: 1, places: [x.what ?? ''], loud: 0 })).toBe(true);
        if (x.kind === 'quiet') expect(taskDone(x, goods, { ...did, loud: 1 })).toBe(false);
        if (x.kind === 'bring') expect(sizeOf(goods)).toBeLessThanOrEqual(CELLS[1]);
      }
    }
  });
  it('what comes from the device is looked at', () => {
    expect(readStash(null)).toBeNull();
    expect(readStash({ v: 2 })).toBeNull();
    const s = newStash(map) as unknown as Record<string, unknown>;
    s.money = -5;
    (s.store as Record<string, unknown>).goods = ['gold', 'moon'];
    (s.store as Record<string, unknown>).guns = [{ id: 'laser9', fit: {}, mag: 1 }, { id: 'kv7', fit: { optic: 'nothing' }, mag: 1e9 }];
    const r = readStash(s)!;
    expect(r.money).toBe(0);
    expect(r.store.goods).toEqual(['gold']);
    expect(r.store.guns).toHaveLength(1);
    expect(r.store.guns[0]!.fit).toEqual({});
    expect(readStash(JSON.parse(JSON.stringify(newStash(map))))).toEqual(newStash(map));
  });
});

describe('Salvage: goods', () => {
  it('safes hold the best, and every thing turns up', () => {
    let r = 7;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, mean = (tier: number) => worthOf(Array.from({ length: 3000 }, () => rollGood('city', tier, rnd))) / 3000;
    const m = [1, 2, 3, 4].map(mean);
    expect(m[0]).toBeLessThan(m[1]!);
    expect(m[1]).toBeLessThan(m[2]!);
    expect(m[2]).toBeLessThan(m[3]!);
    const seen = new Set(Array.from({ length: 6000 }, (_, i) => rollGood(null, 1 + (i % 4), rnd)));
    expect(seen.size).toBe(GOOD_IDS.length);
    for (const g of GOOD_IDS) expect(GOODS[g].size).toBeLessThanOrEqual(CELLS[0]);
  });
  it('weight costs pace, little by little', () => {
    let last = 1;
    for (let kg = 0; kg < 80; kg++) {
      const p = paceOf(kg);
      expect(p).toBeLessThanOrEqual(last);
      expect(last - p).toBeLessThan(0.02);
      last = p;
    }
    expect(last).toBeGreaterThan(0.6);
  });
});

describe('Salvage: a raid', () => {
  const begin = (seed: number) => {
    const m = new Match(map, { mapId: 'meridian_island', mode: 'sv', botDifficulty: 'regular', seed, scenario: selectScenario('meridian_island', 'sv', seed) });
    m.raid!.kit = { ...bareKit(), guns: [{ id: 'kv7', fit: {}, mag: 30 }], ammo: { light: 0, medium: 90, heavy: 0, shell: 0 }, vest: 1, pack: 2, armor: 50 };
    const me = m.addPlayer({ id: 'me', name: 'Me', isBot: false });
    for (let i = 0; i < 29; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true });
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    return { m, me, raid: m.raid!, bag: () => m.royale!.of.get('me')!.bag };
  };
  const wait = (m: Match, s: number) => { for (let i = 0; i < s * 30; i++) m.step(1 / 30); };

  it('begins with what one brought, away from everybody else, with ways out that can be reached', () => {
    for (const seed of [1, 2, 3]) {
      const { m, me, raid, bag } = begin(seed);
      expect(me.weapons[0]!.id).toBe('kv7');
      expect(bag().ammo.medium).toBe(90);
      expect(bag().pack).toBe(2);
      expect(raid.ways.map((w) => w.kind).sort()).toEqual(['boat', 'boat', 'ferry', 'paid']);
      expect(raid.safes.length).toBeGreaterThan(8);
      expect(raid.guards.size).toBe(RAID.guards);
      for (const p of m.players.values()) if (p.isBot) expect(vdist2d(p.move.pos, me.move.pos)).toBeGreaterThan(150);
      for (const w of raid.ways) expect(vdist2d(w.at, raid.landing)).toBeGreaterThan(200);
    }
  }, 60000);
  it('a boat takes one along after twelve seconds; a wound starts them again; it ends there', () => {
    const { m, me, raid, bag } = begin(4), w = raid.ways.find((x) => x.kind === 'boat')!;
    bag().goods.push('gold', 'camera');
    for (const p of m.players.values()) if (p.isBot) p.alive = false;
    Object.assign(me.move.pos, w.at);
    wait(m, 8);
    expect(raid.waiting.get('me')!.t).toBeGreaterThan(7);
    m.applyDamage(me, null, 5, 'torso', 'kv7', 10, { ...me.move.pos });
    wait(m, 0.2);
    expect(raid.waiting.get('me')!.t).toBeLessThan(0.3);
    wait(m, 14);
    expect(raid.away.get('me')!.worth).toBe(1940);
    // the last look back at the shore
    wait(m, 3.5);
    expect(m.ended).toBe(true);
    expect(raid.carried(me).goods).toEqual(['gold', 'camera']);
  }, 60000);
  it('the near boatman wants a thing, the ferry comes when it comes', () => {
    const { m, me, raid, bag } = begin(5), paid = raid.ways.find((x) => x.kind === 'paid')!, ferry = raid.ways.find((x) => x.kind === 'ferry')!;
    for (const p of m.players.values()) if (p.isBot) p.alive = false;
    Object.assign(me.move.pos, ferry.at);
    wait(m, 14);
    expect(raid.waiting.has('me')).toBe(false);
    expect(raid.open(ferry, raid.start + RAID.ferry[0]! + 5)).toBe(true);
    expect(raid.open(ferry, raid.start + RAID.ferry[0]! + RAID.lies + 1)).toBe(false);
    Object.assign(me.move.pos, paid.at);
    wait(m, 14);
    expect(raid.away.has('me')).toBe(false);
    expect(raid.waiting.get('me')!.no).toBe('pay');
    bag().goods.push('gold', 'camera', 'books');
    wait(m, 13);
    expect(raid.away.has('me')).toBe(true);
    expect(bag().goods).toEqual(['gold', 'books']);
  }, 60000);
  it('a safe opens for whoever stays at it, and calls the guards', () => {
    const { m, me, raid } = begin(6), s = raid.safes[0]!, n = [...m.royale!.items.values()].filter((i) => i.what.k === 'good').length;
    for (const p of m.players.values()) if (p.isBot && !raid.isGuard(p.id)) p.alive = false;
    me.hp = 1e6;
    Object.assign(me.move.pos, { x: s.pos.x + Math.sin(s.yaw) * 0.9, y: s.pos.y + 0.05, z: s.pos.z + Math.cos(s.yaw) * 0.9 });
    for (const [id, i] of [...m.royale!.items]) if (vdist2d(i.pos, s.pos) < 4) m.royale!.items.delete(id);
    const left = [...m.royale!.items.values()].filter((i) => i.what.k === 'good').length;
    for (let i = 0; i < RAID.safe * 30 + 10; i++) (me.input.take = true), (me.yaw = me.input.yaw = s.yaw + Math.PI), m.step(1 / 30);
    expect([s.open, s.done, vdist2d(me.move.pos, s.pos), me.move.pos.y - s.pos.y, m.royale!.aimed(me)?.what ?? null]).toEqual([true, expect.any(Number), expect.any(Number), expect.any(Number), expect.anything()]);
    expect(n).toBeGreaterThan(200);
    expect([...m.royale!.items.values()].filter((i) => i.what.k === 'good').length).toBeGreaterThanOrEqual(left + 2);
    expect(raid.deeds('me').safes).toBe(1);
  }, 60000);
  it('what one lays down stays down, also for hands that take things in passing', () => {
    const { m, me, bag } = begin(8), r = m.royale!, of = r.of.get('me')!;
    of.auto = true;
    bag().goods = ['radio'];
    r.leave(me, { k: 'good', id: 'radio' });
    for (let i = 0; i < 90; i++) m.step(1 / 60);
    expect(bag().goods).toEqual([]);
    // what lies there of its own comes along
    r.lay({ k: 'good', id: 'camera' }, 1, me.move.pos);
    for (let i = 0; i < 90; i++) m.step(1 / 60);
    expect(bag().goods).toEqual(['camera']);
  }, 60000);

  it('bags hold so much and no more, and weight is felt', () => {
    const { m, me, raid, bag } = begin(8);
    const light = raid.pace(me);
    while (sizeOf(bag().goods) + 2 <= CELLS[2]) bag().goods.push('gold');
    expect(kgOf(bag().goods)).toBe(80);
    expect(raid.pace(me)).toBeLessThan(light - 0.2);
    expect(m.royale!.of.get('me')!.bag.goods.length).toBe(8);
  }, 60000);
});
