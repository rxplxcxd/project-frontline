/**
 * What is worth carrying off the island (documentation/EXTRACTION_MODE_BIBLE.md, C): things of the places they lie in. Money of this mode is
 * its own; it never touches the credits of the profile.
 */
import type { Poi } from './maps/types.js';
import type { Rarity } from './loot.js';

export interface Good {
  name: string;
  /** What the harbour office pays. */
  value: number;
  kg: number;
  /** Places in the bag. */
  size: number;
  rarity: Rarity;
  /** Where it lies more often than elsewhere. */
  at: readonly Poi['kind'][];
}

export const GOODS = {
  multimeter: { name: 'Test meter', value: 60, kg: 0.5, size: 1, rarity: 0, at: ['industrial', 'quarry', 'landmark', 'port'] },
  lantern: { name: 'Storm lantern', value: 70, kg: 1.2, size: 2, rarity: 0, at: ['farm', 'village', 'forest', 'landmark'] },
  books: { name: 'First editions', value: 90, kg: 2, size: 2, rarity: 0, at: ['village', 'city', 'resort', 'farm'] },
  fuel: { name: 'Can of fuel', value: 110, kg: 9, size: 4, rarity: 0, at: ['industrial', 'port', 'airfield', 'farm', 'junction'] },
  tools: { name: 'Fitter\'s toolbox', value: 130, kg: 6, size: 3, rarity: 0, at: ['industrial', 'port', 'quarry', 'junction', 'airfield'] },
  binoculars: { name: 'Field glasses', value: 180, kg: 1, size: 1, rarity: 1, at: ['forest', 'landmark', 'military', 'volcano'] },
  radio: { name: 'Hand-held radio', value: 210, kg: 0.6, size: 1, rarity: 1, at: ['military', 'airfield', 'port', 'junction'] },
  goblets: { name: 'Silver goblets', value: 240, kg: 2.4, size: 2, rarity: 1, at: ['village', 'resort', 'city'] },
  papers: { name: 'Freight papers', value: 280, kg: 0.4, size: 1, rarity: 1, at: ['port', 'city', 'industrial', 'airfield'] },
  camera: { name: 'Film camera', value: 340, kg: 1.6, size: 2, rarity: 1, at: ['resort', 'city', 'airfield'] },
  watch: { name: 'Officer\'s watch', value: 460, kg: 0.1, size: 1, rarity: 2, at: ['city', 'military', 'resort'] },
  microscope: { name: 'Brass microscope', value: 540, kg: 4, size: 3, rarity: 2, at: ['city', 'volcano', 'quarry'] },
  laptop: { name: 'Sealed laptop', value: 620, kg: 2.1, size: 2, rarity: 2, at: ['city', 'airfield', 'military', 'resort'] },
  pearls: { name: 'String of pearls', value: 700, kg: 0.1, size: 1, rarity: 2, at: ['resort', 'city', 'village'] },
  suitcase: { name: 'Locked suitcase', value: 820, kg: 5, size: 4, rarity: 2, at: ['airfield', 'resort', 'port'] },
  sextant: { name: 'Captain\'s sextant', value: 1150, kg: 1.5, size: 2, rarity: 3, at: ['port', 'landmark', 'volcano'] },
  gold: { name: 'Gold bars', value: 1600, kg: 10, size: 2, rarity: 3, at: ['city', 'port', 'military'] },
} as const satisfies Record<string, Good>;
export type GoodId = keyof typeof GOODS;
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
export const goodOf = (id: string): Good => GOODS[id as GoodId];

export const worthOf = (ids: readonly string[]): number => ids.reduce((n, id) => n + goodOf(id).value, 0);
export const sizeOf = (ids: readonly string[]): number => ids.reduce((n, id) => n + goodOf(id).size, 0);
export const kgOf = (ids: readonly string[]): number => ids.reduce((n, id) => n + goodOf(id).kg, 0);

/** How many places there are without a pack and with each of the three. */
export const CELLS = [6, 10, 16, 24] as const;

const STEP: readonly (readonly [number, number, number, number])[] = [[1, 0, 0, 0], [66, 28, 6, 0], [44, 38, 15, 3], [26, 38, 27, 9], [0, 12, 56, 32]];

/** One thing for a place of that kind; `tier` 4 is a safe. */
export function rollGood(kind: Poi['kind'] | null, tier: number, rnd: () => number): GoodId {
  const q = STEP[Math.min(4, tier)]!;
  let x = rnd() * 100, step = 0;
  while (step < 3 && (x -= q[step]!) >= 0) step++;
  const all = GOOD_IDS.filter((id) => GOODS[id].rarity === step), weigh = (id: GoodId) => (kind && (GOODS[id].at as readonly string[]).includes(kind) ? 6 : 1);
  let y = rnd() * all.reduce((n, id) => n + weigh(id), 0);
  for (const id of all) if ((y -= weigh(id)) < 0) return id;
  return all[0]!;
}
