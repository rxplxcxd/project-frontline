import type { Profile } from '@frontline/game-core';
import { replaceProfile, saveProfile } from './store';
import { Sync, type Ask } from './sync';

/** Who is signed in, and keeping their progress. Without an account nothing of this is loaded and nothing leaves the device. */
export type Phase = 'guest' | 'loading' | 'in';
export type Synced = 'never' | 'busy' | 'done' | 'offline' | 'waits' | 'failed';
export interface AccountView {
  phase: Phase;
  email: string;
  checked: boolean;
  synced: Synced;
  at: number;
}

const shelf = () => localStorage;
/** Not every little save goes out at once: so long after the last one (ms), and never more often than this. */
const SOON = 4000, REST = 30_000;

export class Account {
  view: AccountView = { phase: 'guest', email: '', checked: false, synced: 'never', at: 0 };
  onChange: () => void = () => {};
  /** The account was deleted on another device. */
  gone: () => void = () => {};
  private fire: typeof import('./fire') | null = null;
  private coming: Promise<typeof import('./fire')> | null = null;
  private uid = '';
  private sync: Sync | null = null;
  private timer = 0;
  private last = 0;
  private running: Promise<void> | null = null;
  private again = false;

  constructor(private readonly profile: () => Profile, private readonly swapped: (p: Profile) => void, private readonly ask: Ask) {
    // the line is back: whoever is signed in, or was the last time
    addEventListener('online', () => (this.fire ? void this.now() : Sync.link(shelf) && void this.load().catch(() => undefined)));
  }

  /** At the start of the game: only for whoever was signed in here before. */
  resume(): void {
    const l = Sync.link(shelf);
    if (!l) return;
    Object.assign(this.view, { phase: 'loading', at: l.at });
    this.load().catch(() => this.set({ phase: 'guest', synced: 'offline' }));
  }

  /** The service, loaded once. A window for signing in with Google only opens straight from a press, so this has to be there before. */
  load(): Promise<typeof import('./fire')> {
    this.coming ??= import('./fire').then(
      (f) => new Promise((done) => {
        this.fire = f;
        f.watch((w) => {
          this.uid = w?.uid ?? '';
          this.sync = w ? new Sync(f.remote(w.uid), w.uid, shelf, { profile: this.profile, put: (p, whole) => this.put(p, whole) }, this.ask) : null;
          this.set(w ? { phase: 'in', email: w.email, checked: w.checked } : { phase: 'guest', email: '', synced: 'never' });
          if (w) void this.now();
          done(f);
        });
      }),
      (e: unknown) => {
        this.coming = null;
        throw e;
      },
    );
    return this.coming;
  }

  private set(v: Partial<AccountView>): void {
    Object.assign(this.view, v);
    this.onChange();
  }

  private put(p: Profile, whole: boolean): void {
    const now = this.profile();
    if (whole) this.swapped(replaceProfile(now, p));
    else {
      Object.assign(now, p);
      saveProfile(now);
      this.swapped(now);
    }
  }

  /** Something was saved: tell the account, but not at every click in the shop. */
  soon(wait = SOON): void {
    if (!this.sync) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.now(), Math.max(wait, this.last + REST - Date.now()));
  }

  now(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) return (this.again = true), this.running;
    const s = this.sync, uid = this.uid;
    if (!s) return Promise.resolve();
    this.last = Date.now();
    this.set({ synced: 'busy' });
    this.running = s.run().then(
      (ok) => uid === this.uid && this.set({ synced: ok ? 'done' : 'waits', at: ok ? Date.now() : this.view.at }),
      (e: { code?: string }) => {
        if (uid !== this.uid) return;
        if (e.code === 'gone') return void this.leave(false).then(() => this.gone());
        const line = !navigator.onLine || /unavailable|network|deadline/.test(e.code ?? '');
        if (!line) console.warn('[account]', e.code ?? e);
        this.set({ synced: line ? 'offline' : 'failed' });
        // (a line that is there but leads nowhere does not tell when it is better)
        if (line) this.soon();
      },
    ).then(() => {
      this.running = null;
      if (this.again) (this.again = false), this.soon();
    });
    return this.running;
  }

  async enter(mail: string, pass: string): Promise<void> {
    await (await this.load()).enter(mail, pass);
  }
  async register(mail: string, pass: string): Promise<void> {
    await (await this.load()).register(mail, pass);
  }
  /** Straight from a press. */
  google(): Promise<void> {
    return this.fire ? this.fire.google() : Promise.reject(Object.assign(new Error('not loaded'), { code: 'auth/network-request-failed' }));
  }
  async forgot(mail: string): Promise<void> {
    await (await this.load()).forgot(mail);
  }
  /** The progress stays on this device and goes on from there. */
  async leave(save = true): Promise<void> {
    if (save) await this.now();
    await this.fire?.leave();
    Sync.forget(shelf);
  }
  async erase(): Promise<void> {
    await this.running;
    // nothing may be saved again behind its back
    const s = this.sync;
    this.sync = null;
    clearTimeout(this.timer);
    try {
      await this.fire?.erase();
    } catch (e) {
      this.sync = s;
      throw e;
    }
    Sync.forget(shelf);
  }
}

const SAID: Record<string, string> = {
  'auth/invalid-credential': 'E-mail or password is wrong.',
  'auth/wrong-password': 'E-mail or password is wrong.',
  'auth/user-not-found': 'E-mail or password is wrong.',
  'auth/invalid-email': 'This is not an e-mail address.',
  'auth/missing-email': 'Enter your e-mail address first.',
  'auth/missing-password': 'Enter a password.',
  'auth/weak-password': 'The password needs at least 8 characters.',
  'auth/email-already-in-use': 'There is an account with this e-mail already. Sign in instead.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/user-disabled': 'This account was shut.',
  'auth/network-request-failed': 'No connection to the account service. Try again in a moment.',
  'auth/popup-blocked': 'The browser blocked the Google window. Allow windows for this page and try again.',
  'auth/requires-recent-login': 'For this you have to have signed in just now. Sign out, sign in again, then delete.',
  'auth/unauthorized-domain': 'Google sign-in is not switched on for this address yet. E-mail works.',
  'auth/operation-not-allowed': 'This way of signing in is not switched on.',
  'auth/account-exists-with-different-credential': 'There is an account with this e-mail already. Sign in with your password.',
};
/** What went wrong, in words; empty when the player closed the window. */
export function said(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  return /popup-closed|cancelled-popup|user-cancelled/.test(code) ? '' : (SAID[code] ?? 'That did not work. Try again in a moment.');
}
