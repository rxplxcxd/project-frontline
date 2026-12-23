import type { Material } from './babylon';

/**
 * A copy of a material that goes on using the pictures of its original.
 *
 * The engine's own `clone` brings a texture of its own for every slot. Whoever throws the copy away
 * would have to throw those away as well: until the last of them is gone the picture stays on the
 * graphics card, also when the map it belonged to is long down. So the copy is thrown away with
 * `dispose(false, false)` and the pictures belong to the original alone.
 */
export function copyMaterial<T extends Material>(m: T, name: string): T {
  const all = m.getActiveTextures();
  for (const t of all) t.clone = () => t;
  try {
    return m.clone(name) as T;
  } finally {
    // uncovers the method of the class again
    for (const t of all) delete (t as { clone?: unknown }).clone;
  }
}
