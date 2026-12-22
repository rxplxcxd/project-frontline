import { hashString, rng } from './math.js';
import { ATTACHMENTS, WEAPONS, type Loadout } from './weapons.js';
import { FACTIONS } from './factions.js';
import { KITS, type KitId } from './gear.js';
import type { PlayerStats } from './match.js';
import { OPERATIONS } from './operations.js';

/**
 * Deep progression: account level, weapon mastery, faction reputation, challenges,
 * credits and a cosmetics-only shop. Pure functions over a serialisable Profile.
 * Offline profiles live in localStorage and are NEVER trusted for online rewards.
 */
export const PROFILE_VERSION = 2;
export const MAX_LEVEL = 100;
export const MAX_MASTERY = 20;

export function xpForLevel(level: number): number {
  // XP needed to go from `level` to `level + 1`
  return Math.round(900 + level * 140 + Math.pow(level, 1.6) * 12);
}
export function masteryXpForLevel(level: number): number {
  return Math.round(700 + level * 260);
}
export function repXpForLevel(level: number): number {
  return Math.round(1200 + level * 400);
}

export interface Challenge {
  id: string;
  text: string;
  stat: keyof ChallengeStats;
  target: number;
  progress: number;
  reward: number;
  xp: number;
  kind: 'daily' | 'weekly' | 'operation' | 'career';
  done: boolean;
  claimed: boolean;
  weapon?: string;
}

export interface ChallengeStats {
  kills: number;
  headshots: number;
  wins: number;
  matches: number;
  longshots: number;
  slideKills: number;
  medals: number;
  assists: number;
  captures: number;
  confirms: number;
  weaponKills: number;
  paybacks: number;
  multikills: number;
  damage: number;
}

export interface Cosmetic {
  id: string;
  name: string;
  kind: 'camo' | 'card' | 'emblem' | 'title' | 'charm';
  price: number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  /** visual parameters */
  params: Record<string, string | number>;
  /** unlocked by mastery/reputation instead of purchase */
  unlock?: { weapon?: string; mastery?: number; faction?: string; rep?: number; level?: number };
}

export const COSMETICS: Cosmetic[] = [
  { id: 'camo_harbor', name: 'Harbor Fog', kind: 'camo', price: 0, rarity: 'common', params: { a: '#5c6670', b: '#8a949c', c: '#3d454c', pattern: 'blotch' }, unlock: { mastery: 3 } },
  { id: 'camo_rust', name: 'Rust Belt', kind: 'camo', price: 0, rarity: 'common', params: { a: '#6b3a22', b: '#a0562e', c: '#3a2418', pattern: 'blotch' }, unlock: { mastery: 6 } },
  { id: 'camo_digital', name: 'Night Grid', kind: 'camo', price: 0, rarity: 'rare', params: { a: '#1e2733', b: '#33465c', c: '#0f141a', pattern: 'digital' }, unlock: { mastery: 10 } },
  { id: 'camo_tiger', name: 'Tidewater Stripe', kind: 'camo', price: 0, rarity: 'rare', params: { a: '#2c3b33', b: '#556b4f', c: '#1a221d', pattern: 'stripe' }, unlock: { mastery: 14 } },
  { id: 'camo_gold', name: 'Meridian Gold', kind: 'camo', price: 0, rarity: 'legendary', params: { a: '#c9a227', b: '#f4d675', c: '#7a5a12', pattern: 'metal' }, unlock: { mastery: 20 } },
  { id: 'camo_signal', name: 'Signal Orange', kind: 'camo', price: 1200, rarity: 'rare', params: { a: '#d9601f', b: '#f08a3a', c: '#3b2214', pattern: 'two' } },
  { id: 'camo_arctic', name: 'Cold Storage', kind: 'camo', price: 1500, rarity: 'rare', params: { a: '#d9dee2', b: '#a7b2bc', c: '#5d6872', pattern: 'digital' } },
  { id: 'camo_carbon', name: 'Carbon Weave', kind: 'camo', price: 2400, rarity: 'epic', params: { a: '#1b1c1e', b: '#2e3134', c: '#0b0b0c', pattern: 'weave' } },
  { id: 'camo_coral', name: 'Sunfall Coral', kind: 'camo', price: 2000, rarity: 'epic', params: { a: '#e0705c', b: '#f6b39a', c: '#33536a', pattern: 'wave' } },
  { id: 'camo_ledger', name: 'Black Ledger', kind: 'camo', price: 3600, rarity: 'legendary', params: { a: '#111111', b: '#3a2e1c', c: '#c9a227', pattern: 'marble' } },
  { id: 'card_storm', name: 'Eye of the Storm', kind: 'card', price: 800, rarity: 'rare', params: { a: '#0c1622', b: '#4b6d8f' } },
  { id: 'card_dawn', name: 'Varden Dawn', kind: 'card', price: 800, rarity: 'rare', params: { a: '#e6a36b', b: '#5c6d8a' } },
  { id: 'card_neon', name: 'Strip Lights', kind: 'card', price: 1400, rarity: 'epic', params: { a: '#2b0f2c', b: '#e0457b' } },
  { id: 'card_halcyon', name: 'Halcyon Star', kind: 'card', price: 0, rarity: 'epic', params: { a: '#14202c', b: '#ffb35a' }, unlock: { level: 10 } },
  { id: 'card_legend', name: 'Legend of the Deck', kind: 'card', price: 0, rarity: 'legendary', params: { a: '#1a1306', b: '#f4d675' }, unlock: { level: 30 } },
  { id: 'title_rookie', name: '"Fresh Off the Boat"', kind: 'title', price: 0, rarity: 'common', params: {}, unlock: { level: 1 } },
  { id: 'title_deckhand', name: '"Deckhand"', kind: 'title', price: 300, rarity: 'common', params: {} },
  { id: 'title_ghost', name: '"Ghost of Cape Varden"', kind: 'title', price: 1800, rarity: 'epic', params: {} },
  { id: 'title_captain', name: '"Captain"', kind: 'title', price: 0, rarity: 'legendary', params: {}, unlock: { level: 50 } },
  { id: 'charm_dice', name: 'Lucky Dice', kind: 'charm', price: 600, rarity: 'common', params: { color: '#e8e2d0' } },
  { id: 'charm_anchor', name: 'Brass Anchor', kind: 'charm', price: 900, rarity: 'rare', params: { color: '#c9a227' } },
];

export interface Profile {
  version: number;
  name: string;
  level: number;
  xp: number;
  credits: number;
  totalXp: number;
  mastery: Record<string, { level: number; xp: number; kills: number }>;
  reputation: Record<string, { level: number; xp: number }>;
  loadouts: Record<string, Loadout>;
  camos: Record<string, string>;
  owned: string[];
  equippedCard: string;
  equippedTitle: string;
  primary: string;
  /** Grenades, medicine and plates carried from every spawn. */
  kit: KitId;
  secondary: string;
  stats: { kills: number; deaths: number; matches: number; wins: number; headshots: number; assists: number; playTime: number; bestStreak: number; longest: number; medals: Record<string, number> };
  challenges: Challenge[];
  challengeDay: string;
  challengeWeek: string;
  settings: Record<string, unknown>;
  history: { date: string; mode: string; map: string; result: 'win' | 'loss' | 'draw'; kills: number; deaths: number; xp: number }[];
  achievements: string[];
  tutorialDone: boolean;
}

export function newProfile(name = 'Operator'): Profile {
  const mastery: Profile['mastery'] = {};
  for (const id of Object.keys(WEAPONS)) mastery[id] = { level: 1, xp: 0, kills: 0 };
  const reputation: Profile['reputation'] = {};
  for (const id of Object.keys(FACTIONS)) reputation[id] = { level: 1, xp: 0 };
  return {
    version: PROFILE_VERSION,
    name,
    level: 1,
    xp: 0,
    credits: 500,
    totalXp: 0,
    mastery,
    reputation,
    loadouts: {},
    camos: {},
    owned: ['title_rookie'],
    equippedCard: '',
    equippedTitle: 'title_rookie',
    primary: 'kv7',
    kit: 'assault',
    secondary: 'p9',
    stats: { kills: 0, deaths: 0, matches: 0, wins: 0, headshots: 0, assists: 0, playTime: 0, bestStreak: 0, longest: 0, medals: {} },
    challenges: [],
    challengeDay: '',
    challengeWeek: '',
    settings: {},
    history: [],
    achievements: [],
    tutorialDone: false,
  };
}

/** Upgrade/repair a loaded profile so that old saves keep working. */
export function migrateProfile(raw: unknown): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== 'object') return base;
  const p = { ...base, ...(raw as Partial<Profile>) } as Profile;
  for (const id of Object.keys(WEAPONS)) p.mastery[id] ??= { level: 1, xp: 0, kills: 0 };
  for (const id of Object.keys(FACTIONS)) p.reputation[id] ??= { level: 1, xp: 0 };
  p.stats = { ...base.stats, ...(p.stats ?? {}) };
  p.version = PROFILE_VERSION;
  if (!WEAPONS[p.primary]) p.primary = 'kv7';
  if (!WEAPONS[p.secondary]) p.secondary = 'p9';
  if (!KITS[p.kit]) p.kit = 'assault';
  return p;
}

// ---------------------------------------------------------------- challenges
interface ChallengeTemplate {
  text: string;
  stat: keyof ChallengeStats;
  min: number;
  max: number;
  reward: number;
  xp: number;
  weapon?: boolean;
}
const DAILY: ChallengeTemplate[] = [
  { text: 'Get {n} kills', stat: 'kills', min: 15, max: 30, reward: 300, xp: 1500 },
  { text: 'Land {n} headshot kills', stat: 'headshots', min: 5, max: 10, reward: 350, xp: 1800 },
  { text: 'Win {n} matches', stat: 'wins', min: 1, max: 3, reward: 400, xp: 2000 },
  { text: 'Earn {n} medals', stat: 'medals', min: 10, max: 25, reward: 300, xp: 1500 },
  { text: 'Get {n} assists', stat: 'assists', min: 5, max: 12, reward: 250, xp: 1200 },
  { text: 'Get {n} kills with the {w}', stat: 'weaponKills', min: 10, max: 20, reward: 350, xp: 1800, weapon: true },
  { text: 'Get {n} slide kills', stat: 'slideKills', min: 2, max: 5, reward: 400, xp: 2000 },
  { text: 'Deal {n} damage', stat: 'damage', min: 2000, max: 4000, reward: 300, xp: 1500 },
  { text: 'Get {n} Payback kills', stat: 'paybacks', min: 2, max: 4, reward: 300, xp: 1500 },
];
const WEEKLY: ChallengeTemplate[] = [
  { text: 'Play {n} matches', stat: 'matches', min: 10, max: 15, reward: 1200, xp: 6000 },
  { text: 'Get {n} kills', stat: 'kills', min: 120, max: 200, reward: 1500, xp: 8000 },
  { text: 'Get {n} multi-kills', stat: 'multikills', min: 10, max: 20, reward: 1200, xp: 6000 },
  { text: 'Capture or confirm {n} objectives', stat: 'captures', min: 15, max: 25, reward: 1300, xp: 7000 },
  { text: 'Get {n} longshots', stat: 'longshots', min: 8, max: 15, reward: 1300, xp: 7000 },
];

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
export function weekKey(d = new Date()): string {
  const start = Date.UTC(2026, 0, 5);
  return 'W' + Math.floor((d.getTime() - start) / (7 * 86400000));
}

function roll(t: ChallengeTemplate, r: () => number, kind: Challenge['kind'], idx: number, key: string): Challenge {
  const n = Math.round((t.min + r() * (t.max - t.min)) / (t.max > 100 ? 100 : 1)) * (t.max > 100 ? 100 : 1);
  const wids = Object.keys(WEAPONS);
  const weapon = t.weapon ? wids[Math.floor(r() * wids.length)] : undefined;
  const text = t.text.replace('{n}', String(n)).replace('{w}', weapon ? WEAPONS[weapon]!.name + ' ' + WEAPONS[weapon]!.nickname : '');
  return { id: `${kind}_${key}_${idx}`, text, stat: t.stat, target: n, progress: 0, reward: t.reward, xp: t.xp, kind, done: false, claimed: false, weapon };
}

/** Ensures daily/weekly/operation challenges are present for the current date. */
export function refreshChallenges(p: Profile, now = new Date()): void {
  const dk = dayKey(now), wk = weekKey(now);
  if (p.challengeDay !== dk) {
    p.challenges = p.challenges.filter((c) => c.kind !== 'daily');
    const r = rng(hashString(dk + p.name));
    const pool = [...DAILY];
    for (let i = 0; i < 3; i++) {
      const t = pool.splice(Math.floor(r() * pool.length), 1)[0]!;
      p.challenges.push(roll(t, r, 'daily', i, dk));
    }
    p.challengeDay = dk;
  }
  if (p.challengeWeek !== wk) {
    p.challenges = p.challenges.filter((c) => c.kind !== 'weekly' && c.kind !== 'operation');
    const r = rng(hashString(wk + p.name));
    const pool = [...WEEKLY];
    for (let i = 0; i < 3; i++) {
      const t = pool.splice(Math.floor(r() * pool.length), 1)[0]!;
      p.challenges.push(roll(t, r, 'weekly', i, wk));
    }
    for (const op of OPERATIONS) {
      const c = op.challenge;
      p.challenges.push({ id: c.id + '_' + wk, text: `${op.codename}: ${c.text}`, stat: (c.stat === 'longshots' ? 'longshots' : c.stat === 'slideKills' ? 'slideKills' : c.stat === 'wins' ? 'wins' : c.stat === 'headshots' ? 'headshots' : 'kills') as keyof ChallengeStats, target: c.target, progress: 0, reward: c.reward, xp: 3000, kind: 'operation', done: false, claimed: false, weapon: op.id });
    }
    p.challengeWeek = wk;
  }
  if (!p.challenges.some((c) => c.kind === 'career')) {
    p.challenges.push(
      { id: 'career_100k', text: 'Career: 100 kills', stat: 'kills', target: 100, progress: p.stats.kills, reward: 1000, xp: 5000, kind: 'career', done: false, claimed: false },
      { id: 'career_50hs', text: 'Career: 50 headshots', stat: 'headshots', target: 50, progress: p.stats.headshots, reward: 1000, xp: 5000, kind: 'career', done: false, claimed: false },
      { id: 'career_25w', text: 'Career: 25 wins', stat: 'wins', target: 25, progress: p.stats.wins, reward: 2000, xp: 8000, kind: 'career', done: false, claimed: false },
    );
  }
}

// ---------------------------------------------------------------- applying a match
export interface MatchResult {
  mode: string;
  map: string;
  operation: string;
  faction: string;
  won: boolean;
  draw: boolean;
  stats: PlayerStats;
  weaponKills: Record<string, number>;
  weaponXp: Record<string, number>;
  duration: number;
}

export interface Reward {
  kind: 'level' | 'mastery' | 'rep' | 'challenge' | 'unlock' | 'credits';
  title: string;
  detail: string;
  amount?: number;
}

export interface ProgressReport {
  xpGained: number;
  creditsGained: number;
  levelBefore: number;
  levelAfter: number;
  xpBefore: number;
  xpAfter: number;
  rewards: Reward[];
  challengeUpdates: { text: string; before: number; after: number; target: number; done: boolean }[];
  mastery: { weapon: string; before: number; after: number; levelBefore: number; levelAfter: number }[];
}

export function applyMatch(p: Profile, r: MatchResult, now = new Date()): ProgressReport {
  refreshChallenges(p, now);
  const rewards: Reward[] = [];
  const levelBefore = p.level, xpBefore = p.xp;
  let xp = r.stats.xp;
  let credits = Math.round(150 + r.stats.kills * 12 + (r.won ? 250 : 0) + r.stats.xp * 0.04);
  // account level
  const addAccountXp = (amount: number) => {
    p.xp += amount;
    p.totalXp += amount;
    while (p.level < MAX_LEVEL && p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      const bonus = 200 + p.level * 20;
      credits += bonus;
      rewards.push({ kind: 'level', title: `Level ${p.level}`, detail: `+${bonus} credits`, amount: bonus });
      for (const w of Object.values(WEAPONS)) if (w.unlockLevel === p.level) rewards.push({ kind: 'unlock', title: `${w.name} ${w.nickname} unlocked`, detail: w.class });
      for (const c of COSMETICS) if (c.unlock?.level === p.level && !p.owned.includes(c.id)) {
        p.owned.push(c.id);
        rewards.push({ kind: 'unlock', title: c.name, detail: `${c.kind} unlocked` });
      }
    }
  };
  // challenges
  const cs: ChallengeStats = {
    kills: r.stats.kills,
    headshots: r.stats.headshots,
    wins: r.won ? 1 : 0,
    matches: 1,
    longshots: r.stats.medals.longshot ?? 0,
    slideKills: r.stats.slideKills,
    medals: Object.values(r.stats.medals).reduce((a, b) => a + b, 0),
    assists: r.stats.assists,
    captures: r.stats.captures + r.stats.confirms,
    confirms: r.stats.confirms,
    weaponKills: 0,
    paybacks: r.stats.medals.payback ?? 0,
    multikills: (r.stats.medals.double ?? 0) + (r.stats.medals.triple ?? 0) + (r.stats.medals.fury ?? 0) + (r.stats.medals.frenzy ?? 0),
    damage: r.stats.damage,
  };
  const updates: ProgressReport['challengeUpdates'] = [];
  for (const c of p.challenges) {
    if (c.done) continue;
    if (c.kind === 'operation' && c.weapon !== r.operation) continue;
    let inc = c.stat === 'weaponKills' ? r.weaponKills[c.weapon ?? ''] ?? 0 : cs[c.stat];
    if (!inc) continue;
    const before = c.progress;
    c.progress = Math.min(c.target, c.progress + inc);
    if (c.progress >= c.target) {
      c.done = true;
      c.claimed = true;
      xp += c.xp;
      credits += c.reward;
      rewards.push({ kind: 'challenge', title: c.text, detail: `+${c.reward} credits · +${c.xp} XP`, amount: c.reward });
    }
    updates.push({ text: c.text, before, after: c.progress, target: c.target, done: c.done });
    inc = 0;
  }
  addAccountXp(xp);
  // weapon mastery
  const mastery: ProgressReport['mastery'] = [];
  for (const [wid, wxp] of Object.entries(r.weaponXp)) {
    const m = (p.mastery[wid] ??= { level: 1, xp: 0, kills: 0 });
    const lb = m.level, before = m.xp;
    m.kills += r.weaponKills[wid] ?? 0;
    m.xp += wxp;
    while (m.level < MAX_MASTERY && m.xp >= masteryXpForLevel(m.level)) {
      m.xp -= masteryXpForLevel(m.level);
      m.level++;
      const att = Object.values(ATTACHMENTS).filter((a) => a.mastery === m.level && a.classes.includes(WEAPONS[wid]!.class) && WEAPONS[wid]!.slots.includes(a.slot));
      for (const a of att) rewards.push({ kind: 'mastery', title: `${WEAPONS[wid]!.name}: ${a.name}`, detail: `${a.slot} unlocked` });
      const camo = COSMETICS.find((c) => c.kind === 'camo' && c.unlock?.mastery === m.level);
      if (camo) rewards.push({ kind: 'mastery', title: `${WEAPONS[wid]!.name}: ${camo.name} camo`, detail: 'camo unlocked' });
      if (!att.length && !camo) rewards.push({ kind: 'mastery', title: `${WEAPONS[wid]!.name} mastery ${m.level}`, detail: 'weapon level up' });
    }
    mastery.push({ weapon: wid, before, after: m.xp, levelBefore: lb, levelAfter: m.level });
  }
  // faction reputation
  const rep = (p.reputation[r.faction] ??= { level: 1, xp: 0 });
  rep.xp += Math.round(r.stats.xp * 0.6);
  while (rep.xp >= repXpForLevel(rep.level)) {
    rep.xp -= repXpForLevel(rep.level);
    rep.level++;
    rewards.push({ kind: 'rep', title: `${FACTIONS[r.faction]?.short ?? r.faction} reputation ${rep.level}`, detail: 'new insignia variant' });
  }
  p.credits += credits;
  p.stats.kills += r.stats.kills;
  p.stats.deaths += r.stats.deaths;
  p.stats.matches++;
  if (r.won) p.stats.wins++;
  p.stats.headshots += r.stats.headshots;
  p.stats.assists += r.stats.assists;
  p.stats.playTime += r.duration;
  p.stats.bestStreak = Math.max(p.stats.bestStreak, r.stats.bestStreak);
  p.stats.longest = Math.max(p.stats.longest, r.stats.longest);
  for (const [k, v] of Object.entries(r.stats.medals)) p.stats.medals[k] = (p.stats.medals[k] ?? 0) + v;
  p.history.unshift({ date: now.toISOString(), mode: r.mode, map: r.map, result: r.draw ? 'draw' : r.won ? 'win' : 'loss', kills: r.stats.kills, deaths: r.stats.deaths, xp });
  p.history = p.history.slice(0, 30);
  return { xpGained: xp, creditsGained: credits, levelBefore, levelAfter: p.level, xpBefore, xpAfter: p.xp, rewards, challengeUpdates: updates, mastery };
}

export function isAttachmentUnlocked(p: Profile, weapon: string, attachment: string): boolean {
  const a = ATTACHMENTS[attachment];
  if (!a) return false;
  return (p.mastery[weapon]?.level ?? 1) >= a.mastery;
}

export function isWeaponUnlocked(p: Profile, weapon: string): boolean {
  return p.level >= (WEAPONS[weapon]?.unlockLevel ?? 1);
}

export function isCosmeticOwned(p: Profile, id: string, weapon?: string): boolean {
  const c = COSMETICS.find((x) => x.id === id);
  if (!c) return false;
  if (p.owned.includes(id)) return true;
  if (c.unlock?.mastery && weapon) return (p.mastery[weapon]?.level ?? 1) >= c.unlock.mastery;
  if (c.unlock?.level) return p.level >= c.unlock.level;
  return false;
}

export function buyCosmetic(p: Profile, id: string): { ok: boolean; reason?: string } {
  const c = COSMETICS.find((x) => x.id === id);
  if (!c) return { ok: false, reason: 'Unknown item' };
  if (c.price <= 0) return { ok: false, reason: 'Not for sale – earn it in game' };
  if (p.owned.includes(id)) return { ok: false, reason: 'Already owned' };
  if (p.credits < c.price) return { ok: false, reason: 'Not enough credits' };
  p.credits -= c.price;
  p.owned.push(id);
  return { ok: true };
}
