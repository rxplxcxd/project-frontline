import { gateUp, inGust, type GameEvent, type GustDef, type GustPhase, type Machines, type PlatformDef, type PlayerState, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { FacadeView } from '../engine/world/facadeView';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

interface Ride {
  d: PlatformDef;
  i: number;
  drone: Drone;
  phase: 'hold' | 'ride' | '';
  was: Vec3;
  /** Metres a second, as one hears it. */
  speed: number;
  gates: number[];
}
/** A sheet cracks somewhere near about so often while a gust is coming (s). */
const CRACKS = 0.85;
/** Within so many metres one hears what is bolted to a rope. */
const NEAR = 40;

/** Lifts and gondolas outside Skyhook's towers, and the wind round them: what a hand does, what is said, and what one hears. */
export class FacadeWorks {
  private readonly rides: Ride[] = [];
  private readonly wind: GustDef;
  private readonly gust = new Drone('loop_gust', 9);
  private readonly flap = new Drone('loop_flap', 5);
  private phase: GustPhase | null = null;
  private crack = 0;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud, private readonly view: () => FacadeView | null) {
    m.defs.forEach((d, i) => {
      if (d.kind === 'platform') this.rides.push({ d, i, drone: new Drone(d.what === 'mast' ? 'loop_rack' : 'loop_winch', 5), phase: '', was: { ...d.stops[0]!.at }, speed: 0, gates: d.gates.map(() => 0) });
    });
    this.wind = m.defs.find((d) => d.kind === 'gust') as GustDef;
    audio.needFacade();
  }

  /** What is heard of everything else: pigeons fly at a shot, and those who clean the glass duck. */
  heard(ev: GameEvent): void {
    // (a suppressed shot scares nobody)
    const at = ev.t === 'shot' && !ev.sup ? ev.o : ev.t === 'boom' ? ev.pos : null;
    if (at && this.view()?.bang(at)) audio.play3d('pigeons', at, { vol: 0.5, ref: 8, maxDist: 60 });
  }

  offer(i: number, c: number, free: boolean): { label: string; text: string } {
    const d = this.m.defs[i] as PlatformDef, p = this.m.platform(i, this.s.time)!, stop = d.stops[this.m.stopAt(i, c)]!, here = p.phase === 'hold' && Math.abs(d.stops[p.stop]!.at.y - stop.at.y) < 0.1 && Math.abs(d.stops[p.stop]!.at.x - stop.at.x) < 0.1;
    if (d.controls[c]!.aboard || here) return { label: d.name, text: free ? `Hold to send the ${d.name.toLowerCase()} on: ${d.stops[p.next]!.name} next` : p.phase === 'ride' ? `Under way to ${d.stops[p.next]!.name}` : `${d.name} is about to leave` };
    return { label: d.name, text: free ? `Hold to call the ${d.name.toLowerCase()} to ${stop.name}` : `${d.name} is on its way` };
  }
  readonly doing = 'Calling';

  used(i: number, at: Vec3 | null, mine: boolean): void {
    const d = this.m.defs[i] as PlatformDef;
    if (at) audio.play3d('button', at, { vol: 0.9, ref: 2.5, maxDist: 30 });
    if (mine) this.hud.callout(`${d.name} under way`, this.m.state[i]!.h >= 0 ? `Comes to ${d.stops[this.m.state[i]!.h]!.name}` : `Next: ${d.stops[this.m.platform(i, this.s.time)!.next]!.name}`);
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const now = this.s.time;
    for (const r of this.rides) {
      const v = this.m.of[r.i]![0]!.show, at: Vec3 = { x: v.x, y: v.y + 1.4, z: v.z }, p = this.m.platform(r.i, now)!, moved = Math.hypot(v.x - r.was.x, v.y - r.was.y, v.z - r.was.z);
      if (dt > 0) r.speed += (Math.min(3, moved / dt) - r.speed) * Math.min(1, dt * 6);
      r.was = { x: v.x, y: v.y, z: v.z };
      const near = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z) < NEAR, go = p.phase === 'ride' ? Math.min(1, r.speed / r.d.speed) : 0;
      r.drone.set(near && go > 0.05 ? 0.2 + 0.45 * go : 0, at, dt, 0.72 + 0.34 * go);
      if (near && r.phase && r.phase !== p.phase) {
        if (p.phase === 'hold') {
          audio.play3d('hoist_stop', at, { vol: r.d.what === 'mast' ? 0.7 : 0.45, ref: 4, maxDist: 45 });
          if (r.d.what === 'mast') audio.play3d('hoist_bell', at, { vol: 0.5, ref: 4, maxDist: 40 });
        }
      }
      r.phase = p.phase;
      r.d.gates.forEach((g, k) => {
        const up = gateUp(r.d, this.m.state[r.i]!, g, now), was = r.gates[k]!;
        if ((was < 0.02 && up >= 0.02) || (was > 0.98 && up <= 0.98)) audio.play3d('gate', { x: g.at.x, y: g.at.y + 1, z: g.at.z }, { vol: 0.6, ref: 3, maxDist: 32 });
        r.gates[k] = up;
      });
    }
    // ---- the wind: sheets begin to crack, it howls, and whoever stands up straight near an edge is pushed
    const g = this.m.gust(now);
    if (!g) return;
    const out = inGust(this.wind, ear), warn = g.phase === 'warn' ? g.since / this.wind.warn : 0, from: Vec3 = { x: ear.x - g.dir[0] * 7, y: ear.y + 2.5, z: ear.z - g.dir[1] * 7 };
    this.gust.set((0.4 * warn * warn + 0.95 * g.k) * (out ? 1 : 0.4), from, dt, (out ? 0.86 : 0.7) + 0.2 * Math.max(warn, g.k));
    this.flap.set((0.5 * warn + 0.8 * g.k) * (out ? 1 : 0.45), from, dt, 0.8 + 0.35 * Math.max(warn, g.k));
    if ((warn > 0 || g.k > 0.3) && (this.crack -= dt) < 0) {
      this.crack = CRACKS * (0.6 + 0.9 * Math.random()) * (1.3 - 0.6 * Math.max(warn, g.k));
      const a = Math.random() * 6.28;
      audio.play3d('sheet_crack', { x: ear.x + 8 * Math.cos(a), y: ear.y + 1.5, z: ear.z + 8 * Math.sin(a) }, { vol: 0.4 + 0.5 * Math.max(warn, g.k), ref: 5, maxDist: 36, rate: 0.85 + Math.random() * 0.3 });
    }
    const before = this.phase;
    this.phase = g.phase;
    if (before && before !== g.phase && g.phase === 'warn' && me?.alive) {
      const way = g.dir[1] < 0 ? 'the north' : g.dir[1] > 0 ? 'the south' : g.dir[0] > 0 ? 'the west' : 'the east';
      this.hud.callout(`Gust from ${way}`, inGust(this.wind, me.move.pos) ? 'Crouch, or stand behind something, before it comes' : 'It pushes whoever stands up straight outside', 'var(--h-warn)');
    }
  }

  dispose(): void {
    for (const r of this.rides) r.drone.stop(0.2);
    this.gust.stop(0.2);
    this.flap.stop(0.2);
  }
}
