/**
 * The stash of Salvage on this device: read once, written after every change (rules: game-core/stash.ts). A practice stash: no server knows
 * of it, and it never touches the credits of the profile.
 */
import { abandoned, depart, homecoming, newStash, readStash, riskOf, type Kit, type RaidLog, type Settled, type Stash, type Task } from '@frontline/game-core';
import type { MapDef } from '@frontline/game-core';
import type { LocalSession } from '../game/session';
import { safeGet, safeSet } from './store';

const KEY = 'frontline.salvage.v1';
let own: Stash | null = null;

export function stash(): Stash {
  if (own) return own;
  let raw: unknown = null;
  try {
    raw = JSON.parse(safeGet(KEY) ?? 'null');
  } catch {
    // (what cannot be read is none)
  }
  return (own = readStash(raw) ?? newStash(null, Date.now() & 0xffff));
}
export function saveStash(): void {
  if (own) safeSet(KEY, JSON.stringify(own));
}

/** What the coming raid begins with, without anything being gone yet: the way there can still fail. */
export const packed = (): Kit => depart(structuredClone(stash()), '?');

/** One stands on the shore: from now on what one has on is at risk. */
export function ashore(id: string): Task | null {
  const s = stash(), t = s.offers[s.task] ?? null;
  depart(s, id);
  saveStash();
  return t;
}

/** The reckoning of a raid, once: whoever is not away has lost what they had on. */
export function ashoreNoMore(s: LocalSession): Settled | null {
  const raid = s.match.raid, me = s.players.get(s.localId);
  if (!raid || !me) return null;
  const out = raid.away.has(me.id), d = raid.deeds(me.id), done = homecoming(stash(), s.id, out ? { ...raid.carried(me), did: { safes: d.safes, places: [...d.places], loud: d.loud } } : null, s.map as Pick<MapDef, 'pois'>, Date.now() & 0xffff);
  if (done) saveStash();
  return done;
}

/** The page went while somebody was out there: lost, and said once. */
export function forsaken(): RaidLog | null {
  const l = abandoned(stash());
  if (l) saveStash();
  return l;
}
export const atRisk = (): number => riskOf(stash());
