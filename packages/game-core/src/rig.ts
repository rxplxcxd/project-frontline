/**
 * What a drilling platform does by itself and what people can make it do: the flare that hangs over it, the generator
 * its lamps live on, the bridge that can be severed, and the valves that fill a room with mist or steam. Like every
 * machine (machines.ts) all of it follows from a few numbers and the clock.
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Vec3 } from './math.js';

interface Base {
  id: string;
  name: string;
  controls: ControlDef[];
}

/** A rocket goes up every so often, catches, and hangs over the map on its parachute: for that long there is light. */
export interface FlareDef extends Base {
  kind: 'flare';
  /** Where it is launched, and where the wind takes it (m/s). */
  from: Vec3;
  wind: { x: number; z: number };
  first: number;
  every: number;
}

/** The lamps of the whole map hang on it. */
export interface PowerDef extends Base {
  kind: 'power';
  /** To start it again takes so long (s); by itself it comes back after so long. */
  again: number;
  back: number;
}

/** A bridge of two halves that hang on their ends. Severed once, it is gone. */
export interface BridgeDef extends Base {
  kind: 'bridge';
  halves: [PartDef, PartDef];
  /** Horn and bolts for so long before it goes (s). */
  warn: number;
  /** With two people at the keys. */
  both: number;
}

/** Mist or steam, for so long; then it has to fill up again. A slot machine that pays out does the same with noise: whoever hunts the one at it comes looking. */
export interface VentDef extends Base {
  kind: 'vent';
  what: 'mist' | 'steam' | 'jackpot';
  at: Vec3[];
  lasts: number;
  rest: number;
}

export type RigDef = FlareDef | PowerDef | BridgeDef | VentDef;

// ---------------------------------------------------------------- flare
/** `first` of a flare in a weather that needs none. */
export const NEVER = 1e9;
/** Tones before it (s), the climb, how it burns, and when it is out. */
export const FLARE_AT = { warn: 8, lit: 4.5, low: 24, out: 38, end: 42 } as const;
const HIGH = 150;

/** Not to the second: people would count along. */
const jitter = (n: number): number => Math.sin(n * 91.7 + 4.1) * 10;

/** Seconds since the launch of the flare that is in the air or announced (from −8), or null. State: `a` 1 when one was sent up by hand at `t`. */
export function flareAt(d: FlareDef, s: MachineState, now: number): number | null {
  if (s.a) {
    const since = now - s.t;
    if (since >= 0 && since < FLARE_AT.end) return since;
    // two pause after it
    if (since >= 0 && since < d.every * 2) return null;
  }
  const n = Math.round((now - d.first) / d.every);
  for (const k of [n - 1, n, n + 1]) {
    if (k < 0) continue;
    const since = now - d.first - k * d.every - jitter(k);
    if (since >= -FLARE_AT.warn && since < FLARE_AT.end) return s.a && now - since < s.t + d.every * 2 && now - since > s.t - FLARE_AT.end ? null : since;
  }
  return null;
}

/** Where it is, so long after the launch. */
export function flarePos(d: FlareDef, since: number, out: Vec3): Vec3 {
  const up = Math.min(1, Math.max(0, since) / FLARE_AT.lit), hang = Math.max(0, since - FLARE_AT.lit), k = 1 - (1 - up) ** 2.2;
  // (it goes up into the wind a little and comes back over the platform)
  out.x = d.from.x + d.wind.x * (hang - 2 * k);
  out.z = d.from.z + d.wind.z * (hang - 2 * k);
  out.y = d.from.y + HIGH * k - hang * 2.7;
  return out;
}

/** How bright it is (1: in full light) and how far from red to orange. */
export function flareLight(since: number | null): { k: number; warm: number } {
  if (since === null || since < 0 || since >= FLARE_AT.out) return { k: 0, warm: 0 };
  const { lit, low, out } = FLARE_AT;
  if (since < lit) return { k: 0.05 * (since / lit), warm: 1 };
  const f = 1 + 0.07 * Math.sin(since * 31) * Math.sin(since * 12.7) + 0.05 * Math.sin(since * 7.1);
  if (since < lit + 0.5) return { k: 1.5 - (since - lit), warm: 1 - (since - lit) * 2 };
  if (since < low) return { k: f, warm: 0 };
  const g = (since - low) / (out - low);
  return { k: f * (1 - 0.72 * g) * Math.min(1, (out - since) / 0.7), warm: g };
}

// ---------------------------------------------------------------- bridge
/** So far it sinks before it goes (m), and so long the fall takes to be over (s). */
export const SAG = 0.4;

/** What the bridge is doing: how far through the warning (0 to 1), or how long gone (s). */
export function bridgeAt(d: BridgeDef, s: MachineState, now: number): { sag: number; gone: number } {
  if (!s.a) return { sag: 0, gone: -1 };
  const t = now - s.t;
  return { sag: SAG * Math.min(1, Math.max(0, t / d.warn)) ** 2, gone: t - d.warn };
}
