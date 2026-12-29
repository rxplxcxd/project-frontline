/**
 * What the world is worth: a little experience for whoever works a machine and changes something by it (documentation/LIVING_WORLDS_AUDIT.md
 * section 5). Kept by the match and not by the picture. The same thing pays less every time and then nothing, all of it together has a ceiling:
 * nobody gets on by pulling levers.
 */
import type { Match, PlayerState } from './match.js';

export const DEED = {
  /** Something small that only makes a noise; and how much of that in a match. */
  small: 5, smalls: 15,
  /** A machine whose state has changed: the first, the second and the third time. */
  work: [10, 10, 5] as readonly number[],
  /** The same hand on the same machine again within so long (s): it only takes back what it did. */
  again: 25,
  /** An opponent got into it; and how often in a match. */
  effect: 10, effects: 5,
  /** Everything together in one match. */
  cap: 120,
} as const;

interface Book { xp: number; small: number; effects: number; times: Map<string, { n: number; at: number }> }

export class Deeds {
  private readonly books = new Map<string, Book>();
  constructor(private readonly m: Match) {}

  private book(id: string): Book {
    let b = this.books.get(id);
    if (!b) this.books.set(id, (b = { xp: 0, small: 0, effects: 0, times: new Map() }));
    return b;
  }

  private pay(p: PlayerState, b: Book, xp: number, why: string): number {
    const a = Math.min(xp, DEED.cap - b.xp);
    if (a <= 0) return 0;
    b.xp += a;
    this.m.grantXp(p, a, why, 'world');
    return a;
  }

  /** Has worked a machine. `key`: which, `why`: how it is called. Returns what it brought. */
  worked(id: string, key: string, why: string): number {
    const p = this.m.players.get(id);
    if (!p) return 0;
    const b = this.book(id), t = b.times.get(key), n = t?.n ?? 0, soon = !!t && this.m.time - t.at < DEED.again;
    b.times.set(key, { n: soon ? n : n + 1, at: this.m.time });
    return soon ? 0 : this.pay(p, b, DEED.work[n] ?? 0, why);
  }

  /** Something that only makes a noise or a light: once each. */
  small(id: string, key: string, why: string): number {
    const p = this.m.players.get(id), b = this.book(id);
    if (!p || b.times.has(key) || b.small >= DEED.smalls) return 0;
    b.times.set(key, { n: 1, at: this.m.time });
    b.small += DEED.small;
    return this.pay(p, b, DEED.small, why);
  }

  /** Somebody of the other side got into what `id` has set going. */
  effect(id: string, on: PlayerState, why: string): number {
    const p = this.m.players.get(id), b = this.book(id);
    if (!p || p === on || (this.m.mode.teams && p.team === on.team) || b.effects >= DEED.effects) return 0;
    b.effects++;
    return this.pay(p, b, DEED.effect, why);
  }
}
