import type { Settings } from '../core/store';
import { h } from './dom';
import { icon } from './icons';

/**
 * Touch button layout (directive v1.1 A9): one table of buttons, default positions, per-button
 * overrides from settings and an on-screen editor. Positions are offsets from the bottom-right
 * corner in CSS px (plus safe-area insets), sizes in CSS px. Nothing is ever smaller than 44 px.
 */
export interface TouchButtonDef {
  id: string;
  label: string;
  /** Default offset from the right / bottom edge at size 100 %. */
  r: number;
  b: number;
  /** Diameter at 100 %. */
  size: number;
  toggle?: boolean;
  cls?: string;
  /** Icon from ui/icons (CC0), drawn above the label. */
  icon?: string;
}

export const MIN_TOUCH = 44;

export const TOUCH_BUTTONS: TouchButtonDef[] = [
  { id: 'fire', label: 'FIRE', r: 40, b: 150, size: 86, cls: 'fire', icon: 'bullet' },
  { id: 'ads', label: 'AIM', r: 150, b: 90, size: 62, toggle: true, icon: 'target' },
  { id: 'jump', label: 'JUMP', r: 40, b: 40, size: 62, icon: 'arrow-up' },
  { id: 'crouch', label: 'CROUCH', r: 130, b: 20, size: 50, toggle: true, icon: 'arrow-down' },
  { id: 'reload', label: 'RELOAD', r: 210, b: 30, size: 50, icon: 'refresh' },
  { id: 'swap', label: 'SWAP', r: 150, b: 175, size: 50, icon: 'switch' },
  { id: 'sprint', label: 'SPRINT', r: 30, b: 260, size: 50, toggle: true, icon: 'warrior-boots-lv1' },
];

export interface TouchPlacement {
  r: number;
  b: number;
  /** Final diameter in CSS px. */
  d: number;
}

export type TouchOverrides = Record<string, { r: number; b: number; s: number }>;

/** Final placement of every button: the default scaled by the global size, or the saved override. */
export function resolveTouchLayout(st: Pick<Settings, 'touchLayout' | 'touchCustom'>, vw = innerWidth, vh = innerHeight): Record<string, TouchPlacement> {
  const g = st.touchLayout || 1;
  const out: Record<string, TouchPlacement> = {};
  for (const def of TOUCH_BUTTONS) {
    const o = st.touchCustom?.[def.id];
    const d = Math.max(MIN_TOUCH, Math.round(def.size * g * (o?.s ?? 1)));
    const r = o ? o.r : def.r * g;
    const b = o ? o.b : def.b * g;
    // keep every button fully on screen whatever the viewport became since it was placed
    out[def.id] = { r: clamp(r, 0, Math.max(0, vw - d)), b: clamp(b, 0, Math.max(0, vh - d)), d };
  }
  return out;
}

/** Icon above a small label; the label stays so the buttons are readable before they are learned. */
export function touchFace(def: Pick<TouchButtonDef, 'icon' | 'label'>): Node[] {
  const label = h('span', { class: 'tl' }, def.label);
  return def.icon ? [icon(def.icon), label] : [label];
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/**
 * Full-screen editor: drag buttons, tap one and use − / + to resize it, Reset, Cancel, Save.
 * Uses pointer events, so it also works with a mouse.
 */
export function openTouchEditor(st: Settings, save: (custom: TouchOverrides) => void): HTMLElement {
  const layout = resolveTouchLayout(st);
  const work: TouchOverrides = {};
  for (const def of TOUCH_BUTTONS) {
    const p = layout[def.id]!;
    work[def.id] = { r: p.r, b: p.b, s: st.touchCustom?.[def.id]?.s ?? 1 };
  }
  let selected = 'fire';
  const g = st.touchLayout || 1;
  const sizeOf = (id: string) => Math.max(MIN_TOUCH, Math.round(TOUCH_BUTTONS.find((d) => d.id === id)!.size * g * work[id]!.s));
  const els = new Map<string, HTMLElement>();
  const label = h('span', { class: 'te-sel' });
  const place = (id: string) => {
    const el = els.get(id)!;
    const d = sizeOf(id);
    const w = work[id]!;
    w.r = clamp(w.r, 0, innerWidth - d);
    w.b = clamp(w.b, 0, innerHeight - d);
    el.style.width = el.style.height = `${d}px`;
    el.style.right = `calc(${w.r}px + var(--safe-r))`;
    el.style.bottom = `calc(${w.b}px + var(--safe-b))`;
  };
  const select = (id: string) => {
    selected = id;
    for (const [k, el] of els) el.classList.toggle('sel', k === id);
    label.textContent = `${TOUCH_BUTTONS.find((d) => d.id === id)!.label} · ${sizeOf(id)} px`;
  };
  const resize = (k: number) => {
    const w = work[selected]!;
    w.s = clamp(Math.round((w.s + k) * 100) / 100, 0.6, 1.8);
    place(selected);
    select(selected);
  };
  const close = () => overlay.remove();
  const bar = h('div', { class: 'te-bar' },
    label,
    h('button', { class: 'btn small', onclick: () => resize(-0.1), 'aria-label': 'Smaller' }, '−'),
    h('button', { class: 'btn small', onclick: () => resize(0.1), 'aria-label': 'Larger' }, '+'),
    h('button', { class: 'btn small', onclick: () => {
      for (const def of TOUCH_BUTTONS) work[def.id] = { r: def.r * g, b: def.b * g, s: 1 };
      for (const def of TOUCH_BUTTONS) place(def.id);
      select(selected);
    } }, 'Reset'),
    h('button', { class: 'btn small', onclick: close }, 'Cancel'),
    h('button', { class: 'btn small primary', onclick: () => { save(work); close(); } }, 'Save'),
  );
  const hint = h('div', { class: 'te-hint' }, 'Drag buttons to move them. Tap one, then − / + to resize. The move stick is wherever your left thumb lands.');
  const overlay = h('div', { class: 'touch-editor' }, bar, hint);
  for (const def of TOUCH_BUTTONS) {
    const el = h('div', { class: `tbtn ${def.cls ?? ''}`, 'data-id': def.id }, ...touchFace(def));
    els.set(def.id, el);
    overlay.appendChild(el);
    let drag: { x: number; y: number; r: number; b: number; id: number } | null = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      select(def.id);
      drag = { x: e.clientX, y: e.clientY, r: work[def.id]!.r, b: work[def.id]!.b, id: e.pointerId };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      work[def.id]!.r = drag.r - (e.clientX - drag.x);
      work[def.id]!.b = drag.b - (e.clientY - drag.y);
      place(def.id);
    });
    const end = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) drag = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    place(def.id);
  }
  select(selected);
  document.body.appendChild(overlay);
  return overlay;
}
