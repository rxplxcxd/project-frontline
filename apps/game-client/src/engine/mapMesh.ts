import { Mesh, type Scene } from './babylon';

/**
 * A mesh for a stretch of the map: a row of walls, a road, a side of the horizon. Such things are long
 * and flat, and the engine's usual test with a ball around them would count them as in view nearly always,
 * even behind one's back. This one is tested with its box as well.
 */
export function mapMesh(name: string, scene: Scene): Mesh {
  const m = new Mesh(name, scene);
  m.cullingStrategy = Mesh.CULLINGSTRATEGY_STANDARD;
  return m;
}

/**
 * Lets go of the second copy of a mesh's corners. The engine keeps one in ordinary memory next to the
 * one in graphics memory, to rebuild it after a lost graphics context (we start again instead, see
 * core/revive.ts) and for reading it back. Not for meshes whose corners are read or changed later.
 */
export function settle<T extends Mesh>(m: T): T {
  m.geometry?.clearCachedData();
  return m;
}
