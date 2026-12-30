/**
 * Control logic that does not touch the DOM: input profiles, Smart Aim-on-Fire, stance toggles and
 * key / gamepad bindings. Pure classes and tables, unit-tested in tests/unit/controls.test.ts.
 *
 * Aim-on-Fire only decides WHETHER the weapon is raised to the sights while the fire control is
 * held. It never moves the view, never looks for targets and never changes how fast a weapon
 * aims (that stays the weapon's ADS time for everyone); see docs/CONTROLS.md.
 */
import type { WeaponDef } from '@frontline/game-core';

export type InputProfile = 'touch' | 'kbm' | 'touchpad' | 'gamepad';
export const PROFILES: InputProfile[] = ['touch', 'kbm', 'touchpad', 'gamepad'];
export const PROFILE_LABEL: Record<InputProfile, string> = {
  touch: 'Touchscreen',
  kbm: 'Keyboard & mouse',
  touchpad: 'Laptop touchpad',
  gamepad: 'Controller',
};

/** hold: aim while the aim control is held · toggle: tap to aim, tap again to stop · fire: aim only while firing. */
export type AdsMode = 'hold' | 'toggle' | 'fire';
/** After releasing fire (only when Aim-on-Fire raised the weapon): back to hip, stay aimed, or restore the aim state from before the press. */
export type AfterFire = 'hip' | 'stay' | 'previous';
/** How the aim transition looks (field of view and weapon easing). Never changes the weapon's ADS time. */
export type AdsSpeed = 'fast' | 'normal' | 'smooth';
/** What the fire control does with a telescope: hold it to look through, let go to shoot; or shoot as soon as the picture is there. A short tap does the same in both. */
export type ScopeFire = 'release' | 'ready';

export interface AimPrefs {
  aimOnFire: boolean;
  adsMode: AdsMode;
  afterFire: AfterFire;
  adsSpeed: AdsSpeed;
  scopeFire: ScopeFire;
}

export const AIM_DEFAULTS: Record<InputProfile, AimPrefs> = {
  touch: { aimOnFire: true, adsMode: 'toggle', afterFire: 'hip', adsSpeed: 'fast', scopeFire: 'release' },
  touchpad: { aimOnFire: true, adsMode: 'toggle', afterFire: 'hip', adsSpeed: 'fast', scopeFire: 'release' },
  kbm: { aimOnFire: false, adsMode: 'hold', afterFire: 'hip', adsSpeed: 'normal', scopeFire: 'ready' },
  // controllers keep separate aim and fire triggers (directive: no mobile auto-aim behaviour)
  gamepad: { aimOnFire: false, adsMode: 'hold', afterFire: 'hip', adsSpeed: 'normal', scopeFire: 'ready' },
};

/**
 * raise: fire at once while the weapon comes up (rifles, SMGs, LMGs, pistols, shotguns).
 * scope-first: the first shot waits until the scope is up (at most MAX_HOLD), so a bolt-action
 * shot is not wasted from the hip. With `scopeFire: 'release'` it waits for the finger as well: one thumb
 * raises the telescope, aims with it and lets go to shoot.
 */
export type AimOnFirePolicy = 'raise' | 'scope-first';

export function aimPolicy(def: Pick<WeaponDef, 'class' | 'scope'> & { aimOnFire?: AimOnFirePolicy }): AimOnFirePolicy {
  if (def.aimOnFire) return def.aimOnFire;
  return def.scope || def.class === 'SNIPER' ? 'scope-first' : 'raise';
}

/** Aim fraction at which a held scope-first shot is released: the picture in the telescope is there. */
export const SCOPE_READY = 0.95;
/** Longest a scope-first shot is held back (s), whatever happens to the aim. */
export const MAX_HOLD = 0.45;
/** After a shot by letting go the telescope stays up for a moment, to see where it went (s). */
export const LINGER = 0.4;

export interface AimFrame {
  dt: number;
  /** Any fire control held (button, trigger, key). */
  fire: boolean;
  /** Any aim control physically held. */
  adsHeld: boolean;
  /** An aim control was pressed this frame. */
  adsTap: boolean;
  /** Sprint started this frame (cancels toggled and latched aim). */
  sprintStart: boolean;
  /** The weapon changed this frame. */
  swapped: boolean;
  /** The weapon has just been put away: an aim that was switched on is off. */
  stowed?: boolean;
  /** Current aim fraction of the weapon from the simulation (0 hip … 1 aimed). */
  adsT: number;
  /** False while dead, sliding, mantling and the like: nothing aims, nothing is held back. */
  canAim: boolean;
}

export interface AimOut {
  ads: boolean;
  fire: boolean;
  /** Why the weapon is aimed (for the HUD and tests). */
  source: 'none' | 'manual' | 'fire' | 'latched';
  /** The telescope is up and the shot waits for the finger to let go. */
  waiting: boolean;
}

export class AimController {
  /** Toggle-mode aim state. */
  toggled = false;
  /** Aim kept up after firing ('stay'). */
  latched = false;
  /** Aim raised by the fire control. */
  fireAim = false;
  private prevFire = false;
  private toggledAtPress = false;
  /** A shot through a telescope that is held back, for how long, and whether the finger has let go of it. */
  private hold = false;
  private holdT = 0;
  private due = false;
  private off = false;
  private linger = 0;

  reset(): void {
    this.toggled = this.latched = this.fireAim = this.prevFire = this.hold = this.due = this.off = false;
    this.holdT = this.linger = 0;
  }

  step(p: AimPrefs, f: AimFrame, policy: AimOnFirePolicy): AimOut {
    const pressed = f.fire && !this.prevFire;
    const released = !f.fire && this.prevFire;
    this.prevFire = f.fire;
    const autoAim = p.aimOnFire || p.adsMode === 'fire';
    // ---- manual aim
    if (p.adsMode !== 'toggle') this.toggled = false;
    if (f.adsTap) {
      if (this.latched) {
        // a tap on aim puts a weapon kept up after firing down again
        this.latched = false;
        this.toggled = false;
      } else if (p.adsMode === 'toggle') this.toggled = !this.toggled;
    }
    if (f.sprintStart) {
      this.toggled = false;
      this.latched = false;
    }
    if (f.swapped) this.latched = false;
    if (f.stowed) this.latched = this.toggled = false;
    // running off, another weapon or sights raised by hand call a waiting shot off; the finger that still lies on the button does not fire
    if ((this.hold || this.due) && (f.sprintStart || f.swapped || (f.adsTap && this.toggled))) {
      this.hold = this.due = this.fireAim = false;
      this.off = f.fire;
    }
    if (f.sprintStart || f.swapped) this.linger = 0;
    const byRelease = p.scopeFire === 'release';
    const manualNow = () => (p.adsMode === 'hold' ? f.adsHeld : p.adsMode === 'toggle' ? this.toggled : false);
    // ---- fire raises the weapon
    if (pressed) {
      this.toggledAtPress = this.toggled;
      if (autoAim) {
        this.fireAim = true;
        const aimedAlready = manualNow() || this.latched || (!byRelease && f.adsT >= SCOPE_READY);
        this.hold = policy === 'scope-first' && !aimedAlready && f.canAim;
        this.holdT = this.linger = 0;
        this.due = false;
      }
    }
    if (pressed || released) this.off = false;
    if (released) {
      // a tap that was over before the telescope was up still gets its shot
      if (this.hold) {
        this.due = true;
        this.holdT = 0;
      }
      if (this.fireAim) {
        if (p.afterFire === 'stay') this.latched = true;
        else if (p.afterFire === 'previous') this.toggled = this.toggledAtPress;
      }
      this.fireAim = false;
      this.hold = false;
    }
    if (!autoAim) {
      this.fireAim = false;
      this.hold = this.due = false;
    }
    const up = f.adsT >= SCOPE_READY || !f.canAim;
    let shot = false;
    this.linger = Math.max(0, this.linger - f.dt);
    if (this.hold || this.due) this.holdT += f.dt;
    if (this.hold && !byRelease && (up || this.holdT >= MAX_HOLD)) this.hold = false;
    if (this.due && (up || this.holdT >= MAX_HOLD)) {
      this.due = false;
      shot = true;
      this.linger = LINGER;
    }
    const manual = manualNow();
    const byFire = (this.fireAim && f.fire) || this.due || shot || this.linger > 0;
    const ads = f.canAim && (manual || this.latched || byFire);
    const source: AimOut['source'] = !ads ? 'none' : manual ? 'manual' : this.latched ? 'latched' : 'fire';
    return { ads, fire: shot || (f.fire && !this.hold && !this.off), source, waiting: this.hold && byRelease && up && f.canAim };
  }
}

/** Stance requests from taps and holds; the simulation decides what actually fits. */
export interface StanceFrame {
  crouchTap: boolean;
  crouchHeld: boolean;
  proneTap: boolean;
  proneHeld: boolean;
  jumpTap: boolean;
  sprintStart: boolean;
  /** Crouch / prone are toggles (tap) rather than held. */
  toggle: boolean;
}

export class StanceController {
  crouch = false;
  prone = false;

  reset(): void {
    this.crouch = this.prone = false;
  }

  step(f: StanceFrame): { crouch: boolean; prone: boolean } {
    if (f.toggle) {
      if (f.proneTap) {
        this.prone = !this.prone;
        if (this.prone) this.crouch = false;
      }
      if (f.crouchTap) {
        // from prone, crouch gets you up to a crouch
        if (this.prone) {
          this.prone = false;
          this.crouch = true;
        } else this.crouch = !this.crouch;
      }
    } else {
      this.crouch = f.crouchHeld;
      if (f.proneTap) this.prone = !this.prone; // prone stays a toggle: nobody holds a key to stay down
      if (f.crouchTap && this.prone) this.prone = false;
    }
    // jumping and sprinting get you up
    if (f.jumpTap || f.sprintStart) {
      this.prone = false;
      if (f.toggle) this.crouch = false;
    }
    return { crouch: this.crouch || f.crouchHeld, prone: this.prone };
  }
}

// ----------------------------------------------------------------------------- bindings

export type Action =
  | 'fwd' | 'back' | 'left' | 'right'
  | 'jump' | 'crouch' | 'prone' | 'sprint'
  | 'fire' | 'ads' | 'reload' | 'swap' | 'slot1' | 'slot2' | 'melee' | 'zoom'
  | 'throw' | 'nextNade' | 'heal' | 'nextMed' | 'plate'
  | 'interact' | 'inspect' | 'stow' | 'lamp' | 'perspective' | 'map' | 'scoreboard' | 'pause';

export const ACTIONS: { id: Action; label: string; group: 'Movement' | 'Combat' | 'Gear' | 'Other' }[] = [
  { id: 'fwd', label: 'Move forward', group: 'Movement' },
  { id: 'back', label: 'Move back', group: 'Movement' },
  { id: 'left', label: 'Move left', group: 'Movement' },
  { id: 'right', label: 'Move right', group: 'Movement' },
  { id: 'sprint', label: 'Sprint', group: 'Movement' },
  { id: 'jump', label: 'Jump / mantle', group: 'Movement' },
  { id: 'crouch', label: 'Crouch / slide', group: 'Movement' },
  { id: 'prone', label: 'Prone', group: 'Movement' },
  { id: 'fire', label: 'Fire', group: 'Combat' },
  { id: 'ads', label: 'Aim down sights', group: 'Combat' },
  { id: 'reload', label: 'Reload', group: 'Combat' },
  { id: 'swap', label: 'Next weapon', group: 'Combat' },
  { id: 'slot1', label: 'Primary weapon', group: 'Combat' },
  { id: 'slot2', label: 'Secondary weapon', group: 'Combat' },
  { id: 'melee', label: 'Melee', group: 'Combat' },
  { id: 'zoom', label: 'Scope magnification', group: 'Combat' },
  { id: 'inspect', label: 'Inspect weapon', group: 'Combat' },
  { id: 'stow', label: 'Put weapon away / take it up', group: 'Combat' },
  { id: 'lamp', label: 'Lamp (dark maps; hold: lamp in hand)', group: 'Combat' },
  { id: 'throw', label: 'Throw grenade (hold to aim)', group: 'Gear' },
  { id: 'nextNade', label: 'Next grenade type', group: 'Gear' },
  { id: 'heal', label: 'Use medicine', group: 'Gear' },
  { id: 'nextMed', label: 'Next medical item', group: 'Gear' },
  { id: 'plate', label: 'Insert armour plate', group: 'Gear' },
  { id: 'interact', label: 'Interact / pick up', group: 'Other' },
  { id: 'perspective', label: 'First / third person', group: 'Other' },
  { id: 'map', label: 'Map', group: 'Other' },
  { id: 'scoreboard', label: 'Scoreboard', group: 'Other' },
  { id: 'pause', label: 'Pause', group: 'Other' },
];

export type Binds = Record<Action, string[]>;

/** Key codes are KeyboardEvent.code; mouse buttons Mouse0..4; the wheel WheelUp / WheelDown. */
export const KBM_BINDS: Binds = {
  fwd: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft'],
  jump: ['Space'],
  crouch: ['KeyC', 'ControlLeft'],
  prone: ['KeyZ'],
  fire: ['Mouse0'],
  ads: ['Mouse2'],
  reload: ['KeyR'],
  swap: ['KeyQ', 'WheelUp', 'WheelDown'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  melee: ['KeyE'],
  zoom: ['KeyB'],
  inspect: ['KeyI'],
  stow: ['KeyX'],
  lamp: ['KeyL'],
  throw: ['KeyG'],
  nextNade: ['Digit3'],
  heal: ['KeyH'],
  nextMed: ['Digit4'],
  plate: ['KeyT'],
  interact: ['KeyF'],
  perspective: ['KeyV'],
  map: ['KeyM'],
  scoreboard: ['Tab'],
  pause: ['Escape', 'KeyP'],
};

/**
 * Laptop without a mouse: the touchpad aims; a tap or click fires (hold the click for automatic
 * fire) and E fires too, so the left hand can shoot while the right finger aims. Aim is a
 * two-finger tap (right click) or X, as a toggle.
 */
export const TOUCHPAD_BINDS: Binds = {
  ...KBM_BINDS,
  fire: ['Mouse0', 'KeyE'],
  ads: ['Mouse2', 'KeyX'],
  melee: ['KeyG'],
  throw: ['KeyB'],
  zoom: ['KeyN'],
  stow: ['KeyY'],
};

export const DEFAULT_BINDS: Record<'kbm' | 'touchpad', Binds> = { kbm: KBM_BINDS, touchpad: TOUCHPAD_BINDS };

/** Defaults plus the player's changes. A key the player put somewhere is taken off the defaults of other actions. */
export function resolveBinds(profile: 'kbm' | 'touchpad', overrides?: Partial<Binds>): Binds {
  const out = { ...DEFAULT_BINDS[profile] };
  if (!overrides) return out;
  const taken = new Set<string>();
  for (const a of ACTIONS) if (Array.isArray(overrides[a.id])) for (const c of overrides[a.id]!) taken.add(c);
  for (const a of ACTIONS) out[a.id] = Array.isArray(overrides[a.id]) ? [...overrides[a.id]!] : out[a.id].filter((c) => !taken.has(c));
  return out;
}

/**
 * Puts `code` on `action` (as its first key, replacing the old first key) and takes it off any
 * other action. Returns the new table and the action that lost the key, if any.
 */
export function rebind(binds: Binds, action: Action, code: string): { binds: Binds; displaced: Action | null } {
  const out = {} as Binds;
  let displaced: Action | null = null;
  for (const a of ACTIONS) {
    const list = binds[a.id].filter((c) => c !== code || a.id === action);
    if (a.id !== action && list.length !== binds[a.id].length) displaced = a.id;
    out[a.id] = list;
  }
  const mine = out[action].filter((c) => c !== code);
  out[action] = [code, ...mine.slice(1)];
  return { binds: out, displaced };
}

/** Readable name of a key code for the settings screen. */
export function keyLabel(code: string): string {
  const m: Record<string, string> = {
    Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
    WheelUp: 'Wheel up', WheelDown: 'Wheel down', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift',
    ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Alt Gr', Escape: 'Esc', Tab: 'Tab',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps',
  };
  if (m[code]) return m[code]!;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

/**
 * Standard-mapping gamepad buttons per action (-1 = none). Sticks: left moves, right looks.
 * `PAD_HOLD + n` means holding button n (0.35 s); a button with a tap and a hold action fires the
 * tap when it is let go early. `interact` has no button of its own: reload does it while the game
 * offers an interaction. Behind a scope that can be turned, D-pad left and right turn it (input.ts).
 */
export type PadBinds = Record<Action, number>;
export const PAD_HOLD = 100;
export const PAD_HOLD_TIME = 0.35;
export const PAD_BINDS: PadBinds = {
  fwd: -1, back: -1, left: -1, right: -1,
  jump: 0, crouch: 1, reload: 2, swap: 3,
  heal: 4, throw: 5, ads: 6, fire: 7,
  scoreboard: 8, pause: 9, sprint: 10, melee: 11,
  plate: 12, prone: 13, nextNade: 14, nextMed: 15,
  map: PAD_HOLD + 12, inspect: PAD_HOLD + 14, lamp: PAD_HOLD + 13, stow: PAD_HOLD + 3, perspective: PAD_HOLD + 15,
  interact: -1, slot1: -1, slot2: -1, zoom: -1,
};
export const PAD_BUTTON_LABEL = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
export function padLabel(i: number): string {
  if (i < 0) return 'none';
  return i >= PAD_HOLD ? `${PAD_BUTTON_LABEL[i - PAD_HOLD] ?? '?'} (hold)` : (PAD_BUTTON_LABEL[i] ?? '?');
}

export function resolvePadBinds(overrides?: Partial<PadBinds>): PadBinds {
  const out = { ...PAD_BINDS };
  if (!overrides) return out;
  const taken = new Set<number>();
  for (const a of ACTIONS) if (typeof overrides[a.id] === 'number' && overrides[a.id]! >= 0) taken.add(overrides[a.id]!);
  for (const a of ACTIONS) {
    if (typeof overrides[a.id] === 'number') out[a.id] = overrides[a.id]!;
    else if (taken.has(out[a.id])) out[a.id] = -1;
  }
  return out;
}

/** Moves a gamepad button to an action; the action that had it loses it. */
export function rebindPad(binds: PadBinds, action: Action, button: number): { binds: PadBinds; displaced: Action | null } {
  const out = { ...binds };
  let displaced: Action | null = null;
  for (const a of ACTIONS) if (a.id !== action && out[a.id] === button) {
    out[a.id] = -1;
    displaced = a.id;
  }
  out[action] = button;
  return { binds: out, displaced };
}

// ----------------------------------------------------------------------------- devices

export interface DeviceInfo {
  /** Primary pointer is coarse (finger). */
  coarse: boolean;
  /** Touch points reported by the browser. */
  touchPoints: number;
  /** A phone or tablet user agent. */
  mobileUA: boolean;
  /** A gamepad was used most recently. */
  padActive: boolean;
}

/**
 * Profile for 'auto': a controller in use wins, then touch on phones and tablets (and touch-first
 * devices), else keyboard and mouse. A laptop touchpad cannot be told apart from a mouse in the
 * browser, so that profile is chosen in the settings.
 */
export function detectProfile(d: DeviceInfo): InputProfile {
  if (d.padActive) return 'gamepad';
  if (d.mobileUA || (d.coarse && d.touchPoints > 0)) return 'touch';
  return 'kbm';
}

// ----------------------------------------------------------------------------- touch stick

export interface StickConf {
  /** floating: the stick appears where the thumb lands (left part of the screen); fixed: it stays put. */
  mode: 'floating' | 'fixed';
  /** Centre of the resting / fixed stick, from the left and bottom edges (CSS px). */
  x: number;
  y: number;
  /** Diameter of the ring (CSS px). */
  size: number;
  /** Dead zone as a share of full travel. */
  dead: number;
  /** >1 reaches full speed with a shorter push. */
  sens: number;
  /** Push past the ring to sprint; push further up and let go to lock sprint. */
  sprint: boolean;
}

export const STICK_DEFAULT: StickConf = { mode: 'floating', x: 122, y: 112, size: 128, dead: 0.08, sens: 1, sprint: true };

/**
 * A controller's stick. The dead zone is round and so is the edge, and `curve` bends only how far, never where to: the view goes exactly where
 * the thumb points, slowly near the middle for fine aim. (Each axis for itself would pull every slant towards the nearest straight line.)
 */
export function padStick(x: number, y: number, curve = 1, dead = 0.14, full = 0.97): { x: number; y: number } {
  const l = Math.hypot(x, y);
  if (l <= dead) return { x: 0, y: 0 };
  const k = Math.min(1, (l - dead) / (full - dead)) ** curve / l;
  return { x: x * k, y: y * k };
}

/** Stick vector from a thumb offset: circular clamp (no faster diagonals), dead zone, sprint flags. */
export function stickVector(dx: number, dy: number, c: Pick<StickConf, 'size' | 'dead' | 'sens' | 'sprint'>): { x: number; y: number; sprint: boolean; lock: boolean; knobX: number; knobY: number } {
  const r = (c.size * 0.43) / Math.max(0.5, c.sens);
  const l = Math.hypot(dx, dy);
  const k = l > r ? r / l : 1;
  let mag = Math.min(1, l / r);
  mag = mag <= c.dead ? 0 : (mag - c.dead) / (1 - c.dead);
  const ux = l > 1e-6 ? dx / l : 0, uy = l > 1e-6 ? dy / l : 0;
  const up = -uy; // screen y grows downwards
  return {
    x: ux * mag,
    y: up * mag,
    sprint: c.sprint && l > r * 1.45 && up > 0.75,
    lock: c.sprint && l > r * 2.3 && up > 0.85,
    knobX: dx * k,
    knobY: dy * k,
  };
}
