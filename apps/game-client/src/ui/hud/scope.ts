import { h } from '../dom';

/**
 * What a sniper scope shows: a wide, clear circle and a fine reticle. Every line has a pale edge, so it can be
 * read on a dark hall as well as against the sky. One unit is a hundredth of the circle's radius.
 */
const line = (x0: number, y0: number, x1: number, y1: number): string => `M${x0} ${y0}L${x1} ${y1}`;
const three = (f: (x: number, y: number) => string): string => f(1, 0) + f(-1, 0) + f(0, 1);

const FINE = three((x, y) => line(x * 3.4, y * 3.4, x * 60, y * 60)) + line(0, -3.4, 0, -97);
const TICKS = three((x, y) => [12, 24, 36, 48].map((d, i) => {
  const l = i % 2 ? 2.6 : 1.5;
  return line(x * d - y * l, y * d - x * l, x * d + y * l, y * d + x * l);
}).join(''));
const POSTS = three((x, y) => line(x * 60, y * 60, x * 97, y * 97));

export function scopeView(): HTMLElement {
  const el = h('div', { class: 'scope' }), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-100 -100 200 200');
  svg.innerHTML = `<path class="e" d="${FINE}${TICKS}"/><path class="e p" d="${POSTS}"/><path d="${FINE}${TICKS}"/><path class="p" d="${POSTS}"/><circle class="g" r="2.7"/><circle class="d" r="1"/>`;
  el.appendChild(svg);
  return el;
}
