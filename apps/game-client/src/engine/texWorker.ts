/// <reference lib="webworker" />
import { camoTexture, generate } from './textures';

// Generates procedural textures off the main thread so the loading screen stays smooth.
self.onmessage = (e: MessageEvent<{ id: number; name: string; size: number; camo?: Record<string, string | number> }>) => {
  const { id, name, size, camo } = e.data;
  const t = camo ? camoTexture(camo, size) : generate(name, size);
  (self as unknown as Worker).postMessage({ id, name, tex: t }, [t.albedo.buffer, t.normal.buffer, t.orm.buffer]);
};
