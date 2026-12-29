/**
 * How much of somebody one sees at night. Only maps with a dark weather ask; by day everything is lit.
 * The lamps of the map are the same ones the picture is lit by, so that a bot sees whom a person would see.
 */
import { BoxFlag } from './world.js';
import { EMERGENCY, type MapDef, type MapVariant } from './maps/types.js';
import type { CollisionWorld } from './world.js';
import type { Vec3 } from './math.js';
import type { Machines } from './machines.js';

/** Cells of the memory: light changes slowly over a metre and a half. */
const CELL = 1.5;

export class Dark {
  private readonly cells = new Map<number, number>();

  constructor(private readonly map: MapDef, private readonly weather: MapVariant | undefined, private readonly world: CollisionWorld, private readonly machines: Machines | null = null) {}

  /** 0 (only the moon) to 1 (as by day) at a place, half a body above the feet. */
  at(p: Vec3): number {
    const dark = this.weather?.dark ?? 0;
    if (!dark) return 1;
    const x = Math.floor(p.x / CELL), y = Math.floor(p.y / CELL), z = Math.floor(p.z / CELL), key = ((x + 4096) * 8192 + (z + 4096)) * 64 + (y + 16);
    let lit = this.cells.get(key);
    const power = this.machines?.lamps ?? true;
    if (lit === undefined) {
      const at = { x: (x + 0.5) * CELL, y: p.y + 1, z: (z + 0.5) * CELL };
      lit = 0;
      for (const l of this.map.lights) {
        if ((!power && !l.battery) || (this.weather!.closed && !l.work)) continue;
        const dx = l.pos.x - at.x, dy = l.pos.y - at.y, dz = l.pos.z - at.z, d = Math.hypot(dx, dy, dz);
        if (d >= l.range || d < 0.01) continue;
        if (l.kind === 'spot' && l.dir) {
          const n = Math.hypot(l.dir.x, l.dir.y, l.dir.z) || 1;
          if (-(dx * l.dir.x + dy * l.dir.y + dz * l.dir.z) / (d * n) < Math.cos(Math.min(3, (l.angle ?? 1) * 1.15) / 2)) continue;
        }
        // a lamp behind a wall lights nobody
        if (this.world.raycast(at, { x: dx / d, y: dy / d, z: dz / d }, d - 0.35, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)) continue;
        lit += 1.6 * (power ? 1 : EMERGENCY.share) * (1 - d / l.range) ** 2;
        if (lit >= 1) break;
      }
      this.cells.set(key, (lit = Math.min(1, lit)));
    }
    // under a flare it is day wherever it reaches
    const f = lit < 1 ? this.machines?.flare() : null;
    if (f && f.k > 0.1) lit = Math.max(lit, Math.min(1, f.k) * (this.open(p, f.pos, key) ? 1 : 0.3));
    return 1 - dark * (1 - lit);
  }

  /** Whether a flare is seen from here; it wanders, so the answer holds for two seconds. */
  private open(p: Vec3, from: Vec3, key: number): boolean {
    const now = Math.floor(this.machines!.clock / 2);
    if (now !== this.since) this.seen.clear();
    this.since = now;
    let y = this.seen.get(key);
    if (y === undefined) {
      const dx = from.x - p.x, dy = from.y - p.y - 1.2, dz = from.z - p.z, d = Math.hypot(dx, dy, dz);
      this.seen.set(key, (y = !this.world.raycast({ x: p.x, y: p.y + 1.2, z: p.z }, { x: dx / d, y: dy / d, z: dz / d }, 60, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)));
    }
    return y;
  }
  private readonly seen = new Map<number, boolean>();
  private since = -1;

  /** What stood in the way of the light may be gone. */
  forget(): void {
    this.cells.clear();
  }
}
