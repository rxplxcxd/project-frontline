/**
 * What one lands with in Salvage, the store, the harbour office and its tasks: one screen with three tabs, the same on every device. A press
 * on a thing moves it (on, off, bought, sold); what it does stands beside it.
 */
import {
  ATTACHMENTS, buy, CALIBRES, CALIBRE_IDS, calibreOf, doff, gearName, goodOf, GOOD_IDS, outfit, PACKS, partRarity, priceOf, BACK, rarityOf, riskOf, sell, sellGoods, SLOTS, stock, taskText, VESTS, WARES, WEAPONS, wear, worthOf,
  type AttachmentSlot, type Gun, type Level, type Ware,
} from '@frontline/game-core';
import { saveStash, stash } from '../../core/salvage';
import { h } from '../dom';
import { icon } from '../icons';
import { itemIcon } from '../hud';
import { nf } from '../count';
import { audio } from '../../audio/audio';
import { click, list, tabs } from './page';

type Tab = 'kit' | 'office' | 'tasks';
type Free = Extract<Ware, { k: 'gear' }>['id'];

const nameOf = (w: Ware): string => (w.k === 'gun' ? WEAPONS[w.id]!.name : w.k === 'ammo' ? CALIBRES[w.cal].name : w.k === 'gear' ? gearName(w.id) : w.k === 'vest' ? VESTS[w.lv].name : w.k === 'pack' ? PACKS[w.lv].name : ATTACHMENTS[(w as { id: string }).id]!.name);
const picOf = (w: Ware): string => (w.k === 'gun' ? `w-${w.id}` : w.k === 'ammo' ? 'bullet' : w.k === 'gear' ? itemIcon(w.id) : w.k === 'vest' ? 'vest' : w.k === 'pack' ? 'x-pack' : `x-${(w as { id: string }).id}`);
const rareOf = (w: Ware): number => (w.k === 'vest' || w.k === 'pack' ? w.lv : w.k === 'part' ? partRarity(w.id) : w.k === 'gun' ? rarityOf({ k: 'gun', id: w.id, fit: {}, mag: 0 }) : 0);
const about = (w: Ware): string => (w.k === 'gun' ? CALIBRES[calibreOf(WEAPONS[w.id]!)].name : w.k === 'ammo' ? `${CALIBRES[w.cal].stack} rounds` : w.k === 'vest' ? `Holds ${VESTS[w.lv].armor}` : w.k === 'pack' ? `Room ×${PACKS[w.lv].room}` : w.k === 'part' ? SLOTS[ATTACHMENTS[w.id]!.slot] ?? '' : '');
const fitted = (g: Gun): string => Object.values(g.fit).map((id) => ATTACHMENTS[id!]?.name).filter(Boolean).join(', ');

export class StashPane {
  readonly el: HTMLElement;
  private readonly body = h('div', { class: 'sv-body' });
  private readonly bar;
  private readonly money = h('span', { class: 'sv-money' });
  private tab: Tab = 'kit';

  constructor() {
    this.bar = tabs<Tab>([['kit', 'Kit'], ['office', 'Harbour office'], ['tasks', 'Tasks']], 'kit', (t) => ((this.tab = t), t === 'office' && audio.needSalvage(), this.draw()));
    this.el = h('div', { class: 'sv' }, h('div', { class: 'sv-top' }, this.bar.el, this.money), this.body);
    this.bar.pick('kit');
  }

  scroller(): HTMLElement | null {
    return this.body.querySelector('[data-list]');
  }
  turn(by: -1 | 1): boolean {
    return this.bar.turn(by);
  }

  /** One thing with what a press does to it. */
  private row(key: string, pic: string, rare: number, name: string, sub: string, n: string, does: string, fn: (() => void) | null): HTMLElement {
    return h('button', {
      class: `mn-row sv-row r${rare}`, type: 'button', 'data-key': key, disabled: !fn, 'aria-label': fn ? `${does}: ${name}` : name,
      onclick: () => {
        // money changes hands: one hears the till
        if (does === 'Buy' || does === 'Sell') audio.play2d('till', 0.5);
        else click(0.35);
        fn?.();
        saveStash();
        this.draw();
      },
    }, icon(pic), h('span', { class: 'tx' }, h('b', {}, name), sub ? h('span', {}, sub) : null), h('span', { class: 'tg' }, n ? h('b', {}, n) : null, does ? h('i', {}, does) : null));
  }
  private col(name: string, note: string, kids: HTMLElement[], none: string, head: Node | null = null): HTMLElement {
    return h('div', { class: 'sv-col' }, h('h3', {}, name, h('span', {}, note)), head, ...(kids.length ? kids : [h('p', { class: 'dim' }, none)]));
  }

  private draw(): void {
    const s = stash(), focus = (this.body.contains(document.activeElement) ? document.activeElement as HTMLElement : null)?.dataset.key, near = focus ? [...this.body.querySelectorAll<HTMLElement>('button')].findIndex((b) => b.dataset.key === focus) : -1;
    const top = this.scroller()?.scrollTop ?? 0;
    this.money.replaceChildren(h('b', {}, nf(s.money)), ' in the till');
    const kids = this.tab === 'kit' ? this.kit() : this.tab === 'office' ? this.office() : this.tasks();
    this.body.replaceChildren(list('sv-list', ...kids));
    const l = this.scroller();
    if (l) l.scrollTop = top;
    if (near >= 0) {
      const all = [...this.body.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      (all.find((b) => b.dataset.key === focus) ?? all[Math.min(near, all.length - 1)])?.focus({ preventScroll: true });
    }
  }

  // ---------------------------------------------------------------- on and off
  private kit(): HTMLElement[] {
    const s = stash(), { on, store } = s, row = (w: Ware, key: string, n: string, does: string, fn: () => void, name = nameOf(w), sub = about(w)) => this.row(key, picOf(w), rareOf(w), name, sub, n, does, fn);
    const gear = (o: Partial<Record<Free, number>>): Free[] => (Object.keys(o) as Free[]).filter((id) => (o[id] ?? 0) > 0), levels = [3, 2, 1] as Level[];
    const mine = [
      ...on.guns.flatMap((g, i) => [row({ k: 'gun', id: g.id }, `on-gun${i}`, '', 'Take off', () => doff(s, { k: 'gun', id: g.id }, i), undefined, fitted(g) || undefined),
        ...(Object.entries(g.fit) as [AttachmentSlot, string][]).map(([slot, id]) => row({ k: 'part', id }, `on-part${i}${slot}`, '', 'Take off', () => doff(s, { k: 'part', id }, i), undefined, `On the ${WEAPONS[g.id]!.name}`))]),
      ...(on.vest ? [row({ k: 'vest', lv: on.vest }, 'on-vest', '', 'Take off', () => doff(s, { k: 'vest', lv: on.vest as Level }))] : []),
      ...(on.pack ? [row({ k: 'pack', lv: on.pack }, 'on-pack', '', 'Take off', () => doff(s, { k: 'pack', lv: on.pack as Level }))] : []),
      ...CALIBRE_IDS.filter((c) => on.ammo[c] > 0).map((cal) => row({ k: 'ammo', cal }, `on-${cal}`, String(on.ammo[cal]), 'Take off', () => doff(s, { k: 'ammo', cal }), undefined, '')),
      ...gear(on.gear).map((id) => row({ k: 'gear', id }, `on-${id}`, `${on.gear[id]}`, 'Take off', () => doff(s, { k: 'gear', id }))),
    ];
    const kept = [
      ...store.guns.map((g, i) => row({ k: 'gun', id: g.id }, `gun${i}`, '', 'Take along', () => wear(s, { k: 'gun', id: g.id }, i), undefined, fitted(g) || undefined)),
      ...levels.filter((lv) => store.vests[lv - 1]! > 0).map((lv) => row({ k: 'vest', lv }, `vest${lv}`, String(store.vests[lv - 1]), 'Put on', () => wear(s, { k: 'vest', lv }))),
      ...levels.filter((lv) => store.packs[lv - 1]! > 0).map((lv) => row({ k: 'pack', lv }, `pack${lv}`, String(store.packs[lv - 1]), 'Put on', () => wear(s, { k: 'pack', lv }))),
      ...CALIBRE_IDS.filter((c) => store.ammo[c] > 0).map((cal) => row({ k: 'ammo', cal }, cal, String(store.ammo[cal]), 'Take along', () => wear(s, { k: 'ammo', cal }), undefined, '')),
      ...gear(store.gear).map((id) => row({ k: 'gear', id }, id, `${store.gear[id]}`, 'Take along', () => wear(s, { k: 'gear', id }))),
      ...[...new Set(store.parts)].sort((a, b) => partRarity(b) - partRarity(a)).map((id) => row({ k: 'part', id }, `part-${id}`, String(store.parts.filter((p) => p === id).length), 'Fit', () => wear(s, { k: 'part', id }))),
    ];
    const risk = riskOf(s), all = (key: string, label: string, fn: () => void): HTMLElement => h('button', { class: 'btn', type: 'button', 'data-key': key, onclick: () => (click(), fn(), saveStash(), this.draw()) }, label);
    const off = (): void => {
      while (on.guns.length) doff(s, { k: 'gun', id: '' });
      if (on.vest) doff(s, { k: 'vest', lv: on.vest as Level });
      if (on.pack) doff(s, { k: 'pack', lv: on.pack as Level });
      for (const cal of CALIBRE_IDS) while (doff(s, { k: 'ammo', cal }));
      for (const id of gear(on.gear)) while (doff(s, { k: 'gear', id }));
    };
    return [
      h('div', { class: 'sv-head' }, h('p', { class: 'sv-say' }, risk ? h('b', {}, `At risk: ${nf(risk)}. `) : h('b', {}, 'Nothing at risk. '), risk ? 'If you do not get away, all of this is gone, and so it is when you leave the match or close the page.' : 'Without a weapon of your own the harbour lends you a pistol, rounds and two bandages, as often as you like.'),
        h('div', { class: 'sv-acts' }, all('dress', 'Dress for me', () => outfit(s)), mine.length ? all('strip', 'Take everything off', off) : null)),
      h('div', { class: 'sv-cols' }, this.col('With you', on.guns.length ? '' : 'The harbour lends a pistol', mine, 'Nothing of your own yet.'), this.col('In the store', 'Safe here', kept, 'The store is empty. The harbour office sells what you need.')),
    ];
  }

  // ---------------------------------------------------------------- the office
  private office(): HTMLElement[] {
    const s = stash(), o = s.store, worth = worthOf(o.goods);
    const wares = WARES.map((w) => {
      const p = priceOf(w), can = s.money >= p;
      return this.row(`buy-${w.k}${'id' in w ? w.id : 'cal' in w ? w.cal : w.lv}`, picOf(w), rareOf(w), nameOf(w), about(w), nf(p), can ? 'Buy' : 'Too dear', can ? () => buy(s, w) : null);
    });
    const goods = GOOD_IDS.filter((id) => o.goods.includes(id)).sort((a, b) => goodOf(b).value - goodOf(a).value).map((id) => {
      const g = goodOf(id), n = o.goods.filter((x) => x === id).length;
      return this.row(`good-${id}`, `good-${id}`, g.rarity, g.name, n > 1 ? `${n} of them` : '', nf(g.value), 'Sell', () => sell(s, { k: 'good', id }));
    });
    const sale = (w: Ware, key: string, at = 0, sub = ''): HTMLElement | null => {
      const n = stock(s, w), least = w.k === 'ammo' ? CALIBRES[w.cal].stack : 1, g = w.k === 'gun' ? o.guns[at] : null;
      if (n < least) return null;
      const got = Math.floor(((g ? Object.values(g.fit).reduce((x, id) => x + priceOf({ k: 'part', id: id! }), 0) : 0) + priceOf(w)) * BACK);
      return this.row(key, picOf(w), rareOf(w), nameOf(w), sub || (w.k === 'ammo' ? `${least} of ${n}` : n > 1 && w.k !== 'gun' ? `${n} of them` : ''), nf(got), 'Sell', () => sell(s, w, at));
    };
    const own = [
      ...o.guns.map((g, i) => sale({ k: 'gun', id: g.id }, `s-gun${i}`, i, fitted(g))), ...([1, 2, 3] as Level[]).flatMap((lv) => [sale({ k: 'vest', lv }, `s-vest${lv}`), sale({ k: 'pack', lv }, `s-pack${lv}`)]),
      ...[...new Set(o.parts)].map((id) => sale({ k: 'part', id }, `s-${id}`)), ...CALIBRE_IDS.map((cal) => sale({ k: 'ammo', cal }, `s-${cal}`)), ...(Object.keys(o.gear) as Free[]).map((id) => sale({ k: 'gear', id }, `s-${id}`)),
    ].filter((x): x is HTMLElement => !!x);
    return [h('div', { class: 'sv-cols' },
      h('div', { class: 'sv-col' },
        h('h3', {}, 'What you brought', h('span', {}, 'Full price')),
        worth ? h('button', { class: 'btn primary', type: 'button', 'data-key': 'all', onclick: () => (audio.play2d('till', 0.6), sellGoods(s), saveStash(), this.draw()) }, h('span', {}, `Sell all for ${nf(worth)}`)) : null,
        ...(goods.length ? goods : [h('p', { class: 'dim' }, 'Nothing yet. What you carry to a landing lies here afterwards.')]),
        h('h3', {}, 'Sell from the store', h('span', {}, `${Math.round(BACK * 100)}% of its price`)), ...own),
      this.col('Buy', 'Goes into the store', wares, ''))];
  }

  // ---------------------------------------------------------------- tasks
  private tasks(): HTMLElement[] {
    const s = stash();
    return [h('div', { class: 'sv-cols' },
      this.col('One for the next raid', 'New ones after every raid', s.offers.map((t, i) => {
        const { name, line } = taskText(t), on = i === s.task, el = this.row(`task${i}`, t.kind === 'bring' ? `good-${t.what}` : t.kind === 'safe' ? 'lock' : t.kind === 'place' ? 'map' : t.kind === 'quiet' ? 'x-suppressor' : 'x-pouch', 0, name, line, nf(t.pay), on ? 'Taken' : 'Take', () => (s.task = i));
        el.classList.toggle('on', on);
        el.setAttribute('aria-pressed', String(on));
        return el;
      }), ''),
      h('div', { class: 'sv-col' }, h('h3', {}, 'Your raids', h('span', {}, s.raids ? `${s.out} of ${s.raids} got away` : '')),
        ...(s.log.length ? s.log.map((l) => h('div', { class: `sv-log ${l.out ? 'out' : ''}` }, h('b', {}, l.out ? 'Got away' : 'Lost'), h('span', {}, l.out ? `Goods worth ${nf(l.worth)}${l.task ? `, task ${nf(l.task)}` : ''}` : l.lost ? `Kit worth ${nf(l.lost)}` : 'Only what was lent'))) : [h('p', { class: 'dim' }, 'None yet.')]),
        h('p', { class: 'dim' }, 'A practice stash: it is kept in this browser only and has nothing to do with your credits.')))];
  }
}
