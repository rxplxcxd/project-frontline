import { Color3, Constants, MeshBuilder, PBRMaterial, RawTexture, StandardMaterial, Texture, Matrix, type Mesh, type Scene, type TransformNode } from '../babylon';
import { BoxFlag, frostOf, served, type FreezeDef, type Loop, type Machines, type MapBox, type MapDef, type ThermalDef } from '@frontline/game-core';
import { copyMaterial } from '../copyMaterial';
import { worldLight } from './worldLight';

/** Below this share of its warmth a loop shows rime, and it is white all over at the lower one. */
const RIME = [0.7, 0.12] as const;
const AMBER = new Color3(1, 0.55, 0.06), RED = new Color3(1, 0.1, 0.05), GREEN = new Color3(0.15, 1, 0.4), BLUE = new Color3(0.2, 0.55, 1), OFF = new Color3(0.03, 0.03, 0.03);
/** Seconds the light of the lamps takes to be seen in the fog (they go out when the generator stops). */
const DIM = 0.4;

/** Frost flowers: thick at first where the picture is bright, everywhere as the pane freezes through. */
function flowers(scene: Scene): RawTexture {
  const n = 256, a = new Uint8Array(n * n * 4), seeds = Array.from({ length: 22 }, (_, i) => [((i * 0.618) % 1) * n, ((i * 0.381 + 0.13) % 1) * n, i * 1.7] as const);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let v = 0;
      for (const [sx, sy, t] of seeds) {
        // (it repeats: the nearest copy of every flower)
        const dx = ((x - sx + n * 1.5) % n) - n / 2, dy = ((y - sy + n * 1.5) % n) - n / 2, r = Math.hypot(dx, dy), w = Math.atan2(dy, dx) + t;
        const arm = Math.abs(Math.cos(w * 3 + Math.sin(r * 0.11 + t) * 0.35)), barb = 0.5 + 0.5 * Math.cos(r * 0.62 + Math.abs(Math.sin(w * 3)) * r * 0.32);
        v = Math.max(v, (arm ** 6 * 0.75 + arm ** 2 * barb * 0.45) * Math.max(0, 1 - r / 74));
      }
      const g = Math.round(40 + 215 * Math.min(1, v * 1.25));
      a.set([255, 255, 255, g], (y * n + x) * 4);
    }
  const t = RawTexture.CreateRGBATexture(a, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
  t.hasAlpha = true;
  return t;
}

/** What one sees of a station that cannot be warm everywhere: rime on walls, ice on floors, frost on panes, fog in the deep store, and the lamps that tell of it. */
export class ColdView {
  private readonly panes: { mesh: Mesh; mat: PBRMaterial; boxes: MapBox[]; left: number }[] = [];
  /** Over the valve board, one for each loop; over the doors of the store. */
  private readonly board: StandardMaterial[] = [];
  private readonly doors: StandardMaterial[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly heat: ThermalDef;
  private readonly store: FreezeDef;
  private lit = 1;

  constructor(private readonly scene: Scene, map: MapDef, frost: PBRMaterial, root: TransformNode) {
    this.heat = map.machines!.find((d) => d.kind === 'thermal') as ThermalDef;
    this.store = map.machines!.find((d) => d.kind === 'freeze') as FreezeDef;
    const pic = flowers(scene);
    this.owned.push(pic);
    for (const l of [0, 1, 2] as const) {
      const boxes = map.boxes.filter((b) => b.frost === l && !(b.flags & BoxFlag.INVISIBLE));
      if (!boxes.length) continue;
      const mat = copyMaterial(frost, `frost_${l}`);
      mat.opacityTexture = pic;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.alpha = 0;
      // one box for all: the pane itself, a hair thicker
      const mesh = MeshBuilder.CreateBox(`frost_${l}`, { size: 1 }, scene);
      mesh.material = mat;
      mesh.parent = root;
      mesh.isPickable = false;
      mesh.alphaIndex = 11;
      mesh.receiveShadows = false;
      mesh.setEnabled(false);
      this.panes.push({ mesh, mat, boxes, left: -1 });
      this.owned.push({ dispose: () => mat.dispose(false, false) });
    }
    const lamp = (x: number, y: number, z: number, r: number): StandardMaterial => {
      const m = MeshBuilder.CreateSphere('cold_lamp', { diameter: r * 2, segments: 8 }, scene), mat = new StandardMaterial('cold_lampMat', scene);
      mat.disableLighting = true;
      mat.emissiveColor = OFF.clone();
      m.material = mat;
      m.position.set(x, y, z);
      m.parent = root;
      m.isPickable = false;
      this.owned.push(mat);
      return mat;
    };
    for (const c of this.heat.controls) this.board.push(lamp(c.at.x, c.at.y + 0.86, c.at.z + 0.42, 0.045));
    for (const d of map.machines!) if (d.kind === 'gate') for (const s of [-1, 1]) this.doors.push(lamp(d.at.x + (d.axis === 'z' ? s * 0.24 : 0), d.at.y + (d.at.y ? 2.45 : 2.7), d.at.z + (d.axis === 'x' ? s * 0.24 : 0), 0.045));
    worldLight.fogRoom = { min: [this.store.room.min.x, this.store.room.min.y, this.store.room.min.z], max: [this.store.room.max.x, this.store.room.max.y, this.store.room.max.z], k: 0, col: [0.5, 0.56, 0.6] };
  }

  /** `whole`: does this pane still stand? */
  update(dt: number, m: Machines | null, whole: (b: MapBox) => boolean): void {
    if (!m) return;
    const now = m.clock, f = m.frozen(now), s = m.state[m.defs.indexOf(this.heat)]!;
    for (const l of [0, 1, 2] as const) worldLight.rime[l] = Math.min(1, Math.max(0, (RIME[0] - m.warm(l, now)) / (RIME[0] - RIME[1])));
    this.panes.forEach((p, i) => {
      const k = frostOf(m.warm(p.boxes[0]!.frost as Loop, now)), on = k > 0.01;
      if (p.mesh.isEnabled() !== on) p.mesh.setEnabled(on);
      if (!on) return;
      p.mat.alpha = Math.min(1, k * 1.05);
      (p.mat.opacityTexture as Texture).level = 1;
      // (more than one would shows as the flowers grow together)
      p.mat.albedoColor.set(1.05, 1.08, 1.1);
      const stand = p.boxes.filter(whole);
      if (stand.length !== p.left) this.place(i, stand);
    });
    const power = s.a < 3, blink = Math.sin(now * 9) > 0;
    this.lit += ((power ? 1 : 0.12) - this.lit) * Math.min(1, dt / DIM);
    this.board.forEach((q, l) => q.emissiveColor.copyFrom(!power ? OFF : served(s, l as Loop) ? GREEN : m.warm(l as Loop, now) > 0.3 && !blink ? OFF : BLUE));
    const c = f?.phase === 'warn' ? (blink ? AMBER : OFF) : f?.phase === 'shut' ? RED : f?.phase === 'vent' ? (blink ? RED : OFF) : GREEN;
    for (const q of this.doors) q.emissiveColor.copyFrom(c);
    const room = worldLight.fogRoom;
    if (room && f) {
      // nobody sees farther than `sight`: a twentieth is left of what stands there
      room.k = f.fog * f.fog * (3 / f.def.sight);
      const g = this.lit * (0.35 + 0.65 * Math.min(1, worldLight.sky * 2));
      room.col = [0.44 * g, 0.5 * g, 0.55 * g];
    }
  }

  private place(i: number, stand: MapBox[]): void {
    const p = this.panes[i]!, at = new Float32Array(stand.length * 16);
    stand.forEach((b, k) => Matrix.Scaling(b.max.x - b.min.x + 0.008, b.max.y - b.min.y + 0.008, b.max.z - b.min.z + 0.008).multiply(Matrix.Translation((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2)).copyToArray(at, k * 16));
    p.left = stand.length;
    p.mesh.isVisible = stand.length > 0;
    if (stand.length) p.mesh.thinInstanceSetBuffer('matrix', at, 16, false);
  }

  /** Everything in the picture once, so that its shaders are there. */
  all(on: boolean): void {
    for (const p of this.panes) {
      if (on) this.place(this.panes.indexOf(p), p.boxes);
      p.mat.alpha = on ? 0.5 : 0;
      p.mesh.setEnabled(on);
    }
  }

  dispose(): void {
    for (const p of this.panes) p.mesh.dispose();
    for (const o of this.owned) o.dispose();
    worldLight.rime = [0, 0, 0];
    worldLight.fogRoom = null;
  }
}
