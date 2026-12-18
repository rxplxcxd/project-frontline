/** Tiny DOM helpers – the UI is plain DOM/CSS on top of the canvas. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Cached text setter (avoids layout churn every frame). */
export function setText(el: HTMLElement, v: string): void {
  if (el.textContent !== v) el.textContent = v;
}

export function toast(text: string, kind: '' | 'gold' = '', ms = 3200): void {
  let host = document.querySelector('.toasts') as HTMLElement | null;
  if (!host) {
    host = h('div', { class: 'toasts' });
    document.getElementById('ui')!.appendChild(host);
  }
  const t = h('div', { class: `toast ${kind}` }, text);
  host.appendChild(t);
  setTimeout(() => {
    t.style.transition = 'opacity .4s';
    t.style.opacity = '0';
    setTimeout(() => t.remove(), 450);
  }, ms);
}

export function factionBadge(f: { colors: { primary: string; accent: string }; emblem: { glyph: string }; short: string }, showName = true): HTMLElement {
  return h('span', { class: 'faction-badge' }, h('span', { class: 'em', style: { background: `linear-gradient(135deg, ${f.colors.primary}, ${f.colors.accent}55)` } }, f.emblem.glyph), showName ? f.short : null);
}

export const MEDAL_ICONS: Record<string, string> = {};

/** Procedural medal icon (SVG) – shape by tier, glyph from name. */
export function medalSvg(id: string, tier: number, size = 54): string {
  const col = tier === 3 ? '#f4c35a' : tier === 2 ? '#c9d6e3' : '#d79b5a';
  const glyphs: Record<string, string> = {
    headshot: '◎', first_blood: '1', double: '2', triple: '3', fury: '4', frenzy: '5', streak3: '3', streak5: '5', streak10: '10', longshot: '⟶', point_blank: '•', payback: '↺', avenger: '⛨', comeback: '↑', survivor: '♥', airborne: '✈', slide: '⤳', bounty: '$', buzzkill: '✕', wallbang: '▦', collateral: '⁂', pistol: 'P', confirm: '✓', deny: '⊘', capture: '⚑', defender: '⛨', second_wind: '≋',
  };
  const g = glyphs[id] ?? '★';
  const shape = tier === 3
    ? `<polygon points="27,2 33,19 51,19 37,30 42,48 27,37 12,48 17,30 3,19 21,19" fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="2"/>`
    : tier === 2
      ? `<polygon points="27,3 49,15 49,39 27,51 5,39 5,15" fill="${col}" fill-opacity=".16" stroke="${col}" stroke-width="2"/>`
      : `<circle cx="27" cy="27" r="22" fill="${col}" fill-opacity=".14" stroke="${col}" stroke-width="2"/>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 54 54">${shape}<text x="27" y="${g.length > 1 ? 32 : 34}" text-anchor="middle" font-family="system-ui" font-weight="800" font-size="${g.length > 1 ? 14 : 20}" fill="${col}">${g}</text></svg>`;
}
