import { stowed, type CollisionWorld, type PlayerState, type Vec3 } from '@frontline/game-core';
import { Vector3 } from '../engine/babylon';
import type { CharacterRig, RigState } from '../engine/characters';
import type { HoldState } from '../engine/viewmodel';
import { Grasps, ladderAt } from './grasp';
import { handsOn, reach } from './siege';
import { BodySounds } from './bodySounds';
import { InHand } from './inHand';
import { GET, type ControlView } from '../engine/world/controls';

/** What a picture knows of a player besides what the rules say. */
export interface Seen {
  /** Hands on the charge: where it is. */
  work?: { at: Vec3; yaw: number } | null;
  /** Hands on a lever or a desk: which, and for how long (s). */
  control?: { i: number; c: number; t: number } | null;
  controls?: ControlView | null;
  pos: Vec3;
  yaw: number;
  pitch: number;
  /** The moment the picture shows, and the one the rules have reached. */
  now: number;
  step: number;
  dt: number;
  load: RigState['load'];
  bare: boolean;
  /** How high the eyes are, where the picture knows better than the rules. */
  eye?: number;
  /** Others over a network: their eyes jump from one stance to the next. */
  jumps?: boolean;
  /** In the air over a map one jumps onto. */
  air?: RigState['air'];
  /** What one's own hands hold already. */
  hold?: HoldState | null;
}

/** Eyes that only get told where they are to end up get there like this (1/s). */
const EASE = 15;

/** One player as others see them: reads off the rules what the body does, and has the figure do it. */
export class Figure {
  private readonly grasps: Grasps;
  private busy = 0;
  private spot: { at: Vec3; yaw: number } | null = null;
  private pulls: { i: number; c: number; t: number } | null = null;
  private pull = 0;
  private readonly inHand = new InHand();
  private eye = NaN;
  private eyeV = 0;
  private readonly at = new Vector3();
  private readonly vel = new Vector3();
  private readonly body: BodySounds;

  constructor(readonly rig: CharacterRig, private readonly world: CollisionWorld, say: (key: string, vol: number, rate: number) => void = () => {}, swims?: (m: PlayerState['move']) => boolean) {
    this.grasps = new Grasps(world, swims);
    this.body = new BodySounds(say);
  }

  /** Somebody new, or back to life. */
  reset(): void {
    this.grasps.reset();
    this.inHand.reset();
    this.body.reset();
    this.eye = NaN;
    this.eyeV = 0;
  }

  /** They put one weapon away and take up the other. */
  swap(secs: number, heavy: number): void {
    this.body.swap(secs, heavy);
  }

  update(p: PlayerState, s: Seen): void {
    const m = p.move, { pos, now, step, dt } = s, w = p.weapons[p.current]!;
    let eye = s.eye ?? m.eye;
    if (s.jumps && !m.mantle) {
      // like anything with a weight: no jerk at either end
      if (!Number.isFinite(this.eye)) this.eye = eye;
      const e = Math.exp(-EASE * dt), x = this.eye - eye, v = this.eyeV + EASE * x;
      this.eye = eye + (x + v * dt) * e;
      this.eyeV = (this.eyeV - EASE * v * dt) * e;
      eye = this.eye;
    } else {
      this.eye = eye;
      this.eyeV = 0;
    }
    const held = this.grasps.at(p, now, step, { x: pos.x, y: pos.y + eye, z: pos.z }, dt);
    // both hands on the charge of Search and Destroy
    if (s.work) this.spot = { at: s.work.at, yaw: reach(pos, s.work.at, s.yaw) };
    this.busy = p.alive ? Math.min(1, Math.max(0, this.busy + (s.work ? dt / 0.38 : -dt / 0.28))) : 0;
    if (s.control && s.controls?.has(s.control.i, s.control.c)) this.pulls = s.control;
    this.pull = p.alive ? Math.min(1, Math.max(0, this.pull + (s.control ? dt / GET : -dt / 0.26))) : 0;
    const grasp = this.pull > 0 && this.pulls && s.controls ? s.controls.hands(this.pulls.i, this.pulls.c, this.pulls.t, this.pull) : this.busy > 0 && this.spot ? handsOn(this.spot, this.busy * this.busy * (3 - 2 * this.busy), now) : held, o = m.mantle, lad = m.ladder && p.alive ? ladderAt(this.world, m.pos) : null, z = m.zip;
    const far = o ? Math.hypot(o.toX - o.fromX, o.toZ - o.fromZ) || 1 : 1, long = z ? Math.hypot(z.bx - z.ax, z.bz - z.az) || 1 : 1;
    this.rig.update({
      pos: this.at.set(pos.x, pos.y, pos.z), yaw: s.yaw, pitch: s.pitch, vel: this.vel.set(m.vel.x, m.vel.y, m.vel.z), onGround: m.onGround, stance: m.stance, sprinting: m.sprinting, ads: p.adsT,
      load: s.load, bare: s.bare, alive: p.alive, mantle: !!o, fireKick: w.nextFire > now ? 1 : 0, equip: p.equipEnd - now, eye, grasp, torch: p.lamp && p.empty && !stowed(p), hold: s.hold !== undefined ? s.hold : this.inHand.at(p, now),
      over: o ? { k: Math.max(0, Math.min(1, (o.t + now - step) / o.dur)), top: o.topY, edge: this.grasps.edge, to: { x: (o.toX - o.fromX) / far, y: 0, z: (o.toZ - o.fromZ) / far }, both: o.both, bend: this.grasps.nod(p, now, step) } : null,
      ladder: lad, zip: z ? { x: (z.bx - z.ax) / long, y: 0, z: (z.bz - z.az) / long } : null, air: s.air,
    }, dt);
    if (p.alive) this.body.update(dt, p, grasp, this.rig.landed > 0);
  }
}
