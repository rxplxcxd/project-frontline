import { type Machines, type PlayerState, type TideDef, type TidePhase, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';

/** What is said when the water turns. When it turns next is read from the clock on the lifeguard's tower, nowhere else. */
const TURNS: Partial<Record<TidePhase, [string, string]>> = { falling: ['Ebb', 'The water is going out'], rising: ['Flood', 'The water is coming in'] };

/** The sluice of the lagoon, and what is said about the tide. */
export class TideWorks {
  private phase: TidePhase | null = null;

  constructor(private readonly m: Machines, private readonly hud: Hud, private readonly d: TideDef) {}

  /** What the wheel would do now, or why it does nothing. */
  offer(free: boolean, c = 0): { label: string; text: string } {
    const high = this.stands === 'high', still = high || this.stands === 'low';
    if (c === 1) return { label: 'Gates', text: free ? `Hold to let the water ${high ? 'out' : 'in'} now` : still ? 'The water has only just come to a stand' : `The water is ${this.stands === 'falling' ? 'going out' : 'coming in'} already` };
    return {
      label: 'Sluice',
      text: free ? `Hold to keep the water ${high ? 'high' : 'low'} for ${this.d.hold} seconds more` : still ? 'The sluice has been used in this tide' : 'The sluice only holds water that stands',
    };
  }

  doing(c: number): string {
    return c === 1 ? 'Opening the gates' : 'Turning the sluice';
  }

  used(at: Vec3 | null, to: number): void {
    if (at) audio.play3d('lever', at, { vol: 0.9, ref: 3, maxDist: 45 });
    if (to < 0) return this.hud.callout('Gates opened', to === -1 ? 'The water is going out early' : 'The water is coming in early');
    this.hud.callout('Sluice closed', `The water stays ${this.stands === 'high' ? 'high' : 'low'} for a while`);
  }

  private get stands(): TidePhase {
    return this.m.tide()!.phase;
  }

  update(me: PlayerState | null): void {
    const now = this.stands, was = this.phase, said = TURNS[now];
    this.phase = now;
    if (was && was !== now && said && me?.alive) this.hud.callout(...said);
  }
}
