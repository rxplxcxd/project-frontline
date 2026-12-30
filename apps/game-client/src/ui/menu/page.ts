import type { Account } from '../../core/account';
import type { Profile } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import type { Settings } from '../../core/store';
import type { StationId } from '../../engine/hall/hall';
import type { Stage } from '../../engine/stage';
import type { HallScene } from '../../game/hall/scene';
import { h } from '../dom';
import { edge } from '../results/rewards';

/** wide: a desktop or tablet; low: a phone held sideways; tall: anything held upright. */
export type Fit = 'wide' | 'low' | 'tall';

/** What a page may use of the menu around it. */
export interface Shell {
  readonly root: HTMLElement;
  readonly stage: Stage;
  readonly hall: HallScene;
  readonly settings: Settings;
  readonly profile: Profile;
  readonly fit: Fit;
  /** Signing in, and keeping the progress with an account. */
  readonly account?: Account;
  go(to: StationId): void;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
  /** The profile has changed: writes it down and shows it at the top. */
  save(): void;
  /** The page has changed what it covers of the picture. */
  layout(): void;
}

/** One place of the hall with its controls. Whatever carries `data-free` in it is the part of the picture they leave open. */
export interface Page {
  readonly el: HTMLElement;
  /** One step back inside the page; false: there is none, so it is left. */
  back?(): boolean;
  /** Where the focus begins. */
  first?(): HTMLElement | null;
  /** What the right stick scrolls. */
  scroller?(): HTMLElement | null;
  /** Another arrangement, or the profile has changed elsewhere. */
  refresh?(): void;
  /** Every drawn picture. */
  frame?(): void;
  /** Turned and brought closer by hand on the free part of the picture. */
  turntable?: Turntable;
  leave?(): void;
}

/** Something that stands there to be turned round. */
export interface Turntable {
  hold(on: boolean): void;
  /** By a finger or the mouse, in shares of the picture. */
  drag(dx: number, dy: number, dt: number): void;
  /** By a stick, -1 to 1. */
  push(x: number, y: number, dt: number): void;
  zoom(k: number): void;
  home(): void;
}

export const click = (vol = 0.4): void => audio.play2d('ui_click', vol);

/** Lists fade out where they go on; told anew when they are scrolled, filled or change their size. */
const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((all) => all.forEach((e) => edge(e.target as HTMLElement)));

/** Rows of tabs too long for their panel fade out at the side where they go on. */
const ends = (l: HTMLElement): void => {
  l.toggleAttribute('data-left', l.scrollLeft > 4);
  l.toggleAttribute('data-right', l.scrollWidth - l.clientWidth - l.scrollLeft > 4);
};
const wide = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((all) => all.forEach((e) => ends(e.target as HTMLElement)));

/** The list inside a panel: scrolls by itself, and the focus of keys and controller scrolls it to its end. */
export function list(cls: string, ...kids: (Node | string | null)[]): HTMLElement {
  const el = h('div', { class: `mn-scr ${cls}`, 'data-list': '' }, ...kids);
  el.addEventListener('scroll', () => edge(el), { passive: true });
  new MutationObserver(() => edge(el)).observe(el, { childList: true, subtree: true });
  seen?.observe(el);
  return el;
}

/** A row of tabs; `show` is called for the first one too. */
export function tabs<T extends string>(defs: [T, string][], on: T, show: (id: T) => void): { el: HTMLElement; pick(id: T): void; turn(by: -1 | 1): boolean; at: T } {
  const el = h('nav', { class: 'mn-tabs', role: 'tablist' }), all = new Map<T, HTMLElement>();
  el.addEventListener('scroll', () => ends(el), { passive: true });
  wide?.observe(el);
  const api = {
    el,
    at: on,
    pick(id: T): void {
      api.at = id;
      for (const [k, b] of all) {
        b.classList.toggle('on', k === id);
        b.setAttribute('aria-selected', String(k === id));
      }
      all.get(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      show(id);
    },
    turn(by: -1 | 1): boolean {
      const ids = defs.map((d) => d[0]), to = ids[ids.indexOf(api.at) + by];
      if (!to) return false;
      api.pick(to);
      return true;
    },
  };
  for (const [id, label] of defs) {
    const b = h('button', { type: 'button', role: 'tab', 'data-tab': id, onclick: () => (click(0.35), api.pick(id)) }, label);
    all.set(id, b);
    el.append(b);
  }
  return api;
}

/** A thin bar, 0 to 1. */
export const meter = (v: number, cls = ''): HTMLElement => h('div', { class: `mn-bar ${cls}` }, h('i', { style: { width: `${Math.round(Math.min(1, Math.max(0, v)) * 1000) / 10}%` } }));
