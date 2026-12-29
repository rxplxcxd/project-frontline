import { Color3, Mesh, Texture, VertexData, type PBRMaterial, type RawTexture, type Scene, type TransformNode } from '../babylon';
import type { MapDef } from '@frontline/game-core';
import { copyMaterial } from '../copyMaterial';

/** Metres one repeat of the ripples covers, and how fast they drift (m/s). */
const WAVE = 2.6, DRIFT = 0.05;

/** The surface of a swimming pool: clear enough to see the tiles, with small waves that carry the lamps. */
export class PoolView {
  private readonly bump: Texture | null = null;

  constructor(scene: Scene, map: MapDef, glass: PBRMaterial, ripple: Texture | null, root: TransformNode) {
    const m = copyMaterial(glass, 'pool');
    m.albedoColor = Color3.FromHexString('#2f9fb4').toLinearSpace();
    m.alpha = 0.42;
    m.roughness = 0.06;
    if (ripple) {
      // the picture is the sea's, its place is the pool's own
      const t = (ripple as RawTexture).clone() as Texture | null;
      if (t) {
        t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
        t.level = 0.35;
        this.bump = m.bumpTexture = t;
        this.update(0);
      }
    }
    for (const q of map.pools ?? []) {
      const s = new Mesh('pool', scene), v = new VertexData(), { min, max } = q, y = max.y;
      v.positions = [min.x, y, min.z, max.x, y, min.z, max.x, y, max.z, min.x, y, max.z];
      v.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
      v.uvs = [min.x, min.z, max.x, min.z, max.x, max.z, min.x, max.z].map((c) => c / WAVE);
      v.indices = [0, 1, 2, 0, 2, 3];
      v.applyToMesh(s);
      s.material = m;
      s.isPickable = false;
      s.alphaIndex = 9;
      s.parent = root;
      s.freezeWorldMatrix();
    }
    root.onDisposeObservable.addOnce(() => {
      this.bump?.dispose();
      m.dispose();
    });
  }

  update(now: number): void {
    if (!this.bump) return;
    // (never quite at nought: a picture that lies exactly in its place takes another shader, and that would be built in the middle of a match)
    this.bump.uOffset = 0.137 + ((now * DRIFT) / WAVE) % 1;
    this.bump.vOffset = (now * DRIFT * 0.6) / WAVE + 0.02 * Math.sin(now * 0.9);
  }
}
