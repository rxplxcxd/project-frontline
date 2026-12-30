import { h } from '../dom';

export interface CompassMark {
  /** Direction in the world (radians, 0 = north, clockwise). */
  dir: number;
  color: string;
  label?: string;
  /** A place one has marked oneself: a dot with this number. */
  dot?: number;
}

const W = 300, H = 26;
const NAMES: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

/** Bearing strip: ticks every 5°, numbers every 15°, letters every 45°, marks for objectives. */
export class Compass {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private res: number;
  private num: HTMLElement;
  private last = '';

  constructor() {
    this.res = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.cv = h('canvas', { width: Math.round(W * this.res), height: Math.round(H * this.res) });
    this.ctx = this.cv.getContext('2d')!;
    this.num = h('b', {}, '0');
    this.el = h('div', { class: 'compass' }, this.cv, this.num);
  }

  draw(yaw: number, marks: CompassMark[]): void {
    const deg = ((((yaw * 180) / Math.PI) % 360) + 360) % 360;
    const key = deg.toFixed(1) + marks.map((m) => m.dir.toFixed(2) + m.color + (m.dot ?? '')).join();
    if (key === this.last) return;
    this.last = key;
    const n = String(Math.round(deg) % 360);
    if (this.num.textContent !== n) this.num.textContent = n;
    const c = this.ctx;
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.clearRect(0, 0, W, H);
    const span = 100; // degrees across the strip
    const px = W / span;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const from = Math.ceil((deg - span / 2) / 5) * 5;
    for (let d = from; d <= deg + span / 2; d += 5) {
      const x = W / 2 + (d - deg) * px;
      const dn = ((d % 360) + 360) % 360;
      const fade = Math.max(0, 1 - Math.pow(Math.abs(x - W / 2) / (W / 2), 3));
      const name = NAMES[dn];
      const major = dn % 15 === 0;
      c.fillStyle = `rgba(6,9,12,${0.7 * fade})`;
      c.fillRect(Math.round(x) - 0.5, H - (major ? 7 : 4) + 0.6, 2, major ? 7 : 4);
      c.fillStyle = `rgba(236,242,246,${(major ? 0.95 : 0.55) * fade})`;
      c.fillRect(Math.round(x) - 0.5, H - (major ? 7 : 4), 1, major ? 7 : 4);
      if (!major) continue;
      c.font = name ? "700 14px 'Barlow FL', sans-serif" : "500 10.5px 'Barlow FL', sans-serif";
      c.lineWidth = 2.6;
      c.strokeStyle = `rgba(6,9,12,${0.6 * fade})`;
      const t = name ?? String(dn);
      c.strokeText(t, x, H - 10);
      c.fillStyle = name === 'N' ? `rgba(255,138,58,${fade})` : `rgba(238,243,246,${(name ? 1 : 0.72) * fade})`;
      c.fillText(t, x, H - 10);
    }
    for (const m of marks) {
      let d = (m.dir * 180) / Math.PI - deg;
      d = ((((d + 180) % 360) + 360) % 360) - 180;
      const x = W / 2 + Math.max(-span / 2 + 3, Math.min(span / 2 - 3, d)) * px;
      c.fillStyle = m.color;
      c.strokeStyle = 'rgba(6,9,12,.8)';
      c.lineWidth = 1.4;
      c.beginPath();
      if (m.dot) {
        c.arc(x, H - 7.5, 6.2, 0, Math.PI * 2);
        c.stroke();
        c.fill();
        c.fillStyle = '#0b1014';
        c.font = "700 10px 'Barlow FL', sans-serif";
        c.fillText(String(m.dot), x, H - 4);
        continue;
      }
      c.moveTo(x, H - 1);
      c.lineTo(x - 5, H - 8);
      c.lineTo(x + 5, H - 8);
      c.closePath();
      c.stroke();
      c.fill();
    }
  }
}
