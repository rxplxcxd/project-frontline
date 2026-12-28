import { h } from '../dom';
import { ICONS } from '../icons';

/**
 * Medals: a steel, silver or gold plate with cut corners. Kill chains are counted in slashes of
 * the wordmark (2 to 5), the rest carries a pictogram. Icons are vector shapes on a 48 grid.
 */
const TIER = [
  { line: '#aab6c1', fill: '#1a2027', glyph: '#e9eef2', edge: '#6f7c88' },
  { line: '#aab6c1', fill: '#1a2027', glyph: '#e9eef2', edge: '#6f7c88' },
  { line: '#e6edf2', fill: '#222a32', glyph: '#ffffff', edge: '#9fb0bf' },
  { line: '#f0c468', fill: '#2a2113', glyph: '#ffe3a6', edge: '#b98a35' },
] as const;

const slashes = (n: number): string => {
  const w = 4.4, gap = 2.6, tot = n * w + (n - 1) * gap;
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = 24 - tot / 2 + i * (w + gap);
    s += `<path d="M${(x + 2.4).toFixed(1)} 14h${w}l-4.8 20h-${w}z"/>`;
  }
  return s;
};
const num = (t: string): string => `<text x="24" y="31.6" text-anchor="middle" font-family="'Barlow FL',sans-serif" font-weight="700" font-size="${t.length > 1 ? 21 : 24}">${t}</text>`;
/** Places one of the interface icons on the plate. */
const pic = (name: string, s = 24, dy = 0): string => {
  const src = ICONS[name];
  if (!src) return '';
  const vb = /viewBox="([\d.\- ]+)"/.exec(src)?.[1]?.split(' ').map(Number) ?? [0, 0, 24, 24];
  const k = s / Math.max(vb[2]!, vb[3]!);
  const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<g transform="translate(${24 - (vb[2]! * k) / 2} ${24 + dy - (vb[3]! * k) / 2}) scale(${k})">${inner}</g>`;
};
const L = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"';
const TAGPLATE = `<path ${L} d="M17 15h14v18h-14z"/><circle cx="24" cy="18.6" r="1.5"/>`;

const GLYPH: Record<string, () => string> = {
  first_blood: () => `<path d="M24 11.5c5 7 7.6 10.8 7.6 15a7.6 7.6 0 0 1-15.2 0c0-4.2 2.6-8 7.6-15z"/>`,
  headshot: () => pic('k-headshot', 27),
  double: () => slashes(2),
  triple: () => slashes(3),
  fury: () => slashes(4),
  frenzy: () => slashes(5),
  streak3: () => num('3'),
  streak5: () => num('5'),
  streak10: () => num('10'),
  longshot: () => `<circle ${L} cx="24" cy="24" r="8.4"/><path ${L} d="M24 12v5M24 31v5M12 24h5M31 24h5"/><circle cx="24" cy="24" r="1.8"/>`,
  point_blank: () => `<path ${L} d="M13 17l7 7-7 7M35 17l-7 7 7 7"/>`,
  payback: () => `<path ${L} d="M20 14l-6.5 6.5L20 27M14.5 20.5H28a6.8 6.8 0 0 1 0 13.6h-7"/>`,
  avenger: () => `<path ${L} d="M24 12l9.5 3.6V24c0 6-4 9.8-9.5 12.4C18.5 33.8 14.5 30 14.5 24v-8.4z"/><path d="M27.5 17h3.6l-7.6 14h-3.6z"/>`,
  comeback: () => `<path ${L} d="M14.5 25L24 15.5 33.5 25M14.5 34L24 24.5 33.5 34"/>`,
  survivor: () => `<path ${L} d="M11.5 25h6l3-8.5 5.5 16 3.5-7.5h7"/>`,
  airborne: () => pic('s-jump', 27),
  slide: () => pic('s-slide', 27),
  bounty: () => `<path ${L} d="M15 12.5h-3.5V16M33 12.5h3.5V16M15 35.5h-3.5V32M33 35.5h3.5V32"/>${pic('k-skull', 19)}`,
  buzzkill: () => `<path ${L} d="M12.5 18.5h9l-3 11h-6M35.5 18.5H28l-3.5 11h11"/>`,
  wallbang: () => `<path ${L} d="M20 12v8M20 28v8M28 12v8M28 28v8"/><path d="M11 22.5h19v-3.5l7 5-7 5v-3.5H11z"/>`,
  collateral: () => `<circle ${L} cx="19" cy="24" r="5"/><circle ${L} cx="31" cy="24" r="5"/><path d="M10 23h28v2H10z"/>`,
  pistol: () => pic('w-p9', 25),
  confirm: () => `${TAGPLATE}<path ${L} d="M20.5 26.5l2.5 2.5 4.5-5"/>`,
  deny: () => `${TAGPLATE}<path ${L} d="M21.2 23.7l5.6 5.6M26.8 23.7l-5.6 5.6"/>`,
  capture: () => `<path ${L} d="M16.5 35V13"/><path d="M17.5 13.5h16l-4.5 5.75 4.5 5.75h-16z"/>`,
  hill: () => pic('mode-koth', 27),
  flag_home: () => pic('mode-ctf', 27),
  flag_back: () => `<path ${L} d="M16.5 36V12"/><path d="M17.5 12.5h16v11h-16z"/><path ${L} d="M34 30a7 7 0 1 1-3-4.5M31.500 21.500v4.500H27"/>`,
  flag_stop: () => `<path ${L} d="M16.5 35V13"/><path d="M17.5 13.5h16v11h-16z"/><path ${L} d="M12 12l24 24"/>`,
  defender: () => `<path d="M24 11.5l10 3.8V24c0 6.3-4.2 10.3-10 13-5.8-2.7-10-6.7-10-13v-8.7z"/>`,
  charge_set: () => pic('c-charge', 26),
  charge_cut: () => pic('c-cut', 27),
  last_stand: () => `<circle cx="24" cy="15.5" r="3.6"/><path d="M18.5 21h11l-1.6 9.500h-7.800z"/><path ${L} d="M14 35.500h20"/>`,
  frag_out: () => pic('g-frag', 26),
  fire_hazard: () => pic('c-barrel', 27),
  house_down: () => pic('c-debris', 27),
  second_wind: () => `<path ${L} d="M12 19h16a4 4 0 1 0-4-4M12 25h21a4.2 4.2 0 1 1-4.2 4.2M12 31h10"/>`,
};

export function medalSvg(id: string, tier: number, size = 54): string {
  const t = TIER[Math.max(1, Math.min(3, tier))]!;
  const g = GLYPH[id]?.() ?? num('1');
  // wings on the best tier, a double rim on the second
  const extra = tier >= 3 ? `<path d="M4.5 20.5L.8 24l3.7 3.5zM43.5 20.5l3.7 3.5-3.7 3.5z" fill="${t.line}"/><path d="M9.5 37.5v-24l4-4h25v24l-4 4z" fill="none" stroke="${t.edge}" stroke-width="1"/>`
    : tier === 2 ? `<path d="M9.5 37.5v-24l4-4h25v24l-4 4z" fill="none" stroke="${t.edge}" stroke-width="1"/>` : '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path d="M6.5 40.5V12l5.5-5.5h29.5V36l-5.5 4.5z" fill="${t.fill}" fill-opacity=".92" stroke="${t.line}" stroke-width="1.8"/>${extra}<g fill="${t.glyph}" color="${t.glyph}">${g}</g></svg>`;
}

export function medalEl(id: string, tier: number, size = 54): HTMLElement {
  return h('span', { class: `medal-ic t${tier}`, html: medalSvg(id, tier, size) });
}
