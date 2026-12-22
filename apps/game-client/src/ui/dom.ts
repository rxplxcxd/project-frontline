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
