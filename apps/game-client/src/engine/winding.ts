/**
 * Which way round the corners of a triangle run decides which of its sides is drawn. glTF files
 * run the other way round than the engine; the loader leaves them so and makes a note at the mesh.
 * That is fine while the mesh itself is drawn, yet everything the game builds from its triangles
 * (merged furniture, broken parts, cut trees) loses the note and shows its insides.
 *
 * So models are brought to the engine's own order once, when they are loaded.
 */
import { Material, type Matrix, type Mesh } from './babylon';

/** Swaps two corners of every triangle. */
export function turned<T extends ArrayLike<number> & { slice(): T }>(idx: T): T {
  const o = idx.slice() as T & { [i: number]: number };
  for (let t = 0; t + 2 < o.length; t += 3) {
    const x = o[t + 1]!;
    o[t + 1] = o[t + 2]!;
    o[t + 2] = x;
  }
  return o;
}

/**
 * Bakes a place into the vertices of a loaded mesh and brings its triangles to the engine's order.
 * The mesh gets a list of corners of its own first: parts of a file may share one list, and baking
 * a mirrored place turns that list round where it lies, for every part that uses it.
 */
export function bakeOwn(m: Mesh, place: Matrix): void {
  const idx = m.getIndices() as Uint32Array | null;
  if (idx) m.setIndices(idx.slice(), null, false, true);
  m.bakeTransformIntoVertices(place);
  if (m.sideOrientation === Material.CounterClockWiseSideOrientation) return;
  const now = m.getIndices() as Uint32Array | null;
  if (now) m.setIndices(turned(now), null, false, true);
  m.sideOrientation = Material.CounterClockWiseSideOrientation;
}
