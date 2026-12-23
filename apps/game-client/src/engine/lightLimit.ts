import type { Material, Scene } from './babylon';
import type { QualityProfile } from './quality';

type Lit = Material & { maxSimultaneousLights: number };
const KEY = 'maxSimultaneousLights';

/** Lights that reach everything (sun or moon, muzzle flash, explosion) and the map's lamps on top of them. */
export const lightsOn = (q: Pick<QualityProfile, 'maxLights'>): number => q.maxLights + 3;

/**
 * How many lights a material reckons with, once and for all. The glTF loader would otherwise raise
 * the limit of every material in the scene to the number of lights there are, each time a model
 * arrives: phones would pay for lights their profile leaves out, and every shader built while the
 * map loaded would be the wrong one, to be built again in the middle of a fight.
 */
export function limitLights(m: Lit, n: number): void {
  delete (m as Partial<Lit>)[KEY];
  m[KEY] = n;
  Object.defineProperty(m, KEY, { configurable: true, get: () => n, set: () => {} });
}

/** Materials nobody gave a limit keep the one they were made with. */
export function holdLightLimits(scene: Scene): void {
  scene.onNewMaterialAddedObservable.add((m) => queueMicrotask(() => {
    if (KEY in m && !Object.prototype.hasOwnProperty.call(m, KEY)) limitLights(m as Lit, (m as Lit)[KEY]);
  }));
}
