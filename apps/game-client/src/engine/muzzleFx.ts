/**
 * Muzzle flash, light and smoke per weapon class and muzzle device. Pure numbers (no engine
 * types), so the look can be unit-tested and tuned in one place. Presentation only.
 *
 * What a shooter sees: from behind the gun, a real flash is a small bright core with flame
 * jets mostly to the sides, not a big star in the middle of the screen. So the core is small,
 * shrinks further while aiming down sights (that is when the eye sits straight behind the
 * bore), and the flame jets run along the barrel, where they read from the side but stay out
 * of the sight picture.
 */

export type FlashClass = 'AR' | 'SMG' | 'SHOTGUN' | 'SNIPER' | 'DMR' | 'LMG' | 'PISTOL';
export type MuzzleDevice = 'suppressor' | 'flashhider' | 'comp' | null;

export interface FlashStyle {
  /** Diameter of the bright core seen from behind (m). */
  core: number;
  /** Width and length of the flame jets along the barrel (m). */
  jetW: number;
  jetL: number;
  /** How long the flash is visible (s). */
  life: number;
  /** Strength of the light the flash casts on hands and surroundings. */
  light: number;
  /** Smoke per shot (puffs), and how much barrel heat a shot adds. */
  smoke: number;
  heat: number;
  /** World flash size for other players' shots (m). */
  world: number;
}

export const FLASH_STYLES: Record<FlashClass, FlashStyle> = {
  PISTOL: { core: 0.06, jetW: 0.05, jetL: 0.09, life: 0.035, light: 0.6, smoke: 0.5, heat: 0.06, world: 0.35 },
  SMG: { core: 0.07, jetW: 0.06, jetL: 0.11, life: 0.035, light: 0.7, smoke: 0.35, heat: 0.035, world: 0.42 },
  AR: { core: 0.09, jetW: 0.09, jetL: 0.18, life: 0.04, light: 1, smoke: 0.5, heat: 0.045, world: 0.55 },
  DMR: { core: 0.1, jetW: 0.1, jetL: 0.22, life: 0.045, light: 1.1, smoke: 0.8, heat: 0.08, world: 0.6 },
  LMG: { core: 0.11, jetW: 0.1, jetL: 0.23, life: 0.045, light: 1.1, smoke: 0.55, heat: 0.04, world: 0.65 },
  SNIPER: { core: 0.12, jetW: 0.12, jetL: 0.28, life: 0.055, light: 1.35, smoke: 1.4, heat: 0.18, world: 0.8 },
  SHOTGUN: { core: 0.13, jetW: 0.12, jetL: 0.24, life: 0.055, light: 1.35, smoke: 1.6, heat: 0.16, world: 0.85 },
};

/** Muzzle devices: a suppressor nearly removes the flash, a flash hider splits and shortens it, a compensator throws it up and out. */
export const DEVICE_MODS: Record<Exclude<MuzzleDevice, null>, { core: number; jet: number; light: number; smoke: number; spread: number }> = {
  suppressor: { core: 0.12, jet: 0, light: 0.12, smoke: 1.3, spread: 0 },
  flashhider: { core: 0.55, jet: 0.35, light: 0.55, smoke: 1, spread: 1.6 },
  comp: { core: 0.85, jet: 0.8, light: 1.05, smoke: 1.1, spread: 2.2 },
};

export interface FlashShot {
  core: number;
  jetW: number;
  jetL: number;
  /** Angle the jets fan out from the bore (rad): 0 = straight ahead. */
  spread: number;
  life: number;
  light: number;
  smoke: number;
  heat: number;
}

/** The flash of one shot. `ads` 0..1, `rnd` 0..1 for the shot-to-shot variation. */
export function flashFor(cls: string, device: MuzzleDevice, ads: number, rnd = 0.5): FlashShot {
  const st = FLASH_STYLES[cls as FlashClass] ?? FLASH_STYLES.AR;
  const m = device ? DEVICE_MODS[device] : { core: 1, jet: 1, light: 1, smoke: 1, spread: 0 };
  const a = Math.max(0, Math.min(1, ads));
  const vary = 0.8 + 0.4 * rnd;
  return {
    // aiming puts the eye right behind the bore: the core shrinks, the jets stay
    core: st.core * m.core * (1 - 0.7 * a) * vary,
    jetW: st.jetW * m.jet * vary,
    jetL: st.jetL * m.jet * (0.85 + 0.3 * rnd),
    spread: m.spread * 0.35,
    life: st.life,
    light: st.light * m.light * (1 - 0.35 * a),
    smoke: st.smoke * m.smoke,
    heat: st.heat,
  };
}

/** Barrel heat after `dt` seconds without firing: cools in about four seconds. */
export function coolBarrel(heat: number, dt: number): number {
  return Math.max(0, heat * Math.exp(-dt * 0.6) - dt * 0.02);
}
