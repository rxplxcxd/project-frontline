import { CARRY, MED_IDS, MEDS, THROW_IDS, THROWS, type GearId } from '@frontline/game-core';
import type { Settings } from '../core/store';
import { onView, view } from '../core/viewport';
import { activeSlot, buildFace, buttonRect, TOUCH_BUTTONS, type ButtonFace, type TouchButtonDef, type TouchLayoutSlot } from '../ui/touchLayout';
import { h } from '../ui/dom';
import { itemIcon, type HudItems, type WeaponInfo } from '../ui/hud';
import { ammoState } from '../ui/hud/cards';
import { icon } from '../ui/icons';
import '../ui/hud/touch.css';
import { uiState } from '../ui/uiState';
import { detectProfile, PAD_HOLD, PAD_HOLD_TIME, resolveBinds, resolvePadBinds, padStick, stickVector, type Action, type Binds, type InputProfile, type PadBinds } from './controls';
import { isPlayStation, type PromptSource } from '../ui/hud/prompts';

/** Raw control state for one frame. Aim and stance toggles are resolved by AimController / StanceController. */
export interface Buttons {
  fwd: number;
  right: number;
  jump: boolean;
  jumpTap: boolean;
  crouchHeld: boolean;
  crouchTap: boolean;
  proneHeld: boolean;
  proneTap: boolean;
  sprint: boolean;
  /** The sprint control itself is held, whatever auto sprint makes of it: behind a scope it holds the breath. */
  breath: boolean;
  /** Sprint locked on (touch stick lock, sprint toggle button). */
  sprintLock: boolean;
  adsHeld: boolean;
  adsTap: boolean;
  fire: boolean;
  reload: boolean;
  swap: boolean;
  slot: number; // -1 none
  melee: boolean;
  /** Turn the glass before the eye to its next step (round and round), or one up or down. */
  zoom: 'next' | 'more' | 'less' | null;
  /** Turn it smoothly: how many doublings, down with a minus. */
  turn: number;
  inspect: boolean;
  /** The weapon away, or back. */
  stow: boolean;
  /** Weapon light on or off. */
  lamp: boolean;
  /** Its button is held down. */
  lampHeld: boolean;
  /** Scoreboard held (keyboard Tab, gamepad Back): shown while held. */
  scoreboard: boolean;
  /** Scoreboard button tapped (touch): opens it, the next tap closes it. */
  scoreboardTap: boolean;
  pause: boolean;
  perspective: boolean;
  interact: boolean;
  /** … and as long as it is held down: for what takes a while. */
  interactHeld: boolean;
  /** Grenade control held: ready it (and aim); letting go throws. */
  throwHeld: boolean;
  /** Put a readied grenade away. */
  cancel: boolean;
  /** Next grenade type, or a type picked from the tray (index into THROW_IDS, -1 none). */
  nextNade: boolean;
  pickNade: number;
  /** Use medicine; next medical item, or one picked from the tray (index into MED_IDS, -1 none). */
  heal: boolean;
  nextMed: boolean;
  pickMed: number;
  plate: boolean;
  /** Toggle the full-screen map (large maps). */
  map: boolean;
  /** Device that gave the latest input (decides which aim preferences apply). */
  device: InputProfile;
}

/** One or more fingers on a button. */
interface Press {
  id: string;
  touches: Set<number>;
}

/**
 * Unified input: keyboard and mouse or touchpad (pointer lock, rebindable), gamepad (standard
 * mapping, rebindable) and touch (layout from the HUD editor, any number of fingers at once).
 * Look deltas are in radians and already sensitivity-scaled.
 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  lookX = 0;
  lookY = 0;
  locked = false;
  private touchBuilt = false;
  private touchWanted = false;
  private gpPrev: boolean[] = [];
  private gpDown: number[] = [];
  private gpHeld: boolean[] = [];
  private gpTapped: boolean[] = [];
  private gpTime = 0;
  private padId = '';
  private bindTable!: Binds;
  private lastDevice: InputProfile;
  enabled = false;
  onPointerLockChange: ((locked: boolean) => void) | null = null;
  /** The browser refused pointer lock (no recent user gesture). */
  onLockDenied: (() => void) | null = null;
  /** A touch button went down (for sounds and haptics in the game). */
  onTouchButton: ((id: string) => void) | null = null;
  touchUi: HTMLElement | null = null;
  private codeToActions = new Map<string, Action[]>();
  private pad: PadBinds;
  // ---- touch state
  private stickEl: HTMLElement | null = null;
  private knobEl: HTMLElement | null = null;
  private lockEl: HTMLElement | null = null;
  private stickId: number | null = null;
  private stickStart = { x: 0, y: 0 };
  private stickMove = { x: 0, y: 0 };
  private stickSprint = false;
  private stickLockArmed = false;
  private sprintLocked = false;
  /** Fingers turning the view, with their last position and the look speed of where they started. */
  private lookTouches = new Map<number, { x: number; y: number; k: number }>();
  private presses = new Map<string, Press>();
  private toggles = new Set<string>();
  private btnEls = new Map<string, HTMLElement>();
  /** Where the buttons were placed (CSS px), so the HUD can keep markers readable around them. */
  private areas: { el: HTMLElement; left: number; top: number; w: number; h: number }[] = [];
  private faces = new Map<string, ButtonFace>();
  /** Fire buttons set to toggle that are firing, and shots of the release mode waiting for a frame. */
  private fireLatch = new Set<string>();
  private fireOnce = 0;
  private pressAt = new Map<string, number>();
  private tray: HTMLElement | null = null;
  private trayFor = '';
  private trayT = 0;
  private picks = { nade: -1, med: -1 };
  private counts: Partial<Record<GearId, number>> = {};
  private sel = { nade: 0, med: -1 };
  private slot: TouchLayoutSlot | null = null;
  private context = { interact: '', interactIcon: '', tpp: false, throwing: false };
  private gestureBlock = (e: Event): void => {
    if (this.enabled) e.preventDefault();
  };

  constructor(private canvas: HTMLCanvasElement, private settings: Settings) {
    this.pad = resolvePadBinds(settings.padBinds);
    this.lastDevice = detectProfile({
      coarse: matchMedia('(pointer: coarse)').matches,
      touchPoints: navigator.maxTouchPoints || 0,
      mobileUA: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent),
      padActive: false,
    });
    this.refreshBinds();
    // an overlay that takes the screen takes the controls with it: hide them and let go of every
    // finger on them, so nothing stays pressed underneath (and fires when the overlay closes)
    uiState.onChange(() => {
      if (uiState.rules.controls !== 'all') this.releaseTouches();
      this.applyTouchVisibility();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const t = (e.target as HTMLElement)?.tagName;
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.noteDesktop();
      if (this.enabled && this.codeToActions.has(e.code) && e.code !== 'Escape') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.touchActive) {
        this.requestLock();
        return;
      }
      if (this.touchActive) return;
      this.keys.add('Mouse' + e.button);
      this.pressed.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', (e) => this.keys.delete('Mouse' + e.button));
    window.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      if (this.falseMove(e.movementX, e.movementY)) return;
      this.noteDesktop();
      const st = this.settings;
      const k = 0.0022 * st.sens * (this.profile === 'touchpad' ? st.touchpadSens : 1);
      this.lookX += e.movementX * k * st.sensX;
      this.lookY += e.movementY * k * st.sensY * (st.invertY ? -1 : 1);
    });
    window.addEventListener('wheel', (e) => {
      if (!this.enabled || !this.locked || e.deltaY === 0) return;
      // a notch of a wheel is 100 or 120, a touchpad sends many small ones
      if (this.scope) this.notches += Math.max(-1, Math.min(1, -e.deltaY / 100));
      else this.pressed.add(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
    }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.lockedAt = performance.now();
      else this.keys.clear();
      this.onPointerLockChange?.(this.locked);
    });
    // iOS Safari pinch / rotate gestures must not zoom the page while playing
    document.addEventListener('gesturestart', this.gestureBlock, { passive: false });
    document.addEventListener('gesturechange', this.gestureBlock, { passive: false });
  }

  /** The profile whose aim preferences and bindings apply now. */
  get profile(): InputProfile {
    const p = this.settings.inputProfile;
    return p && p !== 'auto' ? p : this.lastDevice;
  }

  /** On-screen touch controls are in use. */
  get touchActive(): boolean {
    return this.touchBuilt && this.profile === 'touch';
  }

  private noteDesktop(): void {
    if (this.lastDevice === 'touch' || this.lastDevice === 'gamepad') {
      this.lastDevice = 'kbm';
      this.applyTouchVisibility();
    }
  }

  private noteTouch(): void {
    if (this.lastDevice !== 'touch') {
      this.lastDevice = 'touch';
      this.applyTouchVisibility();
    }
  }

  /** Re-reads key and gamepad bindings from the settings. */
  refreshBinds(): void {
    const prof = this.profile === 'touchpad' ? 'touchpad' : 'kbm';
    const binds = (this.bindTable = resolveBinds(prof, this.settings.binds?.[prof]));
    this.codeToActions.clear();
    for (const [a, codes] of Object.entries(binds) as [Action, string[]][]) {
      for (const c of codes) {
        const l = this.codeToActions.get(c) ?? [];
        l.push(a);
        this.codeToActions.set(c, l);
      }
    }
    this.pad = resolvePadBinds(this.settings.padBinds);
    document.documentElement.dataset.input = this.profile;
  }

  /** What the HUD needs to draw prompts for the device in use. */
  get prompts(): PromptSource {
    return { device: this.profile, binds: this.bindTable, pad: this.pad, ps: isPlayStation(this.padId) };
  }

  /**
   * Some browsers report one wild jump when they catch the mouse, or in the middle of a slow movement when they put the pointer back. A quick flick
   * is just as long (a fast mouse travels a thousand counts in one picture), but it comes from somewhere: it is never cut short.
   */
  private falseMove(x: number, y: number): boolean {
    const now = performance.now(), last = this.lastMove, far = Math.hypot(x, y) > 400;
    const slow = now - last.t < 60 && Math.hypot(last.x, last.y) < 60, back = x * last.x + y * last.y < 0;
    if (far && (now - this.lockedAt < 150 || (slow && back))) return true;
    this.lastMove = { x, y, t: now };
    return false;
  }
  private lastMove = { x: 0, y: 0, t: -1e9 };
  private lockedAt = -1e9;

  /**
   * Pointer lock needs a fresh user gesture. After an async step (e.g. joining a server)
   * the browser may refuse; then `onLockDenied` lets the UI ask for a click, and the next
   * click on the canvas retries (see mousedown).
   */
  requestLock(): void {
    if (this.touchActive || this.locked) return;
    const c = this.canvas as HTMLCanvasElement & { requestPointerLock: (o?: unknown) => Promise<void> | void };
    const denied = (): void => this.onLockDenied?.();
    const plain = (): void => {
      try {
        const r = c.requestPointerLock();
        if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(denied);
      } catch {
        denied();
      }
    };
    try {
      // unadjustedMovement (raw input) is not supported everywhere: fall back to plain lock
      const r = c.requestPointerLock({ unadjustedMovement: true });
      if (r && typeof (r as Promise<void>).catch === 'function') {
        (r as Promise<void>).catch((e: unknown) => (e instanceof DOMException && e.name === 'NotAllowedError' ? denied() : plain()));
      }
    } catch {
      plain();
    }
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ------------------------------------------------------------------------------ touch UI

  /** Where one carries a bag, the button beside the pause opens that instead of the scoreboard. */
  set bag(on: boolean) {
    this.bagWanted = on;
    const b = this.btnEls.get('score');
    if (!b) return;
    b.setAttribute('aria-label', on ? 'Bag' : 'Scoreboard');
    b.querySelector('.ico')?.replaceWith(icon(on ? 'x-pack' : 'menu'));
  }
  private bagWanted = false;

  /** The touch MAP button exists only where a full-screen map does (large maps). */
  showMapButton(on: boolean): void {
    this.mapWanted = on;
    const b = this.touchUi?.querySelector<HTMLElement>('.tbtn[data-id="map"]');
    if (on && !b) this.makeMapBtn?.();
    if (!on) b?.remove();
  }
  private makeMapBtn: (() => void) | null = null;
  private mapWanted = false;

  /** Re-applies layout, size and opacity after a settings change. */
  relayoutTouch(): void {
    document.documentElement.style.setProperty('--touch-s', String(this.settings.touchLayout));
    document.documentElement.style.setProperty('--touch-op', String(this.settings.touchOpacity ?? 0.85));
    if (!this.touchUi) return;
    const root = this.touchUi.parentElement;
    const display = this.touchUi.style.display;
    this.touchUi.remove();
    this.touchUi = null;
    this.btnEls.clear();
    this.areas = [];
    this.faces.clear();
    this.presses.clear();
    this.fireLatch.clear();
    this.lookTouches.clear();
    this.closeTray();
    this.stickId = null;
    if (root) this.buildTouch(root);
    if (this.touchUi) (this.touchUi as HTMLElement).style.display = display;
  }

  /** What the glass before the eye magnifies right now, where it can be turned ('' where not). While it can, the wheel and the D-pad turn it. */
  private scope = '';
  setScope(text: string): void {
    if (text === this.scope) return;
    this.scope = text;
    const el = this.btnEls.get('zoom');
    if (!el) return;
    el.classList.toggle('hidden', !text);
    const tl = el.querySelector('.tl');
    if (tl && text) tl.textContent = text;
  }

  /** Shows the context buttons the game currently offers (interaction, camera switch, cancel a throw). */
  setContext(interact: string, interactIcon: string, tpp: boolean, throwing = false): void {
    const c = this.context;
    if (interact === c.interact && tpp === c.tpp && interactIcon === c.interactIcon && throwing === c.throwing) return;
    this.context = { interact, interactIcon, tpp, throwing };
    const ib = this.btnEls.get('interact');
    if (ib) {
      ib.classList.toggle('hidden', !interact);
      const tl = ib.querySelector('.tl');
      if (tl) tl.textContent = interact || 'Use';
      ib.querySelector('.ico')?.replaceWith(icon(interactIcon || 'x-hand'));
    }
    this.btnEls.get('perspective')?.classList.toggle('hidden', !tpp);
    this.btnEls.get('cancel')?.classList.toggle('hidden', !throwing);
  }

  /** The weapon light: whether the place is dark enough for one, and whether it is on. */
  setLamp(dark: boolean, on: boolean): void {
    if (dark === this.dark && on === this.lampOn) return;
    this.dark = dark;
    this.lampOn = on;
    const b = this.btnEls.get('lamp');
    b?.classList.toggle('hidden', !dark);
    b?.classList.toggle('active', on);
  }
  private dark = false;
  private lampOn = false;

  /** A marker at this point would sit on a touch button. */
  underButton(x: number, y: number): boolean {
    return this.touchActive && this.areas.some((a) => x > a.left - 6 && x < a.left + a.w + 6 && y > a.top - 4 && y < a.top + a.h + 14 && !a.el.classList.contains('hidden'));
  }

  /** Lights toggle-like buttons from the resolved aim / stance state. */
  setTouchState(s: { ads: boolean; crouch: boolean; prone: boolean; sprint: boolean }): void {
    if (!this.touchBuilt) return;
    const lit = (id: string, on: boolean) => this.btnEls.get(id)?.classList.toggle('on', on);
    lit('ads', s.ads);
    lit('crouch', s.crouch);
    lit('prone', s.prone);
    lit('sprint', s.sprint || this.sprintLocked || this.toggles.has('sprint'));
    for (const id of ['fire', 'fireL']) lit(id, this.fireLatch.has(id));
    this.lockEl?.classList.toggle('on', this.sprintLocked);
  }

  private guise: Readonly<Record<string, string>> | null = null;
  private readonly plain = new Map<string, Node>();
  /** Other pictures on the fighting buttons for as long as they do something else (Prop Hunt); null: their own again. */
  setGuise(pics: Readonly<Record<string, string>> | null): void {
    if (pics === this.guise || !this.touchBuilt) return;
    for (const [id, was] of this.plain) this.btnEls.get(id)?.querySelector('.ico')?.replaceWith(was);
    this.plain.clear();
    this.guise = pics;
    for (const [id, pic] of Object.entries(pics ?? {})) {
      const ico = this.btnEls.get(id)?.querySelector('.ico');
      if (!ico) continue;
      this.plain.set(id, ico);
      ico.replaceWith(icon(pic));
    }
  }

  private fireSays = 'a-fire';
  /** Weapon cards; the magazine of the weapon in hand also drives the ring of the fire buttons. */
  setSlots(slots: WeaponInfo[]): void {
    for (let i = 0; i < 2; i++) {
      const el = this.btnEls.get(`slot${i + 1}`);
      const w = slots[i];
      if (!el) continue;
      el.classList.toggle('hidden', !w);
      if (!w) continue;
      el.classList.toggle('active', w.active);
      this.faces.get(`slot${i + 1}`)?.weapon?.set(w);
    }
    const ui = this.touchUi;
    const w = slots.find((x) => x.active);
    if (!ui || !w) return;
    const f = w.reload >= 0 ? w.reload : w.magSize > 0 ? w.mag / w.magSize : 1;
    const v = f.toFixed(3);
    if (ui.style.getPropertyValue('--mag') !== v) ui.style.setProperty('--mag', v);
    const st = ammoState(w.mag, w.magSize);
    // with a blade, or with nothing in the hands, the fire buttons strike
    const says = w.magSize > 0 && !w.away ? 'a-fire' : 'a-melee';
    if (says !== this.fireSays && !this.guise) {
      this.fireSays = says;
      for (const id of ['fire', 'fireL']) this.btnEls.get(id)?.querySelector('.ico')?.replaceWith(icon(says));
    }
    ui.classList.toggle('reloading', w.reload >= 0);
    ui.classList.toggle('low-mag', st === 'low' && w.reload < 0);
    ui.classList.toggle('no-mag', st === 'empty' && w.reload < 0);
  }

  /** Grenade, medicine and plate buttons, and what the trays offer. `sel.med` -1 = chosen by the wound. */
  setItems(items: HudItems, counts: Partial<Record<GearId, number>>, sel: { nade: number; med: number }): void {
    this.faces.get('nade')?.item?.set(items.nade);
    this.faces.get('heal')?.item?.set(items.med);
    this.faces.get('plate')?.item?.set(items.plate);
    this.counts = counts;
    this.sel = sel;
    const kinds = (ids: readonly GearId[]) => ids.filter((id) => (counts[id] ?? 0) > 0).length;
    this.btnEls.get('nade')?.classList.toggle('solo', kinds(THROW_IDS) < 2);
    this.btnEls.get('heal')?.classList.toggle('solo', kinds(MED_IDS) < 2);
    if (this.tray && performance.now() > this.trayT) this.closeTray();
  }

  /** The choice of grenades or medicine above its button. Picking medicine uses it at once. */
  private openTray(kind: 'nade' | 'med', anchor: HTMLElement): void {
    if (this.trayFor === kind) {
      this.closeTray();
      return;
    }
    this.closeTray();
    const ids: readonly GearId[] = kind === 'nade' ? THROW_IDS : MED_IDS;
    const def = (id: GearId): { name: string; note: string } => {
      if (kind === 'nade') return { name: THROWS[id as 'frag'].name, note: '' };
      const m = MEDS[id as 'bandage'];
      return { name: m.name, note: `${m.heal > 0 ? `+${m.heal}` : `+${m.boost!.rate}/s`} · ${m.time.toFixed(1)} s` };
    };
    const el = h('div', { class: 'tray' });
    ids.forEach((id, i) => {
      const n = this.counts[id] ?? 0;
      if (CARRY[id] <= 0 || (n <= 0 && kind === 'med')) return;
      const d = def(id);
      const chosen = kind === 'nade' ? this.sel.nade === i : this.sel.med === i;
      const b = h('button', { class: chosen ? 'sel' : '', disabled: n <= 0 ? 'true' : undefined }, icon(itemIcon(id as 'frag')), h('span', {}, d.name, d.note ? h('small', {}, d.note) : null), h('b', {}, String(n)));
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (n <= 0) return;
        b.classList.add('press');
        this.onTouchButton?.('tray');
        if (kind === 'nade') this.picks.nade = i;
        else {
          this.picks.med = i;
          this.pressed.add('T_heal');
        }
        setTimeout(() => this.closeTray(), 90);
      }, { passive: false });
      el.appendChild(b);
    });
    const r = anchor.getBoundingClientRect();
    el.style.bottom = `${view.h - r.top + 6}px`;
    const ins = view.ins;
    const mid = r.left + r.width / 2;
    el.style.left = `${Math.max(ins.l + 6, Math.min(view.w - ins.r - 164, mid - 79))}px`;
    this.touchUi?.appendChild(el);
    this.tray = el;
    this.trayFor = kind;
    this.trayT = performance.now() + 3500;
  }

  private closeTray(): void {
    this.tray?.remove();
    this.tray = null;
    this.trayFor = '';
  }

  /** Progress rings (0..1, 0 = ready) on buttons such as reload and melee. */
  setCooldown(id: string, f: number): void {
    const el = this.btnEls.get(id);
    if (!el) return;
    // very short waits only flicker
    const v = f > 0.03 ? Math.min(1, f).toFixed(3) : '0';
    if (el.style.getPropertyValue('--cd') !== v) el.style.setProperty('--cd', v);
    el.classList.toggle('cooling', v !== '0');
  }

  /** Lights up a button that would help right now. */
  setNow(id: string, on: boolean): void {
    this.btnEls.get(id)?.classList.toggle('now', on);
  }

  /** Builds the on-screen touch layout from the active layout slot. */
  buildTouch(root: HTMLElement): void {
    this.touchBuilt = true;
    const st = this.settings;
    document.documentElement.style.setProperty('--touch-s', String(st.touchLayout));
    document.documentElement.style.setProperty('--touch-op', String(st.touchOpacity ?? 0.85));
    const ui = document.createElement('div');
    ui.className = `touch${st.touchLabels ? ' touch-labels' : ''}`;
    this.slot = activeSlot(st);
    const stick = this.slot.stick;
    // move stick: ring, knob and the sprint lock above it
    const base = document.createElement('div');
    base.className = `stick ${stick.mode}`;
    base.style.width = base.style.height = `${stick.size}px`;
    const knob = document.createElement('i');
    const lock = document.createElement('b');
    lock.className = 'lock';
    lock.append(icon('s-sprint'));
    base.append(knob, lock);
    ui.appendChild(base);
    this.stickEl = base;
    this.knobEl = knob;
    this.lockEl = lock;
    this.placeStick();
    const ins = view.ins, vw = view.w, vh = view.h;
    for (const def of TOUCH_BUTTONS) {
      const c = this.slot.btn[def.id];
      if (!c?.on) continue;
      const r = buttonRect(def, c, st.touchLayout || 1, this.slot.spacing, vw, vh, ins);
      const el = this.makeButton(def, ui);
      this.areas.push({ el, ...r });
      // anchored to the edge the player placed it against, so another screen size keeps the hand position
      if (c.side === 'l') el.style.left = `${r.left}px`;
      else if (c.side === 'c') el.style.left = `calc(50% + ${Math.round(r.left - vw / 2)}px)`;
      else el.style.right = `${vw - r.left - r.w}px`;
      el.style.bottom = `${vh - r.top - r.h}px`;
      el.style.width = `${r.w}px`;
      el.style.height = `${r.h}px`;
      el.style.setProperty('--bo', String(c.o));
      if (def.context === 'interact') el.classList.toggle('hidden', !this.context.interact);
      if (def.context === 'tpp') el.classList.toggle('hidden', !this.context.tpp);
      if (def.context === 'throw') el.classList.toggle('hidden', !this.context.throwing);
      if (def.context === 'dark') el.classList.toggle('hidden', !this.dark);
      if (def.context === 'scope') el.classList.toggle('hidden', !this.scope);
    }
    // menu buttons live in the top-right corner, clear of the score bar and the thumbs
    const corner = (id: string, ico: string, aria: string, right: number) => {
      const b = this.makeButton({ id, label: aria, name: aria, icon: ico, d: 44, kind: 'tap', side: 'r', x: 0, y: 0, cls: 'corner' }, ui);
      b.style.top = 'calc(8px + var(--safe-t))';
      b.style.right = `calc(${right}px + var(--safe-r))`;
      return b;
    };
    corner('pause', 'pause', 'Pause', 8);
    corner('score', 'menu', 'Scoreboard', 54);
    this.bag = this.bagWanted;
    // created only on large maps (see showMapButton)
    this.makeMapBtn = () => corner('map', 'map', 'Map', 100);
    if (this.mapWanted) this.makeMapBtn();
    root.appendChild(ui);
    this.touchUi = ui;
    if (!this.canvasTouchBound) this.bindCanvasTouch();
    this.applyTouchVisibility();
  }

  private placeStick(): void {
    const s = this.slot?.stick;
    const el = this.stickEl;
    if (!s || !el) return;
    el.style.left = `calc(${s.x - s.size / 2}px + var(--safe-l))`;
    el.style.bottom = `calc(${s.y - s.size / 2}px + var(--safe-b))`;
  }

  private makeButton(def: TouchButtonDef, ui: HTMLElement): HTMLElement {
    const b = document.createElement('div');
    const face = buildFace(b, def);
    this.faces.set(def.id, face);
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', def.name || def.label || def.id);
    const id = def.id;
    const conf = this.slot?.btn[id];
    const isFire = id === 'fire' || id === 'fireL';
    const mode = isFire ? (conf?.mode ?? 'hold') : 'hold';
    const lookK = def.look && this.settings.fireLook ? (conf?.look ?? 1) : 0;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.noteTouch();
      if (face.tab && def.tray && e.target instanceof Node && face.tab.contains(e.target)) {
        this.openTray(def.tray, b);
        this.onTouchButton?.('tray');
        return;
      }
      if (this.tray) this.closeTray();
      let p = this.presses.get(id);
      const first = !p;
      if (!p) this.presses.set(id, (p = { id, touches: new Set() }));
      for (const t of Array.from(e.changedTouches)) {
        p.touches.add(t.identifier);
        // fire and grenade buttons double as a look pad: drag to aim while holding them
        if (lookK > 0) this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY, k: lookK });
      }
      if (first && id === 'zoom') this.zoomTouch = { id: e.changedTouches[0]!.identifier, y: e.changedTouches[0]!.clientY, moved: false };
      if (first) {
        // the zoom button waits: a tap goes on to the next step, drawing it up or down turns the glass
        if (id !== 'zoom') this.pressed.add('T_' + id);
        this.pressAt.set(id, performance.now());
        if (mode === 'toggle') {
          if (this.fireLatch.has(id)) this.fireLatch.delete(id);
          else this.fireLatch.add(id);
        }
        if (def.kind === 'toggle') {
          if (this.toggles.has(id)) this.toggles.delete(id);
          else this.toggles.add(id);
          if (id === 'sprint') this.sprintLocked = false;
        }
        b.classList.add('press');
        this.onTouchButton?.(id);
      }
    }, { passive: false });
    const up = (e: TouchEvent) => {
      e.preventDefault();
      const p = this.presses.get(id);
      for (const t of Array.from(e.changedTouches)) {
        p?.touches.delete(t.identifier);
        this.lookTouches.delete(t.identifier);
        if (this.zoomTouch?.id === t.identifier) {
          if (!this.zoomTouch.moved && e.type === 'touchend') this.pressed.add('T_zoom');
          this.zoomTouch = null;
        }
      }
      if (p && p.touches.size === 0) {
        this.presses.delete(id);
        b.classList.remove('press');
        if (mode === 'release' && e.type === 'touchend') this.fireOnce = 2;
        // holding the card of the weapon in hand shows it off
        if (def.face === 'weapon' && b.classList.contains('active') && performance.now() - (this.pressAt.get(id) ?? 0) > 420) this.pressed.add('T_inspect');
      }
    };
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
    ui.appendChild(b);
    this.btnEls.set(id, b);
    return b;
  }

  private canvasTouchBound = false;
  private bindCanvasTouch(): void {
    this.canvasTouchBound = true;
    // turned round, or the browser found out late how big the screen is
    onView(() => this.relayoutTouch());
    const area = this.canvas;
    area.addEventListener('touchstart', (e) => {
      this.noteTouch();
      if (!this.enabled || !this.touchActive) return;
      if (this.tray) this.closeTray();
      const s = this.slot?.stick;
      const ins = view.ins;
      for (const t of Array.from(e.changedTouches)) {
        let grab = false;
        if (this.stickId === null && s) {
          if (s.mode === 'fixed') grab = Math.hypot(t.clientX - (s.x + ins.l), t.clientY - (view.h - ins.b - s.y)) < s.size * 0.75;
          else grab = t.clientX < view.w * 0.42;
        }
        if (grab && s) {
          this.stickId = t.identifier;
          this.sprintLocked = false;
          if (s.mode === 'fixed') this.stickStart = { x: s.x + ins.l, y: view.h - ins.b - s.y };
          else {
            this.stickStart = { x: t.clientX, y: t.clientY };
            const el = this.stickEl!;
            el.style.left = `${t.clientX - s.size / 2}px`;
            el.style.bottom = `${view.h - t.clientY - s.size / 2}px`;
          }
          this.stickEl?.classList.add('active');
          this.updateStick(t.clientX, t.clientY);
        } else this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY, k: 1 });
      }
      e.preventDefault();
    }, { passive: false });
    const moveHandler = (e: TouchEvent) => {
      if (!this.enabled || !this.touchActive) return;
      const st = this.settings;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) this.updateStick(t.clientX, t.clientY);
        const z = this.zoomTouch;
        if (z?.id === t.identifier && (z.moved || Math.abs(t.clientY - z.y) > 9)) {
          if (z.moved) this.dragged += (z.y - t.clientY) / 80;
          z.moved = true;
          z.y = t.clientY;
        }
        const lt = this.lookTouches.get(t.identifier);
        if (lt) {
          const k = 0.0045 * st.sens * st.touchSens * lt.k;
          this.lookX += (t.clientX - lt.x) * k * st.sensX;
          this.lookY += (t.clientY - lt.y) * k * st.sensY * (st.invertY ? -1 : 1);
          lt.x = t.clientX;
          lt.y = t.clientY;
        }
      }
      e.preventDefault();
    };
    window.addEventListener('touchmove', moveHandler, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          // let go on the lock to keep running forward
          this.sprintLocked = this.stickLockArmed;
          this.stickId = null;
          this.stickMove = { x: 0, y: 0 };
          this.stickSprint = false;
          this.stickLockArmed = false;
          if (this.knobEl) this.knobEl.style.transform = '';
          this.stickEl?.classList.remove('active', 'sprint', 'armed');
          this.placeStick();
        }
        this.lookTouches.delete(t.identifier);
      }
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  }

  private updateStick(x: number, y: number): void {
    const s = this.slot?.stick;
    if (!s) return;
    const v = stickVector(x - this.stickStart.x, y - this.stickStart.y, s);
    this.stickMove = { x: v.x, y: v.y };
    this.stickSprint = v.sprint;
    this.stickLockArmed = v.lock;
    if (this.knobEl) this.knobEl.style.transform = `translate(${v.knobX}px, ${v.knobY}px)`;
    this.stickEl?.classList.toggle('sprint', v.sprint);
    this.stickEl?.classList.toggle('armed', v.lock);
  }

  setTouchVisible(v: boolean): void {
    this.touchWanted = v;
    this.applyTouchVisibility();
  }

  private applyTouchVisibility(): void {
    const rules = uiState.rules;
    const show = this.touchWanted && this.touchActive && rules.controls !== 'none';
    if (this.touchUi) {
      this.touchUi.style.display = show ? '' : 'none';
      // 'own': only the overlay's own button stays (it closes the overlay)
      this.touchUi.classList.toggle('own-only', rules.controls === 'own');
      for (const [id, el] of this.btnEls) el.classList.toggle('own', rules.controls === 'own' && id === rules.own);
    }
    if (!show || rules.controls !== 'all') this.closeTray();
    // lets the HUD rearrange its readouts around the thumb zones (see ui/hud/hud.css)
    document.documentElement.classList.toggle('touch-ui', this.touchActive);
    // Settings → Controls names the profile in use; the tests read it too
    document.documentElement.dataset.input = this.profile;
  }

  // ------------------------------------------------------------------------------ polling

  private gamepad(): Buttons | null {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = pads.find((p) => p && p.connected);
    if (!gp) return null;
    const ax = gp.axes;
    this.padId = gp.id;
    const isTrigger = (i: number) => i === 6 || i === 7;
    const raw = (i: number) => i >= 0 && (isTrigger(i) ? (gp.buttons[i]?.value ?? 0) > 0.3 : !!gp.buttons[i]?.pressed);
    // buttons with a second action on holding: the tap counts when it is let go early
    const now = performance.now() / 1000;
    const holds = new Set<number>();
    for (const v of Object.values(this.pad)) if (v >= PAD_HOLD) holds.add(v - PAD_HOLD);
    for (let i = 0; i < gp.buttons.length; i++) {
      const d = raw(i), was = this.gpPrev[i] ?? false;
      this.gpTapped[i] = false;
      if (d && !was) this.gpDown[i] = now;
      const long = d && now - (this.gpDown[i] ?? now) >= PAD_HOLD_TIME;
      if (!d && was && !this.gpHeld[i]) this.gpTapped[i] = true;
      if (!d) this.gpHeld[i] = false;
      else if (long && !this.gpHeld[i] && holds.has(i)) {
        this.gpHeld[i] = true;
        this.gpTapped[i + PAD_HOLD] = true;
        continue;
      }
      this.gpTapped[i + PAD_HOLD] = false;
    }
    const btn = (i: number) => (i >= PAD_HOLD ? !!this.gpHeld[i - PAD_HOLD] : raw(i));
    const edge = (i: number) => i >= 0 && (i >= PAD_HOLD || holds.has(i) ? !!this.gpTapped[i] : raw(i) && !(this.gpPrev[i] ?? false));
    const walk = padStick(ax[0] ?? 0, ax[1] ?? 0), turn = padStick(ax[2] ?? 0, ax[3] ?? 0, 1.8);
    const anyInput = walk.x !== 0 || walk.y !== 0 || turn.x !== 0 || turn.y !== 0 || gp.buttons.some((b) => b.pressed);
    if (anyInput && this.lastDevice !== 'gamepad') {
      this.lastDevice = 'gamepad';
      this.applyTouchVisibility();
    }
    const m = this.pad;
    const st = this.settings;
    const adsHeld = btn(m.ads);
    // per second, so the turn speed does not depend on the frame rate
    const dt = Math.min(0.05, Math.max(0.001, this.gpTime ? now - this.gpTime : 1 / 60));
    this.gpTime = now;
    const k = (adsHeld ? 1.6 : 3.2) * st.sens;
    this.lookX += turn.x * k * dt * st.sensX;
    this.lookY += turn.y * k * dt * st.sensY * (st.invertY ? -1 : 1);
    const b: Buttons = {
      fwd: -walk.y,
      right: walk.x,
      jump: btn(m.jump),
      jumpTap: edge(m.jump),
      crouchHeld: btn(m.crouch),
      crouchTap: edge(m.crouch),
      proneHeld: btn(m.prone),
      proneTap: edge(m.prone),
      sprint: btn(m.sprint) || (st.autoSprint && -walk.y > 0.85),
      breath: btn(m.sprint),
      sprintLock: false,
      adsHeld,
      adsTap: edge(m.ads),
      fire: btn(m.fire),
      reload: edge(m.reload),
      swap: edge(m.swap),
      slot: edge(m.slot1) ? 0 : edge(m.slot2) ? 1 : -1,
      melee: btn(m.melee),
      zoom: edge(m.zoom) ? 'next' : null,
      turn: 0,
      inspect: edge(m.inspect),
      stow: edge(m.stow),
      lamp: edge(m.lamp),
      lampHeld: btn(m.lamp),
      scoreboard: btn(m.scoreboard),
      scoreboardTap: false,
      pause: edge(m.pause),
      perspective: edge(m.perspective),
      // reload also interacts while the game offers something (it has no button of its own by default)
      interact: m.interact >= 0 ? edge(m.interact) : edge(m.reload),
      interactHeld: btn(m.interact >= 0 ? m.interact : m.reload),
      throwHeld: btn(m.throw),
      cancel: false,
      nextNade: edge(m.nextNade),
      pickNade: -1,
      heal: edge(m.heal),
      nextMed: edge(m.nextMed),
      pickMed: -1,
      plate: edge(m.plate),
      map: edge(m.map),
      device: 'gamepad',
    };
    this.gpPrev = gp.buttons.map((x, i) => (isTrigger(i) ? x.value > 0.3 : x.pressed));
    return b;
  }

  private notches = 0;
  /** How far a finger has drawn the zoom button since the last picture (doublings). */
  private dragged = 0;
  private zoomTouch: { id: number; y: number; moved: boolean } | null = null;
  private padTurn: { way: number; at: number; last: number; turned: boolean } | null = null;

  /** Reads and clears per-frame state. */
  poll(): Buttons {
    const held = (a: Action) => {
      for (const c of this.keysFor(a)) if (this.keys.has(c)) return true;
      return false;
    };
    const tap = (a: Action) => {
      for (const c of this.keysFor(a)) if (this.pressed.has(c)) return true;
      return false;
    };
    const fwd = (held('fwd') ? 1 : 0) - (held('back') ? 1 : 0);
    const right = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
    const st = this.settings;
    const b: Buttons = {
      fwd,
      right,
      jump: held('jump'),
      jumpTap: tap('jump'),
      crouchHeld: held('crouch'),
      crouchTap: tap('crouch'),
      proneHeld: held('prone'),
      proneTap: tap('prone'),
      // auto sprint: always sprint forward; holding sprint then walks
      sprint: st.autoSprint ? fwd > 0 && !held('sprint') : held('sprint'),
      breath: held('sprint'),
      sprintLock: false,
      adsHeld: held('ads'),
      adsTap: tap('ads'),
      fire: held('fire'),
      reload: tap('reload'),
      swap: tap('swap'),
      slot: tap('slot1') ? 0 : tap('slot2') ? 1 : -1,
      melee: held('melee'),
      zoom: tap('zoom') ? 'next' : null,
      turn: 0,
      inspect: tap('inspect'),
      stow: tap('stow'),
      lamp: tap('lamp'),
      lampHeld: held('lamp'),
      scoreboard: held('scoreboard'),
      scoreboardTap: false,
      pause: tap('pause'),
      perspective: tap('perspective'),
      interact: tap('interact'),
      interactHeld: held('interact'),
      throwHeld: held('throw'),
      cancel: false,
      nextNade: tap('nextNade'),
      pickNade: -1,
      heal: tap('heal'),
      nextMed: tap('nextMed'),
      pickMed: -1,
      plate: tap('plate'),
      map: tap('map'),
      device: this.profile === 'touchpad' ? 'touchpad' : 'kbm',
    };
    if (this.touchBuilt) {
      if (Math.abs(this.stickMove.x) > 0.001 || Math.abs(this.stickMove.y) > 0.001) {
        b.fwd = this.stickMove.y;
        b.right = this.stickMove.x;
      } else if (this.sprintLocked) b.fwd = 1;
      const P = this.presses, T = this.pressed;
      const down = (id: string) => P.has(id);
      const fires = (id: string) => (this.slot?.btn[id]?.mode ?? 'hold') === 'hold' && down(id);
      b.fire ||= fires('fire') || fires('fireL') || this.fireLatch.size > 0 || this.fireOnce > 0;
      if (this.fireOnce > 0) this.fireOnce--;
      b.throwHeld ||= down('nade');
      b.cancel ||= T.has('T_cancel');
      b.heal ||= T.has('T_heal');
      b.plate ||= T.has('T_plate');
      if (this.picks.nade >= 0) b.pickNade = this.picks.nade;
      if (this.picks.med >= 0) b.pickMed = this.picks.med;
      this.picks.nade = this.picks.med = -1;
      b.jump ||= down('jump');
      b.jumpTap ||= T.has('T_jump');
      b.adsHeld ||= down('ads');
      b.adsTap ||= T.has('T_ads');
      b.crouchHeld ||= down('crouch');
      b.crouchTap ||= T.has('T_crouch');
      b.proneHeld ||= down('prone');
      b.proneTap ||= T.has('T_prone');
      b.sprintLock = this.sprintLocked || this.toggles.has('sprint');
      b.sprint ||= this.stickSprint || b.sprintLock;
      b.reload ||= T.has('T_reload');
      b.swap ||= T.has('T_swap');
      if (T.has('T_slot1')) b.slot = 0;
      if (T.has('T_slot2')) b.slot = 1;
      b.melee ||= down('melee');
      if (T.has('T_zoom')) b.zoom = 'next';
      b.turn += this.dragged;
      this.dragged = 0;
      b.inspect ||= T.has('T_inspect');
      b.lamp ||= T.has('T_lamp');
      b.lampHeld ||= down('lamp');
      b.interact ||= T.has('T_interact');
      b.interactHeld ||= down('interact');
      b.perspective ||= T.has('T_perspective');
      b.pause ||= T.has('T_pause');
      b.scoreboardTap ||= T.has('T_score');
      b.map ||= T.has('T_map');
      if (this.touchActive) b.device = 'touch';
      // jumping or a stance change ends a sprint lock
      if ((b.jumpTap || b.crouchTap || b.proneTap) && this.sprintLocked) {
        this.sprintLocked = false;
        b.sprintLock = false;
      }
    }
    const g = this.gamepad();
    if (g) {
      if (Math.abs(g.fwd) > 0 || Math.abs(g.right) > 0) {
        b.fwd = g.fwd;
        b.right = g.right;
      }
      for (const k of ['jump', 'jumpTap', 'crouchHeld', 'crouchTap', 'proneHeld', 'proneTap', 'sprint', 'breath', 'adsHeld', 'adsTap', 'fire', 'reload', 'swap', 'melee', 'inspect', 'stow', 'lamp', 'lampHeld', 'scoreboard', 'pause', 'perspective', 'interact', 'throwHeld', 'nextNade', 'heal', 'nextMed', 'plate', 'map', 'interactHeld'] as const) {
        if (g[k]) b[k] = true;
      }
      if (g.slot >= 0) b.slot = g.slot;
      b.zoom ??= g.zoom;
      if (this.profile === 'gamepad') b.device = 'gamepad';
    }
    if (this.scope) {
      b.turn += this.notches * 0.3;
      if (g) {
        // D-pad: a tap for the next step, held it turns
        const pads = (navigator.getGamepads?.() ?? []).find((p) => p && p.connected);
        const held = (i: number) => !!pads?.buttons[i]?.pressed, way = Number(held(15)) - Number(held(14)), now = performance.now();
        if (way && !this.padTurn) this.padTurn = { way, at: now, last: now, turned: false };
        const p = this.padTurn;
        if (p) {
          if (!way) {
            // whatever has not turned it yet was a tap, however long the picture took
            if (!p.turned) b.zoom = p.way > 0 ? 'more' : 'less';
            this.padTurn = null;
          } else if (now - p.at >= 250) {
            b.turn += (way * Math.min(50, now - p.last)) / 450;
            p.turned = true;
          }
          p.last = now;
        }
        b.nextNade = b.nextMed = false;
      }
    } else this.padTurn = null;
    this.notches = 0;
    this.pressed.clear();
    return b;
  }

  private keysFor(a: Action): string[] {
    const out: string[] = [];
    for (const [c, acts] of this.codeToActions) if (acts.includes(a)) out.push(c);
    return out;
  }

  consumeLook(): { dx: number; dy: number } {
    const r = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return r;
  }

  /** Lets go of every finger on the controls (stick, look, buttons); toggles keep their state. */
  releaseTouches(): void {
    for (const id of this.presses.keys()) this.btnEls.get(id)?.classList.remove('press');
    this.presses.clear();
    this.fireLatch.clear();
    this.fireOnce = 0;
    this.lookTouches.clear();
    for (const k of [...this.pressed]) if (k.startsWith('T_')) this.pressed.delete(k);
    this.stickId = null;
    this.stickMove = { x: 0, y: 0 };
    this.stickSprint = false;
    this.stickLockArmed = false;
    if (this.knobEl) this.knobEl.style.transform = '';
    this.stickEl?.classList.remove('active', 'sprint', 'armed');
    this.placeStick();
  }

  resetToggles(): void {
    this.toggles.clear();
    this.fireLatch.clear();
    this.presses.clear();
    this.lookTouches.clear();
    this.sprintLocked = false;
    this.touchUi?.querySelectorAll('.tbtn.on').forEach((el) => el.classList.remove('on'));
  }
}
