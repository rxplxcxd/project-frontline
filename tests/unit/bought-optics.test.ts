import { describe, expect, it } from 'vitest';
import { ATTACHMENTS, WEAPONS, applyAttachments, buyAttachment, newProfile, isAttachmentUnlocked } from '../../packages/game-core/src/index.js';
import { SECOND, SIGHTS } from '../../apps/game-client/src/engine/sightLine';
import { DEEP_MARKS, OPEN_MARKS } from '../../apps/game-client/src/engine/optics';

const withMastery = (level: number, credits: number) => {
  const p = newProfile('Test');
  p.mastery.kv7 = { level, xp: 0, kills: 0 };
  p.credits = credits;
  return p;
};

describe('sights that see more than the eye', () => {
  it('thermal and night vision have to be earned and paid for, once for all weapons', () => {
    for (const id of ['ember', 'owl']) {
      const a = ATTACHMENTS[id]!, p = withMastery(a.mastery - 1, 50000);
      expect(a.price!, id).toBeGreaterThan(5000);
      expect(buyAttachment(p, 'kv7', id).ok, 'too early').toBe(false);
      p.mastery.kv7!.level = a.mastery;
      expect(isAttachmentUnlocked(p, 'kv7', id), 'not without paying').toBe(false);
      p.credits = a.price! - 1;
      expect(buyAttachment(p, 'kv7', id).ok, 'too poor').toBe(false);
      expect(p.credits).toBe(a.price! - 1);
      p.credits = a.price! + 7;
      expect(buyAttachment(p, 'kv7', id).ok).toBe(true);
      expect(p.credits).toBe(7);
      expect(isAttachmentUnlocked(p, 'kv7', id)).toBe(true);
      expect(buyAttachment(p, 'kv7', id).ok, 'never paid twice').toBe(false);
      expect(p.credits).toBe(7);
      // another weapon that is not far enough does not get it yet
      expect(isAttachmentUnlocked(p, 'sr3', id)).toBe(false);
      p.mastery.sr3 = { level: a.mastery, xp: 0, kills: 0 };
      expect(isAttachmentUnlocked(p, 'sr3', id)).toBe(true);
    }
  });

  it('what is not for sale cannot be bought, nor what does not fit', () => {
    const p = withMastery(20, 99999);
    expect(buyAttachment(p, 'kv7', 'reddot').ok).toBe(false);
    expect(buyAttachment(p, 'p9', 'ember').ok).toBe(false);
    expect(buyAttachment(p, 'kv7', 'nothing').ok).toBe(false);
    expect(p.credits).toBe(99999);
  });

  it('seeing more costs something in the hands', () => {
    const own = WEAPONS.kv7!;
    for (const id of ['ember', 'owl']) {
      const w = applyAttachments(own, { optic: id });
      expect(w.adsTime / own.adsTime, id).toBeGreaterThan(1.2);
      expect(w.moveSpeedMult, id).toBeLessThan(own.moveSpeedMult);
    }
  });

  it('every sight has a mark that can be drawn, two in one have one glass for near and one for far', () => {
    for (const [id, s] of Object.entries(SIGHTS)) if (s.mark) expect(s.deep ? DEEP_MARKS.concat('ring') : OPEN_MARKS, id).toContain(s.mark);
    for (const [a, b] of Object.entries(SECOND)) expect(!!SIGHTS[a]!.deep, a).not.toBe(!!SIGHTS[b.part]!.deep);
  });
});
