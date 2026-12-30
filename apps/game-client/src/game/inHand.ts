import { THROW_RECOVER, type HandThing, type PlayerState } from '@frontline/game-core';
import type { HoldState } from '../engine/viewmodel';

interface Doing {
  item: HandThing;
  phase: HoldState['phase'];
  from: number;
  /** When it works, or is out of the hand. */
  works: number;
  /** It has worked, or is thrown: the hands go back to the weapon. */
  done: boolean;
  weapon: number;
}

/**
 * What the player has in their hands instead of the weapon, and for how long. It is read off the rules themselves in every picture and
 * not counted along: so it is right at every frame rate, when it is given up half way, and online, where the word of a throw comes late.
 */
export class InHand {
  private was: Doing | null = null;

  at(p: PlayerState, now: number): HoldState | null {
    const g = p.gear;
    if (!p.alive) this.was = null;
    else if (g.use) this.begin(p, g.use.item, 'use', g.use.start, g.use.end);
    else if (g.ready) this.begin(p, g.ready.item, 'ready', g.ready.since, Infinity);
    else this.after(p, now);
    const w = this.was;
    return w && { item: w.item, phase: w.phase, t: Math.max(0, now - w.from), gun: !p.empty };
  }

  reset(): void {
    this.was = null;
  }

  private begin(p: PlayerState, item: HandThing, phase: Doing['phase'], from: number, works: number): void {
    this.was = { item, phase, from, works, done: false, weapon: p.current };
  }

  /** The rules have done with it: it worked and the hands go back to the weapon, or it was given up. */
  private after(p: PlayerState, now: number): void {
    const w = this.was, spent = p.gear.changedAt;
    if (!w) return;
    if (!w.done) {
      w.done = w.phase === 'use' ? spent >= w.works - 1e-6 : spent > w.from && p.equipEnd >= spent + THROW_RECOVER - 1e-6;
      if (w.done && w.phase === 'ready') Object.assign(w, { phase: 'throw', from: spent });
    }
    if (!w.done || now >= p.equipEnd || p.current !== w.weapon) this.was = null;
  }
}
