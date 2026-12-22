/**
 * What every visual material of the maps is made of. Pure data: the game builds its materials from it,
 * the light bake takes the surface colours from it (tools/light/export.ts).
 *
 * `tex` is a folder in public/assets/textures, built by tools/materials/build.py from CC0 scans.
 * Painted metal shares a few neutral scans and gets its colour from `paint`.
 */
export interface SurfaceSpec {
  tex: string;
  /** World size of one repeat in metres. */
  metres: number;
  /** Paint colour (sRGB) for the neutral painted scans. */
  paint?: string;
  /** Multiplies the scan (linear), for materials without paint. */
  tone?: [number, number, number];
  bump?: number;
  /** Roughness factor. */
  rough?: number;
  /** Paint worn off at free edges, 0..1, and what is under it (sRGB). */
  wear?: number;
  bare?: string;
  /** Dirt that gathers low on walls and runs down from the top, 0..1. */
  grime?: number;
  /** Slow change of brightness over metres that hides the repeat, 0..1. */
  macro?: number;
  /** How much rain changes it (1 = open to the sky). */
  wet?: number;
  /** Rounded look of free edges in metres. */
  bevel?: number;
  /** Second colour up to this height above the floor (ship corridors). */
  dado?: { h: number; paint: string };
}

const STEEL = '#8a8781', RUST = '#5b3a28';

export const SURFACES: Record<string, SurfaceSpec> = {
  // ship
  deck: { tex: 'deck', metres: 3, wear: 0.25, bare: STEEL, macro: 0.55, wet: 1, bump: 1 },
  deck_wet: { tex: 'deck', metres: 3, wear: 0.25, bare: STEEL, macro: 0.55, wet: 1, bump: 1 },
  hull: { tex: 'paint_plate', metres: 3.6, paint: '#465058', wear: 0.55, bare: RUST, grime: 0.6, macro: 0.4, wet: 1, bevel: 0.03 },
  hull_red: { tex: 'paint_plate', metres: 3.2, paint: '#6d3b31', wear: 0.5, bare: STEEL, grime: 0.5, macro: 0.5, wet: 1, bevel: 0.025 },
  superstructure: { tex: 'paint_plate', metres: 3.4, paint: '#d3d4cc', wear: 0.5, bare: RUST, grime: 0.75, macro: 0.3, wet: 1, bevel: 0.03 },
  wall_inner: { tex: 'paint_plate', metres: 2.6, paint: '#c9c7b4', wear: 0.35, bare: '#6a5c4c', grime: 0.4, macro: 0.25, bevel: 0.02, dado: { h: 1.15, paint: '#7d8b83' } },
  floor_inner: { tex: 'floor_lino', metres: 2, tone: [0.36, 0.4, 0.38], macro: 0.4, rough: 0.9 },
  ceiling: { tex: 'paint_plate', metres: 3, paint: '#b9bab2', wear: 0.2, bare: RUST, grime: 0.1, macro: 0.3, bevel: 0.02 },
  steel_dark: { tex: 'paint_smooth', metres: 1.4, paint: '#4b4f51', wear: 0.6, bare: STEEL, grime: 0.35, macro: 0.3, wet: 0.7, bevel: 0.012 },
  steel_yellow: { tex: 'paint_smooth', metres: 1.4, paint: '#c08f27', wear: 0.7, bare: '#5a5147', grime: 0.4, macro: 0.3, wet: 0.7, bevel: 0.012 },
  rail: { tex: 'paint_smooth', metres: 1, paint: '#b98a28', wear: 0.6, bare: '#5a5147', wet: 0.7, bevel: 0.012 },
  pipe: { tex: 'paint_smooth', metres: 1.2, paint: '#7f8a88', wear: 0.4, bare: RUST, grime: 0.3, wet: 0.5, bevel: 0.03 },
  hatch: { tex: 'hatch', metres: 1, wear: 0.4, bare: STEEL, macro: 0.4, wet: 1, bevel: 0.015 },
  // land
  concrete: { tex: 'concrete', metres: 2.6, grime: 0.35, macro: 0.6, wear: 0.35, bare: '#b3aca0', wet: 1, bevel: 0.03 },
  concrete_wall: { tex: 'concrete_wall', metres: 3.2, grime: 0.85, macro: 0.5, wear: 0.35, bare: '#b3aca0', wet: 0.8, bevel: 0.03 },
  asphalt: { tex: 'asphalt', metres: 3, macro: 0.6, wet: 1 },
  gravel: { tex: 'gravel', metres: 3.4, macro: 0.5, wet: 1 },
  ballast: { tex: 'ballast', metres: 1.8, macro: 0.35, wet: 0.5 },
  sleeper: { tex: 'sleeper', metres: 1.6, wear: 0.4, bare: '#6b5a48', wet: 0.6, bevel: 0.02 },
  brick: { tex: 'brick', metres: 2.5, grime: 0.8, macro: 0.5, wear: 0.25, bare: '#a58b7b', wet: 0.7, bevel: 0.02 },
  corrugated: { tex: 'corrugated', metres: 2.7, grime: 0.7, macro: 0.4, wear: 0.3, bare: RUST, wet: 0.8 },
  wagon: { tex: 'paint_ribbed', metres: 2.8, paint: '#6b3a2f', wear: 0.5, bare: RUST, grime: 0.8, macro: 0.4, wet: 0.8, bevel: 0.02 },
  wagon_alt: { tex: 'paint_ribbed', metres: 2.8, paint: '#43586a', wear: 0.5, bare: RUST, grime: 0.8, macro: 0.4, wet: 0.8, bevel: 0.02 },
  crate: { tex: 'crate', metres: 1.8, macro: 0.35, wear: 0.5, bare: '#a78c68', wet: 0.5, bevel: 0.015 },
  // interiors
  plaster: { tex: 'plaster', metres: 2.6, tone: [2, 2, 2], grime: 0.18, macro: 0.2, bevel: 0.012 },
  floor_wood: { tex: 'floor_wood', metres: 1.7, tone: [1, 0.98, 0.94], macro: 0.25 },
  floor_parquet: { tex: 'floor_parquet', metres: 3, tone: [1.05, 1, 0.95], macro: 0.2 },
  floor_tile: { tex: 'floor_tile', metres: 1.9, macro: 0.2 },
  floor_checker: { tex: 'floor_checker', metres: 2.4, tone: [1.1, 1.1, 1.1], macro: 0.2 },
  floor_white: { tex: 'floor_white', metres: 1.27, macro: 0.15 },
  floor_lino: { tex: 'floor_lino', metres: 2, tone: [2.2, 2.2, 2.2], macro: 0.3 },
  floor_carpet: { tex: 'floor_carpet', metres: 0.9, macro: 0.25 },
};

/** Upright faces of these materials are another one: a concrete floor is trowelled, a wall is cast. */
export const SIDE_OF: Record<string, string> = { concrete: 'concrete_wall' };

/** Materials whose vertex colour is a wall paint or a fabric colour. */
export const TINTED = new Set(['plaster', 'floor_lino', 'floor_carpet']);
