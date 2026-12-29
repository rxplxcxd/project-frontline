import { Color3, MeshBuilder, PBRMaterial, StandardMaterial, TransformNode, Vector3, type AbstractMesh, type InstancedMesh, type Mesh, type Scene } from '../babylon';
import { partsOf, type MachineDef, type Machines, type MapDef, type PartDef, type PropPlacement, type ShuttleDef } from '@frontline/game-core';

/** What the map's own renderer can build around a point, to be moved about. */
export type BuildPart = (p: PartDef, name: string) => { node: TransformNode; casters: AbstractMesh[] };

interface Shuttle {
  d: ShuttleDef;
  load: TransformNode;
  trolley: TransformNode | null;
  ropes: { m: InstancedMesh; x: number; y: number; z: number }[];
  /** Yellow lamps that turn while it is on its way. */
  lamps: Mesh[];
}

const RED = new Color3(1, 0.13, 0.07), GREEN = new Color3(0.12, 1, 0.42), AMBER = new Color3(1, 0.6, 0.08), OFF = new Color3(0.035, 0.03, 0.025);

/**
 * Draws what moves in a map (game-core/machines.ts): the cars of a train, the load of a crane with its trolley and
 * ropes, lifts and doors. Built with the map in its own materials; where they are is what `Machines.look` says, so
 * whoever stands on one and the thing itself are always drawn at the same moment. The light on them is that of the
 * place they are at.
 */
export class MoverView {
  readonly casters: AbstractMesh[] = [];
  private readonly parts: TransformNode[][] = [];
  private readonly shuttles = new Map<number, Shuttle>();
  /** One lamp for each side of a track's signals, and whose track that is. */
  private readonly signals: { red: Mesh; green: Mesh; i: number; track: number }[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private t = 0;

  constructor(private readonly scene: Scene, private readonly map: MapDef, build: BuildPart, private readonly root: TransformNode) {
    const defs = map.machines ?? [];
    defs.forEach((d, i) => {
      const list = partsOf(d).map((p, k) => this.take(build(p, `${d.id}${k}`)));
      this.parts.push(list);
      for (const n of list) n.setEnabled(d.kind !== 'train');
      if (d.kind === 'shuttle') this.shuttles.set(i, this.shuttle(d, list[0]!, d.trolley ? this.take(build(d.trolley, `${d.id}_trolley`)) : null));
      else if (d.kind === 'train') this.lampsOf(d, i);
    });
  }

  private take(p: { node: TransformNode; casters: AbstractMesh[] }): TransformNode {
    p.node.parent = this.root;
    this.casters.push(...p.casters);
    return p.node;
  }

  private shuttle(d: ShuttleDef, load: TransformNode, trolley: TransformNode | null): Shuttle {
    const ropes: Shuttle['ropes'] = [], lamps: Mesh[] = [];
    if (d.ropes) {
      const src = MeshBuilder.CreateCylinder('rope', { diameter: 0.045, height: 1, tessellation: 6, cap: 0 }, this.scene), mat = new PBRMaterial('ropeMat', this.scene);
      mat.albedoColor = new Color3(0.07, 0.07, 0.075);
      mat.metallic = 0.5;
      mat.roughness = 0.55;
      src.material = mat;
      src.isVisible = false;
      src.parent = this.root;
      this.owned.push(mat);
      for (const at of d.ropes.at) {
        const m = src.createInstance('rope_i');
        m.parent = this.root;
        m.isPickable = false;
        ropes.push({ m, ...at });
      }
    }
    if (d.what === 'crane' && trolley && d.ropes) for (const x of [-3.4, 3.4]) lamps.push(this.lamp(`${d.id}_lamp`, new Vector3(x, d.ropes.top + 0.5, 1.2), 0.13, trolley));
    return { d, load, trolley, ropes, lamps };
  }

  private lamp(name: string, at: Vector3, r: number, parent: TransformNode): Mesh {
    const m = MeshBuilder.CreateSphere(name, { diameter: r * 2, segments: 8 }, this.scene), mat = new StandardMaterial(name + 'Mat', this.scene);
    mat.disableLighting = true;
    mat.emissiveColor = OFF.clone();
    m.material = mat;
    m.position.copyFrom(at);
    m.parent = parent;
    m.isPickable = false;
    this.owned.push(mat);
    return m;
  }

  /** The signals that stand beside a track show whether something comes on it. */
  private lampsOf(d: Extract<MachineDef, { kind: 'train' }>, i: number): void {
    for (const p of this.map.props as PropPlacement[]) {
      if (p.type === 'lever_frame') {
        // under the block instruments over the levers: for each track what the points say, and whether something comes
        const node = new TransformNode('block_lamps', this.scene);
        node.parent = this.root;
        node.position.set(p.pos.x, p.pos.y, p.pos.z);
        node.rotation.y = p.rotY;
        d.tracks.forEach((_, k) => this.block.push({ m: this.lamp(`block_${k}`, new Vector3(1.5 - k * 0.75, 2.345, -0.118), 0.026, node), i, k }));
        continue;
      }
      if (p.type !== 'signal') continue;
      const track = d.tracks.findIndex((t) => Math.abs(t.z - p.pos.z) < 2.6);
      if (track < 0) continue;
      // over the lenses of the head, the top one and the bottom one
      const node = new TransformNode('signal_lamps', this.scene);
      node.parent = this.root;
      node.position.set(p.pos.x, p.pos.y, p.pos.z);
      node.rotation.y = p.rotY;
      this.signals.push({ red: this.lamp('signal_red', new Vector3(-0.19, 4.62, 0), 0.105, node), green: this.lamp('signal_green', new Vector3(-0.19, 3.98, 0), 0.105, node), i, track });
    }
  }

  /** The lamps of the signal box. */
  private readonly block: { m: Mesh; i: number; k: number }[] = [];

  update(dt: number, m: Machines | null): void {
    this.t += dt;
    if (!m) return;
    this.parts.forEach((list, i) => {
      list.forEach((n, k) => {
        const mv = m.of[i]![k]!;
        if (n.isEnabled() !== mv.shown) n.setEnabled(mv.shown);
        if (!mv.shown) return;
        n.position.set(mv.show.x, mv.show.y, mv.show.z);
        n.rotation.y = mv.turn < 0 ? Math.PI : mv.showAngle;
      });
      const s = this.shuttles.get(i);
      if (s) {
        const at = m.of[i]![0]!.show, moving = !m.free(i);
        s.trolley?.position.set(at.x, 0, at.z);
        for (const r of s.ropes) {
          const low = at.y + r.y, top = s.d.ropes!.top;
          r.m.position.set(at.x + r.x, (low + top) / 2, at.z + r.z);
          r.m.scaling.y = Math.max(0.01, top - low);
        }
        s.lamps.forEach((l, k) => (l.material as StandardMaterial).emissiveColor.copyFrom(moving && Math.sin(this.t * 7 + k * 2.4) > 0.1 ? AMBER : OFF));
      }
    });
    for (const b of this.block) {
      const c = m.coming(b.i), here = c?.track === b.k, set = m.state[b.i]!.b === b.k;
      (b.m.material as StandardMaterial).emissiveColor.copyFrom(here ? (c.left > 0 && Math.sin(this.t * 9) < 0 ? OFF : RED) : set ? (m.called(b.i) && Math.sin(this.t * 5) < 0 ? OFF : AMBER) : OFF);
    }
    for (const s of this.signals) {
      const c = m.coming(s.i), on = c?.track === s.track;
      (s.green.material as StandardMaterial).emissiveColor.copyFrom(on ? GREEN : OFF);
      (s.red.material as StandardMaterial).emissiveColor.copyFrom(on ? OFF : RED);
    }
  }

  /** Everything in the picture once, or as it was: so that its shaders are there before the first train is. */
  all(on: boolean): void {
    for (const l of this.parts) for (const n of l) n.setEnabled(on);
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.casters.length = 0;
  }
}

