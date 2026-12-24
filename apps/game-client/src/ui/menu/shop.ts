import { buyCosmetic, COSMETICS, isCosmeticOwned, type Cosmetic } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { camoPicture, swatchCss } from '../cosmetics';
import { nf } from '../count';
import { h, toast } from '../dom';
import { icon } from '../icons';
import { modal } from '../widgets';
import { list, tabs, type Page, type Shell, type Turntable } from './page';

type TabId = 'camo' | 'card' | 'title';
const TABS: [TabId, string][] = [['camo', 'Camos'], ['card', 'Cards'], ['title', 'Titles']];
const KIND: Record<TabId, string> = { camo: 'Weapon camo', card: 'Player card', title: 'Title' };
const RARE = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
let last: TabId = 'camo';
let chosen = '';

/** The stores: what can be had for credits, what it looks like (camos on the player's own weapon), and what is earned in other ways. */
export class ShopPage implements Page {
  readonly el = h('div', { class: 'mn-page p-shop' });
  private readonly item = h('section', { class: 'mn-p a-main', 'aria-label': 'Chosen item' });
  private readonly hold = h('div', { class: 'mn-hold' });
  private readonly bar = tabs(TABS, last, (id) => this.show(id));

  constructor(private readonly m: Shell) {
    // small pictures, all of them fetched now: a camo that is chosen is on the weapon at once
    for (const c of COSMETICS) if (c.kind === 'camo') m.stage.camo(c.id);
    this.el.append(h('div', { class: 'mn-free', 'data-free': '' }), this.item, h('section', { class: 'mn-p a-more', 'aria-label': 'Shop' }, h('h2', {}, 'Shop'), this.bar.el, this.hold, h('p', { class: 'mn-small' }, 'Everything here changes looks, never strength. No real money, no random boxes.')));
    this.bar.pick(last);
  }

  refresh(): void {
    this.show(last);
  }
  first(): HTMLElement | null {
    return this.hold.querySelector<HTMLElement>('.on') ?? this.hold.querySelector('button');
  }
  scroller(): HTMLElement | null {
    return this.hold.querySelector<HTMLElement>('[data-list]');
  }
  /** The weapon on the counter, while camos are looked at. */
  get turntable(): Turntable | undefined {
    return last === 'camo' ? this.m.hall.counter! : undefined;
  }
  leave(): void {
    // it is put down again in what it really wears
    this.lay(null);
  }

  /** The player's primary, in this camo or in its own. */
  private lay(camo: Cosmetic | null): void {
    const p = this.m.profile, c = this.m.hall.counter;
    if (!c) return;
    c.offered = !!camo;
    c.set(p.primary, p.loadouts[p.primary], camo?.id ?? p.camos[p.primary]);
  }

  private get goods(): Cosmetic[] {
    return COSMETICS.filter((c) => c.kind === last && (c.price > 0 || c.unlock?.level || c.unlock?.mastery));
  }

  private show(id: TabId): void {
    last = id;
    const p = this.m.profile, all = this.goods, had = this.hold.contains(document.activeElement);
    if (!all.some((c) => c.id === chosen)) chosen = (all.find((c) => !isCosmeticOwned(p, c.id) && c.price) ?? all[0]!).id;
    this.hold.replaceChildren(list('', h('div', { class: `mn-goods g-${id}` }, ...all.map((c) => {
      const own = isCosmeticOwned(p, c.id), on = this.worn(c);
      return h('button', {
        class: `mn-good r-${c.rarity}${c.id === chosen ? ' on' : ''}`, type: 'button', 'data-item': c.id, 'aria-pressed': String(c.id === chosen),
        onclick: () => {
          audio.play2d('ui_click', 0.4);
          this.choose(c.id);
        },
      }, this.picture(c), h('b', {}, c.name.replace(/"/g, '')), h('span', { class: 'pr' }, on ? 'In use' : own ? 'Yours' : c.price ? h('span', {}, h('i', { class: 'coin' }), nf(c.price)) : h('span', { class: 'lk' }, icon('lock'), this.how(c))));
    }))));
    this.detail();
    if (had) this.first()?.focus({ preventScroll: true });
  }

  private choose(id: string): void {
    chosen = id;
    for (const b of this.hold.querySelectorAll<HTMLElement>('.mn-good')) {
      b.classList.toggle('on', b.dataset.item === id);
      b.setAttribute('aria-pressed', String(b.dataset.item === id));
    }
    this.detail();
  }

  private worn(c: Cosmetic): boolean {
    const p = this.m.profile;
    return p.equippedCard === c.id || p.equippedTitle === c.id || p.camos[p.primary] === c.id;
  }
  private how(c: Cosmetic): string {
    return c.unlock?.level ? `Level ${c.unlock.level}` : c.unlock?.mastery ? `Mastery ${c.unlock.mastery}` : '';
  }

  /** What it looks like where it is used. */
  private picture(c: Cosmetic, large = false): HTMLElement {
    const p = this.m.profile;
    if (c.kind === 'camo') return h('span', { class: 'pic' }, camoPicture(p.primary, c));
    const card = c.kind === 'card' ? c : COSMETICS.find((x) => x.id === p.equippedCard), plate = h('span', { class: 'mn-id' }, large ? h('span', { class: 'lv' }, String(p.level)) : null, h('span', {}, h('b', {}, p.name), h('span', {}, (c.kind === 'title' ? c.name : COSMETICS.find((x) => x.id === p.equippedTitle)?.name ?? '').replace(/"/g, ''))));
    if (card) plate.style.setProperty('--card', swatchCss(card));
    return h('span', { class: 'pic' }, plate);
  }

  private detail(): void {
    const p = this.m.profile, c = COSMETICS.find((x) => x.id === chosen);
    if (!c) return;
    const own = isCosmeticOwned(p, c.id), on = this.worn(c), short = c.price - p.credits;
    const wear = (): void => {
      if (c.kind === 'card') p.equippedCard = c.id;
      else if (c.kind === 'title') p.equippedTitle = c.id;
      else p.camos[p.primary] = c.id;
      this.m.save();
      audio.play2d('ui_confirm', 0.45);
      this.show(last);
    };
    const buy = (): void => void this.m.root.appendChild(modal(`Buy ${c.name.replace(/"/g, '')}?`, [
      h('p', { class: 'fall' }, `${nf(c.price)} of your ${nf(p.credits)} credits. ${nf(-short)} are left.`),
    ], [['Cancel', () => true], ['Buy', () => {
      const r = buyCosmetic(p, c.id);
      if (r.ok) {
        this.m.save();
        audio.play2d('medal2', 0.6);
        toast(`${c.name.replace(/"/g, '')} is yours`, 'gold');
      } else toast(r.reason ?? 'That did not work');
      this.show(last);
      return true;
    }, true]]));
    const free = c.unlock?.mastery ? 'Earned with every weapon on its own, by using it.' : c.unlock?.level ? 'Earned with your level.' : '';
    this.lay(c.kind === 'camo' ? c : null);
    this.el.dataset.kind = c.kind;
    this.item.className = `mn-p a-main r-${c.rarity}`;
    this.item.replaceChildren(...(c.kind === 'camo' ? [] : [this.picture(c, true)]),
      h('div', { class: 'mn-name' }, h('b', {}, c.name.replace(/"/g, '')), h('span', {}, `${RARE[c.rarity]}. ${KIND[last]}`)),
      ...(free ? [h('p', { class: 'dim' }, free)] : []),
      h('div', { class: 'mn-go' }, on ? h('button', { class: 'btn', type: 'button', disabled: 'true' }, 'In use')
        : own ? h('button', { class: 'btn primary', type: 'button', onclick: wear }, c.kind === 'camo' ? 'Put on your primary' : 'Use it')
          : c.price ? h('button', { class: `btn${short > 0 ? '' : ' primary'}`, type: 'button', disabled: short > 0 ? 'true' : undefined, onclick: buy }, h('i', { class: 'coin' }), h('span', {}, short > 0 ? `${nf(short)} credits short` : `Buy for ${nf(c.price)}`))
            : h('button', { class: 'btn', type: 'button', disabled: 'true' }, icon('lock'), h('span', {}, c.unlock?.mastery ? `Weapon mastery ${c.unlock.mastery}` : `Level ${c.unlock?.level}`))));
  }
}
