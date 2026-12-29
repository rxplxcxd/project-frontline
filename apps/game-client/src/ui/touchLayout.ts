import type { Insets } from '../core/viewport';
import type { Settings } from '../core/store';
import { STICK_DEFAULT, type StickConf } from '../game/controls';
import { h } from './dom';
import { icon } from './icons';
import { ItemFace, WeaponCard } from './hud/cards';

export type { Insets };

/**
 * Touch control layout. One table of buttons with default places, five saved layouts with
 * per-button position, size, opacity and visibility, presets for two- to five-finger play, and a
 * geometry check used by the editor and the tests.
 *
 * Positions are button centres in CSS px on an 844 x 390 phone: from the right edge ('r'), the left
 * edge ('l') or the horizontal middle ('c', signed), and from the bottom edge; safe-area insets
 * come on top and `fitScale` adapts them to other screens. Sizes never go below 44 px.
 */
export type Side = 'l' | 'r' | 'c';
/** hold: active while touched · tap: one press · toggle: on / off · ads / stance: follow the aim and stance settings. */
export type TouchKind = 'hold' | 'tap' | 'toggle' | 'ads' | 'stance';
/** Shown only when the game says so: an interaction is possible, third person is allowed, a grenade is in the hand. */
export type TouchContext = 'interact' | 'tpp' | 'throw' | 'scope' | 'dark';
/** What is drawn on it: a pictogram, a weapon card or an item with its count. */
export type TouchFace = 'icon' | 'weapon' | 'item';
/** Fire buttons: fire while held · tap on, tap off · fire when the finger lifts (aim with it first). */
export type FireMode2 = 'hold' | 'toggle' | 'release';

export interface TouchButtonDef {
  id: string;
  label: string;
  /** Name in the editor. */
  name: string;
  icon?: string;
  /** Diameter (height for pills) at 100 %. */
  d: number;
  kind: TouchKind;
  side: Side;
  x: number;
  y: number;
  cls?: string;
  face?: TouchFace;
  /** Pills are `PILL` times as wide as high (weapon cards, the interaction chip). */
  pill?: boolean;
  /** Not shown in the default layout (switched on in some presets or by the player). */
  off?: boolean;
  context?: TouchContext;
  /** Doubles as a look pad: dragging on it turns the view. */
  look?: boolean;
  /** A small tab on top opens the choice of grenades or medicine. */
  tray?: 'nade' | 'med';
}

export const MIN_TOUCH = 44;
export const PILL = 2.1;

/**
 * Right thumb: the large fire button with everything a fight needs around it, nearest first.
 * Left index finger: the second fire button. Bottom middle: what is carried.
 */
export const TOUCH_BUTTONS: TouchButtonDef[] = [
  { id: 'fire', label: 'FIRE', name: 'Fire (right)', icon: 'a-fire', d: 78, kind: 'hold', side: 'r', x: 110, y: 128, cls: 'fire', look: true },
  { id: 'fireL', label: 'FIRE', name: 'Fire (left)', icon: 'a-fire', d: 56, kind: 'hold', side: 'l', x: 56, y: 186, cls: 'fire', look: true },
  { id: 'ads', label: 'AIM', name: 'Aim', icon: 'a-aim', d: 52, kind: 'ads', side: 'r', x: 42, y: 194 },
  { id: 'jump', label: 'JUMP', name: 'Jump', icon: 's-jump', d: 54, kind: 'hold', side: 'r', x: 36, y: 118 },
  { id: 'crouch', label: 'CROUCH', name: 'Crouch / slide', icon: 's-crouch', d: 48, kind: 'stance', side: 'r', x: 62, y: 44 },
  { id: 'prone', label: 'PRONE', name: 'Prone', icon: 's-prone', d: 46, kind: 'stance', side: 'r', x: 114, y: 36 },
  { id: 'reload', label: 'RELOAD', name: 'Reload', icon: 'a-reload', d: 46, kind: 'tap', side: 'r', x: 184, y: 98 },
  { id: 'melee', label: 'MELEE', name: 'Melee', icon: 'a-melee', d: 44, kind: 'tap', side: 'r', x: 168, y: 160 },
  { id: 'nade', label: 'THROW', name: 'Grenade', d: 46, kind: 'hold', side: 'r', x: 160, y: 40, face: 'item', tray: 'nade', look: true },
  { id: 'slot1', label: 'PRIMARY', name: 'Primary weapon', d: 44, kind: 'tap', side: 'c', x: -47, y: 46, pill: true, face: 'weapon' },
  { id: 'slot2', label: 'SECONDARY', name: 'Secondary weapon', d: 44, kind: 'tap', side: 'c', x: 47, y: 46, pill: true, face: 'weapon' },
  { id: 'heal', label: 'HEAL', name: 'Medicine', d: 44, kind: 'tap', side: 'c', x: -118, y: 46, face: 'item', tray: 'med' },
  { id: 'plate', label: 'ARMOUR', name: 'Armour plate', d: 44, kind: 'tap', side: 'c', x: 118, y: 46, face: 'item' },
  { id: 'interact', label: 'Use', name: 'Interact / pick up', icon: 'x-hand', d: 44, kind: 'tap', side: 'c', x: 90, y: 168, pill: true, context: 'interact', cls: 'ctx' },
  { id: 'cancel', label: 'Cancel', name: 'Cancel throw', icon: 'x-cancel', d: 44, kind: 'tap', side: 'c', x: -90, y: 168, pill: true, context: 'throw', cls: 'ctx cancel' },
  { id: 'perspective', label: 'VIEW', name: 'First / third person', icon: 'visible', d: 44, kind: 'tap', side: 'r', x: 110, y: 214, context: 'tpp' },
  { id: 'lamp', label: 'LIGHT', name: 'Weapon light', icon: 'x-lamp', d: 44, kind: 'tap', side: 'r', x: 236, y: 97, context: 'dark' },
  { id: 'zoom', label: '4x', name: 'Scope magnification (tap, or draw up and down)', icon: 'search', d: 48, kind: 'tap', side: 'r', x: 168, y: 222, context: 'scope', cls: 'zoom' },
  { id: 'swap', label: 'SWAP', name: 'Next weapon', icon: 'switch', d: 46, kind: 'tap', side: 'r', x: 232, y: 134, off: true },
  { id: 'sprint', label: 'SPRINT', name: 'Sprint', icon: 's-sprint', d: 48, kind: 'toggle', side: 'l', x: 218, y: 134, off: true },
  { id: 'inspect', label: 'INSPECT', name: 'Inspect weapon', icon: 'search', d: 44, kind: 'tap', side: 'r', x: 232, y: 82, off: true },
];

/** Screens smaller than the reference shrink the layout a little, tablets enlarge it (never the touch minimum). */
export function fitScale(vw: number, vh: number): number {
  const up = Math.min(vw / 1000, vh / 480);
  if (up > 1) return Math.min(1.3, up);
  return Math.max(0.86, Math.min(1, vw / 667, vh / 360));
}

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
  /** Fire buttons: look speed while dragging on it (0 = does not turn the view). */
  look?: number;
  /** Fire buttons: how a touch fires. */
  mode?: FireMode2;
}

export interface TouchLayoutSlot {
  name: string;
  btn: Record<string, BtnConf>;
  stick: StickConf;
  /** Spreads every button away from (or toward) its corner. */
  spacing: number;
  /** Generation of the button table it was made for. */
  v?: number;
}

export const LAYOUT_VERSION = 2;

export const LAYOUT_SLOTS = 5;

export function defaultConf(def: TouchButtonDef): BtnConf {
  const c: BtnConf = { side: def.side, x: def.x, y: def.y, s: 1, o: 1, on: !def.off };
  if (def.cls === 'fire') {
    c.look = 1;
    c.mode = 'hold';
  }
  return c;
}

export function defaultSlot(name = 'Layout 1'): TouchLayoutSlot {
  const btn: Record<string, BtnConf> = {};
  for (const d of TOUCH_BUTTONS) btn[d.id] = defaultConf(d);
  return { name, btn, stick: { ...STICK_DEFAULT }, spacing: 1, v: LAYOUT_VERSION };
}

export type PresetId = 'two' | 'three' | 'four' | 'five';
export const PRESETS: { id: PresetId; label: string; blurb: string }[] = [
  { id: 'two', label: '2 thumbs', blurb: 'Everything within reach of two thumbs. The left fire button waits above the stick for when you want it. The default.' },
  { id: 'three', label: '3 fingers', blurb: 'The left index finger fires on a larger button, so the right thumb is free to aim.' },
  { id: 'four', label: '4 finger claw', blurb: 'The right index finger jumps, crouches and aims: jump-shots without letting go of the view.' },
  { id: 'five', label: '5 fingers', blurb: 'Aim moves to the left index finger too; every main action has its own finger.' },
];

/** A preset as a full layout (presets are starting points; every value stays editable). */
export function presetSlot(id: PresetId, name: string): TouchLayoutSlot {
  const s = defaultSlot(name);
  const b = s.btn;
  const set = (k: string, c: Partial<BtnConf>) => (b[k] = { ...b[k]!, ...c });
  if (id === 'two') return s;
  if (id === 'three') {
    set('fireL', { x: 60, y: 190, s: 1.15 });
    return s;
  }
  // right index finger: jump, crouch and aim along the top edge
  set('fire', { side: 'r', x: 104, y: 118, s: 0.95 });
  set('jump', { side: 'r', x: 38, y: 254, s: 1.05 });
  set('crouch', { side: 'r', x: 98, y: 246 });
  set('ads', { side: 'r', x: 38, y: 188 });
  set('melee', { side: 'r', x: 36, y: 120 });
  set('perspective', { side: 'r', x: 154, y: 232 });
  set('zoom', { side: 'r', x: 210, y: 232 });
  set('fireL', { side: 'l', x: 58, y: 190, s: 1.05 });
  if (id === 'four') return s;
  // left index finger also aims, the thumb keeps reload and melee close
  set('ads', { side: 'l', x: 124, y: 212 });
  set('melee', { side: 'r', x: 38, y: 184 });
  set('reload', { side: 'r', x: 36, y: 118 });
  return s;
}

/** Loads the saved layouts, filling gaps (new buttons, missing slots) with defaults. */
export function normalizeSlots(raw: unknown): TouchLayoutSlot[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: TouchLayoutSlot[] = [];
  for (let i = 0; i < LAYOUT_SLOTS; i++) {
    const r = list[i] as Partial<TouchLayoutSlot> | undefined;
    const base = defaultSlot(`Layout ${i + 1}`);
    if (!r || typeof r !== 'object' || outdatedDefault(r)) {
      out.push(base);
      continue;
    }
    const btn: Record<string, BtnConf> = {};
    for (const d of TOUCH_BUTTONS) {
      const c = r.btn?.[d.id];
      btn[d.id] = c && typeof c.x === 'number' && typeof c.y === 'number'
        ? { side: c.side === 'l' || c.side === 'c' || c.side === 'r' ? c.side : d.side, x: c.x, y: c.y, s: clamp(num(c.s, 1), 0.6, 1.8), o: clamp(num(c.o, 1), 0.2, 1), on: c.on !== false }
        : defaultConf(d);
      if (d.cls === 'fire') {
        btn[d.id]!.look = clamp(num(c?.look, 1), 0, 2);
        btn[d.id]!.mode = c?.mode === 'toggle' || c?.mode === 'release' ? c.mode : 'hold';
      }
    }
    out.push({
      name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 20) : base.name,
      btn,
      stick: { ...STICK_DEFAULT, ...(r.stick ?? {}) },
      spacing: clamp(num(r.spacing, 1), 0.8, 1.3),
      v: LAYOUT_VERSION,
    });
  }
  return out;
}

/**
 * A saved copy of the first button table that was never edited: it gets the new default instead of
 * old positions that the new buttons would land on. Edited layouts are kept as they are.
 */
function outdatedDefault(r: Partial<TouchLayoutSlot>): boolean {
  if (r.v !== undefined || !r.btn) return false;
  const old: Record<string, [number, number]> = { fire: [92, 146], ads: [172, 180], jump: [46, 52], crouch: [116, 40], reload: [194, 104], melee: [36, 236], slot1: [-60, 30] };
  return Object.entries(old).every(([id, [x, y]]) => {
    const c = r.btn![id];
    return !c || (c.x === x && c.y === y && (c.s ?? 1) === 1);
  });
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
  return { w: def.pill ? Math.round(hgt * PILL) : hgt, h: hgt };
}

/** Where a button sits on a viewport, kept fully inside the safe area. */
export function buttonRect(def: TouchButtonDef, conf: BtnConf, global: number, spacing: number, vw: number, vh: number, ins: Insets = NO_INSETS): BtnRect {
  const g = global * fitScale(vw, vh);
  const { w, h: hh } = buttonSize(def, conf, g);
  const k = g * spacing;
  const cy = vh - ins.b - conf.y * k;
  let cx: number;
  if (conf.side === 'r') cx = vw - ins.r - conf.x * k;
  else if (conf.side === 'l') cx = ins.l + conf.x * k;
  else cx = ins.l + (vw - ins.l - ins.r) / 2 + conf.x * Math.max(1, g);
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

/** The live parts of a button's face; the game and the editor build buttons with the same function. */
export interface ButtonFace {
  weapon?: WeaponCard;
  item?: ItemFace;
  /** The tab that opens the item choice. */
  tab?: HTMLElement;
}

/** Draws a button's face into it: pictogram, weapon card or item with count, plus the (optional) label. */
export function buildFace(el: HTMLElement, def: TouchButtonDef): ButtonFace {
  el.className = `tbtn ${def.cls ?? ''}${def.pill ? ' pill' : ''}${def.face ? ` f-${def.face}` : ''}`;
  el.dataset.id = def.id;
  const out: ButtonFace = {};
  if (def.face === 'weapon') {
    out.weapon = new WeaponCard('touch');
    el.append(out.weapon.el);
  } else if (def.face === 'item') out.item = new ItemFace(el);
  else if (def.icon) el.append(icon(def.icon));
  el.append(h('span', { class: 'tl' }, def.label));
  if (def.tray) {
    out.tab = h('span', { class: 'tab' }, h('i'));
    el.append(out.tab);
  }
  return out;
}

function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
