import {
  CollisionWorld, createMoveState, emptyPlayerInput, Lack, makeBox, newBody, type GameEvent, type GearId, type MapBuilder, type PlayerInput, type PlayerState, type Vec3,
} from '@frontline/game-core';
import { ITEM_FILES, loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets';
import type { FreeCamera, Scene } from '../../apps/game-client/src/engine/babylon';
import { CharacterFactory, type CharacterRig } from '../../apps/game-client/src/engine/characters';
import { Wardrobe } from '../../apps/game-client/src/engine/hands/wear';
import { People } from '../../apps/game-client/src/engine/people';
import { Figure } from '../../apps/game-client/src/game/figures';
import { LocalSession } from '../../apps/game-client/src/game/session';
import { Signs } from '../../apps/game-client/src/game/signs';
import { headlessScene, PUBLIC } from './headless';
import { built, wall } from './mover';

export interface Theatre {
  scene: Scene;
  camera: FreeCamera;
  factory: CharacterFactory;
  who: string;
}

/** Everything a figure needs, once. */
export async function theatre(...who: string[]): Promise<Theatre> {
  const { scene, camera } = await headlessScene(640, 640), tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]), people = new People(scene, PUBLIC), factory = new CharacterFactory(scene, tpl, people);
  camera.position.set(0, 1, -3);
  await Promise.all(who.map((w) => people.want(w)));
  factory.hands.grips = (await new Wardrobe(scene, PUBLIC, true).want('fcig_0')).grips;
  factory.learn();
  return { scene, camera, factory, who: who[0]! };
}

type Press = Partial<PlayerInput>;
export interface Action {
  time: number;
  at: number[];
  do: (t: number) => Press;
  world?: (w: CollisionWorld) => void;
  from?: Vec3;
  /** Rounds in it, health, and what else is set before it begins. */
  set?: (p: PlayerState) => void;
}
const spread = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const tap = (t: number, at: number): boolean => t >= at - 1e-6 && t < at + 0.034;
const walk = (fwd: number, right: number, more: Press = {}): Action => ({ time: 3, at: spread(1.6, 2.4, 10), do: () => ({ fwd, right, ...more }) });
const use = (item: GearId, time: number, n = 10): Action => ({
  time, at: spread(0.1, time - 0.1, n), set: (p) => ((p.hp = 40), (p.gear.armor = 0), (p.gear.count[item] = 2)),
  do: (t) => (item === 'plate' ? { equip: tap(t, 0) } : { heal: tap(t, 0), med: ['bandage', 'firstaid', 'medkit', 'drink', 'pills'].indexOf(item) }),
});
const toss = (item: GearId): Action => ({
  time: 1.6, at: spread(0.05, 1.3, 12), set: (p) => void (p.gear.count[item] = 2), do: (t) => ({ throwing: t < 0.6, nade: ['frag', 'smoke', 'flash'].indexOf(item) }),
});

/** What they can be seen doing. */
export const ACTIONS: Record<string, Action> = {
  stand: { time: 2, at: [0.5, 1.5], do: () => ({}) }, aim: { time: 2, at: [0.5, 1.5], do: () => ({ ads: true }) },
  fwd: walk(1, 0), back: walk(-1, 0), right: walk(0, 1), left: walk(0, -1), fwdright: walk(1, 1), backleft: walk(-1, -1), sprint: walk(1, 0, { sprint: true }), crouchwalk: walk(1, 0, { crouch: true }), crouchright: walk(0, 1, { crouch: true }),
  aimwalk: walk(1, 0, { ads: true }), aimright: walk(0, 1, { ads: true }),
  weave: { time: 4, at: spread(1, 2.6, 16), do: (t) => ({ right: Math.floor(t / 0.8) % 2 ? 1 : -1 }) },
  turn: { time: 3, at: spread(0.2, 2.2, 10), do: (t) => ({ yaw: Math.min(2.4, Math.max(0, t - 0.2) * 2.4) }) },
  crouch: { time: 2, at: spread(0.1, 1.5, 10), do: (t) => ({ crouch: t > 0.15 && t < 0.9 }) },
  prone: { time: 3, at: [...spread(0.1, 0.85, 8), ...spread(1.45, 2.2, 8)], do: (t) => ({ prone: t > 0.1 && t < 1.4 }) },
  crawl: { time: 4, at: spread(1.6, 3, 10), do: (t) => ({ prone: true, fwd: t > 0.8 ? 1 : 0 }) }, aimprone: { time: 2, at: [1.6], do: () => ({ prone: true, ads: true }) },
  slide: { time: 2.4, at: spread(0.75, 2, 12), do: (t) => ({ fwd: t < 1.6 ? 1 : 0, sprint: t < 0.8, crouch: t > 0.8 && t < 1.7 }) },
  jump: { time: 1.6, at: spread(0.05, 1.1, 10), do: (t) => ({ jump: tap(t, 0.1), fwd: 1 }) },
  vault: { time: 1.2, at: spread(0, 0.75, 12), world: wall(0.9, 0.25), do: (t) => ({ fwd: 1, jump: tap(t, 0.1) }) },
  step: { time: 1.2, at: spread(0, 0.75, 12), world: wall(1.1), do: (t) => ({ fwd: 1, jump: tap(t, 0.1) }) },
  climb: { time: 1.8, at: spread(0.05, 1.35, 14), world: wall(2), do: (t) => ({ fwd: t < 1 ? 1 : 0, jump: tap(t, 0.1) }) },
  ladder: { time: 2.4, at: spread(0.3, 2.2, 14), world: built((b: MapBuilder) => { b.box(-3, 0, 1, 3, 4, 4, 'concrete'); b.ladder(0, 0.95, 0, 4, '+z', 0.6); }), do: () => ({ fwd: 1 }) },
  zip: { time: 1.8, at: spread(0, 1.5, 8), world: built((b: MapBuilder) => void b.zipline({ x: 0, y: 3, z: -0.3 }, { x: 0, y: 1.6, z: 22 })), do: (t) => ({ jump: tap(t, 0.05) }) },
  reload: { time: 2.4, at: spread(0.1, 2, 10), set: (p) => void (p.weapons[0]!.mag = 4), do: (t) => ({ reload: tap(t, 0) }) },
  empty: { time: 2.8, at: spread(0.1, 2.5, 12), set: (p) => void (p.weapons[0]!.mag = 0), do: (t) => ({ reload: tap(t, 0) }) },
  swap: { time: 1.6, at: spread(0.02, 0.62, 12), do: (t) => ({ slot: t > 0.02 ? 1 : 0 }) }, swapback: { time: 2, at: spread(0.92, 1.72, 12), do: (t) => ({ slot: t > 0.02 && t < 0.9 ? 1 : 0 }) },
  strike: { time: 0.8, at: [0.03, 0.07, 0.1, 0.13, 0.17, 0.22, 0.28, 0.34, 0.4, 0.5], do: (t) => ({ melee: tap(t, 0) }) },
  frag: toss('frag'), smoke: toss('smoke'), plate: use('plate', 2.1), bandage: use('bandage', 2), firstaid: use('firstaid', 3.2), medkit: use('medkit', 4.8, 14), drink: use('drink', 1.9), pills: use('pills', 2.2),
};

/** Somebody in a small world, by the rules of the match, and their figure as the game moves it. */
export class Actor {
  readonly s: LocalSession;
  readonly me: PlayerState;
  readonly rig: CharacterRig;
  readonly figure: Figure;
  readonly world = new CollisionWorld();
  readonly pos: Vec3 = { x: 0, y: 0, z: 0 };
  events: GameEvent[] = [];
  private readonly signs = new Signs();
  private t = 0;
  private seq = 0;
  private slot = 0;

  constructor(T: Theatre, readonly fps: number, readonly action: Action, weapon = 'kv7', who = T.who, name = 'actor') {
    const [first, second = 'p9'] = weapon.split('>') as [string, string?];
    this.s = new LocalSession({ mapId: 'blackwater', mode: 'training', difficulty: 'recruit', bots: 0, playerName: 'Me', primary: first, secondary: second, loadouts: {}, seed: 5 });
    this.s.update(1 / 30, emptyPlayerInput());
    this.world.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
    action.world?.(this.world);
    (this.s.match as unknown as { world: CollisionWorld }).world = this.world;
    this.me = this.s.players.get(this.s.localId)!;
    Object.assign(this.me, { alive: true, hp: 100, protectUntil: 0, equipEnd: 0, body: newBody() });
    this.me.move = createMoveState(action.from ?? { x: 0, y: 0, z: 0 });
    this.me.move.onGround = true;
    this.rig = T.factory.figure(name, who);
    this.rig.setVisible(true);
    this.figure = new Figure(this.rig, this.world);
    action.set?.(this.me);
    // it stands about for a second first
    for (let i = 0; i < fps; i++) this.picture({});
  }

  private picture(press: Press): void {
    const { s, me, rig } = this, dt = 1 / this.fps;
    this.slot = press.slot ?? this.slot;
    s.update(dt, { ...emptyPlayerInput(), seq: ++this.seq, ...press, slot: this.slot });
    this.events = s.drainEvents();
    for (const e of this.events) {
      if (e.t === 'melee') rig.strike();
      if (e.t === 'move' && e.ev & 2) rig.land(e.ls ?? me.move.landSpeed);
    }
    const w = me.weapons[me.current]!, now = s.own.time;
    s.renderPos(me.id, this.pos);
    rig.carry(w.id, null, me.equipEnd - now);
    this.figure.update(me, { pos: this.pos, yaw: press.yaw ?? 0, pitch: press.pitch ?? 0, now, step: s.time, dt, load: this.signs.load(me, w, now), bare: w.lack === Lack.Mag, eye: s.own.eye });
  }

  /** Picture after picture. */
  run(secs: number, see: (t: number) => void = () => {}): void {
    for (const end = this.t + secs; this.t < end - 1e-9; this.t += 1 / this.fps) {
      this.picture(this.action.do(this.t));
      see(this.t);
    }
  }

  dispose(): void {
    this.rig.dispose();
  }
}
