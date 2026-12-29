import { type Machines, type PlayerState, type StageDef, type StagePhase, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import type { MinimapBlip } from '../ui/hud/minimap';
import { Drone } from './drone';
import type { Session } from './session';

/** The flats of a set are told on the small map when they are so high; a creak is heard every so often while it turns (s). */
const TALL = 2.2, CREAK = 1.7;

/** The assistant director's desk, what is said about the next take, and what one hears of the stage. */
export class StageWorks {
  private readonly i: number;
  private readonly d: StageDef;
  private readonly table: Drone;
  private readonly walls: { x: number; z: number; w: number; d: number }[];
  private phase: StagePhase | null = null;
  private creak = 0;
  private warned = -1;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    this.i = m.defs.findIndex((d) => d.kind === 'stage');
    this.d = m.defs[this.i] as StageDef;
    this.table = new Drone('loop_table', 9);
    this.walls = m.of[this.i]![1]!.home.filter((b) => b.max.y - this.d.at.y > TALL && b.min.y - this.d.at.y < 1).map((b) => ({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, d: b.max.z - b.min.z }));
    audio.needStudio();
  }

  offer(free: boolean): { label: string; text: string } {
    const st = this.m.stage()!.at;
    return { label: 'Next take', text: free ? 'Hold to call the next take: the bell rings, then the stage turns' : st.phase === 'take' ? 'This take has only just begun, or has been called early' : 'The next take is on its way' };
  }
  readonly doing = 'Calling the next take';

  used(at: Vec3 | null): void {
    if (at) audio.play3d('studio_lever', at, { vol: 0.9, ref: 3, maxDist: 45 });
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const st = this.m.stage(this.s.time);
    if (!st) return;
    const { at } = st, d = this.d, was = this.phase, full = at.speed / ((Math.PI / 2 / d.turn) * 1.875);
    // one hears it where one stands on it, and else from its edge
    const far = Math.hypot(ear.x - d.at.x, ear.z - d.at.z), k = Math.min(1, (d.r - 1) / Math.max(1, far)), near: Vec3 = { x: d.at.x + (ear.x - d.at.x) * k, y: d.at.y - 0.4, z: d.at.z + (ear.z - d.at.z) * k };
    this.table.set(at.phase === 'turn' ? 0.25 + 0.75 * full : 0, near, dt, 0.75 + 0.35 * full);
    this.phase = at.phase;
    if (at.phase === 'turn' && (this.creak -= dt) < 0) {
      this.creak = CREAK * (0.6 + 0.8 * Math.random());
      const a = Math.random() * Math.PI * 2;
      audio.play3d('studio_creak', { x: d.at.x + Math.cos(a) * 7, y: d.at.y + 1.6, z: d.at.z + Math.sin(a) * 7 }, { vol: 0.5, ref: 4, maxDist: 34 });
    }
    if (!was || was === at.phase) return;
    const over = (y: number): Vec3 => ({ x: d.at.x, y: d.at.y + y, z: d.at.z }), next = d.names[(at.set + 1) % d.names.length]!;
    if (at.phase === 'bell') {
      audio.play3d('studio_bell', over(6), { vol: 0.95, ref: 16, maxDist: 110, weight: 2 });
      if (me?.alive) this.hud.callout('Quiet, please', `The stage turns in ${Math.ceil(at.left)} seconds · next take: ${next}`, 'var(--h-warn)');
    } else if (at.phase === 'turn') {
      audio.play3d('studio_go', over(-0.5), { vol: 0.9, ref: 9, maxDist: 60, weight: 2 });
      if (me?.alive && this.m.onStage(me.move.pos)) this.hud.callout('The stage turns', 'You go round with it', 'var(--h-warn)');
    } else {
      audio.play3d('studio_lock', over(-0.3), { vol: 1, ref: 10, maxDist: 70, weight: 2 });
      audio.play3d('studio_clap', over(1.6), { vol: 0.8, ref: 8, maxDist: 60 });
      if (me?.alive && this.warned !== at.n) this.hud.callout(`Take ${at.n + 1}`, `${d.names[at.set]!} stands in front`);
      this.warned = at.n;
    }
  }

  /** Its walls on the small map, where they are now. */
  blips(): MinimapBlip[] {
    const v = this.m.of[this.i]![1]!, c = Math.cos(v.showAngle), s = Math.sin(v.showAngle), { at } = this.d;
    return this.walls.map((b) => ({ x: at.x + b.x * c + b.z * s, z: at.z - b.x * s + b.z * c, kind: 'block', w: b.w, d: b.d, yaw: v.showAngle, color: '#a3aab0' }));
  }

  dispose(): void {
    this.table.stop(0.2);
  }
}
