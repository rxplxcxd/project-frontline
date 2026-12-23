import { keyLabel, PAD_BUTTON_LABEL, PAD_HOLD, type Action, type Binds, type InputProfile, type PadBinds } from '../../game/controls';
import { h } from '../dom';

/**
 * Button prompts: keycaps drawn in the interface font, mouse and controller buttons as SVG
 * (see ui/prompts/SOURCE.md). The HUD asks for an action, never for a key, so prompts always show
 * the player's own bindings and switch with the device in use.
 */
const files = import.meta.glob<string>('../prompts/*.svg', { query: '?raw', import: 'default', eager: true });
const SVG: Record<string, string> = {};
for (const [p, s] of Object.entries(files)) SVG[p.slice(11, -4)] = s;

const PAD_FILE = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right'];
const MOUSE_FILE: Record<string, string> = { Mouse0: 'mouse-l', Mouse1: 'mouse-m', Mouse2: 'mouse-r', Mouse3: 'mouse-back', Mouse4: 'mouse-fwd', WheelUp: 'mouse-wheel', WheelDown: 'mouse-wheel' };

function svgGlyph(name: string, label: string, cls = ''): HTMLElement {
  return h('span', { class: `glyph ${cls}`, role: 'img', 'aria-label': label, html: SVG[name] ?? '' });
}

/** One key or mouse button. */
export function keyGlyph(code: string): HTMLElement {
  const m = MOUSE_FILE[code];
  if (m && SVG[m]) return svgGlyph(m, keyLabel(code));
  return h('span', { class: 'key' }, keyLabel(code));
}

/** One controller button; `ps` shows the shapes of a PlayStation pad. Holding is marked by a bar. */
export function padGlyph(index: number, ps = false): HTMLElement {
  const hold = index >= PAD_HOLD;
  const i = hold ? index - PAD_HOLD : index;
  const f = PAD_FILE[i] ?? '';
  const file = ps && i < 4 ? `ps-${f}` : `pad-${f}`;
  return svgGlyph(file, `${PAD_BUTTON_LABEL[i] ?? '?'}${hold ? ' (hold)' : ''}`, `${i >= 4 && i <= 7 ? 'wide' : ''}${hold ? ' hold' : ''}`);
}

export interface PromptSource {
  device: InputProfile;
  binds: Binds;
  pad: PadBinds;
  /** The connected controller is a PlayStation one. */
  ps: boolean;
}

/** The prompt for an action on the device in use; null on touch or when nothing is bound. */
export function actionGlyph(a: Action, src: PromptSource): HTMLElement | null {
  if (src.device === 'touch') return null;
  if (src.device === 'gamepad') {
    let b = src.pad[a];
    // interacting has no button of its own on a controller: reload does it while something is offered
    if (b < 0 && a === 'interact') b = src.pad.reload;
    return b >= 0 ? padGlyph(b, src.ps) : null;
  }
  const c = src.binds[a][0];
  return c ? keyGlyph(c) : null;
}

/** Changes whenever a prompt could look different (cheap to compare every frame). */
export function promptKey(src: PromptSource): string {
  return `${src.device}|${src.ps ? 1 : 0}`;
}

export function isPlayStation(id: string): boolean {
  return /playstation|dualshock|dualsense|054c/i.test(id);
}

/** Keys and controller buttons of the menus (`ui/focusNav.ts`): Enter/A, Escape/B, Q and E/shoulder buttons. */
const NAV = { select: ['Enter', 0], back: ['Escape', 1], prev: ['KeyQ', 4], next: ['KeyE', 5] } as const;

/** The prompt for a button of a menu; the styles show the one for the device used last (`html[data-nav]`). */
export function navGlyph(what: keyof typeof NAV): HTMLElement {
  const [key, pad] = NAV[what], g = (el: HTMLElement, cls: string) => (el.classList.add('ng', cls), el);
  return h('span', { class: 'ngs', 'aria-hidden': 'true' }, g(keyGlyph(key), 'k'), g(padGlyph(pad), 'x'), g(padGlyph(pad, true), 'p'));
}
