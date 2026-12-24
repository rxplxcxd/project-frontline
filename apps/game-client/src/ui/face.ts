import { personBy } from '@frontline/game-core';
import { h } from './dom';

/** The portrait of somebody (`personOf`), made by blender/people/portraits.py: head and shoulders without a background. */
export function face(person: string): HTMLElement {
  const img = h('img', { src: `${import.meta.env.BASE_URL}assets/people/face/${person}.webp`, alt: '', draggable: 'false', decoding: 'async' });
  const el = h('span', { class: 'face', role: 'img', 'aria-label': personBy(person).name }, img);
  // without a connection the plate stays empty instead of showing a torn picture
  img.addEventListener('error', () => img.remove());
  return el;
}
