/**
 * What lies about in Battle Royale: which things there are, how rare each is, where which of them lies, and what one can carry of it.
 * Tables only; the rules that use them are in royale.ts. A place has what belongs there: a barracks weapons and plates, a village medicine
 * and a shotgun over the door, a warehouse packs and rounds.
 */
import { GOODS, type GoodId } from './goods.js';
import type { GearId } from './gear.js';
import type { Vec3 } from './math.js';
import type { Poi } from './maps/types.js';
import { ATTACHMENTS, WEAPONS, type AttachmentDef, type AttachmentSlot, type Loadout, type WeaponClass, type WeaponDef } from './weapons.js';

export type Calibre = 'light' | 'medium' | 'heavy' | 'shell';
export const CALIBRES: Record<Calibre, { name: string; short: string; stack: number; cap: number }> = {
  light: { name: '9 mm rounds', short: '9 MM', stack: 30, cap: 120 },
  medium: { name: '5.56 mm rounds', short: '5.56', stack: 30, cap: 120 },
  heavy: { name: '7.62 mm rounds', short: '7.62', stack: 10, cap: 40 },
  shell: { name: '12 gauge shells', short: '12 GA', stack: 8, cap: 32 },
};
export const CALIBRE_IDS = Object.keys(CALIBRES) as Calibre[];
const OF_CLASS: Record<WeaponClass, Calibre> = { BLADE: 'light', PISTOL: 'light', SMG: 'light', AR: 'medium', LMG: 'medium', DMR: 'heavy', SNIPER: 'heavy', SHOTGUN: 'shell' };
export const calibreOf = (w: Pick<WeaponDef, 'class'>): Calibre => OF_CLASS[w.class];

/** 0 common, 1 uncommon, 2 rare, 3 epic. */
export type Rarity = 0 | 1 | 2 | 3;
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic'] as const;

/** Plate carriers: how much armour the plates in them add up to, and packs: how many times as much one can carry. */
export const VESTS = [
  { name: 'No carrier', armor: 25 },
  { name: 'Light carrier', armor: 50 },
  { name: 'Field carrier', armor: 75 },
  { name: 'Assault carrier', armor: 100 },
] as const;
export const PACKS = [
  { name: 'Pockets', room: 1 },
  { name: 'Day pack', room: 1.5 },
  { name: 'Field pack', room: 2 },
  { name: 'Expedition pack', room: 3 },
] as const;

export type Level = 1 | 2 | 3;
export type LootWhat =
  | { k: 'gun'; id: string; fit: Loadout; mag: number }
  | { k: 'ammo'; cal: Calibre }
  | { k: 'gear'; id: Exclude<GearId, 'ammo'> }
  | { k: 'part'; id: string }
  | { k: 'vest'; lv: Level; armor?: number }
  | { k: 'pack'; lv: Level }
  | { k: 'good'; id: GoodId };

export interface LootItem {
  id: number;
  pos: Vec3;
  /** How it lies there. */
  yaw: number;
  what: LootWhat;
  n: number;
  rarity: Rarity;
  /** Somebody laid it down: it was not always there. */
  fresh?: boolean;
  /** Who laid it down on purpose: it does not go back into their bag in passing. */
  by?: string;
}

/** How many of a thing go into the pockets of somebody without a pack. */
export const ROOM: Record<Exclude<GearId, 'ammo'>, number> = { frag: 2, smoke: 2, flash: 2, bandage: 5, firstaid: 2, medkit: 1, drink: 3, pills: 2, plate: 3 };
export const PART_ROOM = 6;

const GEAR_RARITY: Record<Exclude<GearId, 'ammo'>, Rarity> = { bandage: 0, drink: 0, smoke: 0, flash: 0, pills: 1, plate: 1, frag: 1, firstaid: 1, medkit: 2 };
/** Parts nobody has to have earned here: rare is what gives the most. */
const PART_RARITY: Record<string, Rarity> = {
  reddot: 0, holo: 0, closed: 0, vgrip: 0, flashhider: 0, shortbarrel: 0, skiff2x: 1, ranger3x: 1, latch3x: 1, comp: 1, agrip: 1, longbarrel: 1, fastmag: 1, laser: 1, tideline: 2, bastion4x: 2, ridge4x: 2, meridian: 2, extmag: 2, suppressor: 2, horizon: 2,
  pilot: 3, longwatch: 3, owl: 3, ember: 3,
};
const GUN_RARITY: Record<string, Rarity> = { p9: 0, vx9: 0, m12: 0, kv7: 1, sr3: 1, lr50: 2 };

export const fits = (part: AttachmentDef, w: Pick<WeaponDef, 'class' | 'slots'>): boolean => part.classes.includes(w.class) && w.slots.includes(part.slot);
export const partRarity = (id: string): Rarity => PART_RARITY[id] ?? 1;
/** Of two parts for the same place the one a player would rather have. */
export const better = (a: string, b: string | undefined): boolean => !b || partRarity(a) > partRarity(b);

/** The word for it in the prompt, in the feed and in the bag. */
export function lootName(i: Pick<LootItem, 'what'>, gearName: (id: GearId) => string): string {
  const w = i.what;
  switch (w.k) {
    case 'gun': return WEAPONS[w.id]!.name;
    case 'ammo': return CALIBRES[w.cal].name;
    case 'gear': return gearName(w.id);
    case 'part': return ATTACHMENTS[w.id]!.name;
    case 'vest': return VESTS[w.lv].name;
    case 'pack': return PACKS[w.lv].name;
    case 'good': return GOODS[w.id].name;
  }
}

export function rarityOf(w: LootWhat): Rarity {
  switch (w.k) {
    case 'gun': return Math.min(3, Math.max(GUN_RARITY[w.id] ?? 1, Object.keys(w.fit).length >= 3 ? 3 : Object.keys(w.fit).length >= 2 ? 2 : 0)) as Rarity;
    case 'ammo': return 0;
    case 'gear': return GEAR_RARITY[w.id];
    case 'part': return partRarity(w.id);
    case 'vest':
    case 'pack': return w.lv as Rarity;
    case 'good': return GOODS[w.id].rarity;
  }
}

type Sort = 'gun' | 'ammo' | 'med' | 'nade' | 'plate' | 'part' | 'vest' | 'pack';
type Table = Record<Sort, number>;
const EVEN: Table = { gun: 24, ammo: 20, med: 20, nade: 8, plate: 9, part: 10, vest: 5, pack: 4 };
/** What a kind of place has more or less of than the average (left out: as much). */
const PLACES: Partial<Record<Poi['kind'], Partial<Table>>> = {
  military: { gun: 32, ammo: 24, med: 9, nade: 12, plate: 14, part: 16, vest: 9 },
  city: { med: 24, part: 11 },
  port: { gun: 26, ammo: 24, pack: 7, med: 14 },
  airfield: { gun: 26, part: 15, pack: 7, med: 14 },
  industrial: { ammo: 26, nade: 12, pack: 7, med: 14 },
  village: { med: 30, gun: 22, part: 5, vest: 3 },
  farm: { med: 24, ammo: 24, part: 4 },
  resort: { med: 36, gun: 20, nade: 5 },
  forest: { med: 24, gun: 28, ammo: 24, part: 6 },
};
/** Which guns lie where: a shotgun over the door of a farm, a rifle for long distances where one sees far. */
const GUNS: Partial<Record<Poi['kind'] | 'any', Record<string, number>>> = {
  any: { p9: 14, vx9: 26, m12: 18, kv7: 26, sr3: 12, lr50: 4 },
  military: { p9: 4, vx9: 18, m12: 10, kv7: 38, sr3: 20, lr50: 10 },
  village: { p9: 22, vx9: 24, m12: 28, kv7: 16, sr3: 9, lr50: 1 },
  farm: { p9: 16, vx9: 16, m12: 38, kv7: 14, sr3: 14, lr50: 2 },
  forest: { p9: 12, vx9: 12, m12: 24, kv7: 18, sr3: 24, lr50: 10 },
  landmark: { p9: 10, vx9: 16, m12: 10, kv7: 26, sr3: 24, lr50: 14 },
};
/** How good what lies there is: the share of every step, for a place of tier 1, 2, 3 and for a crate from the air. */
const QUALITY: readonly (readonly [number, number, number, number])[] = [[70, 25, 5, 0], [70, 25, 5, 0], [48, 35, 14, 3], [30, 38, 24, 8], [0, 10, 50, 40]];
/** How many things lie at a spot of tier 1, 2, 3. */
const COUNT: readonly (readonly number[])[] = [[], [0.2, 0.42, 0.28, 0.1], [0.1, 0.36, 0.36, 0.18], [0.04, 0.3, 0.4, 0.26]];

export function pick<T extends string>(t: Record<T, number>, r: number): T {
  let sum = 0;
  for (const k in t) sum += t[k];
  let x = r * sum;
  for (const k in t) if ((x -= t[k]) < 0) return k;
  return Object.keys(t)[0] as T;
}

const steps = (tier: number, rnd: () => number): Rarity => {
  const q = QUALITY[tier]!;
  let x = rnd() * 100;
  for (let i = 0; i < 4; i++) if ((x -= q[i]!) < 0) return i as Rarity;
  return 0;
};

/** One gun with as many parts on it as its step asks for. */
export function rollGun(id: string, step: Rarity, rnd: () => number): Extract<LootWhat, { k: 'gun' }> {
  const w = WEAPONS[id]!, fit: Loadout = {};
  const slots = [...w.slots].sort(() => rnd() - 0.5);
  for (let i = 0; i < step && i < slots.length; i++) {
    const slot = slots[i]! as AttachmentSlot, can = Object.values(ATTACHMENTS).filter((a) => a.slot === slot && fits(a, w) && partRarity(a.id) <= Math.max(1, step));
    if (can.length) fit[slot] = can[Math.floor(rnd() * can.length)]!.id;
  }
  // (a rifle for a mile is nothing without a glass)
  if (id === 'lr50' && !fit.optic) fit.optic = undefined;
  if (fit.optic === undefined) delete fit.optic;
  return { k: 'gun', id, fit, mag: w.magSize };
}

const one = <T>(l: readonly T[], rnd: () => number): T => l[Math.floor(rnd() * l.length)]!;

/** What a spot has: guns come with rounds for them. `tier` 4 is a crate from the air. */
export function rollSpot(kind: Poi['kind'] | null, tier: 1 | 2 | 3 | 4, rnd: () => number, least = 0): { what: LootWhat; n: number }[] {
  const out: { what: LootWhat; n: number }[] = [], table = { ...EVEN, ...(kind ? PLACES[kind] : {}) }, share = COUNT[Math.min(3, tier)]!;
  let n = 0, x = rnd();
  while (n < share.length - 1 && (x -= share[n]!) >= 0) n++;
  n = Math.max(n, least);
  for (let i = 0; i < n; i++) {
    const step = steps(tier, rnd), sort = pick(table, rnd());
    if (sort === 'gun') {
      const id = tier === 4 ? pick({ kv7: 40, sr3: 34, lr50: 26 }, rnd()) : pick((kind && GUNS[kind]) || GUNS.any!, rnd()), g = rollGun(id, step, rnd), cal = calibreOf(WEAPONS[id]!);
      out.push({ what: g, n: 1 }, { what: { k: 'ammo', cal }, n: CALIBRES[cal].stack * (rnd() < 0.45 ? 2 : 1) });
    } else if (sort === 'ammo') {
      const cal = pick({ light: 34, medium: 34, heavy: 16, shell: 16 }, rnd());
      out.push({ what: { k: 'ammo', cal }, n: CALIBRES[cal].stack * (1 + Math.floor(rnd() * 2)) });
    } else if (sort === 'med') out.push(med(pick<'bandage' | 'firstaid' | 'medkit' | 'drink' | 'pills'>(step >= 2 ? { bandage: 0, firstaid: 40, medkit: 40, drink: 0, pills: 20 } : { bandage: 46, firstaid: 16, medkit: 0, drink: 24, pills: 14 }, rnd()), rnd));
    else if (sort === 'nade') out.push({ what: { k: 'gear', id: pick({ frag: 40, smoke: 34, flash: 26 }, rnd()) }, n: 1 });
    else if (sort === 'plate') out.push({ what: { k: 'gear', id: 'plate' }, n: 1 + Math.floor(rnd() * 2) });
    else if (sort === 'part') {
      const all = Object.keys(PART_RARITY).filter((id) => PART_RARITY[id] === step && id in ATTACHMENTS);
      out.push({ what: { k: 'part', id: one(all, rnd) }, n: 1 });
    } else out.push({ what: { k: sort, lv: Math.max(1, step) as Level }, n: 1 });
  }
  return out;
}

const med = (id: 'bandage' | 'firstaid' | 'medkit' | 'drink' | 'pills', rnd: () => number): { what: LootWhat; n: number } => ({ what: { k: 'gear', id }, n: id === 'bandage' ? 2 + Math.floor(rnd() * 2) : 1 });
