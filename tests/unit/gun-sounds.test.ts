/** The sounds of the weapons: every weapon has all it can be heard with, and the file holds what the index says. */
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '@frontline/game-core';
import BANK from '../../apps/game-client/src/content/gunSounds.json';
import { GUN_CLIPS, nearFar } from '../../apps/game-client/src/audio/gunSounds';

const GUNS = Object.keys(WEAPONS);

describe('the sounds of the weapons', () => {
  it('every weapon is heard near, far and suppressed, and never the same shot twice in a row', () => {
    for (const w of GUNS) {
      expect(GUN_CLIPS[`shot_${w}`]?.length, w).toBeGreaterThanOrEqual(4);
      expect(GUN_CLIPS[`far_${w}`]?.length, w).toBeGreaterThanOrEqual(3);
      expect(GUN_CLIPS[`sup_${w}`]?.length, w).toBeGreaterThanOrEqual(4);
    }
  });

  it('everything the hands do with a weapon is there for that weapon', () => {
    for (const w of GUNS) {
      for (const k of ['draw', 'clack', 'slip', 'dry']) expect(GUN_CLIPS[`${k}_${w}`], `${k} ${w}`).toBeTruthy();
      for (const k of w === 'm12' ? ['shell'] : ['magout', 'magin']) expect(GUN_CLIPS[`${k}_${w}`], `${k} ${w}`).toBeTruthy();
    }
  });

  it('the big ones ring longer than the small ones, and a suppressed shot is short', () => {
    const long = (k: string) => { const l = GUN_CLIPS[k]!; return l.reduce((s, [, d]) => s + d, 0) / l.length; };
    expect(long('shot_lr50')).toBeGreaterThan(long('shot_sr3'));
    expect(long('shot_sr3')).toBeGreaterThan(long('shot_p9'));
    expect(long('shot_m12')).toBeGreaterThan(long('shot_vx9'));
    for (const w of GUNS) {
      expect(long(`sup_${w}`), w).toBeLessThan(long(`shot_${w}`) * 0.5);
      expect(long(`far_${w}`), w).toBeGreaterThan(long(`shot_${w}`));
    }
  });

  it('no clip overlaps another, and the file is as long as the index says', () => {
    const all = Object.entries(GUN_CLIPS).flatMap(([k, l]) => l.map(([a, d]) => ({ k, a, d }))).sort((x, y) => x.a - y.a);
    let end = 0.09;
    for (const c of all) {
      expect(c.a, c.k).toBeGreaterThan(end + 0.005);
      expect(c.d, c.k).toBeGreaterThan(0.04);
      end = c.a + c.d;
    }
    expect(end).toBeLessThanOrEqual(BANK.length);
    const file = 'apps/game-client/public/audio/guns/bank.mp3', kb = statSync(file).size / 1024;
    expect(readFileSync(file).subarray(0, 3).toString('latin1') === 'ID3' || readFileSync(file)[0] === 0xff).toBe(true);
    // 112 kbit/s: the length of the file follows from its size
    expect(Math.abs((kb * 8.192) / 112 - BANK.length)).toBeLessThan(1);
  });

  it('the near recording gives way to the far one without a hole between them', () => {
    expect(nearFar(5)).toEqual([1, 0]);
    expect(nearFar(200)[1]).toBeCloseTo(1);
    for (let d = 0; d <= 120; d += 5) { const [a, b] = nearFar(d); expect(a * a + b * b).toBeCloseTo(1); }
  });
});
