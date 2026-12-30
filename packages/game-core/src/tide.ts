/**
 * The sea comes and goes (documentation/maps/SUNFALL.md section 3): high for a while, falling, low, rising. A machine like
 * the others (machines.ts): how high the water stands follows from the clock and one state, so movement, bots, boats and
 * the picture always have the same sea. The level is written into the world's ground (terrain.ts); whoever stands deeper
 * than a chest in it swims.
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Heightfield } from './terrain.js';
import type { Vec3 } from './math.js';

/** Something that lies on the sand at low water and floats at high: a boat, a pontoon. */
export interface FloatDef {
  name: string;
  /** Around its own middle, y = 0 at the waterline when it floats. */
  part: PartDef;
  at: Vec3;
  /** Where its waterline is while it lies on the ground: below this level it no longer floats. */
  rest: number;
}

export interface TideDef {
  kind: 'tide';
  id: string;
  name: string;
  /** The sluice. */
  controls: ControlDef[];
  /** Height of the water (m). */
  low: number;
  high: number;
  /** How long it stands high, falls, stands low and rises (s). */
  secs: { high: number; fall: number; low: number; rise: number };
  /** Into that turn at the start of a match (s; 0: high water begins). */
  start: number;
  /** What the sluice adds to the water as it stands (s). */
  hold: number;
  floats: FloatDef[];
}

export type TidePhase = 'high' | 'falling' | 'low' | 'rising';
const PHASES: readonly TidePhase[] = ['high', 'falling', 'low', 'rising'];
const lengths = (d: TideDef): number[] => [d.secs.high, d.secs.fall, d.secs.low, d.secs.rise];
/** One whole turn (s). */
export const turnOf = (d: TideDef): number => d.secs.high + d.secs.fall + d.secs.low + d.secs.rise;

/**
 * State: `t` when a turn began (high water), `a` 1 while the sluice holds the water that stands now, `h` which half of
 * which turn it was used in last: twice in one tide does nothing. `b` how often it was used.
 * While it holds, the stand is so much longer; afterwards the clock of the tide is put back by that (settle).
 */
export function tideAt(d: TideDef, s: MachineState, now: number): { phase: TidePhase; since: number; left: number; n: number; level: number } {
  const all = turnOf(d), len = lengths(d);
  let u = now - s.t, n = Math.floor(u / all);
  // a held stand belongs to the turn it was held in
  const held = s.a === 1 ? s.h : -1;
  if (held >= 0) {
    const from = Math.floor(held / 2) * all + (held % 2 ? len[0]! + len[1]! : 0), end = from + len[held % 2 ? 2 : 0]!;
    if (u > end) {
      if (u < end + d.hold) {
        const phase = held % 2 ? 'low' : 'high';
        return { phase, since: u - from, left: end + d.hold - u, n: Math.floor(held / 2), level: phase === 'low' ? d.low : d.high };
      }
      u -= d.hold;
      n = Math.floor(u / all);
    }
  }
  let k = u - n * all;
  for (let i = 0; i < 4; i++) {
    const L = len[i]!;
    if (k < L || i === 3) {
      const q = Math.min(1, k / L), e = q * q * (3 - 2 * q), up = d.high - d.low, more = held >= 0 && n * 2 + (i >> 1) === held && !(i & 1) ? d.hold : 0;
      return { phase: PHASES[i]!, since: k, left: L - k + more, n, level: i === 0 ? d.high : i === 1 ? d.high - up * e : i === 2 ? d.low : d.low + up * e };
    }
    k -= L;
  }
  throw new Error('tide');
}

/** The tide now stands (0: high, 1: low), and in which half turn since the start; −1 while it runs. */
export const standOf = (d: TideDef, s: MachineState, now: number): number => {
  const t = tideAt(d, s, now);
  return t.phase === 'high' ? t.n * 2 : t.phase === 'low' ? t.n * 2 + 1 : -1;
};

/** When a hold is over the tide's own clock takes it in, and the sluice may be used again. */
export function settle(d: TideDef, s: MachineState, now: number): void {
  if (s.a !== 1) return;
  const all = turnOf(d), len = lengths(d), end = Math.floor(s.h / 2) * all + (s.h % 2 ? len[0]! + len[1]! + len[2]! : len[0]!);
  if (now - s.t >= end + d.hold) (s.a = 0), (s.t += d.hold);
}

/** Water that has just come to a stand is left so long before the gates may be opened (s). */
const STANDS = 12;
/** Can it be let go: while it stands, held or not. */
export function openable(d: TideDef, s: MachineState, now: number): boolean {
  const t = tideAt(d, s, now);
  return (t.phase === 'high' || t.phase === 'low') && t.since > STANDS && t.left > 2;
}
/** The gates are opened: high water begins to run out now, low water to come in. */
export function letGo(d: TideDef, s: MachineState, now: number): void {
  const t = tideAt(d, s, now), len = lengths(d);
  s.h = t.n * 2 + (t.phase === 'low' ? 1 : 0);
  s.a = 0;
  s.t = now - t.n * turnOf(d) - (t.phase === 'low' ? len[0]! + len[1]! + len[2]! : len[0]!);
}

/** Where a boat is: on the sand, or afloat (it moves a little on the swell). */
export function floatPos(d: TideDef, f: FloatDef, s: MachineState, now: number, out: Vec3): boolean {
  const { level } = tideAt(d, s, now), up = Math.max(0, Math.min(1, (level - f.rest) / 0.25));
  out.x = f.at.x;
  out.z = f.at.z;
  out.y = Math.max(f.rest, level) + 0.035 * up * Math.sin(now * 1.1 + f.at.x);
  return true;
}

/** How deep one wades before it is slow, and swims (m); like movement.ts. */
export const WADES = 0.35, SWIMS = 1.2;

/** Does this one swim: hands in the water, no weapon? On maps with a ground of their own. */
export const swims = (map: { ground?: Heightfield }, world: { terrain: Heightfield | null }, m: { pos: Vec3 }): boolean =>
  !!map.ground && !!world.terrain && m.pos.y < world.terrain.waterAt(m.pos.x, m.pos.z) - SWIMS;
