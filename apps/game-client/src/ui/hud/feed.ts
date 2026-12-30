import { MEDALS, THROWS, ARMS } from '@frontline/game-core';
import { clear, h } from '../dom';
import { CAUSES } from '../causes';
import { icon } from '../icons';
import { medalSvg } from './medals';

export type Side = 'f' | 'e' | 'w';

/** Icon of what killed: weapon, grenade, knife or something of the map; '' for a fall. */
export function killIcon(id: string): string {
  return ARMS[id] ? `w-${id}` : id in THROWS ? `g-${id}` : id === 'melee' || id === 'fists' ? 'a-melee' : CAUSES[id]?.icon ?? '';
}

export interface KillLine {
  killer: string;
  killerSide: Side;
  victim: string;
  victimSide: Side;
  /** Icon of the weapon or grenade; '' for a fall. */
  icon: string;
  headshot: boolean;
  /** The local player is part of it. */
  mine: boolean;
}

/** Kill feed: newest at the bottom, slides in from the edge, folds away when it is old. */
export class KillFeed {
  readonly el = h('div', { class: 'tr' });
  private items: { el: HTMLElement; t: number }[] = [];
  max = 4;

  add(k: KillLine): void {
    const el = h('div', { class: 'kf' + (k.mine ? ' me' : '') },
      k.killer ? h('span', { class: `nm ${k.killerSide}` }, k.killer) : null,
      h('span', { class: 'kw' }, k.icon ? icon(k.icon) : icon('k-skull'), k.headshot ? icon('k-headshot', 'ico hs') : null),
      h('span', { class: `nm ${k.victimSide}` }, k.victim));
    this.el.appendChild(el);
    this.items.push({ el, t: k.mine ? 7 : 5.5 });
    while (this.items.length > this.max) this.drop(0, true);
  }

  private drop(i: number, now = false): void {
    const [it] = this.items.splice(i, 1);
    if (!it) return;
    it.el.classList.add('out');
    setTimeout(() => it.el.remove(), now ? 140 : 240);
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]!;
      it.t -= dt;
      if (it.t <= 0) this.drop(i);
    }
  }
}

export interface KillInfo {
  victim: string;
  headshot: boolean;
  /** Kills in quick succession, this one included. */
  chain: number;
  weaponIcon: string;
  /** Metres; shown from 5 m. */
  dist?: number;
  /** What to call it, if not by the rules of a fight (Prop Hunt: found). */
  what?: string;
}

const CHAIN = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'FURY KILL', 'FRENZY'];

const IN_CARD = new Set(['headshot', 'double', 'triple', 'fury', 'frenzy']);

/**
 * What the player just earned: the kill confirmation under the crosshair, points next to it and
 * medals below the score. One medal at a time, so a good moment reads as a sequence.
 */
export class Rewards {
  readonly kill = h('div', { class: 'killcard' });
  readonly pops = h('div', { class: 'pops' });
  readonly picks = h('div', { class: 'picks' });
  readonly medals = h('div', { class: 'medals' });
  private killT = 0;
  private queue: { id: string; xp: number }[] = [];
  private medalT = 0;
  private sum = 0;
  private sumT = 0;
  private sumEl: HTMLElement | null = null;

  confirm(k: KillInfo): void {
    const chain = Math.min(5, k.chain);
    const card = h('div', { class: 'kc' + (k.headshot ? ' hs' : '') },
      // kill chains are counted in slashes of the wordmark
      chain >= 2 ? h('div', { class: 'kc-chain' }, h('span', {}, ...Array.from({ length: chain }, () => h('i'))), CHAIN[chain]!) : null,
      h('div', { class: 'kc-row' },
        h('span', { class: 'kc-ic' }, icon(k.headshot ? 'k-headshot' : k.what ? 'target' : 'k-skull')),
        h('span', { class: 'kc-l' }, k.what ?? (k.headshot ? 'HEADSHOT' : 'ELIMINATED')),
        h('b', { class: 'kc-n' }, k.victim),
        k.dist !== undefined && k.dist >= 5 ? h('span', { class: 'kc-d' }, `${Math.round(k.dist)} m`) : null));
    this.kill.replaceChildren(card);
    this.killT = 2.2;
  }

  /** Points: they add up while they keep coming, with one line per reason. */
  points(reason: string, xp: number): void {
    if (xp <= 0) return;
    if (this.sumT <= 0 || !this.sumEl) {
      clear(this.pops);
      this.sum = 0;
      this.sumEl = h('b', { class: 'pop-sum' });
      this.pops.appendChild(this.sumEl);
    }
    this.sum += xp;
    this.sumT = 1.9;
    this.sumEl.textContent = `+${this.sum}`;
    this.sumEl.classList.remove('bump');
    void this.sumEl.offsetWidth;
    this.sumEl.classList.add('bump');
    const line = h('span', { class: 'pop-l' }, reason, h('i', {}, `+${xp}`));
    this.pops.appendChild(line);
    while (this.pops.children.length > 4) this.pops.children[1]!.remove();
    this.pops.classList.remove('out');
  }

  /** Something picked up: icon and name where the points appear. */
  note(text: string, ic: string): void {
    const el = h('span', { class: 'pop-n' }, icon(ic), text);
    this.picks.appendChild(el);
    while (this.picks.children.length > 3) this.picks.firstElementChild!.remove();
    setTimeout(() => el.classList.add('out'), 1700);
    setTimeout(() => el.remove(), 2100);
  }

  medal(id: string, xp: number): void {
    // the kill confirmation already says these
    if (IN_CARD.has(id)) return;
    this.queue.push({ id, xp });
    // after a very good moment only the best ones are shown
    if (this.queue.length > 5) {
      const w = [...this.queue].sort((a, b) => (MEDALS[a.id]?.tier ?? 1) - (MEDALS[b.id]?.tier ?? 1))[0]!;
      this.queue.splice(this.queue.indexOf(w), 1);
    }
  }

  clear(): void {
    this.queue = [];
    clear(this.kill);
    clear(this.pops);
    clear(this.picks);
    clear(this.medals);
    this.sumT = this.killT = 0;
  }

  update(dt: number): void {
    if (this.killT > 0 && (this.killT -= dt) <= 0) this.kill.firstElementChild?.classList.add('out');
    if (this.sumT > 0 && (this.sumT -= dt) <= 0) this.pops.classList.add('out');
    this.medalT -= dt;
    if (this.medalT <= 0 && this.queue.length) {
      const m = this.queue.shift()!;
      const def = MEDALS[m.id];
      const el = h('div', { class: `medal t${def?.tier ?? 1}` }, h('div', { class: 'ic', html: medalSvg(m.id, def?.tier ?? 1, 48) }), h('div', { class: 'nm' }, def?.name ?? m.id));
      for (const old of Array.from(this.medals.children)) old.classList.add('aside');
      this.medals.appendChild(el);
      setTimeout(() => el.remove(), 2000);
      while (this.medals.children.length > 3) this.medals.firstElementChild!.remove();
      this.medalT = this.queue.length > 2 ? 0.42 : 0.6;
    }
  }
}
