/**
 * The revolving stage of Final Cut (documentation/maps/FINAL_CUT.md): four sets on one round floor. A bell, then the whole of it
 * goes round by a quarter with everybody and everything on it, and another set stands in front.
 *
 * How far round it is follows from the clock and from how much time was cut short at the assistant director's desk. While it stands
 * its walls are straight like everything else; between two quarters world.ts works out what of them is where.
 */
import type { MachineState, ControlDef, PartDef } from './machines.js';
import type { Vec3 } from './math.js';

export interface StageDef {
  id: string;
  name: string;
  /** The assistant director's desk: whoever holds it calls the next take. */
  controls: ControlDef[];
  kind: 'stage';
  /** Its middle, on the floor; how far the floor goes, and how high up something still stands on it (m). */
  at: Vec3;
  r: number;
  high: number;
  /** The floor, and all that is built on it, told from its middle; set `k` is in front (towards -x) after `k` quarters. */
  floor: PartDef;
  sets: PartDef;
  names: readonly string[];
  /** The bell rings so long, then it turns so long; a take lasts so long from one bell to the next (s). */
  bell: number;
  turn: number;
  every: number;
  /** The first bell (s into the match). */
  first: number;
  /** So long after a turn nobody can call the next one yet (s). */
  rest: number;
}

export type StagePhase = 'take' | 'bell' | 'turn';
export interface StageAt {
  phase: StagePhase;
  /** Seconds in it, and left of it. */
  since: number;
  left: number;
  /** How many turns are behind it, and which set stands in front (while it turns: which one did). */
  n: number;
  set: number;
  /** How far it is turned, 0 ≤ … < 2π, and how fast (rad/s). */
  angle: number;
  speed: number;
}

const Q = Math.PI / 2;
/** From standing to standing, without a jerk at either end. */
const ease = (k: number): number => k * k * k * (k * (6 * k - 15) + 10);
const slope = (k: number): number => 30 * k * k * (1 - k) * (1 - k);
/** The clock the stage goes by: nought at the first bell. */
export const stageClock = (d: StageDef, s: MachineState, now: number): number => now - d.first + s.b;

export function stageAt(d: StageDef, s: MachineState, now: number): StageAt {
  const t = stageClock(d, s, now), k = d.names.length;
  if (t < 0) return { phase: 'take', since: d.first + t, left: -t, n: 0, set: 0, angle: 0, speed: 0 };
  const n = Math.floor(t / d.every), u = t - n * d.every, was = n % k;
  if (u < d.bell) return { phase: 'bell', since: u, left: d.bell - u, n, set: was, angle: was * Q, speed: 0 };
  const v = u - d.bell;
  if (v < d.turn) return { phase: 'turn', since: v, left: d.turn - v, n, set: was, angle: (was + ease(v / d.turn)) * Q, speed: (slope(v / d.turn) * Q) / d.turn };
  const set = (n + 1) % k;
  return { phase: 'take', since: v - d.turn, left: d.every - u, n: n + 1, set, angle: set * Q, speed: 0 };
}

/** Can the next take be called now? Once in each take, and not as soon as the last one has begun. */
export function callable(d: StageDef, s: MachineState, now: number): boolean {
  const a = stageAt(d, s, now);
  return a.phase === 'take' && a.left > 3 && a.since > d.rest && (!s.a || now - s.t > d.every);
}
/** Somebody has called it: the bell rings now. */
export function call(d: StageDef, s: MachineState, now: number): void {
  s.b += stageAt(d, s, now).left;
  s.a++;
  s.t = now;
}
/** A new round: the first set, and the first bell is as far away as it was at the start. */
export function strike(s: MachineState, now: number): void {
  Object.assign(s, { a: 0, b: -now, t: 0 });
}

/** Is this place on it (or over it, as high as anything there goes)? */
export function onStage(d: StageDef, p: Vec3, wide = 0): boolean {
  return Math.hypot(p.x - d.at.x, p.z - d.at.z) < d.r + wide && p.y > d.at.y - 0.4 && p.y < d.at.y + d.high;
}
