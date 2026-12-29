/**
 * How a sound gets from where it is made to the ear: straight on, through what stands between (each material and every bit of
 * thickness takes its share), or round the end of a wall or over it, whichever arrives louder. The air dulls what comes from far.
 * Pure geometry on the collision world: no audio in here, so it can be checked by calculation.
 */
import { BoxFlag, raySlab, type CollisionWorld, type SurfaceMaterial, type Vec3 } from '@frontline/game-core';

export interface Path {
  /** Loudness against the same distance in the open, 0..1. */
  gain: number;
  /** What is left of the high part (Hz, low-pass). */
  cut: number;
  /** Where it seems to come from: the source itself, or the edge it bends round. */
  at: Vec3;
  /** Way it has come (m). */
  way: number;
}

/** What a wall takes (dB): for being there at all, and for every 10 cm of it. */
const WALL: Record<SurfaceMaterial, [number, number]> = {
  glass: [5, 6], wood: [6, 2.5], carpet: [3, 2], rubber: [5, 3], metal: [9, 1.2], grate: [0.5, 0], tile: [9, 3.5], concrete: [12, 3], asphalt: [14, 3],
  gravel: [14, 3], sand: [14, 3], grass: [14, 3], mud: [14, 3], snow: [8, 1.5], ice: [10, 2], water: [16, 4],
};
/** More than this is silence, and nothing further is asked about it (dB). */
const DEAF = 48;
/** What still comes through anywhere: a building is never quite tight. */
const LEAK = 30;

const SKIP = BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE;

/** The high part left after a loss through walls. */
const dull = (loss: number): number => Math.max(260, 20000 * 2 ** (-loss / 3.4));
/** ... and after a way through the air. */
export const air = (way: number): number => Math.max(1800, 20000 / (1 + (way / 95) ** 1.35));

/** What stands between two points takes (dB). */
export function through(world: CollisionWorld, a: Vec3, b: Vec3): number {
  const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  if (d < 0.05) return 0;
  const dir = { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d };
  let loss = 0, t = 0.02;
  for (let n = 0; n < 6 && loss < DEAF && t < d - 0.05; n++) {
    const from = { x: a.x + dir.x * t, y: a.y + dir.y * t, z: a.z + dir.z * t }, h = world.raycast(from, dir, d - t - 0.05, SKIP);
    if (!h) break;
    const [there, per] = WALL[h.box.mat] ?? WALL.concrete;
    // the far side: a ray from beyond back to it
    const back = raySlab({ x: from.x + dir.x * 400, y: from.y + dir.y * 400, z: from.z + dir.z * 400 }, { x: -dir.x, y: -dir.y, z: -dir.z }, h.box.min, h.box.max, 400);
    // the ground has no far side
    if (!back) return DEAF;
    const out = 400 - back.t, thick = Math.max(0.02, Math.min(out, d - t) - h.t);
    // a crate or a container is hollow: past the first quarter of a metre only the far wall counts again
    loss += there + per * Math.min(thick, 0.25) * 10 + (thick > 1 ? there * 0.5 : 0);
    t += out + 0.02;
  }
  return Math.min(DEAF, loss);
}

/** What bending round an edge costs (dB): the longer the way against the straight one, the more; a little detour hardly anything. */
const bend = (more: number): number => 4 + 5.5 * Math.sqrt(Math.max(0, more));

/** The loudest way from a source to the ear. */
export function hear(world: CollisionWorld, ear: Vec3, src: Vec3): Path {
  const d = Math.hypot(src.x - ear.x, src.y - ear.y, src.z - ear.z);
  const straight = d < 1.5 ? 0 : through(world, ear, src);
  let loss = Math.min(LEAK, straight), at = src, way = d;
  if (straight > 4) {
    // past the ends of what is in the way, and over it: from the ear to a point beside the line, and on to the source
    const ux = (src.x - ear.x) / d, uz = (src.z - ear.z) / d, clear = (a: Vec3, b: Vec3): boolean => {
      const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      return l < 0.1 || !world.raycast(a, { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l }, l - 0.1, SKIP);
    };
    for (const side of [2.5, 6, 12]) {
      if (bend(Math.hypot(d, 2 * side) - d) >= loss) break;
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1]] as const) {
        for (const f of [0.5, 0.2, 0.8]) {
          const p = { x: ear.x + (src.x - ear.x) * f - uz * side * sx, y: ear.y + (src.y - ear.y) * f + side * sy, z: ear.z + (src.z - ear.z) * f + ux * side * sx };
          const a = Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z), b = Math.hypot(src.x - p.x, src.y - p.y, src.z - p.z), cost = bend(a + b - d);
          if (cost >= loss || !clear(ear, p) || !clear(p, src)) continue;
          loss = cost;
          way = a + b;
          // from the direction of the edge, as far away as the way is long
          at = { x: ear.x + ((p.x - ear.x) / a) * way, y: ear.y + ((p.y - ear.y) / a) * way, z: ear.z + ((p.z - ear.z) / a) * way };
        }
      }
    }
  }
  return { gain: 10 ** (-loss / 20), cut: Math.min(dull(loss * 0.8), air(way)), at, way };
}

/** How much of a sound comes back from the walls against what comes straight (0..1): beside one hardly any, across a hall most of it. */
export const echo = (way: number): number => Math.min(1, 0.25 + way / (way + 14));
