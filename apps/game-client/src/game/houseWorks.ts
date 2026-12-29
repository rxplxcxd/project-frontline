import { doorAt, phaseAt, QUIET, type HouseDef, type HousePhase, type Machines, type PlayerState, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import type { MinimapBlip } from '../ui/hud/minimap';
import { Drone } from './drone';
import type { Session } from './session';

/** The bells ring a few times (s apart), then they leave the house to its fight. */
const RING = 1.9, RINGS = 5;
/** Three notes that go down: the lockdown (s after it began, and how high). */
const NOTES = [[1.0, 1], [1.5, 0.84], [2.0, 0.63]] as const;
/** The two chimes of the house: something is wrong, everything is well again (s after the change). */
const CHIME = [0, 0.55];
/** Told before the shutters come down (s). */
const SOON = 5;

/**
 * What a house that closes its doors says and sounds like: the band that plays on and breaks off in the middle of the
 * bar, slot machines that call for nobody, the alarm, every shutter at its own place, the door of the vault; and what a
 * hand does at the desk of the security office.
 */
export class HouseWorks {
  private readonly band: Drone[];
  private readonly slots: Drone[];
  private readonly motor = new Drone('loop_shutter', 4);
  private readonly motor2 = new Drone('loop_shutter', 4);
  private readonly roll = new Drone('loop_vault', 6);
  private readonly was: number[];
  private phase: HousePhase | null = null;
  private since = 0;
  private soon = false;
  private readonly i: number;
  private readonly d: HouseDef;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    this.i = m.defs.findIndex((d) => d.kind === 'house');
    this.d = m.defs[this.i] as HouseDef;
    this.was = this.d.doors.map(() => -1);
    this.band = (this.s.map.sound?.band ?? []).map(() => new Drone('loop_band', 5));
    this.slots = (this.s.map.sound?.slots ?? []).map(() => new Drone('loop_slots', 3));
    audio.needHouse();
  }

  /** What using the desk, or a slot machine, would do now, or why it cannot be used. */
  offer(i: number, free: boolean): { label: string; text: string } {
    if (i !== this.i) return { label: 'Jackpot', text: free ? 'Hold to make it pay out: loud enough to hide steps, and heard by everybody' : 'It has just paid out' };
    const s = this.m.state[this.i]!, { phase } = phaseAt(this.d, s, this.s.time);
    if (free) return phase === 'suspicion' ? { label: 'Calm', text: 'Hold to call the alarm off: the shutters rise again' } : { label: 'Lock down', text: 'Hold to lock the house down at once: shutters fall, the vault opens' };
    return { label: 'Desk', text: s.t >= QUIET ? 'The desk is dead: the house locks down when a charge is set' : phase === 'lockdown' ? 'The house is locked down' : phase === 'clear' ? 'The shutters are rising' : 'The desk has just been used' };
  }

  doing(i: number): string {
    if (i !== this.i) return 'Pulling the lever';
    return phaseAt(this.d, this.m.state[this.i]!, this.s.time).phase === 'suspicion' ? 'Calling the alarm off' : 'Locking the house down';
  }

  used(i: number, at: Vec3 | null, mine: boolean): void {
    if (i !== this.i) {
      if (at) audio.play3d('payout', at, { vol: 1, ref: 7, maxDist: 90, weight: 2 });
      if (mine) this.hud.callout('Jackpot', 'Everybody hears it');
      return;
    }
    if (at) audio.play3d('desk', at, { vol: 0.9, ref: 3, maxDist: 40 });
    // (a lockdown is told to everybody a moment later)
    if (mine && this.phase === 'suspicion') this.hud.callout('Alarm called off', 'The house is open again');
  }

  /** Shutters that are down, half down, or gone from the map. */
  blips(): MinimapBlip[] {
    const s = this.m.state[this.i]!, now = this.s.time;
    return this.d.doors.flatMap((o) => {
      const k = doorAt(this.d, o, s, now), long = o.kind === 'slide' ? o.w * (1 - k) : o.w;
      if (o.kind === 'slide' ? k > 0.95 : k > o.h - 0.05) return [];
      return [{ x: o.at.x, z: o.at.z, kind: 'block' as const, w: o.axis === 'x' ? long : 0.7, d: o.axis === 'x' ? 0.7 : long, color: o.kind === 'slide' ? '#c9a24a' : k < 1 ? '#e0503a' : '#e0a03a' }];
    });
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const s = this.m.state[this.i]!, now = this.s.time, { phase, since, left } = phaseAt(this.d, s, now), P = this.s.map.sound;
    const past = (t: number): boolean => this.phase === phase && this.since < t && since >= t && since - this.since < 1;
    if (phase !== this.phase) {
      // (whoever joins in the middle is told by the light and the map)
      if (this.phase && since < 1) this.tell(phase, ear);
      this.phase = phase;
      this.soon = false;
    } else if (phase === 'suspicion' && left < SOON && !this.soon) {
      this.soon = true;
      this.hud.callout('Lockdown in 5 seconds', me?.alive ? 'Shutters will cut the hall off' : '', 'var(--h-enemy)');
    }
    if (phase === 'suspicion' && past(CHIME[1]!)) audio.play2d('chime', 0.3, 0.8);
    if (phase === 'clear' && past(CHIME[1]!)) audio.play2d('chime', 0.3, 1.26);
    if (phase === 'lockdown') for (const [t, rate] of NOTES) if (past(t)) audio.play2d('chime', 0.4, rate);
    if (phase === 'lockdown') for (let n = 0; n < RINGS; n++) if (past(2.6 + n * RING)) for (const at of P?.bells ?? []) audio.play3d('alarm', at, { vol: 0.75 * (1 - (n / RINGS) * 0.6), ref: 9, maxDist: 90, weight: 2 });
    this.since = since;
    // ---- doors: the motor of the nearest two that move, what falls to the floor, the vault
    const near: { at: Vec3; far: number; up: boolean }[] = [];
    let vault: Vec3 | null = null;
    this.d.doors.forEach((o, n) => {
      const k = doorAt(this.d, o, s, now), was = this.was[n]!;
      this.was[n] = k;
      if (was < 0 || Math.abs(k - was) < 1e-5) return;
      const at = { x: o.at.x, y: o.at.y + (o.kind === 'shutter' ? Math.min(2.6, k + 0.4) : 1.1), z: o.at.z };
      if (o.kind === 'shutter') {
        near.push({ at, far: Math.hypot(at.x - ear.x, (at.y - ear.y) * 2, at.z - ear.z), up: k > was });
        if (k < 0.01 && was >= 0.01) audio.play3d('slam', { ...at, y: o.at.y + 0.2 }, { vol: 1, ref: 7, maxDist: 110, weight: 2, rate: 0.94 + 0.03 * (n % 5) });
        else if (k > o.h - 0.01) audio.play3d('stopper', { ...at, y: o.at.y + o.h }, { vol: 0.7, ref: 4, maxDist: 50 });
      } else if (o.round) {
        vault = at;
        if (was === 0) audio.play3d('unbolt', at, { vol: 1, ref: 7, maxDist: 90, weight: 2 });
        if (k === 1 || k === 0) audio.play3d('dock', at, { vol: 1, ref: 7, maxDist: 90, weight: 2 });
      } else if (was === 0 || k === 0) audio.play3d('latch', at, { vol: 0.8, ref: 3.5, maxDist: 45 });
    });
    near.sort((a, b) => a.far - b.far);
    [this.motor, this.motor2].forEach((d, n) => d.set(near[n] ? 0.8 : 0, near[n]?.at ?? null, dt, near[n]?.up ? 0.92 : 1.12));
    this.roll.set(vault ? 1 : 0, vault, dt);
    // ---- the band plays until the shutters fall, and takes its time to begin again
    const play = phase === 'open' || phase === 'suspicion' ? 1 : phase === 'clear' ? Math.max(0, (since - 6) / 8) : 0;
    this.band.forEach((d, n) => (play > 0 ? d.set(Math.min(1, play) * P!.band![n]!.vol, P!.band![n]!.at, dt) : d.stop(0.05)));
    this.slots.forEach((d, n) => d.set(phase === 'lockdown' ? 0 : 0.5, P!.slots![n]!, dt, 1 + n * 0.03));
  }

  private tell(phase: HousePhase, ear: Vec3): void {
    if (phase === 'suspicion') {
      this.hud.callout('Security alert', 'Shutters half down, staff doors open', 'var(--h-warn)');
      audio.play2d('chime', 0.3);
    } else if (phase === 'lockdown') {
      this.hud.callout('Lockdown', 'The hall is cut off, the vault stands open', 'var(--h-enemy)');
      audio.play3d('breaker', { x: ear.x + 6, y: ear.y + 4, z: ear.z + 4 }, { vol: 0.8, ref: 10, maxDist: 60 });
    } else if (phase === 'clear') {
      this.hud.callout('All clear', 'The shutters rise, the vault closes');
      audio.play2d('chime', 0.3);
    }
  }

  dispose(): void {
    for (const x of [...this.band, ...this.slots, this.motor, this.motor2, this.roll]) x.stop(0.2);
  }
}
