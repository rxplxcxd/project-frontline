/** One player on two devices: nothing earned on either is lost or counted twice. */
import { describe, expect, it } from 'vitest';
import { meet, newProfile, refreshChallenges, type Profile } from '@frontline/game-core';
import { Sync, type Pick, type Remote, type Stored } from '../../apps/game-client/src/core/sync';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DAY = new Date('2026-12-30T12:00:00Z');
/** Plays a little: the way a match books it, in small. */
function earn(p: Profile, id: string, xp: number, credits: number, kills = 5): void {
  p.xp += xp;
  while (p.xp >= need(p.level)) p.xp -= need(p.level++);
  p.totalXp += xp;
  p.credits += credits;
  p.stats.kills += kills;
  p.stats.matches++;
  p.stats.bestStreak = Math.max(p.stats.bestStreak, kills);
  p.mastery.kv7!.kills += kills;
  p.booked.unshift(id);
  p.history.unshift({ id, date: new Date(DAY.getTime() + p.booked.length * 1000).toISOString(), mode: 'tdm', map: 'blackwater', result: 'win', kills, deaths: 1, xp });
}
const need = (l: number) => Math.round(900 + l * 140 + Math.pow(l, 1.6) * 12);
const start = (): Profile => { const p = newProfile('Mast'); refreshChallenges(p, DAY); return p; };

class Cloud implements Remote {
  d: Stored | null = null;
  writes = 0;
  /** Another device comes between, once. */
  between: (() => void) | null = null;
  down = false;
  here = true;
  async alive() { return this.here; }
  async read() { if (this.down) throw Object.assign(new Error(), { code: 'unavailable' }); return copy(this.d); }
  async write(rev: number, p: Profile) {
    if (this.down) throw Object.assign(new Error(), { code: 'unavailable' });
    const f = this.between; this.between = null; f?.();
    if ((this.d?.rev ?? 0) !== rev) return false;
    this.d = { rev: rev + 1, profile: copy(p) };
    this.writes++;
    return true;
  }
}
function device(c: Cloud, p: Profile, answer: Pick | null = null) {
  const m = new Map<string, string>(), asked: boolean[] = [], me = { p, asked, m, sync: null as unknown as Sync };
  me.sync = new Sync(c, 'u1', () => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }),
    { profile: () => me.p, put: (q) => (me.p = copy(q)) }, async (_a, _b, both) => (asked.push(both), answer));
  return me;
}

describe('two devices', () => {
  it('adds up what each earned since they last met, and keeps every match once', async () => {
    const c = new Cloud(), a = device(c, start()), b = device(c, newProfile('Other'));
    earn(a.p, 'm1', 3000, 200);
    await a.sync.run();
    await b.sync.run();
    expect(b.asked).toEqual([]);
    expect(b.p).toEqual(a.p);
    earn(a.p, 'm2', 5000, 300, 9), (a.p.camos.kv7 = 'camo_rust'), a.p.owned.push('camo_signal');
    earn(b.p, 'm3', 7000, 400, 4), (b.p.primary = 'm12'), (b.p.credits -= 100);
    await a.sync.run();
    await b.sync.run();
    await a.sync.run();
    expect(a.p).toEqual(b.p);
    expect(a.p.totalXp).toBe(15000);
    expect(a.p.credits).toBe(500 + 200 + 300 + 400 - 100);
    expect(a.p.stats).toMatchObject({ matches: 3, kills: 18, bestStreak: 9 });
    expect(a.p.history.map((x) => x.id).sort()).toEqual(['m1', 'm2', 'm3']);
    expect(a.p.booked.length).toBe(3);
    expect([a.p.camos.kv7, a.p.primary, a.p.owned.includes('camo_signal')]).toEqual(['camo_rust', 'm12', true]);
    let sum = a.p.xp;
    for (let l = 1; l < a.p.level; l++) sum += need(l);
    expect(sum).toBe(15000);
  });
  it('writes nothing when nothing happened', async () => {
    const c = new Cloud(), a = device(c, start());
    earn(a.p, 'm1', 100, 1);
    for (let i = 0; i < 4; i++) await a.sync.run();
    expect(c.writes).toBe(1);
  });
  it('another device that saves at the same moment costs nobody anything', async () => {
    const c = new Cloud(), a = device(c, start()), b = device(c, newProfile());
    earn(a.p, 'm1', 1000, 10);
    await a.sync.run();
    await b.sync.run();
    earn(a.p, 'm2', 1000, 10), earn(b.p, 'm3', 1000, 10);
    c.between = () => { const d = c.d!; c.d = { rev: d.rev + 1, profile: copy(b.p) }; };
    await a.sync.run();
    expect((c.d!.profile as Profile).totalXp).toBe(3000);
    expect((c.d!.profile as Profile).credits).toBe(530);
  });
  it('without a line nothing is lost, and it goes on when it is back', async () => {
    const c = new Cloud(), a = device(c, start());
    earn(a.p, 'm1', 1000, 10);
    c.down = true;
    await expect(a.sync.run()).rejects.toThrow();
    earn(a.p, 'm2', 1000, 10);
    c.down = false;
    await a.sync.run();
    expect((c.d!.profile as Profile).totalXp).toBe(2000);
  });
  it('a line that breaks after the profile was taken over does not count twice', async () => {
    const c = new Cloud(), a = device(c, start()), b = device(c, newProfile());
    earn(a.p, 'm1', 1000, 10), await a.sync.run(), await b.sync.run();
    earn(a.p, 'm2', 1000, 10), await a.sync.run();
    earn(b.p, 'm3', 1000, 10);
    const w = c.write.bind(c);
    c.write = async () => { throw new Error('gone'); };
    await expect(b.sync.run()).rejects.toThrow();
    c.write = w;
    await b.sync.run();
    expect(b.p.totalXp).toBe(3000);
    expect((c.d!.profile as Profile).totalXp).toBe(3000);
  });
  it('asks when both have a past of their own; adding up is on offer only when no match is in both', async () => {
    const c = new Cloud(), a = device(c, start());
    earn(a.p, 'm1', 4000, 100), await a.sync.run();
    const later = device(c, start(), null), both = device(c, start(), 'both'), twin = device(c, copy(a.p), 'account');
    earn(later.p, 'm9', 100, 1), earn(both.p, 'm8', 6000, 50), earn(twin.p, 'm7', 10, 10);
    expect(await later.sync.run()).toBe(false);
    expect(later.p.totalXp).toBe(100);
    await twin.sync.run();
    expect([twin.asked, twin.p.totalXp]).toEqual([[false], 4000]);
    await both.sync.run();
    expect([both.asked, both.p.totalXp, both.p.credits]).toEqual([[true], 10000, 650]);
  });
  it('an account deleted on one device is not put back by the other', async () => {
    const c = new Cloud(), a = device(c, start());
    earn(a.p, 'm1', 1000, 10), await a.sync.run();
    c.d = null, c.here = false;
    await expect(a.sync.run()).rejects.toMatchObject({ code: 'gone' });
    expect([c.d, a.p.totalXp]).toEqual([null, 1000]);
  });
  it('a challenge finished on both is paid once', () => {
    const base = start(), a = copy(base), b = copy(base);
    for (const p of [a, b]) {
      const c = p.challenges.find((x) => x.kind === 'daily')!;
      Object.assign(c, { progress: c.target, done: true, claimed: true }), (p.credits += c.reward), (p.totalXp += c.xp), (p.xp += c.xp);
      while (p.xp >= need(p.level)) p.xp -= need(p.level++);
    }
    const m = meet(base, a, b);
    expect([m.totalXp, m.credits, m.level, m.xp]).toEqual([a.totalXp, a.credits, a.level, a.xp]);
  });
});
