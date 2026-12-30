import {
  applyAttachments, ATTACHMENTS, buyAttachment, COSMETICS, isAttachmentUnlocked, isCosmeticOwned, isWeaponUnlocked, KIT_IDS, KITS, masteryXpForLevel, MAX_MASTERY, MEDS, nextUnlock, PLATE, PRIMARY_IDS, BLADES, isBlade, type BladeDef, SECOND_IDS, THROWS, ttkMs, ARMS, WEAPONS,
  type AttachmentDef, type AttachmentSlot, type GearId, type Loadout, type StatMods, type WeaponDef,
  SLOTS,
 } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { camoPicture } from '../cosmetics';
import { nf } from '../count';
import { h, toast } from '../dom';
import { itemIcon } from '../hud';
import { icon } from '../icons';
import { buildSightRows } from '../settingsRows';
import { modal } from '../widgets';
import { click, list, meter, tabs, type Page, type Shell, type Turntable } from './page';

type TabId = 'arms' | 'attach' | 'camo' | 'kit';
export const CLASS_NAMES: Record<string, string> = { BLADE: 'Blade', AR: 'Assault rifle', SMG: 'Submachine gun', SHOTGUN: 'Shotgun', SNIPER: 'Sniper rifle', DMR: 'Marksman rifle', PISTOL: 'Pistol', LMG: 'Machine gun' };
/** What an empty slot is shown with: the simplest part that fits there. */
const BARE: Record<AttachmentSlot, string> = { optic: 'reddot', muzzle: 'flashhider', barrel: 'shortbarrel', underbarrel: 'vgrip', magazine: 'fastmag', laser: 'laser' };
/** The label of a slot sits above or below the weapon, so that the lines do not cross it. */
const BELOW = new Set<AttachmentSlot>(['underbarrel', 'magazine']);

interface Bar {
  name: string;
  get(d: WeaponDef): number;
  text(v: number): string;
  /** Less is better. */
  low?: boolean;
}
const BARS: Bar[] = [
  { name: 'Damage', get: (d) => d.damage.max * d.pellets, text: (v) => String(Math.round(v)) },
  { name: 'Range', get: (d) => d.damage.rangeEnd, text: (v) => `${Math.round(v)} m` },
  { name: 'Fire rate', get: (d) => d.rpm, text: (v) => `${Math.round(v)}/min` },
  { name: 'Rounds', get: (d) => d.magSize, text: (v) => String(Math.round(v)) },
  { name: 'Recoil', get: (d) => d.recoil.vertical + d.recoil.horizontal * 0.6, text: (v) => (v * 57.3).toFixed(2) + '°', low: true },
  { name: 'Aim time', get: (d) => d.adsTime, text: (v) => `${Math.round(v * 1000)} ms`, low: true },
  { name: 'Hip fire', get: (d) => d.spread.hip, text: (v) => (v * 57.3).toFixed(1) + '°', low: true },
  { name: 'Speed', get: (d) => d.moveSpeedMult, text: (v) => `${Math.round(v * 100)}%` },
  { name: 'Weight', get: (d) => d.build.mass, text: (v) => `${v.toFixed(1)} kg`, low: true },
  { name: 'Reload', get: (d) => d.reloadTime + (d.perShellReload ? (d.magSize - 1) * d.perShellReload : 0), text: (v) => `${v.toFixed(1)} s`, low: true },
];
/** Smallest and largest value over all weapons with everything they can carry: the ends of the bars. */
const ENDS = BARS.map((b) => {
  const v = Object.values(WEAPONS).map((w) => b.get(w));
  return [Math.min(...v), Math.max(...v)] as const;
});
const share = (i: number, v: number): number => {
  const [lo, hi] = ENDS[i]!, k = Math.min(1.12, Math.max(-0.1, (v - lo) / Math.max(1e-6, hi - lo)));
  return 0.14 + 0.72 * (BARS[i]!.low ? 1 - k : k);
};

const SAYS: [keyof StatMods, string, boolean][] = [['damageRange', 'range', true], ['recoilV', 'upward recoil', false], ['recoilH', 'sideways recoil', false], ['adsTime', 'aim time', false], ['spreadHip', 'hip fire spread', false], ['magSize', 'rounds', true], ['reloadTime', 'reload time', false], ['moveSpeed', 'speed', true], ['sprintToFire', 'sprint to fire', false]];
/** What an attachment changes, in numbers. */
function effects(a: AttachmentDef): HTMLElement {
  const out = h('span', { class: 'fx' });
  if (a.mods.suppressed) out.append(h('i', { class: 'up' }, 'Not on the minimap when firing'));
  if (a.glass) {
    const { steps, turns } = a.glass, most = steps[steps.length - 1]!;
    out.append(h('i', { class: 'up' }, `${steps[0] === most ? most : a.glass.two ? `${steps[0]} or ${most}` : `${steps[0]} to ${most}`}x inside the glass${a.glass.two ? ', two sights in one' : turns ? ', turned freely' : steps.length > 1 ? ', in steps' : ''}`));
  }
  for (const [k, what, more] of SAYS) {
    const v = a.mods[k] as number | undefined;
    if (!v || v === 1) continue;
    const pct = Math.round((v - 1) * 100);
    out.append(h('i', { class: pct > 0 === more ? 'up' : 'down' }, `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% ${what}`));
  }
  // what is felt in the hands
  if (Math.abs(a.mass) >= 0.15) out.append(h('i', { class: a.mass > 0 ? 'down' : 'up' }, `${a.mass > 0 ? '+' : '−'}${Math.abs(a.mass).toFixed(1)} kg`));
  return out;
}

let last: { tab: TabId; id: string } = { tab: 'attach', id: '' };

/** What a blade is judged by. */
const EDGE: { name: string; of(d: BladeDef): number; text(d: BladeDef): string }[] = [
  { name: 'Damage', of: (d) => d.strike.damage / 100, text: (d) => String(d.strike.damage) },
  { name: 'Behind', of: (d) => d.strike.back / 150, text: (d) => (d.strike.back >= 140 ? 'Kills' : String(d.strike.back)) },
  { name: 'Reach', of: (d) => d.strike.range / 2.5, text: (d) => `${d.strike.range.toFixed(1)} m` },
  { name: 'Speed', of: (d) => 0.38 / d.strike.rest, text: (d) => `${Math.round(60 / d.strike.rest)}/min` },
  { name: 'Pace', of: (d) => (d.moveSpeedMult - 0.8) / 0.34, text: (d) => `${Math.round(d.moveSpeedMult * 100)} %` },
];

/** The work bench: the weapon in the light, what can be put on it, how it looks and what goes into the pouches. */
export class WeaponsPage implements Page {
  readonly el = h('div', { class: 'mn-page p-weapons' });
  readonly turntable: Turntable;
  private id: string;
  private slot: AttachmentSlot | null = null;
  /** Something looked at that is not put on yet. */
  private trial: { lo?: Loadout; camo?: string | null } | null = null;
  private readonly arms = h('section', { class: 'mn-p a-main', 'aria-label': 'Weapons' });
  private readonly side = h('section', { class: 'mn-p a-more', 'aria-label': 'Gunsmith' });
  private readonly stats = h('section', { class: 'mn-stats a-stats', 'aria-label': 'Values' });
  private readonly hold = h('div', { class: 'mn-hold' });
  private readonly calls = h('div', { class: 'mn-calls' });
  /** How large the names of the slots are: they are asked once, not in every picture. */
  private readonly sizes = new WeakMap<HTMLElement, { w: number; h: number }>();
  private bar: ReturnType<typeof tabs<TabId>>;
  private marks = new Map<AttachmentSlot, HTMLElement>();

  constructor(private readonly m: Shell) {
    const p = m.profile;
    this.id = ARMS[last.id] ? last.id : p.primary;
    this.turntable = m.hall.bench!;
    this.bar = this.makeTabs();
    this.el.append(this.arms, h('div', { class: 'mn-free', 'data-free': '' }), this.stats, this.side, this.calls);
    this.refresh();
  }

  private makeTabs(): ReturnType<typeof tabs<TabId>> {
    const wide = this.m.fit === 'wide', defs: [TabId, string][] = [...(wide ? [] : [['arms', 'Weapon'] as [TabId, string]]), ['attach', 'Attachments'], ['camo', 'Camo'], ['kit', 'Field kit']];
    return tabs(defs, wide && last.tab === 'arms' ? 'attach' : last.tab, (t) => this.show(t));
  }

  refresh(): void {
    this.bar = this.makeTabs();
    this.side.replaceChildren(this.bar.el, this.hold);
    this.renderArms();
    this.bar.pick(this.bar.at);
    this.wear();
  }

  back(): boolean {
    if (this.slot && this.bar.at === 'attach') {
      this.open(null);
      return true;
    }
    return false;
  }
  first(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>('.a-main .on') ?? this.hold.querySelector('button');
  }
  scroller(): HTMLElement | null {
    return this.hold.querySelector<HTMLElement>('[data-list]');
  }
  leave(): void {
    if (!this.trial) return;
    this.trial = null;
    this.wear();
  }

  private get lo(): Loadout {
    return (this.m.profile.loadouts[this.id] ??= {});
  }

  /** What is on the bench: what the player carries, or what is being tried. */
  private wear(): void {
    const p = this.m.profile, lo = this.trial?.lo ?? this.lo, camo = this.trial?.camo !== undefined ? this.trial.camo : p.camos[this.id];
    this.m.hall.bench!.set(this.id, lo, camo);
    this.renderStats();
    this.placeCalls();
  }

  private show(t: TabId): void {
    last.tab = t;
    if (this.trial) {
      this.trial = null;
      this.wear();
    }
    if (t !== 'attach') this.open(null, false);
    this.hold.replaceChildren(t === 'arms' ? this.armList() : t === 'attach' ? this.attach() : t === 'camo' ? this.camo() : this.kit());
    this.el.dataset.tab = t;
  }

  // ---------------------------------------------------------------- which one
  private renderArms(): void {
    this.arms.replaceChildren(h('h2', {}, 'Weapons'), this.armList());
  }

  private armList(): HTMLElement {
    const p = this.m.profile, row = (id: string) => {
      const w = ARMS[id]!, open = isWeaponUnlocked(p, id), worn = p.primary === id || p.secondary === id;
      return h('button', {
        class: `mn-row arm${id === this.id ? ' on' : ''}${open ? '' : ' locked'}`, type: 'button', 'data-weapon': id, 'aria-pressed': String(id === this.id),
        onclick: () => this.take(id),
      }, icon(`w-${id}`), h('span', { class: 'tx' }, h('b', {}, w.name, h('span', {}, ` ${w.nickname}`)), h('span', {}, CLASS_NAMES[w.class] ?? w.class)),
      h('span', { class: `tg${worn ? ' go' : ''}` }, !open ? h('span', { class: 'lk' }, icon('lock'), `Level ${w.unlockLevel}`) : worn ? 'Carried' : `Mastery ${p.mastery[id]?.level ?? 1}`));
    };
    return list('', h('h3', {}, 'Primary'), ...PRIMARY_IDS.map(row), h('h3', {}, 'Second place'), ...SECOND_IDS.map(row));
  }

  /** On the bench, and if it may be carried, into the hands. */
  private take(id: string): void {
    const p = this.m.profile, w = ARMS[id]!;
    this.id = last.id = id;
    this.trial = null;
    this.slot = null;
    if (isWeaponUnlocked(p, id)) {
      if (SECOND_IDS.includes(id)) p.secondary = id;
      else p.primary = id;
      this.m.save();
      audio.play2d('magin', 0.4);
    } else {
      audio.play2d('denied', 0.4);
      toast(`${w.name} can be carried from level ${w.unlockLevel}`);
    }
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-weapon]')) {
      b.classList.toggle('on', b.dataset.weapon === id);
      b.setAttribute('aria-pressed', String(b.dataset.weapon === id));
      const worn = b.dataset.weapon === p.primary || b.dataset.weapon === p.secondary, tag = b.querySelector<HTMLElement>('.tg')!;
      if (isWeaponUnlocked(p, b.dataset.weapon!)) {
        tag.classList.toggle('go', worn);
        tag.textContent = worn ? 'Carried' : `Mastery ${p.mastery[b.dataset.weapon!]?.level ?? 1}`;
      }
    }
    if (this.bar.at !== 'arms') this.bar.pick(this.bar.at);
    this.wear();
  }

  // ---------------------------------------------------------------- its values
  private renderStats(): void {
    const d = ARMS[this.id]!, now = applyAttachments(d, this.lo), then = this.trial?.lo ? applyAttachments(d, this.trial.lo) : now;
    const p = this.m.profile, x = p.mastery[this.id] ?? { level: 1, xp: 0, kills: 0 }, next = nextUnlock(this.id, x.level), full = x.level >= MAX_MASTERY;
    this.stats.replaceChildren(
      h('div', { class: 'hd' }, h('b', {}, d.name, h('span', {}, ` ${d.nickname}`)), h('span', { class: 'mk' }, `${CLASS_NAMES[d.class]} by ${d.manufacturer}`),
        h('span', { class: 'ms' }, full ? 'Mastery complete' : `Mastery ${x.level}${next ? `. Level ${next.level}: ${next.item.name}` : ''}`), meter(full ? 1 : x.xp / masteryXpForLevel(x.level))),
      isBlade(d.id) ? h('dl', {}, ...EDGE.map((b) => h('div', {}, h('dt', {}, b.name), h('span', { class: 'mn-bar two' }, h('i', { style: { width: `${b.of(d as BladeDef) * 100}%` } })), h('dd', {}, b.text(d as BladeDef))))) : h('dl', {}, ...BARS.map((b, i) => {
        const v0 = b.get(now), v1 = b.get(then), k0 = share(i, v0), k1 = share(i, v1), same = Math.abs(v0 - v1) < 1e-6, better = k1 > k0;
        const box = h('span', { class: 'mn-bar two' }, h('i', { style: { width: `${Math.min(k0, k1) * 100}%` } }), same ? null : h('u', { class: better ? 'up' : 'down', style: { left: `${Math.min(k0, k1) * 100}%`, width: `${Math.abs(k1 - k0) * 100}%` } }));
        return h('div', {}, h('dt', {}, b.name), box, h('dd', { class: same ? '' : better ? 'up' : 'down' }, b.text(v1)));
      })),
      h('p', {}, isBlade(d.id) ? d.lore : `Kills in ${Math.round(ttkMs(then, 10))} ms at 10 m, in ${Math.round(ttkMs(then, 35))} ms at 35 m`));
  }

  // ---------------------------------------------------------------- what is on it
  private attach(): HTMLElement {
    const d = ARMS[this.id]!, rows: Node[] = [];
    for (const slot of d.slots) {
      const on = this.lo[slot] ? ATTACHMENTS[this.lo[slot]!] : null, open = slot === this.slot;
      rows.push(h('button', { class: `mn-slot${open ? ' on' : ''}`, type: 'button', 'data-slot': slot, 'aria-expanded': String(open), onclick: () => (click(), this.open(open ? null : slot)) },
        icon(`x-${on?.id ?? BARE[slot]}`, `ico${on ? '' : ' none'}`), h('span', { class: 'tx' }, h('span', {}, SLOTS[slot]), h('b', {}, on?.name ?? (slot === 'optic' ? 'Iron sights' : 'Standard'))), h('i', { class: 'mn-turner' })));
      if (open) rows.push(h('div', { class: 'mn-opts' }, ...this.options(slot, d)));
    }
    if (!rows.length) rows.push(h('p', { class: 'mn-none' }, 'Nothing goes on a blade but a camo.'));
    return list('', ...rows);
  }

  private options(slot: AttachmentSlot, d: WeaponDef): Node[] {
    const p = this.m.profile, now = this.lo[slot], all = Object.values(ATTACHMENTS).filter((a) => a.slot === slot && a.classes.includes(d.class));
    const see = (id: string | undefined): void => {
      const lo = { ...this.lo };
      if (id) lo[slot] = id;
      else delete lo[slot];
      this.trial = id === now ? null : { lo };
      this.wear();
    };
    const opt = (id: string | undefined, pic: Node, name: string, about: Node | string, lock: string | null) => h('button', {
      class: `mn-opt${id === now ? ' on' : ''}${lock ? ' locked' : ''}`, type: 'button', 'data-att': id ?? 'none', 'aria-pressed': String(id === now),
      onpointerenter: (e: PointerEvent) => e.pointerType === 'mouse' && see(id),
      onpointerleave: (e: PointerEvent) => e.pointerType === 'mouse' && see(now),
      onfocus: () => /^(keys|pad)$/.test(document.documentElement.dataset.nav ?? '') && see(id),
      onclick: () => {
        if (lock) {
          see(id);
          audio.play2d('denied', 0.4);
          const a = ATTACHMENTS[id!]!;
          if (a.price && (p.mastery[this.id]?.level ?? 1) >= a.mastery) this.buy(slot, a);
          else toast(`${name} is unlocked at ${d.name} mastery ${a.mastery}${a.price ? `, then costs ${nf(a.price)} credits` : ''}`);
          return;
        }
        this.fit(slot, id);
      },
    }, pic, h('span', { class: 'tx' }, h('b', {}, name), typeof about === 'string' ? h('span', {}, about) : about), h('span', { class: 'tg' }, lock ? h('span', { class: 'lk' }, icon('lock'), lock) : id === now ? 'On' : ''));
    return [opt(undefined, icon(`x-${BARE[slot]}`, 'ico none'), slot === 'optic' ? 'Iron sights' : 'Standard', slot === 'optic' ? 'What the weapon comes with' : 'Nothing extra', null),
      ...all.map((a) => opt(a.id, icon(`x-${a.id}`), a.name, effects(a), isAttachmentUnlocked(p, this.id, a.id) ? null : (p.mastery[this.id]?.level ?? 1) >= a.mastery ? `${nf(a.price ?? 0)} credits` : `Mastery ${a.mastery}`)),
      ...(slot === 'optic' ? [this.marksIn()] : [])];
  }

  /** What stands in the glass, right where the glass is chosen. */
  private marksIn(): HTMLElement {
    const rows = h('div', { class: 'mn-marks' }, h('h3', {}, 'In the glass'));
    buildSightRows(rows, this.m.settings, (k, v) => this.m.set(k, v));
    return rows;
  }

  private buy(slot: AttachmentSlot, a: AttachmentDef): void {
    const p = this.m.profile, left = p.credits - (a.price ?? 0);
    if (left < 0) {
      audio.play2d('denied', 0.4);
      return void toast(`${a.name} costs ${nf(a.price ?? 0)} credits. You have ${nf(p.credits)}`);
    }
    this.m.root.appendChild(modal(`Buy ${a.name}?`, [
      h('p', { class: 'fall' }, `${nf(a.price ?? 0)} of your ${nf(p.credits)} credits. ${nf(left)} are left. It then fits every weapon with mastery ${a.mastery}.`),
    ], [['Cancel', () => true], ['Buy', () => {
      const r = buyAttachment(p, this.id, a.id);
      if (r.ok) {
        audio.play2d('medal2', 0.6);
        toast(`${a.name} is yours`, 'gold');
        this.fit(slot, a.id);
      } else toast(r.reason ?? 'That did not work');
      return true;
    }, true]]));
  }

  private fit(slot: AttachmentSlot, id: string | undefined): void {
    if (id) this.lo[slot] = id;
    else delete this.lo[slot];
    this.trial = null;
    this.m.save();
    audio.play2d(slot === 'magazine' ? 'magin' : 'clack', 0.45);
    this.wear();
    this.redo(`[data-att="${id ?? 'none'}"]`);
  }

  /** Turns to a slot and comes closer to it; null: the whole weapon. */
  private open(slot: AttachmentSlot | null, redo = true): void {
    if (slot === this.slot) return;
    const was = this.slot;
    this.slot = slot;
    if (this.trial) {
      this.trial = null;
      this.wear();
    }
    this.m.hall.bench!.focus(slot);
    for (const [k, b] of this.marks) b.classList.toggle('on', k === slot);
    if (redo) this.redo(`[data-slot="${slot ?? was}"]`);
  }

  private redo(focus: string): void {
    const old = this.hold.querySelector<HTMLElement>('[data-list]'), at = old?.scrollTop ?? 0, had = this.hold.contains(document.activeElement);
    this.hold.replaceChildren(this.attach());
    const now = this.hold.querySelector<HTMLElement>('[data-list]')!, to = this.hold.querySelector<HTMLElement>(focus);
    now.scrollTop = at;
    if (had) to?.focus({ preventScroll: true });
    (this.hold.querySelector<HTMLElement>('.mn-opts') ?? to)?.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- how it looks
  private camo(): HTMLElement {
    const p = this.m.profile, d = ARMS[this.id]!, now = p.camos[this.id] ?? null;
    const see = (id: string | null): void => {
      this.trial = id === now ? null : { camo: id };
      this.wear();
    };
    const cell = (id: string | null, name: string, pic: Node, note: string, lock: boolean) => h('button', {
      class: `mn-camo${id === now ? ' on' : ''}${lock ? ' locked' : ''}`, type: 'button', 'data-camo': id ?? 'none', 'aria-pressed': String(id === now), 'aria-label': `${name}. ${note}`,
      onpointerenter: (e: PointerEvent) => e.pointerType === 'mouse' && see(id),
      onpointerleave: (e: PointerEvent) => e.pointerType === 'mouse' && see(now),
      onfocus: () => /^(keys|pad)$/.test(document.documentElement.dataset.nav ?? '') && see(id),
      onclick: () => {
        if (lock) {
          see(id);
          audio.play2d('denied', 0.4);
          toast(`${name}: ${note}`);
          return;
        }
        if (id) p.camos[this.id] = id;
        else delete p.camos[this.id];
        this.trial = null;
        this.m.save();
        audio.play2d('ui_confirm', 0.4);
        const had = this.hold.contains(document.activeElement);
        this.hold.replaceChildren(this.camo());
        if (had) this.hold.querySelector<HTMLElement>(`[data-camo="${id ?? 'none'}"]`)?.focus({ preventScroll: true });
        this.wear();
      },
    }, pic, h('b', {}, name), h('span', {}, lock ? h('span', { class: 'lk' }, icon('lock'), note) : id === now ? 'On' : note));
    for (const c of COSMETICS) if (c.kind === 'camo') this.m.stage.camo(c.id);
    return list('', h('div', { class: 'mn-camos' },
      cell(null, 'Factory finish', icon(`w-${this.id}`), 'Always there', false),
      ...COSMETICS.filter((c) => c.kind === 'camo').map((c) => {
        const own = isCosmeticOwned(p, c.id, this.id);
        return cell(c.id, c.name, camoPicture(this.id, c), own ? 'Yours' : c.unlock?.mastery ? `${d.name} mastery ${c.unlock.mastery}` : `${nf(c.price)} credits in the shop`, !own);
      })));
  }

  // ---------------------------------------------------------------- what goes along
  private kit(): HTMLElement {
    const p = this.m.profile, name = (g: GearId) => (g === 'plate' ? PLATE.name : g in THROWS ? THROWS[g as 'frag'].name : MEDS[g as 'bandage'].name);
    return list('', h('p', { class: 'dim' }, 'What you have on you at every start.'), ...KIT_IDS.map((id) => h('button', {
      class: `mn-kit${p.kit === id ? ' on' : ''}`, type: 'button', 'data-kit': id, 'aria-pressed': String(p.kit === id),
      onclick: () => {
        p.kit = id;
        this.m.save();
        audio.play2d('pouch', 0.6, 1, 'ui');
        for (const b of this.hold.querySelectorAll<HTMLElement>('.mn-kit')) {
          b.classList.toggle('on', b.dataset.kit === id);
          b.setAttribute('aria-pressed', String(b.dataset.kit === id));
        }
      },
    }, h('b', {}, KITS[id].name), h('span', {}, KITS[id].desc), h('span', { class: 'it' }, ...(Object.entries(KITS[id].items) as [GearId, number][]).map(([g, n]) => h('i', { title: name(g) }, icon(itemIcon(g as 'frag')), `${n}`))))));
  }

  // ---------------------------------------------------------------- names at their places on the weapon
  private placeCalls(): void {
    const d = ARMS[this.id]!, key = `${this.id} ${JSON.stringify(this.lo)}`;
    if (this.calls.dataset.of === key) return;
    this.calls.dataset.of = key;
    this.marks.clear();
    this.calls.replaceChildren(...d.slots.map((slot) => {
      const on = this.lo[slot] ? ATTACHMENTS[this.lo[slot]!]!.name : '', b = h('button', { class: `mn-call${BELOW.has(slot) ? ' under' : ''}${on ? ' has' : ''}`, type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => {
        click();
        if (this.bar.at !== 'attach') this.bar.pick('attach');
        this.open(this.slot === slot ? null : slot);
      } }, h('i', {}), h('span', {}, SLOTS[slot], on ? h('b', {}, on) : null));
      this.marks.set(slot, b);
      return b;
    }));
  }

  frame(): void {
    const o = { x: 0, y: 0 }, hall = this.m.hall, box = this.calls.getBoundingClientRect(), rows: [{ b: HTMLElement; x: number }[], { b: HTMLElement; x: number }[]] = [[], []];
    const size = (b: HTMLElement): { w: number; h: number } => {
      const e = b.lastElementChild as HTMLElement, s = this.sizes.get(b) ?? { w: e.offsetWidth, h: e.offsetHeight };
      if (s.w) this.sizes.set(b, s);
      return s;
    };
    for (const [slot, b] of this.marks) {
      const ok = hall.bench!.raised && hall.slot(slot, o), off = !ok || (!!this.slot && this.slot !== slot);
      b.classList.toggle('off', off);
      if (ok) {
        b.style.transform = `translate(${(o.x - box.left).toFixed(1)}px, ${(o.y - box.top).toFixed(1)}px)`;
        // on a low screen a name comes closer to the weapon rather than under the bar at the top
        const room = `${Math.round(o.y - box.top - size(b).h)}px`;
        if (!BELOW.has(slot) && b.style.getPropertyValue('--room') !== room) b.style.setProperty('--room', room);
      }
      if (!off) rows[BELOW.has(slot) ? 1 : 0].push({ b, x: o.x });
    }
    // names that would touch their neighbour stand one line further out
    for (const row of rows) {
      let left: { x: number; w: number; far: boolean } | null = null;
      for (const { b, x } of row.sort((a, c) => a.x - c.x)) {
        const { w } = size(b), was = b.classList.contains('far');
        const far: boolean = !!left && !left.far && x - left.x < (w + left.w) / 2 + (was ? 14 : 5);
        if (far !== was) b.classList.toggle('far', far);
        left = { x, w, far };
      }
    }
  }
}
