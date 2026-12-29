/**
 * Works out the navigation grid of a large map beforehand and puts it next to the game's files.
 *
 *   npx tsx tools/nav/build.ts [meridian_island …]
 *
 * Needed again whenever something solid of the map changes; tests/unit/nav-file.test.ts says so.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildCollision, getMap, NavGrid, navStamp, packNav } from '../../packages/game-core/src/index';
import '../world/given';

const maps = process.argv.slice(2);
mkdirSync('apps/game-client/public/assets/nav', { recursive: true });
for (const id of maps.length ? maps : ['meridian_island']) {
  const map = getMap(id), t = performance.now(), grid = new NavGrid(buildCollision(map, true), map), raw = packNav(grid.data, navStamp(map)), file = `apps/game-client/public/assets/nav/${id}.nav.gz`;
  const packed = gzipSync(raw, { level: 9 });
  // no time stamp in the file: the same map gives the same bytes
  packed.fill(0, 4, 8);
  writeFileSync(file, packed);
  console.log(`${file}: ${grid.size} places, ${(raw.length / 1048576).toFixed(1)} MB, packed ${(packed.length / 1048576).toFixed(2)} MB, ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
