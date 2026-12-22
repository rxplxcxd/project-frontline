import { h } from '../dom';

export type HitKind = 'hit' | 'head' | 'armor' | 'kill' | 'headkill';
const NS = 'http://www.w3.org/2000/svg';

function svg(cls: string, box: string, inner: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', cls);
  s.setAttribute('viewBox', box);
  s.innerHTML = inner;
  return s;
}

/** Four tapered strokes; the headshot adds short inner ticks, armour a bracket, a kill opens wide in red. */
const HM = [45, 135, 225, 315]
  .map((a) => `<g transform="rotate(${a})"><path class="s" d="M-1.5 -21.5h3l-.75 11h-1.5z"/><path class="t" d="M-1 -8.6h2l-.5 3.4h-1z"/></g>`)
  .join('') + '<path class="b" d="M-9 -15.5h-6.5v6.5M9 -15.5h6.5v6.5M-9 15.5h-6.5v-6.5M9 15.5h6.5v-6.5"/>';

/** Crescent toward an attacker: its outer edge peaks in the middle, both ends run out to points. */
const ARC = '<path d="M-46 -98.7A109 109 0 0 1 -8 -108.7L0 -117L8 -108.7A109 109 0 0 1 46 -98.7A170 170 0 0 0 -46 -98.7z"/><path class="c" d="M-22 -103.4A106 106 0 0 1 22 -103.4A150 150 0 0 0 -22 -103.4z"/>';

interface DmgArc {
  el: SVGSVGElement;
  t: number;
  dur: number;
  peak: number;
  /** World direction of the source; the arc turns with the view so it keeps pointing at it. */
  dir: number;
}

export interface HitPrefs {
  /** Hit markers at all; and only for kills. */
  marker: 'all' | 'kills' | 'off';
}

export class HitFeedback {
  /** Goes to the screen centre (crosshair layer). */
  readonly marker: SVGSVGElement;
  readonly arcs: HTMLElement;
  readonly vignette: HTMLElement;
  readonly flashEl: HTMLElement;
  prefs: HitPrefs = { marker: 'all' };
  private t = 0;
  private dur = 0.24;
  private kind: HitKind = 'hit';
  private list: DmgArc[] = [];
  private low = 0;

  constructor() {
    this.marker = svg('hm', '-26 -26 52 52', HM);
    this.arcs = h('div', { class: 'dmgind' });
    this.vignette = h('div', { class: 'vignette' });
    this.flashEl = h('div', { class: 'flash' });
  }

  hit(kind: HitKind): void {
    const kill = kind === 'kill' || kind === 'headkill';
    if (this.prefs.marker === 'off' || (this.prefs.marker === 'kills' && !kill)) return;
    // a kill marker is not cut short by the pellets that follow it
    if (!kill && this.t > 0 && (this.kind === 'kill' || this.kind === 'headkill')) return;
    this.kind = kind;
    this.dur = kill ? 0.5 : kind === 'head' ? 0.32 : 0.24;
    this.t = this.dur;
    this.marker.setAttribute('class', `hm ${kind}`);
  }

  /** `dir`: where the shot came from as a world yaw; `dmg` sets how strong the arc is. */
  damage(dir: number, dmg: number): void {
    const near = this.list.find((a) => Math.abs(wrap(a.dir - dir)) < 0.3);
    const peak = Math.min(1, 0.55 + dmg / 70);
    if (near) {
      near.t = near.dur;
      near.dir = dir;
      near.peak = Math.max(near.peak, peak);
      return;
    }
    const el = svg('arc', '-125 -125 250 250', ARC);
    this.arcs.appendChild(el);
    this.list.push({ el, t: 1.5, dur: 1.5, peak, dir });
    if (this.list.length > 6) this.list.shift()!.el.remove();
  }

  flash(strength = 0.25): void {
    this.flashEl.style.transition = 'none';
    this.flashEl.style.opacity = String(strength);
    requestAnimationFrame(() => {
      this.flashEl.style.transition = 'opacity .35s';
      this.flashEl.style.opacity = '0';
    });
  }

  clear(): void {
    for (const a of this.list) a.el.remove();
    this.list = [];
    this.t = 0;
  }

  update(dt: number, yaw: number, lowHp: number): void {
    if (this.t > 0) {
      this.t = Math.max(0, this.t - dt);
      const p = 1 - this.t / this.dur; // 0 → 1
      const kill = this.kind === 'kill' || this.kind === 'headkill';
      // opens quickly, settles, fades in the last third
      const open = kill ? 1.32 - 0.32 * ease(Math.min(1, p / 0.28)) : 0.82 + 0.18 * ease(Math.min(1, p / 0.3));
      this.marker.style.opacity = String(Math.min(1, (1 - p) * 3));
      this.marker.style.transform = `translate(-50%, -50%) scale(${open.toFixed(3)})`;
    } else if (this.marker.style.opacity !== '0') this.marker.style.opacity = '0';
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]!;
      a.t -= dt;
      if (a.t <= 0) {
        a.el.remove();
        this.list.splice(i, 1);
        continue;
      }
      const p = 1 - a.t / a.dur;
      a.el.style.opacity = String(a.peak * (p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45));
      a.el.style.transform = `translate(-50%, -50%) rotate(${wrap(a.dir - yaw).toFixed(3)}rad) scale(${(1.08 - 0.08 * ease(Math.min(1, p * 7))).toFixed(3)})`;
    }
    this.low += (lowHp - this.low) * Math.min(1, dt * 5);
    this.vignette.style.opacity = this.low < 0.004 ? '0' : this.low.toFixed(3);
  }
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
function ease(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
