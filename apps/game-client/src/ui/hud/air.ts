import { h, setText } from '../dom';

/** In the air over a map one jumps onto. */
export interface AirState {
  stage: 'plane' | 'fall' | 'glide' | 'down';
  /** Metres over what lies below, the height one began at, and where the canopy opens by itself. */
  high: number;
  top: number;
  auto: number;
  /** Down and over the ground (m/s). */
  down: number;
  fwd: number;
}

/** The altimeter: a scale at the side, the height on it, how fast one sinks. */
export class Altimeter {
  private readonly num = h('b', {}, '0');
  private readonly mark = h('i', { class: 'm' });
  private readonly low = h('i', { class: 'lo' });
  private readonly sink = h('span', { class: 'v' });
  private readonly fwd = h('span', { class: 'v' });
  readonly el = h('div', { class: 'alti' }, h('div', { class: 'tx' }, h('div', { class: 'hg' }, this.num, h('small', {}, 'm')), this.sink, this.fwd), h('div', { class: 'sc' }, this.low, this.mark));

  update(a: AirState | null): void {
    this.el.classList.toggle('on', !!a);
    if (!a) return;
    const k = Math.min(1, a.high / a.top);
    this.mark.style.bottom = `${(k * 100).toFixed(1)}%`;
    this.low.style.height = `${((a.auto / a.top) * 100).toFixed(1)}%`;
    setText(this.num, String(Math.round(a.high)));
    setText(this.sink, `▼ ${Math.round(a.down * 3.6)} km/h`);
    setText(this.fwd, `▶ ${Math.round(a.fwd * 3.6)} km/h`);
    this.el.classList.toggle('late', a.stage === 'fall' && a.high < a.auto + 60);
  }
}
