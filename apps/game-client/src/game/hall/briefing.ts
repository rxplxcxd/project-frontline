import { MAP_LIST, scenarioOf } from '@frontline/game-core';
import { getFile } from '../../core/files';
import { DynamicTexture, Texture, type Scene } from '../../engine/babylon';
import type { Hall } from '../../engine/hall/hall';
import { titleCase } from '../../ui/dom';

type Ctx = CanvasRenderingContext2D;
const PAPER = [221, 217, 204], INK = [38, 48, 60], FONT = "'Barlow FL', 'Arial Narrow', sans-serif";

/**
 * What the briefing is about: the chosen map as a printed sheet on the planning table, and a picture of the
 * place on the big screen behind it (blender/hall/structure.py, planning).
 */
export class Briefing {
  private readonly sheet: DynamicTexture;
  private readonly screen: DynamicTexture;
  private shown = '';
  /** Size of the sheet as somebody at the near side of the table reads it, and of the screen. */
  private readonly s: { w: number; h: number };
  private readonly d: { w: number; h: number };

  constructor(scene: Scene, private readonly hall: Hall, private readonly base: string, small: boolean) {
    const k = small ? 0.5 : 1, tex = (name: string, w: number, h: number): DynamicTexture => {
      const t = new DynamicTexture(name, { width: w, height: h }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.anisotropicFilteringLevel = small ? 2 : 8;
      t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      // the hall's shaders make the light linear themselves
      t.gammaSpace = false;
      return t;
    };
    this.s = { w: Math.round(1056 * k), h: Math.round(1260 * k) };
    this.d = { w: Math.round(1024 * k), h: Math.round(570 * k) };
    // the sheet lies with its foot towards the camera, a quarter turn from how the table is measured
    this.sheet = tex('hall.sheet', this.s.h, this.s.w);
    this.screen = tex('hall.screen', this.d.w, this.d.h);
    hall.keep(this.sheet, this.screen);
  }

  /** Draws them when their pictures have arrived; an older choice that arrives later is not drawn any more. */
  async show(map: string, mode: string, operation = ''): Promise<void> {
    const key = `${map} ${mode} ${operation}`, info = MAP_LIST.find((x) => x.id === map);
    if (key === this.shown || !info) return;
    this.shown = key;
    const dir = `${this.base}assets/maps/`, get = async (f: string): Promise<ImageBitmap> => createImageBitmap(await getFile(dir + f));
    try {
      const [plan, view] = await Promise.all([get(info.large ? `${map}.plan.webp` : `${map}.webp`), get(operation ? `${map}.${scenarioOf(map, mode, operation).operation.variant}.webp` : `${map}.view.webp`), document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`600 40px ${FONT}`)]);
      if (this.shown !== key) return;
      const op = scenarioOf(map, mode, operation).operation, sky = (info.weathers?.[op.variant] ?? '').replace(' · ', ', ');
      const text = { name: titleCase(info.name), what: info.subtitle, op: titleCase(op.codename), sky };
      this.drawSheet(plan, text, !!info.large);
      this.drawScreen(view, text);
      plan.close();
      view.close();
      this.hall.showPlan(this.sheet, this.screen);
    } catch (e) {
      // the table keeps what lies on it; the pages show everything that matters
      if (this.shown === key) this.shown = '';
      console.warn('[hall] no plan for the table:', e);
    }
  }

  private drawSheet(plan: ImageBitmap, t: Record<'name' | 'what' | 'op' | 'sky', string>, island: boolean): void {
    const g = this.sheet.getContext() as Ctx, { w, h } = this.s, u = w / 1056;
    g.setTransform(0, -1, 1, 0, 0, w);
    g.fillStyle = `rgb(${PAPER.join(' ')})`;
    g.fillRect(0, 0, w, h);
    // folded twice for the pocket
    for (const [x, y, x1, y1] of [[w / 2, 0, w / 2, h], [0, h / 3, w, h / 3], [0, (h * 2) / 3, w, (h * 2) / 3]] as const) {
      g.lineWidth = 2 * u;
      g.strokeStyle = 'rgba(80, 74, 60, .2)';
      line(g, x, y, x1, y1);
      g.strokeStyle = 'rgba(255, 252, 240, .5)';
      line(g, x + 2 * u, y + 2 * u, x1 + 2 * u, y1 + 2 * u);
    }
    const m = 34 * u, foot = 170 * u, box = { x: m, y: m, w: w - 2 * m, h: h - 2 * m - foot };
    const c = island ? turned(plan) : inked(plan), k = Math.min((box.w - 40 * u) / c.width, (box.h - 40 * u) / c.height), long = c.width / c.height > 2.4;
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    g.imageSmoothingQuality = 'high';
    if (island) {
      const f = Math.max(box.w / c.width, box.h / c.height);
      g.globalAlpha = 0.86;
      g.drawImage(c, box.x + (box.w - c.width * f) / 2, box.y + (box.h - c.height * f) / 2, c.width * f, c.height * f);
      g.globalAlpha = 1;
    } else if (long) {
      // a ship lies across the sheet twice as large as it would fit, bow and stern one above the other
      const f = (box.w - 40 * u) / (c.width * 0.56), a = c.width * 0.56, H = c.height * f, gap = (box.h - 2 * H) / 3;
      for (let i = 0; i < 2; i++) g.drawImage(c, i ? c.width - a : 0, 0, a, c.height, box.x + 20 * u, box.y + gap + i * (H + gap), a * f, H);
    } else g.drawImage(c, box.x + (box.w - c.width * k) / 2, box.y + (box.h - c.height * k) / 2, c.width * k, c.height * k);
    g.restore();
    // frame, squares and their names
    const ink = (a: number) => `rgba(${INK.join(', ')}, ${a})`, n = 8, step = box.w / n, rows = Math.floor(box.h / step);
    g.strokeStyle = ink(island ? 0.34 : 0.2);
    g.lineWidth = 1.4 * u;
    for (let i = 1; i < n; i++) line(g, box.x + i * step, box.y, box.x + i * step, box.y + box.h);
    for (let i = 1; i <= rows; i++) line(g, box.x, box.y + i * step, box.x + box.w, box.y + i * step);
    g.strokeStyle = ink(0.9);
    g.lineWidth = 4 * u;
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.fillStyle = ink(0.92);
    g.textAlign = 'center';
    g.font = `600 ${20 * u}px ${FONT}`;
    for (let i = 0; i < n; i++) g.fillText(String.fromCharCode(65 + i), box.x + (i + 0.5) * step, box.y - 9 * u);
    // the name of it, beside the clipboard that lies on that corner
    const y = box.y + box.h, x0 = box.x + 158 * u;
    g.textAlign = 'left';
    g.save();
    g.translate(x0 + 4 * u, y + 34 * u);
    g.transform(1, 0, Math.tan((-14 * Math.PI) / 180), 1, 0, 0);
    g.fillStyle = '#d2601a';
    g.fillRect(22 * u, 0, 17 * u, 78 * u);
    g.restore();
    g.fillStyle = ink(0.95);
    g.font = `700 ${96 * u}px ${FONT}`;
    g.fillText(t.name, x0 + 62 * u, y + 110 * u);
    g.font = `600 ${32 * u}px ${FONT}`;
    g.fillText(`${t.op}, ${t.sky}`, x0 + 64 * u, y + 152 * u);
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.sheet.update();
  }

  private drawScreen(view: ImageBitmap, t: Record<'name' | 'what' | 'op' | 'sky', string>): void {
    const g = this.screen.getContext() as Ctx, { w, h } = this.d, u = w / 1024, f = Math.max(w / view.width, h / view.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(view, (w - view.width * f) / 2, (h - view.height * f) / 2, view.width * f, view.height * f);
    const low = g.createLinearGradient(0, h * 0.42, 0, h);
    low.addColorStop(0, 'rgba(6, 9, 12, 0)');
    low.addColorStop(1, 'rgba(6, 9, 12, .9)');
    g.fillStyle = low;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff7a21';
    g.save();
    g.translate(40 * u, h - 122 * u);
    g.transform(1, 0, Math.tan((-14 * Math.PI) / 180), 1, 0, 0);
    g.fillRect(20 * u, 0, 14 * u, 66 * u);
    g.restore();
    g.fillStyle = '#f2f5f7';
    g.font = `700 ${84 * u}px ${FONT}`;
    g.fillText(t.name, 92 * u, h - 58 * u);
    g.font = `600 ${31 * u}px ${FONT}`;
    g.fillStyle = 'rgba(226, 233, 239, .86)';
    g.fillText([t.what, t.op, t.sky].filter(Boolean).join('   '), 94 * u, h - 20 * u);
    this.screen.update();
  }
}

function line(g: Ctx, x: number, y: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x1, y1);
  g.stroke();
}

function sheetOf(p: ImageBitmap): { c: HTMLCanvasElement; g: Ctx } {
  const c = document.createElement('canvas');
  c.width = p.width;
  c.height = p.height;
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
}

/** The island's plan is kept with north down, as the minimap wants it. */
function turned(p: ImageBitmap): HTMLCanvasElement {
  const { c, g } = sheetOf(p);
  g.translate(0, p.height);
  g.scale(1, -1);
  g.drawImage(p, 0, 0);
  return c;
}

/** An arena's plan as a drawing: outlines in ink, what is built up in a light wash, and cut to its edges. */
function inked(p: ImageBitmap): HTMLCanvasElement {
  const { c, g } = sheetOf(p), w = p.width, h = p.height;
  g.drawImage(p, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data, L = new Float32Array(w * h);
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3]! / 255;
    // where nothing is counts as its own height
    L[i] = a < 0.5 ? -0.4 : (d[i * 4]! * 0.3 + d[i * 4 + 1]! * 0.6 + d[i * 4 + 2]! * 0.1) / 255;
    if (a < 0.5) continue;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, l = L[i]!, e = Math.max(Math.abs(l - (L[i + 1] ?? l)), Math.abs(l - (L[i + w] ?? l)), Math.abs(l - (L[i - 1] ?? l)), Math.abs(l - (L[i - w] ?? l)));
      const on = l > -0.1, k = Math.min(1, Math.max(0, (e - 0.018) / 0.07)), wash = on ? Math.max(0, l - 0.16) * 0.62 : 0;
      for (let j = 0; j < 3; j++) d[i * 4 + j] = (PAPER[j]! * (1 - wash) + INK[j]! * wash) * (1 - k * 0.88) + INK[j]! * k * 0.88;
      d[i * 4 + 3] = on || k > 0 ? 255 : 0;
    }
  g.putImageData(px, 0, 0);
  const o = document.createElement('canvas');
  o.width = Math.max(1, x1 - x0 + 5);
  o.height = Math.max(1, y1 - y0 + 5);
  o.getContext('2d')!.drawImage(c, 2 - x0, 2 - y0);
  return o;
}
