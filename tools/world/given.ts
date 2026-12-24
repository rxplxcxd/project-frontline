/**
 * The furniture of large maps for Node: importing this hands the game core the files the client fetches
 * (packages/game-core/src/maps/library.ts), so that `getMap('meridian_island')` works in tools and tests.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { LIBRARY_FILES, provideLibrary, wantsLibrary, type LibraryData } from '../../packages/game-core/src/index.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const libraryPath = (map: string): string => join(ROOT, 'apps/game-client/public/assets/maps', `${map}.library.gz`);

/** Writes a map's furniture and returns what the code has to know of it. */
export function writeLibrary(d: LibraryData): { layout: string; key: string; bytes: number } {
  const text = JSON.stringify(d), packed = gzipSync(text, { level: 9 });
  // no time stamp in the file: the same furniture gives the same bytes
  packed.fill(0, 4, 8);
  writeFileSync(libraryPath(d.map), packed);
  return { layout: d.layout, key: createHash('sha256').update(text).digest('hex').slice(0, 8), bytes: packed.length };
}

for (const map of Object.keys(LIBRARY_FILES)) {
  if (!wantsLibrary(map)) continue;
  try {
    provideLibrary(JSON.parse(gunzipSync(readFileSync(libraryPath(map))).toString('utf8')) as LibraryData);
  } catch (e) {
    // a tool that is about to write the file has to be able to start without it
    console.warn(`[given] ${map}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
