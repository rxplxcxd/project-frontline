import type { Cosmetic } from '@frontline/game-core';
import { h } from './dom';
import { ICONS } from './icons';

/** The pattern of a camo: the very picture that lies on the weapon. */
const camoCss = (c: Cosmetic, size: string): string => `url("${import.meta.env.BASE_URL}assets/camos/${c.id.replace('camo_', '')}.webp") 30% 40%/${size} ${c.params.a}`;

/** What an item of the armory looks like, as a CSS background. */
export function swatchCss(c: Cosmetic): string {
  if (c.kind === 'camo') return camoCss(c, 'cover');
  if (c.kind === 'card') return `linear-gradient(120deg, ${c.params.a}, ${c.params.b})`;
  if (c.kind === 'charm') return `radial-gradient(circle at 50% 50%, ${c.params.color} 14%, transparent 15%), #151c25`;
  return 'linear-gradient(135deg, #1a2430, #0f151c)';
}

/** The weapon in the colours of a camo. */
export function camoPicture(weapon: string, c: Cosmetic): HTMLElement {
  const el = h('span', { class: 'rw-camo' });
  // about as large on the drawing as on the real one
  el.style.background = camoCss(c, '62%');
  const url = `url("data:image/svg+xml,${encodeURIComponent((ICONS[`w-${weapon}`] ?? '').replace(/opacity="[\d.]+"/g, ''))}")`;
  el.style.setProperty('-webkit-mask-image', url);
  el.style.setProperty('mask-image', url);
  return el;
}
