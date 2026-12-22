import { applyMatch, FACTIONS, MEDALS, WEAPONS, xpForLevel, masteryXpForLevel, type PlayerState, type Profile, type ProgressReport, type Reward } from '@frontline/game-core';
import { audio } from '../audio/audio';
import { saveProfile } from '../core/store';
import type { MatchSummary } from '../game/game';
import { fmtTime, h, titleCase } from './dom';
import { standings } from './hud/board';
import { medalEl } from './hud/medals';
import { icon } from './icons';
import './hud/screens.css';

const nf = (v: number): string => Math.round(v).toLocaleString('en-US');
const ORD = ['th', 'st', 'nd', 'rd'];
const ordinal = (n: number): string => `${n}${ORD[(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const REWARD_ICON: Record<Reward['kind'], string> = { level: 'arrow-up', mastery: 'target', challenge: 'trophy', rep: 'flag', unlock: 'vest', credits: 'trophy' };

/**
 * Post-match: result, standings, the player's own numbers and what they earned, on one screen.
 * Numbers count up and every unlock gets its own beat; a loss still shows what moved forward.
 */
export class EndScreen {
  readonly el: HTMLElement;
  readonly report: ProgressReport;
  private timers: number[] = [];
  private raf = 0;
  private counters: { el: HTMLElement; from: number; to: number; at: number; dur: number; fmt: (v: number) => string }[] = [];

  constructor(
    root: HTMLElement,
    private summary: MatchSummary,
    private profile: Profile,
    private actions: { again: () => void; menu: () => void },
  ) {
    const s = summary.session, me = summary.me;
    // Online results also feed the local profile (cosmetic progression only; see SECURITY.md).
    const r = this.report = applyMatch(profile, {
      mode: s.mode.id,
      map: s.map.id,
      operation: s.scenario.operation.id,
      faction: me.faction,
      won: summary.won,
      draw: summary.draw,
      stats: me.stats,
      weaponKills: summary.weaponKills,
      weaponXp: summary.weaponXp,
      duration: summary.duration,
    });
    saveProfile(profile);

    const ranking = s.ranking();
    const place = ranking.findIndex((p) => p.id === me.id) + 1;
    const medals = Object.entries(me.stats.medals).filter(([id]) => MEDALS[id]).sort((a, b) => MEDALS[b[0]]!.tier - MEDALS[a[0]]!.tier || b[1] - a[1]);

    const again = h('button', { class: 'btn primary', onclick: () => { audio.play2d('ui_confirm', 0.6); this.actions.again(); } }, 'Play again');
    const menu = h('button', { class: 'btn', onclick: () => { audio.play2d('ui_click', 0.5); this.actions.menu(); } }, 'Main menu');
    const goal = this.nextGoal(profile);
    this.el = h('div', { class: `endscreen ${summary.draw ? 'draw' : summary.won ? 'win' : 'loss'}` },
      h('header', { class: 'e-top' },
        h('div', { class: 'e-res' }, h('b', { class: 'result' }, summary.draw ? 'Draw' : summary.won ? 'Victory' : 'Defeat'),
          h('span', {}, `${s.mode.name} · ${titleCase(s.scenario.operation.codename)} · ${fmtTime(summary.duration)}`)),
        s.mode.teams ? this.score(me) : h('div', { class: 'e-place' }, h('b', {}, ordinal(place)), h('span', {}, `of ${ranking.length}`))),
      h('div', { class: 'e-main' }, this.standings(ranking, me), this.stats(me, medals), this.progress(r, me, medals)),
      h('footer', { class: 'e-foot' }, goal ? h('div', { class: 'e-goal' }, h('span', {}, goal[0]), goal[1]) : h('div'), menu, again));
    root.appendChild(this.el);
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target !== menu) again.click();
    });
    again.focus({ preventScroll: true });
    this.raf = requestAnimationFrame(this.tick);
  }

  private count(el: HTMLElement, to: number, delay: number, fmt = nf, from = 0): HTMLElement {
    el.textContent = fmt(from);
    this.counters.push({ el, from, to, at: performance.now() + delay * 1000, dur: 700, fmt });
    return el;
  }

  private tick = (now: number): void => {
    this.counters = this.counters.filter((c) => {
      const k = Math.min(1, Math.max(0, (now - c.at) / c.dur));
      if (now >= c.at) c.el.textContent = c.fmt(c.from + (c.to - c.from) * (1 - (1 - k) ** 3));
      return k < 1;
    });
    if (this.counters.length) this.raf = requestAnimationFrame(this.tick);
  };

  private score(me: PlayerState): HTMLElement {
    const s = this.summary.session;
    const side = (team: number) => {
      const f = FACTIONS[s.scenario.teamFactions[team as 0 | 1]]!;
      return h('div', { class: `e-side ${team === me.team ? 'f' : 'e'}${s.winner === team ? ' won' : ''}`, title: f.name }, h('span', {}, f.short), this.count(h('b'), s.teamScore[team] ?? 0, 0.15));
    };
    const mine = Math.max(0, me.team);
    return h('div', { class: 'e-score' }, side(mine), side(1 - mine));
  }

  private standings(ranking: PlayerState[], me: PlayerState): HTMLElement {
    const s = this.summary.session;
    const d = { myId: me.id, ping: () => null, best: ranking[0]?.stats.score ? ranking[0].id : undefined };
    const box = h('div', { class: 'scoreboard embed' });
    if (s.mode.teams) {
      for (const team of [me.team, 1 - me.team]) {
        const side = team === me.team ? 'f' : 'e';
        box.append(h('div', { class: `e-team ${side}` }, FACTIONS[s.scenario.teamFactions[team as 0 | 1]]?.short ?? ''), standings(ranking.filter((p) => p.team === team), d, side));
      }
    } else box.append(standings(ranking, d, 'n'));
    // everybody is back on their feet here: nobody is greyed out as dead
    box.querySelectorAll('tr.dead').forEach((x) => x.classList.remove('dead'));
    box.querySelectorAll('.dd').forEach((x) => x.remove());
    return h('section', { class: 'e-box fr f2 e-st' }, h('h3', {}, 'Standings'), h('div', { class: 'e-scr' }, box));
  }

  private stats(me: PlayerState, medals: [string, number][]): HTMLElement {
    const st = me.stats;
    const cell = (v: string | number, k: string, big = false) => {
      const b = h('b', {}, typeof v === 'string' ? v : '');
      if (typeof v === 'number') this.count(b, v, 0.3);
      return h('div', { class: big ? 'big' : '' }, b, h('span', {}, k));
    };
    const acc = st.shots ? Math.round((st.hits / st.shots) * 100) : 0;
    return h('section', { class: 'e-box fr f2 e-me' }, h('h3', {}, 'Your match'),
      h('div', { class: 'e-scr' },
        h('div', { class: 'e-grid' }, cell(st.kills, 'Kills', true), cell(st.deaths, 'Deaths', true), cell(st.assists, 'Assists', true),
          cell((st.kills / Math.max(1, st.deaths)).toFixed(2), 'K/D'), cell(`${acc}%`, 'Accuracy'), cell(st.headshots, 'Headshots'),
          cell(st.bestStreak, 'Best streak'), cell(st.longest ? `${Math.round(st.longest)} m` : '0 m', 'Longest kill'), cell(st.damage, 'Damage')),
        medals.length ? h('div', { class: 'e-medals' }, ...medals.slice(0, 12).map(([id, n], i) => {
          const m = MEDALS[id]!, el = medalEl(id, m.tier, 40);
          el.title = `${m.name}: ${m.desc}`;
          el.style.animationDelay = `${0.5 + i * 0.07}s`;
          if (n > 1) el.append(h('i', {}, String(n)));
          return el;
        })) : null));
  }

  private progress(r: ProgressReport, me: PlayerState, medals: [string, number][]): HTMLElement {
    const lv = h('b', { class: 'e-lv' }, String(r.levelBefore));
    const fill = h('i', { style: { width: `${(r.xpBefore / xpForLevel(r.levelBefore)) * 100}%` } });
    const txt = h('span', { class: 'v' }, `${nf(r.xpBefore)} / ${nf(xpForLevel(r.levelBefore))} XP`);
    const box = h('div', { class: 'e-scr' }, h('div', { class: 'e-lvl' }, lv, h('div', {}, h('span', {}, this.profile.name), txt, h('div', { class: 'xpb' }, fill))));

    const medalXp = medals.reduce((a, [id, n]) => a + MEDALS[id]!.xp * n, 0);
    const rows: [string, number, string][] = [['Combat', Math.max(0, me.stats.xp - medalXp), ' XP']];
    if (medalXp) rows.push(['Medals', medalXp, ' XP']);
    if (r.xpGained - me.stats.xp > 0) rows.push(['Challenges', r.xpGained - me.stats.xp, ' XP']);
    rows.push(['Credits', r.creditsGained, '']);
    box.append(h('div', { class: 'e-xp' }, ...rows.map(([k, v, unit], i) => h('div', {}, h('span', {}, k), this.count(h('b'), v, 0.4 + i * 0.12, (x) => `+${nf(x)}${unit}`)))));
    this.animateLevel(r, lv, fill, txt);

    r.rewards.forEach((rw, i) => {
      const delay = 1.4 + i * 0.4;
      box.append(h('div', { class: 'e-rw', style: { animationDelay: `${delay}s` } }, icon(REWARD_ICON[rw.kind]), h('b', {}, rw.title), h('span', {}, rw.detail)));
      this.timers.push(window.setTimeout(() => audio.play2d(rw.kind === 'level' ? 'levelup' : 'medal2', 0.7), delay * 1000));
    });

    for (const m of r.mastery) {
      const w = WEAPONS[m.weapon];
      if (!w) continue;
      box.append(h('div', { class: 'e-ms' }, icon(`w-${w.id}`), h('span', {}, `${w.name} mastery ${m.levelAfter}`), m.levelAfter > m.levelBefore ? h('em', {}, 'Level up') : null,
        h('div', { class: 'xpb' }, h('i', { style: { width: `${Math.min(100, (m.after / masteryXpForLevel(m.levelAfter)) * 100)}%` } }))));
    }
    for (const c of r.challengeUpdates.filter((x) => x.after > x.before).slice(0, 4)) {
      box.append(h('div', { class: `e-ch${c.done ? ' done' : ''}` }, h('span', {}, c.text), h('span', { class: 'v' }, c.done ? 'Complete' : `${c.after} / ${c.target}`),
        h('div', { class: 'xpb' }, h('b', { style: { width: `${(c.after / c.target) * 100}%` } }), h('i', { style: { width: `${(c.before / c.target) * 100}%` } }))));
    }
    return h('section', { class: 'e-box fr f2 e-pr' }, h('h3', {}, 'Progress'), box);
  }

  /** Walks the bar from (levelBefore, xpBefore) to (levelAfter, xpAfter), level by level. */
  private animateLevel(r: ProgressReport, lv: HTMLElement, fill: HTMLElement, txt: HTMLElement): void {
    const steps: { level: number; from: number; to: number; need: number }[] = [];
    let from = r.xpBefore;
    for (let level = r.levelBefore; level < r.levelAfter; level++, from = 0) steps.push({ level, from, to: xpForLevel(level), need: xpForLevel(level) });
    steps.push({ level: r.levelAfter, from, to: r.xpAfter, need: xpForLevel(r.levelAfter) });
    steps.forEach((st, i) => this.timers.push(window.setTimeout(() => {
      lv.textContent = String(st.level);
      fill.style.transition = 'none';
      fill.style.width = `${(st.from / st.need) * 100}%`;
      void fill.offsetWidth;
      fill.style.transition = 'width .9s cubic-bezier(.2,.8,.2,1)';
      fill.style.width = `${Math.min(100, (st.to / st.need) * 100)}%`;
      txt.textContent = `${nf(st.to)} / ${nf(st.need)} XP`;
      if (st.level > r.levelBefore) {
        lv.classList.add('up');
        audio.play2d('levelup', 0.8);
      }
    }, 700 + i * 1000)));
  }

  /** The next thing within reach. */
  private nextGoal(p: Profile): [string, string] | null {
    const locked = Object.values(WEAPONS).filter((w) => w.unlockLevel > p.level).sort((a, b) => a.unlockLevel - b.unlockLevel)[0];
    if (locked) return ['Next weapon', `${locked.name} at level ${locked.unlockLevel}. ${nf(xpForLevel(p.level) - p.xp)} XP to level ${p.level + 1}.`];
    const open = p.challenges.filter((c) => !c.done).sort((a, b) => b.progress / b.target - a.progress / a.target)[0];
    return open ? ['Closest challenge', `${open.text} (${open.progress} / ${open.target})`] : null;
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    cancelAnimationFrame(this.raf);
    this.el.remove();
  }
}
