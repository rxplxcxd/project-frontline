import type { RecoilProfile } from './weapons.js';

/**
 * Where a shot throws the weapon. Automatic weapons climb and wander the same way every time, with a little scatter, so a
 * player can learn them; a single shot falls to either side.
 * `n`: how many shots of this burst went before; `rnd` 0..1. Radians, up and to the right.
 */
export function throwOf(r: RecoilProfile, n: number, rnd: number): { up: number; side: number } {
  // the first one jumps, then the shoulder takes the weight, then the whole body leans in
  const up = r.vertical * (n === 0 ? r.firstShot : n < 8 ? 1.06 : n < 18 ? 0.98 : 0.9), stray = rnd * 2 - 1, path = r.path;
  return { up, side: r.horizontal * (path?.length ? path[n % path.length]! + stray * 0.4 : stray + r.bias) };
}

/** A burst is over after this long without a shot (s). */
export const BURST_GAP = 0.3;
/** Share of a shot's climb that comes back by itself once the finger is off the trigger. */
const BACK = 0.55;

/**
 * The view on a firing weapon. It rides up fast, but as a movement and not from one picture to the next. Off the trigger a part of the climb
 * comes back by itself; what the player has already pulled down is not taken back twice.
 * Pictures of any length add up to the same path.
 */
export class Climb {
  /** Shots in this burst. */
  n = 0;
  private dueUp = 0;
  private dueSide = 0;
  private owedUp = 0;
  private owedSide = 0;
  private since = BURST_GAP;

  reset(): void {
    this.n = this.dueUp = this.dueSide = this.owedUp = this.owedSide = 0;
    this.since = BURST_GAP;
  }

  /** `hold`: how well the weapon is held (1 standing at the hip, less when crouched, lying or aimed). */
  shot(r: RecoilProfile, hold: number, rnd: number): void {
    if (this.since >= BURST_GAP) this.n = 0;
    const t = throwOf(r, this.n++, rnd);
    this.dueUp += t.up * hold;
    this.dueSide += t.side * hold;
    this.owedUp += t.up * hold * BACK;
    this.owedSide += t.side * hold * BACK * 0.6;
    this.since = 0;
  }

  /** What to add to the view in this picture: `yaw` + right, `pitch` + down. `pulled`: how far the player pulled the view down just now. */
  step(dt: number, firing: boolean, pulled: number, recovery: number): { yaw: number; pitch: number } {
    this.since += dt;
    const rise = 1 - Math.exp(-dt * 34), up = this.dueUp * rise, side = this.dueSide * rise;
    this.dueUp -= up;
    this.dueSide -= side;
    if (pulled > 0) this.owedUp = Math.max(0, this.owedUp - pulled);
    let backUp = 0, backSide = 0;
    if (firing) {
      // in a long burst one gets used to the new place
      const k = Math.exp(-dt * 1.5);
      this.owedUp *= k;
      this.owedSide *= k;
    } else {
      const k = 1 - Math.exp(-dt * recovery * 1.5);
      backUp = this.owedUp * k;
      backSide = this.owedSide * k;
      this.owedUp -= backUp;
      this.owedSide -= backSide;
    }
    return { yaw: side - backSide, pitch: backUp - up };
  }
}
