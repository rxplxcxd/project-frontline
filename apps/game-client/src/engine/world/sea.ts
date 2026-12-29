/**
 * How the sea moves: three waves that add up, and the rocking of the ship (the ship stands still for
 * fair play, the horizon moves around it). All of it times the weather's `waves`.
 */
export const SWELL = { waves: [0.5, 0.6, 0.18], pitch: 0.012, roll: 0.007, heave: 0.25 } as const;

/** Highest the sea gets above its mean level at a place, for a weather with these waves. What stands on the ground (`fixed`: a platform) does not rock. */
export function swellTop(waves: number, x: number, z: number, fixed = false): number {
  const sea = SWELL.waves[0] + SWELL.waves[1] + SWELL.waves[2];
  return waves * (fixed ? sea : sea + SWELL.heave + SWELL.pitch * Math.abs(x) + SWELL.roll * Math.abs(z));
}
