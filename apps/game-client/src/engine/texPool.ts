import type { TexSet } from './textures';
import { camoTexture, generate } from './textures';

/** Small worker pool for procedural texture generation (falls back to main thread). */
export class TexPool {
  private workers: Worker[] = [];
  private next = 0;
  private seq = 1;
  private pending = new Map<number, (t: TexSet) => void>();

  private started = false;

  constructor(private count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))) {}

  /** With the first picture: most maps have nothing left to paint. */
  private start(): void {
    this.started = true;
    try {
      for (let i = 0; i < this.count; i++) {
        const w = new Worker(new URL('./texWorker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<{ id: number; tex: TexSet }>) => {
          const cb = this.pending.get(e.data.id);
          this.pending.delete(e.data.id);
          cb?.(e.data.tex);
        };
        this.workers.push(w);
      }
    } catch {
      this.workers = [];
    }
  }

  get(name: string, size: number, camo?: Record<string, string | number>): Promise<TexSet> {
    if (!this.started) this.start();
    if (!this.workers.length) return Promise.resolve(camo ? camoTexture(camo, size) : generate(name, size));
    const id = this.seq++;
    return new Promise((res) => {
      this.pending.set(id, res);
      this.workers[this.next++ % this.workers.length]!.postMessage({ id, name, size, camo });
    });
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }
}
