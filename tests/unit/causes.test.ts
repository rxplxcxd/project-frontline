import { describe, expect, it } from 'vitest';
import { BLASTS, MEDALS } from '@frontline/game-core';
import { CAUSES } from '../../apps/game-client/src/ui/causes';
import { ICONS } from '../../apps/game-client/src/ui/icons';
import { killIcon } from '../../apps/game-client/src/ui/hud/feed';
import { medalSvg } from '../../apps/game-client/src/ui/hud/medals';

/** What players bring along; it goes by the name of the weapon. */
const CARRIED = ['frag', 'grenade40', 'rocket', 'charge'];

describe('what kills', () => {
  it('everything on a map that blows up or comes down has a name, a headline, a tip and an icon', () => {
    for (const id of [...Object.keys(BLASTS).filter((k) => !CARRIED.includes(k)), 'debris']) {
      const c = CAUSES[id];
      expect(c, id).toBeDefined();
      for (const t of [c!.name, c!.alone, c!.tip.k, c!.tip.m]) expect(t.length, id).toBeGreaterThan(5);
      expect(ICONS[killIcon(id)], id).toContain('<svg');
    }
    expect(killIcon('fall')).toBe('');
  });

  it('every medal has a picture of its own', () => {
    for (const m of Object.values(MEDALS)) expect(medalSvg(m.id, m.tier), m.id).not.toContain('>1</text>');
  });
});
