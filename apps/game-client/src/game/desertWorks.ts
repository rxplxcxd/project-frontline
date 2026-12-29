import { blast, type FrontDef, type FrontPhase, type JetDef, type JetPhase, type Machines, type PlayerState, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

/** Loose sheets rattle about so often in the storm (s). */
const RATTLE = 4.2;

/** The engine on its stand and the front of dust: what the desk does, what is said, and what one hears of both. */
export class DesertWorks {
  private readonly ji: number;
  private readonly jet: JetDef;
  private readonly front: FrontDef;
  private readonly roar = new Drone('loop_jet_roar', 11);
  private readonly whine = new Drone('loop_jet_whine', 8);
  private readonly storm = new Drone('loop_dust', 6);
  private readonly rumble = new Drone('loop_front', 30);
  private phase: JetPhase | null = null;
  private weather: FrontPhase | null = null;
  private horn = 0;
  private rattle = RATTLE;
  private warned = false;
  /** Sand over the hatch: how much of it lay there a moment ago. */
  private sand = -1;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    this.ji = m.defs.findIndex((d) => d.kind === 'jet');
    this.jet = m.defs[this.ji] as JetDef;
    this.front = m.defs.find((d) => d.kind === 'front') as FrontDef;
    audio.needDesert();
  }

  offer(free: boolean): { label: string; text: string } {
    const e = this.m.engine(this.s.time)!;
    return { label: 'Engine', text: free ? `Hold to start the engine: it blows the lane south of it clear for ${this.jet.secs.thrust} seconds` : e.phase === 'off' ? `The engine is too hot to start again: ${Math.ceil(e.left)} s` : 'The engine is running' };
  }
  readonly doing = 'Starting the engine';

  used(at: Vec3 | null, mine: boolean): void {
    if (at) audio.play3d('jet_lever', at, { vol: 0.9, ref: 3, maxDist: 45 });
    // everybody has to know: whoever stands in the lane is thrown along it
    this.hud.callout('Engine starting', mine ? 'Six seconds until it lights' : 'Keep out of the lane before its nozzle', 'var(--h-warn)');
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const now = this.s.time, e = this.m.engine(now), f = this.m.front(now);
    if (!e || !f) return;
    const { lane } = this.jet, nose: Vec3 = { x: 0, y: 2.5, z: lane.max.z }, was = this.phase;
    // ---- the engine: one hears its jet along the lane, and what turns at the stand
    const along: Vec3 = { x: Math.max(-1, Math.min(1, ear.x)), y: 2, z: Math.max(lane.min.z + 14, Math.min(lane.max.z, ear.z)) };
    this.roar.set(e.k > 0.01 ? 0.25 + 0.75 * e.k : 0, along, dt, 0.8 + 0.25 * e.run);
    this.whine.set(e.run > 0.02 ? 0.12 + 0.5 * e.run : 0, { x: 0, y: 2.6, z: lane.max.z + 5 }, dt, 0.35 + 0.85 * e.run);
    this.phase = e.phase;
    if (e.phase === 'warn') {
      const n = Math.floor(e.since / 2.6);
      if (was !== 'warn' || n !== this.horn) audio.play3d('jet_horn', { x: n % 2 ? 4.4 : -4.4, y: 2, z: lane.max.z - 1 }, { vol: 0.9, ref: 13, maxDist: 110, weight: 2 });
      this.horn = n;
    }
    if (was && was !== e.phase && e.phase === 'light') audio.play3d('jet_light', nose, { vol: 1, ref: 13, maxDist: 130, weight: 2 });
    const blown = !!me?.alive && e.phase !== 'off' && this.inLane(me.move.pos);
    if (blown && !this.warned) this.hud.callout('Get out of the lane', 'The engine is about to blow along it', 'var(--h-enemy)');
    this.warned = blown;
    // ---- sand that is blown off the hatch
    const i = this.m.defs.indexOf(this.front), k = this.front.drifts.findIndex((d) => d.turn === 2), v = this.m.of[i]![k]!, at = this.front.drifts[k]!.at, lies = 1 - Math.min(1, Math.abs(v.show.y) / this.front.low);
    if (this.sand > 0.9 && lies <= 0.9 && e.phase === 'thrust') {
      audio.play3d('sand_blown', { x: at.x, y: at.y + 0.8, z: at.z }, { vol: 1, ref: 7, maxDist: 70 });
      this.hud.callout('The hatch is free', 'The last section stands open until the next dust');
    }
    this.sand = lies;
    // ---- the front
    const roof = this.under(ear), wind = Math.max(f.k, f.phase === 'rise' ? 0.45 * (1 - f.left / this.front.secs.rise) : 0);
    this.storm.set(wind * (roof ? 0.5 : 1), { x: ear.x + 4, y: ear.y + 2, z: ear.z + 1 }, dt, roof ? 0.82 : 1);
    const near = f.phase === 'seen' ? f.since / this.front.secs.seen : f.phase === 'rise' ? 1 : 0;
    this.rumble.set(0.75 * near * near, { x: ear.x + 40, y: ear.y + 8, z: ear.z }, dt);
    if (wind > 0.3 && (this.rattle -= dt) < 0) {
      this.rattle = RATTLE * (0.5 + Math.random());
      const a = Math.random() * 6.28;
      audio.play3d('sheet_rattle', { x: ear.x + 9 * Math.cos(a), y: ear.y + 2.5, z: ear.z + 9 * Math.sin(a) }, { vol: 0.8, ref: 5, maxDist: 40, rate: 0.85 + Math.random() * 0.3 });
    }
    const before = this.weather;
    this.weather = f.phase;
    if (!before || before === f.phase || !me?.alive) return;
    if (f.phase === 'seen') this.hud.callout('Dust front from the east', `It reaches the field in ${this.front.secs.seen + this.front.secs.rise} seconds`, 'var(--h-warn)');
    else if (f.phase === 'in') this.hud.callout('In the dust', 'Under a roof you see twice as far. The engine cuts a clear lane');
    else if (f.phase === 'leave') this.hud.callout('The dust passes', 'Sand has moved: some ways are open, others shut');
  }

  private inLane(p: Vec3): boolean {
    const { min, max } = this.jet.lane, up = this.m.state[this.ji]!;
    return (p.x > min.x && p.x < max.x && p.z > min.z && p.z < max.z && p.y < max.y - 1) || blast(this.jet, up, p, this.s.time) > 0.02;
  }
  private under(p: Vec3): boolean {
    return this.s.map.zones.some((z) => z.indoor && p.x > z.min.x && p.x < z.max.x && p.y > z.min.y && p.y < z.max.y && p.z > z.min.z && p.z < z.max.z);
  }

  dispose(): void {
    for (const d of [this.roar, this.whine, this.storm, this.rumble]) d.stop(0.2);
  }
}
