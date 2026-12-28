import { Color3, Color4, Mesh, PBRMaterial, Quaternion, StandardMaterial, TransformNode, Vector3, MeshBuilder, type InstancedMesh, type Scene } from './babylon';
import type { RoundState, SiegeSite } from '@frontline/game-core';
import { tintCopies, type BakedPart } from './assets';

/** Seconds between two blinks (and beeps) with so much of the fuse left: slow at first, almost one tone at the end. */
export const blinkEvery = (left: number, fuse: number): number => 0.09 + 0.91 * Math.min(1, Math.max(0, left / fuse)) ** 0.75;

/**
 * The charge of Search and Destroy: on somebody's back, lying about, or set with its lamp blinking, and the
 * rings on the ground within which it can be set. One of each; built with the match, so that nothing has to
 * be made ready later.
 */
export class ChargeView {
  /** The lamp lights up, and it beeps. */
  onBeep: (at: Vector3, left: number) => void = () => {};
  private readonly set: TransformNode;
  private readonly pack: TransformNode;
  private readonly parts: InstancedMesh[] = [];
  private readonly lamp: PBRMaterial | null = null;
  private rings: { id: string; mesh: Mesh; mat: StandardMaterial }[] = [];
  private next = 0;
  private lit = 0;
  private t = 0;

  constructor(private readonly scene: Scene, private readonly whole: BakedPart[] = [], private readonly blocks: BakedPart[] = []) {
    this.set = new TransformNode('charge', scene);
    this.pack = new TransformNode('charge_pack', scene);
    for (const p of [...whole, ...blocks]) tintCopies(p.mesh);
    this.lamp = (whole.find((p) => p.mat.includes('lamp'))?.mesh.material as PBRMaterial | undefined) ?? null;
    this.show(this.set, false);
    this.show(this.pack, false);
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    return [...this.whole, ...this.blocks].map((p) => p.mesh);
  }

  private show(n: TransformNode, on: boolean): void {
    if (on && !n.getChildMeshes().length) {
      for (const p of n === this.set ? this.whole : this.blocks) {
        const i = p.mesh.createInstance('chargeI');
        i.parent = n;
        i.position.setAll(0);
        i.instancedBuffers.color = new Color4(1, 1, 1, 1);
        i.isPickable = false;
        this.parts.push(i);
      }
    }
    if (n.isEnabled() !== on) n.setEnabled(on);
  }

  begin(sites: SiegeSite[]): void {
    this.clear();
    for (const s of sites) {
      const mesh = MeshBuilder.CreateTorus('site' + s.id, { diameter: s.radius * 2, thickness: 0.045, tessellation: 72 }, this.scene), mat = new StandardMaterial('siteMat' + s.id, this.scene);
      mesh.position.set(s.pos.x, s.pos.y + 0.03, s.pos.z);
      mat.disableLighting = true;
      mat.alpha = 0.55;
      mesh.material = mat;
      mesh.isPickable = false;
      this.rings.push({ id: s.id, mesh, mat });
    }
  }

  /**
   * `back`: between the shoulder blades of whoever carries it, and which way they look; null when nobody is seen
   * with it. `colour`: of a ring, by the site's id.
   */
  update(dt: number, s: RoundState, left: number, fuse: number, back: { at: Vector3; yaw: number; lean: number } | null, colour: (id: string) => Color3): void {
    this.t += dt;
    // it is on the ground as soon as somebody sets about it; its lamp comes on when they are done
    const armed = s.phase === 'armed' && !!s.at, w = s.phase === 'live' ? s.work[0] : undefined, at = w ? w.at : s.at;
    this.show(this.set, !!at && s.phase !== 'prep');
    this.show(this.pack, !!back && !at);
    if (at) this.set.position.set(at.x, at.y, at.z);
    if (at) this.set.rotation.y = (w ? w.yaw : s.yaw) + Math.PI / 2;
    if (back) {
      this.pack.position.copyFrom(back.at);
      // upright on the back, its flat side against it
      this.pack.rotationQuaternion = Quaternion.RotationYawPitchRoll(back.yaw, back.lean - Math.PI / 2, 0);
    }
    if (armed && this.t >= this.next) {
      this.next = this.t + blinkEvery(left, fuse);
      this.lit = 0.07;
      this.onBeep(this.set.position, left);
    }
    this.lit = Math.max(0, this.lit - dt);
    if (this.lamp) this.lamp.emissiveColor.copyFromFloats(this.lit > 0 ? 3.2 : 0.12, this.lit > 0 ? 0.12 : 0.004, this.lit > 0 ? 0.06 : 0.002);
    for (const r of this.rings) r.mat.emissiveColor.copyFrom(colour(r.id)).scaleInPlace(armed && r.id === s.site ? (this.lit > 0 ? 1.4 : 0.5) : 0.8);
  }

  clear(): void {
    for (const r of this.rings) {
      r.mesh.dispose();
      r.mat.dispose();
    }
    this.rings = [];
    this.next = this.lit = 0;
    this.show(this.set, false);
    this.show(this.pack, false);
  }
}
