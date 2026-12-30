import type { MapDef } from '@frontline/game-core';
import { h } from '../dom';
import { icon } from '../icons';
import { boatSign, type Circles, type HudColors, type MinimapBlip } from './minimap';
import { Chart, ChartView, wayColor, type Waypoint, type Waypoints } from './chart';

type Poi = NonNullable<MapDef['pois']>[number];
const SIGN: Record<string, string> = { northpoint: 'p-light', radar: 'p-radar', comms: 'p-mast', dam: 'p-dam', freight: 'p-rail', checkpoint: 'p-guard', supply: 'p-store', fuel: 'p-fuel', bunker: 'p-bunker' };
const KIND: Record<string, string> = { volcano: 'p-volcano', quarry: 'p-pick', forest: 'p-wood', village: 'p-village', junction: 'p-cross', farm: 'p-farm', airfield: 'p-air', city: 'p-city', port: 'p-port', resort: 'p-palm', military: 'p-guard', industrial: 'p-store', landmark: 'location' };
/** The picture comes whole and small, and in pieces for whoever looks closer (tools/look/chart.py). */
const COLS = 4, ROWS = 3, KEEP = 6;
const TAP = 9, HIT = 24;

interface Label {
  p: Poi;
  el: HTMLElement;
  name: HTMLElement;
  /** Width with and without the name, height. */
  w: number;
  s: number;
  h: number;
}

/** Full-screen map of the island: the picture from the air, moved and enlarged with fingers, mouse or controller; a tap marks a place. */
export class BigMap {
  readonly el: HTMLElement;
  open = false;
  onClose: (() => void) | null = null;
  onMark: ((set: boolean) => void) | null = null;
  readonly chart: Chart;
  readonly view: ChartView;
  private readonly cv = h('canvas', { class: 'pic', width: 0, height: 0 });
  private readonly top = h('canvas', { class: 'pic', width: 0, height: 0 });
  private readonly names = h('div', { class: 'names' });
  private readonly cross = h('i', { class: 'cross' });
  private readonly rule = h('div', { class: 'rule' }, h('i'), h('span'));
  private readonly over: HTMLElement[];
  private readonly hint = h('span', {}, '');
  private readonly labels: Label[];
  private whole: HTMLImageElement | null = null;
  private readonly tiles = new Map<string, HTMLImageElement>();
  private dirty = true;
  private res = 1;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  /** Where a press began, as long as it can still be a tap. */
  private press: { x: number; y: number } | null = null;
  /** The place of the picture two fingers have between them. */
  private pinch: [number, number] | null = null;
  private me = { x: 0, z: 0 };
  private pads: boolean[] = [];

  constructor(map: MapDef, private readonly base: string, readonly ways: Waypoints) {
    this.chart = new Chart(map.terrain!);
    this.view = new ChartView(this.chart.aspect);
    this.labels = (map.pois ?? []).map((p) => {
      const name = h('b', {}, p.name);
      const el = h('div', { class: `place${p.minor ? ' minor' : ''}${p.objective ? ' goal' : ''}` }, icon(SIGN[p.id] ?? KIND[p.kind] ?? 'location'), name);
      this.names.appendChild(el);
      return { p, el, name, w: 0, s: 0, h: 0 };
    });
    // whose name stays when there is no room for all
    this.labels.sort((a, b) => Number(!!b.p.objective) - Number(!!a.p.objective) || Number(!!a.p.minor) - Number(!!b.p.minor) || b.p.tier - a.p.tier);
    const button = (id: string, sign: string | HTMLElement, label: string, on: () => void) => {
      const b = h('button', { type: 'button', class: `mb ${id}`, 'aria-label': label, title: label }, sign);
      b.addEventListener('click', (e) => (e.stopPropagation(), on()));
      return b;
    };
    const line = (cls: string, text: string) => h('div', {}, h('i', { class: cls }), text);
    const rose = h('div', { class: 'rose' });
    rose.innerHTML = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="27" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"/><g fill="currentColor"><path d="M0-36 6-6 0 0-6-6Z"/><path d="M0 36 6 6 0 0-6 6ZM36 0 6-6 0 0 6 6ZM-36 0-6-6 0 0-6 6Z" opacity=".55"/></g><g fill="currentColor" font-size="12" font-weight="700" text-anchor="middle"><text y="-38">N</text><text y="47">S</text><text x="43" y="4">E</text><text x="-43" y="4">W</text></g></svg>';
    this.el = h('div', { class: 'bigmap', style: { display: 'none' } }, this.cv, this.names, this.top, this.cross,
      h('div', { class: 'cap' }, h('b', {}, map.name), this.hint),
      rose,
      h('div', { class: 'legend' }, h('b', {}, 'Map legend'), line('goal', 'Objective'), line('major', 'Place'), line('minor', 'Village, small place'), line('hw', 'Highway'), line('rd', 'Road'), line('rw', 'Railway'), line('wa', 'River, lake'), line('wp', 'Your waypoint')),
      this.rule,
      h('div', { class: 'keys' },
        button('close', icon('x-cancel'), 'Close map', () => this.onClose?.()),
        button('plus', '+', 'Zoom in', () => this.zoom(1.6)),
        button('minus', '−', 'Zoom out', () => this.zoom(1 / 1.6)),
        button('here', icon('location'), 'Centre on me', () => this.centre()),
        button('wipe', icon('undo'), 'Remove all waypoints', () => this.wipe())));
    this.over = ['.cap', '.keys'].map((s) => this.el.querySelector(s) as HTMLElement);
    this.listen();
  }

  private listen(): void {
    const at = (e: PointerEvent | WheelEvent) => {
      const r = this.el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * this.view.W, y: ((e.clientY - r.top) / r.height) * this.view.H };
    };
    const t = this.top;
    t.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try {
        t.setPointerCapture(e.pointerId);
      } catch {
        // (a finger that is gone already)
      }
      this.by('');
      this.fingers.set(e.pointerId, at(e));
      this.press = this.fingers.size === 1 ? at(e) : null;
      this.pinch = null;
    });
    t.addEventListener('pointermove', (e) => {
      const was = this.fingers.get(e.pointerId);
      if (!was) return;
      const now = at(e);
      if (this.press && Math.hypot(now.x - this.press.x, now.y - this.press.y) < TAP) return;
      this.press = null;
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.fingers.set(e.pointerId, now);
      if (!other) this.view.pan(now.x - was.x, now.y - was.y);
      else {
        const mid = (p: { x: number; y: number }) => [(p.x + other.x) / 2, (p.y + other.y) / 2] as const, far = (p: { x: number; y: number }) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
        // (what was under the fingers at first stays there: also where the edge of the picture was in the way for a while)
        const [bx, by] = mid(now);
        this.pinch ??= this.view.back(...mid(was));
        this.view.zoomBy(far(now) / far(was), bx, by);
        this.view.put(this.pinch, bx, by);
      }
      this.dirty = true;
    });
    const up = (e: PointerEvent) => {
      if (!this.fingers.delete(e.pointerId)) return;
      this.pinch = null;
      if (e.type === 'pointerup' && this.press) this.tap(this.press.x, this.press.y);
      this.press = null;
    };
    t.addEventListener('pointerup', up);
    t.addEventListener('pointercancel', up);
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = at(e);
      this.view.zoomBy(Math.exp(-Math.max(-160, Math.min(160, e.deltaMode ? e.deltaY * 33 : e.deltaY)) * 0.0022), p.x, p.y);
      this.dirty = true;
    }, { passive: false });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** What one steers with: only a controller needs a mark in the middle. */
  private by(what: '' | 'pad'): void {
    this.el.classList.toggle('pad', what === 'pad');
    const text = what === 'pad' ? 'Right stick moves · triggers zoom · A sets a waypoint' : document.body.classList.contains('touch') || matchMedia('(pointer: coarse)').matches ? 'Tap to set a waypoint · two fingers zoom' : 'Click to set a waypoint · wheel zooms · drag to move';
    if (this.hint.textContent !== text) this.hint.textContent = text;
  }
  private zoom(k: number): void {
    this.view.zoomBy(k, this.view.W / 2, this.view.H / 2);
    this.dirty = true;
  }
  private centre(): void {
    [this.view.u, this.view.v] = this.chart.to(this.me.x, this.me.z);
    this.zoom(Math.max(1, 3 / this.view.zoom));
    [this.view.u, this.view.v] = this.chart.to(this.me.x, this.me.z);
    this.zoom(1);
  }
  private wipe(): void {
    if (!this.ways.list.length) return;
    this.ways.clear();
    this.onMark?.(false);
  }
  /** Marks the place, or takes away the mark that is there. */
  private tap(x: number, y: number): void {
    const hit = this.ways.list.find((w) => {
      const [px, py] = this.view.at(...this.chart.to(w.x, w.z));
      return Math.hypot(px - x, py - 10 - y) < HIT;
    });
    if (hit) this.ways.remove(hit);
    else {
      const [u, v] = this.view.back(x, y);
      if (u < 0 || u > 1 || v < 0 || v > 1) return;
      const p = this.chart.from(u, v);
      this.ways.add(p.x, p.z);
    }
    this.onMark?.(!hit);
  }

  /** The controller, while the map is open. */
  pad(dt: number): void {
    const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
    if (!p) return;
    const down = p.buttons.map((b) => b.pressed), hit = (i: number) => !!down[i] && !this.pads[i] && this.pads.length > 0;
    const dead = (v = 0) => (Math.abs(v) < 0.16 ? 0 : v), x = dead(p.axes[2]), y = dead(p.axes[3]), z = (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0);
    if (x || y || Math.abs(z) > 0.1 || down.some(Boolean)) this.by('pad');
    if (x || y) this.view.pan(-x * Math.abs(x) * dt * this.view.H * 1.5, -y * Math.abs(y) * dt * this.view.H * 1.5), (this.dirty = true);
    if (Math.abs(z) > 0.1) this.zoom(Math.exp(z * dt * 1.9));
    if (hit(0)) this.tap(this.view.W / 2, this.view.H / 2);
    if (hit(2)) this.wipe();
    if (hit(3)) this.centre();
    if (hit(1)) this.onClose?.();
    this.pads = down;
  }

  private load(name: string): HTMLImageElement {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => (this.dirty = true);
    i.src = `${this.base}.${name}.webp`;
    return i;
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    this.el.style.display = on ? '' : 'none';
    this.fingers.clear();
    this.press = null;
    this.pads = [];
    if (on) {
      this.whole = this.load('chart');
      this.by('');
      this.dirty = true;
      return;
    }
    // the pictures take tens of megabytes: they are there only while somebody looks
    for (const i of [this.whole, ...this.tiles.values()]) i?.removeAttribute('src');
    this.whole = null;
    this.tiles.clear();
    for (const c of [this.cv, this.top]) c.width = c.height = 0;
  }

  private fit(): void {
    const W = this.el.clientWidth, H = this.el.clientHeight, res = Math.min(2, window.devicePixelRatio || 1);
    if (!W || (W === this.view.W && H === this.view.H && this.cv.width)) return;
    this.res = res;
    // no closer than two points of the screen for each of the picture
    this.view.most = Math.max(4, (4800 * 2) / res / Math.min(W, H * this.view.aspect));
    this.view.size(W, H);
    for (const c of [this.cv, this.top]) (c.width = Math.round(W * res)), (c.height = Math.round(H * res));
    this.dirty = true;
  }

  private picture(): void {
    const c = this.cv.getContext('2d')!, v = this.view, [x, y] = v.at(0, 0);
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.fillStyle = '#04202f';
    c.fillRect(0, 0, v.W, v.H);
    c.imageSmoothingQuality = 'high';
    if (this.whole?.complete && this.whole.naturalWidth) c.drawImage(this.whole, x, y, v.wide, v.tall);
    if (v.wide * this.res > 2300) {
      const w = v.wide / COLS, t = v.tall / ROWS;
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const px = x + i * w, py = y + j * t, key = `${i}${j}`;
        if (px > v.W || py > v.H || px + w < 0 || py + t < 0) continue;
        const pic = this.tiles.get(key) ?? this.load(`chart-${key}`);
        // (last looked at comes last)
        this.tiles.delete(key);
        this.tiles.set(key, pic);
        if (pic.complete && pic.naturalWidth) c.drawImage(pic, px, py, w + 0.5, t + 0.5);
      }
      for (const [k, pic] of this.tiles) {
        if (this.tiles.size <= KEEP) break;
        pic.removeAttribute('src');
        this.tiles.delete(k);
      }
    }
    // the picture ends in dark water, not at an edge
    const soft = Math.min(v.wide, v.H) * 0.045;
    for (const [ax, ay, bx, by] of [[x, 0, x + soft, 0], [x + v.wide, 0, x + v.wide - soft, 0], [0, y, 0, y + soft], [0, y + v.tall, 0, y + v.tall - soft]] as const) {
      const g = c.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, 'rgba(4,32,47,1)');
      g.addColorStop(1, 'rgba(4,32,47,0)');
      c.fillStyle = g;
      c.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax) || v.W, Math.abs(by - ay) || v.H);
    }
    this.place();
    // a round number of metres that is about as long as a thumb is wide
    const m = v.wide / this.chart.w, len = [50, 100, 200, 250, 500, 1000].find((l) => l * m > 60) ?? 1000;
    (this.rule.firstChild as HTMLElement).style.width = `${(len * m).toFixed(1)}px`;
    (this.rule.lastChild as HTMLElement).textContent = len >= 1000 ? '1 km' : `${len} m`;
  }

  /** Names where there is room for them, otherwise only their signs. */
  private place(): void {
    const v = this.view, taken: [number, number, number, number][] = [];
    // no name under the title or the buttons
    for (const b of this.over) if (b.offsetWidth) taken.push([b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight]);
    const free = (x: number, y: number, w: number, t: number) => taken.every(([a, b, c, d]) => x + w < a - 2 || a + c < x - 2 || y + t < b - 2 || b + d < y - 2);
    for (const l of this.labels) {
      if (!l.w) (l.w = l.el.offsetWidth), (l.h = l.el.offsetHeight), (l.s = l.w - l.name.offsetWidth);
      const [px, py] = v.at(...this.chart.to(l.p.x, l.p.z));
      let how = 'none';
      for (const [k, w, y] of [['full', l.w, py - l.h - 5], ['full', l.w, py + 9], ['sign', l.s, py - l.h - 5]] as const) {
        if (px < -20 || px > v.W + 20 || py < -10 || py > v.H + 30) break;
        // (near the edge of the screen a name moves inwards)
        const x = k === 'full' ? Math.max(4, Math.min(v.W - w - 4, px - w / 2)) : px - w / 2;
        if (!free(x, y, w, l.h)) continue;
        taken.push([x, y, w, l.h]);
        how = y > py ? 'full under' : k;
        l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        l.el.style.setProperty('--tip', `${(px - x).toFixed(1)}px`);
        break;
      }
      if (l.el.dataset.how !== how) l.el.dataset.how = how;
    }
  }

  draw(x: number, z: number, yaw: number, blips: MinimapBlip[], col: HudColors, circles: Circles | null = null): void {
    if (!this.open) return;
    this.me = { x, z };
    this.fit();
    if (this.dirty) {
      this.dirty = false;
      this.picture();
    }
    const c = this.top.getContext('2d')!, v = this.view, at = (px: number, pz: number) => v.at(...this.chart.to(px, pz));
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.clearRect(0, 0, v.W, v.H);
    c.lineJoin = 'round';
    if (circles) this.circles(c, circles, at, [x, z]);
    for (const b of blips) {
      if (b.kind !== 'friend' && b.kind !== 'enemy' && b.kind !== 'obj' && b.kind !== 'vehicle') continue;
      const [px, py] = at(b.x, b.z), color = b.color ?? (b.kind === 'enemy' ? col.enemy : b.kind === 'obj' ? '#ffd15a' : col.friend);
      c.globalAlpha = b.a ?? 1;
      if (b.kind === 'obj') {
        c.save();
        c.translate(px, py);
        c.beginPath();
        for (const [i, [ox, oy]] of ([[0, -11], [11, 0], [0, 11], [-11, 0]] as const).entries()) i ? c.lineTo(ox, oy) : c.moveTo(ox, oy);
        c.closePath();
        c.fillStyle = 'rgba(9,12,16,.86)';
        c.strokeStyle = color;
        c.lineWidth = 1.8;
        c.fill();
        c.stroke();
        this.write(c, b.label ?? '', 0, 0.5, 11, color, false);
        c.restore();
      } else this.disc(c, px, py, 4, color);
    }
    c.globalAlpha = 1;
    for (const e of circles?.exits ?? []) {
      const [px, py] = at(e.x, e.z);
      boatSign(c, px, py, 11, e.color);
      this.write(c, e.label, px, py + 19, 12, e.color);
      if (e.sub) this.write(c, e.sub, px, py + 32, 11, e.color);
    }
    const [mx, my] = at(x, z);
    for (const w of this.ways.list) {
      const [px, py] = at(w.x, w.z), color = wayColor(w);
      c.strokeStyle = color;
      c.globalAlpha = 0.8;
      c.lineWidth = 1.8;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.moveTo(mx, my);
      c.lineTo(px, py);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
      this.pin(c, px, py, w, color);
      this.write(c, `${Math.round(Math.hypot(w.x - x, w.z - z))} m`, px, py + 9, 11, '#ffffff');
    }
    c.save();
    c.translate(mx, my);
    c.fillStyle = 'rgba(255,255,255,.2)';
    c.beginPath();
    c.arc(0, 0, 17, 0, Math.PI * 2);
    c.fill();
    c.rotate(yaw);
    c.fillStyle = '#ffffff';
    c.strokeStyle = 'rgba(0,0,0,.85)';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(0, -12);
    c.lineTo(8, 9);
    c.lineTo(0, 4.5);
    c.lineTo(-8, 9);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }

  private disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    c.fillStyle = color;
    c.strokeStyle = 'rgba(6,9,12,.85)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.fill();
  }
  private write(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, edge = true): void {
    c.font = `700 ${size}px 'Barlow FL', sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(4,8,12,.85)';
    c.fillStyle = color;
    if (edge) c.strokeText(text, x, y);
    c.fillText(text, x, y);
  }
  private pin(c: CanvasRenderingContext2D, x: number, y: number, w: Waypoint, color: string): void {
    c.fillStyle = color;
    c.strokeStyle = 'rgba(6,9,12,.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - 8, y - 11);
    c.arc(x, y - 17, 10, Math.PI * 0.8, Math.PI * 0.2);
    c.closePath();
    c.stroke();
    c.fill();
    this.write(c, String(w.n), x, y - 16.5, 12, '#0b1014', false);
  }

  /** The ring, the next one, the way of the plane, crates: laid over hill and valley as they lie there. */
  private circles(c: CanvasRenderingContext2D, q: Circles, at: (x: number, z: number) => [number, number], me: [number, number]): void {
    const ring = (o: { x: number; z: number; r: number }) => {
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2, p = at(o.x + Math.cos(a) * o.r, o.z + Math.sin(a) * o.r);
        if (i) c.lineTo(...p);
        else c.moveTo(...p);
      }
      c.closePath();
    };
    if (q.way) {
      const [ax, ay] = at(q.way.a.x, q.way.a.z), [bx, by] = at(q.way.b.x, q.way.b.z);
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.lineWidth = 2;
      c.setLineDash([8, 6]);
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.stroke();
      c.setLineDash([]);
      const [px, py] = at(q.way.at.x, q.way.at.z);
      c.save();
      c.translate(px, py);
      c.rotate(Math.atan2(bx - ax, ay - by));
      c.scale(1.7, 1.7);
      c.fillStyle = '#fff';
      c.strokeStyle = 'rgba(6,9,12,.85)';
      c.beginPath();
      for (const [x, y] of [[0, -7], [1.3, -2.5], [7, 0.6], [7, 2], [1.3, 1], [0.9, 5], [2.8, 6.6], [-2.8, 6.6], [-0.9, 5], [-1.3, 1], [-7, 2], [-7, 0.6], [-1.3, -2.5]] as const) c.lineTo(x, y);
      c.closePath();
      c.stroke();
      c.fill();
      c.restore();
    }
    if (q.now) {
      c.fillStyle = 'rgba(224,96,24,.26)';
      c.beginPath();
      c.rect(0, 0, this.view.W, this.view.H);
      ring(q.now);
      c.fill('evenodd');
      c.strokeStyle = '#ff9a3d';
      c.lineWidth = 2.6;
      c.beginPath();
      ring(q.now);
      c.stroke();
    }
    if (q.next && q.next.r > 0) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.2;
      c.beginPath();
      ring(q.next);
      c.stroke();
      const d = Math.hypot(me[0] - q.next.x, me[1] - q.next.z);
      if (d > q.next.r) {
        c.setLineDash([5, 5]);
        c.beginPath();
        c.moveTo(...at(...me));
        c.lineTo(...at(q.next.x + ((me[0] - q.next.x) / d) * q.next.r, q.next.z + ((me[1] - q.next.z) / d) * q.next.r));
        c.stroke();
        c.setLineDash([]);
      }
    }
    for (const k of q.crates) {
      const [px, py] = at(k.x, k.z);
      c.fillStyle = '#ffd15a';
      c.strokeStyle = 'rgba(0,0,0,.85)';
      c.lineWidth = 2;
      c.strokeRect(px - 6, py - 6, 12, 12);
      c.fillRect(px - 6, py - 6, 12, 12);
    }
  }
}
