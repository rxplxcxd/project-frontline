import { FACTIONS, masteryXpForLevel, MAX_MASTERY, MEDALS, nextUnlock, THROWS, ARMS, type RecordKey } from '@frontline/game-core';
import { CAUSES } from '../causes';
import { nf } from '../count';
import { fmtTime, h } from '../dom';
import { standings } from '../hud/board';
import { killIcon } from '../hud/feed';
import { medalEl } from '../hud/medals';
import { icon } from '../icons';
import { titleFor, type MatchReport } from './report';
import { edge, gainBar } from './rewards';

/** A panel: what stands in it can always be scrolled to. */
function panel(id: string, ...inside: (HTMLElement | null)[]): HTMLElement {
  const list = h('div', { class: 'r-scr', 'data-list': '', tabindex: '0' }, ...inside);
  list.addEventListener('scroll', () => edge(list), { passive: true });
  list.addEventListener('toggle', () => edge(list), true);
  return h('section', { class: 'r-p', 'data-p': id }, list);
}

/** The player's own numbers: the three that count, then how they came about, then the medals. */
export function matchPanel(r: MatchReport): HTMLElement {
  const st = r.stats, best = new Set(r.progress.records.map((x) => x.key));
  const mark = (k?: RecordKey): HTMLElement | null => (k && best.has(k) ? h('em', { title: 'Your best in a single match' }, 'Best') : null);
  const cell = (v: string, what: string, k?: RecordKey) => h('div', {}, h('b', {}, v), mark(k), h('span', {}, what));
  const big = (v: number, what: string, k?: RecordKey) => cell(nf(v), what, k);
  const min = Math.max(1 / 60, r.duration / 60);
  const medals = Object.entries(st.medals).filter(([id]) => MEDALS[id]).sort((a, b) => MEDALS[b[0]]!.tier - MEDALS[a[0]]!.tier || b[1] - a[1]);
  const total = medals.reduce((n, m) => n + m[1], 0);
  return panel('match',
    h('div', { class: 'm-big' }, big(st.kills, 'Kills', 'kills'), big(st.deaths, 'Deaths'), big(st.assists, 'Assists', 'assists')),
    h('div', { class: 'm-grid' },
      cell((st.kills / Math.max(1, st.deaths)).toFixed(2), 'K/D'),
      cell(nf(st.score), 'Score', 'score'),
      cell(nf(st.damage), 'Damage', 'damage'),
      cell(st.shots ? `${Math.round((st.hits / st.shots) * 100)}%` : '–', 'Accuracy'),
      cell(nf(st.headshots), 'Headshots', 'headshots'),
      cell(st.longest ? `${Math.round(st.longest)} m` : '–', 'Longest kill', 'longest'),
      cell(nf(st.bestStreak), 'Best streak', 'streak'),
      cell(nf(st.captures + st.confirms), 'Objectives', 'objectives')),
    // with few medals there is room for them right away
    h('details', { class: 'm-more', open: medals.length < 5 && '' }, h('summary', {}, 'All numbers', icon('arrow-down')),
      h('dl', {}, ...([
        ['Time played', fmtTime(r.duration)], ['Kills per minute', (st.kills / min).toFixed(1)], ['Damage per minute', nf(st.damage / min)], ['Score per minute', nf(st.score / min)],
        ['Shots fired', nf(st.shots)], ['Shots that hit', nf(st.hits)], ['Share of headshots', st.kills ? `${Math.round((st.headshots / st.kills) * 100)}%` : '–'], ['Kills while sliding', nf(st.slideKills)],
        [r.mode.id === 'sd' ? 'Charges set or disarmed' : r.mode.id === 'ph' ? 'Rounds stayed hidden' : r.mode.id === 'koth' ? 'Hills taken' : r.mode.id === 'ctf' ? 'Flags brought home' : 'Points captured', nf(st.captures)], ['Tags collected', nf(st.confirms)],
      ] as const).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
    medals.length ? h('h4', { class: 'r-h' }, 'Medals', h('span', {}, String(total))) : null,
    medals.length ? h('div', { class: 'm-medals' }, ...medals.map(([id, n]) => {
      const m = MEDALS[id]!;
      return h('div', {}, medalEl(id, m.tier, 40), h('div', {}, h('b', {}, m.name, n > 1 ? h('i', {}, ` ×${n}`) : null), h('span', {}, m.desc)));
    })) : null);
}

/** Everyone, however many there were. */
export function boardPanel(r: MatchReport): HTMLElement {
  const d = { myId: r.me, ping: null, best: r.rows[0]?.stats.score ? r.rows[0].id : undefined };
  const box = h('div', { class: 'scoreboard embed' });
  if (r.mode.teams) {
    const mine = r.rows.find((x) => x.id === r.me)?.team ?? 0;
    [mine, 1 - mine].forEach((team, i) => {
      const f = FACTIONS[r.teams[i]?.faction ?? ''];
      box.append(h('div', { class: `e-team ${i ? 'e' : 'f'}` }, h('span', {}, f?.name ?? (i ? 'Enemy team' : 'Your team')), h('b', {}, String(r.teams[i]?.score ?? 0))), standings(r.rows.filter((p) => p.team === team), d, i ? 'e' : 'f'));
    });
  } else box.append(standings(r.rows, d, 'n'));
  return panel('board', box);
}

/** What the player fought with and how far each weapon has come. */
export function weaponsPanel(r: MatchReport): HTMLElement {
  const xp = new Map(r.progress.mastery.map((m) => [m.weapon, m])), kills = r.stats.weaponKills;
  const own = [...new Set([...xp.keys(), ...Object.keys(kills)])].filter((id) => ARMS[id]).sort((a, b) => (kills[b] ?? 0) - (kills[a] ?? 0) || (xp.get(b)?.gained ?? 0) - (xp.get(a)?.gained ?? 0));
  const other = Object.entries(kills).filter(([id, n]) => !ARMS[id] && n > 0).sort((a, b) => b[1] - a[1]);
  const many = (n: number) => `${n} ${n === 1 ? 'kill' : 'kills'}`;
  return panel('weapons',
    !own.length && !other.length ? h('p', { class: 'r-none' }, 'No shots that counted this time.') : null,
    ...own.map((id) => {
      const w = ARMS[id]!, m = xp.get(id), top = !!m && m.levelAfter >= MAX_MASTERY, need = m && !top ? masteryXpForLevel(m.levelAfter) : 0, up = !!m && m.levelAfter > m.levelBefore;
      const next = m ? nextUnlock(id, m.levelAfter) : null;
      return h('div', { class: 'w-row' }, icon(`w-${id}`),
        h('div', { class: 'w-n' }, h('b', {}, w.name), h('span', {}, w.nickname)), h('div', { class: 'w-k' }, h('b', {}, many(kills[id] ?? 0)), m ? h('span', {}, `+${nf(m.gained)} XP`) : null),
        m ? gainBar(up || top ? 0 : m.before / need, top ? 1 : m.after / need) : null,
        m ? h('div', { class: 'w-m' }, h('span', {}, up ? `Mastery ${m.levelBefore} to ${m.levelAfter}` : `Mastery ${m.levelAfter}`), h('span', {}, top ? 'Highest level' : `${nf(m.after)} / ${nf(need)} XP`)) : null,
        next ? h('div', { class: 'w-x' }, `Next: ${next.item.name}${'slot' in next.item ? '' : ' camo'} at mastery ${next.level}`) : null);
    }),
    other.length ? h('h4', { class: 'r-h' }, 'Without a gun') : null,
    ...other.map(([id, n]) => h('div', { class: 'w-o' }, icon(killIcon(id) || 'k-skull'), h('b', {}, id === 'melee' ? 'Melee' : (THROWS as Record<string, { name: string } | undefined>)[id]?.name ?? CAUSES[id]?.name ?? 'Other'), h('span', {}, many(n)))));
}

/** What moved, then what is still waiting. */
export function challengesPanel(r: MatchReport): HTMLElement {
  const moved = r.progress.challengeUpdates.map((c) => ({ ...c, text: titleFor(c.text) })).sort((a, b) => Number(b.done) - Number(a.done) || b.after / b.target - a.after / a.target);
  const waiting = r.open.filter((c) => !moved.some((m) => m.text === c.text));
  const row = (text: string, before: number, after: number, target: number, done: boolean) => h('div', { class: `c-row${done ? ' done' : ''}` },
    h('b', {}, text), h('span', { class: 'v' }, done ? 'Complete' : `${nf(after)} / ${nf(target)}`), gainBar(before / target, after / target));
  return panel('challenges',
    moved.length ? h('h4', { class: 'r-h' }, 'Moved forward') : null, ...moved.map((c) => row(c.text, c.before, c.after, c.target, c.done)),
    waiting.length ? h('h4', { class: 'r-h' }, moved.length ? 'Still open' : 'Open') : null, ...waiting.map((c) => row(c.text, c.have, c.have, c.need, false)),
    !moved.length && !waiting.length ? h('p', { class: 'r-none' }, 'All done. New ones come every day and every week.') : null);
}
