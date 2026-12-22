import { describe, expect, it } from 'vitest';
import { buildCollision, buildMeridianIsland, eachPlacement, layoutHash, type LibraryPiece } from '../../packages/game-core/src/index.js';

const map = buildMeridianIsland();
const lib = map.library!;
const pieces: LibraryPiece[] = [];
eachPlacement(lib, (p) => void pieces.push({ ...p }));

describe('model library on the island', () => {
  it('belongs to the current layout of rooms and walls', () => {
    // after a change to the island: npx tsx tools/world/furnish.ts
    expect(lib.layout).toBe(layoutHash(map));
  });

  it('has a hash, a material and a size for every model', () => {
    expect(new Set(lib.ids).size).toBe(lib.ids.length);
    for (const list of [lib.sha, lib.mats, lib.size]) expect(list.length).toBe(lib.ids.length);
    expect(pieces.length).toBeGreaterThan(30000);
    for (const p of pieces) expect(p.model < lib.ids.length && Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });

  it('keeps furniture inside its room', () => {
    for (const p of pieces) {
      if (p.room < 0) continue;
      const r = map.rooms![p.room]!;
      expect(p.x > r.x0 - 0.3 && p.x < r.x1 + 0.3 && p.z > r.z0 - 0.3 && p.z < r.z1 + 0.3 && p.y > r.y - 0.1 && p.y < r.y + 12, `${lib.ids[p.model]} in room ${p.room}`).toBe(true);
    }
  });

  it('never buries loot in a solid piece', () => {
    const world = buildCollision(map);
    const bare = buildCollision(buildMeridianIsland({ bare: true }));
    const stuck = (w: typeof world, p: { x: number; y: number; z: number }) => w.boxes.some((b) => !b.noCollide && p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && p.y + 0.3 > b.min.y && p.y + 0.3 < b.max.y);
    const lost = (map.loot ?? []).filter((l) => stuck(world, l.pos) && !stuck(bare, l.pos));
    expect(lost.map((l) => l.pos)).toEqual([]);
  });
});
