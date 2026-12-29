/**
 * What one sees of Last Train's machine besides its coaches (they are drawn like every moving part): the light in it, which it takes
 * along through the dark, the lamps over its doors, and the lamp on the signal desk.
 */
import { Color3, Matrix, MeshBuilder, StandardMaterial, type Mesh, type Scene, type TransformNode } from '../babylon';
import type { Machines, MapDef, MetroDef } from '@frontline/game-core';
import { worldLight } from './worldLight';

const OFF = new Color3(0.03, 0.03, 0.03), AMBER = new Color3(1, 0.55, 0.08), GREEN = new Color3(0.15, 1, 0.45), RED = new Color3(1, 0.12, 0.08);
const LIGHT: [number, number, number] = [0.62, 0.56, 0.45];

export class MetroView {
  private readonly def: MetroDef;
  private readonly over: Mesh;
  private readonly overMat: StandardMaterial;
  private readonly signal: Mesh[] = [];
  private readonly signalMat: StandardMaterial;

  constructor(private readonly scene: Scene, map: MapDef, root: TransformNode) {
    const d = (this.def = map.machines!.find((m): m is MetroDef => m.kind === 'metro')!);
    const lit = (name: string): StandardMaterial => {
      const mat = new StandardMaterial(name, scene);
      mat.disableLighting = true;
      mat.emissiveColor = OFF.clone();
      return mat;
    };
    this.overMat = lit('metro_door_lamp');
    this.signalMat = lit('metro_signal_lamp');
    this.over = MeshBuilder.CreateBox('metro_door_lamps', { width: 0.14, height: 0.05, depth: 0.05 }, scene);
    this.over.material = this.overMat;
    const at = new Float32Array(d.doors.length * 2 * 16);
    d.doors.flatMap((x) => [-1, 1].map((s) => [x, s] as const)).forEach(([x, s], i) => Matrix.Translation(x, 2.27, s * (d.wide + 0.02)).copyToArray(at, i * 16));
    this.over.thinInstanceSetBuffer('matrix', at, 16, true);
    for (const c of d.controls) {
      const q = MeshBuilder.CreateSphere('metro_signal', { diameter: 0.08, segments: 8 }, scene);
      q.position.set(c.at.x + 0.3, c.at.y + 0.12, c.at.z + 0.05);
      q.material = this.signalMat;
      this.signal.push(q);
    }
    for (const q of [this.over, ...this.signal]) (q.parent = root), (q.isPickable = false), (q.receiveShadows = false);
    worldLight.car = { min: [0, -500, 0], max: [0, -500, 0], col: [...LIGHT], out: 0.4 };
  }

  update(m: Machines | null): void {
    const t = m?.metro();
    if (!m || !t) return;
    const d = this.def, p = m.of[t.i]![0]!.show, car = worldLight.car!, blink = Math.sin(m.clock * 12) > 0;
    car.min = [p.x - d.half + 0.12, p.y - 0.02, p.z - d.wide + 0.1];
    car.max = [p.x + d.half - 0.12, p.y + 2.24, p.z + d.wide - 0.1];
    this.over.position.set(p.x, p.y, p.z);
    this.overMat.emissiveColor.copyFrom(t.at.phase === 'closing' ? (blink ? AMBER : OFF) : t.at.phase === 'open' ? GREEN : OFF);
    const s = m.state[t.i]!, held = s.a > 0 && m.clock - s.t < d.hold;
    this.signalMat.emissiveColor.copyFrom(held ? RED : t.at.phase === 'open' ? GREEN : OFF);
  }

  dispose(): void {
    for (const q of [this.over, ...this.signal]) q.dispose();
    this.overMat.dispose();
    this.signalMat.dispose();
    worldLight.car = null;
    void this.scene;
  }
}
