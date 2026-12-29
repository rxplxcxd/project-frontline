/**
 * The light on the weapon. Everybody has it on dark maps, it never runs out, and it is the decision to see and to be seen: whoever shines is
 * seen as if they stood under a lamp, and so is whoever the beam meets. The picture (engine/world/worldLight.ts) draws the same cone.
 */
import type { CollisionWorld } from './world.js';
import type { PlayerState } from './match.js';
import { dirFromYawPitch, type Vec3 } from './math.js';
import { BoxFlag } from './world.js';

export const LAMP = {
  /** Half angles (rad) of the bright middle and of the weak rim around it. */
  core: 0.14,
  rim: 0.36,
  /** How far it shows anybody to somebody else (m). */
  range: 45,
  /** Looked into from closer than this and within so many radians, in the dark, it dazzles. */
  dazzle: 15,
  eyes: 0.105,
} as const;

/** How well the beam of `by` shows somebody at `to` (0–1); walls are not asked. */
export function beamOn(from: Vec3, yaw: number, pitch: number, to: Vec3): number {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz);
  if (d > LAMP.range || d < 0.01) return 0;
  const f = dirFromYawPitch(yaw, pitch), a = Math.acos(Math.min(1, (dx * f.x + dy * f.y + dz * f.z) / d));
  if (a > LAMP.rim) return 0;
  const near = Math.min(1, 1.35 - d / LAMP.range);
  return a < LAMP.core ? near : near * 0.35 * (1 - (a - LAMP.core) / (LAMP.rim - LAMP.core));
}

/** Who is lit by a weapon light; remembered for a tenth of a second. */
export class Beams {
  private readonly of = new Map<string, { t: number; v: number }>();

  constructor(private readonly world: CollisionWorld, private readonly eye: (p: PlayerState) => Vec3) {}

  on(o: PlayerState, all: Iterable<PlayerState>, now: number): number {
    if (o.lamp) return 1;
    let m = this.of.get(o.id);
    if (m && now - m.t < 0.1 && now >= m.t) return m.v;
    if (!m) this.of.set(o.id, (m = { t: now, v: 0 }));
    m.t = now;
    m.v = 0;
    const at = { x: o.move.pos.x, y: o.move.pos.y + o.move.height * 0.7, z: o.move.pos.z };
    for (const p of all) {
      if (!p.lamp || p === o || !p.alive) continue;
      const from = this.eye(p), k = beamOn(from, p.yaw, p.pitch, at);
      if (k <= m.v) continue;
      const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z, d = Math.hypot(dx, dy, dz);
      if (!this.world.raycast(from, { x: dx / d, y: dy / d, z: dz / d }, d - 0.2, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)) m.v = k;
    }
    return m.v;
  }
}

/** Whether somebody with their eyes there, looking that way, looks into the light of `p`. */
export function dazzles(p: PlayerState, from: Vec3, eye: Vec3): boolean {
  if (!p.lamp || !p.alive) return false;
  const dx = eye.x - from.x, dy = eye.y - from.y, dz = eye.z - from.z, d = Math.hypot(dx, dy, dz), f = dirFromYawPitch(p.yaw, p.pitch);
  return d < LAMP.dazzle && d > 0.01 && (dx * f.x + dy * f.y + dz * f.z) / d > Math.cos(LAMP.eyes);
}
