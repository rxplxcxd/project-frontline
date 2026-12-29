/**
 * A station that cannot be warm everywhere (documentation/maps/COLD_STORAGE.md): three loops of which the boiler carries two, a deep
 * store that is frozen by timetable, pressure doors that shut while it is, and ice that stands in the way until it melts.
 * Machines like the others (machines.ts): how warm it is anywhere follows from the clock and a few numbers, so hands, floors,
 * panes and ice are the same for everybody and nothing of it goes over the line.
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Vec3 } from './math.js';

/** Which of the three a room hangs on: 0 (A), 1 (B), 2 (C). */
export type Loop = 0 | 1 | 2;
export interface Room3 { min: Vec3; max: Vec3 }

/** Ice across a way: there while its loop is cold, or until somebody melts it. */
export interface PlugDef {
  name: string;
  part: PartDef;
  /** The middle of the opening on the floor, which way it is wide, and how wide (m). */
  at: Vec3;
  axis: 'x' | 'z';
  w: number;
}

export interface ThermalDef {
  kind: 'thermal';
  id: string;
  name: string;
  /** The valve board. */
  controls: ControlDef[];
  loops: [string, string, string];
  /** The air of a loop that is served and of one that is not (°C), and how long it takes from one to the other (s). */
  warm: number;
  cold: number;
  heats: number;
  cools: number;
  /** The one that is cold when a match begins, and how long the board is dead after it was used (s). */
  start: Loop;
  rest: number;
  /** Ice on loop C's ways. */
  plugs: (PlugDef & { loop: Loop })[];
  /** Floors that ice over with their loop, and panes that frost. */
  floors: (Room3 & { loop: Loop })[];
  panes: (Room3 & { loop: Loop })[];
}

/** The store that is frozen again and again. */
export interface FreezeDef {
  kind: 'freeze';
  id: string;
  name: string;
  controls: ControlDef[];
  room: Room3;
  /** When the lamps turn amber for the first time, how often, and how long each part lasts (s). */
  first: number;
  every: number;
  warn: number;
  shut: number;
  vent: number;
  /** Damage a second, once somebody has been in it for so long after the doors shut; how far one sees (m). */
  hurt: number;
  after: number;
  sight: number;
  /** The air in it: between times, and frozen (°C). */
  air: number;
  frozen: number;
}

/** A pressure door: shut while the store is frozen, but a hand on the lever inside opens it for a moment. */
export interface GateDef extends PlugDef {
  kind: 'gate';
  id: string;
  controls: ControlDef[];
  /** So far along the wall it slides (m). */
  by: number;
}

/** A wall of ice and the drill that stands before it: once in a match. */
export interface DrillDef extends PlugDef {
  kind: 'drill';
  id: string;
  controls: ControlDef[];
}

export type ColdDef = ThermalDef | FreezeDef | GateDef | DrillDef;

// ---------------------------------------------------------------- loops
const PACK = 1001;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** State: `a` the cold loop, +3 while the generator is off; `b` how warm the three were at `t`; `h` when the board was used last. */
export const packWarm = (k: readonly number[]): number => k.reduce((s, v, i) => s + Math.round(clamp01(v) * 1000) * PACK ** i, 0);
const was = (b: number, l: Loop): number => (Math.floor(b / PACK ** l) % PACK) / 1000;

export const served = (s: MachineState, l: Loop): boolean => s.a < 3 && s.a !== l;

/** How warm a loop is: 0 cold through, 1 warm. */
export function warmAt(d: ThermalDef, s: MachineState, l: Loop, now: number): number {
  const u = Math.max(0, now - s.t);
  return clamp01(was(s.b, l) + (served(s, l) ? u / d.heats : -u / d.cools));
}
export const airOfLoop = (d: ThermalDef, s: MachineState, l: Loop, now: number): number => d.cold + (d.warm - d.cold) * warmAt(d, s, l, now);

export const coldStart = (d: ThermalDef): MachineState => ({ a: d.start, b: packWarm([0, 1, 2].map((l) => (l === d.start ? 0 : 1))), t: 0, h: -1 });

/** Another loop goes cold, or the generator stops or starts: from here on the clock counts anew. */
export function switchTo(d: ThermalDef, s: MachineState, a: number, now: number): void {
  const k = ([0, 1, 2] as Loop[]).map((l) => warmAt(d, s, l, now));
  s.a = a;
  s.b = packWarm(k);
  s.t = now;
}

/** Below this a floor is ice, below this one cannot see through a pane, and ice stands across a way until it is as warm as `THAWED`. */
export const ICY = 0.42, BLIND = 0.3, THAWED = 0.6;
/** 0 clear .. 1 white: how far a pane has frosted. */
export const frostOf = (k: number): number => clamp01((0.75 - k) / (0.75 - BLIND + 0.05));

/** How far a plug has sunk into the ground: 0 it stands, 1 gone. */
export const melted = (k: number): number => clamp01((k - (THAWED - 0.18)) / 0.18);

// ---------------------------------------------------------------- the store
export type FreezePhase = 'calm' | 'warn' | 'shut' | 'vent';
export function freezeAt(d: FreezeDef, now: number): { phase: FreezePhase; since: number; left: number; n: number } {
  const u = now - d.first;
  if (u < 0) return { phase: 'calm', since: now, left: -u, n: -1 };
  const n = Math.floor(u / d.every);
  let k = u - n * d.every;
  for (const [phase, secs] of [['warn', d.warn], ['shut', d.shut], ['vent', d.vent]] as const) {
    if (k < secs) return { phase, since: k, left: secs - k, n };
    k -= secs;
  }
  return { phase: 'calm', since: k, left: d.every - d.warn - d.shut - d.vent - k, n };
}

/** How thick the fog stands in it: 0 .. 1. */
export function fogAt(d: FreezeDef, now: number): number {
  const f = freezeAt(d, now);
  return f.phase === 'shut' ? clamp01(f.since / 4) : f.phase === 'vent' ? clamp01(f.left / d.vent) : 0;
}
export const storeAir = (d: FreezeDef, now: number): number => d.air + (d.frozen - d.air) * fogAt(d, now);
export const inRoom = (r: Room3, p: Vec3): boolean => p.x > r.min.x && p.x < r.max.x && p.y > r.min.y && p.y < r.max.y && p.z > r.min.z && p.z < r.max.z;

/** Seconds: shutting, opening again, and what a hand on the lever does: opens, stays, shuts. */
const SHUTS = 1.6, OPENS = 1.8, HAND = 0.5, STAYS = 2.6, BACK = 0.9;
export const HELD_OPEN = HAND + STAYS + BACK;

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** How far a pressure door is open: 0 shut, 1 out of the way. State: `t` when a hand opened it last, `a` how often. */
export function gateAt(f: FreezeDef, s: MachineState, now: number): number {
  const p = freezeAt(f, now), u = s.a ? now - s.t : Infinity;
  const own = p.phase === 'shut' ? 1 - ease(p.since / SHUTS) : p.phase === 'vent' ? ease(p.since / OPENS) : 1;
  const hand = u < HAND ? ease(u / HAND) : u < HAND + STAYS ? 1 : 1 - ease((u - HAND - STAYS) / BACK);
  return Math.max(own, hand);
}

/** Drill: `a` 1 since the ice was drilled through at `t`. Seconds until it has fallen in. */
export const FALLS = 1.4;
export const drilled = (s: MachineState, now: number): number => (s.a ? clamp01((now - s.t) / FALLS) : 0);
