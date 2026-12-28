/**
 * The sounds of the weapons, cut and layered from recordings of real ones into one file (tools/audio/guns.py; public/audio/guns/SOURCE.md).
 * Every clip takes the place of the synthesised stand-in with the same name in the bank of the audio engine: `shot_kv7`, `far_kv7`,
 * `sup_kv7`, `magin_kv7` ... Until the file is there, or if it cannot be had, the stand-ins play.
 */
import BANK from '../content/gunSounds.json';
import type { Clips } from './clipBank';

export const GUN_CLIPS = (BANK as unknown as { clips: Clips }).clips;

/** How much of the near and of the far recording one hears at a distance (m): the crack dies away first, the rumble stays. */
export function nearFar(dist: number, from = 28, to = 95): [near: number, far: number] {
  const k = Math.max(0, Math.min(1, (dist - from) / (to - from)));
  return [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
}
