/**
 * A house that closes its doors: open, suspicion (shutters half down, staff doors open), lockdown (shutters down, the
 * vault open), all clear (they rise one after the other), and again. Like every machine (machines.ts) all of it follows
 * from a few numbers and the clock, so shutters stand the same for everybody and nothing of their way goes over the line.
 */
import type { ControlDef, MachineState, PartDef } from './machines.js';
import type { Vec3 } from './math.js';

export interface DoorDef {
  name: string;
  /** A shutter comes down in a lockdown, a sliding door opens then. */
  kind: 'shutter' | 'slide';
  /** Its boxes where it is shut. */
  part: PartDef;
  /** The middle of the opening on the floor, which way the wall runs, and how wide and high it is (m). */
  at: Vec3;
  axis: 'x' | 'z';
  w: number;
  h: number;
  /** Sliding: so far along the wall (m). It opens with the suspicion, or only with the lockdown. */
  by?: number;
  from?: 'suspicion' | 'lockdown';
  /** A round door that rolls aside. */
  round?: boolean;
  /** Shutters: the first, the second … to rise again. */
  order: number;
}

/** A camera that watches a room; what it sees is on a screen in the security office for as long as its lens is whole. */
export interface EyeDef {
  name: string;
  /** Its lens, and what it looks at. */
  at: Vec3;
  to: Vec3;
  /** The box of the lens among those of the map: shot out, the screen is dead. */
  lens: number;
}

/** Tangent of half of what a camera sees, across and up; how far one makes anybody out (m); how near the screens one has to stand. */
export const EYE = { wide: 0.95, high: 0.4275, far: 34, near: 5.6 } as const;

export interface HouseDef {
  kind: 'house';
  id: string;
  name: string;
  controls: ControlDef[];
  /** How long each state lasts (s), and how long the desk is dead after somebody used it. */
  open: number;
  suspect: number;
  lock: number;
  clear: number;
  rest: number;
  doors: DoorDef[];
  /** The cameras, and the middle of the wall of screens with the way it looks. */
  eyes?: EyeDef[];
  screens?: { at: Vec3; yaw: number };
}

/** Whether somebody at `p` (feet), looking along `yaw`, has the screens before them. */
export function atScreens(d: HouseDef, p: Vec3, yaw: number): boolean {
  const s = d.screens;
  if (!s) return false;
  const x = p.x - s.at.x, z = p.z - s.at.z, l = Math.hypot(x, z);
  // before the wall, on its floor, and not with the back to it
  return l < EYE.near && Math.abs(p.y + 1 - s.at.y) < 1.6 && x * Math.sin(s.yaw) + z * Math.cos(s.yaw) > 0.2 && -(x * Math.sin(yaw) + z * Math.cos(yaw)) > l * 0.2;
}

/** Whether `q` stands in the picture of a camera; what is in between is for the caller to ask. */
export function inPicture(e: EyeDef, q: Vec3): boolean {
  const fx = e.to.x - e.at.x, fy = e.to.y - e.at.y, fz = e.to.z - e.at.z, fl = Math.hypot(fx, fy, fz), flat = Math.hypot(fx, fz);
  const x = q.x - e.at.x, y = q.y - e.at.y, z = q.z - e.at.z;
  const deep = (x * fx + y * fy + z * fz) / fl;
  if (deep < 0.3 || deep > EYE.far) return false;
  const side = (x * fz - z * fx) / flat, up = (y - (fy / fl) * deep) * (fl / flat);
  return Math.abs(side) < deep * EYE.wide * 1.05 && Math.abs(up) < deep * EYE.high * 1.1;
}

export type HousePhase = 'open' | 'suspicion' | 'lockdown' | 'clear';

/** Room under a shutter that is half down: enough to duck or slide through, not to walk (m). */
export const GAP = 1.42;
/** Seconds: to half way, the fall, rising, from one to the next, and a sliding door. */
const LOWER = 4, FALL = 1.5, RISE = 4.5, NEXT = 3.2, SLIDE = 2.4, BACK = 2.6;
/** `t` of a house that stays open until somebody sets it off. */
export const QUIET = 1e9;

/**
 * State: `t` when the house last stood open from the start (the phases follow from it), `a` 1 when the lockdown of this
 * round of phases came without a suspicion, `b` how often the desk was used, `h` when it was used last.
 */
export function phaseAt(d: HouseDef, s: MachineState, now: number): { phase: HousePhase; since: number; left: number } {
  const u = now - s.t, all = d.open + d.suspect + d.lock + d.clear;
  if (u < 0) return { phase: 'open', since: d.open, left: Infinity };
  let k = u % all;
  for (const [phase, secs] of [['open', d.open], ['suspicion', d.suspect], ['lockdown', d.lock], ['clear', d.clear]] as const) {
    if (k < secs) return { phase, since: k, left: secs - k };
    k -= secs;
  }
  return { phase: 'open', since: 0, left: d.open };
}

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** Room under a shutter (m), or how far open a sliding door is (0..1). */
export function doorAt(d: HouseDef, door: DoorDef, s: MachineState, now: number): number {
  const { phase, since, left } = phaseAt(d, s, now), sudden = s.a === 1 && now - s.t < d.open + d.suspect + d.lock + d.clear;
  if (door.kind === 'shutter') {
    if (phase === 'open') return door.h;
    if (phase === 'suspicion') return door.h - (door.h - GAP) * ease(since / LOWER);
    // (it falls faster and faster, and the last hand's breadth slowly)
    if (phase === 'lockdown') return (sudden ? door.h : GAP) * (1 - Math.min(1, since / FALL) ** 1.6);
    return door.h * ease((since - door.order * NEXT) / RISE);
  }
  const early = door.from === 'suspicion' && !sudden;
  if (phase === 'open') return 0;
  if (phase === 'suspicion') return early ? ease(since / SLIDE) : 0;
  if (phase === 'lockdown') return early ? 1 : ease(since / SLIDE);
  return ease(left / BACK);
}

/** Where the part is; false while it is out of the way altogether. */
export function doorPos(d: HouseDef, door: DoorDef, s: MachineState, now: number, out: Vec3): boolean {
  const k = doorAt(d, door, s, now);
  out.x = out.y = out.z = 0;
  if (door.kind === 'slide') out[door.axis] = (door.by ?? -door.w) * k;
  else out.y = k;
  return door.kind === 'slide' || k < door.h - 0.01;
}

/** Can one walk through (2), only duck (1), or not at all (0)? A door that is about to shut counts as shut. */
export function passable(d: HouseDef, door: DoorDef, s: MachineState, now: number): 0 | 1 | 2 {
  const { phase, since, left } = phaseAt(d, s, now), k = doorAt(d, door, s, now);
  if (door.kind === 'slide') return k > 0.9 && !(phase === 'clear' && left < BACK + 2) ? 2 : 0;
  if (phase === 'suspicion' && left < 1.2) return 0;
  if (phase === 'lockdown' || (phase === 'clear' && k < 1.9)) return 0;
  return phase === 'suspicion' && since > LOWER * 0.4 ? 1 : 2;
}
