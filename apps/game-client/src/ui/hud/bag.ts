/**
 * What one carries in Battle Royale: both weapons with everything on them, rounds, medicine, grenades, spare parts. A press on a thing
 * fits it, uses it or lays it down. Works with a mouse, a finger, the arrow keys and a controller (ui/focusNav.ts).
 */
import {
  ATTACHMENTS, CALIBRES, CALIBRE_IDS, MED_IDS, PACKS, PART_ROOM, RARITY, SLOTS, THROW_IDS, VESTS, fits, gearName, goodOf, kgOf, sizeOf, worthOf, partRarity, rarityOf, calibreOf,
  type AttachmentSlot, type Calibre, type GearId, type PlayerState, type Royale,
} from '@frontline/game-core';
import { h } from '../dom';
import { icon } from '../icons';
import { itemIcon } from '../hud';
import { pushLayer, type Layer } from '../focusNav';

type Free = Exclude<GearId, 'ammo'>;

export class BagPanel {
  readonly el = h('div', { class: 'bagp', style: { display: 'none' } });
  private off: (() => void) | null = null;
  private said = '';
  onClose: (() => void) | null = null;
  /** Medicine picked here is used as soon as the bag is shut. */
  onUse: ((id: GearId) => void) | null = null;

  get open(): boolean {
    return !!this.off;
  }

  show(on: boolean, r: Royale, me: PlayerState | null): void {
    if (on === this.open) return;
    if (!on) {
      this.off!();
      this.off = null;
      this.el.style.display = 'none';
      return;
    }
    if (!me) return;
    this.said = '';
    this.el.style.display = '';
    this.draw(r, me);
    const layer: Layer = { el: this.el, back: () => this.onClose?.(), scroller: () => this.el, first: () => this.el.querySelector('button') };
    this.off = pushLayer(layer);
  }

  draw(r: Royale, me: PlayerState): void {
    const raid = r.grounded;
    const mine = r.of.get(me.id);
    if (!mine) return;
    const { bag } = mine, sig = JSON.stringify([bag, me.gear.count, me.gear.armor, me.current, me.weapons.map((w) => [w.id, w.loadout, w.mag])]);
    if (sig === this.said) return;
    this.said = sig;
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.key, top = this.el.scrollTop;
    const act = (key: string, cls: string, title: string, fn: () => void, ...kids: (HTMLElement | string | null)[]): HTMLElement =>
      h('button', { type: 'button', class: cls, 'data-key': key, 'aria-label': title, title, onclick: () => (fn(), this.draw(r, me)) }, ...kids);
    const drop = (key: string, name: string, fn: () => void): HTMLElement => act(`drop-${key}`, 'dr', `Drop ${name}`, fn, icon('arrow-down'));

    const guns = [0, 1].map((slot) => {
      const w = me.weapons[slot];
      if (!w) return h('section', { class: 'gun none' }, h('span', {}, 'Empty hand. Find a second weapon'));
      const cal = calibreOf(w.def), rare = rarityOf({ k: 'gun', id: w.id, fit: w.loadout, mag: w.mag });
      return h('section', { class: `gun r${rare}${slot === me.current ? ' cur' : ''}` },
        h('header', {}, icon(`w-${w.id}`), h('b', {}, w.def.name), h('small', {}, RARITY[rare]), h('span', { class: 'am' }, `${w.mag} / ${bag.ammo[cal]} · ${CALIBRES[cal].short}`),
          me.weapons.length > 1 ? drop(`gun${slot}`, w.def.name, () => r.leave(me, { k: 'gun', slot })) : null),
        h('div', { class: 'sl' }, ...w.def.slots.map((s: AttachmentSlot) => {
          const id = w.loadout[s];
          return id
            ? act(`on${slot}${s}`, `part r${partRarity(id)}`, `Take off ${ATTACHMENTS[id]!.name}`, () => r.strip(me, slot, s), icon(`x-${id}`), h('span', {}, ATTACHMENTS[id]!.name))
            : h('div', { class: 'part no' }, h('span', {}, SLOTS[s] ?? s));
        })));
    });
    const thing = (id: Free): HTMLElement | null => {
      const n = me.gear.count[id];
      if (n <= 0) return null;
      const med = (MED_IDS as readonly string[]).includes(id) || id === 'plate';
      return h('div', { class: 'it' }, med ? act(`use-${id}`, 'us', `Use ${gearName(id)}`, () => this.onUse?.(id), icon(itemIcon(id)), h('span', {}, gearName(id)), h('b', {}, `${n}/${r.cap(mine, id)}`))
        : h('div', { class: 'us' }, icon(itemIcon(id)), h('span', {}, gearName(id)), h('b', {}, `${n}/${r.cap(mine, id)}`)), drop(id, gearName(id), () => r.leave(me, { k: 'gear', id })));
    };
    const rounds = CALIBRE_IDS.filter((c) => bag.ammo[c] > 0).map((c: Calibre) => h('div', { class: 'it' },
      h('div', { class: 'us' }, icon('bullet'), h('span', {}, CALIBRES[c].name), h('b', {}, `${bag.ammo[c]}/${r.ammoCap(mine, c)}`)), drop(c, CALIBRES[c].name, () => r.leave(me, { k: 'ammo', cal: c }, CALIBRES[c].stack))));
    const parts = bag.parts.map((id, i) => {
      const slot = [me.current, 1 - me.current].find((s) => me.weapons[s] && fits(ATTACHMENTS[id]!, me.weapons[s]!.def));
      return h('div', { class: `it r${partRarity(id)}` }, slot === undefined ? h('div', { class: 'us dim' }, icon(`x-${id}`), h('span', {}, ATTACHMENTS[id]!.name), h('b', {}, 'fits neither'))
        : act(`fit${i}`, 'us', `Fit ${ATTACHMENTS[id]!.name}`, () => r.fit(me, slot, id), icon(`x-${id}`), h('span', {}, ATTACHMENTS[id]!.name), h('b', {}, `to ${me.weapons[slot]!.def.name}`)), drop(`part${i}`, ATTACHMENTS[id]!.name, () => r.leave(me, { k: 'part', id })));
    });
    const group = (t: string, note: string, kids: (HTMLElement | null)[]): HTMLElement => h('section', { class: 'gr' }, h('h4', {}, t, h('small', {}, note)), ...(kids.some(Boolean) ? kids : [h('p', {}, 'Nothing')]));
    const worth = worthOf(bag.goods), cells = r.free(mine) + sizeOf(bag.goods);
    const goods = [...new Set(bag.goods)].sort((a, b) => goodOf(b).value - goodOf(a).value).map((id) => {
      const g = goodOf(id), n = bag.goods.filter((x) => x === id).length;
      return h('div', { class: `it r${g.rarity}` }, h('div', { class: 'us good', title: `${g.kg} kg, ${g.size} of the bag` }, icon(`good-${id}`), h('span', {}, n > 1 ? `${n} × ${g.name}` : g.name, h('small', {}, `${g.kg * n} kg · ${g.size * n}`)), h('b', {}, String(g.value * n))), drop(`good-${id}`, g.name, () => r.leave(me, { k: 'good', id })));
    });
    const load = !raid ? null : h('section', { class: 'gr goods' }, h('h4', {}, 'Worth something', h('small', {}, `${worth} in all · ${kgOf(bag.goods).toFixed(1)} kg · ${sizeOf(bag.goods)} of ${cells} places`)), goods.length ? h('div', { class: 'gg' }, ...goods) : h('p', {}, 'Nothing yet. A bigger pack holds more'));
    this.el.replaceChildren(
      h('header', { class: 'bh' }, h('b', {}, 'Bag'), h('span', { class: `r${bag.vest}` }, icon('vest'), `${VESTS[bag.vest].name} · ${Math.round(me.gear.armor)}/${VESTS[bag.vest].armor}`), h('span', { class: `r${bag.pack}` }, icon('x-pack'), PACKS[bag.pack].name),
        act('close', 'x', 'Close the bag', () => this.onClose?.(), icon('x-cancel'))),
      h('div', { class: 'gs' }, ...guns),
      ...(load ? [load] : []),
      h('div', { class: 'cols' }, group('Medicine', '', [...MED_IDS.map(thing), thing('plate')]), group('Rounds and grenades', '', [...rounds, ...THROW_IDS.map(thing)]), group('Spare parts', `${bag.parts.length}/${Math.floor(PART_ROOM * r.room(mine))}`, parts)));
    this.el.scrollTop = top;
    if (focus) this.el.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus();
  }
}
