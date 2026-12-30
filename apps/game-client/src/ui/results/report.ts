import type { Settled } from '@frontline/game-core';
import { FACTIONS, nextGoals, WEAPONS, type Goal, type MatchResult, type PlayerStats, type Profile, type ProgressReport, type RecordKey } from '@frontline/game-core';
import { safeGet, safeSet } from '../../core/store';
import type { MatchSummary } from '../../game/game';
import { nf } from '../count';
import { titleCase } from '../dom';

/** One player of a finished match. */
export interface ReportRow {
  id: string;
  name: string;
  team: number;
  isBot: boolean;
  faction: string;
  look: number;
  primary: string;
  stats: { kills: number; deaths: number; assists: number; score: number; damage: number; objectives: number };
}

/** A finished match as it is shown and kept: plain data, nothing of the running game. */
export interface MatchReport {
  id: string;
  /** When it ended (ms). */
  at: number;
  online: boolean;
  mode: { id: string; name: string; teams: boolean };
  map: { id: string; name: string };
  operation: string;
  outcome: MatchResult['outcome'];
  duration: number;
  /** 1 = first of all. */
  place: number;
  /** The own side first; empty without teams. */
  teams: { faction: string; score: number }[];
  /** How a night on the watch went. */
  night?: { round: number; earned: number };
  /** What a raid came to: money of its own, not credits. */
  raid?: { out: boolean; worth: number; lost: number; task: number };
  /** In the order of the ranking. */
  rows: ReportRow[];
  me: string;
  stats: PlayerStats;
  progress: ProgressReport;
  /** Challenges that are still open after it. */
  open: { text: string; have: number; need: number }[];
  goals: Goal[];
  /** What the own side says over the radio. */
  line: { who: string; text: string } | null;
}

/** Puts a match on paper; `p` is the profile after it was booked. */
export function makeReport(m: MatchSummary, progress: ProgressReport, p: Profile, now = Date.now(), raid: Settled | null = null): MatchReport {
  const s = m.session, mine = Math.max(0, m.me.team), f = FACTIONS[m.me.faction];
  const won = m.outcome === 'win' || m.outcome === 'podium', lines = won ? f?.lines.win : m.outcome === 'loss' ? f?.lines.lose : undefined;
  const best = Object.entries(m.stats.weaponXp).sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    id: s.id,
    at: now,
    online: s.kind === 'online',
    mode: { id: s.mode.id, name: s.mode.name, teams: s.mode.teams },
    map: { id: s.map.id, name: s.map.name },
    operation: titleCase(s.scenario.operation.codename),
    outcome: m.outcome,
    duration: m.duration,
    place: m.place,
    night: s.horde ? { round: s.horde.round, earned: s.horde.of.get(m.me.id)?.earned ?? 0 } : undefined,
    raid: raid ? { out: raid.out, worth: raid.worth, lost: raid.lost, task: raid.task } : undefined,
    teams: s.mode.teams && !s.horde ? [mine, 1 - mine].map((t) => ({ faction: s.scenario.teamFactions[t as 0 | 1], score: Math.floor(s.teamScore[t] ?? 0) })) : [],
    rows: s.ranking().map((x) => {
      const st = x.id === m.me.id ? m.stats : x.stats;
      return { id: x.id, name: x.name, team: x.team, isBot: x.isBot, faction: x.faction, look: x.look, primary: x.weapons[0]?.id ?? 'kv7', stats: { kills: st.kills, deaths: st.deaths, assists: st.assists, score: st.score, damage: Math.round(st.damage), objectives: st.captures + st.confirms } };
    }),
    me: m.me.id,
    stats: structuredClone(m.stats),
    progress,
    open: p.challenges.filter((c) => !c.done).map((c) => ({ text: titleFor(c.text), have: c.progress, need: c.target })),
    goals: nextGoals(p, best ?? p.primary),
    line: f && lines?.length ? { who: f.voice.callsign, text: lines[now % lines.length]! } : null,
  };
}

/** Operations are written in capitals in the data. */
export const titleFor = (text: string): string => text.replace(/^OPERATION [A-Z ]+/, titleCase);

export const isWin = (o: MatchReport['outcome']): boolean => o === 'win' || o === 'podium';

// ---------------------------------------------------------------- what was good
export interface Highlight {
  icon: string;
  title: string;
  detail: string;
}

const RECORD: Record<RecordKey, [string, string, (v: number) => string]> = {
  score: ['trophy', 'Best score yet', nf],
  kills: ['k-skull', 'Most kills yet', nf],
  streak: ['arrow-up', 'Longest streak yet', nf],
  damage: ['bullet', 'Most damage yet', nf],
  headshots: ['k-headshot', 'Most headshots yet', nf],
  longest: ['target', 'Longest kill yet', (v) => `${v} m`],
  assists: ['shield', 'Most assists yet', nf],
  objectives: ['flag', 'Most objectives yet', nf],
};
const FIRST: [keyof ReportRow['stats'], string, string][] = [
  ['kills', 'k-skull', 'Most kills'],
  ['damage', 'bullet', 'Most damage'],
  ['objectives', 'flag', 'Most objectives'],
  ['assists', 'shield', 'Most assists'],
];

/** What the player did better than everyone else, or than ever before. True things only; a lost match has them too. */
export function highlights(r: MatchReport, max = 4): Highlight[] {
  const mine = r.rows.find((x) => x.id === r.me);
  if (!mine || r.outcome === 'training') return [];
  const others = r.rows.filter((x) => x.id !== r.me), out: Highlight[] = [];
  const ahead = (k: keyof ReportRow['stats'], of = others): boolean => of.length > 0 && mine.stats[k] > 0 && of.every((x) => x.stats[k] <= mine.stats[k]);
  if (r.mode.teams && mine.stats.score > 0) {
    const mates = others.filter((x) => x.team === mine.team);
    if (r.rows[0] === mine) out.push({ icon: 'trophy', title: 'Best of the match', detail: `${nf(mine.stats.score)} points` });
    else if (mates.length && mates.every((x) => x.stats.score <= mine.stats.score)) out.push({ icon: 'trophy', title: 'Best of your team', detail: `${nf(mine.stats.score)} points` });
  }
  const records = r.progress.records.slice(0, 2).map((x) => ({ icon: RECORD[x.key][0], title: RECORD[x.key][1], detail: `${RECORD[x.key][2](x.value)}, before ${RECORD[x.key][2](x.before)}` }));
  const firsts = FIRST.filter(([k]) => ahead(k)).map(([k, icon, title]) => ({ icon, title, detail: nf(mine.stats[k]) }));
  // a personal best says the same thing better
  out.push(...records, ...firsts.filter((f) => !records.some((x) => x.icon === f.icon)));
  // not every match has something to be proud of; what there was is still worth a line
  const [gun, n] = Object.entries(r.stats.weaponKills).filter(([id]) => WEAPONS[id]).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (out.length < 2 && n) out.push({ icon: `w-${gun}`, title: `Best with the ${WEAPONS[gun]!.name}`, detail: `${n} ${n === 1 ? 'kill' : 'kills'}` });
  if (out.length < 2 && r.stats.longest >= 1) out.push({ icon: 'target', title: 'Longest kill', detail: `${Math.round(r.stats.longest)} m` });
  return out.slice(0, max);
}

// ---------------------------------------------------------------- the last matches
const KEY = 'frontline.matches.v1';
const KEEP = 10;

export function loadReports(): MatchReport[] {
  try {
    const all = JSON.parse(safeGet(KEY) ?? '[]') as MatchReport[];
    return Array.isArray(all) ? all.filter((r) => r && typeof r.id === 'string' && Array.isArray(r.rows) && Array.isArray(r.progress?.rewards)) : [];
  } catch {
    return [];
  }
}

export function keepReport(r: MatchReport): void {
  safeSet(KEY, JSON.stringify([r, ...loadReports().filter((x) => x.id !== r.id)].slice(0, KEEP)));
}
