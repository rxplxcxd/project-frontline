import { describe, expect, it } from 'vitest';
import { coolBarrel, FLASH_STYLES, flashFor } from '../../apps/game-client/src/engine/muzzleFx';
import { eyeDistance, halfHeight, IRONS, SIGHTS } from '../../apps/game-client/src/engine/sightLine';
import { WEAPONS } from '../../packages/game-core/src/index.js';

/** Angular size (degrees) of something `size` metres wide, `dist` metres from the eye. */
const deg = (size: number, dist: number) => (2 * Math.atan(size / 2 / dist) * 180) / Math.PI;

/** How far behind its own rear sight the eye is when a weapon is aimed (75° on a wide screen). */
const eye = (w: string) => eyeDistance(SIGHTS[IRONS[w]!.rear]!, halfHeight((75 * Math.PI) / 180, WEAPONS[w]!.adsZoom, 16, 9));

describe('muzzle flash', () => {
  it('every class has a style, ordered from pistol to shotgun', () => {
    for (const c of ['PISTOL', 'SMG', 'AR', 'DMR', 'LMG', 'SNIPER', 'SHOTGUN']) expect(FLASH_STYLES[c as 'AR']).toBeTruthy();
    expect(FLASH_STYLES.PISTOL.core).toBeLessThan(FLASH_STYLES.AR.core);
    expect(FLASH_STYLES.AR.core).toBeLessThan(FLASH_STYLES.SHOTGUN.core);
    expect(FLASH_STYLES.SNIPER.smoke).toBeGreaterThan(FLASH_STYLES.SMG.smoke);
  });

  it('the core never covers much of the view while aiming (the old pistol star filled ~20°)', () => {
    for (const w of Object.keys(WEAPONS)) {
      const f = flashFor(WEAPONS[w]!.class, null, 1, 1); // biggest random variation
      // the muzzle is at least 0.15 m in front of the rear sight; with the real models: sights.test.ts
      expect(deg(f.core, eye(w) + 0.15), w).toBeLessThan(12);
    }
  });

  it('aiming shrinks the core, the jets stay', () => {
    const hip = flashFor('AR', null, 0);
    const ads = flashFor('AR', null, 1);
    expect(ads.core).toBeLessThan(hip.core * 0.5);
    expect(ads.jetL).toBeCloseTo(hip.jetL, 6);
  });

  it('a suppressor nearly removes the flash, a flash hider shortens it, smoke stays', () => {
    const open = flashFor('AR', null, 0);
    const sup = flashFor('AR', 'suppressor', 0);
    const fh = flashFor('AR', 'flashhider', 0);
    expect(sup.core).toBeLessThan(open.core * 0.2);
    expect(sup.jetL).toBe(0);
    expect(sup.light).toBeLessThan(open.light * 0.2);
    expect(sup.smoke).toBeGreaterThanOrEqual(open.smoke);
    expect(fh.jetL).toBeLessThan(open.jetL * 0.5);
  });

  it('a hot barrel cools down within a few seconds', () => {
    let h = 1;
    for (let t = 0; t < 6; t += 1 / 60) h = coolBarrel(h, 1 / 60);
    expect(h).toBeLessThan(0.05);
    expect(coolBarrel(0, 1)).toBe(0);
  });

  it('a pistol is held further out than a rifle when aiming', () => {
    expect(eye('p9')).toBeGreaterThan(eye('kv7') + 0.1);
  });
});
