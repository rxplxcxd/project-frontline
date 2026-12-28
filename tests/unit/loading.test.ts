import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@colyseus/core', () => import('./loopbackRoom'));

import { beatsOf, Lack, reloadLength, reloadPhase, WEAPONS, type Loadout, type PlayerInput, type WeaponState, makeBox } from '@frontline/game-core';
import { field, type Field } from './field';
import { Loopback } from './loopback';

const DT = 1 / 60, MAGS = Object.values(WEAPONS).filter((d) => !d.perShellReload).map((d) => d.id);
const FITTED: Loadout[] = [{}, { magazine: 'extmag' }, { magazine: 'fastmag' }];
const all = (w: WeaponState): number => w.mag + w.reserve;

/** Steps until the weapon is whole and nothing is loaded any more; returns how long that took (s). */
function settle(f: Field, w: WeaponState, most = 9): number {
  let n = 0;
  while ((w.reloading || w.lack) && n * DT < most) f.step(), n++;
  expect(w.reloading || w.lack, `${w.id} is loaded after ${most} s`).toBeFalsy();
  return n * DT;
}

describe('what one sees is what one has', () => {
  it.each(MAGS.flatMap((id) => FITTED.flatMap((l) => ([3, 0] as const).map((mag) => [id, l.magazine ?? 'plain', mag, l] as const))))('%s, %s, %i rounds left', (id, _, mag, loadout) => {
    const f = field(id, { loadout }), w = f.me.weapons[0]!, b = w.def.beats[mag ? 'half' : 'empty'], sec = mag ? w.def.reloadTime : w.def.reloadEmptyTime;
    w.mag = mag;
    const rounds = all(w), from = f.m.time;
    f.step({ reload: true });
    let shot = 0;
    for (let k = 0; k < 400 && !shot; k++) {
      // the finger is on the trigger all the time (and pulls anew at the end)
      const t = (f.m.time - from - DT) / sec;
      if (w.reloading) {
        expect(all(w), 'no round is lost or made').toBe(rounds);
        if (t < b.out - 0.02) expect([w.mag, w.lack]).toEqual([mag, Lack.Nothing]);
        if (t > b.out + 0.02 && t < b.seat - 0.02) expect([w.mag, w.lack], 'only what is in the chamber').toEqual([mag ? 1 : 0, Lack.Mag]);
        if (t > b.seat + 0.02) expect(w.mag).toBe(w.def.magSize);
        if (!mag && t > b.seat + 0.02 && t < b.bolt - 0.02) expect(w.lack).toBe(Lack.Round);
        if (t > (mag ? b.seat : b.bolt) + 0.02) expect(w.lack).toBe(Lack.Nothing);
      }
      if (f.step({ fire: k % 2 === 0 }).some((e) => e.t === 'shot')) shot = f.m.time - from - DT;
    }
    // it fires when it is done, and not a moment before
    expect(shot).toBeGreaterThanOrEqual(sec - 1e-6);
    expect(shot).toBeLessThan(sec + 3 * DT);
  });

  it('the beats come one after the other, with time for the hands between them', () => {
    for (const d of Object.values(WEAPONS)) for (const [way, b] of Object.entries(d.beats)) {
      const sec = reloadLength(d, way as 'half'), at = `${d.id} ${way}`;
      if (!d.perShellReload) expect(b.out * sec, `${at}: to the magazine`).toBeGreaterThan(0.14);
      expect((b.fetch - b.out) * sec, `${at}: to the pouch`).toBeGreaterThan(d.perShellReload ? 0.13 : 0.29);
      expect((b.seat - b.fetch) * sec, `${at}: from the pouch to the well`).toBeGreaterThan(d.perShellReload ? 0.19 : 0.36);
      if (way === 'empty') expect((b.bolt - b.seat) * sec, `${at}: to the bolt`).toBeGreaterThan(0.26);
      else expect(b.bolt).toBe(0);
      expect((1 - Math.max(b.seat, b.bolt)) * sec, `${at}: and back`).toBeGreaterThan(d.perShellReload ? 0.08 : 0.35);
    }
  });
});

/** What can take the hands off a reload; each ends with the weapon in the hands again. */
const CUTS: Record<string, (f: Field) => void> = {
  'a blow': (f) => void f.step({ melee: true }),
  'the other weapon': (f) => {
    f.step({ slot: 1 });
    for (let k = 0; k < 40; k++) f.step({ slot: 1 });
    f.step({ slot: 0 });
  },
  'a grenade that is put away again': (f) => {
    for (let k = 0; k < 10; k++) f.step({ throwing: true });
    f.step({ throwing: true, melee: true });
    f.step();
  },
  'a grenade': (f) => {
    for (let k = 0; k < 24; k++) f.step({ throwing: true });
    f.step();
  },
  'a bandage begun and left': (f) => {
    f.me.hp = 40;
    f.step({ heal: true });
    for (let k = 0; k < 12; k++) f.step();
    f.step({ heal: true });
  },
};

describe('a reload that is cut short', () => {
  it.each(Object.keys(CUTS).flatMap((cut) => [...MAGS, 'm12'].map((id) => [cut, id] as const)))('by %s: %s keeps what is in, and the rest goes on by itself', (cut, id) => {
    for (const mag of [3, 0]) {
      const d = WEAPONS[id]!, way = mag ? 'half' : 'empty', b = d.beats[way], len = reloadLength(d, way);
      for (let at = 0.05; at < len - 0.05; at += id === 'm12' ? 0.1 : 0.17) {
        // (not in the very step of a beat, there both would be right)
        if ([b.out, b.seat, b.bolt].some((x) => x && Math.abs(x * len - at) < 0.05)) continue;
        const f = field(id), w = f.me.weapons[0]!;
        w.mag = mag;
        const rounds = all(w);
        f.step({ reload: true });
        while (reloadPhase(w, f.m.time).r * len < at && w.reloading) f.step();
        const r = reloadPhase(w, f.m.time).r, lack = w.lack, has = w.mag;
        CUTS[cut]!(f);
        expect(all(w)).toBe(rounds);
        expect(w.mag, `${way} at ${at.toFixed(2)} s`).toBe(has);
        const what = `${id} ${way} cut at ${at.toFixed(2)} s`;
        if (!w.reloading) expect(w.lack, what).toBe(lack);
        // nobody presses anything any more
        const took = settle(f, w, d.perShellReload ? 5 : len + 1);
        expect(all(w)).toBe(rounds);
        if (!d.perShellReload) {
          expect(w.mag, what).toBe(r < b.out ? mag : d.magSize);
          // and it takes no longer than a whole one would have
          if (lack) expect(took, what).toBeLessThan(len + 0.6);
          if (lack === Lack.Round) expect(took, what).toBeLessThan((1 - b.bolt) * len + 0.26 + 0.75);
          else if (!lack) expect(took, what).toBe(0);
        } else if (lack) expect(w.mag).toBeGreaterThan(0);
      }
    }
  });

  it('nobody shoots with a weapon that lacks something, and rounds that are picked up meanwhile cost none', () => {
    const f = field('kv7'), w = f.me.weapons[0]!;
    w.mag = 20;
    f.step({ reload: true });
    while (w.lack !== Lack.Mag) f.step();
    f.step({ melee: true });
    let shots = 0;
    for (let k = 0; w.lack; k++) shots += f.step({ fire: k % 3 === 0 }).filter((e) => e.t === 'shot').length;
    expect(shots).toBe(0);
    // the reserve is over its measure for as long as the old magazine's rounds are in it
    const g = field('kv7'), v = g.me.weapons[0]!, has = all(v) - 10;
    v.mag -= 10;
    g.step({ reload: true });
    while (v.lack !== Lack.Mag) g.step();
    expect(v.reserve).toBeGreaterThan(v.def.reserve);
    (g.m.gear.drops as unknown as object[]).push({ id: 900, item: 'ammo', pos: { x: 0, y: 0, z: 0 }, until: 1e9, t: 0 });
    g.step({ take: true });
    settle(g, v);
    expect(all(v)).toBe(has);
  });

  it('a new life begins with a weapon that is whole', () => {
    const { m, me, foe, step } = field(), w = me.weapons[0]!;
    w.mag = 9;
    step({ reload: true });
    while (w.lack !== Lack.Mag) step();
    m.applyDamage(me, foe, 500, 'torso', 'kv7', 10, foe.move.pos, false, true);
    for (let k = 0; k < 60 * 6 && !me.alive; k++) m.step(DT);
    expect([w.mag, w.reserve, w.lack, w.reloading]).toEqual([w.def.magSize, w.def.reserve, Lack.Nothing, false]);
  });
});

describe('whoever pulls while the magazine is changed', () => {
  /** Loads and pulls so long before the end of it, for so long; when the shots came, counted from the end. */
  const shots = (id: string, mag: number, before: number, held: number): number[] => {
    const f = field(id), w = f.me.weapons[0]!, out: number[] = [];
    w.mag = mag;
    f.step({ reload: true });
    const end = w.reloadEnd, from = end - before;
    while (f.m.time < end + 0.5) if (f.step({ fire: f.m.time >= from - 1e-6 && f.m.time < from + held }).some((e) => e.t === 'shot')) out.push(f.m.time - end);
    return out;
  };

  it.each(MAGS.flatMap((id) => [[id, 3], [id, 0]] as const))('%s, %i left: a moment too early is not lost, a finger that rests there fires nothing', (id, mag) => {
    for (const before of [0.13, 0.06, 0.02]) {
      const s = shots(id, mag, before, 0.03);
      expect(s, `tapped ${before} s before the end`).toHaveLength(1);
      expect(s[0], `tapped ${before} s before the end`).toBeLessThan(0.02);
    }
    expect(shots(id, mag, 0.3, 0.03), 'much too early').toEqual([]);
    if (WEAPONS[id]!.fireMode !== 'auto') expect(shots(id, mag, 0.5, 0.9), 'held all the time').toEqual([]);
  });
});

describe('shell by shell', () => {
  const press = (f: Field, held: (k: number) => Partial<PlayerInput>, most: number): { shots: number[]; mags: number[] } => {
    const shots: number[] = [], mags: number[] = [], from = f.m.time;
    for (let k = 0; k < most; k++) {
      if (f.step(held(k)).some((e) => e.t === 'shot')) shots.push(f.m.time - from);
      mags.push(f.me.weapons[0]!.mag);
    }
    return { shots, mags };
  };

  it('each counts as it goes in, the first of an empty one through the port', () => {
    const d = WEAPONS.m12!, f = field('m12'), w = f.me.weapons[0]!;
    w.mag = 0;
    f.step({ reload: true });
    const from = f.m.time, seen: number[] = [];
    let lacked = 0;
    for (let k = 0, had = 0; w.reloading; k++) {
      f.step();
      if (w.lack) lacked += DT;
      if (w.mag > had) seen.push(f.m.time - from), (had = w.mag);
    }
    expect(w.mag).toBe(d.magSize);
    expect(seen).toHaveLength(d.magSize);
    expect(seen[0]).toBeCloseTo(d.reloadEmptyTime * d.beats.empty.seat, 1);
    expect(seen[1]).toBeCloseTo(d.reloadEmptyTime + d.reloadTime * d.beats.half.seat, 1);
    for (let k = 3; k < seen.length; k++) expect(seen[k]! - seen[k - 1]!).toBeCloseTo(d.perShellReload!, 1);
    // the pump stands open from the first shell to its own beat
    expect(lacked).toBeCloseTo((d.beats.empty.bolt - d.beats.empty.seat) * d.reloadEmptyTime, 1);
  });

  it('whoever pulls while there is none in the chamber gets the shot as soon as there is one, and one only', () => {
    const f = field('m12'), w = f.me.weapons[0]!, d = w.def;
    w.mag = 0;
    f.step({ reload: true });
    const { shots } = press(f, (k) => ({ fire: k > 10 }), 90);
    expect(shots).toHaveLength(1);
    expect(shots[0]).toBeGreaterThan(d.reloadEmptyTime * d.beats.empty.bolt);
    expect(shots[0]).toBeLessThan(d.reloadEmptyTime * d.beats.empty.bolt + 0.2);
  });

  it('comes back up before it fires, whether the tube is full or the loading is cut short, and a tap is enough', () => {
    for (const mag of [2, 6]) {
      const f = field('m12'), w = f.me.weapons[0]!;
      w.mag = mag;
      f.step({ reload: true });
      while (w.mag === mag) f.step();
      // the one is pulled in the middle of the next shell, the other at the moment the last one is in
      for (let k = 0; mag === 2 ? k < 20 : w.reloading; k++) f.step();
      const { shots } = press(f, (k) => ({ fire: k === 0 }), 60);
      expect(shots, `${mag} in it`).toHaveLength(1);
      expect(shots[0], `${mag} in it`).toBeGreaterThan(0.15);
      expect(shots[0], `${mag} in it`).toBeLessThan(0.21);
    }
  });

  it('the pull that found it empty only starts the loading, and a finger that stays on the trigger does not stop it', () => {
    const f = field('m12'), w = f.me.weapons[0]!;
    w.mag = 0;
    const { shots, mags } = press(f, () => ({ fire: true }), 330);
    expect(shots).toHaveLength(0);
    expect(mags.at(-1)).toBe(w.def.magSize);
  });

  it('the hand that loads is the hand that pumps: nothing goes in before the pump is home', () => {
    const d = WEAPONS.m12!;
    // how long after the shot it is asked for, and when the loading begins
    for (const [asked, begins] of [[0.02, d.handwork!], [0.3, d.handwork!], [0.6, 0.6]] as const) {
      const f = field('m12'), w = f.me.weapons[0]!;
      w.mag = 4;
      while (!f.step({ fire: true }).some((e) => e.t === 'shot'));
      const from = f.m.time;
      while (f.m.time - from < asked) f.step();
      f.step({ reload: true });
      expect(w.reloading).toBe(true);
      while (w.mag === 3) f.step();
      expect(f.m.time - from, `asked for after ${asked} s`).toBeCloseTo(begins + d.reloadTime * d.beats.half.seat, 1);
    }
  });

  it('cut short between shell and pump, the pump is closed first', () => {
    const f = field('m12'), w = f.me.weapons[0]!;
    w.mag = 0;
    f.step({ reload: true });
    while (w.lack !== Lack.Round) f.step();
    f.step({ melee: true });
    expect([w.mag, w.lack, w.reloading]).toEqual([1, Lack.Round, false]);
    let shots = 0;
    for (let k = 0; w.lack; k++) shots += f.step({ fire: k % 3 === 0 }).filter((e) => e.t === 'shot').length;
    expect(shots).toBe(0);
  });
});

describe('a bolt that is worked by hand', () => {
  it('has taken its round out of the magazine before that leaves the weapon, and whoever waits loses no time', () => {
    const d = WEAPONS.lr50!;
    for (const [asked, begins] of [[0.02, d.handwork!], [0.9, 0.9]] as const) {
      const f = field('lr50'), w = f.me.weapons[0]!;
      while (!f.step({ fire: true, ads: true }).some((e) => e.t === 'shot'));
      const from = f.m.time;
      while (f.m.time - from < asked) f.step();
      f.step({ reload: true });
      while (w.lack !== Lack.Mag) f.step();
      expect(w.mag).toBe(1);
      expect(f.m.time - from, `asked for after ${asked} s`).toBeCloseTo(begins + d.reloadTime * d.beats.half.out, 1);
    }
  });
});

describe('opponents', () => {
  it('load by the same rules: nothing is lost, nobody is left with an open weapon', () => {
    const { m, w: ground } = field('kv7'), odd: string[] = [], open = new Map<string, number>();
    // the starting points of one side lie beyond the bare floor: without more of it that side falls out of the world as soon as it stands there
    ground.add(makeBox(-200, -1, -200, 200, -0.001, 200, 'concrete'));
    const bots = ['kv7', 'm12', 'lr50', 'sr3', 'vx9'].map((primary, i) => m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true, team: i % 2, primary, difficulty: 'elite' }));
    let loads = 0;
    for (let k = 0; k < 60 * 70; k++) {
      m.step(DT, false);
      loads += m.drainEvents().filter((e) => e.t === 'reload').length;
      for (const p of bots) {
        const w = p.weapons[p.current]!;
        if (w.mag > w.def.magSize || w.mag < 0 || w.reserve < 0 || (w.lack === Lack.Mag && w.mag > 1)) odd.push(`${p.id} ${w.id} ${w.mag}/${w.reserve} ${w.lack}`);
        const idle = p.alive && w.lack && !w.reloading && !m.gear.busy(p) ? (open.get(p.id) ?? 0) + DT : 0;
        open.set(p.id, idle);
        if (idle > 1.2) odd.push(`${p.id} carries an open ${w.id}`);
      }
    }
    expect(loads).toBeGreaterThan(5);
    expect(odd).toEqual([]);
  });
});

let net: Loopback | null = null;
afterEach(() => {
  net?.close();
  net = null;
});

describe('online', () => {
  it.each([['kv7', 60, 30, 60, 11], ['kv7', 180, 80, 30, 5], ['p9', 120, 60, 120, 23], ['sr3', 60, 60, 45, 3], ['m12', 90, 40, 60, 8]])('%s at ping %i ms, jitter %i ms, %i pictures a second: whatever cuts a reload short, both ends agree within a second', (weapon, ping, jitter, fps, seed) => {
    const sidearm = weapon === 'p9', n = (net = new Loopback({ seed, slips: 0 })), a = n.join('alpha', { ping, jitter, fps, ...(sidearm ? {} : { primary: weapon }) });
    expect(n.run(5, () => a.me?.alive)).toBe(true);
    n.run(2.5);
    const slot = sidearm ? 1 : 0, w = a.me.weapons[slot]!, t = a.there.weapons[slot]!, len = w.def.reloadTime;
    if (sidearm) a.input.slot = 1;
    n.run(1);
    let worst = 0;
    for (let k = 0; k < 14; k++) {
      Object.assign(w, { mag: k % 3 ? 4 : 0, reserve: 60 });
      Object.assign(t, { mag: k % 3 ? 4 : 0, reserve: 60 });
      a.press({ reload: true });
      n.run(0.12 + n.rand() * len * 0.95);
      a.press({ melee: true });
      const apart = (): boolean => w.mag !== t.mag || w.reserve !== t.reserve || w.lack !== t.lack || w.reloading !== t.reloading;
      // (it may go on where it was: that has to end alike, too)
      n.run(len + 1.9);
      const from = n.now;
      n.run(1.5, () => !apart());
      worst = Math.max(worst, n.now - from);
      expect([w.mag, w.reserve, w.lack, w.reloading], `cut ${k}`).toEqual([t.mag, t.reserve, t.lack, t.reloading]);
      expect(w.lack).toBe(Lack.Nothing);
      n.run(0.5);
    }
    expect(worst).toBeLessThan(1000);
  });

  it('a count that went astray is put right within a second, and the rounds fired meanwhile are not given back', () => {
    const n = (net = new Loopback({ slips: 0 })), a = n.join('alpha', { ping: 120, jitter: 40 });
    expect(n.run(5, () => a.me?.alive)).toBe(true);
    n.run(2.5);
    const w = a.me.weapons[0]!, t = a.there.weapons[0]!;
    w.mag = 25;
    n.run(1.1);
    expect([w.mag, w.reserve]).toEqual([t.mag, t.reserve]);
    // in the middle of a burst nothing is corrected by mistake
    a.input.fire = true;
    const seen: number[] = [];
    n.run(1.6, () => (seen.push(w.mag), false));
    a.input.fire = false;
    seen.forEach((v, i) => i && expect(v - seen[i - 1]!, `picture ${i}`).toBeLessThanOrEqual(0));
    n.run(0.4);
    expect(w.mag).toBe(t.mag);
  });

  it('others are seen to load shell by shell, and from empty for longer', () => {
    const n = (net = new Loopback({ slips: 0 })), a = n.join('alpha', { primary: 'm12' }), b = n.join('bravo', {});
    expect(n.run(5, () => a.me?.alive && b.me?.alive)).toBe(true);
    n.run(2.5);
    // side by side, so that they see each other
    Object.assign(b.there.move.pos, { ...a.there.move.pos, x: a.there.move.pos.x + 1.2 });
    n.run(0.5);
    a.me.weapons[0]!.mag = a.there.weapons[0]!.mag = 0;
    a.press({ reload: true });
    const ways: string[] = [], seen = b.session.players.get('alpha')!.weapons[0]!;
    n.run(6, () => {
      const at = seen.reloading ? `${seen.way}${seen.reloadFrom.toFixed(2)}` : '';
      if (at && ways.at(-1) !== at) ways.push(at);
      return ways.length > 2 && !seen.reloading;
    });
    expect(ways[0]!.startsWith('empty'), ways.join()).toBe(true);
    expect(ways.length).toBeGreaterThanOrEqual(seen.def.magSize);
    expect(beatsOf(seen)).toBeTruthy();
  });
});
