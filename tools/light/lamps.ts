/**
 * Suggests ceiling lamps for enclosed places of a map that no lamp reaches:
 *
 *   npx tsx tools/light/lamps.ts <map> [spacing m]
 *
 * Prints x, y (just under the ceiling), z, room height and the distance to the next wall. The good
 * ones go into the map's light list by hand, where each room gets the lamp that suits it.
 */
import { buildCollision, getMap } from '../../packages/game-core/src/index';
import '../world/given';
import { SolidGrid } from '../../apps/game-client/src/engine/world/layout';

const [id = 'blackwater', gap = '6.5'] = process.argv.slice(2);
const m = getMap(id), w = buildCollision(m), g = new SolidGrid(m.boxes, m.containers), b = m.bounds, S = +gap;
type P = { x: number; y: number; z: number };
const cs: (P & { top: number; clear: number })[] = [];
for (let x = Math.ceil(b.min.x) + 0.5; x < b.max.x; x += 1)
  for (let z = Math.ceil(b.min.z) + 0.5; z < b.max.z; z += 1) {
    let top = 0, was = false;
    for (let y = 22; y > Math.max(b.min.y, m.waterY); y -= 0.1) {
      const solid = g.at(x, y, z);
      if (was && !solid) top = y + 0.1;
      if (!was && solid && top && top - y > 2.1 && top - y < 9) {
        const ly = Math.min(y + 2, top - 0.3);
        let clear = 99, walls = 0;
        for (let a = 0; a < 16; a++) {
          const h = w.raycast({ x, y: ly, z }, { x: Math.cos((a * Math.PI) / 8), y: 0, z: Math.sin((a * Math.PI) / 8) }, 14, 3);
          if (h) (walls++, (clear = Math.min(clear, h.t)));
        }
        if (walls >= 11) cs.push({ x, y, z, top, clear });
      }
      was = solid;
    }
  }
const los = (a: P, c: P): boolean => {
  const L = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z);
  return L < 0.1 || !w.raycast(a, { x: (c.x - a.x) / L, y: (c.y - a.y) / L, z: (c.z - a.z) / L }, L - 0.05, 3);
};
cs.sort((a, c) => c.clear - a.clear);
const lit: P[] = m.lights.map((l) => ({ ...l.pos }));
for (const c of cs) {
  if (c.clear < 0.8) continue;
  const p = { x: c.x, y: c.top - 0.3, z: c.z }, q = { x: c.x, y: c.y + 1.5, z: c.z };
  if (lit.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < S && Math.abs(h.y - p.y) < 3.5 && (los(h, p) || los(h, q)))) continue;
  lit.push(p);
  console.log(`x ${p.x}  y ${p.y.toFixed(2)}  z ${p.z}  height ${(c.top - c.y).toFixed(1)}  wall ${c.clear.toFixed(1)}  floor ${c.y.toFixed(1)}`);
}
