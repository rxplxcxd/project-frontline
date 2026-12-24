import { LIBRARY_FILES, provideLibrary, wantsLibrary, type LibraryData } from '@frontline/game-core';
import { getUnpacked } from '../core/files';

const running = new Map<string, Promise<void>>();

/** Fetches what a large map is built from besides the program; before that `getMap` cannot build it. Safe to call often. */
export function fetchMap(id: string): Promise<void> {
  if (!wantsLibrary(id)) return Promise.resolve();
  let p = running.get(id);
  if (!p) {
    p = getUnpacked(`${import.meta.env.BASE_URL}assets/maps/${id}.library.gz?${LIBRARY_FILES[id]!.key}`)
      .then((b) => provideLibrary(JSON.parse(new TextDecoder().decode(b)) as LibraryData))
      .finally(() => running.delete(id));
    running.set(id, p);
  }
  return p;
}
