import { getMap, hasNav, provideNav, unpackNav, type NavData } from '@frontline/game-core';
import { getUnpacked } from '../core/files';
import { fetchMap } from './mapFiles';

const running = new Map<string, Promise<void>>();

/**
 * The bots' ways through a large map. They ship with the game, worked out beforehand (tools/nav);
 * should the file be missing or belong to another version of the map, a worker does the work.
 * Small maps take a moment and build theirs on first use. Safe to call often; resolves when the
 * bots can walk.
 */
export async function prepareNav(mapId: string): Promise<void> {
  await fetchMap(mapId);
  const map = getMap(mapId);
  if (hasNav(mapId) || !map.terrain) return;
  let p = running.get(mapId);
  if (!p) {
    provideNav(mapId, null);
    p = getUnpacked(`${import.meta.env.BASE_URL}assets/nav/${mapId}.nav.gz`)
      .then((file) => unpackNav(file, map) ?? Promise.reject(new Error('made for another version of the map')))
      .catch((e) => (console.warn('[nav] no file, working it out:', e), build(mapId)))
      .then((data) => {
        provideNav(mapId, data);
        running.delete(mapId);
      });
    running.set(mapId, p);
  }
  return p;
}

/** Undefined when no worker can do it: the grid is then built where it is needed first. */
function build(mapId: string): Promise<NavData | undefined> {
  return new Promise((done) => {
    try {
      const w = new Worker(new URL('./navWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<NavData>) => (w.terminate(), done(e.data));
      w.onerror = (e) => (console.warn('[nav] worker failed, building on the main thread:', e.message), w.terminate(), done(undefined));
      w.postMessage({ id: mapId, library: getMap(mapId).library });
    } catch (e) {
      console.warn('[nav] no worker:', e);
      done(undefined);
    }
  });
}
