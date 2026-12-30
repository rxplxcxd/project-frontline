import { h } from '../dom';
import type { MapImage } from '../../engine/islandMap';
import { paintCircles, type Circles, type HudColors, boatSign } from './minimap';

/** Full-screen map of the large maps: north up, names drawn once, markers redrawn while it is open. */
export class BigMap {
  readonly el: HTMLElement;
  private cv = h('canvas', { width: 0, height: 0 });
  /** The map with its names. Both pictures are 12 MB on a phone, so they are there only while somebody looks. */
  private base = document.createElement('canvas');
  private readonly W: number;
  private readonly H: number;
  open = false;

  constructor(private readonly img: MapImage, title: string, private readonly labels: (ctx: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, px: number) => void) {
    this.W = img.canvas.width;
    this.H = img.canvas.height;
    this.el = h('div', { class: 'bigmap', style: { display: 'none' } }, h('div', { class: 'frame', style: { aspectRatio: `${this.W} / ${this.H}` } }, this.cv, h('i', { class: 'edge' }), h('div', { class: 'cap' }, h('b', {}, title), h('span', {}, 'Close with the map button'))));
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    this.el.style.display = on ? '' : 'none';
    for (const c of [this.cv, this.base]) (c.width = on ? this.W : 0), (c.height = on ? this.H : 0);
    if (!on) return;
    const ctx = this.base.getContext('2d')!, { img } = this;
    ctx.save();
    ctx.translate(0, this.H);
    ctx.scale(1, -1);
    ctx.drawImage(img.canvas, 0, 0);
    ctx.restore();
    this.labels(ctx, (x) => (x - img.ox) * img.scale, (z) => this.H - (z - img.oz) * img.scale, this.W);
  }

  draw(x: number, z: number, yaw: number, marks: { x: number; z: number; kind: 'friend' | 'enemy' | 'obj' }[], col: HudColors, circles: Circles | null = null): void {
    if (!this.open) return;
    const ctx = this.cv.getContext('2d')!, { img } = this;
    ctx.drawImage(this.base, 0, 0);
    const X = (v: number) => (v - img.ox) * img.scale, Z = (v: number) => this.H - (v - img.oz) * img.scale;
    const u = this.cv.width / 300;
    if (circles) {
      paintCircles(ctx, circles, (px, pz) => [X(px), Z(pz)], img.scale, u * 0.75, () => ctx.rect(0, 0, this.W, this.H), [X(x), Z(z)]);
      for (const c of circles.crates) {
        ctx.fillStyle = '#ffd15a';
        ctx.strokeStyle = 'rgba(0,0,0,.8)';
        ctx.lineWidth = u * 0.6;
        ctx.strokeRect(X(c.x) - u * 2, Z(c.z) - u * 2, u * 4, u * 4);
        ctx.fillRect(X(c.x) - u * 2, Z(c.z) - u * 2, u * 4, u * 4);
      }
    }
    for (const e of circles?.exits ?? []) {
      // what is written beside it stands over the sea, where nothing else is written
      const px = X(e.x), pz = Z(e.z), ox = px - this.W / 2, oz = pz - this.H / 2, text = () => Math.max(ctx.measureText(e.label).width, ctx.measureText(e.sub).width);
      boatSign(ctx, px, pz, u * 4.6, e.color);
      ctx.font = `700 ${u * 6.2}px ${getComputedStyle(document.body).fontFamily}`;
      const wide = text(), side = Math.abs(ox) > Math.abs(oz) * 0.8 && wide + u * 9 < (ox < 0 ? px : this.W - px);
      ctx.textAlign = side ? (ox < 0 ? 'right' : 'left') : 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = u * 1.6;
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.fillStyle = e.color;
      for (const [i, line] of [e.label, e.sub].entries()) if (line) {
        const tx = px + (side ? Math.sign(ox) * u * 6.4 : Math.max(wide / 2 + u * 2, Math.min(this.W - wide / 2 - u * 2, px)) - px), tz = side ? pz + (e.sub ? (i - 0.5) * u * 6.6 : 0) : pz + Math.sign(oz) * u * 9 + (oz > 0 ? i : e.sub ? i - 1 : 0) * u * 6.6;
        ctx.strokeText(line, tx, tz);
        ctx.fillText(line, tx, tz);
      }
    }
    for (const m of marks) {
      ctx.fillStyle = m.kind === 'enemy' ? col.enemy : m.kind === 'obj' ? '#ffd15a' : col.friend;
      ctx.beginPath();
      ctx.arc(X(m.x), Z(m.z), u * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(X(x), Z(z));
    ctx.rotate(yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,.8)';
    ctx.lineWidth = u * 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -u * 5);
    ctx.lineTo(u * 3.4, u * 3.6);
    ctx.lineTo(0, u * 1.6);
    ctx.lineTo(-u * 3.4, u * 3.6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}
