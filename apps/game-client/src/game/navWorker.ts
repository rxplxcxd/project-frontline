/// <reference lib="webworker" />
/** Builds the bot navigation grid of one map away from the main thread. */
import { NavGrid, buildCollision, getMap, provideLibrary, type LibraryData } from '@frontline/game-core';

self.onmessage = (e: MessageEvent<{ id: string; library?: LibraryData }>) => {
  if (e.data.library) provideLibrary(e.data.library);
  const map = getMap(e.data.id);
  const { data } = new NavGrid(buildCollision(map, true), map);
  const buffers = [...new Set(Object.values(data).filter((v) => ArrayBuffer.isView(v)).map((v) => (v as Uint8Array).buffer as ArrayBuffer))];
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(data, buffers);
};
