/// <reference lib="webworker" />
/** Builds the bot navigation grid of one map away from the main thread. */
import { NavGrid, buildCollision, getMap } from '@frontline/game-core';

self.onmessage = (e: MessageEvent<string>) => {
  const map = getMap(e.data);
  const data = new NavGrid(buildCollision(map), map).toData();
  const buffers = [...new Set(Object.values(data).filter((v) => ArrayBuffer.isView(v)).map((v) => (v as Uint8Array).buffer as ArrayBuffer))];
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(data, buffers);
};
