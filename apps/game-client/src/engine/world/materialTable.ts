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
  /** The paint colour comes from each instance instead (containers). */
  colour?: boolean;
  /** Multiplies the scan (linear), for materials without paint. */
  tone?: [number, number, number];
  bump?: number;
  /** Roughness factor. */
  rough?: number;
  /** Paint worn off at free edges, 0..1, and what is under it (sRGB). */
  wear?: number;
  bare?: string;
  /** On how much of the surface the scan's own rust spots and scratches show, 0..1 (1 when not given). */
  chips?: number;
  /** Evens out the mottling of a painted scan, 0..1: fresh paint on smooth plate. */
  even?: number;
  /** Dirt that gathers low on walls and runs down from the top, 0..1. */
  grime?: number;
  /** Slow change of brightness over metres that hides the repeat, 0..1. */
  macro?: number;
  /** How much rain changes it (1 = open to the sky). */
  wet?: number;
  /** Rounded look of free edges in metres. */
  bevel?: number;
  /**
   * Plates, slabs or formwork: every one shows another part of the scan, so nothing repeats in step.
   * Size in metres, width of the seam, shift of every other row (share of the width), `raised` for
   * weld beads instead of joints, how much darker the seam is and how much the plates differ.
   */
  panel?: { w: number; h: number; seam: number; shift?: number; raised?: boolean; dark?: number; vary?: number };
  /** Second colour up to this height above the floor (ship corridors). */
  dado?: { h: number; paint: string };
  /** The heating loop of a room in a polar station: rime grows on its walls and ice on its floors while that is cold (worldLight.rime). */
  loop?: 0 | 1 | 2;
  /** Colour of a painted band at the height of the hand, which tells the loop. */
  band?: string;
}

const STEEL = '#8a8781', RUST = '#5b3a28';

export const SURFACES: Record<string, SurfaceSpec> = {
  // ship
  deck: { tex: 'paint_plate', metres: 3.4, paint: '#6a756c', chips: 0.7, wear: 0.5, bare: STEEL, grime: 0.3, macro: 0.75, wet: 1, bump: 1.1, rough: 1.1, panel: { w: 6, h: 2.4, seam: 0.016, shift: 0.5, raised: true, dark: 0.3 } },
  deck_wet: { tex: 'paint_plate', metres: 3.4, paint: '#5c6660', chips: 0.7, wear: 0.5, bare: STEEL, grime: 0.3, macro: 0.75, wet: 1, bump: 1.1, panel: { w: 6, h: 2.4, seam: 0.016, shift: 0.5, raised: true, dark: 0.3 } },
  hull: { tex: 'paint_plate', metres: 3.6, paint: '#465058', chips: 0.7, wear: 0.55, bare: RUST, grime: 0.6, macro: 0.4, wet: 1, bevel: 0.03, panel: { w: 4.8, h: 2.1, seam: 0.018, shift: 0.5, raised: true, dark: 0.25 } },
  hull_red: { tex: 'paint_plate', metres: 3.2, paint: '#6d3b31', wear: 0.5, bare: STEEL, grime: 0.5, macro: 0.5, wet: 1, bevel: 0.025, panel: { w: 4.8, h: 2.1, seam: 0.018, shift: 0.5, raised: true, dark: 0.25 } },
  superstructure: { tex: 'paint_smooth', metres: 3, paint: '#d9dad3', chips: 0.22, even: 0.6, bump: 0.35, wear: 0.5, bare: RUST, grime: 0.5, macro: 0.2, wet: 1, bevel: 0.03, panel: { w: 3.6, h: 1.6, seam: 0.012, shift: 0.5, raised: true, dark: 0.12, vary: 0.05 } },
  wall_inner: { tex: 'paint_smooth', metres: 2.6, paint: '#d6d4c2', chips: 0.06, even: 0.75, bump: 0.3, wear: 0.35, bare: '#6a5c4c', grime: 0.15, macro: 0.16, bevel: 0.02, dado: { h: 1.15, paint: '#7d8b83' }, panel: { w: 1.2, h: 6, seam: 0.006, dark: 0.3, vary: 0.04 } },
  floor_inner: { tex: 'paint_plate', metres: 2.4, paint: '#66706a', chips: 0.5, wear: 0.3, bare: STEEL, macro: 0.5, bump: 0.7, rough: 1.15, panel: { w: 3, h: 1.5, seam: 0.008, shift: 0.5, dark: 0.4, vary: 0.1 } },
  ceiling: { tex: 'paint_smooth', metres: 2.8, paint: '#cfd0c8', chips: 0.05, even: 0.75, bump: 0.3, wear: 0.2, bare: RUST, grime: 0.1, macro: 0.16, bevel: 0.02, panel: { w: 2.4, h: 1.2, seam: 0.007, dark: 0.32, vary: 0.05 } },
  steel_dark: { tex: 'paint_smooth', metres: 1.4, paint: '#626a6d', chips: 0.6, wear: 0.6, bare: STEEL, grime: 0.35, macro: 0.3, wet: 0.7, bevel: 0.012 },
  steel_yellow: { tex: 'paint_smooth', metres: 1.4, paint: '#b98c38', chips: 0.6, wear: 0.7, bare: '#5a5147', grime: 0.4, macro: 0.3, wet: 0.7, bevel: 0.012 },
  rail: { tex: 'paint_smooth', metres: 1, paint: '#ad8740', chips: 0.7, wear: 0.6, bare: '#5a5147', wet: 0.7, bevel: 0.012 },
  pipe: { tex: 'paint_smooth', metres: 1.2, paint: '#7f8a88', chips: 0.5, wear: 0.4, bare: RUST, grime: 0.3, wet: 0.5, bevel: 0.03 },
  container: { tex: 'paint_smooth', metres: 2.2, paint: '#888888', chips: 0.65, colour: true, grime: 0.8, macro: 0.55, wet: 0.8 },
  hatch: { tex: 'hatch', metres: 1, wear: 0.4, bare: STEEL, macro: 0.4, wet: 1, bevel: 0.015 },
  // land
  concrete: { tex: 'concrete', metres: 2.6, grime: 0.35, macro: 0.6, wear: 0.35, bare: '#b3aca0', wet: 1, bevel: 0.03, panel: { w: 5, h: 5, seam: 0.014, dark: 0.55, vary: 0.1 } },
  concrete_wall: { tex: 'concrete_wall', metres: 3.2, grime: 0.85, macro: 0.5, wear: 0.35, bare: '#b3aca0', wet: 0.8, bevel: 0.03, panel: { w: 2.5, h: 1.25, seam: 0.009, dark: 0.4, vary: 0.1 } },
  asphalt: { tex: 'asphalt', metres: 3, macro: 0.6, wet: 1 },
  gravel: { tex: 'gravel', metres: 3.4, macro: 0.5, wet: 1 },
  ballast: { tex: 'ballast', metres: 1.8, macro: 0.35, wet: 0.5 },
  sleeper: { tex: 'sleeper', metres: 1.6, wear: 0.4, bare: '#6b5a48', wet: 0.6, bevel: 0.02 },
  brick: { tex: 'brick', metres: 2.5, grime: 0.8, macro: 0.5, wear: 0.25, bare: '#a58b7b', wet: 0.7, bevel: 0.02 },
  corrugated: { tex: 'corrugated', metres: 2.7, grime: 0.7, macro: 0.4, wear: 0.3, bare: RUST, wet: 0.8 },
  wagon: { tex: 'paint_ribbed', metres: 2.8, paint: '#6b3a2f', wear: 0.5, bare: RUST, grime: 0.8, macro: 0.4, wet: 0.8, bevel: 0.02 },
  wagon_alt: { tex: 'paint_ribbed', metres: 2.8, paint: '#43586a', wear: 0.5, bare: RUST, grime: 0.8, macro: 0.4, wet: 0.8, bevel: 0.02 },
  crate: { tex: 'crate', metres: 1.8, macro: 0.35, wear: 0.5, bare: '#a78c68', wet: 0.5, bevel: 0.015 },
  // props (assets/props), which share the painted scans instead of flat colours
  prop_steel: { tex: 'paint_smooth', metres: 1.2, paint: '#5a6064', wet: 0.5 },
  prop_dark: { tex: 'paint_smooth', metres: 1.2, paint: '#41464a', wet: 0.5 },
  prop_yellow: { tex: 'paint_smooth', metres: 1.6, paint: '#c08f27', wet: 0.5 },
  prop_orange: { tex: 'paint_smooth', metres: 1.6, paint: '#b9501f', wet: 0.5 },
  prop_red: { tex: 'paint_smooth', metres: 1.2, paint: '#8c2a22', wet: 0.5 },
  prop_blue: { tex: 'paint_smooth', metres: 1.2, paint: '#2a4d74', wet: 0.5 },
  prop_green: { tex: 'paint_smooth', metres: 1.2, paint: '#3a573f', wet: 0.5 },
  prop_white: { tex: 'paint_smooth', metres: 1.6, paint: '#cfcfc8', wet: 0.5 },
  prop_tank: { tex: 'paint_plate', metres: 3, paint: '#4a4e51', wet: 0.5 },
  prop_loco: { tex: 'paint_plate', metres: 3, paint: '#36587a', wet: 0.5 },
  prop_rust: { tex: 'paint_ribbed', metres: 2.4, paint: '#6b3a26', wet: 0.5 },
  prop_wood: { tex: 'crate', metres: 1.8, wet: 0.5 },
  // what stands beyond the fence (world/skyline.ts): the colour comes from the vertices, `tone` evens
  // out how dark the scan under it is
  far_smooth: { tex: 'paint_plate', metres: 5, paint: '#888888', colour: true, tone: [2.5, 2.5, 2.5], wet: 0.4 },
  far_ribbed: { tex: 'paint_ribbed', metres: 3.4, paint: '#888888', colour: true, tone: [2.9, 2.9, 2.95], wet: 0.5 },
  far_stone: { tex: 'concrete_wall', metres: 5, tone: [3.5, 3.7, 4.2], wet: 0.6 },
  // interiors
  plaster: { tex: 'plaster', metres: 2.6, tone: [2, 2, 2], grime: 0.18, macro: 0.2, bevel: 0.012 },
  floor_wood: { tex: 'floor_wood', metres: 1.7, tone: [1, 0.98, 0.94], macro: 0.25 },
  floor_parquet: { tex: 'floor_parquet', metres: 3, tone: [1.05, 1, 0.95], macro: 0.2 },
  floor_tile: { tex: 'floor_tile', metres: 1.9, macro: 0.2 },
  floor_checker: { tex: 'floor_checker', metres: 2.4, tone: [1.1, 1.1, 1.1], macro: 0.2 },
  floor_white: { tex: 'floor_white', metres: 1.27, macro: 0.15 },
  floor_lino: { tex: 'floor_lino', metres: 2, tone: [2.2, 2.2, 2.2], macro: 0.3 },
  // its scan is half in its own shade (occlusion 0.48), hence so much
  floor_carpet: { tex: 'floor_carpet', metres: 0.9, tone: [4.2, 4.2, 4.1], macro: 0.25 },
  // fine rooms (tools/materials/fine.py)
  marble: { tex: 'marble', metres: 2.4, macro: 0.12, bevel: 0.012 },
  marble_floor: { tex: 'marble_floor', metres: 2.4, macro: 0.12, bevel: 0.012 },
  marble_dark: { tex: 'marble_dark', metres: 2.4, macro: 0.12, bevel: 0.012 },
  casino_carpet: { tex: 'casino_carpet', metres: 2.4, tone: [0.6, 0.72, 0.78], macro: 0.2 },
  damask: { tex: 'damask', metres: 1.2, tone: [0.5, 0.7, 0.75], macro: 0.15 },
  wood_panel: { tex: 'wood_panel', metres: 2.4, macro: 0.15, bevel: 0.012 },
  pine_board: { tex: 'floor_wood', metres: 2.1, tone: [1.5, 1.3, 1.02], macro: 0.2, grime: 0.12, bevel: 0.008 },
  veneer: { tex: 'veneer', metres: 1.6, macro: 0.2, bevel: 0.015 },
  velvet: { tex: 'velvet', metres: 1.6, macro: 0.2, bevel: 0.05 },
  coffer: { tex: 'coffer', metres: 2.4, macro: 0.1 },
  brass: { tex: 'brass', metres: 1, bevel: 0.012 },
  steel_fine: { tex: 'steel_fine', metres: 1.4, macro: 0.2, bevel: 0.012 },
  // a resort by the sea (Sunfall)
  plank: { tex: 'plank', metres: 1.8, grime: 0.1, macro: 0.5, wear: 0.3, bare: '#b9a88f', wet: 0.8, bevel: 0.015 },
  formwork: { tex: 'floor_wood', metres: 2.4, tone: [1.35, 1.02, 0.55], macro: 0.35, grime: 0.4, wet: 0.7, bevel: 0.008, panel: { w: 2.4, h: 0.6, seam: 0.008, dark: 0.5, vary: 0.16 } },
  planking: { tex: 'planking', metres: 1.5, grime: 0.35, macro: 0.3, wear: 0.4, bare: '#9d8f7c', wet: 0.6, bevel: 0.015 },
  pile: { tex: 'pile', metres: 1.4, macro: 0.4, wet: 0.6, bevel: 0.05 },
  bamboo: { tex: 'bamboo', metres: 1.6, tone: [1.35, 1.36, 1.32], grime: 0.2, macro: 0.35, wet: 0.5, bevel: 0.02 },
  coral: { tex: 'coral', metres: 2, grime: 0.4, macro: 0.35, wet: 0.7, bevel: 0.03 },
  terrazzo: { tex: 'terrazzo', metres: 1.1, macro: 0.15, wet: 0.9, bevel: 0.012 },
  rock: { tex: 'rock', metres: 3.4, macro: 0.5, wet: 0.8 },
  thatch: { tex: 'thatch', metres: 1.1, macro: 0.5, wet: 0.5 },
  // a station on the ice (Cold Storage): sandwich panels, profiled sheet, rubber floors, snow and ice
  panel: { tex: 'paint_smooth', metres: 3, paint: '#d6dbdb', chips: 0.05, even: 0.85, bump: 0.25, wear: 0.15, bare: '#9aa0a2', grime: 0.14, macro: 0.12, bevel: 0.012, panel: { w: 1.2, h: 6, seam: 0.01, dark: 0.45, vary: 0.05 } },
  panel_a: { tex: 'paint_smooth', metres: 3, paint: '#d6dbdb', chips: 0.05, even: 0.85, bump: 0.25, wear: 0.15, bare: '#9aa0a2', grime: 0.14, macro: 0.12, bevel: 0.012, panel: { w: 1.2, h: 6, seam: 0.01, dark: 0.45, vary: 0.05 }, loop: 0, band: '#c99a1c' },
  panel_b: { tex: 'paint_smooth', metres: 3, paint: '#d6dbdb', chips: 0.05, even: 0.85, bump: 0.25, wear: 0.15, bare: '#9aa0a2', grime: 0.14, macro: 0.12, bevel: 0.012, panel: { w: 1.2, h: 6, seam: 0.01, dark: 0.45, vary: 0.05 }, loop: 1, band: '#2b62a3' },
  panel_c: { tex: 'paint_smooth', metres: 3, paint: '#d6dbdb', chips: 0.05, even: 0.85, bump: 0.25, wear: 0.15, bare: '#9aa0a2', grime: 0.14, macro: 0.12, bevel: 0.012, panel: { w: 1.2, h: 6, seam: 0.01, dark: 0.45, vary: 0.05 }, loop: 2, band: '#c8571a' },
  vinyl_a: { tex: 'floor_lino', metres: 2, tone: [1.05, 1.16, 1.2], macro: 0.25, rough: 0.8, panel: { w: 2, h: 8, seam: 0.005, dark: 0.35, vary: 0.05 }, loop: 0 },
  vinyl_b: { tex: 'floor_lino', metres: 2, tone: [1.05, 1.16, 1.2], macro: 0.25, rough: 0.8, panel: { w: 2, h: 8, seam: 0.005, dark: 0.35, vary: 0.05 }, loop: 1 },
  slab_c: { tex: 'concrete', metres: 2.6, grime: 0.35, macro: 0.6, wear: 0.35, bare: '#b3aca0', wet: 1, bevel: 0.03, panel: { w: 5, h: 5, seam: 0.014, dark: 0.55, vary: 0.1 }, loop: 2 },
  panel_frost: { tex: 'rime', metres: 2.2, macro: 0.2, bevel: 0.03, panel: { w: 1.2, h: 6, seam: 0.012, dark: 0.2, vary: 0.06 } },
  cladding: { tex: 'paint_ribbed', metres: 2.6, paint: '#a63a26', chips: 0.18, even: 0.4, wear: 0.25, bare: '#8f9698', grime: 0.12, macro: 0.25, wet: 0.4, bevel: 0.02, panel: { w: 3, h: 6, seam: 0.014, dark: 0.4, vary: 0.08 } },
  roofing: { tex: 'paint_plate', metres: 3, paint: '#5c666c', chips: 0.3, wear: 0.3, bare: STEEL, macro: 0.5, wet: 0.5, panel: { w: 1, h: 6, seam: 0.02, raised: true, dark: 0.3 } },
  vinyl: { tex: 'floor_lino', metres: 2, tone: [1.05, 1.16, 1.2], macro: 0.25, rough: 0.8, panel: { w: 2, h: 8, seam: 0.005, dark: 0.35, vary: 0.05 } },
  floor_steel: { tex: 'hatch', metres: 1, tone: [2.6, 2.7, 2.75], macro: 0.4, wet: 0.6, panel: { w: 2.5, h: 1.25, seam: 0.008, shift: 0.5, dark: 0.5, vary: 0.12 } },
  glazed: { tex: 'paint_smooth', metres: 2.4, paint: '#ffffff', dado: { h: 1.2, paint: '#5f8f7c' }, chips: 0.05, even: 0.8, bump: 0.25, rough: 0.42, grime: 0.22, macro: 0.14, bevel: 0.01, panel: { w: 0.3, h: 0.15, seam: 0.005, shift: 0.5, dark: 0.42, vary: 0.07 } },
  crust: { tex: 'snow_packed', metres: 2.6, macro: 0.25, bevel: 0.05 },
  sand_steps: { tex: 'dune', metres: 1.6, tone: [0.93, 0.83, 0.7], macro: 0.3, bevel: 0.05 },
  ice: { tex: 'ice', metres: 3.4, macro: 0.3, bevel: 0.05 },
  // what comes to light when something breaks (engine/wreck)
  core_concrete: { tex: 'core_concrete', metres: 1.1 },
  core_plaster: { tex: 'plaster', metres: 1.2, tone: [2.3, 2.3, 2.25] },
  core_wood: { tex: 'crate', metres: 0.9, tone: [2.1, 1.66, 1.12] },
  core_steel: { tex: 'paint_smooth', metres: 0.9, paint: '#a09c94' },
  rubble: { tex: 'rubble', metres: 1.7 },
};

/** Materials of broken edges and debris: every map needs them, whatever it is built of. */
export const BREAK_MATS = ['core_concrete', 'core_plaster', 'core_wood', 'core_steel', 'core_glass', 'rubble', 'brick', 'crate', 'prop_rust', 'steel_dark'];

/** Upright faces of these materials are another one: a concrete floor is trowelled, a wall is cast. */
export const SIDE_OF: Record<string, string> = { concrete: 'concrete_wall' };

/** Materials whose vertex colour is a wall paint or a fabric colour. */
export const TINTED = new Set(['plaster', 'glazed', 'floor_lino', 'floor_carpet']);
