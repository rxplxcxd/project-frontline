import { Color3, Color4, DynamicTexture, Mesh, MeshBuilder, PBRMaterial, Quaternion, StandardMaterial, TransformNode, Vector3, VertexBuffer, VertexData, type InstancedMesh, type Scene } from './babylon';
import type { FlagState, FlagStand } from '@frontline/game-core';
import { tintCopies, type BakedPart } from './assets';

/** The cloth: columns and rows of its net, its size (m), and how high up the pole its upper edge is. */
const NX = 14, NY = 8, W = 1.0, H = 0.6, TOP = 2.0;
/** In the foot the pole stands that much above the ground. */
const FOOT = 0.06;
/** What is on a cloth: its ground, a second colour along the pole and the free edge, and the emblem as the paths of a 24 grid. */
export interface Colours {
  ground: string;
  band: string;
  sign: string;
  emblem: { d: string; cut: boolean }[];
}
/** On somebody's back: the lower end of the pole, and which way they look. */
export interface Carried {
  at: Vector3;
  yaw: number;
  lean: number;
}

interface Flag {
  node: TransformNode;
  pole: TransformNode;
  stand: TransformNode;
  cloth: Mesh;
  mat: PBRMaterial;
  tex: DynamicTexture;
  ring: Mesh;
  ringMat: StandardMaterial;
  parts: InstancedMesh[];
  /** Where it was in the picture before: the cloth trails behind. */
  was: Vector3;
  drift: Vector3;
  yaw: number;
}

/** The two flags of Capture the Flag: in their foot, on somebody's back or lying where they fell. Made with the first match and kept. */
export class FlagView {
  /** Light at a place. */
  light: (p: Vector3) => Color3 | null = () => null;
  private flags: Flag[] = [];
  private t = 0;
  private readonly at = new Vector3();

  constructor(private readonly scene: Scene, stand: BakedPart[] = [], pole: BakedPart[] = []) {
    for (const p of [...stand, ...pole]) tintCopies(p.mesh);
    this.flags = [0, 1].map((i) => this.make(i, stand, pole));
    this.sources = [...[...stand, ...pole].map((p) => p.mesh)];
    this.clear();
  }

  readonly sources: Mesh[];

  private make(i: number, stand: BakedPart[], pole: BakedPart[]): Flag {
    const { scene } = this, node = new TransformNode('flag' + i, scene), foot = new TransformNode('flag_foot' + i, scene), up = new TransformNode('flag_pole' + i, scene), parts: InstancedMesh[] = [];
    up.parent = node;
    for (const [list, to] of [[stand, foot], [pole, up]] as const) for (const p of list) {
      const c = p.mesh.createInstance('flagI');
      c.parent = to;
      c.position.setAll(0);
      c.instancedBuffers.color = new Color4(1, 1, 1, 1);
      c.isPickable = false;
      parts.push(c);
    }
    const cloth = new Mesh('flag_cloth' + i, scene), data = new VertexData(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) {
      pos.push(0, TOP - (y / NY) * H, (x / NX) * W);
      uv.push(x / NX, 1 - y / NY);
      if (x < NX && y < NY) {
        const a = y * (NX + 1) + x;
        idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
      }
    }
    data.positions = pos;
    data.uvs = uv;
    data.indices = idx;
    data.normals = new Array<number>(pos.length).fill(0);
    VertexData.ComputeNormals(pos, idx, data.normals);
    data.applyToMesh(cloth, true);
    cloth.parent = up;
    cloth.isPickable = false;
    cloth.alwaysSelectAsActiveMesh = true;
    const tex = new DynamicTexture('flagTex' + i, { width: 384, height: 232 }, scene, true), mat = new PBRMaterial('flagMat' + i, scene);
    // (one that was never painted is never ready, and the loading waits for all of them)
    tex.update(true);
    tex.anisotropicFilteringLevel = 4;
    mat.albedoTexture = tex;
    mat.metallic = 0;
    mat.roughness = 0.86;
    mat.backFaceCulling = false;
    mat.twoSidedLighting = true;
    cloth.material = mat;
    const ring = MeshBuilder.CreateTorus('flagRing' + i, { diameter: 2.8, thickness: 0.045, tessellation: 64 }, scene), ringMat = new StandardMaterial('flagRingMat' + i, scene);
    ringMat.disableLighting = true;
    ringMat.alpha = 0.6;
    ring.material = ringMat;
    ring.isPickable = false;
    return { node, pole: up, stand: foot, cloth, mat, tex, ring, ringMat, parts, was: new Vector3(), drift: new Vector3(), yaw: 0 };
  }

  begin(stands: readonly FlagStand[], colours: readonly Colours[]): void {
    for (const s of stands) {
      const f = this.flags[s.team]!;
      f.stand.position.set(s.pos.x, s.pos.y, s.pos.z);
      f.ring.position.set(s.pos.x, s.pos.y + 0.03, s.pos.z);
      f.yaw = s.pos.x < 0 ? 0.5 : Math.PI + 0.5;
      f.was.set(s.pos.x, s.pos.y, s.pos.z);
      f.drift.setAll(0);
      paint(f.tex, colours[s.team]!);
      for (const n of [f.node, f.stand]) n.setEnabled(true);
      f.ring.setEnabled(true);
    }
  }

  /** `carried`: by the team whose flag it is; null when nobody is seen with it. `colour`: of a team. */
  update(dt: number, state: readonly FlagState[], carried: (team: number) => Carried | null, colour: (team: number) => Color3): void {
    this.t += dt;
    for (const s of state) {
      const f = this.flags[s.team]!, back = s.carrier ? carried(s.team) : null, on = !!back || (!s.carrier && !!s.at);
      if (f.node.isEnabled() !== on) f.node.setEnabled(on);
      const home = colour(s.team);
      f.ringMat.emissiveColor.copyFrom(home).scaleInPlace(s.home ? 0.9 : 0.3 + 0.3 * Math.abs(Math.sin(this.t * 3)));
      const still = this.light(this.at.set(f.stand.position.x, f.stand.position.y + 0.3, f.stand.position.z));
      if (!on) {
        this.tint(f, still, still);
        continue;
      }
      const n = f.node;
      if (back) {
        n.position.copyFrom(back.at);
        n.rotationQuaternion = Quaternion.RotationYawPitchRoll(back.yaw, back.lean - 0.1, 0);
        f.pole.rotation.y = Math.PI;
      } else if (s.home) {
        n.position.set(s.at!.x, s.at!.y + FOOT, s.at!.z);
        n.rotationQuaternion = Quaternion.RotationYawPitchRoll(f.yaw, 0, 0);
        f.pole.rotation.y = 0;
      } else {
        // where it fell it leans, stuck between whatever lies about
        n.position.set(s.at!.x, s.at!.y, s.at!.z);
        n.rotationQuaternion = Quaternion.RotationYawPitchRoll(f.yaw, 0.32, 0.1);
        f.pole.rotation.y = 0;
      }
      // how fast it goes, seen from the pole
      if (dt > 0) {
        const d = n.position.subtract(f.was).scaleInPlace(1 / dt);
        if (d.lengthSquared() > 400) d.setAll(0);
        Vector3.LerpToRef(f.drift, d, 1 - Math.exp(-dt * 6), f.drift);
      }
      f.was.copyFrom(n.position);
      this.wave(f, Math.min(1, Math.hypot(f.drift.x, f.drift.z) / 6));
      this.tint(f, this.light(this.at.set(n.position.x, n.position.y + 1.6, n.position.z)), still);
    }
  }

  private tint(f: Flag, here: Color3 | null, still: Color3 | null): void {
    for (const p of f.parts) {
      const c = p.parent === f.stand ? still : here;
      if (c) (p.instancedBuffers.color as Color4).set(c.r, c.g, c.b, 1);
    }
    if (here) f.mat.albedoColor.copyFromFloats(here.r, here.g, here.b);
  }

  /** Air moves it a little; whoever runs with it draws it out behind them. The farther from the pole the more, and it hangs. */
  private wave(f: Flag, run: number): void {
    const pos = f.cloth.getVerticesData(VertexBuffer.PositionKind)!, nor = f.cloth.getVerticesData(VertexBuffer.NormalKind)!, t = this.t * (1.1 + run * 1.6) + f.stand.position.x;
    for (let y = 0, i = 0; y <= NY; y++) {
      for (let x = 0; x <= NX; x++, i += 3) {
        const u = x / NX, v = y / NY, ph = u * 7.5 - t * 4.2, sag = (0.34 - 0.22 * run) * u * u;
        const out = Math.sin(ph + v * 1.1) * (0.055 + 0.03 * run) * u ** 0.8 + Math.sin(ph * 0.47 - v * 2.2 + 1) * 0.07 * u;
        pos[i] = out;
        pos[i + 1] = TOP - v * H * (1 - 0.06 * u) - sag * H * 1.5 - 0.02 * Math.cos(ph) * u;
        pos[i + 2] = 0.02 + u * W * (1 - 0.13 * (1 - run)) - 0.05 * v * u;
      }
    }
    VertexData.ComputeNormals(pos, f.cloth.getIndices(), nor);
    f.cloth.updateVerticesData(VertexBuffer.PositionKind, pos);
    f.cloth.updateVerticesData(VertexBuffer.NormalKind, nor);
  }

  clear(): void {
    for (const f of this.flags) for (const n of [f.node, f.stand, f.ring]) n.setEnabled(false);
  }
}

/** The colours of a side: a band along the pole, a narrow one at the free edge, the emblem between them, sewn and used cloth. */
function paint(tex: DynamicTexture, c: Colours): void {
  const { width: w, height: h } = tex.getSize(), g = tex.getContext() as CanvasRenderingContext2D;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = c.ground;
  g.fillRect(0, 0, w, h);
  g.fillStyle = c.band;
  g.fillRect(0, 0, w * 0.13, h);
  g.fillStyle = c.sign;
  g.fillRect(w * 0.13, 0, w * 0.018, h);
  g.fillRect(w * 0.95, 0, w * 0.05, h);
  const k = (h * 0.74) / 24;
  g.setTransform(k, 0, 0, k, w * 0.545 - 12 * k, h / 2 - 12 * k);
  for (const p of c.emblem) {
    g.fillStyle = p.cut ? c.ground : c.sign;
    g.fill(new Path2D(p.d), 'evenodd');
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  // weave and wear: every thread a little different, dirt toward the edges
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, edge = Math.min(x, w - x, y, h - y) / 26, r = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, n = r - Math.floor(r);
    const m = (0.9 + 0.1 * n - ((x + y) & 1) * 0.05) * (0.8 + 0.2 * Math.min(1, edge)) * (0.95 + 0.05 * Math.sin(x * 0.045 + Math.sin(y * 0.06) * 2));
    for (let j = 0; j < 3; j++) d[i + j] = d[i + j]! * m;
  }
  g.putImageData(img, 0, 0);
  // seams
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 1.5;
  g.setLineDash([5, 3]);
  g.strokeRect(5, 5, w - 10, h - 10);
  tex.update(true);
}
