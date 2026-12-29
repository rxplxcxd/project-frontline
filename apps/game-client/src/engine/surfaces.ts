import { Color3 } from './babylon';
import type { SurfaceMaterial } from '@frontline/game-core';
import type { DebrisShape } from './debris';

/** What a surface gives off when something hits it: its dust, and what flies out of it. */
export interface SurfaceFx {
  /** Dust colour (linear) and how much of it there is (1 = concrete). */
  dust: Color3;
  dusty: number;
  shape: DebrisShape;
  color: Color3;
  /** Share of sparks (metal). */
  sparks: number;
  /** Loose ground: an explosion throws it up in a cone. */
  loose?: boolean;
}

const c = (r: number, g: number, b: number) => new Color3(r, g, b);
const STONE: SurfaceFx = { dust: c(0.46, 0.44, 0.41), dusty: 1, shape: 'chunk', color: c(0.36, 0.35, 0.33), sparks: 0.15 };
const EARTH: SurfaceFx = { dust: c(0.3, 0.22, 0.14), dusty: 1.15, shape: 'chunk', color: c(0.13, 0.09, 0.055), sparks: 0, loose: true };

const METAL: SurfaceFx = { dust: c(0.3, 0.3, 0.3), dusty: 0.35, shape: 'splinter', color: c(0.25, 0.26, 0.27), sparks: 1 };

const TABLE: Record<SurfaceMaterial, SurfaceFx> = {
  metal: METAL,
  grate: { ...METAL, dusty: 0.3 },
  concrete: STONE,
  asphalt: { dust: c(0.24, 0.23, 0.22), dusty: 0.95, shape: 'chunk', color: c(0.08, 0.08, 0.08), sparks: 0.1 },
  tile: { dust: c(0.55, 0.53, 0.5), dusty: 0.8, shape: 'shard', color: c(0.6, 0.58, 0.54), sparks: 0.1 },
  wood: { dust: c(0.42, 0.32, 0.21), dusty: 0.7, shape: 'splinter', color: c(0.36, 0.23, 0.12), sparks: 0 },
  carpet: { dust: c(0.4, 0.37, 0.34), dusty: 0.5, shape: 'splinter', color: c(0.2, 0.16, 0.14), sparks: 0 },
  glass: { dust: c(0.6, 0.66, 0.68), dusty: 0.3, shape: 'shard', color: c(0.62, 0.76, 0.78), sparks: 0 },
  water: { dust: c(0.55, 0.62, 0.66), dusty: 0.6, shape: 'chunk', color: c(0.5, 0.6, 0.65), sparks: 0 },
  sand: { dust: c(0.58, 0.48, 0.32), dusty: 1.3, shape: 'chunk', color: c(0.42, 0.33, 0.2), sparks: 0, loose: true },
  grass: EARTH,
  mud: { ...EARTH, dusty: 0.8, color: c(0.09, 0.065, 0.04) },
  gravel: { dust: c(0.42, 0.39, 0.35), dusty: 1.1, shape: 'chunk', color: c(0.24, 0.22, 0.2), sparks: 0.1, loose: true },
  snow: { dust: c(0.8, 0.83, 0.88), dusty: 1.1, shape: 'chunk', color: c(0.75, 0.78, 0.83), sparks: 0, loose: true },
  ice: { dust: c(0.78, 0.86, 0.92), dusty: 0.75, shape: 'shard', color: c(0.6, 0.74, 0.82), sparks: 0 },
  rubber: { dust: c(0.12, 0.12, 0.12), dusty: 0.4, shape: 'chunk', color: c(0.02, 0.02, 0.02), sparks: 0 },
};

export function surfaceFx(mat: string): SurfaceFx {
  return TABLE[mat as SurfaceMaterial] ?? STONE;
}
