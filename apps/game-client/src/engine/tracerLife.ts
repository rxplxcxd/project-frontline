/**
 * Bullet tracer lifecycle (pure, no rendering), shared by the effects system and the unit tests.
 *
 * A tracer is a short streak that flies from the muzzle to the impact point. It has an explicit
 * creation time, a lifetime and an end: once its tail has reached the impact point it is over.
 * The old code clamped the streak's head at the impact point and computed the tail from that
 * head, so the tail stopped `len` metres short of the end and never got there: every tracer
 * stayed in the world as a 5 m stub at its impact point (owner's screenshot, Blackwater).
 */

export type TracerClass = 'AR' | 'SMG' | 'LMG' | 'DMR' | 'SNIPER' | 'SHOTGUN' | 'PISTOL';

export interface TracerStyle {
  /** Visual speed of the streak, m/s (slower than a real bullet so the eye can follow it). */
  speed: number;
  /** Streak length, m. */
  len: number;
  /** Streak thickness, m. */
  width: number;
  /** Peak brightness 0..1 (additive blending, so this is how strong it glows). */
  bright: number;
  /** Share of the local player's own shots that draw a tracer (not every bullet is a tracer round). */
  localChance: number;
  /** Share of other players' shots that draw one (they tell where fire comes from). */
  remoteChance: number;
}

export const TRACER_STYLES: Record<TracerClass, TracerStyle> = {
  AR: { speed: 650, len: 3.2, width: 0.012, bright: 0.75, localChance: 0.4, remoteChance: 0.7 },
  SMG: { speed: 560, len: 2.2, width: 0.01, bright: 0.6, localChance: 0.3, remoteChance: 0.6 },
  LMG: { speed: 650, len: 3.6, width: 0.014, bright: 0.85, localChance: 0.5, remoteChance: 0.8 },
  DMR: { speed: 760, len: 4.2, width: 0.012, bright: 0.8, localChance: 0.6, remoteChance: 0.8 },
  SNIPER: { speed: 820, len: 6.5, width: 0.016, bright: 0.95, localChance: 1, remoteChance: 1 },
  SHOTGUN: { speed: 480, len: 1.4, width: 0.008, bright: 0.45, localChance: 0.35, remoteChance: 0.5 },
  PISTOL: { speed: 480, len: 1.6, width: 0.009, bright: 0.5, localChance: 0.25, remoteChance: 0.5 },
};

/** No streak outlives this, whatever its length (a safety net on top of the flight time). */
export const TRACER_MAX_LIFE = 0.6;
/** At most this many streaks at once; a new one recycles the oldest. */
export const TRACER_CAP = 96;

export interface TracerSegment {
  /** Distance from the muzzle of the streak's tail and head, m. */
  tail: number;
  head: number;
  /** Brightness factor 0..1 for this frame (fades in at the muzzle, out near the end). */
  fade: number;
  done: boolean;
}

/** Where a streak is `t` seconds after the shot, for a flight of `total` metres. */
export function tracerSegment(t: number, total: number, s: Pick<TracerStyle, 'speed' | 'len'>): TracerSegment {
  const front = t * s.speed;
  const head = Math.min(total, front);
  const tail = Math.min(total, Math.max(0, front - s.len));
  const life = tracerLifetime(total, s);
  const done = t >= life || tail >= total - 1e-6;
  // fade out over the last 40 % of the life, and over the last metres before the impact
  const k = life > 0 ? t / life : 1;
  const fade = done ? 0 : Math.max(0, Math.min(1, (1 - k) / 0.4));
  return { tail, head, fade, done };
}

/** How long a streak over `total` metres lives: until its tail reaches the end, capped. */
export function tracerLifetime(total: number, s: Pick<TracerStyle, 'speed' | 'len'>): number {
  return Math.min(TRACER_MAX_LIFE, (total + s.len) / s.speed);
}
