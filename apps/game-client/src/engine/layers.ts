import type { Material } from './babylon';

/**
 * Lays a thin layer (marks, lettering, road paint) over what lies right under it. `steps` are the
 * smallest differences the depth picture knows, so the push grows with distance just as its errors
 * do. `slope` pushes more the flatter one looks at it: only for layers over uneven ground, and
 * little, because the same push brings a layer in front of thin walls and feet.
 */
export function layOver(m: Material, steps: number, slope = 0): void {
  m.zOffsetUnits = -steps;
  m.zOffset = -slope;
}
