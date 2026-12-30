import { hashString, rng } from './math.js';
import { ARMS, ATTACHMENTS, WEAPONS, type AttachmentDef, type Loadout, type WeaponClass } from './weapons.js';
import { FACTIONS } from './factions.js';
import { KITS, type KitId } from './gear.js';
import type { Outcome, PlayerStats } from './match.js';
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
/** Where `add` points lead from a level that `xp` of its points are done of; at the last level there is nothing to need. */
export function climb(level: number, xp: number, add: number, cost = xpForLevel, max = MAX_LEVEL): { level: number; xp: number; need: number } {
  if (level < max) xp += add;
  while (level < max && xp >= cost(level)) xp -= cost(level++);
  return level < max ? { level, xp, need: cost(level) } : { level, xp: 0, need: 0 };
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
  history: { id?: string; date: string; mode: string; map: string; result: 'win' | 'loss' | 'draw' | 'cut'; kills: number; deaths: number; xp: number; assists?: number; score?: number; place?: number; duration?: number }[];
  /** Best values of a single match. */
  records: Partial<Record<RecordKey, number>>;
  /** The last matches that were booked: one that comes in twice (reload, reconnect, crash) counts once. */
  booked: string[];
  achievements: string[];
  tutorialDone: boolean;
}

export function newProfile(name = 'Operator'): Profile {
  const mastery: Profile['mastery'] = {};
  for (const id of Object.keys(ARMS)) mastery[id] = { level: 1, xp: 0, kills: 0 };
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
    records: {},
    booked: [],
    achievements: [],
    tutorialDone: false,
  };
}

/**
 * A profile out of anything that was read from a file or a store; null if it is none. Values of the wrong kind are replaced by those of a new
 * profile one by one, so that one bad entry never costs all the others. `whole`: level, credits, mastery and statistics have to be there.
 */
export function readProfile(raw: unknown, whole = false): Profile | null {
  const o = raw as Record<string, unknown> | null, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const base = newProfile() as unknown as Record<string, unknown>, out: Record<string, unknown> = { ...o };
  const alike = (a: unknown, b: unknown): boolean => typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && a !== null && (typeof a !== 'number' || num(a));
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  let good = 0;
  for (const k of Object.keys(base)) if (k in out) alike(out[k], base[k]) ? good++ : delete out[k];
  if (!good || (whole && ['level', 'credits', 'mastery', 'stats'].some((k) => !(k in out)))) return null;
  for (const k of ['mastery', 'reputation']) {
    const from = (out[k] ?? {}) as Record<string, Record<string, unknown>>, kept: Record<string, unknown> = {};
    for (const [id, v] of Object.entries(from)) if (v && typeof v === 'object' && num(v.level) && num(v.xp) && (k !== 'mastery' || num(v.kills))) kept[id] = v;
    out[k] = kept;
  }
  const stats = (out.stats ?? {}) as Record<string, unknown>, blank = base.stats as Record<string, unknown>;
  out.stats = Object.fromEntries(Object.entries(stats).filter(([k, v]) => !(k in blank) || alike(v, blank[k])));
  for (const k of ['owned', 'booked', 'achievements']) if (out[k]) out[k] = (out[k] as unknown[]).filter((x) => typeof x === 'string');
  for (const k of ['history', 'challenges']) if (out[k]) out[k] = (out[k] as unknown[]).filter((x) => !!x && typeof x === 'object');
  out.level = Math.min(MAX_LEVEL, Math.max(1, Math.floor((out.level as number | undefined) ?? 1)));
  if (typeof out.name === 'string') out.name = out.name.replace(/[^\w .\-]/g, '').slice(0, 16) || undefined;
  if (!out.name) delete out.name;
  return migrateProfile(out);
}

/** Upgrade/repair a loaded profile so that old saves keep working. */
export function migrateProfile(raw: unknown): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== 'object') return base;
  const p = { ...base, ...(raw as Partial<Profile>) } as Profile;
  for (const id of Object.keys(ARMS)) p.mastery[id] ??= { level: 1, xp: 0, kills: 0 };
  for (const id of Object.keys(FACTIONS)) p.reputation[id] ??= { level: 1, xp: 0 };
  p.stats = { ...base.stats, ...(p.stats ?? {}) };
  // what an older save knows of single matches
  if (!(raw as Partial<Profile>).records) p.records = { ...(p.stats.bestStreak ? { streak: p.stats.bestStreak } : {}), ...(p.stats.longest ? { longest: p.stats.longest } : {}), ...(p.history.length ? { kills: Math.max(...p.history.map((m) => m.kills)) } : {}) };
  p.version = PROFILE_VERSION;
  if (!ARMS[p.primary]) p.primary = 'kv7';
  if (!ARMS[p.secondary]) p.secondary = 'p9';
  if (!KITS[p.kit]) p.kit = 'assault';
  return p;
}

// ---------------------------------------------------------------- challenges
interface ChallengeTemplate {
  text: string;
  /** The same for a single one. */
  one?: string;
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
  { text: 'Win {n} matches', one: 'Win a match', stat: 'wins', min: 1, max: 3, reward: 400, xp: 2000 },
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
  { text: 'Complete {n} objectives (points, tags, charges)', stat: 'captures', min: 15, max: 25, reward: 1300, xp: 7000 },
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
  const wids = Object.keys(ARMS);
  const weapon = t.weapon ? wids[Math.floor(r() * wids.length)] : undefined;
  const text = (n === 1 && t.one ? t.one : t.text).replace('{n}', String(n)).replace('{w}', weapon ? ARMS[weapon]!.name + ' ' + ARMS[weapon]!.nickname : '');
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
  /** Names this player's part in this match. One that is on the books already is not booked again. */
  id?: string;
  mode: string;
  map: string;
  operation: string;
  faction: string;
  /** `training` has no winner; `cut`: the device or an error ended it early. */
  outcome: Outcome | 'training' | 'cut';
  /** The player's account of the match, as whoever ran it kept it (this device offline, the server online). */
  stats: PlayerStats;
  /** Seconds played. */
  duration: number;
  /** 1 = first of all. */
  place?: number;
  /** Rounds held (Night Watch). */
  round?: number;
  /** What was brought off the island (Salvage). */
  worth?: number;
}

/** What was earned, in the order it is shown: first the points, then what they led to. */
export const REWARD_ORDER = ['xp', 'medals', 'challenge', 'credits', 'level', 'mastery', 'attachment', 'weapon', 'camo', 'cosmetic', 'rep'] as const;
export type RewardKind = (typeof REWARD_ORDER)[number];

/**
 * One line of the reckoning. `xp` and `credits` are what this line alone adds: over all lines they
 * make exactly the sums of the report, and those are exactly what the profile gained.
 */
export interface Reward {
  kind: RewardKind;
  title: string;
  detail: string;
  xp?: number;
  credits?: number;
  weapon?: string;
  /** Attachment, cosmetic or faction; for experience what it was given for. */
  item?: string;
  level?: number;
  /** 0 a line in the books, 1 a step forward, 2 something new, 3 one of the big ones. */
  weight: 0 | 1 | 2 | 3;
}

export type RecordKey = 'score' | 'kills' | 'streak' | 'damage' | 'headshots' | 'longest' | 'assists' | 'objectives';

export interface ProgressReport {
  outcome: MatchResult['outcome'];
  xpGained: number;
  creditsGained: number;
  creditsBefore: number;
  levelBefore: number;
  levelAfter: number;
  xpBefore: number;
  xpAfter: number;
  rewards: Reward[];
  challengeUpdates: { text: string; before: number; after: number; target: number; done: boolean }[];
  mastery: { weapon: string; gained: number; before: number; after: number; levelBefore: number; levelAfter: number }[];
  /** Personal bests of a single match that fell, the most remarkable first. */
  records: { key: RecordKey; value: number; before: number }[];
}

const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const KIND_OF_CHALLENGE: Record<Challenge['kind'], string> = { daily: 'Daily challenge', weekly: 'Weekly challenge', operation: 'Operation challenge', career: 'Career challenge' };
const KIND_OF_COSMETIC: Record<Cosmetic['kind'], string> = { camo: 'Camo', card: 'Player card', emblem: 'Emblem', title: 'Title', charm: 'Charm' };
/** How a class of weapon is called on the screen. */
export const CLASS_NAMES: Record<WeaponClass, string> = { BLADE: 'Blade', AR: 'Assault rifle', SMG: 'Submachine gun', SHOTGUN: 'Shotgun', SNIPER: 'Sniper rifle', DMR: 'Marksman rifle', PISTOL: 'Pistol', LMG: 'Machine gun' };
export const BOOKED = 40;

/** Books a match on the profile and says what it brought; null if it is on the books already. */
export function applyMatch(p: Profile, r: MatchResult, now = new Date()): ProgressReport | null {
  if (r.id) {
    if (p.booked.includes(r.id)) return null;
    p.booked = [r.id, ...p.booked].slice(0, BOOKED);
  }
  refreshChallenges(p, now);
  // bodies are no currency: a night brings its rounds, and nothing for the career, the weapon or a challenge that counts kills
  const st = r.mode === 'nw' ? { ...r.stats, kills: 0, headshots: 0, assists: 0, damage: 0, slideKills: 0, weaponKills: {}, weaponXp: {} } : r.stats, won = r.outcome === 'win' || r.outcome === 'podium', training = r.outcome === 'training', cut = r.outcome === 'cut';
  const rewards: Reward[] = [];
  const levelBefore = p.level, xpBefore = p.xp, creditsBefore = p.credits;

  // ---- what the match itself brought
  const by = st.xpBy;
  if (by.combat) rewards.push({ kind: 'xp', item: 'combat', title: 'Combat', detail: [many(st.kills, 'kill'), ...(st.assists ? [many(st.assists, 'assist')] : [])].join(', '), xp: by.combat, weight: 0 });
  if (by.world) rewards.push({ kind: 'xp', item: 'world', title: 'World', detail: 'Machines worked', xp: by.world, weight: 0 });
  if (by.finish) rewards.push({ kind: 'xp', item: 'finish', title: r.mode === 'br' ? 'Survival' : r.mode === 'sv' ? 'Brought out' : r.mode === 'nw' ? 'The watch' : 'Match finished', detail: r.mode === 'sv' ? `Goods worth ${r.worth ?? 0}` : r.mode === 'nw' ? many(r.round ?? 0, 'round') : r.mode === 'br' ? `Place ${r.place ?? 0}` : 'For staying to the end', xp: by.finish, weight: 0 });
  if (by.win) rewards.push({ kind: 'xp', item: 'win', title: r.outcome === 'podium' ? 'Podium bonus' : 'Victory bonus', detail: r.outcome === 'podium' && r.place ? `Place ${r.place}` : '', xp: by.win, weight: 0 });
  const medals = Object.values(st.medals).reduce((a, b) => a + b, 0);
  if (medals) rewards.push({ kind: 'medals', title: many(medals, 'medal'), detail: '', xp: by.medals, weight: 1 });
  // a sum from elsewhere that is not explained by its parts still counts
  const rest = st.xp - (by.combat + (by.world ?? 0) + by.finish + by.win + (medals ? by.medals : 0));
  if (rest) rewards.push({ kind: 'xp', title: 'Other', detail: '', xp: rest, weight: 0 });

  // the fixed part is for staying: a match that was cut short brings it by the minute
  // (Salvage has money of its own: what was brought out counts here with a small part, being away with nothing not at all)
  const own = r.mode === 'sv' ? Math.round(Math.min(400, (r.worth ?? 0) / 8) + st.kills * 12 + st.xp * 0.04) : Math.round((training ? st.kills * 6 : (r.mode === 'nw' ? 30 * Math.min(20, r.round ?? 0) : 150) * (r.mode === 'nw' ? 1 : cut ? Math.min(1, r.duration / 300) : r.mode === 'br' && r.place ? Math.max(0, 1 - (r.place - 1) / 49) : 1) + st.kills * 12 + (won ? 250 : 0)) + st.xp * 0.04);
  if (own) rewards.push({ kind: 'credits', title: 'Match credits', detail: r.mode === 'sv' ? '' : r.outcome === 'podium' ? 'With the bonus for the podium' : won ? 'With the bonus for winning' : '', credits: own, weight: 0 });

  // ---- challenges
  const cs: ChallengeStats = {
    kills: st.kills,
    headshots: st.headshots,
    wins: won && (r.mode !== 'sv' || (r.worth ?? 0) >= 500) ? 1 : 0,
    matches: training || cut ? 0 : 1,
    longshots: st.medals.longshot ?? 0,
    slideKills: st.slideKills,
    medals,
    assists: st.assists,
    captures: st.captures + st.confirms,
    confirms: st.confirms,
    weaponKills: 0,
    paybacks: st.medals.payback ?? 0,
    multikills: (st.medals.double ?? 0) + (st.medals.triple ?? 0) + (st.medals.fury ?? 0) + (st.medals.frenzy ?? 0),
    damage: st.damage,
  };
  const updates: ProgressReport['challengeUpdates'] = [];
  for (const c of p.challenges) {
    if (c.done) continue;
    if (c.kind === 'operation' && c.weapon !== r.operation) continue;
    const inc = c.stat === 'weaponKills' ? st.weaponKills[c.weapon ?? ''] ?? 0 : cs[c.stat];
    if (!inc) continue;
    const before = c.progress;
    c.progress = Math.min(c.target, c.progress + inc);
    if (c.progress >= c.target) {
      c.done = true;
      c.claimed = true;
      rewards.push({ kind: 'challenge', title: c.text, detail: KIND_OF_CHALLENGE[c.kind], xp: c.xp, credits: c.reward, weight: c.kind === 'daily' ? 1 : 2 });
    }
    updates.push({ text: c.text, before, after: c.progress, target: c.target, done: c.done });
  }

  // ---- account level: every point from above, and what the levels bring
  const xp = rewards.reduce((n, x) => n + (x.xp ?? 0), 0);
  p.totalXp += xp;
  const top = climb(p.level, p.xp, xp);
  p.xp = top.xp;
  while (p.level < top.level) {
    p.level++;
    rewards.push({ kind: 'level', title: `Level ${p.level}`, detail: p.level === MAX_LEVEL ? 'The highest level' : '', credits: 200 + p.level * 20, level: p.level, weight: p.level % 10 ? 2 : 3 });
    for (const w of Object.values(ARMS)) if (w.unlockLevel === p.level) rewards.push({ kind: 'weapon', title: `${w.name} ${w.nickname}`, detail: CLASS_NAMES[w.class], weapon: w.id, weight: 3 });
    for (const c of COSMETICS) if (c.unlock?.level === p.level && !p.owned.includes(c.id)) {
      p.owned.push(c.id);
      rewards.push({ kind: 'cosmetic', title: c.name, detail: KIND_OF_COSMETIC[c.kind], item: c.id, weight: c.rarity === 'legendary' ? 3 : 2 });
    }
  }

  // ---- weapon mastery
  const mastery: ProgressReport['mastery'] = [];
  for (const [id, n] of Object.entries(st.weaponKills)) if (ARMS[id]) (p.mastery[id] ??= { level: 1, xp: 0, kills: 0 }).kills += n;
  for (const [wid, gained] of Object.entries(st.weaponXp)) {
    const w = ARMS[wid];
    if (!w || !gained) continue;
    const m = (p.mastery[wid] ??= { level: 1, xp: 0, kills: 0 });
    const lb = m.level, before = m.xp, to = climb(lb, before, gained, masteryXpForLevel, MAX_MASTERY);
    m.xp = to.xp;
    while (m.level < to.level) {
      m.level++;
      for (const a of unlocksAt(wid, m.level)) rewards.push('slot' in a
        ? { kind: 'attachment', title: a.name, detail: a.price && !isAttachmentUnlocked(p, wid, a.id) ? `${w.name}, now for sale` : w.name, weapon: wid, item: a.id, weight: 2 }
        : { kind: 'camo', title: a.name, detail: w.name, weapon: wid, item: a.id, weight: a.rarity === 'legendary' ? 3 : 2 });
    }
    mastery.push({ weapon: wid, gained, before, after: m.xp, levelBefore: lb, levelAfter: m.level });
    rewards.push({ kind: 'mastery', title: `${w.name} mastery`, detail: '', weapon: wid, level: m.level, weight: m.level > lb ? 1 : 0 });
  }

  // ---- standing with the faction
  const f = FACTIONS[r.faction], rep = (p.reputation[r.faction] ??= { level: 1, xp: 0 });
  rep.xp += Math.round(st.xp * 0.6);
  while (rep.xp >= repXpForLevel(rep.level)) {
    rep.xp -= repXpForLevel(rep.level);
    rep.level++;
    rewards.push({ kind: 'rep', title: `Reputation ${rep.level}`, detail: f?.name ?? r.faction, item: r.faction, level: rep.level, weight: 1 });
  }

  const credits = rewards.reduce((n, x) => n + (x.credits ?? 0), 0);
  p.credits += credits;
  for (const [k, v] of Object.entries(st.medals)) p.stats.medals[k] = (p.stats.medals[k] ?? 0) + v;
  p.stats.playTime += r.duration;
  const records: ProgressReport['records'] = [];
  // shooting practice says nothing about a career
  if (!training) {
    p.stats.kills += st.kills;
    p.stats.deaths += st.deaths;
    // a win rate is not to suffer from a flat battery
    if (!cut) p.stats.matches++;
    if (won) p.stats.wins++;
    p.stats.headshots += st.headshots;
    p.stats.assists += st.assists;
    p.stats.bestStreak = Math.max(p.stats.bestStreak, st.bestStreak);
    p.stats.longest = Math.max(p.stats.longest, st.longest);
    const best: Record<RecordKey, number> = { score: st.score, kills: st.kills, streak: st.bestStreak, damage: Math.round(st.damage), headshots: st.headshots, longest: Math.round(st.longest), assists: st.assists, objectives: st.captures + st.confirms };
    for (const key of Object.keys(best) as RecordKey[]) {
      const value = best[key], before = Math.round(p.records[key] ?? 0);
      if (value <= before) continue;
      p.records[key] = value;
      // the first value there is beats nothing
      if (before) records.push({ key, value, before });
    }
    p.history.unshift({ id: r.id, date: now.toISOString(), mode: r.mode, map: r.map, result: won ? 'win' : cut ? 'cut' : r.outcome === 'loss' ? 'loss' : 'draw', kills: st.kills, deaths: st.deaths, xp, assists: st.assists, score: st.score, place: r.place, duration: Math.round(r.duration) });
    p.history = p.history.slice(0, 30);
  }
  rewards.sort((a, b) => REWARD_ORDER.indexOf(a.kind) - REWARD_ORDER.indexOf(b.kind));
  return { outcome: r.outcome, xpGained: xp, creditsGained: credits, creditsBefore, levelBefore, levelAfter: p.level, xpBefore, xpAfter: p.xp, rewards, challengeUpdates: updates, mastery, records };
}

/** What a weapon gets at a level of mastery. */
export function unlocksAt(weapon: string, level: number): (AttachmentDef | Cosmetic)[] {
  const w = ARMS[weapon];
  if (!w) return [];
  return [
    ...Object.values(ATTACHMENTS).filter((a) => a.mastery === level && a.classes.includes(w.class) && w.slots.includes(a.slot)),
    ...COSMETICS.filter((c) => c.kind === 'camo' && c.unlock?.mastery === level),
  ];
}

/** The next level of mastery at which a weapon gets something, and what. */
export function nextUnlock(weapon: string, level: number): { level: number; item: AttachmentDef | Cosmetic } | null {
  for (let l = level + 1; l <= MAX_MASTERY; l++) {
    const item = unlocksAt(weapon, l)[0];
    if (item) return { level: l, item };
  }
  return null;
}

// ---------------------------------------------------------------- what comes next
/** Something within reach. `have` of `need` since the last one of its kind; the rest of the way is `need - have`. */
export interface Goal {
  kind: 'level' | 'weapon' | 'cosmetic' | 'attachment' | 'camo' | 'challenge';
  title: string;
  /** When it comes: "Level 14", "KV-7 mastery 5", "Daily challenge". */
  at: string;
  have: number;
  need: number;
  unit: 'XP' | 'weapon XP' | '';
  weapon?: string;
  item?: string;
}

const span = (from: number, to: number, cost: (level: number) => number): number => {
  let n = 0;
  for (let l = from; l < to; l++) n += cost(l);
  return n;
};

/** The next level, the next thing a level brings, the next thing for `weapon`, and the challenge that is nearly done. */
export function nextGoals(p: Profile, weapon = p.primary): Goal[] {
  const goals: Goal[] = [];
  if (p.level < MAX_LEVEL) {
    goals.push({ kind: 'level', title: `Level ${p.level + 1}`, at: `Level ${p.level}`, have: p.xp, need: xpForLevel(p.level), unit: 'XP' });
    const steps = [
      ...Object.values(ARMS).map((w) => ({ kind: 'weapon' as const, title: `${w.name} ${w.nickname}`, level: w.unlockLevel, weapon: w.id, item: undefined })),
      ...COSMETICS.filter((c) => c.unlock?.level).map((c) => ({ kind: 'cosmetic' as const, title: c.name, level: c.unlock!.level!, weapon: undefined, item: c.id })),
    ].sort((a, b) => a.level - b.level);
    const next = steps.find((x) => x.level > p.level), last = steps.filter((x) => x.level <= p.level).at(-1)?.level ?? 1;
    if (next) goals.push({ kind: next.kind, title: next.title, at: `Level ${next.level}`, have: span(last, p.level, xpForLevel) + p.xp, need: span(last, next.level, xpForLevel), unit: 'XP', weapon: next.weapon, item: next.item });
  }
  const m = p.mastery[weapon], w = ARMS[weapon];
  if (m && w && m.level < MAX_MASTERY) {
    const u = nextUnlock(weapon, m.level);
    let from = m.level;
    while (from > 1 && !unlocksAt(weapon, from).length) from--;
    if (u) goals.push({ kind: 'slot' in u.item ? 'attachment' : 'camo', title: u.item.name, at: `${w.name} mastery ${u.level}`, have: span(from, m.level, masteryXpForLevel) + m.xp, need: span(from, u.level, masteryXpForLevel), unit: 'weapon XP', weapon, item: u.item.id });
  }
  const c = p.challenges.filter((x) => !x.done && x.progress > 0).sort((a, b) => b.progress / b.target - a.progress / a.target)[0];
  if (c) goals.push({ kind: 'challenge', title: c.text, at: KIND_OF_CHALLENGE[c.kind], have: c.progress, need: c.target, unit: '' });
  return goals;
}

export function isAttachmentUnlocked(p: Profile, weapon: string, attachment: string): boolean {
  const a = ATTACHMENTS[attachment];
  if (!a) return false;
  return (p.mastery[weapon]?.level ?? 1) >= a.mastery && (!a.price || p.owned.includes(boughtAs(attachment)));
}
/** How a bought attachment stands in the list of what somebody owns, next to camos, cards and titles. */
const boughtAs = (attachment: string): string => `fit:${attachment}`;

/** Buys an attachment, once for all weapons. Only for a weapon that is used well enough to carry it. */
export function buyAttachment(p: Profile, weapon: string, attachment: string): { ok: boolean; reason?: string } {
  const a = ATTACHMENTS[attachment], w = ARMS[weapon];
  if (!a || !w || !a.classes.includes(w.class)) return { ok: false, reason: 'Unknown item' };
  if (!a.price) return { ok: false, reason: 'Not for sale – earn it in game' };
  if (p.owned.includes(boughtAs(attachment))) return { ok: false, reason: 'Already owned' };
  if ((p.mastery[weapon]?.level ?? 1) < a.mastery) return { ok: false, reason: `Needs ${w.name} mastery ${a.mastery}` };
  if (p.credits < a.price) return { ok: false, reason: 'Not enough credits' };
  p.credits -= a.price;
  p.owned.push(boughtAs(attachment));
  return { ok: true };
}

export function isWeaponUnlocked(p: Profile, weapon: string): boolean {
  return p.level >= (ARMS[weapon]?.unlockLevel ?? 1);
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
