import type { Handling } from './handling';
import { Spring } from '../core/spring';
import { Track } from './paths';

/**
 * Down on the ground and up again: shift of the weapon x, y, z (m), pitch, yaw, roll (rad) over the time (s). The left hand is on the ground
 * meanwhile (game/grasp.ts) and the right one keeps the weapon out of the dirt; it gives as the body comes down on its elbows.
 */
const DOWN = new Track([
  [0, 0, 0, 0, 0, 0, 0],
  [0.15, 0.014, -0.018, -0.02, 0.07, -0.09, -0.24],
  [0.31, 0.01, -0.05, -0.03, 0.1, -0.13, -0.33],
  [0.42, 0.004, -0.034, -0.014, -0.035, -0.06, -0.16],
  [0.6, 0, 0, 0, 0, 0, 0],
]);
const UP = new Track([
  [0, 0, 0, 0, 0, 0, 0],
  [0.14, 0.012, -0.034, -0.028, -0.07, -0.07, -0.25],
  [0.3, 0.008, -0.04, -0.016, 0.05, -0.05, -0.17],
  [0.5, 0, 0.004, 0, -0.01, 0, 0.015],
  [0.62, 0, 0, 0, 0, 0, 0],
]);
/** When the elbows come down (s). */
export const ELBOWS = 0.28;
/** Lying; drawn along on the elbows; and sliding: the weapon close to the chest, leaning over with the body. */
const LYING = [0, -0.015, 0, 0, 0, 0.04] as const, DRAWN = [-0.01, -0.012, -0.028, -0.045, -0.07, -0.13] as const, SLIDING = [-0.016, -0.014, -0.045, -0.05, -0.09, -0.34] as const;

/** What lying down, crawling, getting up and sliding do to a weapon one carries. */
export class Postures {
  /** What the weapon's place is changed by: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  private readonly slide = new Spring(2.1, 0.68);
  private readonly lie = new Spring(1.7, 0.9);
  private readonly drawn = new Spring(1.8, 0.95);
  private was = 0;
  private way: Track | null = null;
  private t = 0;
  private far = 0;
  /** Where it was when one turned back half way: it goes on from there. */
  private readonly left = [0, 0, 0, 0, 0, 0];
  private readonly at = [0, 0, 0, 0, 0, 0];

  /** `speed`: over the ground (m/s). `motion` feels the blows of it. */
  step(stance: number, speed: number, dt: number, motion: Handling): void {
    if (stance !== this.was) {
      if (stance === 3) this.start(DOWN);
      else if (this.was === 3) this.start(UP);
      // the hip comes down on the ground, and at the end the feet catch the body
      if (stance === 2) motion.jolt(0.25, 0.75, -1.1);
      else if (this.was === 2) motion.jolt(-0.15, -0.5, 0.5);
      this.was = stance;
    }
    const before = this.t;
    this.t += dt;
    if (this.way === DOWN && before < ELBOWS && this.t >= ELBOWS) motion.jolt(0.2, 0.9, 0.5, ELBOWS - before);
    if (this.way && this.t >= this.way.end) this.way = null;
    const s = this.slide.step(dt, stance === 2 ? 1 : 0), l = this.lie.step(dt, stance === 3 ? 1 : 0), d = this.drawn.step(dt, stance === 3 ? Math.min(1, speed) : 0);
    const u = Math.min(1, this.t / 0.22), rest = 1 - u * u * (3 - 2 * u);
    for (let i = 0; i < 6; i++) this.gun[i] = (this.at[i] = (this.way?.at(this.t, i + 1) ?? 0) + this.left[i]! * rest) + LYING[i]! * l + DRAWN[i]! * d + SLIDING[i]! * s;
    // it chatters over the ground, the less the slower it gets
    if (stance === 2) {
      this.far += speed * dt;
      const k = Math.min(1, speed / 9) * Math.min(1, s), a = this.far * 7.3, b = this.far * 11.9;
      this.gun[1]! += 0.0016 * k * (Math.sin(a) + 0.6 * Math.sin(b + 1));
      this.gun[3]! += 0.0075 * k * Math.sin(b);
      this.gun[5]! += 0.011 * k * (Math.sin(a + 2) + 0.5 * Math.sin(b * 1.3));
    }
  }

  private start(way: Track): void {
    for (let i = 0; i < 6; i++) this.left[i] = this.at[i]!;
    this.way = way;
    this.t = 0;
  }

  /** Standing, and nothing under way. */
  clear(): void {
    for (const s of [this.slide, this.lie, this.drawn]) s.still();
    this.was = 0;
    this.way = null;
    for (const a of [this.gun, this.at, this.left]) a.fill(0);
  }
}
