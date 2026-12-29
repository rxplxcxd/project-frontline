/**
 * A ship in heavy weather (documentation/maps/BLACKWATER.md section 3): it rolls all the time, every few minutes a wave
 * breaks over the bow and runs aft, and after it the ship leans to one side for a while, with water on the low side of
 * the hold. A machine like trains and cranes (machines.ts): where the wave is and how far the ship leans follows from
 * the clock and one state. The ship's own axes never move: nobody has to aim round it, the sea and the sky lean instead.
 */
import { clamp, type Vec3 } from './math.js';
import type { ControlDef, MachineState } from './machines.js';

export interface StormDef {
  kind: 'storm';
  id: string;
  name: string;
  /** The panel of the ballast pumps. */
  controls: ControlDef[];
  /** When the first wave breaks and how often one comes, and how long before the ship tells of it (s). */
  first: number;
  every: number;
  warn: number;
  /** The wave runs along x from here to there (m, m/s), over whatever is between these heights and this far to the sides. */
  from: number;
  to: number;
  speed: number;
  low: number;
  high: number;
  side: number;
  /** Pushes to the side for so long, this fast at its strongest (s, m/s). */
  push: { secs: number; speed: number };
  /** Leans after it: how far (rad), how long (s), and how much shorter when the pumps run (s). */
  lean: { by: number; secs: number; pumped: number };
  /** What fills with water on the low side: the room, and how deep it stands at its wall (m). */
  hold: { min: Vec3; max: Vec3; deep: number };
  /** Loads that break loose (ids of shuttles): each goes to its other place when the wave gets there. */
  cargo: string[];
  /** No storm, but a tanker passes and its wake rolls the ship: nothing breaks over the bow or loose, and the list is so much of the storm's (0 to 1). */
  wake?: number;
}

/** What this weather makes of it: below so much sea there is no wave that breaks over the bow. */
const ROUGH = 0.6, WAKE = 0.6;
export const inWeather = (d: StormDef, waves: number): StormDef => (waves >= ROUGH ? d : { ...d, wake: WAKE, cargo: [] });

/** The ship is on its side, and upright again, within so many seconds; the lean begins so long after the wave broke. */
const OVER = 4, UP = 6, AFTER = 1.5;
/** The everyday roll, and at its strongest just before a wave (rad), and how long one takes (s). */
const ROLL = 0.026, WORST = 0.07, PERIOD = 9.5;
/** How much slower one is in water to the knees and above it. */
const WADE = 0.42;

const smooth = (k: number): number => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

/** The wave that broke last (−1: none yet) or is on its way, and when it breaks over the bow. */
export function waveAt(d: StormDef, now: number): { n: number; at: number; next: number } {
  const n = Math.floor((now - d.first) / d.every);
  return { n: Math.max(-1, n), at: d.first + n * d.every, next: d.first + (Math.max(-1, n) + 1) * d.every };
}

/** Which side this wave throws it to: +1 or −1 along z. Known to everybody before it comes, however late the line is. */
export const sideOf = (s: MachineState, n: number): 1 | -1 => ((n + (s.h >= n ? s.a : s.b)) & 1 ? -1 : 1);

/** How far it leans because of the water in it: 0 to 1, and to which side. */
export function list(d: StormDef, s: MachineState, now: number): { k: number; side: 1 | -1 } {
  const w = waveAt(d, now), side = sideOf(s, w.n);
  if (w.n < 0) return { k: 0, side };
  const t = now - w.at - AFTER;
  // (the pumps take their time off the end, but it never comes up in a jerk)
  const end = s.h === w.n ? Math.max(s.t - w.at - AFTER, d.lean.secs - d.lean.pumped) : d.lean.secs;
  return { k: (d.wake ?? 1) * smooth(t / OVER) * (1 - smooth((t - end) / UP)), side };
}

/** How the ship leans now (rad about its length, + towards +z): what sea and sky show. `sea`: how rough this weather is. */
export function lean(d: StormDef, s: MachineState, now: number, sea = 1): number {
  const w = waveAt(d, now), left = w.next - now, l = list(d, s, now);
  const rough = ROLL + (WORST - ROLL) * smooth((d.warn * 1.6 - left) / d.warn) + (WORST - ROLL) * (w.n >= 0 ? 1 - smooth((now - w.at - 2) / 6) : 0);
  return Math.sin((now / PERIOD) * Math.PI * 2) * rough * sea * (1 - 0.6 * l.k) + l.side * l.k * d.lean.by;
}

/** Where the wave is (x), or null when none runs. */
export function front(d: StormDef, now: number): number | null {
  const w = waveAt(d, now), x = d.from + Math.sign(d.to - d.from) * (now - w.at) * d.speed;
  return d.wake || w.n < 0 || (now - w.at) * d.speed > Math.abs(d.to - d.from) ? null : x;
}

/** How strongly the wave pulls at this place now: 0 to 1. */
export function pull(d: StormDef, p: Vec3, now: number): number {
  const w = waveAt(d, now), run = Math.abs(p.x - d.from);
  if (d.wake || w.n < 0 || p.y < d.low || p.y > d.high || Math.abs(p.z) > d.side || (p.x - d.from) * Math.sign(d.to - d.from) < 0 || run > Math.abs(d.to - d.from)) return 0;
  const t = (now - w.at - run / d.speed) / d.push.secs;
  return t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI) * (1 - 0.35 * (run / Math.abs(d.to - d.from)));
}

/** How deep the water stands at this place in the hold (m; the ship leans, the water lies level). */
export function depth(d: StormDef, s: MachineState, x: number, z: number, now: number): number {
  const { min, max, deep } = d.hold;
  if (x < min.x || x > max.x || z < min.z || z > max.z) return 0;
  const l = list(d, s, now);
  if (l.k <= 0) return 0;
  const wall = l.side > 0 ? max.z - z : z - min.z;
  return Math.max(0, deep * l.k - wall * Math.tan(d.lean.by * l.k));
}

/** How much of one's speed is left, standing here. */
export function wading(d: StormDef, s: MachineState, p: Vec3, now: number): number {
  if (p.y < d.hold.min.y - 0.5 || p.y > d.hold.max.y) return 1;
  const w = depth(d, s, p.x, p.z, now) - (p.y - d.hold.min.y);
  return w <= 0.03 ? 1 : 1 - WADE * smooth(w / 0.55);
}
