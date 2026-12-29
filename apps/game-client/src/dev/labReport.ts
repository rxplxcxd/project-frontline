/**
 * Invented matches for the lab and the browser test: the players are made up, but the reckoning is
 * the real one (`applyMatch`), so what the results screen shows is what a profile would get.
 */
import { applyMatch, FACTIONS, getMap, MODES, newProfile, newStats, refreshChallenges, type MatchResult, type ModeId, type PlayerState, type PlayerStats, type Profile } from '@frontline/game-core';
import type { MatchSummary } from '../game/game';
import { makeReport, type MatchReport } from '../ui/results/report';

const NAMES = ['Mara Voss', 'T. Okafor', 'Reyes', 'Lindqvist', 'Hale', 'IronGull52', 'Dockrat', 'Sable', 'Kowalczyk', 'Vane', 'N. Petrov', 'Quill'];

export interface LabMatch {
  outcome: MatchResult['outcome'];
  /** How much there is to show. */
  amount: 'none' | 'few' | 'some' | 'many' | 'huge';
  players: number;
  teams: boolean;
}

function account(a: LabMatch['amount']): { p: Profile; st: PlayerStats; duration: number } {
  const p = newProfile('IronGull52'), st = newStats(), day = new Date('2026-12-18');
  p.tutorialDone = true;
  if (a === 'none') return { p, st, duration: 0 };
  Object.assign(p, { level: 11, xp: 1100, equippedCard: 'card_storm', equippedTitle: 'title_deckhand' });
  p.records = { kills: 12, score: 1500, longest: 44, damage: 1700, streak: 6, headshots: 5, assists: 7 };
  p.mastery.kv7 = { level: 4, xp: 1620, kills: 61 };
  p.mastery.p9 = { level: 2, xp: 300, kills: 14 };
  refreshChallenges(p, day);
  if (a === 'few') {
    Object.assign(st, { kills: 2, deaths: 6, assists: 1, score: 260, shots: 88, hits: 19, damage: 240, bestStreak: 1, longest: 18, xp: 510, xpBy: { combat: 260, medals: 0, world: 0, finish: 250, win: 0 }, weaponXp: { kv7: 260 }, weaponKills: { kv7: 2 } });
    return { p, st, duration: 214 };
  }
  Object.assign(st, {
    kills: 14, deaths: 9, assists: 5, score: 1860, headshots: 4, shots: 312, hits: 97, damage: 1842, bestStreak: 5, longest: 47, slideKills: 1, captures: 2, medals: { headshot: 4, double: 2, streak5: 1, longshot: 2, payback: 1, first_blood: 1, capture: 2 },
    xp: 2860, xpBy: { combat: 1310, medals: 800, world: 0, finish: 250, win: 500 }, weaponXp: { kv7: 880, p9: 190 }, weaponKills: { kv7: 10, p9: 2, frag: 1, barrel: 1 },
  });
  if (a === 'some') return { p, st, duration: 512 };
  const near = (n: number) => p.challenges.slice(0, n).forEach((c) => (c.progress = Math.max(0, c.target - 1)));
  if (a === 'many') {
    near(3);
    p.xp = 2400;
    Object.assign(st, { kills: 22, headshots: 9, assists: 9, damage: 2912, score: 2740, xp: 4240, xpBy: { combat: 2030, medals: 1460, world: 0, finish: 250, win: 500 }, weaponXp: { kv7: 2900, p9: 700 }, medals: { ...st.medals, triple: 1, streak3: 2, avenger: 3, comeback: 1, point_blank: 2, wallbang: 1, survivor: 1, slide: 1 } });
    return { p, st, duration: 598 };
  }
  // the first evening: everything opens at once
  Object.assign(p, { level: 1, xp: 0, equippedCard: '', equippedTitle: 'title_rookie', records: {} });
  p.mastery.kv7 = { level: 1, xp: 0, kills: 0 };
  p.mastery.p9 = { level: 1, xp: 0, kills: 0 };
  for (const c of p.challenges) c.progress = c.target - 1;
  Object.assign(st, {
    kills: 38, deaths: 7, assists: 14, score: 5210, headshots: 17, shots: 702, hits: 266, damage: 4620, bestStreak: 11, longest: 71, slideKills: 5, captures: 6, confirms: 0, xp: 9800, xpBy: { combat: 5200, medals: 3850, world: 0, finish: 250, win: 500 },
    weaponXp: { kv7: 14800, vx9: 6400, p9: 3100, m12: 900 }, weaponKills: { kv7: 21, vx9: 9, p9: 4, m12: 2, frag: 1, melee: 1 },
    medals: { headshot: 17, double: 6, triple: 2, fury: 1, streak3: 3, streak5: 2, streak10: 1, longshot: 4, payback: 3, first_blood: 1, capture: 6, defender: 5, avenger: 4, point_blank: 6, slide: 5, survivor: 2, airborne: 1, wallbang: 3, collateral: 1, pistol: 4, frag_out: 1, buzzkill: 2, bounty: 1 },
  });
  return { p, st, duration: 700 };
}

export function labReport(m: LabMatch): { report: MatchReport; profile: Profile } {
  const { p, st, duration } = account(m.amount), modeId: ModeId = m.outcome === 'training' ? 'training' : m.teams ? 'dom' : 'ffa', mode = MODES[modeId];
  if (m.outcome === 'loss' || m.outcome === 'draw' || m.outcome === 'cut' || m.outcome === 'training') {
    // whoever did not stay to the end gets nothing for it
    const over = m.outcome === 'loss' || m.outcome === 'draw';
    st.xp -= st.xpBy.win + (over ? 0 : st.xpBy.finish);
    st.xpBy.win = 0;
    if (!over) st.xpBy.finish = 0;
  }
  const rows = Array.from({ length: m.players }, (_, i) => {
    const kills = Math.max(0, 17 - Math.floor((i * 17) / m.players)), assists = (i * 7) % 9;
    return { id: `p${i}`, name: NAMES[i] ?? `Operator ${i + 1}`, team: m.teams ? i % 2 : i, isBot: i > 6, faction: i % 2 ? 'aegis' : 'pmpd', look: i, weapons: [{ id: ['kv7', 'vx9', 'm12', 'sr3'][i % 4]! }], stats: { ...newStats(), kills, deaths: 4 + ((i * 5) % 9), assists, score: kills * 100 + assists * 40, damage: kills * 118 + 60 } } as unknown as PlayerState;
  });
  const me = rows[Math.min(5, rows.length - 1)]!;
  Object.assign(me, { name: p.name, team: m.teams ? 0 : 5, faction: 'pmpd', stats: st });
  rows.sort((a, b) => b.stats.score - a.stats.score);
  const place = rows.indexOf(me) + 1, won = m.outcome === 'win', even = m.outcome === 'draw';
  if (!m.teams && (won || m.outcome === 'podium')) rows.splice(won ? 0 : 1, 0, rows.splice(place - 1, 1)[0]!);
  const map = getMap('blackwater');
  const summary = {
    session: { id: `lab-${m.outcome}-${m.amount}`, kind: 'offline', mode, map, scenario: { operation: { id: 'salt_lantern', codename: 'OPERATION SALT LANTERN' }, teamFactions: ['pmpd', 'aegis'] }, ranking: () => rows, teamScore: won ? [150, 118] : even ? [131, 131] : [97, 150] },
    me, outcome: m.outcome, stats: st, duration, place: rows.indexOf(me) + 1,
  } as unknown as MatchSummary;
  const progress = applyMatch(p, { id: summary.session.id, mode: mode.id, map: map.id, operation: 'salt_lantern', faction: 'pmpd', outcome: m.outcome, stats: st, duration, place: summary.place }, new Date('2026-12-18'))!;
  if (!FACTIONS.pmpd) throw new Error('faction gone');
  return { report: makeReport(summary, progress, p, Date.parse('2026-12-18T20:15:00Z')), profile: p };
}
