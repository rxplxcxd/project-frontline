import type { Settings } from '../../core/store';
import type { Hud } from '../hud';

/** Applies Settings → HUD: sizes and opacities as CSS variables, behaviour to the parts. */
export function applyHudPrefs(st: Settings, hud?: Hud | null): void {
  const p = st.hud;
  const css = document.documentElement.style;
  css.setProperty('--hud-scale', String(st.hudScale));
  css.setProperty('--mm-size', String(p.mapSize));
  css.setProperty('--mm-op', String(p.mapOpacity));
  css.setProperty('--dmg-op', String(p.damage));
  css.setProperty('--xh-color', st.crosshair);
  css.setProperty('--reticle', st.reticle);
  if (!hud) return;
  hud.minimap.prefs = { rotate: p.mapRotate, zoom: p.mapZoom };
  hud.hits.prefs = { marker: p.marker };
}

/** Whether the bearing strip shows: only large maps need it, unless the player wants it always. */
export function compassOn(st: Settings, largeMap: boolean): boolean {
  return st.hud.compass === 'on' || (st.hud.compass === 'auto' && largeMap);
}
