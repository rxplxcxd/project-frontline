import { h } from '../dom';
import type { HudColors, MapImage } from './minimap';

/** Full-screen map of the large maps: north up, names drawn once, markers redrawn while it is open. */
export class BigMap {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private base: HTMLCanvasElement;
  private k: number;
  private o: { x: number; z: number; h: number };
  open = false;

  constructor(img: MapImage, title: string, labels: (ctx: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, px: number) => void) {
    const W = img.canvas.width, H = img.canvas.height;
    this.base = document.createElement('canvas');
    this.base.width = W;
    this.base.height = H;
    const ctx = this.base.getContext('2d')!;
    ctx.save();
    ctx.translate(0, H);
    ctx.scale(1, -1);
    ctx.drawImage(img.canvas, 0, 0);
    ctx.restore();
    this.k = img.scale;
    this.o = { x: img.ox, z: img.oz, h: H };
    labels(ctx, (x) => (x - img.ox) * img.scale, (z) => H - (z - img.oz) * img.scale, W);
    this.cv = h('canvas', { width: W, height: H });
    this.el = h('div', { class: 'bigmap', style: { display: 'none' } }, h('div', { class: 'frame' }, this.cv, h('i', { class: 'edge' }), h('div', { class: 'cap' }, h('b', {}, title), h('span', {}, 'Close with the map button'))));
  }

  show(on: boolean): void {
    this.open = on;
    this.el.style.display = on ? '' : 'none';
  }

  draw(x: number, z: number, yaw: number, marks: { x: number; z: number; kind: 'friend' | 'enemy' | 'obj' }[], col: HudColors): void {
    if (!this.open) return;
    const ctx = this.cv.getContext('2d')!;
    ctx.drawImage(this.base, 0, 0);
    const X = (v: number) => (v - this.o.x) * this.k, Z = (v: number) => this.o.h - (v - this.o.z) * this.k;
    const u = this.cv.width / 300;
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
