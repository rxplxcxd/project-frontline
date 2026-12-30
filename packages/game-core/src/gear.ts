/**
 * Gear: grenades, medical items, armour plates and the pouches fallen players leave behind.
 *
 * The tables below hold every number. `GearSystem` runs them inside a `Match`: one held button
 * readies a grenade and its release throws it, one press starts (or cancels) a medical item or a
 * plate, one press picks up a pouch. Offline and on the server the system has authority; an online
 * client runs the same code for its own player only to predict counts, timers and the lowered
 * weapon, and leaves projectiles, health and pouches to the server (`Match.authority`).
 */
import type { GameEvent, Match, PlayerInput, PlayerState } from './match.js';
import { swims } from './tide.js';
import { clamp, dirFromYawPitch, type Vec3 } from './math.js';
import { Stance } from './movement.js';
import { BoxFlag, went, type CollisionWorld } from './world.js';
import { fright, relieve, tire, TOLL } from './body.js';
import { BLASTS, type BlastId } from './destruction/materials.js';

export type ThrowId = 'frag' | 'smoke' | 'flash';
export type MedId = 'bandage' | 'firstaid' | 'medkit' | 'drink' | 'pills';
export type GearId = ThrowId | MedId | 'plate' | 'ammo';

export const THROW_IDS: readonly ThrowId[] = ['frag', 'smoke', 'flash'];
export const MED_IDS: readonly MedId[] = ['bandage', 'firstaid', 'medkit', 'drink', 'pills'];

export interface ThrowDef {
  id: ThrowId;
  name: string;
  short: string;
  desc: string;
  /** Seconds from release (frag: from readying it, it can be cooked) to the effect. */
  fuse: number;
  cook: boolean;
  /** Throwing speed (m/s). */
  speed: number;
  /** Effect radius (m). */
  radius: number;
  /** Frag: damage at the centre and at the edge. */
  damage?: { near: number; far: number; full: number };
  /** Smoke: how long the cloud stands. Flash: longest blindness. */
  duration?: number;
}

export const THROWS: Record<ThrowId, ThrowDef> = {
  frag: { id: 'frag', name: 'Frag grenade', short: 'FRAG', desc: 'Hold to cook, release to throw. Lethal within 3 m.', fuse: 3.6, cook: true, speed: 21, radius: 7.5, damage: { near: 150, far: 18, full: 2.2 } },
  smoke: { id: 'smoke', name: 'Smoke grenade', short: 'SMOKE', desc: 'A dense cloud that blocks sight for 13 seconds, bots included.', fuse: 1.4, cook: false, speed: 18, radius: 4.6, duration: 13 },
  flash: { id: 'flash', name: 'Flashbang', short: 'FLASH', desc: 'Blinds everyone who looks at it. Turn away before it goes off.', fuse: 1.5, cook: false, speed: 20, radius: 15, duration: 3.4 },
};

/** What an explosion does to people: damage at the centre (within `full` metres) and at the edge. */
export interface Harm {
  near: number;
  far: number;
  full: number;
  radius: number;
}
export const HARM: Record<BlastId, Harm> = {
  frag: { ...THROWS.frag.damage!, radius: THROWS.frag.radius },
  grenade40: { near: 118, far: 16, full: 1.6, radius: 6 },
  rocket: { near: 190, far: 22, full: 2.2, radius: 7.5 },
  charge: { near: 170, far: 20, full: 1.8, radius: 5.5 },
  barrel: { near: 130, far: 16, full: 1.8, radius: 6.5 },
  cylinder: { near: 105, far: 12, full: 1.4, radius: 5 },
  tank: { near: 220, far: 30, full: 3.5, radius: 11 },
  vehicle: { near: 150, far: 18, full: 2.4, radius: 7 },
};

export interface MedDef {
  id: MedId;
  name: string;
  short: string;
  desc: string;
  /** Seconds to apply. */
  time: number;
  heal: number;
  /** Extra regeneration afterwards: health per second and for how long, running under fire too. */
  boost?: { rate: number; duration: number };
}

export const MEDS: Record<MedId, MedDef> = {
  bandage: { id: 'bandage', name: 'Bandage', short: 'BANDAGE', desc: 'Quick patch-up: +30 health.', time: 1.6, heal: 30 },
  firstaid: { id: 'firstaid', name: 'First-aid kit', short: 'FIRST AID', desc: 'Restores 65 health.', time: 2.8, heal: 65 },
  medkit: { id: 'medkit', name: 'Medical kit', short: 'MEDKIT', desc: 'Full health, but it takes a while.', time: 4.4, heal: 100 },
  drink: { id: 'drink', name: 'Energy drink', short: 'ENERGY', desc: 'Recovers 5 health a second for 8 seconds, even under fire.', time: 1.5, heal: 0, boost: { rate: 5, duration: 8 } },
  pills: { id: 'pills', name: 'Painkillers', short: 'PAINKILLERS', desc: '+10 health now and 3 a second for 15 seconds.', time: 1.8, heal: 10, boost: { rate: 3, duration: 15 } },
};

/** Armour plates: worn armour takes a share of body damage (never headshots) until it is used up. */
export const PLATE = { name: 'Armour plate', short: 'PLATE', desc: '+25 armour, up to 50. Takes 40 % of body damage.', time: 1.7, armor: 25, max: 50, absorb: 0.4 } as const;

export type KitId = 'assault' | 'medic' | 'breacher';
export interface KitDef {
  id: KitId;
  name: string;
  desc: string;
  items: Partial<Record<GearId, number>>;
}
/** What a player spawns with. Three ways to spend the same carrying space. */
export const KITS: Record<KitId, KitDef> = {
  assault: { id: 'assault', name: 'Assault', desc: 'Two frags, one of everything else.', items: { frag: 2, smoke: 1, flash: 1, bandage: 1, firstaid: 1, drink: 1, plate: 1 } },
  medic: { id: 'medic', name: 'Medic', desc: 'Stays in the fight: more medicine, two smokes.', items: { frag: 1, smoke: 2, bandage: 2, firstaid: 2, medkit: 1, pills: 1 } },
  breacher: { id: 'breacher', name: 'Breacher', desc: 'Opens rooms: two flashes and three plates.', items: { frag: 1, smoke: 1, flash: 2, bandage: 1, pills: 1, plate: 3 } },
};
export const KIT_IDS: readonly KitId[] = ['assault', 'medic', 'breacher'];

/** Most of one item a player can carry (picking up more is refused). */
export const CARRY: Record<GearId, number> = { frag: 3, smoke: 3, flash: 3, bandage: 4, firstaid: 2, medkit: 1, drink: 2, pills: 2, plate: 3, ammo: 0 };

/** What a pouch can hold and how often. */
const DROPS: readonly [GearId, number][] = [['ammo', 40], ['bandage', 14], ['firstaid', 9], ['medkit', 5], ['drink', 6], ['pills', 5], ['frag', 8], ['smoke', 4], ['flash', 4], ['plate', 9]];
export const DROP_LIFE = 28;
export const TAKE_RANGE = 1.9;
const MAX_DROPS = 24;

/** Throw timing (s): shortest wind-up before a release counts, and recovery until the weapon is up. */
export const THROW_WINDUP = 0.28;
export const THROW_RECOVER = 0.5;
/** So long (s) a short press of the grenade button is kept in mind while the hands are busy. */
const ASKED = 0.3;
const GRENADE_G = 14;
const GRENADE_R = 0.05;
/** Speed while applying an item or readying a grenade, as a share of the weapon's. */
export const USE_SPEED = 0.78;

/** What two hands can be busy with. `knock`: a blow on the housing of a lamp that has gone out, `cell`: a fresh battery (lamp.ts). */
export type HandWork = MedId | 'plate' | 'knock' | 'cell';
export type HandThing = GearId | HandWork;
export interface GearUse {
  item: HandWork;
  start: number;
  end: number;
}

export interface GearState {
  count: Record<GearId, number>;
  armor: number;
  use: GearUse | null;
  /** Grenade in hand: which one and since when (null = weapon in hand). */
  ready: { item: ThrowId; since: number } | null;
  boostUntil: number;
  boostRate: number;
  flashUntil: number;
  /** Full length of the current blindness (for fading). */
  flashDur: number;
  /** Buttons held last step (edges are found inside the simulation, like melee). */
  heldThrow: boolean;
  /** When a grenade was asked for that the hands were not free for yet; -1 none. */
  asked: number;
  heldHeal: boolean;
  heldEquip: boolean;
  heldTake: boolean;
  /** When a count last changed (an online client then waits before it trusts older snapshots). */
  changedAt: number;
}

export function newGear(kit: KitId = 'assault'): GearState {
  return { count: kitCounts(kit), armor: 0, use: null, ready: null, boostUntil: -1, boostRate: 0, flashUntil: -1, flashDur: 0, heldThrow: false, asked: -1, heldHeal: false, heldEquip: false, heldTake: false, changedAt: -10 };
}

export function kitCounts(kit: KitId): Record<GearId, number> {
  const c: Record<GearId, number> = { frag: 0, smoke: 0, flash: 0, bandage: 0, firstaid: 0, medkit: 0, drink: 0, pills: 0, plate: 0, ammo: 0 };
  for (const [k, n] of Object.entries((KITS[kit] ?? KITS.assault).items)) c[k as GearId] = n ?? 0;
  return c;
}

/** Order of the counts on the wire. */
export const GEAR_WIRE: readonly GearId[] = ['frag', 'smoke', 'flash', 'bandage', 'firstaid', 'medkit', 'drink', 'pills', 'plate'];

/** The grenade a press readies: the selected one, else the next kind still carried. */
export function pickThrow(g: Pick<GearState, 'count'>, sel: number): ThrowId | null {
  for (let i = 0; i < THROW_IDS.length; i++) {
    const id = THROW_IDS[(Math.max(0, sel) + i) % THROW_IDS.length]!;
    if (g.count[id] > 0) return id;
  }
  return null;
}

/**
 * The medical item a press uses. `sel` −1 chooses by the wound: small wounds get the bandage, big
 * ones the kit that fits, full health a drink. A chosen item is used as long as there is one.
 */
export function pickMed(g: Pick<GearState, 'count'>, hp: number, sel: number): MedId | null {
  const has = (id: MedId) => g.count[id] > 0;
  const chosen = MED_IDS[sel];
  if (chosen && has(chosen)) return MEDS[chosen].heal > 0 && !MEDS[chosen].boost && hp >= 100 ? null : chosen;
  const order: MedId[] = hp >= 100 ? [] : hp > 65 ? ['bandage', 'pills', 'drink', 'firstaid', 'medkit'] : hp > 35 ? ['firstaid', 'bandage', 'medkit', 'pills', 'drink'] : ['firstaid', 'medkit', 'bandage', 'pills', 'drink'];
  return order.find(has) ?? null;
}

// ------------------------------------------------------------------------------- projectiles

export interface Projectile {
  pid: number;
  kind: ThrowId;
  by: string;
  pos: Vec3;
  vel: Vec3;
  /** Seconds left. */
  fuse: number;
  rest: boolean;
  /** Lies on something that moves: its number. */
  on?: number;
}

/** One physics step of a grenade: gravity, bounces off everything solid. Returns the impact speed of a bounce, or 0. */
export function stepProjectile(world: CollisionWorld, p: Projectile, dt: number, corners?: Vec3[]): number {
  const gust = world.gust?.(p.pos) ?? 0;
  if (gust > 0.15) p.rest = false;
  if (p.rest) {
    const m = p.on === undefined ? null : world.movers[p.on];
    if (!m) return 0;
    if (m.on) {
      const d = went(m, p.pos);
      p.pos.x += d.x;
      p.pos.y += d.y;
      p.pos.z += d.z;
      return 0;
    }
    p.rest = false;
    p.on = undefined;
  }
  if (gust) p.vel.z -= gust * 55 * dt;
  p.vel.y -= GRENADE_G * dt;
  let left = dt;
  let impact = 0;
  for (let i = 0; i < 3 && left > 1e-5; i++) {
    const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    if (speed < 1e-4) break;
    const d = { x: p.vel.x / speed, y: p.vel.y / speed, z: p.vel.z / speed };
    const hit = world.raycast(p.pos, d, speed * left + GRENADE_R, BoxFlag.INVISIBLE);
    if (!hit) {
      p.pos.x += p.vel.x * left;
      p.pos.y += p.vel.y * left;
      p.pos.z += p.vel.z * left;
      break;
    }
    const n = hit.normal;
    if (n.x === 0 && n.y === 0 && n.z === 0) {
      // started inside a solid (thrown through a gap): stay where it is
      p.rest = true;
      break;
    }
    const go = Math.max(0, hit.t - GRENADE_R);
    p.pos.x += d.x * go;
    p.pos.y += d.y * go;
    p.pos.z += d.z * go;
    left -= go / speed;
    // off something that moves it bounces as seen from there
    const mv = hit.box.mover === undefined ? null : world.movers[hit.box.mover]!, by = mv && went(mv, p.pos), ux = by ? by.x * 60 : 0, uz = by ? by.z * 60 : 0;
    p.vel.x -= ux;
    p.vel.z -= uz;
    const vn = p.vel.x * n.x + p.vel.y * n.y + p.vel.z * n.z;
    if (vn >= 0) {
      p.vel.x += ux;
      p.vel.z += uz;
      break;
    }
    impact = Math.max(impact, -vn);
    corners?.push({ ...p.pos });
    // bounce keeps 38 % of the normal and 72 % of the sliding speed
    const bounce = -vn * 0.38;
    p.vel.x = (p.vel.x - vn * n.x) * 0.72 + n.x * bounce;
    p.vel.y = (p.vel.y - vn * n.y) * 0.72 + n.y * bounce;
    p.vel.z = (p.vel.z - vn * n.z) * 0.72 + n.z * bounce;
    if (n.y > 0.6 && Math.hypot(p.vel.x, p.vel.y, p.vel.z) < 1.1) {
      p.rest = true;
      if (mv) p.on = mv.index;
      p.vel.x = p.vel.y = p.vel.z = 0;
      break;
    }
    p.vel.x += ux;
    p.vel.z += uz;
  }
  return impact;
}

/** Launch point and velocity of a throw: from the right hand, a little above the line of sight. */
export function launch(p: PlayerState, kind: ThrowId, world?: CollisionWorld): { o: Vec3; v: Vec3 } {
  const def = THROWS[kind];
  const d = dirFromYawPitch(p.yaw, Math.max(-1.35, p.pitch - 0.12));
  const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw), under = world?.movers[p.move.on], ride = under && went(under, p.move.pos);
  return {
    o: { x: p.move.pos.x + rx * 0.16 + d.x * 0.25, y: p.move.pos.y + p.move.eye - 0.05, z: p.move.pos.z + rz * 0.16 + d.z * 0.25 },
    v: { x: d.x * def.speed + p.move.vel.x * 0.5 + (ride?.x ?? 0) * 60, y: d.y * def.speed + Math.max(0, p.move.vel.y) * 0.3, z: d.z * def.speed + p.move.vel.z * 0.5 + (ride?.z ?? 0) * 60 },
  };
}

/** The path a throw would take (for the aiming arc): points every `every` seconds until it rests or `max` seconds pass. */
export function throwArc(world: CollisionWorld, p: PlayerState, kind: ThrowId, max = 1.6, every = 1 / 30): Vec3[] {
  const { o, v } = launch(p, kind, world);
  const pr: Projectile = { pid: 0, kind, by: '', pos: { ...o }, vel: { ...v }, fuse: max, rest: false };
  const out: Vec3[] = [{ ...o }];
  let bounces = 0;
  // in the same small steps the real one flies in: in larger ones it would come down elsewhere
  const n = Math.max(1, Math.round(every * 60));
  for (let t = 0; t < max && !pr.rest && bounces < 2; t += every) {
    for (let i = 0; i < n && bounces < 2; i++) {
      // where it strikes is a corner of the line, not somewhere beside it
      const hit = stepProjectile(world, pr, every / n, out) > 0;
      if (hit) bounces++;
      if (hit || i === n - 1) out.push({ ...pr.pos });
    }
  }
  return out;
}

export interface Smoke {
  pid: number;
  pos: Vec3;
  start: number;
  until: number;
  /** Hangs in a train: which mover, and where in it. */
  on?: number;
  in?: Vec3;
}

/** Radius a cloud covers at a time: grows in 1.4 s, thins out over the last 2.5 s. */
export function smokeRadius(s: Pick<Smoke, 'start' | 'until'>, t: number): number {
  if (t < s.start || t > s.until) return 0;
  return THROWS.smoke.radius * Math.min(1, 0.25 + (t - s.start) / 1.9) * Math.min(1, (s.until - t) / 2.5 + 0.2);
}

export interface Drop {
  did: number;
  pos: Vec3;
  item: GearId;
  n: number;
  until: number;
}

/** The pouch within reach that a press would take. */
export function nearestDrop(drops: readonly Drop[], p: PlayerState): Drop | null {
  let best: Drop | null = null;
  let bd: number = TAKE_RANGE;
  for (const d of drops) {
    const dist = Math.hypot(d.pos.x - p.move.pos.x, d.pos.z - p.move.pos.z);
    if (dist < bd && Math.abs(d.pos.y - p.move.pos.y) < 1.6) {
      bd = dist;
      best = d;
    }
  }
  return best;
}

/** False while the player already carries as many as fit. */
export function canTake(p: PlayerState, d: Drop): boolean {
  if (d.item === 'ammo') return p.weapons.some((w) => w.reserve < w.def.reserve);
  return p.gear.count[d.item] < CARRY[d.item];
}

// ------------------------------------------------------------------------------- simulation

export const isLampWork = (i: HandWork): i is 'knock' | 'cell' => i === 'knock' || i === 'cell';

export class GearSystem {
  readonly thrown: Projectile[] = [];
  readonly smokes: Smoke[] = [];
  readonly drops: Drop[] = [];
  private seq = 1;

  constructor(private readonly m: Match) {}

  /** Weapon out of hand: no firing, aiming or reloading. */
  busy(p: PlayerState): boolean {
    return !!p.gear.use || !!p.gear.ready;
  }

  /** Movement factor for the prediction as well as the simulation. */
  speed(p: PlayerState): number {
    return this.busy(p) ? USE_SPEED : 1;
  }

  /** One input frame of one player (before weapons are handled). */
  step(p: PlayerState, inp: PlayerInput, dt: number): void {
    const g = p.gear, m = this.m, now = m.time;
    const press = (held: boolean, was: boolean) => held && !was;
    const thr = !!inp.throwing, heal = !!inp.heal, equip = !!inp.equip, take = !!inp.take;
    const pThrow = press(thr, g.heldThrow), pHeal = press(heal, g.heldHeal), pEquip = press(equip, g.heldEquip), pTake = press(take, g.heldTake);
    g.heldThrow = thr;
    g.heldHeal = heal;
    g.heldEquip = equip;
    g.heldTake = take;
    const blocked = !!p.move.mantle || !!p.move.zip || p.move.ladder || swims(m.map, m.world, p.move);
    // a grenade asked for while the hands are still busy comes as soon as they are free: as long as the button is held, or was let go a moment ago
    if (pThrow) g.asked = now;
    else if (inp.fire || inp.melee || (!thr && now - g.asked > ASKED)) g.asked = -1;

    // ---- items being applied: firing, a strike, a swap or a grenade takes over
    if (g.use) {
      const again = isLampWork(g.use.item) ? false : g.use.item === 'plate' ? pEquip : pHeal;
      if (again || inp.fire || inp.melee || pThrow || blocked || inp.slot !== p.current) this.cancel(p);
      else if (now >= g.use.end) this.finish(p);
    } else if (!g.ready && !blocked) {
      if (pHeal) {
        const id = pickMed(g, p.hp, inp.med ?? -1);
        if (id) this.begin(p, id, MEDS[id].time);
      } else if (pEquip && g.count.plate > 0 && g.armor < this.m.armorMax(p.id)) this.begin(p, 'plate', PLATE.time);
    }

    // ---- grenades: hold to ready (and cook), release to throw
    if (g.ready) {
      const def = THROWS[g.ready.item];
      const held = now - g.ready.since;
      if (blocked || inp.slot !== p.current || inp.melee) {
        g.ready = null; // put away
        p.equipEnd = Math.max(p.equipEnd, now + 0.2);
        m.events.push({ t: 'cancel', id: p.id });
      } else if (def.cook && held >= def.fuse) this.release(p, true);
      else if (!thr && held >= THROW_WINDUP) this.release(p, false);
    } else if (g.asked >= 0 && !g.use && !blocked && now >= p.equipEnd - 0.05) {
      const id = pickThrow(g, inp.nade ?? 0);
      g.asked = -1;
      if (id) {
        g.ready = { item: id, since: now };
        p.weapons[p.current]!.reloading = false;
        m.events.push({ t: 'pull', id: p.id, k: id });
      }
    }

    if (pTake) this.take(p);

    // energy drink and painkillers keep working under fire
    if (now < g.boostUntil && p.hp < 100 && m.authority) p.hp = Math.min(100, p.hp + g.boostRate * dt);
  }

  begin(p: PlayerState, item: HandWork, time: number): void {
    p.weapons[p.current]!.reloading = false;
    p.gear.use = { item, start: this.m.time, end: this.m.time + time };
    this.m.events.push({ t: 'use', id: p.id, item, dur: time });
  }

  cancel(p: PlayerState): void {
    p.gear.use = null;
    p.equipEnd = Math.max(p.equipEnd, this.m.time + 0.18);
    this.m.events.push({ t: 'cancel', id: p.id });
  }

  private spend(p: PlayerState, id: GearId): void {
    if (this.m.mode.id !== 'training') p.gear.count[id] = Math.max(0, p.gear.count[id] - 1);
    p.gear.changedAt = this.m.time;
  }

  private finish(p: PlayerState): void {
    const g = p.gear, now = this.m.time;
    const item = g.use!.item;
    g.use = null;
    if (isLampWork(item)) {
      p.equipEnd = Math.max(p.equipEnd, now + 0.18);
      this.m.events.push({ t: 'used', id: p.id, item });
      return;
    }
    this.spend(p, item);
    relieve(p.body, item);
    p.equipEnd = Math.max(p.equipEnd, now + 0.25);
    if (item === 'plate') {
      if (this.m.authority) g.armor = Math.min(this.m.armorMax(p.id), g.armor + PLATE.armor);
    } else {
      const d = MEDS[item];
      if (this.m.authority && d.heal) p.hp = Math.min(100, p.hp + d.heal);
      if (d.boost) {
        g.boostUntil = now + d.boost.duration;
        g.boostRate = d.boost.rate;
      }
    }
    this.m.events.push({ t: 'used', id: p.id, item });
  }

  private release(p: PlayerState, inHand: boolean): void {
    const g = p.gear, m = this.m;
    const kind = g.ready!.item;
    const def = THROWS[kind];
    const cooked = def.cook ? m.time - g.ready!.since : 0;
    g.ready = null;
    this.spend(p, kind);
    tire(p.body, TOLL.throw);
    p.equipEnd = Math.max(p.equipEnd, m.time + THROW_RECOVER);
    p.protectUntil = Math.min(p.protectUntil, m.time);
    if (!m.authority) return;
    const { o, v } = launch(p, kind, this.m.world);
    const pr: Projectile = { pid: this.seq++, kind, by: p.id, pos: o, vel: inHand ? { x: 0, y: 0, z: 0 } : v, fuse: Math.max(0.05, def.fuse - cooked), rest: false };
    // a wall right in front of the hand: drop it there instead of putting it behind the wall
    const eye = m.eyePos(p);
    const dx = o.x - eye.x, dy = o.y - eye.y, dz = o.z - eye.z, len = Math.hypot(dx, dy, dz);
    const wall = len > 0.01 ? m.world.raycast(eye, { x: dx / len, y: dy / len, z: dz / len }, len + 0.06, BoxFlag.INVISIBLE) : null;
    if (wall) pr.pos = { x: eye.x + (dx / len) * Math.max(0, wall.t - 0.08), y: eye.y + (dy / len) * Math.max(0, wall.t - 0.08), z: eye.z + (dz / len) * Math.max(0, wall.t - 0.08) };
    this.thrown.push(pr);
    m.events.push({ t: 'throw', id: p.id, pid: pr.pid, k: kind, o: { ...pr.pos }, v: { ...pr.vel }, fuse: pr.fuse });
  }

  /** Projectiles, clouds and pouches (authority only). */
  tick(dt: number): void {
    const m = this.m;
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const p = this.thrown[i]!;
      p.fuse -= dt;
      stepProjectile(m.world, p, dt);
      if (p.pos.y < m.map.killY) {
        this.thrown.splice(i, 1);
        continue;
      }
      if (p.fuse <= 0) {
        this.thrown.splice(i, 1);
        this.explode(p);
      }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) if (m.time > this.smokes[i]!.until) this.smokes.splice(i, 1);
    // the engine blows a cloud apart
    if (m.world.gust) for (const s of this.smokes) if (m.world.gust(s.pos) > 0.3) s.until = Math.min(s.until, m.time + 1.2);
    m.machines?.drift(this.smokes);
    m.machines?.spin([...this.smokes, ...this.drops].map((q) => q.pos));
    for (let i = this.drops.length - 1; i >= 0; i--) {
      if (m.time <= this.drops[i]!.until && !m.gone(this.drops[i]!.pos)) continue;
      m.events.push({ t: 'taken', did: this.drops[i]!.did, by: '', item: this.drops[i]!.item, n: 0 });
      this.drops.splice(i, 1);
    }
  }

  /** A new round: nothing lies about or hangs in the air any more. */
  clear(): void {
    this.thrown.length = this.smokes.length = 0;
    for (const d of this.drops) this.m.events.push({ t: 'taken', did: d.did, by: '', item: d.item, n: 0 });
    this.drops.length = 0;
  }

  private hung(s: Smoke): Smoke {
    return this.m.machines?.hang(s) ?? s;
  }
  /** Something was put elsewhere with all that is in it: what flies or lies in there goes along. */
  leap(l: { has: (p: Vec3) => boolean; by: Vec3 }): void {
    for (const p of this.thrown) if (l.has(p.pos)) (p.pos.x += l.by.x), (p.pos.y += l.by.y), (p.pos.z += l.by.z);
  }

  /** A cloud that comes from no grenade: mist from the ceiling, steam from a valve. */
  cloud(pos: Vec3, secs: number, by: string): void {
    const m = this.m, pid = this.seq++;
    this.smokes.push(this.hung({ pid, pos: { ...pos }, start: m.time, until: m.time + secs }));
    m.events.push({ t: 'boom', pid, k: 'smoke', pos: { ...pos }, by, secs });
    m.noises.push({ pos, t: m.time, id: by, sup: false });
  }

  private explode(pr: Projectile): void {
    const m = this.m;
    const at = { x: pr.pos.x, y: pr.pos.y + 0.12, z: pr.pos.z };
    const by = m.players.get(pr.by) ?? null;
    const def = THROWS[pr.kind];
    m.events.push({ t: 'boom', pid: pr.pid, k: pr.kind, pos: at, by: pr.by });
    m.noises.push({ pos: at, t: m.time, id: pr.by, sup: pr.kind === 'smoke' });
    if (pr.kind === 'smoke') {
      this.smokes.push(this.hung({ pid: pr.pid, pos: { ...at }, start: m.time, until: m.time + def.duration! }));
      return;
    }
    if (pr.kind === 'frag') {
      // people first: whoever loses their cover in this blast still had it when it went off
      this.harm(at, 'frag', pr.by);
      m.destruction.blast(at, BLASTS.frag, pr.by);
      m.dropRiders();
      return;
    }
    for (const v of [...m.players.values()]) {
      if (!v.alive) continue;
      const self = v.id === pr.by;
      if (!self && by && !m.isEnemy(by, v)) continue; // no friendly fire
      const eye = m.eyePos(v);
      const d = Math.hypot(v.move.pos.x - at.x, v.move.pos.y + v.move.height * 0.5 - at.y, v.move.pos.z - at.z);
      if (d > def.radius || !m.los(at, eye) || this.blocks(at, eye)) continue;
      const dir = dirFromYawPitch(v.yaw, v.pitch);
      const ex = at.x - eye.x, ey = at.y - eye.y, ez = at.z - eye.z, el = Math.hypot(ex, ey, ez) || 1;
      const facing = (dir.x * ex + dir.y * ey + dir.z * ez) / el; // 1 looking at it, −1 away
      const look = facing > 0.5 ? 1 : facing > -0.1 ? 0.55 : 0.2;
      const dur = def.duration! * look * (1 - (d / def.radius) * 0.6);
      if (dur < 0.35) continue;
      v.gear.flashUntil = Math.max(v.gear.flashUntil, m.time + dur);
      v.gear.flashDur = dur;
      fright(v.body, 0.2 * look, m.time);
      m.events.push({ t: 'flash', v: v.id, by: pr.by, dur: Math.round(dur * 100) / 100 });
    }
  }

  /** What an explosion does to everybody within its radius who is not behind something solid. */
  harm(at: Vec3, kind: BlastId, byId: string): void {
    const m = this.m, h = HARM[kind], by = m.players.get(byId) ?? null;
    m.shake(at, h.radius);
    m.horde?.blast(at, h.near, h.full, h.radius, by, kind);
    for (const v of [...m.players.values()]) {
      if (!v.alive) continue;
      const self = v.id === byId;
      if (!self && by && !m.isEnemy(by, v)) continue; // no friendly fire
      const pos = v.move.pos, eye = m.eyePos(v);
      const d = Math.hypot(pos.x - at.x, pos.y + v.move.height * 0.5 - at.y, pos.z - at.z);
      if (d > h.radius) continue;
      // how much of the body the blast reaches
      let seen = 0;
      if (m.los(at, { x: pos.x, y: pos.y + v.move.height * 0.6, z: pos.z })) seen += 0.6;
      if (m.los(at, eye)) seen += 0.25;
      if (m.los(at, { x: pos.x, y: pos.y + 0.25, z: pos.z })) seen += 0.15;
      if (seen <= 0) continue;
      const k = clamp((d - h.full) / (h.radius - h.full), 0, 1);
      const dmg = Math.round((h.near + (h.far - h.near) * Math.sqrt(k)) * (0.35 + 0.65 * seen) * (self ? 0.7 : 1) * (v.move.stance === Stance.Prone && d > 2 ? 0.7 : 1));
      m.applyDamage(v, by ?? v, dmg, 'torso', kind, by ? Math.hypot(by.move.pos.x - pos.x, by.move.pos.z - pos.z) : d, at, false, !self);
    }
  }

  /** True if a smoke cloud stands in the line between two points. */
  blocks(a: Vec3, b: Vec3): boolean {
    if (!this.smokes.length) return false;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len2 = dx * dx + dy * dy + dz * dz || 1e-6;
    for (const s of this.smokes) {
      const r = smokeRadius(s, this.m.time) * 0.85;
      if (r <= 0.5) continue;
      const cx = s.pos.x, cy = s.pos.y + 1.1, cz = s.pos.z;
      const k = clamp(((cx - a.x) * dx + (cy - a.y) * dy + (cz - a.z) * dz) / len2, 0, 1);
      if (Math.hypot(a.x + dx * k - cx, (a.y + dy * k - cy) * 1.3, a.z + dz * k - cz) < r) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ pouches
  /** A fallen player leaves one pouch behind. */
  drop(v: PlayerState, r: number): void {
    const m = this.m;
    if (!m.authority || v.move.pos.y < m.map.killY + 1) return;
    let total = 0;
    for (const [, w] of DROPS) total += w;
    let k = r * total;
    let item: GearId = 'ammo';
    for (const [id, w] of DROPS) {
      k -= w;
      if (k <= 0) {
        item = id;
        break;
      }
    }
    const from = m.firm(v.move.pos), y = m.world.groundHeight(from.x, from.z, from.y + 0.4, 12) ?? from.y;
    if (y < m.map.killY) return;
    const d: Drop = { did: this.seq++, pos: { x: from.x, y, z: from.z }, item, n: 1, until: m.time + DROP_LIFE };
    this.drops.push(d);
    if (this.drops.length > MAX_DROPS) {
      const old = this.drops.shift()!;
      m.events.push({ t: 'taken', did: old.did, by: '', item: old.item, n: 0 });
    }
    m.events.push({ t: 'drop', d });
  }

  private take(p: PlayerState): void {
    const m = this.m;
    if (!m.authority) return;
    const d = nearestDrop(this.drops, p);
    if (!d || !canTake(p, d)) return;
    this.drops.splice(this.drops.indexOf(d), 1);
    if (d.item === 'ammo') {
      for (const w of p.weapons) w.reserve = Math.max(w.reserve, Math.min(w.def.reserve, w.reserve + w.def.magSize * (w === p.weapons[0] ? 2 : 1)));
    } else p.gear.count[d.item] = Math.min(CARRY[d.item], p.gear.count[d.item] + d.n);
    p.gear.changedAt = m.time;
    m.events.push({ t: 'taken', did: d.did, by: p.id, item: d.item, n: d.n });
  }

  /** Splits body damage between worn armour and health. Returns the share the armour took. */
  absorb(v: PlayerState, dmg: number, head: boolean): number {
    if (head || v.gear.armor <= 0) return 0;
    const a = Math.min(v.gear.armor, Math.round(dmg * PLATE.absorb));
    v.gear.armor -= a;
    return a;
  }
}

/** Events that carry gear (for relevance and prediction filters). */
export type GearEvent = Extract<GameEvent, { t: 'pull' | 'throw' | 'boom' | 'flash' | 'use' | 'used' | 'cancel' | 'drop' | 'taken' }>;

/** What people call it. */
export function gearName(id: GearId): string {
  return id === 'ammo' ? 'Ammunition' : id === 'plate' ? PLATE.name : id in THROWS ? THROWS[id as 'frag'].name : MEDS[id as 'bandage'].name;
}
