/**
 * The façade that lives: Skyhook's own (documentation/maps/SKYHOOK.md section 3). Lifts on masts and gondolas on ropes go round by a
 * plan of their own outside the buildings, wait at marked places and can be called or sent on; gusts come across the open floors, push
 * whoever stands up straight near an edge and set the gondolas swinging.
 *
 * Where a platform is follows from the clock and from how much waiting was cut short so far. How it swings follows from the clock
 * alone: the same for everybody, at any number of pictures a second.
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Vec3 } from './math.js';
import type { Room3 } from './thermal.js';

export interface PlatformStop {
  name: string;
  at: Vec3;
  /** Waits here so long (s). */
  hold: number;
  /** Where one gets on and off: firm ground right before it. */
  gate: Vec3;
}
export interface PlatformGate {
  /** The first of its stops that it belongs to. */
  stop: number;
  at: Vec3;
  part: PartDef;
  /** Which way it is thin: whoever stands in it when it comes down is pushed out that way. */
  thin: 'x' | 'z';
}
export interface PlatformDef {
  kind: 'platform';
  id: string;
  name: string;
  what: 'mast' | 'gondola';
  part: PartDef;
  /** One before every place it stands at: goes up while it is there, and is down whenever nothing but air is behind it. */
  gates: PlatformGate[];
  /** Its round in order; from the last it goes back to the first. */
  stops: PlatformStop[];
  /** Metres a second on its way. */
  speed: number;
  /** So far into its round when the match begins (s). */
  first: number;
  /** One control for every stop, in the same order: calls it, or sends it on while it stands there. */
  controls: ControlDef[];
  /** Hangs on ropes: swings along this axis by so much (m) after a gust. */
  swing?: { axis: 'x' | 'z'; by: number };
  /** So long nobody stops on the way after a call (s): not used up by calling again and again. */
  rest: number;
}

export interface GustDef {
  kind: 'gust';
  id: string;
  name: string;
  controls: ControlDef[];
  every: number;
  first: number;
  /** Told so long before, blows so long (s). */
  warn: number;
  lasts: number;
  /** How fast it pushes somebody who stands up straight (m/s). */
  speed: number;
  /** Where it goes, one gust after the other. */
  dirs: readonly (readonly [number, number])[];
  /** Where it is felt. */
  open: Room3[];
}
export type FacadeDef = PlatformDef | GustDef;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (k: number): number => k * k * (3 - 2 * k);

// ---------------------------------------------------------------- platforms
/** Seconds from stop `k` to the next. */
export function legTime(d: PlatformDef, k: number): number {
  const a = d.stops[k]!.at, b = d.stops[(k + 1) % d.stops.length]!.at;
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / d.speed + 1;
}
const rounds = new WeakMap<PlatformDef, number>();
export function roundTime(d: PlatformDef): number {
  let t = rounds.get(d);
  if (t === undefined) rounds.set(d, (t = d.stops.reduce((s, q, k) => s + q.hold + legTime(d, k), 0)));
  return t;
}

export interface PlatformAt {
  phase: 'hold' | 'ride';
  /** The stop it stands at, or comes from. */
  stop: number;
  next: number;
  since: number;
  left: number;
  /** How many stops are behind it since the match began. */
  n: number;
}
/** State: `b` seconds of waiting cut short; `h`: the stop it was called to, or -1; `a` called or sent so often, last at `t`. */
export function platformAt(d: PlatformDef, s: MachineState, now: number): PlatformAt {
  const all = roundTime(d), t = Math.max(0, now + d.first + s.b), turns = Math.floor(t / all);
  let u = t - turns * all;
  const len = d.stops.length;
  for (let k = 0; k < len; k++) {
    const { hold } = d.stops[k]!, leg = legTime(d, k), next = (k + 1) % len, n = turns * len + k;
    if (u < hold) return { phase: 'hold', stop: k, next, since: u, left: hold - u, n };
    u -= hold;
    if (u < leg) return { phase: 'ride', stop: k, next, since: u, left: leg - u, n };
    u -= leg;
  }
  return { phase: 'hold', stop: 0, next: 1 % len, since: 0, left: d.stops[0]!.hold, n: (turns + 1) * len };
}

export function platformPos(d: PlatformDef, s: MachineState, now: number, gust: GustDef | null, out: Vec3): Vec3 {
  const p = platformAt(d, s, now), a = d.stops[p.stop]!.at, b = d.stops[p.next]!.at, k = p.phase === 'hold' ? 0 : ease(p.since / (p.since + p.left));
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  out.z = a.z + (b.z - a.z) * k;
  if (d.swing && gust) out[d.swing.axis] += d.swing.by * swayAt(gust, d.swing.axis, now);
  return out;
}

/** How far the gates go up (m), and how long that takes (s). */
export const GATE = { rise: 2.25, secs: 0.7 } as const;
export function gateUp(d: PlatformDef, s: MachineState, g: PlatformGate, now: number): number {
  const p = platformAt(d, s, now);
  return p.phase === 'hold' && same(d, g.stop).includes(p.stop) ? ease(clamp01(Math.min(p.since, p.left) / GATE.secs)) : 0;
}

/** Seconds until it stands at this stop. */
export function platformDue(d: PlatformDef, s: MachineState, stop: number, now: number): number {
  const p = platformAt(d, s, now);
  if (p.phase === 'hold' && p.stop === stop) return 0;
  const calls = s.h === stop;
  let t = p.left, k = p.next;
  if (p.phase === 'hold') t = (calls ? 0 : p.left) + legTime(d, p.stop);
  for (; k !== stop; k = (k + 1) % d.stops.length) t += (calls ? 0 : d.stops[k]!.hold) + legTime(d, k);
  return t;
}

/** Every stop at the place of stop `c`: a lift passes the same floor on its way up and on its way down. */
const same = (d: PlatformDef, c: number): number[] => d.stops.flatMap((q, k) => (Math.hypot(q.at.x - d.stops[c]!.at.x, q.at.y - d.stops[c]!.at.y, q.at.z - d.stops[c]!.at.z) < 0.01 ? [k] : []));

/** Can the control at stop `c` do anything now: send it on, or call it? */
export function platformFree(d: PlatformDef, s: MachineState, c: number, now: number): 'send' | 'call' | null {
  const p = platformAt(d, s, now), here = same(d, c);
  if (p.phase === 'hold' && here.includes(p.stop)) return p.left > 1 ? 'send' : null;
  return s.h < 0 && (!s.a || now - s.t > d.rest) && Math.min(...here.map((k) => platformDue(d, s, k, now))) > 3 ? 'call' : null;
}
export function platformUse(d: PlatformDef, s: MachineState, c: number, now: number): 'send' | 'call' | null {
  const does = platformFree(d, s, c, now);
  if (!does) return null;
  // (it leaves in a moment, so that whoever pressed the button gets aboard)
  if (does === 'send') s.b += Math.max(0, platformAt(d, s, now).left - 0.8);
  // on whichever of its two ways past this place it comes first
  else s.h = same(d, c).reduce((x, y) => (platformDue(d, s, y, now) < platformDue(d, s, x, now) ? y : x));
  s.a++;
  s.t = now;
  return does;
}
/** Once a step: whoever called it waits for nobody else on the way. */
export function platformStep(d: PlatformDef, s: MachineState, now: number): void {
  if (s.h < 0) return;
  const p = platformAt(d, s, now);
  if (p.phase !== 'hold') return;
  if (p.stop === s.h) s.h = -1;
  // (time for one breath: whoever wants to get off there can)
  else if (p.since > 1.4 && p.left > 0) s.b += p.left;
}

// ---------------------------------------------------------------- wind
export type GustPhase = 'calm' | 'warn' | 'blow';
export interface GustAt { phase: GustPhase; n: number; since: number; left: number; k: number; dir: readonly [number, number] }
export function gustAt(d: GustDef, now: number): GustAt {
  const n = Math.max(0, Math.floor((now - d.first) / d.every)), u = now - d.first - n * d.every, dir = d.dirs[n % d.dirs.length]!;
  if (u < 0) return { phase: 'calm', n, since: 0, left: -u, k: 0, dir };
  if (u < d.warn) return { phase: 'warn', n, since: u, left: d.warn - u, k: 0, dir };
  const v = u - d.warn;
  if (v < d.lasts) return { phase: 'blow', n, since: v, left: d.lasts - v, k: ease(clamp01(v / 0.8)) * ease(clamp01((d.lasts - v) / 1.1)), dir };
  return { phase: 'calm', n: n + 1, since: v - d.lasts, left: d.every - u, k: 0, dir: d.dirs[(n + 1) % d.dirs.length]! };
}
export function inGust(d: GustDef, p: Vec3): boolean {
  return d.open.some((q) => p.x > q.min.x && p.x < q.max.x && p.y > q.min.y && p.y < q.max.y && p.z > q.min.z && p.z < q.max.z);
}

/** How long it swings on after a gust until nobody notices any more (s), and how long one swing takes. */
const SETTLES = 14, SWING = 4.3;
/** How far what hangs on ropes has swung along an axis (−1..1): pushed out by the gust, then back and forth, less each time. */
export function swayAt(d: GustDef, axis: 'x' | 'z', now: number): number {
  const u = now - d.first, n = Math.floor(u / d.every);
  if (u < 0) return 0;
  const v = u - n * d.every - d.warn, dir = d.dirs[n % d.dirs.length]!, to = axis === 'x' ? dir[0] : dir[1];
  if (v < 0 || v > d.lasts + SETTLES || !to) return 0;
  const w = (2 * Math.PI) / SWING;
  // leaning into the wind with a tremble, then let go from there: position and speed go on without a jerk
  const held = (t: number): number => ease(clamp01(t / 2.2)) * 0.82 + 0.18 * Math.sin(w * t) * ease(clamp01(t / 2.2));
  if (v < d.lasts) return to * held(v);
  const e = 1e-3, x0 = held(d.lasts), v0 = (held(d.lasts) - held(d.lasts - e)) / e, t = v - d.lasts, damp = 0.26, fade = ease(clamp01((SETTLES - t) / 3));
  return to * Math.exp(-damp * t) * (x0 * Math.cos(w * t) + ((v0 + damp * x0) / w) * Math.sin(w * t)) * fade;
}
