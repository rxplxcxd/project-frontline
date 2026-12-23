/**
 * The game's engine without a browser and without a graphics card: enough to load our real models and to
 * let the real client code put them together, so that tests can measure what comes out.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { MeshoptDecoder } from 'meshoptimizer';
import { Camera, MeshoptCompression, Scene, Vector3 } from '../../apps/game-client/src/engine/babylon';

export const PUBLIC = join(fileURLToPath(new URL('../../apps/game-client/public/', import.meta.url)), '/');

/** Reads from the disk what the browser would fetch. */
class DiskRequest {
  static readonly DONE = 4;
  readyState = 0;
  status = 0;
  statusText = '';
  responseType = '';
  response: ArrayBuffer | string | null = null;
  responseText = '';
  responseURL = '';
  timeout = 0;
  private url = '';
  private on: [string, (e: unknown) => void][] = [];
  addEventListener(t: string, f: (e: unknown) => void): void {
    this.on.push([t, f]);
  }
  removeEventListener(t: string, f: (e: unknown) => void): void {
    this.on = this.on.filter(([a, b]) => a !== t || b !== f);
  }
  setRequestHeader(): void {}
  getResponseHeader(): string | null {
    return null;
  }
  abort(): void {}
  open(_m: string, url: string): void {
    this.url = this.responseURL = url;
    this.readyState = 1;
  }
  send(): void {
    setTimeout(() => {
      const b = readFileSync(this.url);
      this.response = this.responseType === 'arraybuffer' ? (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) : b.toString();
      if (this.responseType !== 'arraybuffer') this.responseText = b.toString();
      this.status = 200;
      this.readyState = 4;
      for (const t of ['readystatechange', 'loadend']) for (const [a, f] of [...this.on]) if (a === t) f({});
    });
  }
}

/** A canvas nobody looks at. */
class BlankCanvas {
  constructor(public width: number, public height: number) {}
  getContext(): unknown {
    const nothing: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), set: () => true, apply: () => nothing });
    return nothing;
  }
}

export async function headlessScene(width: number, height: number): Promise<{ scene: Scene; camera: Camera; resize: (w: number, h: number) => void }> {
  const g = globalThis as Record<string, unknown>;
  g.XMLHttpRequest ??= DiskRequest;
  g.OffscreenCanvas ??= BlankCanvas;
  await MeshoptDecoder.ready;
  Object.defineProperty(MeshoptCompression, 'Default', {
    configurable: true,
    get: () => ({
      decodeGltfBufferAsync: async (source: Uint8Array, count: number, stride: number, mode: string, filter?: string) => {
        const out = new Uint8Array(count * stride);
        MeshoptDecoder.decodeGltfBuffer(out, count, stride, source, mode as 'ATTRIBUTES', filter as 'NONE');
        return out;
      },
    }),
  });
  const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 });
  const scene = new Scene(engine);
  const camera = new Camera('eye', Vector3.Zero(), scene);
  const size = { w: width, h: height };
  engine.getRenderWidth = () => size.w;
  engine.getRenderHeight = () => size.h;
  return { scene, camera, resize: (w, h) => Object.assign(size, { w, h }) };
}
