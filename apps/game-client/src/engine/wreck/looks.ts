/** How each material of the destruction system breaks to the eye. */
import type { MaterialId, Thing } from '@frontline/game-core';
import type { SoundFamily } from '../../audio/worldSounds';
import { SURFACES } from '../world/materialTable';
import bricks from './bricks.json';
import type { PanelLook } from './panel';

type Course = readonly [number, number, readonly number[]];
const BRICKS = bricks.courses as unknown as Course[];
/** Square slabs, four by four in one repeat. */
const SLABS: Course[] = [70, 320, 570, 820].map((a) => [a, a + 250, [180, 430, 680, 930]]);

/** Joints between boards in the wood scans, in thousandths of a repeat. */
const BOARDS: Record<string, { rows: number[]; upright?: boolean }> = {
  crate: { rows: [37, 115, 192, 271, 347, 424, 500, 576, 653, 730, 808, 885, 961] },
  floor_wood: { rows: [61, 186, 311, 436, 561, 686, 811, 936] },
  sleeper: { rows: [21, 163, 313, 456, 597, 739, 879], upright: true },
};

export interface Broken {
  look: PanelLook;
  /** Surface whose texture the joints belong to; its repeat in metres (before MapBox.uv). */
  joints: string;
}

/** `vis`: the surface people see, `T`: thickness. */
export function brokenLook(th: Thing, vis: string, T: number): Broken {
  const plain = (grain: number, core: string): Broken => ({ look: { style: 'solid', grain, core }, joints: vis });
  switch (th.mat) {
    case 'glass':
      return { look: { style: 'pane', grain: T > 0.2 ? 0.3 : 0.2, core: 'core_glass' }, joints: vis };
    case 'wire':
      return { look: { style: 'mesh', grain: 0.11, core: vis }, joints: vis };
    case 'wood':
    case 'timber': {
      if (vis === 'floor_parquet') return plain(0.11, 'core_wood');
      const b = BOARDS[vis] ?? BOARDS.crate!;
      return { look: { style: 'planks', grain: 0.1, core: 'core_wood', rows: b.rows, upright: b.upright || (th.kind === 'post' && th.thin !== 1) }, joints: BOARDS[vis] ? vis : 'crate' };
    }
    case 'plaster':
      return T > 0.045 ? { look: { style: 'skins', grain: 0.1, core: 'core_plaster', skin: 0.014, studs: 0.6 }, joints: vis } : plain(0.09, 'core_plaster');
    case 'brick':
      return { look: { style: 'courses', grain: 0.1, core: 'brick', courses: BRICKS }, joints: 'brick' };
    case 'concrete':
    case 'stone':
      return { look: { style: 'solid', grain: 0.1, core: 'core_concrete', crater: [0.18, 0.42], ...(th.mat === 'concrete' ? { bars: 0.25 } : {}) }, joints: vis };
    case 'ceramic':
      return vis === 'floor_checker' ? { look: { style: 'courses', grain: 0.1, core: 'core_concrete', courses: SLABS }, joints: vis } : plain(0.09, 'core_concrete');
    case 'sheet':
    case 'steel':
    case 'vehicle':
    case 'railing':
      return { look: { style: 'skins', grain: 0.085, core: 'core_steel', skin: th.mat === 'steel' ? 0.008 : 0.003, metal: true }, joints: vis };
    default:
      return plain(0.1, vis);
  }
}

/** Repeat of a surface's texture in metres. */
export const repeatOf = (vis: string): number => SURFACES[vis]?.metres ?? 1;

/** What flies when it breaks and how it looks in the air (engine/wreck/view.ts). */
export interface Shatter {
  /** Dust: colour (linear) and amount, 1 = brickwork. */
  dust: [number, number, number];
  dusty: number;
  /** Loose pieces: which shapes, how many per square metre of wall, how big (m). */
  bits: { shape: BitShape; n: number; size: [number, number]; tone?: [number, number, number] }[];
  sparks?: number;
  /** Sound family. */
  sound: SoundFamily;
}
export type BitShape = 'chunk' | 'splinter' | 'shard' | 'brick' | 'plank' | 'lump' | 'plate' | 'flake' | 'leaf';

const STONE_DUST: [number, number, number] = [0.46, 0.44, 0.41];
const STONE: Shatter = { dust: STONE_DUST, dusty: 1, bits: [{ shape: 'lump', n: 9, size: [0.05, 0.24] }, { shape: 'chunk', n: 12, size: [0.015, 0.05], tone: [0.36, 0.35, 0.33] }], sound: 'stone' };
export const SHATTER: Record<MaterialId, Shatter> = {
  glass: { dust: [0.62, 0.68, 0.7], dusty: 0.12, bits: [{ shape: 'shard', n: 26, size: [0.03, 0.2], tone: [0.62, 0.76, 0.78] }], sound: 'glass' },
  ceramic: { dust: [0.6, 0.58, 0.55], dusty: 0.3, bits: [{ shape: 'flake', n: 14, size: [0.02, 0.09], tone: [0.8, 0.78, 0.74] }], sound: 'ceramic' },
  device: { dust: [0.3, 0.3, 0.3], dusty: 0.2, bits: [{ shape: 'plate', n: 4, size: [0.03, 0.12], tone: [0.12, 0.12, 0.13] }, { shape: 'chunk', n: 8, size: [0.01, 0.04], tone: [0.06, 0.07, 0.06] }], sparks: 0.5, sound: 'plastic' },
  wood: { dust: [0.42, 0.32, 0.21], dusty: 0.35, bits: [{ shape: 'plank', n: 6, size: [0.18, 0.7] }, { shape: 'splinter', n: 16, size: [0.05, 0.22], tone: [0.5, 0.34, 0.18] }], sound: 'wood' },
  timber: { dust: [0.42, 0.32, 0.21], dusty: 0.35, bits: [{ shape: 'plank', n: 5, size: [0.3, 0.8] }, { shape: 'splinter', n: 18, size: [0.06, 0.28], tone: [0.45, 0.3, 0.16] }], sound: 'wood' },
  plaster: { dust: [0.72, 0.7, 0.66], dusty: 0.9, bits: [{ shape: 'flake', n: 13, size: [0.05, 0.3] }, { shape: 'chunk', n: 8, size: [0.01, 0.04], tone: [0.75, 0.73, 0.68] }], sound: 'plaster' },
  brick: { dust: [0.5, 0.36, 0.29], dusty: 1, bits: [{ shape: 'brick', n: 14, size: [0.16, 0.22] }, { shape: 'lump', n: 4, size: [0.04, 0.14] }, { shape: 'chunk', n: 10, size: [0.015, 0.05], tone: [0.3, 0.13, 0.09] }], sound: 'stone' },
  concrete: STONE,
  stone: STONE,
  plastic: { dust: [0.3, 0.3, 0.3], dusty: 0.1, bits: [{ shape: 'plate', n: 8, size: [0.04, 0.2], tone: [0.3, 0.3, 0.3] }], sound: 'plastic' },
  cardboard: { dust: [0.42, 0.34, 0.25], dusty: 0.25, bits: [{ shape: 'flake', n: 9, size: [0.06, 0.25], tone: [0.36, 0.25, 0.15] }], sound: 'soft' },
  fabric: { dust: [0.5, 0.48, 0.45], dusty: 0.3, bits: [{ shape: 'flake', n: 8, size: [0.05, 0.2], tone: [0.5, 0.47, 0.42] }], sound: 'soft' },
  plant: { dust: [0.2, 0.24, 0.12], dusty: 0.15, bits: [{ shape: 'leaf', n: 24, size: [0.04, 0.12], tone: [0.12, 0.2, 0.05] }], sound: 'soft' },
  wire: { dust: [0.3, 0.3, 0.3], dusty: 0.05, bits: [{ shape: 'splinter', n: 10, size: [0.04, 0.16], tone: [0.3, 0.3, 0.3] }], sparks: 0.4, sound: 'wire' },
  railing: { dust: [0.3, 0.3, 0.3], dusty: 0.05, bits: [{ shape: 'splinter', n: 5, size: [0.08, 0.3], tone: [0.45, 0.32, 0.1] }], sparks: 0.6, sound: 'metal' },
  sheet: { dust: [0.32, 0.31, 0.3], dusty: 0.15, bits: [{ shape: 'plate', n: 7, size: [0.06, 0.34], tone: [0.5, 0.5, 0.48] }], sparks: 0.8, sound: 'metal' },
  steel: { dust: [0.32, 0.31, 0.3], dusty: 0.15, bits: [{ shape: 'plate', n: 5, size: [0.05, 0.26], tone: [0.4, 0.4, 0.4] }], sparks: 1, sound: 'metal' },
  vehicle: { dust: [0.2, 0.2, 0.2], dusty: 0.3, bits: [{ shape: 'plate', n: 5, size: [0.1, 0.45], tone: [0.2, 0.2, 0.2] }, { shape: 'shard', n: 8, size: [0.03, 0.12], tone: [0.62, 0.76, 0.78] }], sparks: 1, sound: 'metal' },
  rope: { dust: [0.4, 0.36, 0.3], dusty: 0.05, bits: [{ shape: 'splinter', n: 6, size: [0.03, 0.12], tone: [0.3, 0.3, 0.3] }], sound: 'rope' },
};
