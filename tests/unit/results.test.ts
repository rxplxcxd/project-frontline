import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyMatch, climb, COSMETICS, getMap, Match, masteryXpForLevel, MAX_LEVEL, MAX_MASTERY, migrateProfile, newProfile, newStats, nextGoals, nextUnlock,
  outcomeOf, podium, refreshChallenges, REWARD_ORDER, rng, selectScenario, unlocksAt, WEAPONS, xpForLevel,
  type MatchResult, type PlayerStats, type Profile,
} from '@frontline/game-core';
import { labReport } from '../../apps/game-client/src/dev/labReport';
import { highlights, keepReport, loadReports, type MatchReport } from '../../apps/game-client/src/ui/results/report';
import { nearest } from '../../apps/game-client/src/ui/focusNav';

const DAY = new Date('2026-12-18');
const account = (o: Partial<PlayerStats>): PlayerStats => ({ ...newStats(), ...o });
const played = (o: Partial<MatchResult>): MatchResult => ({ mode: 'tdm', map: 'blackwater', operation: 'low_tide', faction: 'mis', outcome: 'win', duration: 600, stats: newStats(), ...o });
const sum = <T>(xs: T[], f: (x: T) => number | undefined): number => xs.reduce((n, x) => n + (f(x) ?? 0), 0);
/** All the experience a profile holds, whatever its level. */
const worth = (p: Profile): number => Array.from({ length: p.level - 1 }, (_, i) => xpForLevel(i + 1)).reduce((a, b) => a + b, 0) + p.xp;

describe('the books of a match', () => {
  it('what the lines say is exactly what the profile gains', () => {
    const r = rng(41), n = (max: number) => Math.floor(r() * (max + 1));
    for (let i = 0; i < 120; i++) {
      const p = newProfile('Test');
      p.level = 1 + n(60);
      p.xp = n(xpForLevel(p.level) - 1);
      p.totalXp = worth(p);
      refreshChallenges(p, DAY);
      for (const c of p.challenges) c.progress = Math.max(0, c.target - n(6));
      const outcome = (['win', 'podium', 'draw', 'loss', 'training', 'cut'] as const)[i % 6]!, over = i % 6 < 4, won = i % 6 < 2;
      const by = { combat: n(5000), medals: n(3000), finish: over ? 250 : 0, win: won ? 500 : 0 }, xp = by.combat + by.medals + by.finish + by.win;
      const before = structuredClone(p), rep = applyMatch(p, played({ outcome, duration: n(700), stats: account({ kills: n(40), assists: n(9), headshots: n(12), damage: n(4000), medals: { headshot: 1 + n(9), double: n(4) }, xp, xpBy: by, weaponXp: { kv7: n(9000), p9: n(900) }, weaponKills: { kv7: n(20) } }) }), DAY)!;
      expect(sum(rep.rewards, (x) => x.xp)).toBe(rep.xpGained);
      expect(sum(rep.rewards, (x) => x.credits)).toBe(rep.creditsGained);
      expect(p.credits - before.credits).toBe(rep.creditsGained);
      expect(rep.creditsBefore).toBe(before.credits);
      expect(p.totalXp - before.totalXp).toBe(rep.xpGained);
      expect(worth(p) - worth(before)).toBe(rep.xpGained);
      expect([rep.levelBefore, rep.xpBefore, rep.levelAfter, rep.xpAfter]).toEqual([before.level, before.xp, p.level, p.xp]);
      // every level is a line of its own, and none is missing
      expect(rep.rewards.filter((x) => x.kind === 'level').map((x) => x.level)).toEqual(Array.from({ length: p.level - before.level }, (_, k) => before.level + k + 1));
      // what was put into the locker is what the lines say
      expect(p.owned.filter((id) => !before.owned.includes(id)).sort()).toEqual(rep.rewards.filter((x) => x.kind === 'cosmetic').map((x) => x.item!).sort());
      // weapon levels: before, after, and the unlocks between them
      for (const m of rep.mastery) {
        const lines = rep.rewards.filter((x) => (x.kind === 'attachment' || x.kind === 'camo') && x.weapon === m.weapon).map((x) => x.item).sort(), due: string[] = [];
        for (let l = m.levelBefore + 1; l <= m.levelAfter; l++) due.push(...unlocksAt(m.weapon, l).map((u) => u.id));
        expect(lines).toEqual(due.sort());
        expect(p.mastery[m.weapon]).toMatchObject({ level: m.levelAfter, xp: m.after });
      }
      const order = rep.rewards.map((x) => REWARD_ORDER.indexOf(x.kind));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it('a match that comes in twice counts once', () => {
    const p = newProfile('Test'), r = played({ id: 'room-1:abc', stats: account({ kills: 9, xp: 900, xpBy: { combat: 900, medals: 0, finish: 0, win: 0 }, weaponXp: { kv7: 900 }, weaponKills: { kv7: 9 } }) });
    expect(applyMatch(p, r, DAY)).not.toBeNull();
    const once = structuredClone(p);
    expect(applyMatch(p, r, DAY)).toBeNull();
    expect(p).toEqual(once);
    // the profile went through storage in between, as after a reload
    const back = migrateProfile(JSON.parse(JSON.stringify(p)));
    expect(applyMatch(back, r, DAY)).toBeNull();
    expect(applyMatch(back, { ...r, id: 'room-2:abc' }, DAY)).not.toBeNull();
  });

  it('a place on the podium is a win, with its own words', () => {
    const p = newProfile('Test'), rep = applyMatch(p, played({ mode: 'ffa', outcome: 'podium', place: 3, stats: account({ kills: 4, xp: 1150, xpBy: { combat: 400, medals: 0, finish: 250, win: 500 } }) }), DAY)!;
    expect(rep.rewards.find((x) => x.item === 'win')).toMatchObject({ title: 'Podium bonus', detail: 'Place 3', xp: 500 });
    expect(p.stats.wins).toBe(1);
    expect(p.history[0]).toMatchObject({ result: 'win', place: 3 });
  });

  it('training earns experience and leaves the career alone', () => {
    const p = newProfile('Test'), was = structuredClone(p.stats), rep = applyMatch(p, played({ mode: 'training', outcome: 'training', stats: account({ kills: 30, deaths: 12, headshots: 9, xp: 1500, xpBy: { combat: 1500, medals: 0, finish: 0, win: 0 }, weaponXp: { kv7: 1500 }, weaponKills: { kv7: 30 } }) }), DAY)!;
    expect(rep.xpGained).toBeGreaterThanOrEqual(1500);
    expect(p.mastery.kv7!.kills).toBe(30);
    expect({ ...p.stats, playTime: 0 }).toEqual({ ...was, playTime: 0 });
    expect([p.history.length, Object.keys(p.records).length]).toEqual([0, 0]);
  });

  it('a match that broke off pays by the minute and does not spoil the win rate', () => {
    const credits = (duration: number) => {
      const p = newProfile('Test');
      applyMatch(p, played({ outcome: 'cut', duration }), DAY);
      expect([p.stats.matches, p.stats.wins, p.history[0]!.result]).toEqual([0, 0, 'cut']);
      return applyMatch(newProfile('Test'), played({ outcome: 'cut', duration }), DAY)!.rewards.find((x) => x.kind === 'credits')?.credits ?? 0;
    };
    expect(credits(0)).toBe(0);
    expect(credits(150)).toBe(75);
    expect(credits(9000)).toBe(150);
  });

  it('a record is one only when an older value was beaten', () => {
    const p = newProfile('Test'), go = (kills: number) => applyMatch(p, played({ stats: account({ kills, score: 100 }) }), DAY)!.records;
    expect(go(10)).toEqual([]);
    expect(go(9)).toEqual([]);
    expect(go(12)).toEqual([{ key: 'kills', value: 12, before: 10 }]);
    expect(p.records.kills).toBe(12);
  });
});

describe('levels and what comes next', () => {
  it('climbs several levels at once and stops at the top', () => {
    const three = xpForLevel(4) + xpForLevel(5) + xpForLevel(6);
    expect(climb(4, 0, three)).toEqual({ level: 7, xp: 0, need: xpForLevel(7) });
    expect(climb(4, 10, three - 11)).toEqual({ level: 6, xp: xpForLevel(6) - 1, need: xpForLevel(6) });
    expect(climb(MAX_LEVEL - 1, 0, 1e9)).toEqual({ level: MAX_LEVEL, xp: 0, need: 0 });
    expect(climb(MAX_LEVEL, 0, 5000)).toEqual({ level: MAX_LEVEL, xp: 0, need: 0 });
    expect(climb(1, 0, 1e9, masteryXpForLevel, MAX_MASTERY).level).toBe(MAX_MASTERY);
  });

  it('names a goal that is really ahead, with numbers that agree', () => {
    for (const level of [1, 2, 7, 13, 29, 64, MAX_LEVEL - 1]) {
      const p = newProfile('Test');
      Object.assign(p, { level, xp: Math.floor(xpForLevel(level) * 0.4) });
      p.mastery.kv7 = { level: 3, xp: 90, kills: 5 };
      for (const g of nextGoals(p, 'kv7')) {
        expect(g.have, g.title).toBeGreaterThanOrEqual(0);
        expect(g.have, g.title).toBeLessThan(g.need);
        const at = Number(g.at.match(/\d+$/)?.[0]);
        if (g.kind === 'weapon') expect(WEAPONS[g.weapon!]!.unlockLevel).toBe(at);
        if (g.kind === 'cosmetic') expect(COSMETICS.find((c) => c.id === g.item)!.unlock!.level).toBe(at);
        if (g.kind === 'weapon' || g.kind === 'cosmetic') {
          // exactly what is missing brings the player there, one point less does not
          const need = g.need - g.have;
          expect(climb(p.level, p.xp, need).level).toBe(at);
          expect(climb(p.level, p.xp, need - 1).level).toBe(at - 1);
        }
        if (g.kind === 'attachment' || g.kind === 'camo') expect(climb(3, 90, g.need - g.have, masteryXpForLevel, MAX_MASTERY).level).toBe(at);
      }
    }
  });

  it('promises nothing at the very top', () => {
    const p = newProfile('Test');
    Object.assign(p, { level: MAX_LEVEL, xp: 0 });
    p.mastery.kv7 = { level: MAX_MASTERY, xp: 0, kills: 900 };
    expect(nextGoals(p, 'kv7').filter((g) => g.kind !== 'challenge')).toEqual([]);
    expect(nextUnlock('kv7', MAX_MASTERY)).toBeNull();
    expect(nextUnlock('kv7', 1)).toMatchObject({ level: 2 });
  });
});

describe('the match keeps the account', () => {
  const setup = (mode: 'tdm' | 'ffa', players: number) => {
    const m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode, seed: 5, scenario: selectScenario('blackwater', mode, 1) });
    const all = Array.from({ length: players }, (_, i) => m.addPlayer({ id: `p${i}`, name: `P${i}`, team: mode === 'ffa' ? i : i % 2 }));
    m.step(1 / 60);
    for (const p of all) Object.assign(p, { alive: true, protectedUntil: 0 });
    const kill = (v: number, k: number, hs = false) => {
      all[v]!.alive = true;
      (m as unknown as { kill(v: unknown, k: unknown, w: string, hs: boolean, d: number, pen: boolean): void }).kill(all[v]!, all[k]!, 'kv7', hs, 20, false);
    };
    const finish = () => {
      m.timeLimit = m.time;
      m.step(1 / 60);
      expect(m.ended).toBe(true);
    };
    return { m, all, kill, finish };
  };
  const whole = (s: PlayerStats) => s.xpBy.combat + s.xpBy.medals + s.xpBy.finish + s.xpBy.win;

  it('every point has a source, and the end adds the last of them', () => {
    const { m, all, kill, finish } = setup('tdm', 4);
    for (let i = 0; i < 6; i++) kill(1 + (i % 2) * 2, 0, i % 2 === 0);
    kill(0, 1);
    m.teamScore = [7, 1];
    expect(m.result('p0')).toBeNull();
    finish();
    const [a, b] = [m.result('p0')!, m.result('p1')!];
    expect([a.outcome, b.outcome]).toEqual(['win', 'loss']);
    expect([a.stats.xpBy.finish, a.stats.xpBy.win, b.stats.xpBy.finish, b.stats.xpBy.win]).toEqual([250, 500, 250, 0]);
    for (const p of all) {
      expect(whole(p.stats)).toBe(p.stats.xp);
      expect(sum(Object.values(p.stats.weaponXp), (x) => x)).toBe(p.stats.xp);
    }
    expect(a.stats.weaponKills.kv7).toBe(6);
    expect(a.stats.medals.headshot).toBe(3);
    expect(a.place).toBe(1);
    // nothing moves any more: what was shown stays true
    const kept = structuredClone(a);
    for (let i = 0; i < 300; i++) m.step(1 / 60);
    expect(m.result('p0')).toEqual(kept);
  });

  it('without teams the best three win, but never more than half', () => {
    expect([2, 3, 4, 5, 6, 10, 50].map(podium)).toEqual([1, 1, 2, 2, 3, 3, 3]);
    const { m, kill, finish } = setup('ffa', 8);
    [5, 4, 3, 2].forEach((n, k) => { for (let i = 0; i < n; i++) kill(7, k); });
    finish();
    expect([0, 1, 2, 3].map((i) => m.result(`p${i}`)!.outcome)).toEqual(['win', 'podium', 'podium', 'loss']);
    expect([0, 1, 2, 3].map((i) => m.result(`p${i}`)!.stats.xpBy.win > 0)).toEqual([true, true, true, false]);
    expect([0, 1, 2, 3].map((i) => m.result(`p${i}`)!.place)).toEqual([1, 2, 3, 4]);
    expect([outcomeOf(true, -1, 0, 1, 8), outcomeOf(true, 1, 0, 1, 8), outcomeOf(true, 1, 1, 8, 8)]).toEqual(['draw', 'loss', 'win']);
  });

  it('duration counts from the first spawn', () => {
    const { m, finish } = setup('tdm', 2);
    for (let i = 0; i < 120; i++) m.step(1 / 60);
    m.addPlayer({ id: 'late', name: 'Late', team: 0 });
    for (let i = 0; i < 60; i++) m.step(1 / 60);
    finish();
    expect(m.result('late')!.duration).toBeLessThan(m.result('p0')!.duration);
  });
});

describe('the report on the screen', () => {
  const lab = (o: Partial<Parameters<typeof labReport>[0]> = {}) => labReport({ outcome: 'win', amount: 'some', players: 12, teams: true, ...o }).report;

  it('praises only what is true', () => {
    const best = (r: MatchReport, k: keyof MatchReport['rows'][number]['stats']) => Math.max(...r.rows.map((x) => x.stats[k]));
    for (const outcome of ['win', 'loss', 'draw', 'podium', 'cut'] as const) for (const amount of ['few', 'some', 'many', 'huge'] as const) {
      const r = lab({ outcome, amount, teams: outcome !== 'podium' }), mine = r.rows.find((x) => x.id === r.me)!, says = highlights(r);
      expect(says.length).toBeLessThanOrEqual(4);
      expect(new Set(says.map((h) => h.title)).size).toBe(says.length);
      for (const h of says) {
        if (h.title === 'Most kills') expect(mine.stats.kills).toBe(best(r, 'kills'));
        if (h.title === 'Most damage') expect(mine.stats.damage).toBe(best(r, 'damage'));
        if (h.title === 'Most assists') expect(mine.stats.assists).toBe(best(r, 'assists'));
        if (h.title === 'Best of the match') expect(r.rows[0]).toBe(mine);
        if (h.title.endsWith(' yet')) expect(r.progress.records.length).toBeGreaterThan(0);
      }
    }
    expect(highlights(lab({ outcome: 'training' }))).toEqual([]);
    // a poor match has no invented praise, a defeat keeps the real one
    expect(highlights(lab({ outcome: 'loss', amount: 'few' })).map((h) => h.title)).toEqual(['Best with the KV-7', 'Longest kill']);
    expect(highlights(lab({ outcome: 'loss', amount: 'many' })).length).toBeGreaterThan(1);
    expect(highlights(lab({ amount: 'none' }))).toEqual([]);
  });

  afterEach(() => vi.unstubAllGlobals());
  it('keeps the last matches once each, and survives broken storage', () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) });
    expect(loadReports()).toEqual([]);
    const r = lab();
    for (let i = 0; i < 14; i++) keepReport({ ...r, id: `m${i}` });
    keepReport({ ...r, id: 'm9' });
    expect(loadReports().map((x) => x.id)).toEqual(['m9', 'm13', 'm12', 'm11', 'm10', 'm8', 'm7', 'm6', 'm5', 'm4']);
    expect(loadReports()[0]).toEqual(JSON.parse(JSON.stringify({ ...r, id: 'm9' })));
    box.set('frontline.matches.v1', '{"half');
    expect(loadReports()).toEqual([]);
    box.set('frontline.matches.v1', '[null,{"id":3},{"id":"x","rows":[]}]');
    expect(loadReports()).toEqual([]);
  });
});

describe('focus with arrow keys and controller', () => {
  const box = (x: number, y: number, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }) as DOMRect;
  const at = (o: Record<string, DOMRect>) => Object.entries(o).map(([name, r]) => ({ el: name as unknown as HTMLElement, r }));

  it('goes to what lies in that direction, straight ahead first', () => {
    const grid = at({ a: box(0, 0), b: box(120, 0), c: box(240, 0), d: box(0, 60), e: box(120, 60), f: box(240, 60) });
    const go = (from: DOMRect, d: 'up' | 'down' | 'left' | 'right') => nearest(from, grid.filter((x) => x.r !== from), d);
    const [a, , , , e, f] = grid.map((x) => x.r) as [DOMRect, DOMRect, DOMRect, DOMRect, DOMRect, DOMRect];
    expect([go(a, 'right'), go(a, 'down'), go(a, 'left'), go(a, 'up')]).toEqual(['b', 'd', null, null]);
    expect([go(e, 'left'), go(e, 'right'), go(e, 'up')]).toEqual(['d', 'f', 'b']);
    expect(go(f, 'left')).toBe('e');
  });

  it('finds a wide button below a row of small ones and comes back', () => {
    const row = { t1: box(0, 0, 60), t2: box(80, 0, 60), t3: box(160, 0, 60) }, wide = box(0, 200, 500, 60);
    expect(nearest(row.t3, at({ go: wide }), 'down')).toBe('go');
    expect(nearest(wide, at(row), 'up')).toBe('t1');
  });
});
