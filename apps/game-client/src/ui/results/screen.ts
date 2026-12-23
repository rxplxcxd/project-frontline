import { COSMETICS, FACTIONS, type Profile } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { onView, view } from '../../core/viewport';
import { swatchCss } from '../cosmetics';
import { fmtTime, h, setText, titleCase } from '../dom';
import { emblem } from '../emblems';
import { pushLayer } from '../focusNav';
import { navGlyph } from '../hud/prompts';
import { icon } from '../icons';
import { boardPanel, challengesPanel, matchPanel, weaponsPanel } from './panels';
import { highlights, isWin, type MatchReport } from './report';
import { edge, RewardPanel } from './rewards';
import { outcomeTitle, scorePlates } from './title';
import '../hud/screens.css';
import './results.css';

type TabId = 'rewards' | 'match' | 'board' | 'weapons' | 'challenges';
const TABS: [TabId, string][] = [['rewards', 'Rewards'], ['match', 'Match'], ['board', 'Scoreboard'], ['weapons', 'Weapons'], ['challenges', 'Challenges']];

/** Where on the screen the operator has room, in shares of the picture. */
export interface Stand {
  x: number;
  /** Half the width of the room there. */
  half: number;
  top: number;
  bottom: number;
}

export interface ResultsActions {
  /** Plays the same again; without it there is only the way back. */
  again?: () => void;
  back: () => void;
  /** What "again" means here, in a few words. */
  what?: string;
  /** The operator behind it stands somewhere else now. */
  stand?: (s: Stand) => void;
  /** Something that was earned was put on. */
  wear?: () => void;
}

/**
 * The end of a match: how it went out, who the player was in it, and what it brought. Three
 * arrangements of the same parts: rewards next to the numbers where there is room for both, one
 * panel at a time on a phone held sideways, and all below each other on one held upright. The two
 * ways on (again, menu) are always on the screen.
 */
export class ResultsScreen {
  readonly el: HTMLElement;
  private rewards: RewardPanel;
  private panels = new Map<TabId, HTMLElement>();
  private tabs = new Map<TabId, HTMLElement>();
  private tab: TabId = 'rewards';
  private top: HTMLElement;
  private who: HTMLElement;
  private ruler = h('i', { class: 'r-ruler' });
  private go: HTMLButtonElement;
  private drop: (() => void)[] = [];

  constructor(root: HTMLElement, private r: MatchReport, profile: Profile, private act: ResultsActions, o: { review?: boolean; reduced: boolean }) {
    const review = !!o.review, me = r.rows.find((x) => x.id === r.me), f = FACTIONS[me?.faction ?? ''], card = COSMETICS.find((c) => c.id === profile.equippedCard), rank = COSMETICS.find((c) => c.id === profile.equippedTitle);
    this.rewards = new RewardPanel(r, profile, { review, reduced: o.reduced });
    this.rewards.onWear = () => this.act.wear?.();
    this.panels.set('rewards', this.rewards.el).set('match', matchPanel(r)).set('board', boardPanel(r)).set('weapons', weaponsPanel(r)).set('challenges', challengesPanel(r));

    const leave = h('button', { class: 'btn', type: 'button', onclick: () => this.press(this.act.back, 'ui_click') }, navGlyph('back'), review ? 'Close' : 'Main menu');
    const again = this.act.again, go = again && h('button', { class: 'btn primary', type: 'button', onclick: () => this.press(again, 'ui_confirm') }, navGlyph('select'), h('span', {}, r.outcome === 'training' ? 'Train again' : 'Play again', this.act.what ? h('small', {}, this.act.what) : null));
    this.go = go ?? leave;

    const nav = h('nav', { class: 'r-tabs', role: 'tablist', 'aria-label': 'Results' });
    for (const [id, label] of TABS) {
      const b = h('button', { type: 'button', role: 'tab', 'data-t': id, onclick: () => { this.show(id); audio.play2d('ui_click', 0.35, 1, 'ui'); } }, label);
      this.tabs.set(id, b);
      nav.append(b);
    }

    const good = highlights(r);
    // the same level as on the bar, at every moment
    const line = h('span'), level = (n: number): void => setText(line, `Level ${n}${rank ? ` · ${rank.name.replace(/"/g, '')}` : ''}`);
    level(this.rewards.busy ? r.progress.levelBefore : r.progress.levelAfter);
    this.rewards.onLevel = level;
    const id = h('div', { class: 'r-id' }, f ? emblem(f) : null, h('div', {}, h('b', {}, me?.name ?? profile.name), line));
    if (card) id.style.setProperty('--card', swatchCss(card));
    const when = review ? new Date(r.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    // a long title is set smaller instead of running into the panels
    const title = h('h2', { class: 'r-out' }, outcomeTitle(r));
    title.style.setProperty('--k', String(Math.min(1, 9.5 / outcomeTitle(r).length)));
    this.top = h('header', { class: 'r-top' },
      title,
      h('p', { class: 'r-where' }, h('b', {}, `${r.mode.name}, ${titleCase(r.map.name)}`), h('span', {}, ...[!r.teams.length && r.outcome !== 'training' && `${r.rows.length} players`, r.operation, fmtTime(r.duration), when].filter((t): t is string => !!t).map((t) => h('span', {}, t)))),
      scorePlates(r));
    this.who = h('div', { class: 'r-me' }, id,
      good.length ? h('ul', { class: 'r-good' }, ...good.map((g) => h('li', {}, icon(g.icon), h('b', {}, g.title), h('span', {}, g.detail)))) : null);
    this.el = h('div', { class: 'results', 'data-out': isWin(r.outcome) ? 'won' : r.outcome === 'loss' ? 'lost' : r.outcome === 'training' ? 'calm' : 'even', role: 'region', 'aria-label': 'Match results' },
      this.ruler, this.top, this.who,
      h('div', { class: 'r-turn' }, navGlyph('prev'), nav, navGlyph('next')),
      ...this.panels.values(),
      h('footer', { class: 'r-foot' }, leave, go));
    root.appendChild(this.el);
    if (review) this.tab = 'match';

    this.rewards.onDone = () => {
      // the button that had the focus has done its work: on to the next thing
      const at = document.activeElement;
      if (!at || at === document.body || at === this.rewards.skipper) this.go.focus({ preventScroll: true });
    };
    this.fit();
    this.show(this.tab);
    this.drop.push(onView(this.fit), pushLayer({
      el: this.el,
      back: () => this.press(this.act.back, 'ui_click'),
      turn: (by) => this.turn(by),
      scroller: () => this.shown().querySelector<HTMLElement>('[data-list]'),
      first: () => (this.rewards.busy ? this.rewards.skipper : this.go),
    }));
    (this.rewards.busy ? this.rewards.skipper : this.go).focus({ preventScroll: true });
    this.rewards.start();
  }

  dispose(): void {
    this.drop.forEach((f) => f());
    this.rewards.dispose();
    this.el.remove();
  }

  /** Once: a second press on the way out must not start a second match. */
  private press(f: () => void, sound: string): void {
    if (this.el.inert) return;
    this.el.inert = true;
    audio.play2d(sound, 0.55, 1, 'ui');
    f();
  }

  private get wide(): boolean {
    return this.el.dataset.fit === 'wide';
  }

  /** The panel in the middle: beside the rewards it cannot be the rewards again. */
  private middle(): TabId {
    return this.wide && this.tab === 'rewards' ? 'match' : this.tab;
  }

  private shown(): HTMLElement {
    return this.panels.get(this.wide && this.rewards.busy ? 'rewards' : this.middle())!;
  }

  private show(id: TabId): void {
    this.tab = id;
    const on = this.middle();
    for (const [k, b] of this.tabs) {
      b.classList.toggle('on', k === on);
      b.setAttribute('aria-selected', String(k === on));
      b.tabIndex = k === on ? 0 : -1;
    }
    for (const [k, p] of this.panels) p.toggleAttribute('data-on', k === on || (this.wide && k === 'rewards'));
    this.tabs.get(on)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (on === 'board') {
      // the own line, wherever it stands
      const scr = this.panels.get('board')!.querySelector<HTMLElement>('.r-scr')!, mine = scr.querySelector<HTMLElement>('tr.me');
      if (mine) scr.scrollTop = mine.getBoundingClientRect().top - scr.getBoundingClientRect().top + scr.scrollTop - scr.clientHeight / 2;
    }
    this.measure();
  }

  private measure(): void {
    this.rewards.measure();
    const l = this.panels.get(this.middle())!.querySelector<HTMLElement>('.r-scr');
    if (l) edge(l);
  }

  private turn(by: -1 | 1): void {
    const ids = TABS.map((t) => t[0]).filter((t) => !(this.wide && t === 'rewards')), i = ids.indexOf(this.middle());
    const to = ids[(i + by + ids.length) % ids.length]!;
    const had = this.el.querySelector('.r-tabs')!.contains(document.activeElement);
    this.show(to);
    if (had) this.tabs.get(to)!.focus({ preventScroll: true });
    audio.play2d('ui_click', 0.35, 1, 'ui');
  }

  /** Chooses the arrangement for the size of the picture and tells the scene where the operator fits. */
  private fit = (): void => {
    const u = this.ruler.offsetWidth / 100 || 1, fit = view.w > view.h * 1.05 ? (view.w / u >= 1080 ? 'wide' : 'half') : 'tall';
    if (this.el.dataset.fit !== fit) {
      this.el.dataset.fit = fit;
      this.show(this.tab);
    }
    // The head is free under the title, or beside it on an upright phone; the legs may go behind the plate with the name.
    const t = this.top.getBoundingClientRect(), w = this.who.getBoundingClientRect(), tall = fit === 'tall';
    const from = (tall ? view.ins.t + u * 26 : t.bottom + u * 8) / view.h, free = Math.max(0.12, w.top / view.h - from);
    if (view.w && view.h) this.act.stand?.({ x: tall ? 0.78 : (w.left + w.width / 2) / view.w, half: tall ? 0.18 : w.width / 2 / view.w, top: from, bottom: from + free / (tall ? 0.56 : 0.64) });
    this.measure();
  };
}
