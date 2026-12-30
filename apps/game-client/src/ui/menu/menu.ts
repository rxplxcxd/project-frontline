import type { Account } from '../../core/account';
import { xpForLevel, type DifficultyId, type ModeId, type Profile } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { saveProfile, saveSettings, type Settings } from '../../core/store';
import { onView, view } from '../../core/viewport';
import { Vector3 } from '../../engine/babylon';
import type { StationId } from '../../engine/hall/hall';
import type { Stage } from '../../engine/stage';
import type { HallScene } from '../../game/hall/scene';
import { h } from '../dom';
import { pushLayer } from '../focusNav';
import { keyGlyph, navGlyph, padGlyph } from '../hud/prompts';
import { modal } from '../widgets';
import { grab } from './grab';
import { OperatorsPage } from './operators';
import type { Fit, Page, Shell } from './page';
import { PlayPage } from './play';
import { ProfilePage } from './profile';
import { SettingsPage } from './settings';
import { ShopPage } from './shop';
import { WeaponsPage } from './weapons';
import '../hud/tokens.css';
import '../hud/screens.css';
import './menu.css';

export interface PlayRequest {
  map: string;
  mode: ModeId;
  difficulty: DifficultyId;
  bots: number;
  mixed: boolean;
  online: string | null;
  /** Against bots: this operation (and with it its weather) instead of the one whose week it is. */
  operation?: string;
}

export interface MenuCallbacks {
  play(r: PlayRequest): void;
  settingsChanged(s: Settings, key: keyof Settings): void;
  profileReplaced(p: Profile): void;
}

/** The six places, in the order of their signs. */
export const PLACES: { id: Exclude<StationId, 'home'>; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'operators', label: 'Operators' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'shop', label: 'Shop' },
  { id: 'profile', label: 'Profile' },
  { id: 'settings', label: 'Settings' },
];
/** Size of a sign's button before it is laid over the sign, in the sign's proportions. */
const SIGN = { w: 298, h: 91 };
const BASE = import.meta.env.BASE_URL;
/** Keys that turn and tilt what stands there, like the right stick. */
const TURN: Record<string, [number, number]> = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };

/**
 * The main menu: controls over the hall (game/hall/scene.ts). At home the six signs that hang in the
 * hall are the menu: real buttons lie exactly over them. Every other place has a page of its own, which
 * appears when the camera is nearly there. Upright phones get plates in place of the signs.
 */
export class Menu implements Shell {
  readonly el: HTMLElement;
  at: StationId = 'home';
  fit: Fit = 'wide';
  /** The page of the present place, once the camera is near enough. */
  page: Page | null = null;
  private readonly signs: HTMLButtonElement[];
  private readonly home: HTMLElement;
  private readonly body = h('main', { class: 'mn-body' });
  private readonly me = h('div', { class: 'mn-me' });
  private readonly strip = h('nav', { class: 'mn-strip', 'aria-label': 'Places' });
  private readonly dark = h('div', { class: 'mn-dark', 'aria-hidden': 'true' });
  private readonly ruler = h('i', { class: 'mn-ruler' });
  private readonly drop: (() => void)[] = [];
  private pop: (() => void) | null = null;
  private pads = 0;
  private readonly held = new Set<string>();
  /** Where the player came from: that sign has the focus at home. */
  private came: StationId = 'play';

  constructor(
    readonly root: HTMLElement,
    readonly stage: Stage,
    readonly hall: HallScene,
    public profile: Profile,
    readonly settings: Settings,
    readonly cb: MenuCallbacks,
    readonly account?: Account,
  ) {
    this.signs = PLACES.map((p, i) => {
      const on = (v: number) => () => this.hall.point(v);
      return h('button', {
        class: 'mn-sign', type: 'button', 'data-to': p.id, onclick: () => this.go(p.id),
        onpointerenter: (e: PointerEvent) => {
          if (e.pointerType === 'touch') return;
          on(i)();
          audio.play2d('ui_hover', 0.18, 1, 'ui', 0.04);
        },
        onpointerleave: on(-1), onfocus: on(i), onblur: on(-1),
      }, h('span', {}, p.label));
    });
    this.home = h('nav', { class: 'mn-home', 'aria-label': 'Main menu' }, ...this.signs);
    for (const p of PLACES) this.strip.append(h('button', { type: 'button', 'data-to': p.id, onclick: () => this.go(p.id) }, p.label));
    const mark = h('img', { src: `${BASE}brand/frontline-wordmark-320.png`, srcset: `${BASE}brand/frontline-wordmark-320.png 1x, ${BASE}brand/frontline-wordmark-640.webp 2x`, alt: 'FRONTLINE', width: '320', height: '59', draggable: 'false' });
    this.el = h('div', { class: 'menu', 'data-at': 'home', 'data-fit': 'wide' },
      this.ruler, h('div', { class: 'mn-shade', 'aria-hidden': 'true' }), this.home, this.body,
      h('header', { class: 'mn-top' },
        h('button', { class: 'mn-back', type: 'button', 'aria-label': 'Back', onclick: () => this.back() }, h('i', { class: 'mn-chev' }), mark, h('b', {}), navGlyph('back')),
        h('div', { class: 'mn-turn' }, navGlyph('prev'), this.strip, navGlyph('next')), this.me),
      h('div', { class: 'mn-ver' }, `v${__VERSION__} · ${__COMMIT__.slice(0, 7)}`), this.dark);
    root.appendChild(this.el);
    this.renderMe();
    this.hall.near = (id) => this.arrive(id);
    this.measure();
    this.drop.push(onView(() => this.measure()));
    this.listen();
    addEventListener('pointermove', this.lean);
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', this.onKey);
    addEventListener('blur', this.letGo);
    this.drop.push(() => {
      removeEventListener('pointermove', this.lean);
      removeEventListener('keydown', this.onKey);
      removeEventListener('keyup', this.onKey);
      removeEventListener('blur', this.letGo);
    });
    if (!profile.tutorialDone) setTimeout(() => this.welcome(), 400);
  }

  // ---------------------------------------------------------------- places
  go(to: StationId): void {
    if (to === this.at) return;
    audio.play2d(to === 'home' ? 'ui_back' : 'ui_select', 0.5);
    this.part();
    if (to === 'home') this.came = this.at;
    this.at = to;
    this.dress();
    if (this.hall.active) this.hall.go(to);
    else this.arrive(to);
  }

  /** The camera is nearly there: the controls of the place appear. */
  private arrive(id: StationId): void {
    if (id !== this.at) return;
    this.part();
    if (id === 'home') {
      this.home.inert = false;
      this.focusFirst();
      return;
    }
    const p = (this.page = this.build(id));
    this.body.replaceChildren(p.el);
    const free = p.el.querySelector<HTMLElement>('[data-free]');
    if (free && 'turntable' in p) {
      grab(free, () => p.turntable);
      if (p.turntable) this.howTo(free);
    }
    this.layout();
    this.focusFirst();
  }

  private build(id: Exclude<StationId, 'home'>): Page {
    switch (id) {
      case 'play': return new PlayPage(this, this.cb.play);
      case 'operators': return new OperatorsPage(this);
      case 'weapons': return new WeaponsPage(this);
      case 'shop': return new ShopPage(this);
      case 'profile': return new ProfilePage(this);
      case 'settings': return new SettingsPage(this, this.cb.profileReplaced);
    }
  }

  /** The page of the place that is left goes at once: nothing on it can be pressed by mistake on the way. */
  private part(): void {
    this.page?.leave?.();
    this.page = null;
    this.body.replaceChildren();
  }

  private dress(): void {
    this.el.dataset.at = this.at;
    this.home.inert = this.at !== 'home';
    for (const b of this.strip.children as HTMLCollectionOf<HTMLElement>) {
      const on = b.dataset.to === this.at;
      b.classList.toggle('on', on);
      if (on) {
        b.setAttribute('aria-current', 'page');
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else b.removeAttribute('aria-current');
    }
    this.el.querySelector('.mn-back b')!.textContent = PLACES.find((p) => p.id === this.at)?.label ?? '';
  }

  /** One step back in the page, or home. */
  back(): void {
    if (this.at === 'home') return;
    if (this.page?.back?.()) {
      audio.play2d('ui_back', 0.45);
      return;
    }
    this.go('home');
  }

  private turn(by: -1 | 1): void {
    const i = PLACES.findIndex((p) => p.id === this.at), to = PLACES[(i + by + PLACES.length) % PLACES.length]!;
    if (i >= 0) this.go(to.id);
  }

  private first(): HTMLElement | null {
    if (this.at === 'home') return this.signs.find((b) => b.dataset.to === this.came) ?? this.signs[0]!;
    return this.page?.first?.() ?? null;
  }

  private focusFirst(): void {
    if (!/^(keys|pad)$/.test(document.documentElement.dataset.nav ?? '')) return;
    this.first()?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- what it is drawn over
  private readonly lean = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.hall.leanTo((e.clientX / view.w) * 2 - 1, (e.clientY / view.h) * 2 - 1);
    this.hall.stir();
  };

  private measure(): void {
    const u = this.ruler.offsetWidth / 100 || 1, fit: Fit = view.w > view.h * 1.05 ? (view.w / u >= 1080 ? 'wide' : 'low') : 'tall', was = this.fit;
    this.fit = fit;
    this.el.dataset.fit = fit;
    if (fit === 'tall') for (const b of this.signs) b.style.transform = '';
    if (was !== fit) this.page?.refresh?.();
    this.layout();
  }

  /** Tells the hall which part of the picture the controls leave open. */
  layout(): void {
    const f = this.page?.el.querySelector<HTMLElement>('[data-free]'), r = f?.getBoundingClientRect();
    this.hall.frame(r && r.width > 40 && r.height > 40 ? { x: (r.left + r.width / 2) / view.w, y: (r.top + r.height / 2) / view.h, w: r.width / view.w, h: r.height / view.h } : null);
  }

  /** Before every picture: the buttons follow the signs they lie on. */
  frame(): void {
    this.dark.style.opacity = this.hall.dark ? String(this.hall.dark) : '';
    this.stick();
    this.page?.frame?.();
    if (this.at !== 'home' || this.fit === 'tall') return;
    const s = this.hall.list3d?.spots.signs as Record<string, [number, number, number, number, number]> | undefined;
    if (!s) return;
    this.signs.forEach((b, i) => {
      const q = s[PLACES[i]!.id];
      if (!q) return;
      const p = [[q[0], q[3]], [q[2], q[3]], [q[2], q[1]], [q[0], q[1]]].map(([x, y]) => {
        const o = { x: 0, y: 0 };
        this.hall.spot(this.tmp.set(x!, y! + this.hall.lifted, q[4]), o);
        return o;
      });
      b.style.transform = quad(SIGN.w, SIGN.h, p);
    });
  }
  private readonly tmp = new Vector3();

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.type === 'keyup') return void this.held.delete(e.code);
    const t = this.page?.turntable;
    if (!t || this.el.hidden || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || document.querySelector('.modal')) return;
    if (TURN[e.code]) this.held.add(e.code);
    else if (e.key === '+' || e.key === '-') t.zoom(e.key === '+' ? 1.18 : 1 / 1.18);
    else if (e.code === 'KeyR') t.home();
  };
  private readonly letGo = (): void => this.held.clear();

  /** The first few times: that it can be turned, and with what. */
  private howTo(free: HTMLElement): void {
    const s = this.profile.settings, n = Number(s['hint.turn'] ?? 0), pad = (ps: boolean, cls: string) => h('span', { class: cls }, padGlyph(11, ps), 'Turn', padGlyph(6, ps), padGlyph(7, ps), 'Closer');
    if (!this.settings.tutorialHints || n > 2) return;
    s['hint.turn'] = n + 1;
    this.save();
    const el = h('p', { class: 'mn-hint' },
      h('span', { class: 'm' }, keyGlyph('Mouse0'), 'Drag to turn', keyGlyph('WheelUp'), 'Closer'),
      h('span', { class: 'k' }, keyGlyph('KeyA'), keyGlyph('KeyD'), 'Turn', h('span', { class: 'key' }, '+'), h('span', { class: 'key' }, '−'), 'Closer'),
      pad(false, 'x'), pad(true, 'p'), h('span', { class: 't' }, 'Drag to turn, pinch to come closer'));
    el.addEventListener('animationend', () => el.remove());
    free.addEventListener('pointerdown', () => el.remove(), { once: true });
    free.append(el);
  }

  /** The right stick (or A, D, W, S) turns what stands there, the triggers bring it closer. */
  private stick(): void {
    const t = this.page?.turntable, now = performance.now(), dt = Math.min(0.1, (now - this.pads) / 1000);
    this.pads = now;
    if (!t) return this.letGo();
    if (this.held.size) {
      const k = [...this.held].reduce(([x, y], c) => [x + TURN[c]![0], y + TURN[c]![1]], [0, 0]);
      t.push(k[0]!, k[1]!, dt);
    }
    if (typeof navigator.getGamepads !== 'function') return;
    for (const p of navigator.getGamepads()) {
      if (!p?.connected) continue;
      const x = p.axes[2] ?? 0, y = p.axes[3] ?? 0, z = (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0);
      if (Math.hypot(x, y) > 0.18) t.push(x, y, dt);
      if (Math.abs(z) > 0.1) t.zoom(Math.exp(z * dt * 1.6));
      if (p.buttons[11]?.pressed) t.home();
      return;
    }
  }

  // ---------------------------------------------------------------- the player
  private renderMe(): void {
    const p = this.profile, open = p.challenges.filter((c) => c.kind === 'daily' && !c.done).length;
    this.me.replaceChildren(
      h('span', { class: 'mn-cr', title: 'Credits. Earned by playing, never sold for real money.' }, h('i', { class: 'coin' }), p.credits.toLocaleString('en-US')),
      h('button', { class: 'mn-plate', type: 'button', 'aria-label': `${p.name}, level ${p.level}. ${open} of today's challenges open.`, onclick: () => this.go('profile') },
        h('span', { class: 'lv' }, String(p.level)),
        h('span', { class: 'who' }, h('b', {}, p.name), h('span', { class: 'mn-bar' }, h('i', { style: { width: `${Math.min(100, (p.xp / xpForLevel(p.level)) * 100)}%` } })))));
  }

  set<K extends keyof Settings>(k: K, v: Settings[K]): void {
    this.settings[k] = v;
    saveSettings(this.settings);
    this.cb.settingsChanged(this.settings, k);
  }

  save(): void {
    saveProfile(this.profile);
    this.renderMe();
  }

  setProfile(p: Profile): void {
    this.profile = p;
    this.renderMe();
    this.page?.refresh?.();
  }

  // ---------------------------------------------------------------- there and gone
  private listen(): void {
    this.pop ??= pushLayer({
      el: this.el,
      back: () => this.back(),
      turn: (by) => this.turn(by),
      scroller: () => (this.page?.turntable ? null : this.page?.scroller?.() ?? null),
      first: () => this.first(),
    });
  }

  hide(): void {
    this.el.hidden = true;
    this.pop?.();
    this.pop = null;
  }

  /** `at`: where to stand; the camera is there already. */
  unhide(at: StationId = 'home'): void {
    this.el.hidden = false;
    this.listen();
    this.renderMe();
    this.part();
    this.at = at;
    this.dress();
    this.measure();
    this.arrive(at);
  }

  private welcome(): void {
    const name = h('input', { type: 'text', value: this.profile.name, maxlength: '16', 'aria-label': 'Callsign', autocomplete: 'off' }) as HTMLInputElement;
    const touch = matchMedia('(pointer: coarse)').matches, k = (t: string) => h('span', { class: 'kbd' }, t);
    const done = (): void => {
      const n = name.value.trim().replace(/[^\w .\-]/g, '').slice(0, 16);
      if (n) this.profile.name = n;
      this.profile.tutorialDone = true;
      this.save();
    };
    this.root.appendChild(modal('Welcome to Port Meridian', [
      h('p', { class: 'fall' }, 'Everything in FRONTLINE is earned by playing. Nothing is sold for real money.'),
      h('label', { class: 'mn-field' }, h('span', {}, 'Your callsign'), name),
      touch
        ? h('p', { class: 'fall' }, 'Left thumb: move, and sprint at the edge. Right thumb: look. The buttons on the right fire, aim, jump, crouch and reload.')
        : h('p', { class: 'fall mn-keys' }, k('WASD'), ' move ', k('Shift'), ' sprint ', k('Space'), ' jump and climb ', k('C'), ' crouch, slide ', k('R'), ' reload ', k('Q'), ' other weapon ', k('V'), ' camera ', k('Tab'), ' scores'),
    ], [
      ['Training first', () => {
        done();
        this.set('mode', 'training');
        this.set('difficulty', 'recruit');
        this.go('play');
        return true;
      }],
      ['Let’s go', () => (done(), true), true],
    ]));
  }

  dispose(): void {
    this.part();
    this.drop.forEach((f) => f());
    this.pop?.();
    this.el.remove();
  }
}

/** The CSS transform that lays a box of `w` x `h` over four corners (from the top left clockwise). */
export function quad(w: number, hh: number, p: { x: number; y: number }[]): string {
  const [a, b, c, d] = p as [typeof p[0], typeof p[0], typeof p[0], typeof p[0]];
  const x1 = b.x - c.x, x2 = d.x - c.x, x3 = a.x - b.x + c.x - d.x, y1 = b.y - c.y, y2 = d.y - c.y, y3 = a.y - b.y + c.y - d.y;
  const det = x1 * y2 - x2 * y1 || 1e-9, g = (x3 * y2 - x2 * y3) / det, k = (x1 * y3 - x3 * y1) / det;
  const m = [(b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w, (d.x - a.x + k * d.x) / hh, (d.y - a.y + k * d.y) / hh, 0, k / hh, 0, 0, 1, 0, a.x, a.y, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(7)).join(',')})`;
}
