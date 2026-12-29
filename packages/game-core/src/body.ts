import type { Machines } from './machines.js';
import { clamp, type Vec3 } from './math.js';
import { zoneAt, type MapDef, type MapVariant } from './maps/types.js';
import { BoxFlag, type CollisionWorld } from './world.js';

/**
 * The state of the body a weapon is held by: how much air is left, how much is going on around it, how cold the hands are. Three things of
 * their own kind and pace. **Effort** comes from running and jumping and is gone after some seconds of rest. **Stress** comes from
 * being shot at, hit, or close to a blast, and fades once it is quiet. **Cold** takes minutes to creep in and goes in the warmth.
 *
 * What they do is little and always the same kind of thing: aimed sights wander a bit more (`strainOf`). Nobody runs slower, hits less hard or
 * sees less. Only a reload under heavy pressure can go wrong once in a while (`slipChance`).
 *
 * The match counts it for everybody, opponents included; a server tells every player their own.
 */
export interface BodyState {
  /** 0 rested .. 1 out of breath. */
  effort: number;
  /** 0 calm .. 1 under heavy fire. */
  stress: number;
  /** 0 warm .. 1 numb hands. */
  cold: number;
  /** Nothing calms down before this moment (time of the match). */
  tense: number;
  /** The last bullet that counted as a near miss, and the last reload that went wrong. */
  passed: number;
  slipped: number;
  /** What the place takes: 0 warm .. 1 the coldest there is; looked up now and then. */
  chill: number;
  looked: number;
}

export const newBody = (): BodyState => ({ effort: 0, stress: 0, cold: 0, tense: 0, passed: -9, slipped: -99, chill: 0, looked: -9 });

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- what it does
export interface Strain {
  /** How far the hands let the sights wander (1 = rested and calm). */
  hand: number;
  /** How far a breath lifts them. */
  deep: number;
  /** Breaths a second. */
  rate: number;
  /** Trembling of the muscles, eight to eleven times a second (rad). */
  tremor: number;
}

/** One place for what effort, stress and cold do to somebody who aims, player or opponent. */
export function strainOf(b: { effort: number; stress: number; cold: number }): Strain {
  return {
    hand: 1 + 0.55 * b.effort + 0.8 * b.stress + 0.35 * b.cold,
    deep: 1 + 1.3 * b.effort + 0.25 * b.stress,
    rate: 0.23 + 0.34 * b.effort + 0.12 * b.stress,
    tremor: (0.055 * b.stress ** 1.5 + 0.1 * b.cold ** 1.2) * DEG,
  };
}

// ---------------------------------------------------------------- effort
/** What single movements cost. */
export const TOLL = { jump: 0.045, climb: 0.08, strike: 0.06, throw: 0.03 } as const;

export interface Doing {
  sprinting: boolean;
  /** Speed over the ground (m/s). */
  speed: number;
  /** Swimming or on a ladder. */
  hard: boolean;
  /** Crouched, lying or standing still: one gets one's breath back sooner. */
  resting: boolean;
  /** What is carried in the hands (kg). */
  load: number;
  hp: number;
}

export function tire(b: BodyState, by: number): void {
  b.effort = clamp(b.effort + by, 0, 1);
}

// ---------------------------------------------------------------- stress
/** Seconds after the last fright before anything calms down. */
const GRACE = 2.5;

/** Something frightening happened; the more there is already, the less another one adds. */
export function fright(b: BodyState, by: number, now: number): void {
  b.stress = clamp(b.stress + by * (1 - 0.45 * b.stress), 0, 1);
  b.tense = now + GRACE;
}

/** Closer than this a bullet is felt (m). */
export const MISS_RANGE = 1.9;

/** A bullet flew by `d` metres from the head. A burst counts as one now and then, not bullet by bullet. */
export function nearMiss(b: BodyState, d: number, now: number): void {
  if (d >= MISS_RANGE || now - b.passed < 0.09) return;
  b.passed = now;
  fright(b, 0.045 + 0.075 * (1 - d / MISS_RANGE), now);
}

export const hitFright = (dmg: number): number => 0.09 + 0.0045 * Math.min(100, dmg);
/** A blast `d` metres away that hurts up to `r` metres. */
export const blastFright = (d: number, r: number): number => 0.5 * clamp(1 - d / (r * 2.2), 0, 1);

/** Somebody who can hardly stand does not get calm, however quiet it is. */
const CRITICAL = 35;
const floorOf = (hp: number): number => (hp >= CRITICAL ? 0 : 0.3 + 0.2 * (1 - Math.max(0, hp) / CRITICAL));

// ---------------------------------------------------------------- cold
/** What wind and rain make of the air (°C): the usual wind chill formula, and wet clothes on top. `wind`, `rain` 0..1. */
export function feltAir(air: number, wind: number, rain: number): number {
  const v = (4 + 56 * wind) ** 0.16, felt = air > 10 ? air - 5 * wind : 13.12 + 0.6215 * air - 11.37 * v + 0.3965 * air * v;
  return Math.min(air, felt) - 6 * rain;
}

/** 0 comfortable .. 1 as cold as it gets for the hands. */
export const chillOf = (felt: number): number => clamp((10 - felt) / 35, 0, 1);

/** Air of a room nobody has given a temperature: a little warmer than outside, never freezing hard. */
const ROOM = (out: number): number => Math.max(out + 5, Math.min(9, out + 20));

/** The air somebody stands in (°C): beside a fire, in a room, or outside. */
function airOf(map: MapDef, v: MapVariant, pos: Vec3, mc?: Machines | null): { air: number; inside: boolean } {
  for (const h of map.heat ?? []) if (Math.hypot(h.pos.x - pos.x, h.pos.y - pos.y, h.pos.z - pos.z) < h.r) return { air: 21, inside: true };
  const zone = zoneAt(map, { x: pos.x, y: pos.y + 1, z: pos.z });
  if (mc && zone?.loop !== undefined) return { air: mc.air(zone.loop), inside: true };
  return zone?.indoor ? { air: zone.air ?? ROOM(v.air), inside: true } : { air: v.air, inside: false };
}

/** How clearly one sees one's breath there: not at all above ten degrees, fully from two below zero. */
export const mistAt = (map: MapDef, v: MapVariant | undefined, pos: Vec3, mc?: Machines | null): number => (v ? clamp((10 - airOf(map, v, pos, mc).air) / 12, 0, 1) : 0);

/** What a place takes from somebody who stands there. A roof keeps the rain off and half of the wind. */
export function chillAt(map: MapDef, v: MapVariant | undefined, world: CollisionWorld, pos: Vec3, mc?: Machines | null): number {
  if (!v) return 0;
  const { air, inside } = airOf(map, v, pos, mc);
  if (inside) return chillOf(air);
  const roof = world.raycast({ x: pos.x, y: pos.y + 1.9, z: pos.z }, { x: 0, y: 1, z: 0 }, 14, BoxFlag.INVISIBLE | BoxFlag.SHOOT_THROUGH);
  return chillOf(roof ? feltAir(air, v.wind * 0.5, 0) : feltAir(air, v.wind, v.rain));
}

/** Seconds until two thirds of a change have happened: getting cold, getting warm. */
const FREEZE = 110, THAW = 32;

// ---------------------------------------------------------------- time goes by
export function stepBody(b: BodyState, d: Doing, now: number, dt: number): void {
  // ---- effort: about twelve seconds of sprinting to the end of one's breath, six to get most of it back
  const load = 0.8 + 0.05 * d.load;
  if (d.sprinting || d.hard) b.effort = Math.min(1, b.effort + (d.hard ? 0.05 : 0.085) * load * dt);
  else {
    // (whoever keeps moving does not get the last of it back)
    const rest = d.speed > 2 ? Math.min(b.effort, 0.1) : 0;
    b.effort = rest + (b.effort - rest) * Math.exp(-dt / (d.resting ? 4 : 6));
    if (b.effort < 0.004) b.effort = 0;
  }
  // ---- stress: holds for a moment, then goes; never below what a bad wound keeps up
  const low = floorOf(d.hp), quiet = now >= b.tense;
  if (b.stress > low) {
    b.stress = low + (b.stress - low) * Math.exp(-dt / (quiet ? 6 : 45));
    if (b.stress < 0.004) b.stress = 0;
  } else b.stress += (low - b.stress) * (1 - Math.exp(-dt * 1.5));
  // ---- cold: minutes in, less than one out. Who runs keeps warmer
  const to = b.chill * (1 - 0.3 * b.effort);
  b.cold += (to - b.cold) * (1 - Math.exp(-dt / (to > b.cold ? FREEZE : THAW)));
  if (to < b.cold && b.cold < 0.002) b.cold = 0;
}

/** Medicine for more than wounds: an energy drink gives breath back, painkillers calm. */
export function relieve(b: BodyState, item: string): void {
  if (item === 'drink') b.effort *= 0.35;
  else if (item === 'pills') b.stress *= 0.45;
}

// ---------------------------------------------------------------- a reload that goes wrong
/** Under this much stress every reload works. */
export const SLIP_FROM = 0.6;
/** How often one goes wrong at the very most, and how long there is peace afterwards (s). */
const SLIP_MOST = 0.3, SLIP_PEACE = 40;
/** What it costs (s): the magazine misses the well, comes back a little and goes in at the second try. A single shell takes less. */
export const SLIP_TIME = 0.5, SLIP_SHELL = 0.38;

/** Chance that a reload begun now goes wrong. */
export function slipChance(b: BodyState, now: number): number {
  if (b.stress < SLIP_FROM || now - b.slipped < SLIP_PEACE) return 0;
  return SLIP_MOST * ((b.stress - SLIP_FROM) / (1 - SLIP_FROM)) ** 1.2;
}
