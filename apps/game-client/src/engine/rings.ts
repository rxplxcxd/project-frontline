/**
 * Rings that run outwards on water from a step or a bullet. All of them lie in one mesh, a square each; the picture on it is drawn once:
 * two crests with the trough between them, thin and soft. The mesh is there from the start, so its shader is built while loading.
 */
import { Color3, DynamicTexture, Material, Mesh, StandardMaterial, VertexBuffer, type Scene } from './babylon';

const CAP = 14, SIDE = 128, HIDDEN = -500;
/** How a ring grows and thins: `t` 0..1 of its life. */
export const ringAt = (t: number): { r: number; a: number } => ({ r: 0.12 + 0.88 * (1 - (1 - t) ** 1.8), a: Math.min(1, t * 9) * (1 - t) ** 1.6 });

export class WaterRings {
  private readonly mesh: Mesh;
  private readonly mat: StandardMaterial;
  private readonly pos = new Float32Array(CAP * 12).fill(HIDDEN);
  private readonly col = new Float32Array(CAP * 16).fill(0);
  private readonly live = Array.from({ length: CAP }, () => ({ x: 0, y: 0, z: 0, size: 0, age: 1, life: 0, light: 0 }));
  private next = 0;
  private moving = false;

  constructor(scene: Scene) {
    const tex = new DynamicTexture('ringTex', { width: SIDE, height: SIDE }, scene, true), g = tex.getContext() as CanvasRenderingContext2D, im = g.createImageData(SIDE, SIDE);
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const r = Math.hypot(x + 0.5 - SIDE / 2, y + 0.5 - SIDE / 2) / (SIDE / 2), crest = (at: number, w: number) => Math.exp(-(((r - at) / w) ** 2)), k = (y * SIDE + x) * 4;
      const up = crest(0.86, 0.05) + 0.5 * crest(0.6, 0.05), down = 0.55 * crest(0.73, 0.055), v = up > down ? 255 : 40;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = v;
      im.data[k + 3] = Math.min(255, 255 * Math.max(up, down));
    }
    g.putImageData(im, 0, 0);
    tex.update();
    tex.hasAlpha = true;
    const m = (this.mat = new StandardMaterial('ringMat', scene));
    m.diffuseTexture = tex;
    m.useAlphaFromDiffuseTexture = true;
    m.emissiveColor = Color3.White();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    m.transparencyMode = Material.MATERIAL_ALPHABLEND;
    m.backFaceCulling = false;
    m.disableDepthWrite = true;
    const mesh = (this.mesh = new Mesh('waterRings', scene)), idx = new Uint16Array(CAP * 6), uv = new Float32Array(CAP * 8);
    for (let i = 0; i < CAP; i++) (idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6), uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8));
    mesh.setVerticesData(VertexBuffer.PositionKind, this.pos, true);
    mesh.setVerticesData(VertexBuffer.UVKind, uv);
    mesh.setVerticesData(VertexBuffer.ColorKind, this.col, true, 4);
    mesh.setIndices(idx);
    mesh.hasVertexAlpha = true;
    mesh.material = m;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    // (over the water, which is see-through itself)
    mesh.alphaIndex = 2000;
    mesh.freezeWorldMatrix();
  }

  /** `size`: how far it runs (m); `light`: how bright the place is, 0..1. */
  add(x: number, y: number, z: number, size: number, light: number): void {
    Object.assign(this.live[this.next]!, { x, y, z, size, light, age: 0, life: 0.75 + size * 0.5 });
    this.next = (this.next + 1) % CAP;
    this.moving = true;
  }

  update(dt: number): void {
    if (!this.moving) return;
    this.moving = false;
    this.live.forEach((q, i) => {
      const p = i * 12, c = i * 16;
      q.age += dt;
      if (q.age >= q.life) return void this.pos.fill(HIDDEN, p, p + 12);
      this.moving = true;
      const { r, a } = ringAt(q.age / q.life), e = r * q.size, y = q.y + 0.015;
      this.pos.set([q.x - e, y, q.z - e, q.x + e, y, q.z - e, q.x + e, y, q.z + e, q.x - e, y, q.z + e], p);
      for (let k = 0; k < 4; k++) this.col.set([q.light, q.light, q.light, a * 0.5], c + k * 4);
    });
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.col);
  }

  dispose(): void {
    this.mesh.dispose();
    this.mat.dispose(true, true);
  }
}
