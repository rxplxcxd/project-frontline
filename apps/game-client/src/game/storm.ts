import { front, listing, sideOf, waveAt, type Machines, type MachineState, type PlayerState, type StormDef, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

/** Strokes of the ship's bell, in pairs (s), and how often the hull groans before the wave. */
const STROKE = 0.42, PAIR = 2.1, GROANS = [10.5, 7.4, 4.6, 2.2];
/** The pumps are heard for so long (s). */
const PUMPS = 14;

/** Port is the side of +z. */
export const boardOf = (side: number): string => (side > 0 ? 'port' : 'starboard');

/** A ship in heavy weather, as the player meets it: what is said, the bell, the hull, the wave and the water in the hold. */
export class Storm {
  private readonly rush = new Drone('loop_rush', 14);
  private readonly slosh = new Drone('loop_slosh', 5);
  private readonly pump = new Drone('loop_pump', 6);
  private stroke = -1;
  private groan = -1;
  private told = -2;
  private warned = -2;
  private broke = -1;
  private readonly going = new Map<number, boolean>();
  /** How hard the wave has hold of oneself now: 0 to 1. */
  grip = 0;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud, private readonly d: StormDef, private readonly i: number) {
    audio.needStorm();
    this.broke = waveAt(d, s.time).n;
  }

  private get state(): MachineState {
    return this.m.state[this.i]!;
  }

  /** What the panel does when it is used now. */
  get offer(): string {
    const w = waveAt(this.d, this.s.time), l = listing(this.d, this.state, this.s.time), next = -sideOf(this.state, w.n + 1);
    return `Hold to start the pumps: the next wave floods the ${boardOf(next)} side${l.k > 0.5 ? ', and the hold runs dry sooner' : ''}`;
  }

  /** Somebody has used the panel. */
  used(at: Vec3 | null, mine: boolean): void {
    if (at) audio.play3d('valve', at, { vol: 0.9, ref: 3, maxDist: 45 });
    if (mine) this.hud.callout('Pumps running', `The next wave floods the ${boardOf(sideOf(this.state, waveAt(this.d, this.s.time).n + 1))} side`);
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const { d } = this, now = this.s.time, w = waveAt(d, now), left = w.next - now, bow = { x: d.from - 22, y: 4, z: 0 };
    if (left <= d.warn && left > 0) {
      if (this.told !== w.n) d.wake ? this.hud.callout('Tanker passing', 'Its wake will roll the ship') : this.hud.callout('Wave coming', 'Cover on the side of the bow, or go below', 'var(--h-warn)');
      this.told = w.n;
      const since = d.warn - left, n = Math.floor(since / PAIR) * 2 + (since % PAIR > STROKE ? 1 : 0);
      if (n !== this.stroke && since < (d.wake ? PAIR : 9)) audio.play3d('bell', bow, { vol: 0.9, ref: 26, maxDist: 260, weight: 2 });
      this.stroke = n;
      const g = GROANS.filter((t) => left <= t).length;
      if (g > this.groan && g > 0) audio.play3d('groan', { x: ear.x + 14 - g * 9, y: ear.y - 3, z: ear.z + (g % 2 ? 5 : -5) }, { vol: 0.55 + g * 0.08, ref: 12, maxDist: 120 });
      this.groan = g;
      if (left < 4.5 && this.warned !== w.n && me?.alive && this.open(me)) {
        this.warned = w.n;
        this.hud.callout('You are in the open', 'Get behind something', 'var(--h-enemy)');
      }
    } else this.groan = this.stroke = -1;
    if (w.n !== this.broke) {
      this.broke = w.n;
      if (!d.wake && now - w.at < 1) audio.play3d('break', { x: d.from - 14, y: 3, z: 0 }, { vol: 1, ref: 40, maxDist: 320, weight: 3 });
    }
    const x = front(d, now);
    this.rush.set(x === null ? 0 : 1, x === null ? null : { x, y: 1, z: Math.max(-12, Math.min(12, ear.z)) }, dt);
    // the water in the hold, where it is nearest
    const l = listing(d, this.state, now), h = d.hold, wall = l.side > 0 ? h.max.z : h.min.z;
    this.slosh.set(l.k * 0.6, l.k > 0.05 ? { x: Math.max(h.min.x, Math.min(h.max.x, ear.x)), y: h.min.y + 0.4, z: wall - l.side * 2 } : null, dt);
    const since = now - this.state.t, on = this.state.t > 0 && since < PUMPS;
    this.pump.set(on ? 0.55 * Math.min(1, since, (PUMPS - since) / 3) : 0, on ? { x: 3, y: h.min.y + 1, z: 0 } : null, dt);
    // what has broken loose
    this.m.defs.forEach((o, i) => {
      if (o.kind !== 'shuttle' || o.what !== 'cargo') return;
      const s = this.m.state[i]!, moving = s.a !== s.b && s.h < 0, v = this.m.of[i]![0]!;
      if (moving && this.going.get(i) === false) audio.play3d('drag', { x: v.show.x, y: v.show.y + 0.3, z: v.show.z }, { vol: 0.85, ref: 7, maxDist: 70, rate: v.home.length > 3 ? 0.8 : 1 });
      this.going.set(i, moving);
    });
    this.grip = me?.alive ? Math.abs(this.m.weather(me.move.pos, me.move.height).push) / d.push.speed : 0;
  }

  /** Would the wave get this one here? */
  private open(me: PlayerState): boolean {
    return this.m.exposed(me.move.pos, me.move.height);
  }

  dispose(): void {
    for (const x of [this.rush, this.slosh, this.pump]) x.stop(0.2);
  }
}
