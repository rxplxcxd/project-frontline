/**
 * Where the progress lies on this device, and how it is kept from getting lost: beside the save there is a copy of how it was at the last visit,
 * and one from before it was replaced (import, reset). A save that cannot be read is put aside, never written over. What does not fit, or may not be
 * written at all (private window), is said, not swallowed.
 */
export type Kept = 'yes' | 'full' | 'off';
export interface Shelf {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export class Vault<T> {
  /** How the last write went. */
  kept: Kept = 'yes';
  /** Read from the copy, because the save itself was damaged. */
  mended = false;
  /** What this page wrote or read last; anything else in its place came from another window. */
  private known: string | null = null;
  private readonly copy: string;
  private readonly before: string;
  private readonly broken: string;

  /** `sound` makes a T of what was read, or null if it is none; `spare` are keys that may go when there is no room. */
  constructor(private readonly shelf: () => Shelf, private readonly key: string, private readonly sound: (raw: unknown) => T | null, private readonly spare: string[] = []) {
    this.copy = `${key}.copy`;
    this.before = `${key}.before`;
    this.broken = `${key}.broken`;
  }

  private get(k: string): string | null {
    try {
      return this.shelf().getItem(k);
    } catch {
      return null;
    }
  }
  private put(k: string, v: string): boolean {
    try {
      this.shelf().setItem(k, v);
      return this.shelf().getItem(k) === v;
    } catch {
      return false;
    }
  }
  private drop(k: string): void {
    try {
      this.shelf().removeItem(k);
    } catch {
      /* then it stays */
    }
  }
  private parse(text: string | null): T | null {
    if (!text) return null;
    try {
      return this.sound(JSON.parse(text));
    } catch {
      return null;
    }
  }

  /** The save; its copy if it is damaged; null if there is neither. */
  open(): T | null {
    const text = this.get(this.key), found = this.parse(text);
    this.known = text;
    if (found) {
      this.put(this.copy, text!);
      return found;
    }
    if (text) this.put(this.broken, text);
    const old = this.parse(this.get(this.copy));
    this.mended = !!text && !!old;
    return old;
  }

  write(v: T): Kept {
    const text = JSON.stringify(v);
    let ok = this.put(this.key, text);
    // no room: first goes what can be spared, the copies last
    for (const k of [...this.spare, this.broken, this.before, this.copy]) {
      if (ok || !this.works()) break;
      this.drop(k);
      ok = this.put(this.key, text);
    }
    if (ok) this.known = text;
    return (this.kept = ok ? 'yes' : this.works() ? 'full' : 'off');
  }
  /** Whether anything at all may be written here. */
  private works(): boolean {
    const k = `${this.key}.try`;
    // (a full store still takes back what was there)
    if (this.get(this.key) !== null) return true;
    const ok = this.put(k, '1');
    this.drop(k);
    return ok;
  }

  /** What another window has saved since this one looked; null: nothing new. */
  news(): T | null {
    const text = this.get(this.key);
    if (text === null || text === this.known) return null;
    const v = this.parse(text);
    if (v) this.known = text;
    return v;
  }

  /** Puts `v` in place of `old`, which can be had back. */
  replace(old: T, v: T): Kept {
    this.put(this.before, JSON.stringify(old));
    return this.write(v);
  }
  /** The one from before the last replacement. */
  former(): T | null {
    return this.parse(this.get(this.before));
  }
}
