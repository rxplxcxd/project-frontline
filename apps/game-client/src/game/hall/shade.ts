import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, type Mesh, type Scene } from '../../engine/babylon';

/** A soft dark patch under what stands or hangs over something: people and weapons are not in the hall's baked light. */
export class Shade {
  readonly mesh: Mesh;
  private readonly mat: StandardMaterial;
  private readonly tex: DynamicTexture;

  constructor(scene: Scene, name: string) {
    const n = 64, t = (this.tex = new DynamicTexture(`${name}Tex`, { width: n, height: n }, scene, true)), g = t.getContext() as CanvasRenderingContext2D, px = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const r = Math.min(1, Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2)), k = 1 - r * r;
        px.data[(y * n + x) * 4 + 3] = Math.round(255 * k * k * (0.55 + 0.45 * k));
      }
    g.putImageData(px, 0, 0);
    t.hasAlpha = true;
    t.update();
    const m = (this.mat = new StandardMaterial(name, scene));
    m.diffuseColor = m.specularColor = m.emissiveColor = Color3.Black();
    m.disableLighting = true;
    m.opacityTexture = t;
    m.disableDepthWrite = true;
    m.zOffset = -2;
    this.mesh = MeshBuilder.CreateGround(name, { width: 1, height: 1 }, scene);
    this.mesh.material = m;
    this.mesh.isPickable = false;
  }

  /** Middle, size along x and z, how dark. */
  put(x: number, y: number, z: number, w: number, d: number, dark: number, yaw = 0): void {
    this.mesh.position.set(x, y, z);
    this.mesh.scaling.set(w, 1, d);
    this.mesh.rotation.y = yaw;
    this.mat.alpha = dark;
  }

  dispose(): void {
    this.mesh.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
