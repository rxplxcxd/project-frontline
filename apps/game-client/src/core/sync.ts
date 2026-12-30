import { meet, newProfile, played, readProfile, type Profile } from '@frontline/game-core';
import type { Shelf } from './vault';

/**
 * Keeps the profile on this device and the one of the account the same. Beside the save lies how the account's was when the two last agreed;
 * from there both sides can go on for themselves, without a line for days, and what was earned on each is added up when they meet (meet.ts).
 */
export interface Stored { rev: number; profile: unknown }
export interface Remote {
  read(): Promise<Stored | null>;
  /** Puts `p` in place of revision `rev` (0: there is none yet). `false`: another device was faster. */
  write(rev: number, p: Profile): Promise<boolean>;
  /** Asked when what was there is gone: `false` if the account itself was deleted. */
  alive(): Promise<boolean>;
}
/** Two profiles that never met. `both` is only on offer when no match is in both. */
export type Pick = 'mine' | 'account' | 'both';
export type Ask = (mine: Profile, account: Profile, both: boolean) => Promise<Pick | null>;
export interface Here {
  profile(): Profile;
  /** Takes over another profile; the one of now can be had back. */
  put(p: Profile, swapped: boolean): void;
}

const KEY = 'frontline.cloud.v1';
interface Link { uid: string; rev: number; at: number; base: Profile }

export class Sync {
  constructor(private readonly remote: Remote, private readonly uid: string, private readonly shelf: () => Shelf, private readonly here: Here, private readonly ask: Ask) {}

  static link(shelf: () => Shelf): { uid: string; at: number } | null {
    try {
      const l = JSON.parse(shelf().getItem(KEY) ?? 'null') as Link | null;
      return l?.uid ? l : null;
    } catch {
      return null;
    }
  }
  static forget(shelf: () => Shelf): void {
    try {
      shelf().removeItem(KEY);
    } catch {
      /* nothing is kept here */
    }
  }
  private link(): Link | null {
    const l = Sync.link(this.shelf) as Link | null, base = l && readProfile(l.base);
    return l?.uid === this.uid && base ? { ...l, base } : null;
  }
  private keep(rev: number, base: Profile): void {
    try {
      this.shelf().setItem(KEY, JSON.stringify({ uid: this.uid, rev, at: Date.now(), base } satisfies Link));
    } catch {
      // no room: the next meeting asks once more instead of adding up wrongly
      Sync.forget(this.shelf);
    }
  }

  /** `false`: the player was asked and has not decided. Throws what the line throws. */
  async run(): Promise<boolean> {
    for (let i = 0; i < 5; i++) {
      const got = await this.remote.read(), theirs = got && readProfile(got.profile);
      let rev = got?.rev ?? 0, link = this.link();
      if (got && !theirs) throw new Error('unreadable');
      // deleted on another device: this one must not put it all back
      if (!got && link && !(await this.remote.alive())) throw Object.assign(new Error('gone'), { code: 'gone' });
      if (theirs && !link) {
        const mine = this.here.profile();
        let pick: Pick | null = !played(mine) ? 'account' : !played(theirs) ? 'mine' : null;
        if (!pick) {
          const ids = new Set([...theirs.booked, ...theirs.history.map((x) => x.id ?? x.date)]);
          pick = await this.ask(mine, theirs, ![...mine.booked, ...mine.history.map((x) => x.id ?? x.date)].some((x) => ids.has(x)));
        }
        if (!pick) return false;
        const now = this.here.profile();
        if (pick === 'account') this.here.put(theirs, played(now));
        // (what everybody starts with is not counted twice)
        else if (pick === 'both') this.here.put(meet({ ...newProfile(), name: now.name }, now, theirs), true);
        this.keep(rev, theirs);
        link = this.link();
      } else if (theirs && link && link.rev !== rev) {
        // from here on nothing may come between: a match that ends now is in `profile()` or comes after
        this.here.put(meet(link.base, this.here.profile(), theirs), false);
        this.keep(rev, theirs);
        link = this.link();
      }
      const text = JSON.stringify(this.here.profile());
      if (link && link.rev === rev && got && JSON.stringify(link.base) === text) {
        this.keep(rev, link.base);
        return true;
      }
      if (await this.remote.write(rev, JSON.parse(text) as Profile)) {
        this.keep(++rev, JSON.parse(text) as Profile);
        return true;
      }
    }
    throw new Error('busy');
  }
}
