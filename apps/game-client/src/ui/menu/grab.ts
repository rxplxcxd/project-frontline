import { view } from '../../core/viewport';
import type { Turntable } from './page';

/** Turning with the mouse or a finger, coming closer with the wheel or two fingers, back to where it was with two taps. */
export function grab(el: HTMLElement, what: () => Turntable | undefined): void {
  const at = new Map<number, { x: number; y: number }>();
  let last = 0, tap = 0, far = 0, moved = 0;
  const gap = (): number => {
    const [a, b] = [...at.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    el.setPointerCapture(e.pointerId);
    at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    last = e.timeStamp;
    far = gap();
    if (at.size === 1) {
      moved = 0;
      what()?.hold(true);
      if (e.timeStamp - tap < 320) what()?.home();
      tap = e.timeStamp;
    }
  });
  el.addEventListener('pointermove', (e) => {
    const p = at.get(e.pointerId), t = what();
    if (!p || !t) return;
    const n = at.size, dx = (e.clientX - p.x) / view.w / n, dy = (e.clientY - p.y) / view.h / n;
    p.x = e.clientX;
    p.y = e.clientY;
    moved += Math.abs(dx) * view.w + Math.abs(dy) * view.h;
    if (moved > 12) tap = 0;
    if (n > 1) {
      const g = gap();
      if (far > 8 && g > 8) t.zoom(g / far);
      far = g;
    }
    t.drag(dx, dy, Math.max(0.001, (e.timeStamp - last) / 1000));
    last = e.timeStamp;
  });
  const up = (e: PointerEvent): void => {
    if (!at.delete(e.pointerId)) return;
    far = gap();
    if (!at.size) {
      // a finger that rested before it was lifted leaves it where it is
      if (e.timeStamp - last > 90) what()?.drag(0, 0, 0.02);
      what()?.hold(false);
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    what()?.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.045 : 0.0014)));
  }, { passive: false });
}
