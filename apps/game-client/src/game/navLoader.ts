import { getMap, hasNav, provideNav, type NavData } from '@frontline/game-core';

const running = new Map<string, Promise<void>>();

/**
 * Starts the navigation build of a large map in a worker (small maps take milliseconds and build
 * on first use). Safe to call often. If the worker cannot run, the grid is built on the main
 * thread as before.
 */
export function prepareNav(mapId: string): Promise<void> {
  if (hasNav(mapId) || !getMap(mapId).terrain) return Promise.resolve();
  let p = running.get(mapId);
  if (!p) {
    p = new Promise<void>((done) => {
      const end = (data?: NavData) => {
        provideNav(mapId, data);
        running.delete(mapId);
        done();
      };
      try {
        const w = new Worker(new URL('./navWorker.ts', import.meta.url), { type: 'module' });
        provideNav(mapId, null);
        w.onmessage = (e: MessageEvent<NavData>) => (w.terminate(), end(e.data));
        w.onerror = (e) => (console.warn('[nav] worker failed, building on the main thread:', e.message), w.terminate(), end());
        w.postMessage(mapId);
      } catch (e) {
        console.warn('[nav] no worker:', e);
        end();
      }
    });
    running.set(mapId, p);
  }
  return p;
}
