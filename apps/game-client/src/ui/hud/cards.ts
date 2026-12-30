import type { FireMode, WeaponState } from '@frontline/game-core';
import { h, setText } from '../dom';
import { icon } from '../icons';

/** Everything a weapon card shows; built from the simulation's weapon state. */
export interface WeaponInfo {
  id: string;
  name: string;
  nick: string;
  mag: number;
  magSize: number;
  reserve: number;
  mode: FireMode;
  active: boolean;
  /** 0..1 while reloading, else -1. */
  reload: number;
  /** Put away: the hands are free. */
  away?: boolean;
}

export function weaponInfo(w: WeaponState, active: boolean, reload = -1, away = false): WeaponInfo {
  return { id: w.id, name: w.def.name, nick: w.def.nickname, mag: w.mag, magSize: w.def.magSize, reserve: w.reserve, mode: w.def.fireMode, active, reload: active ? reload : -1, away };
}

const MODE_LABEL: Record<string, string> = { auto: 'AUTO', semi: 'SEMI', burst: 'BURST', pump: 'PUMP', bolt: 'BOLT' };

/** Low from a quarter of the magazine (at least one round for bolt-action and shotguns). */
export function ammoState(mag: number, magSize: number): '' | 'low' | 'empty' {
  if (magSize <= 0) return '';
  return mag <= 0 ? 'empty' : mag <= Math.max(1, Math.ceil(magSize * 0.25)) ? 'low' : '';
}

/**
 * One weapon: picture, rounds in the magazine, reserve, fire mode and a magazine line. The touch
 * buttons and the desktop dock use the same card in different sizes (CSS).
 */
export class WeaponCard {
  readonly el: HTMLElement;
  private pic: HTMLElement;
  private mag: HTMLElement;
  private res: HTMLElement;
  private name: HTMLElement;
  private mode: HTMLElement;
  private bar: HTMLElement;
  private id = '';
  private lastMag = -1;

  constructor(cls = '') {
    this.pic = h('span', { class: 'wc-pic' });
    this.mag = h('b', { class: 'wc-mag' });
    this.res = h('span', { class: 'wc-res' });
    this.name = h('span', { class: 'wc-name' });
    this.mode = h('span', { class: 'wc-mode' });
    this.bar = h('i');
    this.el = h('div', { class: `wcard ${cls}` }, this.pic, h('span', { class: 'wc-info' }, this.name, this.mode), h('span', { class: 'wc-ammo' }, this.mag, this.res), h('span', { class: 'wc-bar' }, this.bar));
  }

  set(w: WeaponInfo): void {
    if (w.id !== this.id) {
      this.id = w.id;
      this.pic.replaceChildren(icon(`w-${w.id}`));
      setText(this.name, w.name);
      const m = w.magSize <= 0 ? 'BLADE' : MODE_LABEL[w.mode] ?? String(w.mode).toUpperCase();
      this.mode.replaceChildren(h('em', { class: `fm ${w.mode}` }, h('i'), h('i'), h('i')), m);
      this.lastMag = -1;
    }
    const st = ammoState(w.mag, w.magSize);
    const c = this.el.classList;
    c.toggle('active', w.active && !w.away);
    c.toggle('away', !!w.away);
    c.toggle('low', st === 'low');
    c.toggle('empty', st === 'empty');
    c.toggle('reloading', w.reload >= 0);
    setText(this.mag, w.magSize > 0 ? String(w.mag) : '');
    setText(this.res, w.magSize > 0 ? String(w.reserve) : '');
    // the line shows the magazine; while reloading it fills with the reload
    const f = w.reload >= 0 ? w.reload : w.magSize > 0 ? w.mag / w.magSize : 1;
    if (f !== this.lastMag) {
      this.lastMag = f;
      this.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, f)).toFixed(3)})`;
    }
  }
}

export interface ItemInfo {
  /** Icon name, or '' for an empty slot. */
  icon: string;
  count: number;
  /** Lit: in the hand or being used. */
  active?: boolean;
  /** Greyed out by the game although there is one (full health, armour full, dead). */
  off?: boolean;
  /** 0..1 progress of using it. */
  use?: number;
}

/** Fills the face of an item button or slot: picture, count, and the state classes around it. */
export class ItemFace {
  private pic: HTMLElement;
  private n: HTMLElement;
  private ic = '';

  constructor(readonly host: HTMLElement) {
    this.pic = h('span', { class: 'it-pic' });
    this.n = h('b', { class: 'it-n' });
    host.classList.add('item');
    host.append(this.pic, this.n);
  }

  set(i: ItemInfo): void {
    if (i.icon !== this.ic) {
      this.ic = i.icon;
      this.pic.replaceChildren(icon(i.icon));
      if (this.host.isConnected) {
        this.host.classList.remove('swapped');
        void this.host.offsetWidth;
        this.host.classList.add('swapped');
      }
    }
    setText(this.n, i.count > 0 ? String(i.count) : '');
    const c = this.host.classList;
    c.toggle('none', i.count <= 0);
    c.toggle('off', !!i.off && i.count > 0);
    c.toggle('lit', !!i.active);
    const u = i.use ?? 0;
    c.toggle('using', u > 0);
    const v = u > 0 ? u.toFixed(3) : '0';
    if (this.host.style.getPropertyValue('--use') !== v) this.host.style.setProperty('--use', v);
  }
}
