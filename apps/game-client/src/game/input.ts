import type { Settings } from '../core/store';
import { activeSlot, buttonRect, TOUCH_BUTTONS, touchFace, type TouchButtonDef, type TouchLayoutSlot } from '../ui/touchLayout';
import { icon } from '../ui/icons';
import { uiState } from '../ui/uiState';
import { detectProfile, resolveBinds, resolvePadBinds, stickVector, type Action, type InputProfile, type PadBinds } from './controls';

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
  /** Sprint locked on (touch stick lock, sprint toggle button). */
  sprintLock: boolean;
  adsHeld: boolean;
  adsTap: boolean;
  fire: boolean;
  reload: boolean;
  swap: boolean;
  slot: number; // -1 none
  melee: boolean;
  inspect: boolean;
  /** Scoreboard held (keyboard Tab, gamepad Back): shown while held. */
  scoreboard: boolean;
  /** Scoreboard button tapped (touch): opens it, the next tap closes it. */
  scoreboardTap: boolean;
  pause: boolean;
  perspective: boolean;
  interact: boolean;
  /** Toggle the full-screen map (large maps). */
  map: boolean;
  /** Device that gave the latest input (decides which aim preferences apply). */
  device: InputProfile;
}

export interface TouchSlotInfo {
  name: string;
  ammo: string;
  active: boolean;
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
  /** Fingers turning the view, with their last position. */
  private lookTouches = new Map<number, { x: number; y: number }>();
  private presses = new Map<string, Press>();
  private toggles = new Set<string>();
  private btnEls = new Map<string, HTMLElement>();
  private slot: TouchLayoutSlot | null = null;
  private context = { interact: '', interactIcon: '', tpp: false };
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
      // ignore pathological spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.noteDesktop();
      const st = this.settings;
      const k = 0.0022 * st.sens * (this.profile === 'touchpad' ? st.touchpadSens : 1);
      this.lookX += e.movementX * k * st.sensX;
      this.lookY += e.movementY * k * st.sensY * (st.invertY ? -1 : 1);
    });
    window.addEventListener('wheel', (e) => {
      if (this.enabled && this.locked && e.deltaY !== 0) this.pressed.add(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
    }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.keys.clear();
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
    const binds = resolveBinds(prof, this.settings.binds?.[prof]);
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
    this.presses.clear();
    this.lookTouches.clear();
    this.stickId = null;
    if (root) this.buildTouch(root);
    if (this.touchUi) (this.touchUi as HTMLElement).style.display = display;
  }

  /** Shows the context buttons the game currently offers (interaction, camera switch). */
  setContext(interact: string, interactIcon: string, tpp: boolean): void {
    if (interact === this.context.interact && tpp === this.context.tpp && interactIcon === this.context.interactIcon) return;
    this.context = { interact, interactIcon, tpp };
    const ib = this.btnEls.get('interact');
    if (ib) {
      ib.classList.toggle('hidden', !interact);
      const tl = ib.querySelector('.tl');
      if (tl) tl.textContent = interact || 'USE';
      const old = ib.querySelector('.ico');
      if (old) old.replaceWith(icon(interactIcon || 'open-the-door'));
    }
    this.btnEls.get('perspective')?.classList.toggle('hidden', !tpp);
  }

  /** Lights toggle-like buttons from the resolved aim / stance state. */
  setTouchState(s: { ads: boolean; crouch: boolean; prone: boolean; sprint: boolean }): void {
    if (!this.touchBuilt) return;
    const lit = (id: string, on: boolean) => this.btnEls.get(id)?.classList.toggle('on', on || this.presses.has(id));
    lit('ads', s.ads);
    lit('crouch', s.crouch);
    lit('prone', s.prone);
    lit('sprint', s.sprint || this.sprintLocked || this.toggles.has('sprint'));
    this.lockEl?.classList.toggle('on', this.sprintLocked);
  }

  /** Weapon slot pills: name and ammo, the active one highlighted. */
  setSlots(slots: TouchSlotInfo[]): void {
    for (let i = 0; i < 2; i++) {
      const el = this.btnEls.get(`slot${i + 1}`);
      const s = slots[i];
      if (!el) continue;
      el.classList.toggle('hidden', !s);
      if (!s) continue;
      el.classList.toggle('active', s.active);
      const n = el.querySelector('.sn'), a = el.querySelector('.sa');
      if (n && n.textContent !== s.name) n.textContent = s.name;
      if (a && a.textContent !== s.ammo) a.textContent = s.ammo;
    }
  }

  /** Progress rings (0..1, 0 = ready) on buttons such as reload and melee. */
  setCooldown(id: string, f: number): void {
    const el = this.btnEls.get(id);
    if (!el) return;
    const v = f > 0.001 ? Math.min(1, f).toFixed(3) : '0';
    if (el.style.getPropertyValue('--cd') !== v) el.style.setProperty('--cd', v);
    el.classList.toggle('cooling', v !== '0');
  }

  /** Builds the on-screen touch layout from the active layout slot. */
  buildTouch(root: HTMLElement): void {
    this.touchBuilt = true;
    const st = this.settings;
    document.documentElement.style.setProperty('--touch-s', String(st.touchLayout));
    document.documentElement.style.setProperty('--touch-op', String(st.touchOpacity ?? 0.85));
    const ui = document.createElement('div');
    ui.className = 'touch';
    this.slot = activeSlot(st);
    const stick = this.slot.stick;
    // move stick: ring, knob and the sprint lock above it
    const base = document.createElement('div');
    base.className = `stick ${stick.mode}`;
    base.style.width = base.style.height = `${stick.size}px`;
    const knob = document.createElement('i');
    const lock = document.createElement('b');
    lock.className = 'lock';
    lock.append(icon('lock'));
    base.append(knob, lock);
    ui.appendChild(base);
    this.stickEl = base;
    this.knobEl = knob;
    this.lockEl = lock;
    this.placeStick();
    const ins = readInsets();
    const vw = innerWidth, vh = innerHeight;
    for (const def of TOUCH_BUTTONS) {
      const c = this.slot.btn[def.id];
      if (!c?.on) continue;
      const r = buttonRect(def, c, st.touchLayout || 1, this.slot.spacing, vw, vh, ins);
      const el = this.makeButton(def, ui);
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
    }
    // menu buttons live in the top-right corner, clear of the score bar and the thumbs
    const corner = (id: string, ico: string, aria: string, top: number, right: number) => {
      const b = this.makeButton({ id, label: aria, d: 44, kind: 'tap', side: 'r', x: 0, y: 0, cls: 'small corner' }, ui, [icon(ico)]);
      b.style.top = `calc(${top}px + var(--safe-t))`;
      b.style.right = `calc(${right}px + var(--safe-r))`;
      return b;
    };
    corner('pause', 'pause', 'Pause', 10, 12);
    corner('score', 'menu', 'Scoreboard', 10, 60);
    // created only on large maps (see showMapButton), under the pause button
    this.makeMapBtn = () => corner('map', 'map', 'Map', 62, 12);
    if (this.mapWanted) this.makeMapBtn();
    // shown by CSS only while a phone is held upright: the layout is made for landscape
    const hint = document.createElement('div');
    hint.className = 'rotate-hint';
    const hintText = document.createElement('span');
    hintText.textContent = 'Turn your phone sideways';
    hint.append(icon('mobile-phone'), hintText);
    ui.appendChild(hint);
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

  private makeButton(def: TouchButtonDef, ui: HTMLElement, face?: Node[]): HTMLElement {
    const b = document.createElement('div');
    b.className = `tbtn ${def.cls ?? ''}${def.pill ? ' pill' : ''}`;
    b.dataset.id = def.id;
    if (def.pill) {
      const n = document.createElement('span');
      n.className = 'sn';
      n.textContent = def.label;
      const a = document.createElement('span');
      a.className = 'sa';
      b.append(n, a);
    } else b.append(...(face ?? touchFace(def)));
    b.setAttribute('aria-label', def.label || def.id);
    const id = def.id;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.noteTouch();
      let p = this.presses.get(id);
      const first = !p;
      if (!p) this.presses.set(id, (p = { id, touches: new Set() }));
      for (const t of Array.from(e.changedTouches)) {
        p.touches.add(t.identifier);
        // the fire button doubles as a look pad: drag to aim while firing
        if (def.look && this.settings.fireLook) this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (first) {
        this.pressed.add('T_' + id);
        if (def.kind === 'toggle') {
          if (this.toggles.has(id)) this.toggles.delete(id);
          else this.toggles.add(id);
          if (id === 'sprint') this.sprintLocked = false;
        }
        b.classList.add('on', 'press');
        this.onTouchButton?.(id);
      }
    }, { passive: false });
    const up = (e: TouchEvent) => {
      e.preventDefault();
      const p = this.presses.get(id);
      for (const t of Array.from(e.changedTouches)) {
        p?.touches.delete(t.identifier);
        this.lookTouches.delete(t.identifier);
      }
      if (p && p.touches.size === 0) {
        this.presses.delete(id);
        b.classList.remove('press');
        b.classList.toggle('on', def.kind === 'toggle' && this.toggles.has(id));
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
    const area = this.canvas;
    area.addEventListener('touchstart', (e) => {
      this.noteTouch();
      if (!this.enabled || !this.touchActive) return;
      const s = this.slot?.stick;
      const ins = readInsets();
      for (const t of Array.from(e.changedTouches)) {
        let grab = false;
        if (this.stickId === null && s) {
          if (s.mode === 'fixed') grab = Math.hypot(t.clientX - (s.x + ins.l), t.clientY - (innerHeight - ins.b - s.y)) < s.size * 0.75;
          else grab = t.clientX < innerWidth * 0.42;
        }
        if (grab && s) {
          this.stickId = t.identifier;
          this.sprintLocked = false;
          if (s.mode === 'fixed') this.stickStart = { x: s.x + ins.l, y: innerHeight - ins.b - s.y };
          else {
            this.stickStart = { x: t.clientX, y: t.clientY };
            const el = this.stickEl!;
            el.style.left = `${t.clientX - s.size / 2}px`;
            el.style.bottom = `${innerHeight - t.clientY - s.size / 2}px`;
          }
          this.stickEl?.classList.add('active');
          this.updateStick(t.clientX, t.clientY);
        } else this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      e.preventDefault();
    }, { passive: false });
    const moveHandler = (e: TouchEvent) => {
      if (!this.enabled || !this.touchActive) return;
      const st = this.settings;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) this.updateStick(t.clientX, t.clientY);
        const lt = this.lookTouches.get(t.identifier);
        if (lt) {
          const k = 0.0045 * st.sens * st.touchSens;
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
    // lets the HUD rearrange its readouts around the thumb zones (see styles.css)
    document.documentElement.classList.toggle('touch-ui', this.touchActive);
    // Settings → Controls names the profile in use; the tests read it too
    document.documentElement.dataset.input = this.profile;
  }

  // ------------------------------------------------------------------------------ polling

  private gamepad(): Buttons | null {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = pads.find((p) => p && p.connected);
    if (!gp) return null;
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
    const ax = gp.axes;
    const isTrigger = (i: number) => i === 6 || i === 7;
    const btn = (i: number) => i >= 0 && (isTrigger(i) ? (gp.buttons[i]?.value ?? 0) > 0.3 : !!gp.buttons[i]?.pressed);
    const edge = (i: number) => i >= 0 && btn(i) && !(this.gpPrev[i] ?? false);
    const lx = dz(ax[0] ?? 0), ly = dz(ax[1] ?? 0), rx = dz(ax[2] ?? 0), ry = dz(ax[3] ?? 0);
    const anyInput = Math.abs(rx) + Math.abs(ry) + Math.abs(lx) + Math.abs(ly) > 0 || gp.buttons.some((b) => b.pressed);
    if (anyInput && this.lastDevice !== 'gamepad') {
      this.lastDevice = 'gamepad';
      this.applyTouchVisibility();
    }
    const m = this.pad;
    const st = this.settings;
    const adsHeld = btn(m.ads);
    const k = (adsHeld ? 1.6 : 3.2) * st.sens;
    // response curve for fine aim
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.8);
    this.lookX += curve(rx) * k * (1 / 60) * st.sensX;
    this.lookY += curve(ry) * k * (1 / 60) * st.sensY * (st.invertY ? -1 : 1);
    const b: Buttons = {
      fwd: -ly,
      right: lx,
      jump: btn(m.jump),
      jumpTap: edge(m.jump),
      crouchHeld: btn(m.crouch),
      crouchTap: edge(m.crouch),
      proneHeld: btn(m.prone),
      proneTap: edge(m.prone),
      sprint: btn(m.sprint) || (st.autoSprint && -ly > 0.85),
      sprintLock: false,
      adsHeld,
      adsTap: edge(m.ads),
      fire: btn(m.fire),
      reload: edge(m.reload),
      swap: edge(m.swap),
      slot: edge(m.slot1) ? 0 : edge(m.slot2) ? 1 : -1,
      melee: btn(m.melee),
      inspect: edge(m.inspect),
      scoreboard: btn(m.scoreboard),
      scoreboardTap: false,
      pause: edge(m.pause),
      perspective: edge(m.perspective),
      interact: edge(m.interact),
      map: edge(m.map),
      device: 'gamepad',
    };
    this.gpPrev = gp.buttons.map((x, i) => (isTrigger(i) ? x.value > 0.3 : x.pressed));
    return b;
  }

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
      sprintLock: false,
      adsHeld: held('ads'),
      adsTap: tap('ads'),
      fire: held('fire'),
      reload: tap('reload'),
      swap: tap('swap'),
      slot: tap('slot1') ? 0 : tap('slot2') ? 1 : -1,
      melee: held('melee'),
      inspect: tap('inspect'),
      scoreboard: held('scoreboard'),
      scoreboardTap: false,
      pause: tap('pause'),
      perspective: tap('perspective'),
      interact: tap('interact'),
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
      b.fire ||= down('fire') || down('fireL');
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
      b.inspect ||= T.has('T_inspect');
      b.interact ||= T.has('T_interact');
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
      for (const k of ['jump', 'jumpTap', 'crouchHeld', 'crouchTap', 'proneHeld', 'proneTap', 'sprint', 'adsHeld', 'adsTap', 'fire', 'reload', 'swap', 'melee', 'inspect', 'scoreboard', 'pause', 'perspective', 'interact', 'map'] as const) {
        if (g[k]) b[k] = true;
      }
      if (g.slot >= 0) b.slot = g.slot;
      if (this.profile === 'gamepad') b.device = 'gamepad';
    }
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
    this.presses.clear();
    this.lookTouches.clear();
    this.sprintLocked = false;
    this.touchUi?.querySelectorAll('.tbtn.on').forEach((el) => el.classList.remove('on'));
  }
}

let insetProbe: HTMLElement | null = null;
/**
 * Safe-area insets (notch, Dynamic Island, rounded corners, home indicator) in CSS px. Custom
 * properties are not resolved by getComputedStyle, so a hidden element padded by them is measured.
 */
export function readInsets(): { t: number; r: number; b: number; l: number } {
  if (!insetProbe) {
    insetProbe = document.createElement('div');
    insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);';
    document.body.appendChild(insetProbe);
  }
  const cs = getComputedStyle(insetProbe);
  const v = (n: string) => parseFloat(n) || 0;
  return { t: v(cs.paddingTop), r: v(cs.paddingRight), b: v(cs.paddingBottom), l: v(cs.paddingLeft) };
}
