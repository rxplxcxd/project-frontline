import type { Cosmetic } from '@frontline/game-core';

/** The pattern of a camo as a CSS background. */
export function camoCss(c: Cosmetic): string {
  const a = String(c.params.a), b = String(c.params.b), d = String(c.params.c);
  switch (c.params.pattern) {
    case 'digital': return `conic-gradient(${a} 0 25%, ${b} 0 50%, ${d} 0 75%, ${a} 0) 0 0/12px 12px`;
    case 'stripe': return `repeating-linear-gradient(60deg, ${a} 0 6px, ${b} 6px 10px, ${d} 10px 14px)`;
    case 'metal': return `linear-gradient(135deg, ${d}, ${b} 40%, ${a} 60%, ${d})`;
    case 'two': return `linear-gradient(135deg, ${a} 50%, ${d} 50%)`;
    case 'weave': return `repeating-linear-gradient(45deg, ${a} 0 3px, ${b} 3px 6px), ${a}`;
    case 'wave': return `radial-gradient(circle at 30% 120%, ${a} 30%, transparent 31%), radial-gradient(circle at 70% -20%, ${b} 30%, transparent 31%), ${d}`;
    case 'marble': return `linear-gradient(115deg, ${a} 40%, ${d} 42%, ${a} 44%, ${b} 70%, ${a})`;
    default: return `radial-gradient(circle at 30% 30%, ${b} 18%, transparent 19%), radial-gradient(circle at 70% 60%, ${d} 22%, transparent 23%), ${a}`;
  }
}

/** What an item of the armory looks like, as a CSS background. */
export function swatchCss(c: Cosmetic): string {
  if (c.kind === 'camo') return camoCss(c);
  if (c.kind === 'card') return `linear-gradient(120deg, ${c.params.a}, ${c.params.b})`;
  if (c.kind === 'charm') return `radial-gradient(circle at 50% 50%, ${c.params.color} 14%, transparent 15%), #151c25`;
  return 'linear-gradient(135deg, #1a2430, #0f151c)';
}
