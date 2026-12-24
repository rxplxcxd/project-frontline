import { availableMapId, FACTIONS, PEOPLE, personOf, repXpForLevel, selectScenario, type Profile } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import type { Stance } from '../../game/hall/ready';
import { nf } from '../count';
import { h, titleCase } from '../dom';
import { emblem } from '../emblems';
import { face } from '../face';
import { seg } from '../widgets';
import { click, list, meter, tabs, type Page, type Shell, type Turntable } from './page';

type TabId = 'crews' | 'look' | 'about';
const STANCES: [Stance, string][] = [['ease', 'At ease'], ['ready', 'Ready'], ['aim', 'Aiming'], ['crouch', 'Kneeling']];

/** Whom the profile shows on the platform: the one looked at last, or the side of this week's operation. */
export function shownFaction(p: Profile, map: string, mode: string): string {
  const v = p.settings.viewFaction as string | undefined;
  return v && FACTIONS[v] ? v : selectScenario(availableMapId(map), mode).teamFactions[0];
}
export const lookOf = (p: Profile, f: string): number => Number(p.settings[`look.${f}`] ?? 0) | 0;

let last: TabId = 'crews';
let stance: Stance = 'ease';

/** The ready line: the nine sides, the three people each of them sends, and how they stand. */
export class OperatorsPage implements Page {
  readonly el = h('div', { class: 'mn-page p-operators' });
  readonly turntable: Turntable;
  private sel: string;
  private readonly crews = h('section', { class: 'mn-p a-main', 'aria-label': 'Sides' });
  private readonly side = h('section', { class: 'mn-p a-more', 'aria-label': 'Operator' });
  private readonly hold = h('div', { class: 'mn-hold' });
  private bar: ReturnType<typeof tabs<TabId>> | null = null;
  private soon = 0;
  private readonly week: string[];

  constructor(private readonly m: Shell) {
    const s = m.settings;
    this.week = selectScenario(availableMapId(s.map), s.mode).teamFactions;
    this.sel = shownFaction(m.profile, s.map, s.mode);
    const r = m.hall.ready!;
    this.turntable = { hold: (on) => r.hold(on), drag: (dx, _dy, dt) => r.drag(dx, dt), push: (x, _y, dt) => r.push(x, dt), zoom: (k) => r.zoom(k), home: () => r.home() };
    r.stance = stance;
    this.el.append(this.crews, h('div', { class: 'mn-free', 'data-free': '' }), this.side);
    this.refresh();
  }

  refresh(): void {
    const wide = this.m.fit === 'wide';
    this.crews.replaceChildren(h('h2', {}, 'Operators'), this.crewList());
    if (wide) {
      this.bar = null;
      this.side.replaceChildren(this.hold);
      this.fill();
    } else {
      this.bar = tabs<TabId>([['crews', 'Sides'], ['look', 'People'], ['about', 'About']], last, (t) => {
        last = t;
        this.fill();
      });
      this.side.replaceChildren(this.bar.el, this.hold);
      this.bar.pick(last);
    }
    this.dress();
  }

  first(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>('.mn-row.on') ?? this.hold.querySelector('button');
  }
  scroller(): HTMLElement | null {
    return this.hold.querySelector<HTMLElement>('[data-list]');
  }

  leave(): void {
    clearTimeout(this.soon);
  }

  private dress(): void {
    const r = this.m.hall.ready!, side = this.sel;
    r.set(side, lookOf(this.m.profile, side), this.m.profile.primary, this.m.profile.camos[this.m.profile.primary]);
    // whoever stays with a side for a moment looks at the other two next
    clearTimeout(this.soon);
    this.soon = window.setTimeout(() => r.ahead(side), 1200);
  }

  private fill(): void {
    const t = this.bar?.at;
    this.hold.replaceChildren(t === 'crews' ? this.crewList() : list('', ...(t !== 'about' ? this.look() : []), ...(t !== 'look' ? this.about() : [])));
  }

  private crewList(): HTMLElement {
    const p = this.m.profile;
    return list('', ...Object.values(FACTIONS).map((f) => h('button', {
      class: `mn-row crew${f.id === this.sel ? ' on' : ''}`, type: 'button', 'data-faction': f.id, 'aria-pressed': String(f.id === this.sel),
      onclick: () => {
        this.sel = p.settings.viewFaction = f.id;
        this.m.save();
        click();
        for (const b of this.el.querySelectorAll<HTMLElement>('.crew')) {
          b.classList.toggle('on', b.dataset.faction === f.id);
          b.setAttribute('aria-pressed', String(b.dataset.faction === f.id));
        }
        if (this.bar?.at !== 'crews') this.fill();
        this.dress();
      },
    }, emblem(f), h('span', { class: 'tx' }, h('b', {}, f.short), h('span', {}, titleCase(f.kind))), h('span', { class: `tg${this.week.includes(f.id) ? ' go' : ''}` }, this.week.includes(f.id) ? 'This week' : `Level ${p.reputation[f.id]?.level ?? 1}`))));
  }

  private look(): Node[] {
    const p = this.m.profile, key = `look.${this.sel}`, crew = PEOPLE[this.sel]!, line = h('p', { class: 'mn-said' });
    const men = crew.map((x, i) => h('button', {
      class: 'mn-man', type: 'button', 'data-look': String(i),
      onclick: () => {
        p.settings[key] = i;
        this.m.save();
        audio.play2d('pouch', 0.5, 1, 'ui');
        mark();
        this.dress();
      },
    }, face(personOf(this.sel, i)), h('b', {}, x.name), h('span', {}, x.role)));
    const mark = (): void => {
      const at = ((lookOf(p, this.sel) % crew.length) + crew.length) % crew.length;
      men.forEach((b, i) => {
        b.classList.toggle('on', i === at);
        b.setAttribute('aria-pressed', String(i === at));
      });
      line.textContent = crew[at]!.line;
    };
    mark();
    return [
      h('h3', {}, 'Who goes in'), h('div', { class: 'mn-men' }, ...men), line,
      h('h3', {}, 'Stance'), seg(STANCES, stance, (v) => {
        stance = this.m.hall.ready!.stance = v as Stance;
      }),
    ];
  }

  private about(): Node[] {
    const f = FACTIONS[this.sel]!, x = this.m.profile.reputation[this.sel] ?? { level: 1, xp: 0 };
    return [
      h('h3', {}, `Reputation ${x.level}`, h('span', {}, `${nf(x.xp)} / ${nf(repXpForLevel(x.level))}`)), meter(x.xp / repXpForLevel(x.level)),
      h('div', { class: 'mn-op' }, f.name), h('p', { class: 'dim' }, f.motto), h('p', {}, f.lore), h('p', {}, h('b', {}, 'Known for: '), f.specialty),
      h('p', { class: 'dim' }, 'The operation of the week decides which side you fight for. Every match for a side raises its reputation.'),
    ];
  }
}
