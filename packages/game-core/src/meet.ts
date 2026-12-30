/**
 * One player, two devices: how a profile that went on here meets the one that went on there. Both started from the same save (`base`), so what was
 * earned on each side since then is added up; what was chosen (a camo, a loadout, the name) is taken from the side that changed it.
 */
import { ARMS } from './weapons.js';
import { BOOKED, climb, COSMETICS, MAX_LEVEL, MAX_MASTERY, masteryXpForLevel, migrateProfile, repXpForLevel, xpForLevel, type Challenge, type Profile } from './progression.js';

type Rung = { level: number; xp: number };
/** All points it took to get there. */
const climbed = (v: Rung | undefined, need: (l: number) => number): number => {
  let n = v?.xp ?? 0;
  for (let l = 1; l < (v?.level ?? 1); l++) n += need(l);
  return n;
};
/** And back: the level so many points make. */
const rung = (points: number, need: (l: number) => number, top: number): Rung => {
  const { level, xp } = climb(1, 0, Math.max(0, points), need, top);
  return { level, xp };
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** What was chosen: ours if we changed it, theirs otherwise. */
const chosen = <T>(b: T, m: T, t: T): T => (same(b, m) ? t : m);
/** What was earned on both sides. */
const earned = (b = 0, m = 0, t = 0): number => Math.max(0, t + (m - b));
const keys = (...o: object[]): string[] => [...new Set(o.flatMap((x) => Object.keys(x)))];
const union = <T>(...l: T[][]): T[] => [...new Set(l.flat())];

/** The same for a table of choices, entry by entry. */
function table<T>(b: Record<string, T>, m: Record<string, T>, t: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of keys(m, t)) {
    const v = chosen(b[k], m[k], t[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function meet(base: Profile, mine: Profile, theirs: Profile): Profile {
  const p = JSON.parse(JSON.stringify(theirs)) as Profile, sum = (k: 'credits' | 'totalXp') => earned(base[k], mine[k], theirs[k]);
  for (const k of ['name', 'equippedCard', 'equippedTitle', 'primary', 'secondary', 'kit'] as const) p[k] = chosen(base[k], mine[k], theirs[k]) as never;
  p.loadouts = table(base.loadouts, mine.loadouts, theirs.loadouts);
  p.camos = table(base.camos, mine.camos, theirs.camos);
  p.settings = table(base.settings, mine.settings, theirs.settings);
  p.credits = sum('credits');
  p.totalXp = sum('totalXp');
  let points = earned(climbed(base, xpForLevel), climbed(mine, xpForLevel), climbed(theirs, xpForLevel));

  for (const id of keys(mine.mastery, theirs.mastery)) {
    const [b, m, t] = [base.mastery[id], mine.mastery[id], theirs.mastery[id]];
    p.mastery[id] = { ...rung(earned(climbed(b, masteryXpForLevel), climbed(m, masteryXpForLevel), climbed(t, masteryXpForLevel)), masteryXpForLevel, MAX_MASTERY), kills: earned(b?.kills, m?.kills, t?.kills) };
  }
  for (const id of keys(mine.reputation, theirs.reputation)) {
    const all = [base.reputation[id], mine.reputation[id], theirs.reputation[id]].map((v) => climbed(v, repXpForLevel)) as [number, number, number];
    p.reputation[id] = rung(earned(...all), repXpForLevel, Infinity);
  }

  const best = new Set(['bestStreak', 'longest']);
  for (const k of keys(mine.stats, theirs.stats) as (keyof Profile['stats'])[]) {
    if (k === 'medals') continue;
    const [b, m, t] = [base.stats[k], mine.stats[k], theirs.stats[k]] as [number | undefined, number | undefined, number | undefined];
    (p.stats as Record<string, unknown>)[k] = best.has(k) ? Math.max(m ?? 0, t ?? 0) : earned(b, m, t);
  }
  p.stats.medals = Object.fromEntries(keys(mine.stats.medals, theirs.stats.medals).map((k) => [k, earned(base.stats.medals[k], mine.stats.medals[k], theirs.stats.medals[k])]));
  p.records = Object.fromEntries((keys(mine.records, theirs.records) as (keyof Profile['records'])[]).map((k) => [k, Math.max(mine.records[k] ?? 0, theirs.records[k] ?? 0)]));

  p.owned = union(theirs.owned, mine.owned);
  p.achievements = union(theirs.achievements, mine.achievements);
  p.booked = union(mine.booked.filter((x) => !theirs.booked.includes(x)), theirs.booked).slice(0, BOOKED);
  p.tutorialDone = mine.tutorialDone || theirs.tutorialDone;
  const old = new Set(theirs.history.map((x) => x.id ?? x.date));
  p.history = [...mine.history.filter((x) => !old.has(x.id ?? x.date)), ...theirs.history].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 30);

  // challenges of today and of this week; one that was finished on both sides was paid twice
  const at = (l: Challenge[], id: string) => l.find((c) => c.id === id), late = mine.challengeDay > theirs.challengeDay ? mine : theirs, wk = mine.challengeWeek === theirs.challengeWeek || +mine.challengeWeek.slice(1) < +theirs.challengeWeek.slice(1) ? theirs : mine;
  p.challengeDay = late.challengeDay;
  p.challengeWeek = wk.challengeWeek;
  p.challenges = [...late.challenges.filter((c) => c.kind === 'daily'), ...wk.challenges.filter((c) => c.kind === 'weekly' || c.kind === 'operation'), ...theirs.challenges.filter((c) => c.kind === 'career')].map((c) => {
    const b = at(base.challenges, c.id), m = at(mine.challenges, c.id), t = at(theirs.challenges, c.id);
    if (!m || !t) return { ...c };
    const done = m.done || t.done;
    if (m.done && t.done && !b?.done) {
      p.credits = Math.max(0, p.credits - c.reward);
      p.totalXp = Math.max(0, p.totalXp - c.xp);
      points -= c.xp;
    }
    return { ...c, done, claimed: m.claimed || t.claimed, progress: done ? Math.max(m.progress, t.progress) : Math.min(c.target, earned(b?.progress, m.progress, t.progress)) };
  });
  Object.assign(p, rung(points, xpForLevel, MAX_LEVEL));
  // what the level of both together opens
  for (const c of COSMETICS) if (c.unlock?.level && c.unlock.level <= p.level && !p.owned.includes(c.id)) p.owned.push(c.id);
  if (ARMS[p.primary] && ARMS[p.primary]!.unlockLevel > p.level) p.primary = 'kv7';
  return migrateProfile(p);
}

/** Whether anything was ever earned or bought in it: a new start need not be asked about. */
export const played = (p: Profile): boolean => p.totalXp > 0 || p.stats.matches > 0 || p.owned.length > 1;
