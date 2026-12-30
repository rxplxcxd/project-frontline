/**
 * Salvage between raids (documentation/EXTRACTION_MODE_BIBLE.md, G and H): what one has on, what lies in the store, the harbour office that
 * buys and sells, one task at a time. Kept on this device only and called practice for that reason: nothing of it is checked by a server, and
 * nothing of it (money, things) ever touches the profile. Pure functions over plain data, so that every step can be tried without a game.
 *
 * What one has on leaves the stash the moment the boat casts off (`depart`), and comes back only through `homecoming` with the number of that raid.
 * Whoever closes the page in between has lost it, exactly as if they had been shot.
 */
import { rng } from './math.js';
import { GOODS, GOOD_IDS, goodOf, worthOf, type GoodId } from './goods.js';
import { CALIBRES, CALIBRE_IDS, PACKS, partRarity, ROOM, VESTS, calibreOf, PART_ROOM, fits, type Calibre, type Level } from './loot.js';
import { FREE, type Kit } from './raid.js';
import { ATTACHMENTS, WEAPONS, type Loadout } from './weapons.js';
import type { GearId } from './gear.js';
import type { MapDef } from './maps/types.js';

type Free = Exclude<GearId, 'ammo'>;
export type Gun = Kit['guns'][number];

export interface Store {
  guns: Gun[];
  ammo: Record<Calibre, number>;
  vests: [number, number, number];
  packs: [number, number, number];
  gear: Partial<Record<Free, number>>;
  parts: string[];
  goods: GoodId[];
}
export type TaskKind = 'bring' | 'worth' | 'safe' | 'place' | 'quiet';
export interface Task {
  kind: TaskKind;
  /** How many, or how much. */
  n: number;
  /** Which thing, which place. */
  what?: string;
  pay: number;
}
export interface RaidLog {
  id: string;
  out: boolean;
  /** Worth of the goods brought, and of what was lost. */
  worth: number;
  lost: number;
  task: number;
}
export interface Stash {
  v: 1;
  money: number;
  on: Kit;
  parts: string[];
  store: Store;
  /** The raid that is under way: everything `on` went with it. */
  raid: { id: string; risk: number } | null;
  offers: Task[];
  /** Which of them has been taken. */
  task: number;
  log: RaidLog[];
  raids: number;
  out: number;
  /** Lost so many times in a row. */
  streak: number;
}

/** What the office takes for a thing, and gives for it (`BACK` of it). Things carried out of a raid as goods bring their full value. */
export const BACK = 0.4;
const GUN: Record<string, number> = { p9: 0, vx9: 480, m12: 420, kv7: 720, sr3: 900, lr50: 1600 };
const PART = [80, 180, 420, 900] as const;
const GEAR: Record<Free, number> = { bandage: 20, drink: 40, pills: 40, firstaid: 90, medkit: 220, plate: 90, frag: 110, smoke: 70, flash: 80 };
const AMMO: Record<Calibre, number> = { light: 40, medium: 60, heavy: 120, shell: 60 };
const VEST = [0, 150, 450, 1100] as const, PACK = [0, 120, 380, 900] as const;
export const STORE_MOST = 60;

export type Ware = { k: 'gun'; id: string } | { k: 'ammo'; cal: Calibre } | { k: 'gear'; id: Free } | { k: 'vest' | 'pack'; lv: Level } | { k: 'part'; id: string };
export function priceOf(w: Ware): number {
  switch (w.k) {
    case 'gun': return GUN[w.id] ?? 0;
    case 'ammo': return AMMO[w.cal];
    case 'gear': return GEAR[w.id];
    case 'vest': return VEST[w.lv];
    case 'pack': return PACK[w.lv];
    case 'part': return PART[partRarity(w.id)];
  }
}
const gunWorth = (g: Gun): number => (GUN[g.id] ?? 0) + Object.values(g.fit).reduce((n, id) => n + PART[partRarity(id!)], 0);

/** What the office has: weapons bare; what goes on them lies on the island. */
export const WARES: readonly Ware[] = [
  { k: 'gun', id: 'vx9' }, { k: 'gun', id: 'm12' }, { k: 'gun', id: 'kv7' }, { k: 'gun', id: 'sr3' }, { k: 'gun', id: 'lr50' },
  ...CALIBRE_IDS.map((cal) => ({ k: 'ammo' as const, cal })),
  ...(['bandage', 'firstaid', 'medkit', 'plate', 'drink', 'pills', 'frag', 'smoke', 'flash'] as const).map((id) => ({ k: 'gear' as const, id })),
  { k: 'vest', lv: 1 }, { k: 'vest', lv: 2 }, { k: 'pack', lv: 1 }, { k: 'pack', lv: 2 },
];

export const bareKit = (): Kit => ({ guns: [], ammo: { light: 0, medium: 0, heavy: 0, shell: 0 }, vest: 0, pack: 0, armor: 0, gear: {} });
const count = <K extends string>(o: Partial<Record<K, number>>): number => Object.values<number | undefined>(o).reduce<number>((a, b) => a + (b ?? 0), 0);

/** What one can lose: the one number that is said before the start. */
export function riskOf(s: Pick<Stash, 'on' | 'parts'>): number {
  const k = s.on;
  return Math.round(k.guns.reduce((n, g) => n + gunWorth(g), 0) + CALIBRE_IDS.reduce((n, c) => n + (k.ammo[c] / CALIBRES[c].stack) * AMMO[c], 0) + VEST[k.vest] + PACK[k.pack]
    + (Object.keys(k.gear) as Free[]).reduce((n, id) => n + GEAR[id] * (k.gear[id] ?? 0), 0) + s.parts.reduce((n, id) => n + PART[partRarity(id)], 0));
}

export function newStash(map: Pick<MapDef, 'pois'> | null, seed = 1): Stash {
  const s: Stash = {
    v: 1, money: 600, on: bareKit(), parts: [], store: { guns: [{ id: 'vx9', fit: {}, mag: 0 }], ammo: { light: 120, medium: 0, heavy: 0, shell: 0 }, vests: [1, 0, 0], packs: [1, 0, 0], gear: { bandage: 4, firstaid: 1 }, parts: [], goods: [] },
    raid: null, offers: [], task: 0, log: [], raids: 0, out: 0, streak: 0,
  };
  s.offers = tasksFor(s, map, seed);
  return s;
}

/** Three tasks of different kinds: one asks for a thing, one for a place, one for how. */
export function tasksFor(s: Pick<Stash, 'raids' | 'out'>, map: Pick<MapDef, 'pois'> | null, seed: number): Task[] {
  const r = rng((seed ^ 0x7a5c) + s.raids * 7919), lv = Math.min(3, Math.floor(s.out / 3)), pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const thing = pick(GOOD_IDS.filter((id) => GOODS[id].rarity <= (lv > 1 ? 2 : lv > 0 ? 1 : 0))), n = GOODS[thing].rarity > 1 ? 1 : 2, worth = [800, 1400, 2200, 3200][lv]!;
  const towns = (map?.pois ?? []).filter((p) => p.tier > 1);
  return [
    { kind: 'bring', what: thing, n, pay: Math.round((goodOf(thing).value * n * 0.8 + 250) / 10) * 10 },
    r() < 0.5 && towns.length ? { kind: 'place', what: pick(towns).name, n: 1, pay: 350 + lv * 100 } : { kind: 'safe', n: 1, pay: 450 + lv * 120 },
    r() < 0.5 ? { kind: 'worth', n: worth, pay: Math.round(worth * 0.35) } : { kind: 'quiet', n: 400 + lv * 200, pay: 400 + lv * 120 },
  ];
}
export function taskText(t: Task): { name: string; line: string } {
  switch (t.kind) {
    case 'bring': return { name: `Bring ${goodOf(t.what!).name.toLowerCase()}`, line: `${t.n > 1 ? `${t.n} of them` : 'One is enough'}, out of the same raid` };
    case 'worth': return { name: 'A full bag', line: `Bring out goods worth ${t.n}` };
    case 'safe': return { name: 'Open a safe', line: 'Work at it for eight seconds, and get away. Guards hear it' };
    case 'place': return { name: 'Have a look', line: `Go to ${t.what!.toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase())} and come back alive` };
    case 'quiet': return { name: 'Nobody was here', line: `Bring out goods worth ${t.n} without a loud shot` };
  }
}
/** What a raid was, as far as tasks ask. */
export interface Did { safes: number; places: readonly string[]; loud: number }
export function taskDone(t: Task, goods: readonly string[], did: Did): boolean {
  switch (t.kind) {
    case 'bring': return goods.filter((g) => g === t.what).length >= t.n;
    case 'worth': return worthOf(goods) >= t.n;
    case 'safe': return did.safes >= t.n;
    case 'place': return did.places.includes(t.what!);
    case 'quiet': return did.loud === 0 && worthOf(goods) >= t.n;
  }
}

// ------------------------------------------------------------------ on and off
/** Of a ware in the store: how many. */
export function stock(s: Stash, w: Ware): number {
  const o = s.store;
  return w.k === 'gun' ? o.guns.filter((g) => g.id === w.id).length : w.k === 'ammo' ? o.ammo[w.cal] : w.k === 'gear' ? o.gear[w.id] ?? 0 : w.k === 'part' ? o.parts.filter((p) => p === w.id).length : (w.k === 'vest' ? o.vests : o.packs)[w.lv - 1]!;
}
const room = (k: Kit): number => PACKS[k.pack].room;
export const ammoRoom = (k: Kit, c: Calibre): number => Math.floor(CALIBRES[c].cap * room(k));
export const gearRoom = (k: Kit, id: Free): number => (id === 'plate' ? ROOM.plate : Math.floor(ROOM[id] * room(k)));

/** Puts one thing on (a stack of rounds, a weapon by its place in the store). */
export function wear(s: Stash, w: Ware, at = 0): boolean {
  const { on, store } = s;
  switch (w.k) {
    case 'gun': {
      const g = store.guns[at];
      if (!g) return false;
      store.guns.splice(at, 1);
      if (on.guns.length > 1) store.guns.push(on.guns.pop()!);
      on.guns.push(g);
      return true;
    }
    case 'ammo': {
      const n = Math.min(CALIBRES[w.cal].stack, store.ammo[w.cal], ammoRoom(on, w.cal) - on.ammo[w.cal]);
      if (n <= 0) return false;
      (store.ammo[w.cal] -= n), (on.ammo[w.cal] += n);
      return true;
    }
    case 'gear':
      if ((store.gear[w.id] ?? 0) < 1 || (on.gear[w.id] ?? 0) >= gearRoom(on, w.id)) return false;
      (store.gear[w.id]! -= 1), (on.gear[w.id] = (on.gear[w.id] ?? 0) + 1);
      return true;
    case 'part': {
      const i = store.parts.indexOf(w.id);
      if (i < 0) return false;
      const g = on.guns.find((x) => fits(ATTACHMENTS[w.id]!, WEAPONS[x.id]!) && !x.fit[ATTACHMENTS[w.id]!.slot]) ?? on.guns.find((x) => fits(ATTACHMENTS[w.id]!, WEAPONS[x.id]!));
      if (!g) return false;
      store.parts.splice(i, 1);
      const slot = ATTACHMENTS[w.id]!.slot, old = g.fit[slot];
      if (old) store.parts.push(old);
      (g.fit as Loadout)[slot] = w.id;
      return true;
    }
    default: {
      const a = w.k === 'vest' ? store.vests : store.packs;
      if (a[w.lv - 1]! < 1) return false;
      doff(s, { k: w.k, lv: w.lv });
      a[w.lv - 1]!--;
      if (w.k === 'vest') (on.vest = w.lv), (on.armor = VESTS[w.lv].armor);
      else (on.pack = w.lv), trim(s);
      return true;
    }
  }
}
/** Takes one thing off again. */
export function doff(s: Stash, w: Ware, at = 0): boolean {
  const { on, store } = s;
  switch (w.k) {
    case 'gun': {
      const g = on.guns.splice(at, 1)[0];
      if (g) store.guns.push(g);
      return !!g;
    }
    case 'ammo': {
      const n = Math.min(CALIBRES[w.cal].stack, on.ammo[w.cal]);
      (on.ammo[w.cal] -= n), (store.ammo[w.cal] += n);
      return n > 0;
    }
    case 'gear':
      if ((on.gear[w.id] ?? 0) < 1) return false;
      (on.gear[w.id]! -= 1), (store.gear[w.id] = (store.gear[w.id] ?? 0) + 1);
      return true;
    case 'part': {
      const g = on.guns[at], slot = ATTACHMENTS[w.id]!.slot;
      if (g?.fit[slot] !== w.id) return false;
      delete (g.fit as Loadout)[slot];
      store.parts.push(w.id);
      return true;
    }
    default: {
      const lv = w.k === 'vest' ? on.vest : on.pack;
      if (!lv) return false;
      (w.k === 'vest' ? store.vests : store.packs)[lv - 1]!++;
      if (w.k === 'vest') (on.vest = 0), (on.armor = 0);
      else (on.pack = 0), trim(s);
      return true;
    }
  }
}
/** With a smaller pack less goes in: the rest stays here. */
function trim(s: Stash): void {
  const { on, store } = s;
  for (const c of CALIBRE_IDS) {
    const over = on.ammo[c] - ammoRoom(on, c);
    if (over > 0) (on.ammo[c] -= over), (store.ammo[c] += over);
  }
  for (const id of Object.keys(on.gear) as Free[]) {
    const over = (on.gear[id] ?? 0) - gearRoom(on, id);
    if (over > 0) (on.gear[id]! -= over), (store.gear[id] = (store.gear[id] ?? 0) + over);
  }
  const most = Math.floor(PART_ROOM * room(on));
  if (s.parts.length > most) store.parts.push(...s.parts.splice(most));
}
/** Dresses for a raid by itself: the best vest and pack, two weapons and what they need, medicine. */
export function outfit(s: Stash): void {
  for (let lv = 3; lv > s.on.pack; lv--) if (wear(s, { k: 'pack', lv: lv as Level })) break;
  for (let lv = 3; lv > s.on.vest; lv--) if (wear(s, { k: 'vest', lv: lv as Level })) break;
  const best = () => s.store.guns.map((g, i) => ({ i, v: gunWorth(g) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)[0];
  while (s.on.guns.length < 2) {
    const b = best();
    if (!b || !wear(s, { k: 'gun', id: '' }, b.i)) break;
  }
  for (const c of new Set(s.on.guns.map((g) => calibreOf(WEAPONS[g.id]!)))) for (let i = 0; i < 3 && s.on.ammo[c] < CALIBRES[c].stack * 3; i++) wear(s, { k: 'ammo', cal: c });
  for (const [id, n] of [['bandage', 3], ['firstaid', 1], ['medkit', 1], ['plate', 2], ['frag', 1]] as [Free, number][]) while ((s.on.gear[id] ?? 0) < n && wear(s, { k: 'gear', id }));
}

// ------------------------------------------------------------------ the office
export function buy(s: Stash, w: Ware): boolean {
  const p = priceOf(w), o = s.store;
  if (!WARES.some((x) => JSON.stringify(x) === JSON.stringify(w)) || s.money < p || (w.k === 'gun' && o.guns.length >= STORE_MOST)) return false;
  s.money -= p;
  if (w.k === 'gun') o.guns.push({ id: w.id, fit: {}, mag: 0 });
  else if (w.k === 'ammo') o.ammo[w.cal] += CALIBRES[w.cal].stack;
  else if (w.k === 'gear') o.gear[w.id] = (o.gear[w.id] ?? 0) + 1;
  else if (w.k === 'vest' || w.k === 'pack') (w.k === 'vest' ? o.vests : o.packs)[w.lv - 1]!++;
  return true;
}
/** What it brings; 0 when there is nothing of it in the store. */
export function sell(s: Stash, w: Ware | { k: 'good'; id: GoodId }, at = 0): number {
  const o = s.store;
  let got = 0;
  if (w.k === 'good') {
    const i = o.goods.indexOf(w.id);
    if (i < 0) return 0;
    o.goods.splice(i, 1);
    got = goodOf(w.id).value;
  } else if (w.k === 'gun') {
    const g = o.guns.splice(at, 1)[0];
    if (!g) return 0;
    got = Math.floor(gunWorth(g) * BACK);
  } else {
    const n = stock(s, w), whole = w.k === 'ammo' ? CALIBRES[w.cal].stack : 1;
    if (n < whole) return 0;
    if (w.k === 'ammo') o.ammo[w.cal] -= whole;
    else if (w.k === 'gear') o.gear[w.id]! -= 1;
    else if (w.k === 'part') o.parts.splice(o.parts.indexOf(w.id), 1);
    else (w.k === 'vest' ? o.vests : o.packs)[w.lv - 1]!--;
    got = Math.floor(priceOf(w) * BACK);
  }
  s.money += got;
  return got;
}
export function sellGoods(s: Stash): number {
  let n = 0;
  for (const id of [...s.store.goods]) n += sell(s, { k: 'good', id });
  return n;
}

// ------------------------------------------------------------------ out and back
/** The boat casts off: what one has on is gone from here. Returns what one lands with; whoever has no weapon gets the harbour's. */
export function depart(s: Stash, id: string): Kit {
  if (s.raid) lose(s);
  const k = s.on;
  s.raid = { id, risk: riskOf(s) };
  const kit: Kit = { ...k, guns: k.guns.map((g) => load(g, k)), ammo: { ...k.ammo }, gear: { ...k.gear } };
  if (!kit.guns.length) {
    // (who has lost three times in a row gets a better one)
    const more = s.streak >= 3;
    kit.guns = more ? [{ id: 'vx9', fit: {}, mag: 30 }] : FREE.guns.map((g) => ({ ...g, fit: {} }));
    for (const c of CALIBRE_IDS) kit.ammo[c] = Math.max(kit.ammo[c], more && c === 'light' ? 90 : FREE.ammo[c]);
    kit.gear.bandage = Math.max(kit.gear.bandage ?? 0, FREE.gear.bandage!);
  }
  s.on = bareKit();
  s.parts = [];
  return kit;
}
/** Goes with a full magazine if there are rounds for it. */
function load(g: Gun, k: Kit): Gun {
  const def = WEAPONS[g.id]!, c = calibreOf(def), n = Math.min(Math.max(0, def.magSize - g.mag), k.ammo[c]);
  k.ammo[c] -= n;
  return { id: g.id, fit: { ...g.fit }, mag: g.mag + n };
}
export interface Settled extends RaidLog { money: number; goods: GoodId[] }
/** The reckoning, once for each raid. `back` is what came home, null when nothing did. */
export function homecoming(s: Stash, id: string, back: { kit: Kit; goods: readonly string[]; parts: readonly string[]; did: Did } | null, map: Pick<MapDef, 'pois'> | null, seed: number): Settled | null {
  if (s.raid?.id !== id) return null;
  if (!back) {
    const l = lose(s);
    s.offers = tasksFor(s, map, seed);
    return { ...l, money: 0, goods: [] };
  }
  const t = s.offers[s.task], done = t && taskDone(t, back.goods, back.did) ? t.pay : 0;
  const { ammo, ...rest } = back.kit;
  s.on = { ...rest, guns: rest.guns.map((g) => ({ id: g.id, fit: { ...g.fit }, mag: g.mag })), ammo: { ...ammo }, gear: { ...rest.gear } };
  s.parts = [];
  s.store.parts.push(...back.parts);
  s.store.goods.push(...(back.goods as GoodId[]));
  s.money += done;
  const l: RaidLog = { id, out: true, worth: worthOf(back.goods), lost: 0, task: done };
  s.raid = null;
  s.raids++;
  s.out++;
  s.streak = 0;
  s.log = [l, ...s.log].slice(0, 10);
  s.offers = tasksFor(s, map, seed);
  s.task = 0;
  return { ...l, money: done, goods: [...(back.goods as GoodId[])] };
}
function lose(s: Stash): RaidLog {
  const l: RaidLog = { id: s.raid!.id, out: false, worth: 0, lost: s.raid!.risk, task: 0 };
  s.raid = null;
  s.raids++;
  s.streak++;
  s.log = [l, ...s.log].slice(0, 10);
  return l;
}
/** A raid that was under way when the page went: lost. Says what it cost, or null. */
export const abandoned = (s: Stash): RaidLog | null => (s.raid ? lose(s) : null);

/** What was read from the device, or null if it is none: numbers whole and not negative, only things there are. */
export function readStash(x: unknown): Stash | null {
  const s = x as Stash | null;
  if (!s || typeof s !== 'object' || s.v !== 1 || !s.on || !s.store || !Array.isArray(s.offers)) return null;
  try {
    const n = (v: unknown): number => (Number.isFinite(v) ? Math.max(0, Math.floor(v as number)) : 0), level = (v: unknown): 0 | Level => Math.min(3, n(v)) as 0 | Level;
    const guns = (a: Gun[]): Gun[] => a.filter((g) => WEAPONS[g.id]).map((g) => ({ id: g.id, mag: Math.min(n(g.mag), WEAPONS[g.id]!.magSize * 2), fit: Object.fromEntries(Object.entries(g.fit ?? {}).filter(([k, id]) => ATTACHMENTS[id as string]?.slot === k)) as Loadout }));
    const rounds = (a: Record<string, unknown>) => Object.fromEntries(CALIBRE_IDS.map((c) => [c, n(a[c])])) as Record<Calibre, number>;
    const gear = (a: Record<string, unknown>) => Object.fromEntries(Object.keys(ROOM).filter((k) => n(a[k]) > 0).map((k) => [k, n(a[k])])) as Store['gear'];
    const three = (a: unknown[]) => [0, 1, 2].map((i) => n(a[i])) as [number, number, number], parts = (a: string[]) => a.filter((id) => ATTACHMENTS[id]);
    const vest = level(s.on.vest);
    return {
      v: 1, money: n(s.money), raids: n(s.raids), out: n(s.out), streak: n(s.streak), task: Math.min(2, n(s.task)), parts: parts(s.parts ?? []),
      on: { guns: guns(s.on.guns).slice(0, 2), ammo: rounds(s.on.ammo), vest, pack: level(s.on.pack), armor: Math.min(VESTS[vest].armor, n(s.on.armor)), gear: gear(s.on.gear) },
      store: { guns: guns(s.store.guns), ammo: rounds(s.store.ammo), vests: three(s.store.vests), packs: three(s.store.packs), gear: gear(s.store.gear), parts: parts(s.store.parts), goods: s.store.goods.filter((g) => GOODS[g]) },
      raid: s.raid && typeof s.raid.id === 'string' ? { id: s.raid.id, risk: n(s.raid.risk) } : null,
      offers: s.offers.filter((t) => (t.kind === 'bring' ? GOODS[t.what as GoodId] : ['worth', 'safe', 'place', 'quiet'].includes(t.kind))).map((t) => ({ kind: t.kind, n: n(t.n), pay: n(t.pay), ...(t.what ? { what: String(t.what) } : {}) })),
      log: (s.log ?? []).slice(0, 10),
    };
  } catch {
    return null;
  }
}
export const kitCount = (k: Kit): number => k.guns.length + count(k.ammo) + count(k.gear) + k.vest + k.pack;
