import { COSMETICS, FACTIONS, masteryXpForLevel, MAX_MASTERY, MEDALS, MODES, nextGoals, nextUnlock, PRIMARY_IDS, repXpForLevel, SECONDARY_IDS, WEAPONS, xpForLevel, type ModeId, type Profile } from '@frontline/game-core';
import { swatchCss } from '../cosmetics';
import { nf, ordinal } from '../count';
import { h, titleCase } from '../dom';
import { emblem } from '../emblems';
import { medalSvg } from '../hud/medals';
import { icon } from '../icons';
import { loadReports, type MatchReport } from '../results/report';
import { ResultsScreen } from '../results/screen';
import { click, list, meter, tabs, type Page, type Shell } from './page';

type TabId = 'overview' | 'challenges' | 'progress' | 'medals' | 'history';
const TABS: [TabId, string][] = [['overview', 'Overview'], ['challenges', 'Challenges'], ['progress', 'Progress'], ['medals', 'Medals'], ['history', 'Matches']];
const RESULT = { win: 'Won', loss: 'Lost', draw: 'Draw', cut: 'Cut short' };

/** A challenge: what to do, how far it is, what it brings. */
export function challengeRow(c: Profile['challenges'][number]): HTMLElement {
  return h('div', { class: `mn-ch${c.done ? ' done' : ''}` },
    h('span', {}, c.text.replace(/^OPERATION [A-Z ]+/, titleCase)), h('b', {}, c.done ? 'Done' : `${nf(Math.min(c.progress, c.target))} / ${nf(c.target)}`),
    meter(c.progress / c.target, c.done ? 'ok' : ''), h('small', {}, `${nf(c.reward)} credits, ${nf(c.xp)} XP`));
}

const ago = (s: number): string => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);
let last: TabId = 'overview';

/** The lockers: who the player is, what they have done and what comes next. */
export class ProfilePage implements Page {
  readonly el = h('div', { class: 'mn-page p-profile' });
  private body = h('div', { class: 'mn-hold' });
  private bar = tabs(TABS, last, (id) => this.show(id));

  constructor(private readonly m: Shell) {
    this.render();
  }

  refresh(): void {
    this.render();
  }
  first(): HTMLElement | null {
    return this.bar.el.querySelector<HTMLElement>('.on');
  }
  scroller(): HTMLElement | null {
    return this.body.querySelector<HTMLElement>('[data-list]');
  }

  private render(): void {
    const p = this.m.profile, title = COSMETICS.find((c) => c.id === p.equippedTitle)?.name.replace(/"/g, '') ?? '', card = COSMETICS.find((c) => c.id === p.equippedCard);
    const who = h('div', { class: 'mn-id' }, h('span', { class: 'lv' }, String(p.level)), h('div', {}, h('b', {}, p.name), h('span', {}, title)));
    if (card) who.style.setProperty('--card', swatchCss(card));
    const st = p.stats, kd = st.kills / Math.max(1, st.deaths), n = (v: string, k: string) => h('div', {}, h('b', {}, v), h('span', {}, k));
    this.el.replaceChildren(
      h('section', { class: 'mn-p a-main', 'aria-label': 'Identity' }, who,
        h('div', { class: 'mn-lvl' }, h('span', {}, `Level ${p.level}`), h('span', {}, `${nf(p.xp)} / ${nf(xpForLevel(p.level))} XP`), meter(p.xp / xpForLevel(p.level))),
        h('div', { class: 'mn-big' }, n(String(st.matches), st.matches === 1 ? 'match' : 'matches'), n(kd.toFixed(2), 'kills per death'), n(st.matches ? `${Math.round((st.wins / st.matches) * 100)}%` : '–', 'won'))),
      h('div', { class: 'mn-free', 'data-free': '' }),
      h('section', { class: 'mn-p a-more', 'aria-label': 'Career' }, this.bar.el, this.body));
    this.bar.pick(this.bar.at);
    this.m.layout();
  }

  private show(id: TabId): void {
    last = id;
    this.body.replaceChildren(this[id]());
  }

  private overview(): HTMLElement {
    const p = this.m.profile, st = p.stats, r = p.records, n = (v: string, k: string) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    const goals = nextGoals(p).slice(0, 5);
    return list('',
      h('h3', {}, 'Career'),
      h('dl', { class: 'mn-nums' }, n(nf(p.totalXp), 'XP in all'), n(nf(st.kills), 'Kills'), n(nf(st.deaths), 'Deaths'), n(nf(st.assists), 'Assists'), n(st.kills ? `${Math.round((st.headshots / st.kills) * 100)}%` : '–', 'Headshots'), n(nf(st.wins), 'Matches won'), n(ago(st.playTime), 'Time played'), n(st.longest ? `${Math.round(st.longest)} m` : '–', 'Longest kill')),
      h('h3', {}, 'Best match'),
      h('dl', { class: 'mn-nums' }, n(nf(r.kills ?? 0), 'Kills'), n(nf(r.streak ?? st.bestStreak), 'In a row'), n(nf(r.score ?? 0), 'Points'), n(nf(r.damage ?? 0), 'Damage')),
      ...(goals.length ? [h('h3', {}, 'Within reach'), ...goals.map((g) => h('div', { class: 'mn-ch' }, h('span', {}, g.title), h('b', {}, `${nf(g.need - g.have)} ${g.unit || 'to go'}`), meter(g.have / g.need), h('small', {}, g.kind === 'level' ? `You are at level ${p.level}` : g.at)))] : []));
  }

  private challenges(): HTMLElement {
    const p = this.m.profile, now = new Date(), left = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000;
    const groups: [string, string, Profile['challenges'][number]['kind']][] = [['Today', `New ones in ${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} min`, 'daily'], ['This week', 'New ones on Monday, 00:00 UTC', 'weekly'], ['Operations', 'While the operation runs', 'operation'], ['Career', 'No end date', 'career']];
    return list('', ...groups.flatMap(([name, note, kind]) => {
      const all = p.challenges.filter((c) => c.kind === kind);
      return all.length ? [h('h3', {}, name, h('span', {}, note)), ...all.map(challengeRow)] : [];
    }));
  }

  private progress(): HTMLElement {
    const p = this.m.profile;
    return list('',
      h('h3', {}, 'Weapon mastery'),
      ...[...PRIMARY_IDS, ...SECONDARY_IDS].map((id) => {
        const w = WEAPONS[id]!, x = p.mastery[id] ?? { level: 1, xp: 0, kills: 0 }, full = x.level >= MAX_MASTERY, next = nextUnlock(id, x.level);
        return h('div', { class: 'mn-ch pic' }, icon(`w-${id}`), h('span', {}, w.name), h('b', {}, full ? 'Complete' : `Level ${x.level}`), meter(full ? 1 : x.xp / masteryXpForLevel(x.level)), h('small', {}, `${nf(x.kills)} ${x.kills === 1 ? 'kill' : 'kills'}${next ? `. Level ${next.level}: ${next.item.name}` : ''}`));
      }),
      h('h3', {}, 'Reputation', h('span', {}, 'Grows with every match for a side')),
      ...Object.values(FACTIONS).map((f) => {
        const x = p.reputation[f.id] ?? { level: 1, xp: 0 };
        return h('div', { class: 'mn-ch pic' }, emblem(f), h('span', {}, f.short), h('b', {}, `Level ${x.level}`), meter(x.xp / repXpForLevel(x.level)), h('small', {}, `${nf(x.xp)} / ${nf(repXpForLevel(x.level))}`));
      }));
  }

  private medals(): HTMLElement {
    const won = this.m.profile.stats.medals, all = Object.values(MEDALS), have = all.filter((x) => won[x.id]).length;
    return list('', h('h3', {}, 'Medals', h('span', {}, `${have} of ${all.length}`)),
      h('div', { class: 'mn-medals' }, ...all.map((x) => h('div', { class: won[x.id] ? '' : 'no' }, h('i', { html: medalSvg(x.id, x.tier, 46) }), h('div', {}, h('b', {}, x.name, won[x.id] ? h('span', {}, ` ×${won[x.id]}`) : null), h('span', {}, x.desc))))));
  }

  private history(): HTMLElement {
    const p = this.m.profile, kept = new Map(loadReports().map((r) => [r.id, r]));
    if (!p.history.length) return list('', h('p', { class: 'mn-none' }, 'Your last twelve matches will be listed here.'));
    return list('', h('h3', {}, 'Last matches', h('span', {}, 'The latest can be opened')), ...p.history.slice(0, 12).map((x) => {
      const r = x.id ? kept.get(x.id) : undefined, md = MODES[x.mode as ModeId], row = [h('b', { class: x.result }, RESULT[x.result]), h('span', {}, `${md?.short ?? x.mode}${x.place && !md?.teams ? `, ${ordinal(x.place)}` : ''}`), h('span', {}, `${x.kills} / ${x.deaths}`), h('span', { class: 'xp' }, `+${nf(x.xp)} XP`)];
      return r ? h('button', { class: 'mn-hist', type: 'button', 'aria-label': `Results: ${RESULT[x.result]}, ${md?.name ?? x.mode}`, onclick: () => (click(), this.review(r)) }, ...row, h('i', { class: 'mn-turner side' })) : h('div', { class: 'mn-hist' }, ...row, h('i', {}));
    }));
  }

  /** The results of an earlier match once more, over the hall. */
  private review(r: MatchReport): void {
    const back = h('div', { class: 'mn-review' }), from = document.activeElement as HTMLElement | null, menu = this.el.closest<HTMLElement>('.menu')!;
    this.m.root.appendChild(back);
    menu.inert = true;
    const screen = new ResultsScreen(back, r, this.m.profile, {
      back: () => {
        screen.dispose();
        back.remove();
        menu.inert = false;
        from?.focus({ preventScroll: true });
      },
    }, { review: true, reduced: true });
  }
}
