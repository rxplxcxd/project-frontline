/** Progress that does not get lost: copies, damage, no room, two windows, files. */
import { describe, expect, it } from 'vitest';
import { newProfile, readProfile, type Profile } from '@frontline/game-core';
import { Vault } from '../../apps/game-client/src/core/vault';

const K = 'p';
/** A store that holds `room` characters at most. */
const shelf = (room = Infinity) => {
  const m = new Map<string, string>();
  return {
    m, room, off: false,
    getItem(k: string) { if (this.off) throw new Error('SecurityError'); return m.get(k) ?? null; },
    setItem(k: string, v: string) {
      if (this.off) throw new Error('SecurityError');
      let n = v.length;
      for (const [q, w] of m) if (q !== k) n += w.length;
      if (n > this.room) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem(k: string) { m.delete(k); },
  };
};
const rich = (level = 12): Profile => Object.assign(newProfile('Mast'), { level, credits: 9000 });
const open = (s: ReturnType<typeof shelf>, spare: string[] = []) => new Vault<Profile>(() => s, K, (raw) => readProfile(raw), spare);

describe('the save', () => {
  it('comes back as it was, and leaves a copy of the last visit', () => {
    const s = shelf(), a = open(s);
    expect(a.open()).toBeNull();
    expect(a.write(rich())).toBe('yes');
    const b = open(s);
    expect(b.open()).toEqual(rich());
    b.write(rich(13));
    expect(JSON.parse(s.m.get(`${K}.copy`)!).level).toBe(12);
  });
  it('damaged, is taken from the copy, and the damaged one is put aside', () => {
    const s = shelf();
    open(s).write(rich());
    open(s).open();
    for (const junk of ['{"level":12,"cre', 'null', '[]', '7', '{"level":"x"}']) {
      s.m.set(K, junk);
      const v = open(s);
      expect(v.open()?.level, junk).toBe(12);
      expect(v.mended).toBe(true);
      expect(s.m.get(`${K}.broken`)).toBe(junk);
    }
  });
  it('without room, makes some from what can be spared, and says so if that is not enough', () => {
    const size = JSON.stringify(rich()).length, s = shelf(size * 2.5);
    s.m.set('diary', 'x'.repeat(size));
    s.m.set(`${K}.before`, 'x'.repeat(size));
    const v = open(s, ['diary']);
    expect(v.write(rich())).toBe('yes');
    expect(s.m.has('diary')).toBe(false);
    s.room = size + 5;
    const long = rich();
    long.name = 'M'.repeat(200);
    expect(v.write(long)).toBe('full');
    // the last one that fitted is still there
    expect(readProfile(JSON.parse(s.m.get(K)!))?.level).toBe(12);
  });
  it('in a window that keeps nothing, says that', () => {
    const s = shelf();
    s.off = true;
    const v = open(s);
    expect(v.open()).toBeNull();
    expect(v.write(rich())).toBe('off');
  });
  it('sees what another window saved, once, and not its own', () => {
    const s = shelf(), a = open(s), b = open(s);
    a.write(rich());
    b.open();
    expect(b.news()).toBeNull();
    a.write(rich(20));
    expect(b.news()?.level).toBe(20);
    expect(b.news()).toBeNull();
    expect(a.news()).toBeNull();
  });
  it('gives back what was replaced', () => {
    const s = shelf(), v = open(s);
    v.write(rich());
    v.replace(rich(), newProfile('New'));
    expect(v.open()?.level).toBe(1);
    expect(v.former()?.level).toBe(12);
  });
});

describe('a profile from anywhere', () => {
  it('is none if the heart of it is missing', () => {
    for (const x of [null, 3, 'a', [], {}, { level: 3 }, { ...rich(), credits: Number.NaN }, { ...rich(), stats: null }]) expect(readProfile(x, true)).toBeNull();
    // an old save that knows less is still one
    expect(readProfile({ name: 'Al', level: 4 })?.level).toBe(4);
    expect(readProfile({ level: 'x' })).toBeNull();
  });
  it('loses only what is wrong in it', () => {
    const p = readProfile({ ...rich(), history: 'x', owned: ['a', 3], mastery: { kv7: { level: 9, xp: 1, kills: 2 }, vx9: 'no' }, stats: { ...rich().stats, kills: 77, wins: 'many' }, level: 1e9, name: '<b>Al</b>' })!;
    expect(p.level).toBe(100);
    expect(p.name).toBe('bAlb');
    expect(p.owned).toEqual(['a']);
    expect(p.history).toEqual([]);
    expect(p.mastery.kv7!.level).toBe(9);
    expect(p.mastery.vx9!.level).toBe(1);
    expect(p.stats.kills).toBe(77);
    expect(p.stats.wins).toBe(0);
    expect(p.credits).toBe(9000);
  });
  it('keeps everything of a whole one', () => expect(readProfile(JSON.parse(JSON.stringify(rich())))).toEqual(rich()));
});
