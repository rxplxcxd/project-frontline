/**
 * The size of the picture, measured in one place. Canvas, HUD, touch controls and menus take it from here:
 * `view.w` / `view.h` in code, --app-w / --app-h (and --vw / --vh / --vmin, one hundredth each) in the styles.
 *
 * Neither `100%` nor `innerHeight` will do: an app started from the home screen of an iPhone in landscape is
 * laid out one status bar (54 to 62 px) too short, although landscape shows no status bar (WebKit bugs 313800
 * and 336512, reported up to iOS 27.3). The web view itself covers the whole screen and shows the colour of
 * the page there, so in that one case the page is made as high as the screen.
 */
export interface Measured {
  /** What the browser says the page may fill. */
  inner: { w: number; h: number };
  /** The device's screen; iOS gives the portrait numbers however the device is held. */
  screen: { w: number; h: number };
  /** Started from the home screen of an iPhone or iPad. */
  iosApp: boolean;
}

/** The tallest status bar so far has 62 px. */
const BAR = 64;

export function fitView(m: Measured): { w: number; h: number } {
  const { w, h } = m.inner;
  if (!m.iosApp) return { w, h };
  const long = Math.max(m.screen.w, m.screen.h), short = Math.min(m.screen.w, m.screen.h);
  const [sw, sh] = w > h ? [long, short] : [short, long];
  const gap = sh - h;
  // narrower than the screen: a window of an iPad, which really ends there
  return { w, h: Math.abs(sw - w) <= 1 && gap > 0 && gap <= BAR ? sh : h };
}

export interface Insets {
  t: number;
  r: number;
  b: number;
  l: number;
}

/**
 * A phone or tablet held upright. The game is played sideways, so its picture keeps the size it has sideways (core/turned.ts).
 * A window beside another app on a tablet is narrower than the screen: that is no phone held upright.
 */
export const heldUpright = (w: number, h: number, short: number, touch: boolean): boolean => touch && w < h && w >= short * 0.98;

/** Size of the picture in CSS px, what the browser claimed, whether the device is held upright, and the edges covered by notch and home indicator. */
export const view = { w: 0, h: 0, claimed: 0, upright: false, ins: { t: 0, r: 0, b: 0, l: 0 } as Insets };

const heard = new Set<() => void>();
/** Calls `f` after every change of size or safe area. */
export function onView(f: () => void): () => void {
  heard.add(f);
  return () => heard.delete(f);
}

let probe: HTMLElement | null = null;
/** Custom properties are not resolved by getComputedStyle, so a hidden element padded by them is measured. */
function insets(): Insets {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe), v = (n: string) => parseFloat(n) || 0;
  return { t: v(cs.paddingTop), r: v(cs.paddingRight), b: v(cs.paddingBottom), l: v(cs.paddingLeft) };
}

/** Once a phone, always a phone: some browsers change their mind while a mouse or a controller is asked for. */
let handheld = false;

function measure(): void {
  const w0 = innerWidth, h0 = innerHeight;
  if (!w0 || !h0) return;
  // the keyboard only covers the page, it does not make the picture smaller
  const el = document.activeElement;
  const touch = (handheld ||= matchMedia('(pointer: coarse)').matches);
  if (view.w && (touch || (view.w === w0 && h0 < view.h)) && el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'range') return;
  const upright = heldUpright(w0, h0, Math.min(screen.width, screen.height), touch), was = view.upright;
  view.upright = upright;
  if (upright && view.w) {
    if (!was) for (const f of heard) f();
    return;
  }
  let { w, h } = fitView({ inner: { w: w0, h: h0 }, screen: { w: screen.width, h: screen.height }, iosApp: (navigator as { standalone?: boolean }).standalone === true });
  let ins = insets();
  const o = view.ins;
  // started upright: laid out as it will be once it is turned
  if (upright) [w, h, ins] = [h, w, { t: 0, r: ins.t, b: Math.min(ins.b, 21), l: ins.t }];
  view.claimed = h0;
  if (w === view.w && h === view.h && ins.t === o.t && ins.r === o.r && ins.b === o.b && ins.l === o.l && upright === was) return;
  Object.assign(view, { w, h, ins });
  const css = document.documentElement.style;
  css.setProperty('--app-w', `${w}px`);
  css.setProperty('--app-h', `${h}px`);
  css.setProperty('--vw', `${w / 100}px`);
  css.setProperty('--vh', `${h / 100}px`);
  css.setProperty('--vmin', `${Math.min(w, h) / 100}px`);
  for (const f of heard) f();
}

let started = false;
/** Measures now and whenever the page may have changed. iOS tells the new numbers late, so it is asked again a few times. */
export function watchView(): void {
  measure();
  if (started) return;
  started = true;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const soon = () => {
    measure();
    timers.forEach(clearTimeout);
    timers = [120, 400, 1000].map((t) => setTimeout(measure, t));
  };
  for (const e of ['resize', 'orientationchange', 'pageshow', 'focusout']) addEventListener(e, soon);
  document.addEventListener('visibilitychange', soon);
  document.addEventListener('fullscreenchange', soon);
  visualViewport?.addEventListener('resize', soon);
  // higher than what the browser thinks it shows: never let it scroll
  addEventListener('scroll', () => {
    if (scrollX || scrollY) scrollTo(0, 0);
  });
  soon();
}
