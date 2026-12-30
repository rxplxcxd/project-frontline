import type { MapImage } from '../../engine/islandMap';
import { h } from '../dom';

export type BlipKind = 'friend' | 'enemy' | 'self' | 'obj' | 'tag' | 'drop' | 'ping' | 'vehicle' | 'nade' | 'block' | 'way';

export interface MinimapBlip {
  x: number;
  z: number;
  kind: BlipKind;
  yaw?: number;
  label?: string;
  color?: string;
  /** Of a block, which stands along the axes of the map: how long it is that way (m). */
  w?: number;
  d?: number;
  /** How high: somebody on another floor is drawn fainter. */
  y?: number;
  /** 0..1, for blips that fade out (last known enemy positions). */
  a?: number;
  /** An objective drawn as a flag in place of a letter. */
  flag?: boolean;
  /** Speaking or firing: a ring around a teammate. */
  loud?: boolean;
}

/** Battle Royale: the ring, the next one, the way the plane takes, crates on their way. */
export interface Circles {
  now: { x: number; z: number; r: number } | null;
  next: { x: number; z: number; r: number } | null;
  way: { a: { x: number; z: number }; b: { x: number; z: number }; at: { x: number; z: number }; yaw: number } | null;
  crates: { x: number; z: number }[];
  /** Salvage: where one can leave. */
  exits?: { x: number; z: number; color: string; label: string; sub: string }[];
}

/** The sign of a landing: a disc with a hull in it. */
export function boatSign(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, faint = false): void {
  ctx.save();
  ctx.globalAlpha = faint ? 0.75 : 1;
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,.85)';
  ctx.lineWidth = r * 0.28;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fill();
  ctx.fillStyle = '#10161a';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y + r * 0.08);
  ctx.lineTo(x + r * 0.62, y + r * 0.08);
  ctx.lineTo(x + r * 0.36, y + r * 0.5);
  ctx.lineTo(x - r * 0.36, y + r * 0.5);
  ctx.closePath();
  ctx.moveTo(x - r * 0.02, y - r * 0.02);
  ctx.lineTo(x - r * 0.02, y - r * 0.62);
  ctx.lineTo(x + r * 0.46, y - r * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export interface MinimapPrefs {
  /** Turns with the player (default) or stays north-up. */
  rotate: boolean;
  /** Metres shown, as a multiple of the map's own range. */
  zoom: number;
}

export interface HudColors {
  friend: string;
  enemy: string;
}

const S = 256;

/**
 * Minimap: square with two cut corners, the player's view cone, teammates with their heading,
 * enemies while they give themselves away, objectives clamped to the edge, and the four cardinal
 * letters riding on the frame. Drawn in a 256-unit space backed by device pixels.
 */
export class Minimap {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private res: number;
  private img: MapImage | null = null;
  private plans: MapImage[] = [];
  private range = 42;
  private card: HTMLElement[];
  prefs: MinimapPrefs = { rotate: true, zoom: 1 };

  constructor() {
    this.res = Math.round(S * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
    this.cv = h('canvas', { width: this.res, height: this.res });
    this.ctx = this.cv.getContext('2d')!;
    this.card = ['N', 'E', 'S', 'W'].map((c) => h('b', { class: c === 'N' ? 'n' : '' }, c));
    this.el = h('div', { class: 'minimap' }, this.cv, h('i', { class: 'edge' }), ...this.card);
  }

  change(draw: (img: MapImage) => void): void {
    for (const p of this.plans) draw(p);
  }

  /** One plan, or one for each floor from the lowest up. `range`: metres from the centre to the edge (the island needs far more than an arena). */
  setImage(plans: MapImage | MapImage[], range = 42): void {
    this.plans = Array.isArray(plans) ? plans : [plans];
    this.img = this.plans[0] ?? null;
    this.range = range;
  }

  /** Which plan belongs to somebody whose feet are at `y`: on stairs it changes on the upper half. */
  floorAt(y: number): number {
    let k = 0;
    this.plans.forEach((p, i) => i && y > (p.floor ?? 0) - 1.6 && (k = i));
    return k;
  }

  draw(pos: { x: number; y: number; z: number }, yaw: number, fov: number, blips: MinimapBlip[], col: HudColors, circles: Circles | null = null): void {
    const ctx = this.ctx;
    const range = this.range * this.prefs.zoom;
    const view = this.prefs.rotate ? yaw : 0;
    const k = S / 2 / range;
    const cy = Math.cos(view), sy = Math.sin(view);
    const r = this.res / S;
    const M = S / 2;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const at = this.floorAt(pos.y), img = (this.img = this.plans[at] ?? null);
    if (img) {
      const s = img.scale;
      const ex = img.ox - pos.x, ez = img.oz - pos.z;
      ctx.setTransform((r * k * cy) / s, (-r * k * sy) / s, (-r * k * sy) / s, (-r * k * cy) / s, r * (M + k * (ex * cy - ez * sy)), r * (M - k * (ex * sy + ez * cy)));
      ctx.globalAlpha = 0.9;
      ctx.drawImage(img.canvas, 0, 0);
      ctx.globalAlpha = 1;
      ctx.setTransform(r, 0, 0, r, 0, 0);
    }
    if (circles) {
      const to = (x: number, z: number): [number, number] => {
        const dx = x - pos.x, dz = z - pos.z;
        return [M + k * (dx * cy - dz * sy), M - k * (dx * sy + dz * cy)];
      };
      paintCircles(ctx, circles, to, k, 1.6, () => ctx.rect(0, 0, S, S), [M, M]);
      // what is farther than the map shows stands at its edge
      for (const e of circles.exits ?? []) {
        const [x, y] = to(e.x, e.z), d = Math.hypot(x - M, y - M), q = Math.min(1, (M * 0.86) / Math.max(1, d));
        boatSign(ctx, M + (x - M) * q, M + (y - M) * q, 4.6, e.color, q < 1);
      }
    }
    // what the camera sees
    const half = Math.min(1.1, fov * 0.72);
    const up = (this.prefs.rotate ? 0 : yaw) - Math.PI / 2;
    const cone = ctx.createRadialGradient(M, M, 6, M, M, M * 0.86);
    cone.addColorStop(0, 'rgba(240,246,250,.3)');
    cone.addColorStop(1, 'rgba(240,246,250,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(M, M);
    ctx.arc(M, M, M * 0.86, up - half, up + half);
    ctx.closePath();
    ctx.fill();
    for (const pass of [-1, 0, 1] as const) {
      for (const b of blips) {
        if ((b.kind === 'block') !== (pass < 0)) continue;
        if (pass < 0) {
          const dx = b.x - pos.x, dz = b.z - pos.z, w = b.w! * k, d = b.d! * k;
          ctx.save();
          ctx.translate(M + k * (dx * cy - dz * sy), M - k * (dx * sy + dz * cy));
          ctx.rotate((b.yaw ?? 0) - view);
          ctx.fillStyle = b.color ?? '#8b949c';
          ctx.strokeStyle = 'rgba(6,9,12,.7)';
          ctx.lineWidth = 1.6;
          ctx.fillRect(-w / 2, -d / 2, w, d);
          ctx.strokeRect(-w / 2, -d / 2, w, d);
          ctx.restore();
          continue;
        }
        // teammates, objectives and the player stay on top
        if ((b.kind === 'self' || b.kind === 'friend' || b.kind === 'obj' || b.kind === 'way') !== (pass === 1)) continue;
        const dx = b.x - pos.x, dz = b.z - pos.z;
        let x = M + k * (dx * cy - dz * sy), y = M - k * (dx * sy + dz * cy);
        const edge = b.kind === 'obj' || b.kind === 'ping' || b.kind === 'way' ? 20 : b.kind === 'friend' ? 9 : -1;
        const far = Math.max(Math.abs(x - M), Math.abs(y - M));
        const lim = M - Math.max(8, edge);
        const out = far > lim;
        if (out) {
          if (edge < 0) continue;
          x = M + ((x - M) * lim) / far;
          y = M + ((y - M) * lim) / far;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = (b.a ?? 1) * (out && b.kind === 'friend' ? 0.6 : 1) * (b.y !== undefined && this.plans.length > 1 && this.floorAt(b.y) !== at ? 0.5 : 1);
        this.blip(ctx, b, view, yaw, col, out);
        ctx.restore();
      }
    }
    this.cardinals(view);
  }

  private blip(ctx: CanvasRenderingContext2D, b: MinimapBlip, view: number, yaw: number, col: HudColors, out: boolean): void {
    ctx.lineJoin = 'round';
    switch (b.kind) {
      case 'self':
      case 'friend': {
        const self = b.kind === 'self';
        const c = self ? '#ffffff' : (b.color ?? col.friend);
        const u = self ? 1.25 : 1;
        if (b.loud) {
          ctx.strokeStyle = c;
          ctx.globalAlpha *= 0.55;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha /= 0.55;
        }
        if (out) {
          dot(ctx, c, 3.4);
          return;
        }
        ctx.rotate((b.yaw ?? yaw) - view);
        ctx.fillStyle = c;
        ctx.strokeStyle = 'rgba(6,9,12,.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -9 * u);
        ctx.lineTo(6.4 * u, 7 * u);
        ctx.lineTo(0, 3.6 * u);
        ctx.lineTo(-6.4 * u, 7 * u);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        return;
      }
      case 'enemy':
        // a diamond, not only a colour: readable without red-green vision
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = b.color ?? col.enemy;
        ctx.strokeStyle = 'rgba(6,9,12,.85)';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
        ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
        return;
      case 'obj': {
        const c = b.color ?? '#fff';
        ctx.fillStyle = 'rgba(9,12,16,.86)';
        ctx.strokeStyle = c;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, -14.5);
        ctx.lineTo(14.5, 0);
        ctx.lineTo(0, 14.5);
        ctx.lineTo(-14.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.font = "700 16px 'Barlow FL', sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (b.flag) {
          ctx.fillRect(-5, -7, 2, 14.5);
          ctx.fillRect(-3, -7, 8.5, 7);
        } else ctx.fillText(b.label ?? '', 0, 1);
        return;
      }
      case 'ping': {
        const c = b.color ?? '#ffd15a';
        ctx.fillStyle = c;
        ctx.strokeStyle = 'rgba(6,9,12,.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(-6, -2);
        ctx.arc(0, -4, 6.4, Math.PI * 0.86, Math.PI * 0.14);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        return;
      }
      case 'way':
        // a place one has marked: a pin with its number, at the edge only its head
        ctx.fillStyle = b.color ?? '#ffd23f';
        ctx.strokeStyle = 'rgba(6,9,12,.9)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        if (out) ctx.arc(0, 0, 11, 0, Math.PI * 2);
        else {
          ctx.translate(0, -17);
          ctx.moveTo(0, 17);
          ctx.arc(0, 0, 11, Math.PI * 0.8, Math.PI * 0.2);
          ctx.closePath();
        }
        ctx.stroke();
        ctx.fill();
        ctx.fillStyle = '#0b1014';
        ctx.font = "700 16px 'Barlow FL', sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label ?? '', 0, 1);
        return;
      case 'vehicle':
        ctx.rotate((b.yaw ?? 0) - view);
        ctx.fillStyle = b.color ?? '#dfe7ee';
        ctx.strokeStyle = 'rgba(6,9,12,.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-4.5, -8, 9, 16);
        ctx.fillRect(-4.5, -8, 9, 16);
        return;
      case 'nade':
        ctx.strokeStyle = b.color ?? '#ff4b3e';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.stroke();
        dot(ctx, b.color ?? '#ff4b3e', 2.4);
        return;
      case 'drop':
        dot(ctx, b.color ?? '#f3e2b0', 3);
        return;
      case 'tag':
        ctx.fillStyle = b.color ?? '#ffcc4d';
        ctx.strokeStyle = 'rgba(6,9,12,.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-3, -5, 6, 10);
        ctx.fillRect(-3, -5, 6, 10);
        return;
    }
  }

  /** N, E, S, W on the frame where that direction leaves the square. */
  private cardinals(view: number): void {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - view;
      const x = Math.sin(a), y = -Math.cos(a);
      const m = Math.max(Math.abs(x), Math.abs(y));
      const el = this.card[i]!;
      el.style.left = `${(50 + (50 * x) / m).toFixed(1)}%`;
      el.style.top = `${(50 + (50 * y) / m).toFixed(1)}%`;
    }
  }
}

/** Outside the ring in a haze, its edge, the next one in white, and whichever way is the shortest into it. `to`: from the world onto the picture. */
export function paintCircles(ctx: CanvasRenderingContext2D, c: Circles, to: (x: number, z: number) => [number, number], k: number, w: number, frame: () => void, me: [number, number] | null): void {
  ctx.save();
  if (c.way) {
    const a = to(c.way.a.x, c.way.a.z), b = to(c.way.b.x, c.way.b.z), p = to(c.way.at.x, c.way.at.z), [ax, ay] = to(c.way.at.x + Math.sin(c.way.yaw), c.way.at.z + Math.cos(c.way.yaw));
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = w;
    ctx.setLineDash([w * 4, w * 3]);
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.translate(...p);
    ctx.rotate(Math.atan2(ax - p[0], p[1] - ay));
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(6,9,12,.85)';
    ctx.beginPath();
    for (const [x, y] of [[0, -7], [1.3, -2.5], [7, 0.6], [7, 2], [1.3, 1], [0.9, 5], [2.8, 6.6], [-2.8, 6.6], [-0.9, 5], [-1.3, 1], [-7, 2], [-7, 0.6], [-1.3, -2.5]] as const) ctx.lineTo(x * w * 0.72, y * w * 0.72);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  if (c.now) {
    const [x, y] = to(c.now.x, c.now.z), r = c.now.r * k;
    ctx.fillStyle = 'rgba(224,96,24,.26)';
    ctx.beginPath();
    frame();
    ctx.arc(x, y, r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#ff9a3d';
    ctx.lineWidth = w * 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (c.next && c.next.r > 0) {
    const [x, y] = to(c.next.x, c.next.z), r = c.next.r * k;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = w * 1.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    const d = me ? Math.hypot(me[0] - x, me[1] - y) : 0;
    if (me && d > r) {
      ctx.setLineDash([w * 3, w * 3]);
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(me[0], me[1]);
      ctx.lineTo(x + ((me[0] - x) / d) * r, y + ((me[1] - y) / d) * r);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, c: string, r: number): void {
  ctx.fillStyle = 'rgba(6,9,12,.85)';
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
}
