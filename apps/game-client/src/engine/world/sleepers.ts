import { Constants, Material, Mesh, PBRMaterial, RawTexture, Texture, VertexData, type Scene, type TransformNode, type Vector3 } from '../babylon';

/** Railway sleepers (m): from one to the next, across the timber, along it, its top above the soil. */
export const SLEEPER = { gap: 0.65, wide: 0.26, long: 2.6, top: 0.1 };

/** One place takes five numbers: x, y of the soil, z, and the direction across the track. */
export const PLACE = 5;

const MOST = 420;

/**
 * The timbers around the player. Farther away a flat strip shows them in the same places
 * (stripMaterial): its pattern blurs with the distance, where thousands of thin boxes would flicker.
 */
export class Sleepers {
  private readonly mesh: Mesh;
  private readonly mats = new Float32Array(MOST * 16);
  private x = 1e9;
  private z = 1e9;

  constructor(scene: Scene, material: Material, metres: number, private readonly places: Float32Array, private readonly reach: number, parent: TransformNode, shadows: boolean) {
    const m = (this.mesh = new Mesh('sleepers', scene)), l = SLEEPER.long / 2, w = SLEEPER.wide / 2, h = SLEEPER.top;
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    // the grain runs along the timber: along v in the picture
    const quad = (p: [number, number, number][], n: [number, number, number]) => {
      const at = pos.length / 3;
      for (const [x, y, z] of p) {
        pos.push(x, y, z);
        nrm.push(...n);
        uv.push((n[1] ? z : n[2] ? y + 0.4 : z + 0.8) / metres, (n[0] ? y : x) / metres);
      }
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    };
    // corner order: outside in front under Babylon's left-handed default
    quad([[-l, h, -w], [l, h, -w], [l, h, w], [-l, h, w]].reverse() as [number, number, number][], [0, 1, 0]);
    quad([[-l, 0, w], [l, 0, w], [l, h, w], [-l, h, w]], [0, 0, 1]);
    quad([[-l, 0, -w], [-l, h, -w], [l, h, -w], [l, 0, -w]], [0, 0, -1]);
    quad([[l, 0, -w], [l, h, -w], [l, h, w], [l, 0, w]], [1, 0, 0]);
    quad([[-l, 0, -w], [-l, 0, w], [-l, h, w], [-l, h, -w]], [-1, 0, 0]);
    const d = new VertexData();
    Object.assign(d, { positions: pos, normals: nrm, uvs: uv, indices: idx });
    d.applyToMesh(m, false);
    m.material = material;
    m.parent = parent;
    m.isPickable = false;
    m.receiveShadows = shadows;
    m.alwaysSelectAsActiveMesh = true;
    m.thinInstanceSetBuffer('matrix', this.mats, 16, false);
    // one of no size, so that the shader is made while the map loads
    m.thinInstanceCount = 1;
  }

  update(_dt: number, cam: Vector3): void {
    if (Math.hypot(cam.x - this.x, cam.z - this.z) < 6) return;
    this.x = cam.x;
    this.z = cam.z;
    const p = this.places, r2 = this.reach * this.reach, a = this.mats;
    let n = 0;
    for (let i = 0; i < p.length && n < MOST; i += PLACE) {
      const dx = p[i]! - cam.x, dz = p[i + 2]! - cam.z;
      if (dx * dx + dz * dz > r2) continue;
      const o = n++ * 16, nx = p[i + 3]!, nz = p[i + 4]!;
      a.fill(0, o, o + 16);
      a[o] = nx;
      a[o + 2] = nz;
      a[o + 5] = 1;
      a[o + 8] = -nz;
      a[o + 10] = nx;
      a[o + 12] = p[i]!;
      a[o + 13] = p[i + 1]!;
      a[o + 14] = p[i + 2]!;
      a[o + 15] = 1;
    }
    this.mesh.setEnabled(n > 0);
    if (!n) return;
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  dispose(): void {
    this.mesh.dispose();
  }
}

/** The far view: wood where the timbers lie, nothing in between. */
export function stripMaterial(scene: Scene, m: PBRMaterial, metres: number, aniso: number): RawTexture {
  const n = 64, data = new Uint8Array(n * 4), half = SLEEPER.wide / SLEEPER.gap / 2;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, d = Math.min(u, 1 - u), v = Math.round(255 * Math.min(1, Math.max(0, (half - d) * n + 0.5)));
    data.fill(v, i * 4, i * 4 + 4);
  }
  const t = new RawTexture(data, n, 1, Constants.TEXTUREFORMAT_RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = aniso;
  t.uScale = metres / SLEEPER.gap;
  t.getAlphaFromRGB = true;
  m.opacityTexture = t;
  m.transparencyMode = Material.MATERIAL_ALPHABLEND;
  m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
  m.disableDepthWrite = true;
  return t;
}
