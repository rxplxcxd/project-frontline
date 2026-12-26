/**
 * The game's engine without a browser and without a graphics card: enough to load our real models and to
 * let the real client code put them together, so that tests can measure what comes out.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { MeshoptDecoder } from 'meshoptimizer';
import { FreeCamera, MeshoptCompression, Scene, Vector3 } from '../../apps/game-client/src/engine/babylon';

export const PUBLIC = join(fileURLToPath(new URL('../../apps/game-client/public/', import.meta.url)), '/');

/** Files of the game come from the disk. */
const online = globalThis.fetch;
const disk: typeof fetch = async (url, o) => (typeof url === 'string' && url.startsWith(PUBLIC) ? new Response(readFileSync(url)) : online(url, o));

/** A canvas nobody looks at. */
class BlankCanvas {
  constructor(public width: number, public height: number) {}
  getContext(): unknown {
    const nothing: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), set: () => true, apply: () => nothing });
    return nothing;
  }
}

export async function headlessScene(width: number, height: number): Promise<{ scene: Scene; camera: FreeCamera; resize: (w: number, h: number) => void }> {
  const g = globalThis as Record<string, unknown>;
  g.fetch = disk;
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
  const camera = new FreeCamera('eye', Vector3.Zero(), scene);
  const size = { w: width, h: height };
  engine.getRenderWidth = () => size.w;
  engine.getRenderHeight = () => size.h;
  return { scene, camera, resize: (w, h) => Object.assign(size, { w, h }) };
}
