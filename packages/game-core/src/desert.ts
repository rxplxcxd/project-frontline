/**
 * The desert and the engine (documentation/maps/PAPER_WINGS.md section 3). A wall of dust comes over the airfield every few minutes,
 * and a jet engine on its stand can be started: it blows whoever stands in its lane away and cuts a clear way through the dust. Where
 * sand lies follows from both. Everything comes from the clock and one state, like the other machines (machines.ts).
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Room3 } from './thermal.js';
import type { Vec3 } from './math.js';

/** Sand that lies in a way, and lies there or not. */
export interface DriftDef {
  part: PartDef;
  /** Around the way it closes, for whoever plans one. */
  at: Vec3;
  w: number;
  axis: 'x' | 'z';
  /** 0 and 1: there by turns, the first at the start. 2: over the hatch, until the engine blows it off. */
  turn: 0 | 1 | 2;
}

export interface FrontDef {
  kind: 'front';
  id: string;
  name: string;
  controls: ControlDef[];
  every: number;
  /** When the first is seen on the horizon (s). */
  first: number;
  /** It is seen, the wind rises, one is in it, it leaves (s). */
  secs: { seen: number; rise: number; inside: number; leave: number };
  /** How far one sees in it (m), outside and under a roof through which sand is blown. */
  sight: { out: number; in: number };
  drifts: DriftDef[];
  /** How far a drift sinks into the ground when it is gone (m). */
  low: number;
}

export interface JetDef {
  kind: 'jet';
  id: string;
  name: string;
  controls: ControlDef[];
  /** Where it blows, from its nozzle at the top of z down to the bottom. */
  lane: Room3;
  /** Lamps and starter, light-off, full thrust, running down, and until it may be started again (s). */
  secs: { warn: number; light: number; thrust: number; down: number; rest: number };
  /** How fast it pushes whoever stands in it (m/s). */
  speed: number;
}
export type DesertDef = FrontDef | JetDef;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number): number => ((v = clamp01(v)), v * v * (3 - 2 * v));

// ---------------------------------------------------------------- the front
export type FrontPhase = 'calm' | 'seen' | 'rise' | 'in' | 'leave';
/** Which front this is or will be, what it does, and how thick the dust is here (0..1). */
export interface FrontAt { phase: FrontPhase; n: number; since: number; left: number; k: number }

/** How long the edge of the dust takes over the field (s). */
const EDGE = 5;

export function frontAt(d: FrontDef, now: number): FrontAt {
  const { seen, rise, inside, leave } = d.secs, all = seen + rise + inside + leave, n = Math.max(0, Math.floor((now - d.first) / d.every)), u = now - d.first - n * d.every;
  if (u < 0) return { phase: 'calm', n, since: 0, left: -u, k: 0 };
  if (u < seen) return { phase: 'seen', n, since: u, left: seen - u, k: 0 };
  if (u < seen + rise) return { phase: 'rise', n, since: u - seen, left: seen + rise - u, k: ease((u - seen - rise + EDGE) / EDGE) };
  if (u < seen + rise + inside) return { phase: 'in', n, since: u - seen - rise, left: seen + rise + inside - u, k: 1 };
  if (u < all) return { phase: 'leave', n, since: u - all + leave, left: all - u, k: 1 - ease((u - all + leave) / leave) };
  return { phase: 'calm', n: n + 1, since: u - all, left: d.every - u, k: 0 };
}

/** When the sand of front `n` is on the move: nobody sees it (s). */
const SHIFT = 9;
const mid = (d: FrontDef, n: number): number => d.first + n * d.every + d.secs.seen + d.secs.rise + d.secs.inside / 2 - SHIFT / 2;

/** How much of a drift lies there (0: gone, 1: whole). */
export function driftAt(d: FrontDef, o: DriftDef, now: number, jet: JetDef | null, s: MachineState | null): number {
  const u = (now - mid(d, 0)) / d.every, n = Math.floor(u), k = n < 0 ? 0 : clamp01((now - mid(d, n)) / SHIFT);
  if (o.turn === 2) {
    if (!jet || !s?.a) return 1;
    // blown off by the thrust, and buried again by the first front after that
    const blown = s.t + jet.secs.warn + jet.secs.light, m = Math.max(0, Math.ceil((blown - mid(d, 0)) / d.every));
    return Math.max(1 - clamp01((now - blown) / 5), clamp01((now - mid(d, m)) / SHIFT));
  }
  // how often they have changed places, and how far they are with it
  const was = n < 0 ? 0 : n, to = n < 0 ? 0 : n + 1, lies = (c: number): number => ((c + o.turn) % 2 ? 0 : 1);
  return lies(was) + (lies(to) - lies(was)) * k;
}

// ---------------------------------------------------------------- the engine
export type JetPhase = 'off' | 'warn' | 'light' | 'thrust' | 'down';
/** State: started `a` times, last at `t`. `k`: how hard it blows (0..1), `run`: how fast it turns. */
export function jetAt(d: JetDef, s: MachineState, now: number): { phase: JetPhase; since: number; left: number; k: number; run: number } {
  const { warn, light, thrust, down } = d.secs, u = s.a ? now - s.t : Infinity;
  if (u < 0 || u >= warn + light + thrust + down) return { phase: 'off', since: u, left: Math.max(0, d.secs.rest - u), k: 0, run: 0 };
  if (u < warn) return { phase: 'warn', since: u, left: warn - u, k: 0, run: 0.35 * ease(u / warn) };
  if (u < warn + light) return { phase: 'light', since: u - warn, left: warn + light - u, k: 0.35 * ease((u - warn - light * 0.4) / (light * 0.6)), run: 0.35 + 0.3 * ease((u - warn) / light) };
  if (u < warn + light + thrust) return { phase: 'thrust', since: u - warn - light, left: warn + light + thrust - u, k: 0.35 + 0.65 * ease((u - warn - light) / 0.8), run: 0.65 + 0.35 * ease((u - warn - light) / 1.2) };
  const v = (u - warn - light - thrust) / down;
  return { phase: 'down', since: v * down, left: (1 - v) * down, k: Math.max(0, 1 - ease(v * 2.6)), run: (1 - v) ** 1.6 };
}
export const jetFree = (d: JetDef, s: MachineState, now: number): boolean => !s.a || now - s.t > d.secs.rest;

/** How hard it blows at this place (0..1): softer at the edges of the lane, and towards its end. */
export function blast(d: JetDef, s: MachineState, p: Vec3, now: number): number {
  const { min, max } = d.lane;
  if (p.z > max.z || p.z < min.z || p.y > max.y || p.y < min.y - 0.6 || p.x < min.x || p.x > max.x) return 0;
  const { k } = jetAt(d, s, now);
  return k && k * clamp01(Math.min(p.x - min.x, max.x - p.x) / 0.5) * clamp01((p.z - min.z) / 4) * (0.82 + (0.18 * (p.z - min.z)) / (max.z - min.z));
}

// ---------------------------------------------------------------- what one sees in it
/** How much of the way from `a` to `b` lies in this box (0..1). */
export function shareIn(q: Room3, a: Vec3, b: Vec3): number {
  let lo = 0, hi = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < q.min[k] || a[k] > q.max[k]) return 0;
      continue;
    }
    const u = (q.min[k] - a[k]) / d, v = (q.max[k] - a[k]) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return Math.max(0, hi - lo);
}
/** Dust as thick as this lets nothing through after `sight` metres: the density of the haze in the picture (1/m), and how far eyes reach. */
export const CLEAR = 90;
export const dustSight = (d: FrontDef, k: number, roof: boolean): number => (k <= 0 ? Infinity : 1 / (k / (roof ? d.sight.in : d.sight.out) + (1 - k) / CLEAR));
/** Of what is this far away as much is left as an eye can just make out. */
export const DUST = 3.4;
