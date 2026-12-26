import { BoundingInfo, TransformNode, Vector3, type Bone, type Mesh, type Node, type Scene, type Skeleton } from '../babylon';
import { FORE, Joints, TWIST, UPPER, type Bones, type HandPose } from './bones';
import type { Worn } from './wear';

/** So much of the hand's turn a sleeve takes along at its end; skin takes half, half way down. */
const CUFF = 0.8;

interface Shown {
  mesh: Mesh;
  skeleton: Skeleton;
  bones: Bone[];
  sleeve: boolean;
}

/**
 * One arm of the player as it is drawn: hand or glove, and sleeve or skin up to beyond the elbow. The models show a left arm; behind a
 * mirror they are a right one, and so are all sums (bones.ts).
 */
export class Arm {
  readonly root: TransformNode;
  readonly joints: Joints;
  private shown: Shown[] = [];
  private worn: Worn | null = null;
  private readonly long = new Vector3(1, 1, 1);

  constructor(private readonly scene: Scene, private readonly side: 'R' | 'L', parent: Node, private readonly bones: Bones) {
    this.root = new TransformNode(`vm_arm${side}`, scene);
    this.root.parent = parent;
    if (side === 'R') this.root.scaling.x = -1;
    this.joints = new Joints(bones.names.length);
  }

  get meshes(): Mesh[] {
    return this.shown.map((s) => s.mesh);
  }
  /** Hand and forearm with their joints; the second is what one sees of the arm: a sleeve, or its skin. */
  get skins(): readonly { mesh: Mesh; skeleton: Skeleton }[] {
    return this.shown;
  }
  get outside(): { mesh: Mesh; skeleton: Skeleton } {
    return this.shown[1]!;
  }

  /** Puts on somebody's hand and sleeve; `each` is told about every new mesh. */
  wear(w: Worn, each: (m: Mesh) => void): void {
    if (w === this.worn) return;
    const old = this.shown;
    this.worn = w;
    this.shown = w.pieces.map((p) => {
      const name = `${p.mesh.name}_${this.side}`, mesh = p.mesh.clone(name, this.root, true, false) as Mesh, skeleton = p.skeleton.clone(name, name);
      mesh.setEnabled(true);
      mesh.position.setAll(0);
      mesh.rotationQuaternion = null;
      mesh.rotation.setAll(0);
      mesh.scaling.setAll(1);
      mesh.skeleton = skeleton;
      mesh.material = p.material;
      mesh.setBoundingInfo(new BoundingInfo(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)));
      const size = new Vector3(w.size, w.size, w.size);
      for (const b of skeleton.bones) b.linkTransformNode(null);
      const bones = this.bones.names.map((n) => skeleton.bones.find((b) => b.name === n)!);
      for (const b of bones) b.scaling = size;
      each(mesh);
      return { mesh, skeleton, bones, sleeve: p.sleeve };
    });
    for (const s of old) {
      s.mesh.dispose(false, false);
      s.skeleton.dispose();
    }
  }

  /** The wrist to where `pose` says (mirrored for the left arm), the arm behind it as an arm would. See Bones.solve. */
  place(pose: HandPose, shoulder: Vector3, hang: Vector3, follow: number, least?: number): void {
    const { joints: j } = this, size = this.worn?.size ?? 1;
    this.bones.solve(j, pose, shoulder, hang, follow, size, least);
    this.long.set(size, size, size * j.grown);
    for (const s of this.shown) {
      s.bones[UPPER]!.scaling = this.long;
      if (s.sleeve) this.bones.forearm(j, CUFF, j.Q[TWIST]!);
      // file and sums are mirror images of each other
      for (let i = 0; i < (s.sleeve ? FORE + 2 : j.P.length); i++) {
        const b = s.bones[i]!, q = j.Q[i]!, p = j.P[i]!;
        b.rotationQuaternion.set(q.x, -q.y, -q.z, q.w);
        b.rotationQuaternion = b.rotationQuaternion;
        b.position.set(-p.x, p.y, p.z);
        b.position = b.position;
      }
    }
  }

  /** Which way the forearm points if the elbow just hangs. */
  easy(wrist: Vector3, shoulder: Vector3, hang: Vector3, least: number, out: Vector3): Vector3 {
    return this.bones.easy(wrist, shoulder, hang, this.worn?.size ?? 1, least, out);
  }

  dispose(): void {
    for (const s of this.shown) {
      s.mesh.dispose(false, false);
      s.skeleton.dispose();
    }
    this.root.dispose();
  }
}
