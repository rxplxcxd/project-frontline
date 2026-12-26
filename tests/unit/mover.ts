import {
  CollisionWorld, createMoveState, emptyPlayerInput, makeBox, MapBuilder, newBody, reloadPhase, type GameEvent, type Loadout, type PlayerInput, type PlayerState, type Vec3,
} from '@frontline/game-core';
import { Camera, Matrix, Vector3 } from '../../apps/game-client/src/engine/babylon';
import type { Grasp } from '../../apps/game-client/src/engine/limbs';
import { halfHeight } from '../../apps/game-client/src/engine/sightLine';
import { CameraMotion, MOTION_PRESETS } from '../../apps/game-client/src/game/cameraMotion';
import { Grasps } from '../../apps/game-client/src/game/grasp';
import { BodySounds } from '../../apps/game-client/src/game/bodySounds';
import { InHand } from '../../apps/game-client/src/game/inHand';
import { LocalSession } from '../../apps/game-client/src/game/session';
import { DEG, GREY, STILL, type Bench } from './bench';

/** Lets a ladder (four metres, on a wall), a rope or a wall be put into a bare world. */
export const built = (f: (b: MapBuilder) => void) => (w: CollisionWorld): void => {
  const b = new MapBuilder();
  f(b);
  for (const x of b.boxes) if (!x.noCollide) w.add(x);
  w.volumes.push(...b.volumes);
};
/** Something `high` and `deep`, 0.75 m ahead of the start. */
export const wall = (high: number, deep = 4, flags = 0) => (w: CollisionWorld): void => void w.add({ ...makeBox(-3, 0, 0.75, 3, high, 0.75 + deep, 'concrete'), flags });

export interface Picture {
  /** Seconds since the start, by the clock of the picture and of the rules. */
  t: number;
  now: number;
  grasp: Grasp | null;
  events: GameEvent[];
  /** The camera, and where the player looks from without its motion. */
  eye: Vec3;
  /** What the head adds to where one looks (rad). */
  head: number;
}

/**
 * A player in a small world of their own, by the rules of the match and with everything the game does between them and the picture: the steps of
 * the simulation, the moment between two of them, the motion of the head, the hands on what they climb, the weapon.
 */
export class Mover {
  readonly s: LocalSession;
  readonly me: PlayerState;
  readonly grasps: Grasps;
  readonly motion = new CameraMotion(MOTION_PRESETS.realistic);
  readonly inHand = new InHand();
  /** What one hears of oneself, and when. */
  readonly heard: { t: number; key: string; vol: number }[] = [];
  readonly sounds = new BodySounds((key, vol) => this.heard.push({ t: this.t, key, vol }));
  readonly tan: number;
  private t = 0;
  private seq = 0;
  private slot = 0;
  private eyeY = NaN;

  constructor(readonly b: Bench, readonly fps: number, build: (w: CollisionWorld) => void, { weapon = 'kv7', second = 'p9', loadout = {} as Loadout, size = [1280, 720] as [number, number], from = { x: 0, y: 0, z: 0 } } = {}) {
    this.s = new LocalSession({ mapId: 'blackwater', mode: 'training', difficulty: 'recruit', bots: 0, playerName: 'Me', primary: weapon, secondary: second, loadouts: { [weapon]: loadout }, seed: 5 });
    this.s.update(1 / 30, emptyPlayerInput());
    const w = new CollisionWorld();
    w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
    build(w);
    (this.s.match as unknown as { world: CollisionWorld }).world = w;
    this.me = this.s.players.get(this.s.localId)!;
    Object.assign(this.me, { alive: true, hp: 100, protectUntil: 0, equipEnd: 0, body: newBody() });
    this.me.move = createMoveState(from);
    this.me.move.onGround = true;
    this.grasps = new Grasps(w);
    b.take(weapon, { loadout, size });
    this.tan = halfHeight(82 * DEG, 1, ...size);
    this.s.drainEvents();
    // (two steps, so that nothing of where one was before is left between them)
    for (let i = 0; i < 4; i++) this.s.update(1 / 60, { ...emptyPlayerInput(), seq: ++this.seq });
    this.s.drainEvents();
  }

  /** Picture after picture for so many seconds. `press`: what is held down at the time `t`. */
  run(secs: number, press: (t: number) => Partial<PlayerInput>, see: (p: Picture) => void = () => {}): void {
    const { s, me, b } = this, dt = 1 / this.fps, cam = b.scene.activeCamera as Camera & { rotation: Vector3 }, vm = b.vm;
    const end = this.t + secs;
    for (; this.t < end - 1e-9; ) {
      const i = press(this.t);
      this.slot = i.slot ?? this.slot;
      s.update(dt, { ...emptyPlayerInput(), seq: ++this.seq, ...i, slot: this.slot });
      this.t += dt;
      const events = s.drainEvents(), own = s.own;
      let land = 0;
      for (const e of events) {
        const w = me.weapons[me.current]!;
        if (e.t === 'swap') this.sounds.swap(Math.max(0, me.equipEnd - s.time - w.def.equipTime), Math.min(1, w.def.build.mass / 6));
        if (e.t === 'swap') vm.change(w.def, me.equipEnd - s.time, () => vm.setWeapon(w.id, w.loadout, w.def));
        if (e.t === 'shot') vm.fire(w.mag);
        if (e.t === 'move' && e.ev & 2) land = Math.max(land, e.ls ?? me.move.landSpeed);
      }
      const w = me.weapons[me.current]!, pos = s.renderPos(me.id, { x: 0, y: 0, z: 0 }), { x, y, z } = own.vel;
      const mo = this.motion.update({
        dt, fwd: z, right: x, onGround: me.move.onGround, sprinting: me.move.sprinting, crouched: me.move.stance === 1, prone: me.move.stance === 3, sliding: me.move.stance === 2, swimming: false,
        ads: own.ads, land, bend: this.grasps.nod(me, own.time, s.time),
      });
      const eyeY = pos.y + own.eye, rise = Number.isFinite(this.eyeY) ? (eyeY - this.eyeY) / dt : 0, eye = { x: pos.x + mo.x, y: eyeY + mo.y, z: pos.z };
      this.eyeY = eyeY;
      cam.position.set(eye.x, eye.y, eye.z);
      cam.rotation.set((i.pitch ?? 0) + mo.pitch, mo.yaw, mo.roll);
      const grasp = this.grasps.at(me, own.time, s.time, eye, dt);
      this.sounds.update(dt, me, grasp, mo.stepped);
      vm.update({
        ...STILL, ads: own.ads, sprinting: me.move.sprinting, onGround: me.move.onGround, stance: me.move.stance, load: w.reloading ? { way: w.way, ...reloadPhase(w, own.time), caught: false } : null, lack: w.lack,
        equip: me.equipEnd - own.time, vel: [x, rise, z], step: mo.step, mag: w.mag, dt, hold: this.inHand.at(me, own.time), grasp, pitch: i.pitch ?? 0, tan: this.tan,
      }, GREY);
      this.view.copyFrom(cam.getViewMatrix(true));
      // (from here on everything is measured as if the eye were at 0)
      cam.position.setAll(0);
      cam.rotation.setAll(0);
      cam.getViewMatrix(true);
      vm.root.computeWorldMatrix(true);
      see({ t: this.t, now: own.time, grasp, events, eye, head: mo.pitch });
    }
  }
  /** From the world to the eyes, in the last picture. */
  readonly view = new Matrix();

  /** Where something in the world is before the eye. */
  before(p: Vec3): Vector3 {
    return Vector3.TransformCoordinates(new Vector3(p.x, p.y, p.z), this.view);
  }
}
