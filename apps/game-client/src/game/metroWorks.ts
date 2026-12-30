import { metroDue, type Machines, type MetroDef, type MetroPhase, type PlayerState, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

/** Rails lie in such lengths; the bogies stand so far from a coach's middle, their axles so far from the bogie's. */
const RAIL = 12.5, COACHES = [-12.6, 0, 12.6], BOGIE = 4.1, AXLE = 1.05;
/** The leaves meet so long before the train moves; the gong tells of it so long before it stands (s). */
const LEAF = 1.1, GONG = 11;
/** Whoever stands on the track is told so, so long before it is there (s). */
const WARN = 8;
/** Transformers that hum, and how far one hears them. */
const CURRENT: Vec3[] = [{ x: 18, y: -6, z: -9.9 }, { x: 8, y: -6, z: -15.6 }];

/** The signal, what is said about the train, and what one hears of it: from the platform, from inside, and far down in the tunnel. */
export class MetroWorks {
  private readonly i: number;
  private readonly d: MetroDef;
  private readonly wheels = new Drone('loop_wheels', 7);
  private readonly motors = new Drone('loop_traction', 6);
  private readonly squeal = new Drone('loop_squeal', 6);
  private readonly tunnel = new Drone('loop_tunnel', 5);
  private readonly hum = CURRENT.map(() => new Drone('loop_current', 2.5));
  private readonly axles: number[] = [];
  private phase: MetroPhase | null = null;
  private shut = false;
  private gong = -2;
  private warned = false;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    this.i = m.defs.findIndex((d) => d.kind === 'metro');
    this.d = m.defs[this.i] as MetroDef;
    audio.needMetro();
  }

  offer(free: boolean, c = 0): { label: string; text: string } {
    const at = this.m.metro()!.at;
    if (c === 1) return { label: 'Departure', text: free ? 'Hold to send the train off now' : at.phase === 'open' ? 'People are still getting on' : 'Sends off a train that stands with its doors open' };
    return { label: 'Signal', text: free ? `Hold to keep the train here for ${this.d.hold} seconds more` : at.phase === 'open' ? 'The signal has been used for this train' : 'The signal holds a train that stands with its doors open' };
  }
  doing(c: number): string {
    return c === 1 ? 'Sending the train off' : 'Setting the signal to red';
  }

  used(at: Vec3 | null, mine: boolean, to: number): void {
    if (to < 0) {
      if (mine) this.hud.callout('Train leaves', 'The doors are closing');
      return;
    }
    if (at) audio.play3d('metro_lever', at, { vol: 0.9, ref: 3, maxDist: 45 });
    if (mine) this.hud.callout('Signal at red', `The train stays ${this.d.hold} seconds longer`);
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const t = this.m.metro();
    if (!t) return;
    const { at, speed } = t, d = this.d, p = this.m.of[this.i]![0]!.show, inside = !!me && this.m.aboard(me.move.pos), full = speed / 11;
    const near = (y: number, side = 0): Vec3 => ({ x: Math.max(p.x - d.half, Math.min(p.x + d.half, ear.x)), y: p.y + y, z: p.z + side });
    this.wheels.set(0.95 * Math.min(1, full) ** 0.8, near(-0.8), dt, 0.72 + 0.4 * full);
    // the note of the motors climbs, most of all as it starts
    this.motors.set(speed > 0.2 ? (at.since < d.start + 1 || at.left < d.brake ? 0.75 : 0.35) : 0, near(-0.5), dt, 0.45 + 0.95 * full);
    this.squeal.set(at.phase === 'ride' && at.left < 2.6 && speed > 0.15 ? 0.5 * Math.min(1, speed / 1.5) : 0, near(-0.9), dt, 0.9 + 0.12 * full);
    const deep = Math.abs(p.x) > 45;
    this.tunnel.set(inside && deep ? 0.6 * Math.min(1, full) : 0, { x: ear.x, y: ear.y + 1.2, z: ear.z }, dt, 0.8 + 0.3 * full);
    this.hum.forEach((h, k) => h.set(Math.hypot(CURRENT[k]!.x - ear.x, CURRENT[k]!.y - ear.y, CURRENT[k]!.z - ear.z) < 18 ? 0.6 : 0, CURRENT[k]!, dt));
    this.joints(p, speed, ear);
    this.doors(at.phase, at.left, p, ear);
    this.words(at, me, inside, ear);
  }

  /** Every axle over every gap in the rail. */
  private joints(p: Vec3, speed: number, ear: Vec3): void {
    let k = 0;
    for (const c of COACHES) for (const b of [BOGIE, -BOGIE]) for (const a of [AXLE, -AXLE]) {
      const x = p.x + c + b + a, n = Math.floor(x / RAIL), was = this.axles[k];
      this.axles[k++] = n;
      if (was === undefined || n - was !== 1) continue;
      const at = { x: n * RAIL, y: p.y - 0.9, z: p.z };
      if (Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z) < 48) audio.play3d('metro_joint', at, { vol: 0.35 + 0.35 * Math.min(1, speed / 9), ref: 4, maxDist: 55, rate: 0.85 + 0.15 * Math.min(1, speed / 9) });
    }
  }

  private doors(phase: MetroPhase, left: number, p: Vec3, ear: Vec3): void {
    const was = this.phase, x = this.d.doors.reduce((a, b) => (Math.abs(p.x + b - ear.x) < Math.abs(p.x + a - ear.x) ? b : a)), at = { x: p.x + x, y: p.y + 1.2, z: p.z + Math.sign(ear.z - p.z || 1) * 1.3 };
    const say = (key: string, vol: number, maxDist = 60) => audio.play3d(key, at, { vol, ref: 4, maxDist, weight: 2 });
    this.phase = phase;
    if (phase !== 'closing') this.shut = false;
    else if (left < LEAF && !this.shut) (this.shut = true), was && say('metro_shut', 0.95);
    if (!was || was === phase) return;
    if (phase === 'open') say('metro_stand', 0.8), say('metro_open', 0.9);
    else if (phase === 'closing') say('metro_tones', 0.9, 45);
    else say('metro_release', 0.9);
  }

  /** The gong tells everybody on a platform of the train; whoever rides hears where they are going. */
  private words(at: NonNullable<ReturnType<Machines['metro']>>['at'], me: PlayerState | null, inside: boolean, ear: Vec3): void {
    const d = this.d, s = this.m.state[this.i]!, now = this.m.clock;
    d.stops.forEach((q, k) => {
      const due = metroDue(d, s, k, now);
      if (due <= 0 || due > GONG || this.gong === at.n) return;
      this.gong = at.n;
      audio.play3d('metro_gong', { x: Math.max(-24, Math.min(24, ear.x)), y: q.at.y + 4, z: q.at.z + (ear.z < 0 ? -4 : 4) }, { vol: 0.9, ref: 8, maxDist: 70, weight: 2 });
      if (!me?.alive) return;
      const there = Math.abs(me.move.pos.y - q.at.y) < 3 && Math.abs(me.move.pos.x) < 45;
      if (inside) this.hud.callout(q.name, 'Next stop');
      else if (there) this.hud.callout('Train coming', q.name);
    });
    if (me?.alive && !inside && this.m.danger(me.move.pos, WARN)) {
      if (!this.warned) this.hud.callout('Get off the track', '', 'var(--h-enemy)');
      this.warned = true;
    } else this.warned = false;
  }

  dispose(): void {
    for (const x of [this.wheels, this.motors, this.squeal, this.tunnel, ...this.hum]) x.stop(0.2);
  }
}
