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
