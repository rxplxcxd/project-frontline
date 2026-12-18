import { SceneInstrumentation, type BaseTexture } from '../engine/babylon';
import type { Renderer } from '../engine/renderer';

/**
 * Render debug overlay: the real numbers behind image sharpness and cost.
 * Toggle with the "Performance overlay" setting, F3, or ?debug in the URL.
 */
export class RenderOverlay {
  readonly el: HTMLElement;
  private instr: SceneInstrumentation | null = null;
  private times: number[] = [];
  private acc = 0;
  private enabled = false;

  constructor(parent: HTMLElement, private r: Renderer) {
    this.el = document.createElement('pre');
    this.el.className = 'render-overlay';
    this.el.style.display = 'none';
    parent.appendChild(this.el);
  }

  get on(): boolean {
    return this.enabled;
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    this.el.style.display = v ? '' : 'none';
    if (v && !this.instr) this.instr = new SceneInstrumentation(this.r.scene);
    if (!v && this.instr) {
      this.instr.dispose();
      this.instr = null;
    }
    this.times.length = 0;
  }

  /** Called once per rendered frame with the frame delta in milliseconds. */
  frame(dtMs: number): void {
    if (!this.enabled) return;
    this.times.push(dtMs);
    if (this.times.length > 240) this.times.shift();
    this.acc += dtMs;
    if (this.acc < 500) return;
    this.acc = 0;
    this.el.textContent = this.text();
  }

  private text(): string {
    const s = this.r.stats();
    const scene = this.r.scene;
    const sorted = [...this.times].sort((a, b) => a - b);
    const avg = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const fps = avg > 0 ? 1000 / avg : 0;
    const tris = Math.round(scene.getActiveIndices() / 3);
    const { mb, count } = textureMemory(scene.textures);
    const f = (n: number, d = 2) => n.toFixed(d);
    return [
      `${s.api} · ${s.gpu.slice(0, 48)}`,
      `Profile ${s.profile} · ${s.aa} · sharpen ${f(s.sharpen)} · AF ${s.aniso}x`,
      `CSS ${s.cssW}×${s.cssH} @ DPR ${f(s.dpr)}`,
      `Render ${s.renderW}×${s.renderH} · ${f(s.density)} px/CSS-px (target ${f(s.densityTarget)}, floor ${f(s.densityFloor)})`,
      `${f(s.linearPct, 0)}% of native linear res · HW scaling ${f(s.hwScaling, 3)}`,
      `${f(fps, 0)} fps · ${f(avg, 1)} ms avg · ${f(p95, 1)} ms p95`,
      `Draw calls ${this.instr?.drawCallsCounter.current ?? '-'} · Tris ${tris >= 1000 ? f(tris / 1000, 0) + 'k' : tris} · Meshes ${scene.getActiveMeshes().length}`,
      `Textures ≈ ${f(mb, 0)} MB GPU (${count}) · estimate`,
    ].join('\n');
  }
}

/** Rough GPU memory of all scene textures: w × h × 4 bytes (× 6 for cubes, × 4/3 for mip chains). */
export function textureMemory(textures: BaseTexture[]): { mb: number; count: number } {
  let bytes = 0;
  let count = 0;
  for (const t of textures) {
    const sz = t.getSize();
    if (!sz.width || !sz.height) continue;
    const it = t.getInternalTexture();
    const mips = it ? it.generateMipMaps : true;
    let b = sz.width * sz.height * 4 * (t.isCube ? 6 : 1);
    if (mips) b *= 4 / 3;
    bytes += b;
    count++;
  }
  return { mb: bytes / (1024 * 1024), count };
}
