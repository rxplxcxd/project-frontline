import { Stance, type PlayerState } from '@frontline/game-core';
import type { Grasp, Place } from '../engine/limbs';
import { ELBOWS } from '../engine/postures';

type Say = (key: string, vol: number, rate: number) => void;
type Side = 'R' | 'L';

/** One stretch of the wheels on the rope follows the other after so long; each is a little longer, so that they run into one another (s). */
const NEXT = 0.98;

/**
 * What one hears of one's own body: hands on edges and rungs, elbows and knees on the ground, the slide, the wheels on the rope, one weapon put
 * away and the other taken up, straps and buckles while one runs. It listens to what is shown, so every sound falls together with its picture.
 */
export class BodySounds {
  private stance: Stance | -1 = -1;
  private readonly on: Record<Side, Place | null> = { R: null, L: null };
  private readonly due: { t: number; key: string; vol: number; rate: number }[] = [];
  private wheels = 0;
  private climbing = false;

  constructor(private readonly say: Say) {}

  /** Another life, another round. */
  reset(): void {
    this.stance = -1;
    this.on.R = this.on.L = null;
    this.due.length = 0;
    this.wheels = 0;
    this.climbing = false;
  }

  private later(secs: number, key: string, vol: number, rate = 1): void {
    this.due.push({ t: secs, key, vol, rate });
  }

  /** The weapon in the hands goes away now; the other one is in them after `secs`. `heavy`: 0 a pistol … 1 a sniper rifle. */
  swap(secs: number, heavy: number): void {
    // (asked for again on the way: only the last weapon is taken up)
    for (let i = this.due.length - 1; i >= 0; i--) if (this.due[i]!.key === 'draw') this.due.splice(i, 1);
    this.say('stow', 0.36 + 0.1 * heavy, 1.08 - 0.12 * heavy);
    this.later(secs, 'draw', 0.42 + 0.12 * heavy, 1.1 - 0.2 * heavy);
  }

  /** Every picture. `stepped`: a foot, or an elbow, has come down in it. */
  update(dt: number, me: PlayerState, grasp: Grasp | null, stepped: boolean): void {
    const stance = me.move.stance, up = me.move.mantle;
    for (let i = 0; i < this.due.length; i++) {
      const d = this.due[i]!;
      if ((d.t -= dt) > 0) continue;
      this.say(d.key, d.vol, d.rate);
      this.due.splice(i--, 1);
    }
    if (this.stance !== -1 && stance !== this.stance) {
      this.drop('down');
      if (stance === Stance.Slide) this.say('skid', Math.min(0.62, 0.2 + Math.hypot(me.move.vel.x, me.move.vel.z) * 0.045), 1);
      else if (stance === Stance.Prone) {
        this.say('heave', 0.26, 1.1);
        this.later(ELBOWS, 'down', 0.6);
      } else if (this.stance === Stance.Prone) this.say('heave', 0.34, 1);
      else this.say('cloth', 0.2, stance === Stance.Crouch ? 0.95 : 1.1);
    }
    this.stance = stance;
    for (const side of ['R', 'L'] as const) {
      const g = grasp?.[side], at = g && g.at && g.on >= 1 && (g.k >= 1 || !g.from) ? g.at : null;
      if (at && at !== this.on[side]) this.say(at.as === 'rung' ? 'rung' : 'edge', at.as === 'rung' ? 0.4 : up ? 0.55 : 0.36, side === 'R' ? 1 : 1.05);
      this.on[side] = at;
    }
    if (up && !this.climbing) this.say(up.both ? 'heave' : 'cloth', up.both ? 0.5 : 0.4, 1);
    this.climbing = !!up;
    if (me.move.zip) {
      if ((this.wheels -= dt) <= 0) {
        this.say('wheels', 0.42, 1);
        this.wheels = Math.max(this.wheels, -NEXT / 2) + NEXT;
      }
    } else this.wheels = 0;
    if (stepped && stance === Stance.Prone) this.say('drag', 0.34, 1);
    // what hangs on the vest swings a little behind the foot
    if (stepped && me.move.sprinting) this.later(0.05, 'kit', 0.2, 1);
  }

  private drop(key: string): void {
    for (let i = this.due.length - 1; i >= 0; i--) if (this.due[i]!.key === key) this.due.splice(i, 1);
  }
}
