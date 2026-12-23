/**
 * Bullet marks: a crater in stone, a hole with torn edges in sheet metal, splinters round one in
 * wood. All of them lie in one mesh; each is a square of its own with a picture from
 * assets/fx/bullets.webp (tools/fx/bullets.py) in the colour of what is under the surface.
 */
import type { Aabb } from '@frontline/game-core';
import { Mesh, PBRMaterial, Texture, Vector3, VertexBuffer, type Scene } from './babylon';
import { layOver } from './layers';
import { limitLights } from './lightLimit';
import { reliefUp } from './materials';
import { worldLight } from './world/worldLight';

export type MarkKind = 'stone' | 'metal' | 'sheet' | 'wood' | 'plaster' | 'ceramic' | 'earth' | 'plastic' | 'fabric';

/** First picture and how many there are; width of the whole picture for a rifle bullet (m). */
const PICS: Record<MarkKind, [first: number, count: number, size: number]> = {
  stone: [0, 8, 0.135], metal: [8, 4, 0.066], sheet: [12, 4, 0.07], wood: [16, 4, 0.12], plaster: [20, 2, 0.12], ceramic: [22, 2, 0.12], earth: [24, 4, 0.24], plastic: [28, 2, 0.07], fabric: [30, 2, 0.05],
};
const COLS = 8, ROWS = 4;
const HIDDEN = -500;

export class BulletMarks {
  private readonly mesh: Mesh;
  private readonly mat: PBRMaterial;
  private readonly pos: Float32Array;
  private readonly nor: Float32Array;
  private readonly uv: Float32Array;
  private readonly col: Float32Array;
  private readonly l0: Float32Array | null = null;
  private readonly l1: Float32Array | null = null;
  private next = 0;
  private used = 0;
  /** Marks to be sent to the graphics card, first and last. */
  private lo = Infinity;
  private hi = -1;

  constructor(scene: Scene, base: string, readonly cap: number) {
    const m = (this.mat = new PBRMaterial('bulletMat', scene));
    const tex = (name: string) => {
      const t = new Texture(`${base}assets/fx/${name}.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      t.anisotropicFilteringLevel = 4;
      return t;
    };
    m.albedoTexture = tex('bullets');
    m.albedoTexture.hasAlpha = true;
    m.useAlphaFromAlbedoTexture = true;
    m.bumpTexture = tex('bullets_n');
    reliefUp(m);
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    m.metallic = 0;
    m.roughness = 0.62;
    m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
    m.backFaceCulling = false;
    m.disableDepthWrite = true;
    layOver(m, 10);
    limitLights(m, 2);
    this.pos = new Float32Array(cap * 12).fill(HIDDEN);
    this.nor = new Float32Array(cap * 12).fill(0);
    this.uv = new Float32Array(cap * 8);
    this.col = new Float32Array(cap * 16).fill(1);
    for (let i = 1; i < this.nor.length; i += 3) this.nor[i] = 1;
    const mesh = (this.mesh = new Mesh('bulletMarks', scene)), idx = new Uint16Array(cap * 6);
    for (let i = 0; i < cap; i++) idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6);
    mesh.setVerticesData(VertexBuffer.PositionKind, this.pos, true);
    mesh.setVerticesData(VertexBuffer.NormalKind, this.nor, true);
    mesh.setVerticesData(VertexBuffer.UVKind, this.uv, true);
    mesh.setVerticesData(VertexBuffer.ColorKind, this.col, true, 4);
    if (worldLight.place) {
      this.l0 = new Float32Array(cap * 16).fill(0.6);
      this.l1 = new Float32Array(cap * 16).fill(0.6);
      const e = scene.getEngine();
      mesh.setVerticesBuffer(new VertexBuffer(e, this.l0, 'wlI0', true, false, 4));
      mesh.setVerticesBuffer(new VertexBuffer(e, this.l1, 'wlI1', true, false, 4));
    }
    mesh.setIndices(idx);
    mesh.material = m;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    // on opaque surfaces: before the panes one may look through at them
    mesh.alphaIndex = 5;
    mesh.receiveShadows = true;
    mesh.freezeWorldMatrix();
    mesh.setEnabled(false);
  }

  /** Width of a mark, before it is fitted to the place. */
  static size(kind: MarkKind, cal: number): number {
    return PICS[kind][2] * cal * (0.82 + Math.random() * 0.36);
  }

  /** `grain`: the way the fibres run (wood); other marks are turned at random. */
  add(p: Vector3, n: Vector3, kind: MarkKind, size: number, tone: readonly [number, number, number], grain?: Vector3): void {
    if (!this.cap) return;
    const i = this.next, [first, count] = PICS[kind], pic = first + Math.floor(Math.random() * count);
    this.next = (this.next + 1) % this.cap;
    this.used = Math.max(this.used, i + 1);
    let x = grain ? grain.subtract(n.scale(Vector3.Dot(grain, n))) : new Vector3();
    if (x.lengthSquared() < 0.01) x = Vector3.Cross(Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), n);
    x.normalize();
    const y = Vector3.Cross(n, x), a = grain ? (Math.random() - 0.5) * 0.16 + (Math.random() < 0.5 ? Math.PI : 0) : Math.random() * 6.283, c = (Math.cos(a) * size) / 2, s = (Math.sin(a) * size) / 2, mirror = Math.random() < 0.5 ? -1 : 1;
    const u0 = (pic % COLS) / COLS, v0 = 1 - (Math.floor(pic / COLS) + 1) / ROWS, e = 0.02;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([q, r], k) => {
      const at = i * 12 + k * 3, dx = q! * c - r! * s, dy = q! * s + r! * c;
      this.pos[at] = p.x + x.x * dx + y.x * dy + n.x * 0.003;
      this.pos[at + 1] = p.y + x.y * dx + y.y * dy + n.y * 0.003;
      this.pos[at + 2] = p.z + x.z * dx + y.z * dy + n.z * 0.003;
      this.nor[at] = n.x;
      this.nor[at + 1] = n.y;
      this.nor[at + 2] = n.z;
      this.uv[i * 8 + k * 2] = u0 + (0.5 + q! * mirror * (0.5 - e)) / COLS;
      this.uv[i * 8 + k * 2 + 1] = v0 + (0.5 + r! * (0.5 - e)) / ROWS;
      for (let j = 0; j < 3; j++) this.col[i * 16 + k * 4 + j] = tone[j]!;
    });
    if (this.l0 && this.l1 && worldLight.place) {
      const l = worldLight.place.at(p.x + n.x * 0.3, p.y + n.y * 0.3, p.z + n.z * 0.3, LIGHT);
      for (let k = 0; k < 16; k++) (this.l0[i * 16 + k] = l[k & 3]!), (this.l1[i * 16 + k] = l[4 + (k & 3)]!);
    }
    this.touch(i);
  }

  private touch(i: number): void {
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i);
  }

  /** What was hit has gone or has moved. */
  clear(a?: Aabb): void {
    const P = this.pos, e = 0.04;
    for (let i = 0; i < this.used; i++) {
      const k = i * 12, x = (P[k]! + P[k + 6]!) / 2, y = (P[k + 1]! + P[k + 7]!) / 2, z = (P[k + 2]! + P[k + 8]!) / 2;
      if (y < HIDDEN + 1 || (a && (x < a.min.x - e || x > a.max.x + e || y < a.min.y - e || y > a.max.y + e || z < a.min.z - e || z > a.max.z + e))) continue;
      P.fill(HIDDEN, k, k + 12);
      this.touch(i);
    }
    if (!a) this.next = this.used = 0;
  }

  /** How many there are (tests). */
  get count(): number {
    let n = 0;
    for (let i = 0; i < this.used; i++) if (this.pos[i * 12 + 1]! > HIDDEN + 1) n++;
    return n;
  }

  /** Once a frame: what is new goes to the graphics card in one piece. */
  update(): void {
    if (this.hi < 0) return;
    const { lo, hi } = this, m = this.mesh;
    const send = (kind: string, a: Float32Array, per: number) => {
      const b = m.getVertexBuffer(kind)!;
      b.updateDirectly(a.subarray(lo * per, (hi + 1) * per), lo * per);
      // Babylon keeps what it was given last: give it the whole back (it restores a lost context from it)
      (b as unknown as { _buffer: { _data: Float32Array } })._buffer._data = a;
    };
    send(VertexBuffer.PositionKind, this.pos, 12);
    send(VertexBuffer.NormalKind, this.nor, 12);
    send(VertexBuffer.UVKind, this.uv, 8);
    send(VertexBuffer.ColorKind, this.col, 16);
    if (this.l0) send('wlI0', this.l0, 16);
    if (this.l1) send('wlI1', this.l1, 16);
    this.lo = Infinity;
    this.hi = -1;
    m.setEnabled(this.used > 0);
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.mat.dispose(false, true);
  }
}
const LIGHT = new Float32Array(8);
