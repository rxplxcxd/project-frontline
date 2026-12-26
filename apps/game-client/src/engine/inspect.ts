import { Track } from './paths';

/**
 * Looking at one's own weapon: it is lifted before the eyes, its left side is turned into the light, then its right one, and it goes back down.
 * Shift x, y, z (m), pitch, yaw, roll (rad) over the time (s). A short or a very long weapon is turned less: it has to stay in both hands.
 */
const LOOK = new Track([
  [0, 0, 0, 0, 0, 0, 0],
  [0.6, -0.1, 0.05, 0.075, -0.42, 0.66, -0.1],
  [1.45, -0.105, 0.056, 0.08, -0.5, 0.76, -0.2],
  [2.05, -0.065, 0.055, 0.06, -0.3, -0.62, 0.2],
  [2.95, -0.06, 0.06, 0.066, -0.34, -0.74, 0.3],
  [3.5, 0, 0, 0, 0, 0, 0],
]);
/** How long it takes (s). */
export const LOOKING = LOOK.end;
/** Given up, it goes back within this time (s). */
const BACK = 0.16;

export class Inspection {
  /** What the weapon's place is changed by: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  private k = 0;
  private readonly at = [0, 0, 0, 0, 0, 0];

  /** `t`: how long one has been looking (s), 0: one does not. `far`: how much of the turn this weapon allows. */
  step(t: number, far: number, dt: number): void {
    this.k = t > 0 ? 1 : Math.max(0, this.k - dt / BACK);
    if (t > 0) for (let i = 0; i < 6; i++) this.at[i] = LOOK.at(t, i + 1) * (i < 3 ? 1 : far);
    const e = this.k * this.k * (3 - 2 * this.k);
    for (let i = 0; i < 6; i++) this.gun[i] = this.at[i]! * e;
  }

  get busy(): number {
    return this.k;
  }

  clear(): void {
    this.k = 0;
    this.gun.fill(0);
  }
}
