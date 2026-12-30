/**
 * A train that stops, opens its doors and takes people along: Last Train's own (documentation/maps/LAST_TRAIN.md).
 *
 * It always runs the same way, along +x. Every stop lies on a level of its own, and from each a straight tunnel leads on. Far down
 * in the dark the whole train, with everybody and everything on it, is put from the tunnel behind one stop into the one before the
 * next: both look the same from inside, so nobody notices, and no curve has to be worked out. Where it is follows from the clock and
 * from how often it was held back.
 */
import type { Vec3 } from './math.js';
import type { ControlDef, MachineState, PartDef } from './machines.js';

export interface MetroDef {
  id: string;
  name: string;
  /** The signal room: whoever holds the first one keeps the train at the platform. */
  controls: ControlDef[];
  kind: 'metro';
  /** The coaches, one thing through and through; and the leaves of its doors, all that go one way together (`dir` along x). */
  body: PartDef;
  leaves: { part: PartDef; dir: 1 | -1 }[];
  /** The middles of its doors, from its own middle (m along x). */
  doors: readonly number[];
  /** How far a leaf slides (m). */
  slide: number;
  /** Half its length and half its width, and the height of its floor over the rails' bed. */
  half: number;
  wide: number;
  floor: number;
  /** The middle of the train, on the floor inside, when it stands there. */
  stops: { name: string; at: Vec3 }[];
  /** How far behind a stop it is put into the other tunnel, which is as far before the next (m). */
  reach: number;
  /** It stands so long with its doors open, closes them, and is on its way to the next (s); starting and braking take so long of that. */
  open: number;
  close: number;
  ride: number;
  start: number;
  brake: number;
  /** When it reaches the first stop (s). */
  first: number;
  /** How long it is held back, and how long after that nobody can do it again (s). */
  hold: number;
  rest: number;
}

export type MetroPhase = 'open' | 'closing' | 'ride';
/** Doors take so long to open and to shut once the tones are over (s). */
export const LEAF = 1.1;

/** What a hold has cost by now: it does not stop between two pictures. */
function lost(d: MetroDef, since: number): number {
  const r = 1;
  if (since <= 0) return 0;
  if (since < r) return (since * since) / (2 * r);
  if (since < d.hold) return since - r / 2;
  const u = since - d.hold;
  return u < r ? d.hold - r / 2 + u - (u * u) / (2 * r) : d.hold;
}

/** One stop and the way to the next (s). */
export const halfRound = (d: MetroDef): number => d.open + d.close + d.ride;

/** The clock the train goes by. */
const clockOf = (d: MetroDef, s: MachineState, now: number): number => now - d.first - s.b - (s.a ? lost(d, now - s.t) : 0);

/** How far it is from the stop it left, `u` seconds after it started; the whole way is twice `reach`. */
function gone(d: MetroDef, u: number): number {
  const v = (2 * d.reach) / (d.ride - (d.start + d.brake) / 2);
  // speed grows and falls along a smooth curve: nobody is jerked
  const ramp = (k: number) => k * k * k * (1 - k / 2);
  if (u <= 0) return 0;
  if (u < d.start) return v * d.start * ramp(u / d.start);
  const left = d.ride - u;
  if (left <= 0) return 2 * d.reach;
  if (left < d.brake) return 2 * d.reach - v * d.brake * ramp(left / d.brake);
  return v * (u - d.start / 2);
}

export interface MetroAt {
  /** Counted from the first stop: how many it has reached, and which it is at or left last. */
  n: number;
  stop: number;
  next: number;
  phase: MetroPhase;
  /** Seconds in this phase, and left of it. */
  since: number;
  left: number;
  /** How wide the doors stand open, 0..1. */
  doors: number;
  /** Is it past the place where it changes tunnels? */
  over: boolean;
}

export function metroAt(d: MetroDef, s: MachineState, now: number): MetroAt {
  const all = halfRound(d), t = clockOf(d, s, now), n = Math.floor(t / all), u = t - n * all, k = d.stops.length, stop = ((n % k) + k) % k, next = (stop + 1) % k;
  const base = { n, stop, next };
  if (u < d.open) return { ...base, phase: 'open', since: u, left: d.open - u, doors: Math.min(1, u / LEAF), over: false };
  // three tones first, then the leaves
  if (u < d.open + d.close) return { ...base, phase: 'closing', since: u - d.open, left: all - d.ride - u, doors: Math.min(1, Math.max(0, (d.open + d.close - u) / LEAF)), over: false };
  const w = u - d.open - d.close;
  return { ...base, phase: 'ride', since: w, left: d.ride - w, doors: 0, over: gone(d, w) >= d.reach };
}

/** Where the train is, or its leaf `k` (counted from 1). */
export function metroPos(d: MetroDef, s: MachineState, k: number, now: number, out: Vec3): Vec3 {
  const m = metroAt(d, s, now), at = d.stops[m.over ? m.next : m.stop]!.at;
  const x = m.phase === 'ride' ? gone(d, m.since) - (m.over ? 2 * d.reach : 0) : 0;
  out.x = at.x + x + (k ? d.leaves[k - 1]!.dir * d.slide * m.doors : 0);
  out.y = at.y;
  out.z = at.z;
  return out;
}

/** Seconds until it stands at this stop with its doors open; 0 while it does. */
export function metroDue(d: MetroDef, s: MachineState, stop: number, now: number): number {
  const m = metroAt(d, s, now);
  if (m.phase === 'open' && m.stop === stop) return 0;
  const to = (((stop - m.stop) % d.stops.length) + d.stops.length) % d.stops.length || d.stops.length;
  const rest = m.phase === 'open' ? m.left + d.close + d.ride : m.phase === 'closing' ? m.left + d.ride : m.left;
  return rest + (to - 1) * halfRound(d);
}

/** How fast it runs now (m/s). */
export function metroSpeed(d: MetroDef, s: MachineState, now: number): number {
  const m = metroAt(d, s, now), e = 1 / 60;
  return m.phase === 'ride' ? (gone(d, m.since) - gone(d, m.since - e)) / e : 0;
}

/** What was put over from one tunnel into the other between two moments, or null. */
export function metroLeap(d: MetroDef, s: MachineState, was: number, now: number): Vec3 | null {
  const a = metroAt(d, s, was), b = metroAt(d, s, now), side = (m: MetroAt) => m.n + (m.over ? 1 : 0);
  if (side(a) === side(b)) return null;
  const p = d.stops[a.over ? a.next : a.stop]!.at, q = d.stops[b.over ? b.next : b.stop]!.at, k = side(b) - side(a);
  return { x: q.x - p.x - 2 * d.reach * k, y: q.y - p.y, z: q.z - p.z };
}

/** Can it be held back now: while it stands there with its doors open, and not twice in a row. */
export function holdable(d: MetroDef, s: MachineState, now: number): boolean {
  const m = metroAt(d, s, now);
  return m.phase === 'open' && m.since > LEAF && m.left > 1.2 && (!s.a || now - s.t > d.hold + d.rest);
}

/** Somebody has pulled the signal to red. */
export function hold(d: MetroDef, s: MachineState, now: number): void {
  if (s.a) s.b += d.hold;
  s.a++;
  s.t = now;
}

/** Whoever wants to get on has at least so long (s). */
const BOARD = 4.5;

/** Can it be sent off: while it stands there with its doors open, once people have had time to get on, held back or not. */
export function sendable(d: MetroDef, s: MachineState, now: number): boolean {
  const m = metroAt(d, s, now), held = s.a && now - s.t < d.hold ? lost(d, now - s.t) : 0;
  return m.phase === 'open' && m.since + held > BOARD && m.left > 1.2;
}

/** Somebody has given it leave to go: the rest of its stop falls away, the tones begin at once. */
export function sendOff(d: MetroDef, s: MachineState, now: number): void {
  // (what a hold has cost so far is spent, the rest of it is not)
  if (s.a) s.b += lost(d, now - s.t);
  s.a = 0;
  s.b -= metroAt(d, s, now).left;
}
