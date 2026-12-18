import { BoxFlag } from './world.js';

/**
 * Collision profiles (directive v1.1 A4). Every collidable thing in a map, prop or vehicle belongs
 * to exactly one profile; the profile says how it is represented in the simulation and what it
 * blocks. Map validation (maps/validate.ts) checks that boxes carry flags matching their profile.
 */
export type CollisionProfile =
  | 'static'
  | 'walkable'
  | 'movable_prop'
  | 'vehicle'
  | 'character'
  | 'destructible'
  | 'trigger'
  | 'climbable'
  | 'ladder'
  | 'zipline';

export interface CollisionProfileDef {
  id: CollisionProfile;
  /** How the simulation stores it. */
  store: 'box' | 'volume' | 'dynamic' | 'hitbox' | 'client-physics';
  blocksMovement: boolean;
  /** 'pen' = stops bullets but lets high-penetration rounds through with reduced damage. */
  blocksBullets: 'yes' | 'pen' | 'no';
  /** Players can stand on the top face. */
  walkableTop: boolean;
  /** Flags a box of this profile must carry (subset check). */
  requiredFlags: number;
  /** Flags a box of this profile must not carry. */
  forbiddenFlags: number;
  notes: string;
}

export const COLLISION_PROFILES: Record<CollisionProfile, CollisionProfileDef> = {
  static: { id: 'static', store: 'box', blocksMovement: true, blocksBullets: 'yes', walkableTop: true, requiredFlags: 0, forbiddenFlags: BoxFlag.DESTRUCTIBLE | BoxFlag.DISABLED, notes: 'Walls, hulls, containers, cover. Default for map boxes.' },
  walkable: { id: 'walkable', store: 'box', blocksMovement: true, blocksBullets: 'yes', walkableTop: true, requiredFlags: 0, forbiddenFlags: BoxFlag.NO_WALK | BoxFlag.INVISIBLE | BoxFlag.DISABLED, notes: 'Floors, decks, slabs, stair treads: nav nodes live on these.' },
  movable_prop: { id: 'movable_prop', store: 'client-physics', blocksMovement: false, blocksBullets: 'no', walkableTop: false, requiredFlags: 0, forbiddenFlags: 0, notes: 'Cosmetic Havok bodies (buckets, cones, debris). Never authoritative.' },
  vehicle: { id: 'vehicle', store: 'dynamic', blocksMovement: true, blocksBullets: 'pen', walkableTop: true, requiredFlags: 0, forbiddenFlags: BoxFlag.DISABLED, notes: 'Driveable vehicles: CollisionWorld.dynamic, moved by the vehicle simulation every tick.' },
  character: { id: 'character', store: 'hitbox', blocksMovement: false, blocksBullets: 'yes', walkableTop: false, requiredFlags: 0, forbiddenFlags: 0, notes: 'Players and bots: capsule for movement, head/body/leg hitboxes in combat.ts. Players do not block each other.' },
  destructible: { id: 'destructible', store: 'box', blocksMovement: true, blocksBullets: 'pen', walkableTop: false, requiredFlags: BoxFlag.DESTRUCTIBLE, forbiddenFlags: 0, notes: 'Fences, doors, wooden walls with hp; disabled when destroyed.' },
  trigger: { id: 'trigger', store: 'volume', blocksMovement: false, blocksBullets: 'no', walkableTop: false, requiredFlags: 0, forbiddenFlags: 0, notes: 'Named volumes read by modes: extraction points, zone edges, loot rooms.' },
  climbable: { id: 'climbable', store: 'box', blocksMovement: true, blocksBullets: 'yes', walkableTop: true, requiredFlags: BoxFlag.CLIMBABLE, forbiddenFlags: BoxFlag.DISABLED, notes: 'Mantle reaches 3.2 m (rungs, cargo nets, container doors).' },
  ladder: { id: 'ladder', store: 'volume', blocksMovement: false, blocksBullets: 'no', walkableTop: false, requiredFlags: 0, forbiddenFlags: 0, notes: 'Climb with forward/back, jump to let go. The wall behind it is a separate static box.' },
  zipline: { id: 'zipline', store: 'volume', blocksMovement: false, blocksBullets: 'no', walkableTop: false, requiredFlags: 0, forbiddenFlags: 0, notes: 'Jump near the cable to attach; rides toward the end you face; crouch to drop.' },
};

export const COLLISION_PROFILE_IDS = Object.keys(COLLISION_PROFILES) as CollisionProfile[];
