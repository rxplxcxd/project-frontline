import { onView, view } from './viewport';

/**
 * The game is played sideways. Whoever holds the phone upright sees this card over everything; what lies behind keeps its size and
 * its state, so that turning back costs nothing. A web page cannot turn an iPhone's screen by itself; where a browser can hold the
 * screen (Android, installed or full screen), it is asked to.
 */
export function askForLandscape(root: HTMLElement): void {
  const el = document.createElement('div');
  el.className = 'turned';
  el.setAttribute('role', 'alert');
  el.innerHTML = '<div class="turned-phone" aria-hidden="true"><i></i></div><b>Turn your phone sideways</b><span>FRONTLINE is played in landscape. If the picture does not turn, switch off the rotation lock of your phone.</span>';
  root.appendChild(el);
  const show = () => el.classList.toggle('on', view.upright);
  onView(show);
  show();
  const o = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
  const hold = () => void o?.lock?.('landscape').catch(() => {});
  if (!o?.lock || !matchMedia('(pointer: coarse)').matches) return;
  hold();
  document.addEventListener('fullscreenchange', () => document.fullscreenElement && hold());
}
