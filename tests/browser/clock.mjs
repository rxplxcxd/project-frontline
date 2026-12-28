/** Runs before anything else in the page: a clock, a graphics card that can be spared, a controller, dice that can be loaded. */
export const before = () => {
  const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), dice = Math.random;
  let now = null, id = 1e9, seed = 0;
  const due = new Map();
  performance.now = () => now ?? real();
  window.requestAnimationFrame = (f) => (now === null ? raf(f) : (due.set(++id, f), id));
  window.cancelAnimationFrame = (i) => void (due.delete(i) || caf(i));
  Math.random = () => (seed ? (seed = (seed * 48271) % 2147483647) / 2147483647 : dice());
  const P = WebGL2RenderingContext.prototype;
  window.__dry = false;
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) {
    const f = P[k];
    P[k] = function (...a) { if (!window.__dry) f.apply(this, a); };
  }
  window.__clock = {
    hold() { now ??= real(); },
    get waiting() { return due.size; },
    tick(ms) {
      now += ms;
      const all = [...due.values()];
      due.clear();
      for (const f of all) f(now);
    },
  };
  window.__dice = (s) => (seed = s);
  const pad = { id: 'Test pad (STANDARD GAMEPAD)', index: 0, connected: false, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  window.__pad = pad;
  navigator.getGamepads = () => [pad.connected ? pad : null, null, null, null];
  window.__touches = 0;
  for (const t of ['touchstart', 'touchmove', 'touchend']) window.addEventListener(t, () => window.__touches++, { capture: true, passive: true });
};
