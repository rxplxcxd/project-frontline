import type { Settings } from '../core/store';
import { STICK_DEFAULT, type StickConf } from '../game/controls';
import { h } from './dom';
import { icon } from './icons';

/**
 * Touch control layout (directive: mobile control system). One table of buttons with default
 * places, five saved layouts with per-button position, size, opacity and visibility, presets for
 * two- to five-finger play, and a geometry check used by the editor and the tests.
 *
 * Positions are button centres in CSS px: from the right edge ('r'), the left edge ('l') or the
 * horizontal middle ('c', signed), and from the bottom edge; safe-area insets come on top. Sizes
 * never go below 44 px.
 */
export type Side = 'l' | 'r' | 'c';
/** hold: active while touched · tap: one press · toggle: on / off · ads / stance: follow the aim and stance settings. */
export type TouchKind = 'hold' | 'tap' | 'toggle' | 'ads' | 'stance';
/** Shown only when the game says so (an interaction is possible, third person is allowed …). */
export type TouchContext = 'interact' | 'tpp';

export interface TouchButtonDef {
  id: string;
  label: string;
  icon?: string;
  /** Diameter (height for pills) at 100 %. */
  d: number;
  kind: TouchKind;
  side: Side;
  x: number;
  y: number;
  cls?: string;
  /** Pills are 2.4 × as wide as high (weapon slots). */
  pill?: boolean;
  /** Not shown in the default layout (switched on in some presets or by the player). */
  off?: boolean;
  context?: TouchContext;
  /** Doubles as a look pad: dragging on it turns the view. */
  look?: boolean;
}

export const MIN_TOUCH = 44;

export const TOUCH_BUTTONS: TouchButtonDef[] = [
  { id: 'fire', label: 'FIRE', icon: 'bullet', d: 84, kind: 'hold', side: 'r', x: 92, y: 146, cls: 'fire', look: true },
  { id: 'ads', label: 'AIM', icon: 'target', d: 56, kind: 'ads', side: 'r', x: 172, y: 180 },
  { id: 'jump', label: 'JUMP', icon: 'arrow-up', d: 60, kind: 'hold', side: 'r', x: 46, y: 52 },
  { id: 'crouch', label: 'CROUCH', icon: 'stance-crouch', d: 52, kind: 'stance', side: 'r', x: 116, y: 40 },
  { id: 'prone', label: 'PRONE', icon: 'stance-prone', d: 50, kind: 'stance', side: 'r', x: 178, y: 36 },
  { id: 'reload', label: 'RELOAD', icon: 'refresh', d: 50, kind: 'tap', side: 'r', x: 194, y: 104 },
  { id: 'melee', label: 'MELEE', icon: 'knife', d: 46, kind: 'tap', side: 'r', x: 36, y: 236 },
  { id: 'inspect', label: 'INSPECT', icon: 'search', d: 44, kind: 'tap', side: 'r', x: 96, y: 246 },
  { id: 'slot1', label: 'PRIMARY', d: 44, kind: 'tap', side: 'c', x: -60, y: 30, cls: 'slot', pill: true },
  { id: 'slot2', label: 'SECONDARY', d: 44, kind: 'tap', side: 'c', x: 60, y: 30, cls: 'slot', pill: true },
  { id: 'interact', label: 'USE', icon: 'open-the-door', d: 56, kind: 'tap', side: 'r', x: 254, y: 176, context: 'interact', cls: 'ctx' },
  { id: 'perspective', label: 'VIEW', icon: 'user', d: 44, kind: 'tap', side: 'r', x: 152, y: 250, context: 'tpp' },
  { id: 'swap', label: 'SWAP', icon: 'switch', d: 48, kind: 'tap', side: 'r', x: 254, y: 44, off: true },
  { id: 'sprint', label: 'SPRINT', icon: 'warrior-boots-lv1', d: 48, kind: 'toggle', side: 'l', x: 236, y: 60, off: true },
  { id: 'fireL', label: 'FIRE', icon: 'bullet', d: 62, kind: 'hold', side: 'l', x: 206, y: 232, cls: 'fire', off: true },
];

export const BUTTON_BY_ID = new Map(TOUCH_BUTTONS.map((b) => [b.id, b]));

export interface BtnConf {
  side: Side;
  x: number;
  y: number;
  /** Size multiplier. */
  s: number;
  /** Opacity multiplier (times the global button opacity). */
  o: number;
  on: boolean;
}

export interface TouchLayoutSlot {
  name: string;
  btn: Record<string, BtnConf>;
  stick: StickConf;
  /** Spreads every button away from (or toward) its corner. */
  spacing: number;
}

export const LAYOUT_SLOTS = 5;

export function defaultConf(def: TouchButtonDef): BtnConf {
  return { side: def.side, x: def.x, y: def.y, s: 1, o: 1, on: !def.off };
}

export function defaultSlot(name = 'Layout 1'): TouchLayoutSlot {
  const btn: Record<string, BtnConf> = {};
  for (const d of TOUCH_BUTTONS) btn[d.id] = defaultConf(d);
  return { name, btn, stick: { ...STICK_DEFAULT }, spacing: 1 };
}

export type PresetId = 'two' | 'three' | 'four' | 'five';
export const PRESETS: { id: PresetId; label: string; blurb: string }[] = [
  { id: 'two', label: '2 fingers', blurb: 'Thumbs only. The fire button doubles as the aim pad; Aim-on-Fire raises the sights.' },
  { id: 'three', label: '3 fingers', blurb: 'Adds a left fire button for the left index finger, so the right thumb only aims.' },
  { id: 'four', label: '4 fingers', blurb: 'Jump and crouch move up to the right index finger: jump-shots without letting go of aim.' },
  { id: 'five', label: '5 fingers', blurb: 'Aim moves to the left index finger too; every main action has its own finger.' },
];

/** A preset as a full layout (presets are starting points; every value stays editable). */
export function presetSlot(id: PresetId, name: string): TouchLayoutSlot {
  const s = defaultSlot(name);
  const b = s.btn;
  const set = (k: string, c: Partial<BtnConf>) => (b[k] = { ...b[k]!, ...c });
  if (id === 'two') return s;
  set('fireL', { on: true, side: 'l', x: 206, y: 232 });
  if (id === 'three') return s;
  // right index finger: jump and crouch above the fire button
  set('jump', { side: 'r', x: 40, y: 236, s: 0.95 });
  set('crouch', { side: 'r', x: 104, y: 250 });
  set('melee', { side: 'r', x: 46, y: 52 });
  set('inspect', { side: 'r', x: 116, y: 40 });
  set('perspective', { side: 'r', x: 254, y: 108 });
  if (id === 'four') return s;
  // left index finger also aims
  set('ads', { side: 'l', x: 286, y: 246 });
  set('reload', { side: 'r', x: 186, y: 112 });
  return s;
}

/** Loads the saved layouts, filling gaps (new buttons, missing slots) with defaults. */
export function normalizeSlots(raw: unknown): TouchLayoutSlot[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: TouchLayoutSlot[] = [];
  for (let i = 0; i < LAYOUT_SLOTS; i++) {
    const r = list[i] as Partial<TouchLayoutSlot> | undefined;
    const base = defaultSlot(`Layout ${i + 1}`);
    if (!r || typeof r !== 'object') {
      out.push(base);
      continue;
    }
    const btn: Record<string, BtnConf> = {};
    for (const d of TOUCH_BUTTONS) {
      const c = r.btn?.[d.id];
      btn[d.id] = c && typeof c.x === 'number' && typeof c.y === 'number'
        ? { side: c.side === 'l' || c.side === 'c' || c.side === 'r' ? c.side : d.side, x: c.x, y: c.y, s: clamp(num(c.s, 1), 0.6, 1.8), o: clamp(num(c.o, 1), 0.2, 1), on: c.on !== false }
        : defaultConf(d);
    }
    out.push({
      name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 20) : base.name,
      btn,
      stick: { ...STICK_DEFAULT, ...(r.stick ?? {}) },
      spacing: clamp(num(r.spacing, 1), 0.8, 1.3),
    });
  }
  return out;
}

/** Converts the old single custom layout (right/bottom edge offsets) into a layout slot. */
export function migrateTouchCustom(custom: Record<string, { r: number; b: number; s: number }> | undefined, global = 1): TouchLayoutSlot | null {
  if (!custom) return null;
  const s = defaultSlot('Layout 1');
  for (const [id, c] of Object.entries(custom)) {
    const def = BUTTON_BY_ID.get(id);
    if (!def || typeof c?.r !== 'number' || typeof c?.b !== 'number') continue;
    const d = Math.max(MIN_TOUCH, def.d * global * (c.s ?? 1));
    s.btn[id] = { ...s.btn[id]!, side: 'r', x: (c.r + d / 2) / global, y: (c.b + d / 2) / global, s: c.s ?? 1 };
  }
  return s;
}

export function activeSlot(st: Pick<Settings, 'touchLayouts' | 'touchSlot'>): TouchLayoutSlot {
  const slots = normalizeSlots(st.touchLayouts);
  return slots[clamp(st.touchSlot | 0, 0, LAYOUT_SLOTS - 1)]!;
}

export interface Insets {
  t: number;
  r: number;
  b: number;
  l: number;
}
export const NO_INSETS: Insets = { t: 0, r: 0, b: 0, l: 0 };

/** Screen rectangle of a button (CSS px from the top-left corner). */
export interface BtnRect {
  id: string;
  left: number;
  top: number;
  w: number;
  h: number;
}

export function buttonSize(def: TouchButtonDef, conf: BtnConf, global: number): { w: number; h: number } {
  const hgt = Math.max(MIN_TOUCH, Math.round(def.d * global * conf.s));
  return { w: def.pill ? Math.round(hgt * 2.4) : hgt, h: hgt };
}

/** Where a button sits on a viewport, kept fully inside the safe area. */
export function buttonRect(def: TouchButtonDef, conf: BtnConf, global: number, spacing: number, vw: number, vh: number, ins: Insets = NO_INSETS): BtnRect {
  const { w, h: hh } = buttonSize(def, conf, global);
  const k = global * spacing;
  const cy = vh - ins.b - conf.y * k;
  let cx: number;
  if (conf.side === 'r') cx = vw - ins.r - conf.x * k;
  else if (conf.side === 'l') cx = ins.l + conf.x * k;
  else cx = ins.l + (vw - ins.l - ins.r) / 2 + conf.x * global;
  const left = clamp(cx - w / 2, ins.l, Math.max(ins.l, vw - ins.r - w));
  const top = clamp(cy - hh / 2, ins.t, Math.max(ins.t, vh - ins.b - hh));
  return { id: def.id, left, top, w, h: hh };
}

/** Rectangles of every enabled button of a layout (context buttons included: they must fit too). */
export function layoutRects(slot: TouchLayoutSlot, global: number, vw: number, vh: number, ins: Insets = NO_INSETS): BtnRect[] {
  const out: BtnRect[] = [];
  for (const def of TOUCH_BUTTONS) {
    const c = slot.btn[def.id];
    if (!c?.on) continue;
    out.push(buttonRect(def, c, global, slot.spacing, vw, vh, ins));
  }
  return out;
}

export function rectsOverlap(a: { left: number; top: number; w: number; h: number }, b: { left: number; top: number; w: number; h: number }, pad = 0): boolean {
  return a.left < b.left + b.w + pad && b.left < a.left + a.w + pad && a.top < b.top + b.h + pad && b.top < a.top + a.h + pad;
}

/** Pairs of overlapping buttons (ids joined with '/'). Round buttons are tested as circles. */
export function layoutOverlaps(rects: BtnRect[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!, b = rects[j]!;
      if (!rectsOverlap(a, b)) continue;
      const round = (r: BtnRect) => r.w === r.h;
      if (round(a) && round(b)) {
        const d = Math.hypot(a.left + a.w / 2 - b.left - b.w / 2, a.top + a.h / 2 - b.top - b.h / 2);
        if (d >= (a.w + b.w) / 2) continue;
      }
      out.push(`${a.id}/${b.id}`);
    }
  }
  return out;
}

/** Icon above a small label; the label stays so the buttons are readable before they are learned. */
export function touchFace(def: Pick<TouchButtonDef, 'icon' | 'label'>): Node[] {
  const label = h('span', { class: 'tl' }, def.label);
  return def.icon ? [icon(def.icon), label] : [label];
}

function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
