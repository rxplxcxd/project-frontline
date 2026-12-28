/**
 * How much of somebody one sees at night. Only maps with a dark weather ask; by day everything is lit.
 * The lamps of the map are the same ones the picture is lit by, so that a bot sees whom a person would see.
 */
import { BoxFlag } from './world.js';
import type { MapDef, MapVariant } from './maps/types.js';
import type { CollisionWorld } from './world.js';
import type { Vec3 } from './math.js';

/** Cells of the memory: light changes slowly over a metre and a half. */
const CELL = 1.5;

export class Dark {
  private readonly cells = new Map<number, number>();

  constructor(private readonly map: MapDef, private readonly weather: MapVariant | undefined, private readonly world: CollisionWorld) {}

  /** 0 (only the moon) to 1 (as by day) at a place, half a body above the feet. */
  at(p: Vec3): number {
    const dark = this.weather?.dark ?? 0;
    if (!dark) return 1;
    const x = Math.floor(p.x / CELL), y = Math.floor(p.y / CELL), z = Math.floor(p.z / CELL), key = ((x + 4096) * 8192 + (z + 4096)) * 64 + (y + 16);
    let lit = this.cells.get(key);
    if (lit === undefined) {
      const at = { x: (x + 0.5) * CELL, y: p.y + 1, z: (z + 0.5) * CELL };
      lit = 0;
      for (const l of this.map.lights) {
        const dx = l.pos.x - at.x, dy = l.pos.y - at.y, dz = l.pos.z - at.z, d = Math.hypot(dx, dy, dz);
        if (d >= l.range || d < 0.01) continue;
        if (l.kind === 'spot' && l.dir) {
          const n = Math.hypot(l.dir.x, l.dir.y, l.dir.z) || 1;
          if (-(dx * l.dir.x + dy * l.dir.y + dz * l.dir.z) / (d * n) < Math.cos(Math.min(3, (l.angle ?? 1) * 1.15) / 2)) continue;
        }
        // a lamp behind a wall lights nobody
        if (this.world.raycast(at, { x: dx / d, y: dy / d, z: dz / d }, d - 0.35, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)) continue;
        lit += 1.6 * (1 - d / l.range) ** 2;
        if (lit >= 1) break;
      }
      this.cells.set(key, (lit = Math.min(1, lit)));
    }
    return 1 - dark * (1 - lit);
  }

  /** What stood in the way of the light may be gone. */
  forget(): void {
    this.cells.clear();
  }
}
