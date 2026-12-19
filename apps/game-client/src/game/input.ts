import type { Settings } from '../core/store';
import { resolveTouchLayout, touchFace, TOUCH_BUTTONS } from '../ui/touchLayout';
import { icon } from '../ui/icons';

export interface Buttons {
  fwd: number;
  right: number;
  jump: boolean;
  crouch: boolean;
  sprint: boolean;
  ads: boolean;
  fire: boolean;
  reload: boolean;
  swap: boolean;
  slot: number; // -1 none
  scoreboard: boolean;
  pause: boolean;
  perspective: boolean;
  interact: boolean;
  /** Toggle the full-screen map (large maps). */
  map: boolean;
}

/**
 * Unified input: keyboard+mouse (pointer lock), gamepad and touch.
 * Look deltas are in radians and already sensitivity-scaled.
 */
export class Input {
  private keys = new Set<string>();
  private mouse = new Set<number>();
  lookX = 0;
  lookY = 0;
  private wheel = 0;
  private pressed = new Set<string>();
  locked = false;
  touchActive = false;
  private touchMove = { x: 0, y: 0 };
  private touchLookId: number | null = null;
  private touchMoveId: number | null = null;
  private touchLast = { x: 0, y: 0 };
  private touchStart = { x: 0, y: 0 };
  private touchBtns = new Set<string>();
  private touchToggles = new Set<string>();
  private crouchToggle = false;
  private adsToggle = false;
  private sprintToggle = false;
  private gpPrev: boolean[] = [];
  usingGamepad = false;
  enabled = false;
  onPointerLockChange: ((locked: boolean) => void) | null = null;
  /** The browser refused pointer lock (no recent user gesture). */
  onLockDenied: (() => void) | null = null;
  touchUi: HTMLElement | null = null;
  private stickKnob: HTMLElement | null = null;
  private stickBase: HTMLElement | null = null;

  constructor(private canvas: HTMLCanvasElement, private settings: Settings) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (this.enabled && ['Tab', 'Space', 'KeyC', 'ControlLeft', 'KeyQ', 'KeyF'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.touchActive) {
        this.requestLock();
        return;
      }
      this.mouse.add(e.button);
      this.pressed.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    window.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      // ignore pathological spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      const k = 0.0022 * this.settings.sens;
      this.lookX += e.movementX * k;
      this.lookY += e.movementY * k * (this.settings.invertY ? -1 : 1);
    });
    window.addEventListener('wheel', (e) => {
      if (this.enabled && this.locked) this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.mouse.clear();
        this.keys.clear();
      }
      this.onPointerLockChange?.(this.locked);
    });
    window.addEventListener('gamepadconnected', () => (this.usingGamepad = true));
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

  /** The touch MAP button exists only where a full-screen map does (large maps). */
  showMapButton(on: boolean): void {
    const b = this.touchUi?.querySelector<HTMLElement>('.tbtn[data-id="map"]');
    if (on && !b) this.makeMapBtn?.();
    if (!on) b?.remove();
  }
  private makeMapBtn: (() => void) | null = null;

  /** Re-applies size, opacity and per-button positions after a settings change. */
  relayoutTouch(): void {
    document.documentElement.style.setProperty('--touch-s', String(this.settings.touchLayout));
    document.documentElement.style.setProperty('--touch-op', String(this.settings.touchOpacity ?? 0.85));
    if (!this.touchUi) return;
    const layout = resolveTouchLayout(this.settings);
    for (const el of this.touchUi.querySelectorAll<HTMLElement>('.tbtn[data-id]')) {
      const p = layout[el.dataset.id!];
      if (!p) continue;
      el.style.right = `calc(${p.r}px + var(--safe-r))`;
      el.style.bottom = `calc(${p.b}px + var(--safe-b))`;
      el.style.width = el.style.height = `${p.d}px`;
    }
  }

  /** Builds the on-screen touch layout. */
  buildTouch(root: HTMLElement): void {
    this.touchActive = true;
    // lets the HUD rearrange its readouts around the thumb zones (see styles.css)
    document.documentElement.classList.add('touch-ui');
    const ui = document.createElement('div');
    ui.className = 'touch';
    const base = document.createElement('div');
    base.className = 'stick';
    const knob = document.createElement('i');
    base.appendChild(knob);
    ui.appendChild(base);
    this.stickBase = base;
    this.stickKnob = knob;
    const s = this.settings.touchLayout;
    document.documentElement.style.setProperty('--touch-s', String(s));
    document.documentElement.style.setProperty('--touch-op', String(this.settings.touchOpacity ?? 0.85));
    const layout = resolveTouchLayout(this.settings);
    const btn = (id: string, face: Node[], right: number, bottom: number, cls = '', toggle = false, d = 0, aria = '') => {
      const b = document.createElement('div');
      b.className = 'tbtn ' + cls;
      b.dataset.id = id;
      b.append(...face);
      if (aria) b.setAttribute('aria-label', aria);
      b.style.right = `calc(${right}px + var(--safe-r))`;
      b.style.bottom = `calc(${bottom}px + var(--safe-b))`;
      if (d) b.style.width = b.style.height = `${d}px`;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (toggle) {
          if (this.touchToggles.has(id)) this.touchToggles.delete(id);
          else this.touchToggles.add(id);
          b.classList.toggle('on', this.touchToggles.has(id));
        } else {
          this.touchBtns.add(id);
          b.classList.add('on');
        }
        this.pressed.add('T_' + id);
        // the fire button doubles as a look pad: drag to aim while firing
        if (id === 'fire') {
          const t = e.changedTouches[0]!;
          this.touchLookId = t.identifier;
          this.touchLast = { x: t.clientX, y: t.clientY };
        }
      }, { passive: false });
      const up = (e: TouchEvent) => {
        e.preventDefault();
        if (!toggle) {
          this.touchBtns.delete(id);
          b.classList.remove('on');
        }
        if (id === 'fire') this.touchLookId = null;
      };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
      ui.appendChild(b);
      return b;
    };
    for (const def of TOUCH_BUTTONS) {
      const p = layout[def.id]!;
      btn(def.id, touchFace(def), p.r, p.b, def.cls ?? '', !!def.toggle, p.d, def.label);
    }
    // menu buttons live in the top-right corner, clear of the score bar and the thumbs
    const pauseBtn = btn('pause', [icon('pause')], 0, 0, 'small corner', false, 0, 'Pause');
    pauseBtn.style.bottom = '';
    pauseBtn.style.top = 'calc(10px + var(--safe-t))';
    pauseBtn.style.right = 'calc(12px + var(--safe-r))';
    const score = btn('score', [icon('menu')], 0, 0, 'small corner', false, 0, 'Scoreboard');
    score.style.bottom = '';
    score.style.top = 'calc(10px + var(--safe-t))';
    score.style.right = 'calc(60px + var(--safe-r))';
    // created only on large maps (see showMapButton), under the pause button
    this.makeMapBtn = () => {
      const m = btn('map', [icon('map')], 0, 0, 'small corner', false, 0, 'Map');
      m.style.bottom = '';
      m.style.top = 'calc(62px + var(--safe-t))';
      m.style.right = 'calc(12px + var(--safe-r))';
    };
    // shown by CSS only while a phone is held upright: the layout is made for landscape
    const hint = document.createElement('div');
    hint.className = 'rotate-hint';
    const hintText = document.createElement('span');
    hintText.textContent = 'Turn your phone sideways';
    hint.append(icon('mobile-phone'), hintText);
    ui.appendChild(hint);
    root.appendChild(ui);
    this.touchUi = ui;
    const area = this.canvas;
    area.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < window.innerWidth * 0.42 && this.touchMoveId === null) {
          this.touchMoveId = t.identifier;
          this.touchStart = { x: t.clientX, y: t.clientY };
          base.style.left = `${t.clientX - 70}px`;
          base.style.bottom = `${window.innerHeight - t.clientY - 70}px`;
        } else if (this.touchLookId === null) {
          this.touchLookId = t.identifier;
          this.touchLast = { x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });
    const moveHandler = (e: TouchEvent) => {
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchMoveId) {
          const dx = t.clientX - this.touchStart.x, dy = t.clientY - this.touchStart.y;
          const r = 60;
          const l = Math.hypot(dx, dy);
          const k = l > r ? r / l : 1;
          this.touchMove = { x: (dx * k) / r, y: (-dy * k) / r };
          knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
          // push past the rim to sprint
          if (l > r * 1.6 && dy < 0) this.touchBtns.add('autosprint');
          else this.touchBtns.delete('autosprint');
        } else if (t.identifier === this.touchLookId) {
          const k = 0.0045 * this.settings.sens;
          this.lookX += (t.clientX - this.touchLast.x) * k;
          this.lookY += (t.clientY - this.touchLast.y) * k * (this.settings.invertY ? -1 : 1);
          this.touchLast = { x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    };
    window.addEventListener('touchmove', moveHandler, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchMoveId) {
          this.touchMoveId = null;
          this.touchMove = { x: 0, y: 0 };
          knob.style.transform = '';
          base.style.left = '';
          base.style.bottom = '';
          this.touchBtns.delete('autosprint');
        }
        if (t.identifier === this.touchLookId) this.touchLookId = null;
      }
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  }

  setTouchVisible(v: boolean): void {
    if (this.touchUi) this.touchUi.style.display = v ? '' : 'none';
  }

  private gamepad(): { b: Buttons | null } {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = pads.find((p) => p && p.connected);
    if (!gp) return { b: null };
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
    const ax = gp.axes;
    const btn = (i: number) => !!gp.buttons[i]?.pressed;
    const edge = (i: number) => {
      const now = btn(i);
      const was = this.gpPrev[i] ?? false;
      return now && !was;
    };
    const lx = dz(ax[0] ?? 0), ly = dz(ax[1] ?? 0), rx = dz(ax[2] ?? 0), ry = dz(ax[3] ?? 0);
    if (Math.abs(rx) + Math.abs(ry) + Math.abs(lx) + Math.abs(ly) > 0 || gp.buttons.some((b) => b.pressed)) this.usingGamepad = true;
    const ads = (gp.buttons[6]?.value ?? 0) > 0.3;
    const k = (ads ? 1.6 : 3.2) * this.settings.sens;
    // response curve for fine aim
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.8);
    this.lookX += curve(rx) * k * (1 / 60);
    this.lookY += curve(ry) * k * (1 / 60) * (this.settings.invertY ? -1 : 1);
    const b: Buttons = {
      fwd: -ly,
      right: lx,
      jump: btn(0),
      crouch: btn(1),
      sprint: btn(10),
      ads,
      fire: (gp.buttons[7]?.value ?? 0) > 0.3,
      reload: edge(2),
      swap: edge(3),
      slot: -1,
      scoreboard: btn(8),
      pause: edge(9),
      perspective: edge(11),
      interact: false,
      map: edge(12),
    };
    this.gpPrev = gp.buttons.map((x) => x.pressed);
    return { b };
  }

  /** Reads and clears per-frame state. */
  poll(): Buttons {
    const k = this.keys;
    const was = (c: string) => this.pressed.has(c);
    if (was('KeyC') || was('ControlLeft')) this.crouchToggle = !this.crouchToggle;
    if (was('Mouse2') && this.settings.toggleAds) this.adsToggle = !this.adsToggle;
    if (was('ShiftLeft') && this.settings.autoSprint) this.sprintToggle = !this.sprintToggle;
    let fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let slot = -1;
    if (was('Digit1')) slot = 0;
    if (was('Digit2')) slot = 1;
    const crouchHeld = k.has('KeyC') || k.has('ControlLeft');
    const b: Buttons = {
      fwd,
      right,
      jump: k.has('Space'),
      crouch: this.settings.toggleCrouch ? this.crouchToggle : crouchHeld,
      sprint: this.settings.autoSprint ? (fwd > 0 && !this.sprintToggle) || k.has('ShiftLeft') : k.has('ShiftLeft'),
      ads: this.settings.toggleAds ? this.adsToggle : this.mouse.has(2),
      fire: this.mouse.has(0),
      reload: was('KeyR'),
      swap: was('KeyQ') || this.wheel !== 0,
      slot,
      scoreboard: k.has('Tab'),
      pause: was('Escape') || was('KeyP'),
      perspective: was('KeyV'),
      interact: was('KeyF'),
      map: was('KeyM'),
    };
    // a crouch toggle gets cancelled by jumping/sprinting like most shooters
    if (this.settings.toggleCrouch && (was('Space') || (b.sprint && fwd > 0 && this.crouchToggle && was('ShiftLeft')))) {
      this.crouchToggle = false;
      b.crouch = false;
    }
    if (this.touchActive) {
      fwd = this.touchMove.y;
      right = this.touchMove.x;
      if (Math.abs(fwd) > 0.01 || Math.abs(right) > 0.01) {
        b.fwd = fwd;
        b.right = right;
      }
      const tb = this.touchBtns, tt = this.touchToggles;
      b.fire ||= tb.has('fire');
      b.jump ||= tb.has('jump');
      b.ads ||= tt.has('ads');
      b.crouch ||= tt.has('crouch');
      b.sprint ||= tt.has('sprint') || tb.has('autosprint');
      b.reload ||= this.pressed.has('T_reload');
      b.swap ||= this.pressed.has('T_swap');
      b.pause ||= this.pressed.has('T_pause');
      b.scoreboard ||= tb.has('score');
      b.map ||= this.pressed.has('T_map');
      if (this.pressed.has('T_jump') && tt.has('crouch')) {
        tt.delete('crouch');
        this.touchUi?.querySelectorAll('.tbtn').forEach((el) => {
          if (el.textContent === 'CRCH') el.classList.remove('on');
        });
      }
    }
    const gp = this.gamepad();
    if (gp.b) {
      const g = gp.b;
      if (Math.abs(g.fwd) > 0 || Math.abs(g.right) > 0) {
        b.fwd = g.fwd;
        b.right = g.right;
      }
      b.jump ||= g.jump;
      if (g.crouch && !(this.gpPrev as unknown as { c?: boolean }).c) this.crouchToggle = this.settings.toggleCrouch ? !this.crouchToggle : this.crouchToggle;
      b.crouch ||= this.settings.toggleCrouch ? this.crouchToggle : g.crouch;
      b.sprint ||= g.sprint || (this.settings.autoSprint && g.fwd > 0.85);
      b.ads ||= g.ads;
      b.fire ||= g.fire;
      b.reload ||= g.reload;
      b.swap ||= g.swap;
      b.scoreboard ||= g.scoreboard;
      b.pause ||= g.pause;
      b.perspective ||= g.perspective;
      b.map ||= g.map;
    }
    this.pressed.clear();
    this.wheel = 0;
    return b;
  }

  consumeLook(): { dx: number; dy: number } {
    const r = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return r;
  }

  resetToggles(): void {
    this.crouchToggle = false;
    this.adsToggle = false;
    this.sprintToggle = false;
    this.touchToggles.clear();
    this.touchBtns.clear();
    this.touchUi?.querySelectorAll('.tbtn.on').forEach((el) => el.classList.remove('on'));
  }
}
