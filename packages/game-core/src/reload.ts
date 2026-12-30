import { SLIP_SHELL, SLIP_TIME } from './body.js';
import { clamp } from './math.js';
import { applyAttachments, ARMS, WEAPONS, type Loadout, type ReloadBeats, type WeaponDef } from './weapons.js';

/** What a weapon is without while the hands are elsewhere: nothing, its magazine, or a round in the chamber because the bolt is still open. */
export const Lack = { Nothing: 0, Mag: 1, Round: 2 } as const;
export type Lack = (typeof Lack)[keyof typeof Lack];

/** How a reload goes: with a round still in the chamber, from empty, or one more shell into the tube. */
export type ReloadWay = 'half' | 'empty' | 'next';

export interface WeaponState {
  id: string;
  def: WeaponDef;
  loadout: Loadout;
  mag: number;
  reserve: number;
  nextFire: number;
  /** The reload that runs: when it began and when it is done (time of the match). One that goes on after an interruption began in the past. */
  reloadFrom: number;
  reloadEnd: number;
  reloading: boolean;
  way: ReloadWay;
  /** The rounds of this reload are in. */
  loaded: boolean;
  lack: Lack;
  /** This reload goes wrong once: from when the magazine will not go in until it does (0 = it goes in at the first try). */
  slipFrom: number;
  slipTo: number;
  bloom: number;
  shots: number;
  triggerHeld: boolean;
  /** A pull of the trigger that has not become a shot yet, and how long it is remembered once the finger is off again (time of the match; 0 = none). */
  pull: number;
}

/** A weapon with what is fitted to it, loaded and ready. */
export function newWeapon(id: string, loadouts: Record<string, Loadout> = {}): WeaponState {
  const base = ARMS[id] ?? WEAPONS.kv7!, loadout = loadouts[id] ?? {}, def = applyAttachments(base, loadout);
  return {
    id: base.id, def, loadout, mag: def.magSize, reserve: def.reserve, nextFire: 0, reloadFrom: 0, reloadEnd: 0, reloading: false, way: 'half', loaded: false, lack: Lack.Nothing, slipFrom: 0, slipTo: 0,
    bloom: 0, shots: 0, triggerHeld: false, pull: 0,
  };
}

/** As it was handed out: for a new life. */
export function refill(w: WeaponState): void {
  Object.assign(w, { mag: w.def.magSize, reserve: w.def.reserve, reloading: false, lack: Lack.Nothing, slipFrom: 0, slipTo: 0, bloom: 0, nextFire: 0, pull: 0 });
}

/** From the hand on the weapon to the pouch or to the bolt (s): what a reload that goes on needs before it is where it was. */
const REACH = 0.26;

export const beatsOf = (w: Pick<WeaponState, 'def' | 'way'>): ReloadBeats => w.def.beats[w.way] ?? w.def.beats.half;

export function reloadLength(d: WeaponDef, way: ReloadWay): number {
  return way === 'empty' ? d.reloadEmptyTime : way === 'next' ? (d.perShellReload ?? d.reloadTime) : d.reloadTime;
}

/** The hands begin to load at `from`, or go on with what is still to be done. */
export function beginReload(w: WeaponState, from: number, way: ReloadWay = w.mag === 0 || w.lack === Lack.Round ? 'empty' : 'half'): void {
  w.way = way;
  const b = beatsOf(w), len = reloadLength(w.def, way), to = w.lack === Lack.Mag ? b.fetch : w.lack === Lack.Round ? b.bolt : 0;
  w.reloading = true;
  w.loaded = w.lack === Lack.Round;
  w.reloadFrom = from - Math.max(0, to * len - REACH);
  w.reloadEnd = w.reloadFrom + len;
  w.slipFrom = w.slipTo = 0;
}

/**
 * Does what the hands have got to by now. What one sees is what one has: with the old magazine out only the round in the chamber is left (its
 * others are kept), and the new ones count from the moment they are in, whatever interrupts the hands afterwards.
 */
export function workReload(w: WeaponState, now: number): void {
  const t = now + 1e-6, { r } = reloadPhase(w, t), b = beatsOf(w), shells = !!w.def.perShellReload;
  if (!shells && !w.loaded && w.lack === Lack.Nothing && r >= b.out) {
    const left = w.way === 'empty' ? 0 : 1;
    w.reserve += w.mag - left;
    w.mag = left;
    w.lack = Lack.Mag;
  }
  if (!w.loaded && r >= b.seat && t >= w.slipTo) {
    const n = Math.min(shells ? 1 : w.def.magSize - w.mag, w.reserve);
    w.mag += n;
    w.reserve -= n;
    w.loaded = true;
    w.lack = w.way === 'empty' ? Lack.Round : Lack.Nothing;
  }
  if (w.lack === Lack.Round && r >= b.bolt) w.lack = Lack.Nothing;
}

/** The magazine misses its well: it takes a second try, and the reload that much longer. Whoever has the say decides it as the reload begins (`Match.load`). */
export function fumble(w: WeaponState): void {
  if (!w.reloading || w.slipTo || w.loaded) return;
  w.slipFrom = w.reloadFrom + (w.reloadEnd - w.reloadFrom) * beatsOf(w).seat;
  w.slipTo = w.slipFrom + (w.def.perShellReload ? SLIP_SHELL : SLIP_TIME);
  w.reloadEnd += w.slipTo - w.slipFrom;
}

/** How a reload is going: `r` 0..1 without the time a slip takes, and `slip` 0..1 while the magazine will not go in. */
export function reloadPhase(w: WeaponState, now: number): { r: number; slip: number } {
  if (!w.reloading) return { r: 0, slip: 0 };
  const lost = w.slipTo - w.slipFrom, dur = Math.max(0.05, w.reloadEnd - w.reloadFrom - lost), slip = lost > 0 ? clamp((now - w.slipFrom) / lost, 0, 1) : 0;
  return { r: clamp((now - w.reloadFrom - lost * slip) / dur, 0, 1), slip: slip < 1 ? slip : 0 };
}
