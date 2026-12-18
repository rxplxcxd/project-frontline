/**
 * Inline SVG icons (CC0, Nieobie "Game Icon Pack", see ui/icons/SOURCE.md). Inlined rather than
 * loaded so they draw on the first frame, offline, and take the text colour (`currentColor`).
 */
const files = import.meta.glob<string>('./icons/*.svg', { query: '?raw', import: 'default', eager: true });

export const ICONS: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) ICONS[path.slice(8, -4)] = svg;

/** A span holding the named icon, sized by CSS (`.ico`); empty if the icon does not exist. */
export function icon(name: string, cls = 'ico'): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.setAttribute('aria-hidden', 'true');
  // the files are checked into the repo and reviewed (no scripts, handlers or links)
  s.innerHTML = ICONS[name] ?? '';
  return s;
}
