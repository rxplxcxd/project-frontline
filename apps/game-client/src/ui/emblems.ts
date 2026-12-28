import { type FACTIONS } from '@frontline/game-core';
import { h } from './dom';

type Faction = (typeof FACTIONS)[string];

/** One pictogram per emblem shape, drawn on a 24 grid with a single colour. */
export const SHAPE: Record<Faction['emblem']['shape'], string> = {
  shield: '<path d="M12 2.5l8 2.8v6.2c0 5-3.4 8.2-8 10.2-4.6-2-8-5.2-8-10.2V5.3z"/><path class="k" d="M12 6l1.6 3.6 3.9.4-2.9 2.6.8 3.8L12 14.5l-3.4 1.9.8-3.8L6.500 10l3.900-.4z"/>',
  crown: '<path d="M3 7l4.700 3.400L12 4l4.300 6.400L21 7l-1.700 9.500H4.700zM4.700 18h14.600v2.200H4.700z"/>',
  star: '<path d="M12 2.400l2.800 6.300 6.800.7-5.100 4.500 1.500 6.700-6-3.500-6 3.500 1.500-6.700-5.100-4.500 6.800-.7z"/>',
  hex: '<path fill-rule="evenodd" d="M12 2l8.700 5v10L12 22l-8.700-5V7zm0 3.300L6.200 8.700v6.600L12 18.700l5.800-3.400V8.700z"/><path d="M12 8.200l3.300 1.900v3.800L12 15.800l-3.300-1.900v-3.800z"/>',
  anchor: '<path fill-rule="evenodd" d="M12 2a3 3 0 0 1 1.200 5.750V9.500h3.300v2.200h-3.300v7.500c2.900-.5 4.800-2.200 5.300-4.700l-1.700.6 2.400-4.300 2.300 4.300-1.200-.3C19.600 19.300 16.500 21.900 12 22c-4.500-.1-7.600-2.700-8.300-7.200l-1.200.3 2.300-4.300 2.400 4.300-1.700-.6c.5 2.500 2.400 4.200 5.300 4.700v-7.500H7.500V9.500h3.300V7.750A3 3 0 0 1 12 2zm0 1.900a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200z"/>',
  wave: '<path d="M2 9.500c3.300 0 3.300-3.500 6.700-3.500S12 9.500 15.300 9.500 18.700 7 22 6.500v3c-3.300.5-3.300 3-6.700 3S12 9 8.700 9 5.300 12.500 2 12.500zM2 15.500c3.300 0 3.300-3.500 6.700-3.500s3.300 3.500 6.600 3.500 3.400-2.500 6.700-3v3c-3.300.5-3.300 3-6.700 3S12 15 8.700 15 5.300 18.500 2 18.500z"/>',
  chevron: '<path d="M12 3l9.500 9.500v4.600L12 7.600l-9.500 9.500v-4.600zM12 11.500l6 6V21l-6-6-6 6v-3.500z"/>',
  compass: '<path d="M12 1.500l2.400 8.100 8.100 2.400-8.100 2.400L12 22.500l-2.400-8.100L1.500 12l8.100-2.400z"/><path d="M5.200 5.200l4 2.100-1.900 1.900zM18.800 5.200l-2.100 4-1.900-1.900zM18.800 18.800l-4-2.100 1.900-1.900zM5.200 18.800l2.100-4 1.900 1.900z"/>',
  diamond: '<path fill-rule="evenodd" d="M12 1.800L22.200 12 12 22.200 1.800 12zm0 3.700L5.500 12l6.500 6.500 6.500-6.500z"/><path d="M12 8.600l3.400 3.400-3.400 3.400L8.600 12z"/>',
} as Record<Faction['emblem']['shape'], string>;

/** Faction plate: cut corners in the faction's colour with its pictogram. */
export function emblem(f: Faction, cls = ''): HTMLElement {
  const el = h('span', { class: `emb ${cls}`, 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" fill="currentColor">${SHAPE[f.emblem.shape] ?? SHAPE.shield}</svg>` });
  el.style.setProperty('--f1', f.colors.primary);
  el.style.setProperty('--f2', f.colors.accent);
  return el;
}

/** Emblem and short name. */
export function factionBadge(f: Faction, showName = true): HTMLElement {
  return h('span', { class: 'faction-badge' }, emblem(f), showName ? f.short : null);
}
