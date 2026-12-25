/** Turns placed pieces into the generated game data (see packages/game-core/src/maps/library.ts). */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutHash, type LibraryData, type MapDef } from '../../packages/game-core/src/index.js';
import { breaksOf } from './breaks.js';
import { ROOT, type Item } from './catalog.js';
import type { Placed } from './space.js';

/** What a piece sounds and splinters like when it is hit. */
export function surfaceOf(i: Item): string {
  const n = i.name, g = i.group;
  if (/^Nature\/(?!Rocks)|tree|shrub|stump|timber|log_|wooden|wood_|barrel_0|crate|bookshelf|desk|cabinet|dining|table|sofa|chair|bed/.test(`${n} ${g}`) && !/metal|steel|boulder/.test(n)) return 'wood';
  if (/rock|boulder|cliff|stone|concrete|rubble|brick|statue|statue|cement/.test(n)) return 'concrete';
  if (/sofa|chair|bed|mattress|cushion|curtain|bag|pack|tent|tarp|sandbag/.test(n)) return 'carpet';
  if (/wc|basin|bath|sink|shower/.test(n)) return 'tile';
  if (/ph_/.test(i.id) && /Furniture/.test(g)) return 'wood';
  return 'metal';
}

export function encode(map: MapDef, all: Placed[]): LibraryData {
  for (const p of all) if (p.it.standIn) [p.it, p.v] = [p.it.standIn, 0];
  const ids = [...new Set(all.map((p) => p.it.id))].sort(), index = new Map(ids.map((id, i) => [id, i])), item = new Map(all.map((p) => [p.it.id, p.it]));
  const sha = ids.map((id) => createHash('sha256').update(readFileSync(join(ROOT, `apps/game-client/public/assets/lib/${id}.glb`))).digest('hex').slice(0, 8));
  const solids: Record<string, number[][][]> = {};
  for (const p of all) if (p.solid) solids[index.get(p.it.id)!] ??= p.it.v.map((v) => v.c.map((b) => b.map((x) => Math.round(x * 100))));
  const mats = ids.map((id) => surfaceOf(item.get(id)!));
  all.sort((a, b) => a.room - b.room || index.get(a.it.id)! - index.get(b.it.id)! || a.x - b.x || a.z - b.z);
  const cm = (v: number) => Math.round(v * 100);
  const items: number[] = [];
  let lx = 0, ly = 0, lz = 0;
  for (const p of all) {
    // positions as differences: the file stays small
    const x = cm(p.x), y = cm(p.y), z = cm(p.z);
    items.push(index.get(p.it.id)!, p.v + (p.lay << 5) + (p.solid ? 128 : 0), x - lx, y - ly, z - lz, p.rot, p.room);
    [lx, ly, lz] = [x, y, z];
  }
  return {
    map: map.id, layout: layoutHash(map), ids, sha, mats,
    size: ids.map((id) => cm(Math.max(...item.get(id)!.v.flatMap((v) => v.d)))),
    dims: ids.map((id) => item.get(id)!.v.map((v) => v.d.map(cm))),
    breaks: ids.map((id) => breaksOf(item.get(id)!)),
    solids, items,
  };
}
