import { FACTIONS } from '@frontline/game-core';
import { ordinal } from '../count';
import { h } from '../dom';
import type { MatchReport } from './report';

const TITLE: Record<MatchReport['outcome'], string> = { win: 'Victory', podium: 'Podium', draw: 'Draw', loss: 'Defeat', training: 'Training complete', cut: 'Match interrupted' };

/** The word for how it ended. Without teams the place says more than won or lost. */
export const outcomeTitle = (r: MatchReport): string => (r.night ? `Round ${r.night.round}` : r.raid ? (r.raid.out ? 'Got away' : 'Lost on the island') : !r.mode.teams && (r.outcome === 'podium' || r.outcome === 'loss') ? `${ordinal(r.place)} place` : TITLE[r.outcome]);

/** Both sides with their score, the own one first; without teams the place is in the title. */
export function scorePlates(r: MatchReport): HTMLElement | null {
  if (r.night) {
    const n = r.night, part = (cls: string, name: string, v: number): HTMLElement => h('div', { class: `r-side ${cls}` }, h('span', {}, name), h('b', { 'data-n': String(v) }, v.toLocaleString('en-US')));
    return h('div', { class: 'r-score' }, part('f top', 'Marks', n.earned), part('e', 'Down', r.stats.kills));
  }
  if (r.raid) {
    const a = r.raid, part = (cls: string, name: string, v: number): HTMLElement => h('div', { class: `r-side ${cls}` }, h('span', {}, name), h('b', { 'data-n': String(v) }, v.toLocaleString('en-US')));
    return h('div', { class: 'r-score' }, a.out ? part('f top', 'Goods', a.worth) : part('e', 'Kit lost', a.lost), part('e', a.task ? 'Task' : 'Down', a.task || r.stats.kills));
  }
  if (r.outcome === 'training' || !r.teams.length) return null;
  const top = Math.max(...r.teams.map((t) => t.score));
  return h('div', { class: 'r-score' }, ...r.teams.map((t, i) => {
    const f = FACTIONS[t.faction];
    return h('div', { class: `r-side ${i ? 'e' : 'f'}${t.score === top ? ' top' : ''}`, title: f?.name ?? '' }, h('span', {}, f?.short ?? (i ? 'Enemy' : 'You')), h('b', { 'data-n': String(t.score) }, String(t.score)));
  }));
}
