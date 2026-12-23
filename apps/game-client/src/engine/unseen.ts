import type { Scene } from './babylon';

/**
 * Work on a material that nothing wears yet. Each texture or switch the engine sets on a material makes
 * it go through every surface of the map to see whether that surface needs another shader: some
 * milliseconds a time, and a copy of a material sets a dozen. For a material not in use there is nothing
 * to find. (The public switch of the engine is no help: on its way back it marks every material.)
 */
export function unseen<T>(scene: Scene, work: () => T): T {
  const s = scene as unknown as { _blockMaterialDirtyMechanism: boolean }, was = s._blockMaterialDirtyMechanism;
  s._blockMaterialDirtyMechanism = true;
  try {
    return work();
  } finally {
    s._blockMaterialDirtyMechanism = was;
  }
}
