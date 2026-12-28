/**
 * How a weapon stands before the eye while it is aimed. A sight is held where its opening takes up the same
 * share of the picture on every screen and with every field of view: a wide phone, a square monitor and a
 * narrow view all show the same clear window. Numbers only, no engine: tests/unit/sights.test.ts looks along
 * the very same line through every sight on every weapon.
 *
 * Coordinates: x right, y up, z ahead; metres.
 */
export interface Sight {
  /** Half the height of the opening. */
  r: number;
  /** Half its width, where it is wider than high. */
  w?: number;
  /** The share of the picture's height the opening should take up. */
  share: number;
  /** The mark in its glass (engine/optics.ts), unless the player chose another; none for iron sights. */
  mark?: Mark;
  /** One sees the picture of a second camera in it, not the world behind it. */
  deep?: boolean;
  /** What it makes visible: warmth, or the last bit of light. */
  sense?: 'heat' | 'night';
}

export type Mark = 'dot' | 'ring' | 'chevron' | 'tee' | 'cross' | 'fine';

/** Openings of the parts in weapons/kit.glb, optics.glb and optics2.glb (blender/generators/kit.py). */
export const SIGHTS: Record<string, Sight> = {
  reddot: { r: 0.0126, w: 0.0156, share: 0.37, mark: 'dot' },
  reddot_low: { r: 0.0116, w: 0.015, share: 0.21, mark: 'dot' },
  holo: { r: 0.0136, w: 0.0182, share: 0.42, mark: 'ring' },
  ranger: { r: 0.0159, share: 0.84, mark: 'cross', deep: true },
  longscope: { r: 0.0194, share: 0.9, mark: 'fine', deep: true },
  closed: { r: 0.0116, w: 0.0141, share: 0.37, mark: 'dot' },
  skiff: { r: 0.016, share: 0.78, mark: 'cross', deep: true },
  bastion: { r: 0.0163, share: 0.85, mark: 'cross', deep: true },
  tideline: { r: 0.0189, share: 0.86, mark: 'cross', deep: true },
  meridian: { r: 0.0189, share: 0.86, mark: 'cross', deep: true },
  pilot: { r: 0.0189, share: 0.87, mark: 'cross', deep: true },
  longwatch: { r: 0.0189, share: 0.9, mark: 'fine', deep: true },
  horizon: { r: 0.0196, share: 0.9, mark: 'fine', deep: true },
  latch: { r: 0.0136, w: 0.0182, share: 0.42, mark: 'ring' },
  latch_glass: { r: 0.016, share: 0.8, mark: 'ring', deep: true },
  ridge: { r: 0.0162, share: 0.85, mark: 'cross', deep: true },
  ridge_top: { r: 0.009, w: 0.0116, share: 0.31, mark: 'dot' },
  ember: { r: 0.0161, share: 0.82, mark: 'tee', deep: true, sense: 'heat' },
  owl: { r: 0.0161, share: 0.82, mark: 'cross', deep: true, sense: 'night' },
  flip_rear: { r: 0.009, share: 0.3 },
  ghost_rear: { r: 0.0088, share: 0.3 },
  // a notch: held out at arm's length, so that the slide stays small under the target
  notch_rear: { r: 0.0052, share: 0.05 },
};

/** Sights that are two in one: the part with the second glass, and whether it swings out of the way on a hinge while the first is used. */
export const SECOND: Record<string, { part: string; swings: boolean }> = {
  latch: { part: 'latch_glass', swings: true },
  ridge: { part: 'ridge_top', swings: false },
};

/** The sights a weapon wears without an optic. With one, the parts named `<part>_dn` take their place, where the kit has them. */
export interface Irons {
  rear: string;
  front?: string;
  /** They sit on the slide and travel with it; an optic takes their place. */
  slide?: boolean;
}

export const IRONS: Record<string, Irons> = {
  kv7: { rear: 'flip_rear', front: 'flip_front' },
  vx9: { rear: 'flip_rear', front: 'flip_front' },
  sr3: { rear: 'flip_rear', front: 'flip_front' },
  m12: { rear: 'ghost_rear', front: 'bead_front' },
  p9: { rear: 'notch_rear', front: 'post_front', slide: true },
  lr50: { rear: 'longscope' },
};

/** The part of the kit an optic is drawn with: pistols carry the reflex sight low on the slide. */
export const opticPart = (model: string, cls: string): string => (cls === 'PISTOL' && SIGHTS[`${model}_low`] ? `${model}_low` : model);

/** Nothing of the weapon comes closer to the eye than this; the camera's near plane is at 4 cm. */
export const NEAREST = 0.055;
export const FARTHEST = 0.42;

/** From the eye to the plane of the opening. `tan`: tangent of half the picture's height while aiming. */
export const eyeDistance = (s: Sight, tan: number): number => Math.min(FARTHEST, Math.max(NEAREST, s.r / (s.share * tan)));

/** Tangent of half the picture's height, for a horizontal field of view (rad) narrowed by `zoom`. */
export const halfHeight = (fov: number, zoom: number, width: number, height: number): number => Math.tan((fov * zoom) / 2) * (height / Math.max(1, width));
