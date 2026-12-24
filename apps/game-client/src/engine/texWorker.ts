/// <reference lib="webworker" />
import { generate } from './textures';

// Generates procedural textures off the main thread so the loading screen stays smooth.
self.onmessage = (e: MessageEvent<{ id: number; name: string; size: number }>) => {
  const { id, name, size } = e.data;
  const t = generate(name, size);
  (self as unknown as Worker).postMessage({ id, name, tex: t }, [t.albedo.buffer, t.normal.buffer, t.orm.buffer]);
};
