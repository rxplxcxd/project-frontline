/**
 * Steps and landings on every ground of the game, layered from recordings (tools/audio/ground.py; public/audio/ground/SOURCE.md).
 * Until the file is there, or if it cannot be had, the synthesised steps play: they know six grounds.
 */
import type { SurfaceMaterial } from '@frontline/game-core';
import BANK from '../content/groundSounds.json';
import type { Clips } from './clipBank';

export const GROUND_CLIPS = (BANK as unknown as { clips: Clips }).clips;

const STAND_IN: Record<SurfaceMaterial, string> = {
  metal: 'metal', grate: 'grate', concrete: 'concrete', asphalt: 'concrete', wood: 'wood', water: 'water', carpet: 'wood', tile: 'concrete',
  sand: 'gravel', grass: 'gravel', gravel: 'gravel', snow: 'gravel', ice: 'concrete', mud: 'gravel', glass: 'concrete', rubber: 'concrete',
};

/** How much of the water that lies on a ground one hears underfoot: earth and cloth drink it up. */
const DRINKS: Partial<Record<SurfaceMaterial, number>> = { water: 0, carpet: 0, snow: 0, sand: 0.3, grass: 0.55, mud: 0.6, gravel: 0.7 };

export interface Tread {
  key: string;
  /** What plays on top on a wet ground, and how loud against the step. */
  wet: string | null;
  splash: number;
}

/** What a boot sounds like: `wet` 0..1 is the water on the ground there. */
export function tread(mat: SurfaceMaterial, how: 'step' | 'land', wet: number, has: (key: string) => boolean): Tread {
  const own = `${how}_${mat}`, there = has(own), splash = wet * (DRINKS[mat] ?? 1), top = `${how}_wet`;
  if (!there) return { key: how === 'land' ? 'land' : `step_${STAND_IN[mat] ?? 'concrete'}`, wet: null, splash: 0 };
  return { key: own, wet: splash > 0.05 && has(top) ? top : null, splash };
}
