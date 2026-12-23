import { audio } from '../audio/audio';
import { isPlayStation } from './hud/prompts';

/**
 * Focus with the arrow keys and a controller, for every screen of buttons and lists. A screen puts
 * itself on top of the stack while it is open; only the uppermost one hears anything. The A button
 * presses what has the focus, so a screen that works with a mouse works with a controller as well.
 */
export interface Layer {
  el: HTMLElement;
  /** Escape or B. */
  back?: () => void;
  /** Shoulder buttons, Q and E: the tab before or after. */
  turn?: (by: -1 | 1) => void;
  /** What the right stick scrolls. */
  scroller?: () => HTMLElement | null;
  /** Where the focus goes when nothing has it. */
  first?: () => HTMLElement | null;
}

type Dir = 'up' | 'down' | 'left' | 'right';
const KEYS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const FOCUSABLE = 'button, a[href], input, select, textarea, summary, [tabindex]';
/** Standard mapping: d-pad, and what the other buttons do. */
const PAD_DIR: Record<number, Dir> = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const FIRST = 0.35, AGAIN = 0.11;

const stack: Layer[] = [];
let raf = 0, last = 0, held: Dir | null = null, wait = 0;
let before: boolean[] = [];
let marked: HTMLElement | null = null;

const visible = (el: HTMLElement): boolean => !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const focusables = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && visible(el));
const top = (): Layer | undefined => stack[stack.length - 1];

/** What the player used last. Prompts follow it, and the focus is only drawn for keys and controller. */
export type NavDevice = 'keys' | 'pad' | 'mouse' | 'touch';
const byFocus = (): boolean => /^(keys|pad)$/.test(document.documentElement.dataset.nav ?? '');

export function navDevice(d: NavDevice, ps?: boolean): void {
  const html = document.documentElement;
  if (html.dataset.nav !== d) html.dataset.nav = d;
  if (ps !== undefined) html.dataset.pad = ps ? 'ps' : 'xbox';
  mark(byFocus() ? (document.activeElement as HTMLElement | null) : null);
}

/** `:focus-visible` knows nothing of a controller. */
function mark(el: HTMLElement | null): void {
  if (el === document.body) el = null;
  if (marked === el) return;
  marked?.classList.remove('nav-on');
  marked = el;
  marked?.classList.add('nav-on');
}

function focus(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  mark(el);
}

/** The nearest control in a direction: one straight ahead beats one that is closer but off to the side. */
export function nearest(from: DOMRect, to: { el: HTMLElement; r: DOMRect }[], d: Dir): HTMLElement | null {
  const flat = d === 'left' || d === 'right', sign = d === 'right' || d === 'down' ? 1 : -1;
  const lo = (r: DOMRect, along: boolean): number => (along === flat ? r.left : r.top), hi = (r: DOMRect, along: boolean): number => (along === flat ? r.right : r.bottom);
  let best: HTMLElement | null = null, score = Infinity;
  for (const { el, r } of to) {
    const mid = (lo(r, true) + hi(r, true)) / 2 - (lo(from, true) + hi(from, true)) / 2;
    const gap = sign > 0 ? lo(r, true) - hi(from, true) : lo(from, true) - hi(r, true);
    if (mid * sign <= 1 || gap < -Math.min(hi(r, true) - lo(r, true), hi(from, true) - lo(from, true)) / 2) continue;
    const side = Math.max(0, lo(r, false) - hi(from, false), lo(from, false) - hi(r, false));
    const s = Math.max(0, gap) + side * 2.5 + Math.abs(lo(r, false) - lo(from, false)) * 0.02;
    if (s < score) {
      score = s;
      best = el;
    }
  }
  return best;
}

function move(d: Dir): void {
  const l = top();
  if (!l) return;
  const now = document.activeElement as HTMLElement | null, inside = now && now !== document.body && l.el.contains(now) && visible(now) ? now : null;
  if (!inside) {
    const f = l.first?.() ?? focusables(l.el)[0];
    if (f) focus(f);
    return;
  }
  // the first press after the mouse only shows where the focus is
  if (!byFocus()) {
    inside.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  const to = nearest(inside.getBoundingClientRect(), focusables(l.el).filter((el) => el !== inside).map((el) => ({ el, r: el.getBoundingClientRect() })), d);
  // a list scrolls to its end before the focus leaves it
  const list = inside.closest<HTMLElement>('[data-list]');
  if (list && (d === 'up' || d === 'down') && !(to && list.contains(to))) {
    const at = list.scrollTop, by = Math.max(40, list.clientHeight * 0.3) * (d === 'down' ? 1 : -1);
    const room = d === 'down' ? list.scrollHeight - list.clientHeight - at : at;
    if (room > 2) {
      list.scrollTop = at + by;
      list.dispatchEvent(new CustomEvent('userscroll'));
      return;
    }
  }
  if (!to) return;
  focus(to);
  audio.play2d('ui_hover', 0.25, 1, 'ui', 0.03);
}

function onKey(e: KeyboardEvent): void {
  const l = top();
  if (!l || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement, typing = t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !/^(range|checkbox|radio|button)$/.test(t.type));
  if (e.key === 'Escape' && l.back) {
    e.preventDefault();
    e.stopPropagation();
    navDevice('keys');
    l.back();
    return;
  }
  if (typing) return;
  const d = KEYS[e.key];
  if (d) {
    // a slider and a list of choices keep their own keys
    if ((d === 'left' || d === 'right') && t instanceof HTMLInputElement && t.type === 'range') return;
    if (t instanceof HTMLSelectElement) return;
    e.preventDefault();
    move(d);
    navDevice('keys');
  } else if (l.turn && !e.repeat && (e.code === 'KeyQ' || e.code === 'KeyE')) {
    l.turn(e.code === 'KeyQ' ? -1 : 1);
    navDevice('keys');
  } else if (e.key === 'Tab') requestAnimationFrame(() => navDevice('keys'));
}

function pads(): Gamepad[] {
  return typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter((p): p is Gamepad => !!p?.connected) : [];
}

function poll(now: number): void {
  raf = requestAnimationFrame(poll);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const l = top(), p = pads().find((x) => x.mapping === 'standard') ?? pads()[0];
  if (!l || !p) return;
  const down = p.buttons.map((b) => b.pressed), was = before, hit = (i: number): boolean => !!down[i] && !was[i];
  before = down;
  // what was held while the screen opened does not count
  if (!was.length) return;
  const x = p.axes[0] ?? 0, y = p.axes[1] ?? 0, ry = p.axes[3] ?? 0;
  let d: Dir | null = null;
  for (const [i, dir] of Object.entries(PAD_DIR)) if (down[+i]) d = dir;
  if (!d && Math.hypot(x, y) > 0.55) d = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
  if (d !== held) {
    held = d;
    wait = FIRST;
    if (d) move(d);
  } else if (d && (wait -= dt) <= 0) {
    wait = AGAIN;
    move(d);
  }
  if (d || Math.abs(ry) > 0.2 || down.some(Boolean)) navDevice('pad', isPlayStation(p.id));
  if (Math.abs(ry) > 0.2) {
    const s = l.scroller?.();
    if (s) {
      s.scrollTop += Math.sign(ry) * (Math.abs(ry) - 0.2) * 1100 * dt;
      s.dispatchEvent(new CustomEvent('userscroll'));
    }
  }
  if (hit(0)) {
    const f = document.activeElement as HTMLElement | null;
    if (f && f !== document.body && l.el.contains(f)) f.click();
    else move('down');
  } else if (hit(1)) l.back?.();
  else if (hit(4)) l.turn?.(-1);
  else if (hit(5)) l.turn?.(1);
}

const onPointer = (e: PointerEvent): void => {
  const d = e.pointerType === 'touch' ? 'touch' : 'mouse';
  if (document.documentElement.dataset.nav !== d) navDevice(d);
};
const onFocus = (e: FocusEvent): void => {
  if (byFocus()) mark(e.target as HTMLElement);
};

/** Puts a screen on top; what it returns takes it away again. */
export function pushLayer(l: Layer): () => void {
  if (!stack.length) {
    addEventListener('keydown', onKey);
    addEventListener('pointerdown', onPointer, true);
    addEventListener('pointermove', onPointer, true);
    addEventListener('focusin', onFocus);
    last = performance.now();
    raf = requestAnimationFrame(poll);
  }
  stack.push(l);
  before = [];
  held = null;
  mark(null);
  return () => {
    const i = stack.indexOf(l);
    if (i < 0) return;
    stack.splice(i, 1);
    before = [];
    held = null;
    if (stack.length) return;
    mark(null);
    removeEventListener('keydown', onKey);
    removeEventListener('pointerdown', onPointer, true);
    removeEventListener('pointermove', onPointer, true);
    removeEventListener('focusin', onFocus);
    cancelAnimationFrame(raf);
  };
}
