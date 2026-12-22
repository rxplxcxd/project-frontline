import { FACTIONS, type PlayerState } from '@frontline/game-core';
import { fmtTime, h } from '../dom';
import { icon } from '../icons';

export interface BoardData {
  mode: string;
  /** Map or operation. */
  place: string;
  rows: PlayerState[];
  myId: string;
  teams: boolean;
  myTeam: number;
  teamScore: number[];
  limit: number;
  timeLeft: number;
  /** Round trip in ms; null for bots and offline. */
  ping: (id: string) => number | null;
}

/** Signal bars plus the number: three bars up to 60 ms, two up to 120, one above. */
function pingEl(ms: number | null, bot: boolean): HTMLElement {
  if (ms === null) return h('span', { class: 'pg none' }, bot ? 'BOT' : 'LOCAL');
  const q = ms <= 60 ? 3 : ms <= 120 ? 2 : 1;
  return h('span', { class: `pg q${q}` }, h('i'), h('i'), h('i'), h('b', {}, String(Math.round(ms))));
}

export function standings(rows: PlayerState[], d: Pick<BoardData, 'myId' | 'ping'> & { best?: string }, side: 'f' | 'e' | 'n', from = 0): HTMLElement {
  const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { class: 'rk' }, '#'), h('th', { class: 'nm' }, 'Player'), h('th', {}, 'K'), h('th', {}, 'D'), h('th', {}, 'A'), h('th', { class: 'sc' }, 'Score'), h('th', { class: 'pi' }, 'Ping'))));
  const body = h('tbody');
  rows.forEach((p, i) => {
    const me = p.id === d.myId;
    body.appendChild(h('tr', { class: (me ? 'me ' : '') + (p.alive ? '' : 'dead ') + side },
      h('td', { class: 'rk' }, String(from + i + 1)),
      h('td', { class: 'nm' }, h('span', { class: 'n' }, p.name), d.best === p.id ? icon('trophy', 'ico bst') : null, p.alive ? null : icon('k-skull', 'ico dd'), p.bounty ? h('span', { class: 'bty' }, 'BOUNTY') : null),
      h('td', {}, String(p.stats.kills)), h('td', {}, String(p.stats.deaths)), h('td', {}, String(p.stats.assists)),
      h('td', { class: 'sc' }, String(p.stats.score)),
      h('td', { class: 'pi' }, pingEl(d.ping(p.id), p.isBot))));
  });
  t.appendChild(body);
  return t;
}

/** Scoreboard: both teams side by side with their score, or one ranking in two columns. */
export class Scoreboard {
  readonly el = h('div', { class: 'scoreboard', style: { display: 'none' } });
  /** The open board was tapped (touch: it closes). */
  onClose: (() => void) | null = null;
  private open = false;

  constructor() {
    this.el.addEventListener('click', () => this.onClose?.());
  }

  show(d: BoardData | null): void {
    if (!d) {
      if (this.open) this.el.style.display = 'none';
      this.open = false;
      return;
    }
    const head = h('div', { class: 'sb-head' },
      h('div', { class: 'sb-t' }, h('b', {}, d.mode), h('span', {}, d.place)),
      h('div', { class: 'sb-x' }, d.timeLeft > 0 ? h('span', { class: 'sb-clk' }, fmtTime(d.timeLeft)) : null, d.limit > 0 ? h('span', { class: 'sb-lim' }, `FIRST TO ${d.limit}`) : null));
    const body = h('div', { class: 'sb-body' });
    if (d.teams) {
      const best = Math.max(...d.teamScore);
      for (const team of [d.myTeam, 1 - d.myTeam]) {
        const side = team === d.myTeam ? 'f' : 'e';
        const rows = d.rows.filter((p) => p.team === team);
        const fac = rows[0] ? FACTIONS[rows[0].faction] : undefined;
        const score = d.teamScore[team] ?? 0;
        body.appendChild(h('section', { class: `sb-team ${side}` },
          h('header', {}, h('span', { class: 'tn' }, fac?.short ?? (side === 'f' ? 'Your team' : 'Enemy team')), h('span', { class: 'tw' }, side === 'f' ? 'YOUR TEAM' : 'ENEMY'), h('b', { class: score === best && score > 0 ? 'lead' : '' }, String(score))),
          standings(rows, d, side)));
      }
    } else {
      const half = Math.max(6, Math.ceil(d.rows.length / 2));
      body.appendChild(h('section', { class: 'sb-team n' }, standings(d.rows.slice(0, half), d, 'n')));
      if (d.rows.length > half) body.appendChild(h('section', { class: 'sb-team n' }, standings(d.rows.slice(half), d, 'n', half)));
    }
    const top = this.el.scrollTop;
    this.el.replaceChildren(head, body);
    this.el.classList.toggle('dense', d.rows.length > 16);
    if (!this.open) {
      this.open = true;
      this.el.style.display = '';
      // the entry animation runs once, not on every refresh of the numbers
      this.el.classList.add('enter');
      setTimeout(() => this.el.classList.remove('enter'), 260);
    } else this.el.scrollTop = top;
  }
}
