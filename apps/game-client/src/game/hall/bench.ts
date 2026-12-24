import { ATTACHMENTS, WEAPONS, type AttachmentSlot, type Loadout } from '@frontline/game-core';
import { assemble, type Assembly } from '../../engine/assemble';
import { Color3, PBRMaterial, Quaternion, TransformNode, Vector3, type AbstractMesh, type CubeTexture, type FreeCamera, type Material, type Mesh } from '../../engine/babylon';
import { copyMaterial } from '../../engine/copyMaterial';
import { paintWith } from '../../engine/paint';
import { limitLights } from '../../engine/lightLimit';
import type { Stage } from '../../engine/stage';
import type { Free } from './scene';
import { Shade } from './shade';

/** Where a weapon waits for somebody to come: a top it lies on, on its side, and maybe two forks for those that can stand. */
export interface Site {
  name: string;
  top: number;
  /** Its middle when it lies there, and which way it points then. */
  lies: { x: number; z: number; yaw: number };
  forks?: { x: number; front: number; rear: number; y: number };
}
/** The work bench (blender/hall/structure.py, workshop) … */
export const WORKBENCH: Site = { name: 'bench', top: 0.92, lies: { x: 10.79, z: -2.2, yaw: Math.PI + 0.16 }, forks: { x: 10.96, front: -2.56, rear: -1.84, y: 1.127 } };
/** … and the counter of the stores (stores), with a glass top. */
export const COUNTER: Site = { name: 'counter', top: 1.08, lies: { x: -10.02, z: 12.05, yaw: -0.12 } };
/** How a weapon waits: on the forks, with the front one this far ahead of its middle and these heights of its underside over both, or flat on the wood. */
const WAITS: Record<string, [ahead: number, front: number, rear: number] | null> = { kv7: [0.335, 0.003, -0.096], m12: [0.42, -0.021, -0.101], sr3: [0.46, -0.007, -0.052], lr50: [0.44, -0.048, -0.016], vx9: null, p9: null };
/** How far from the eye it is held. */
const AWAY = 1.62;
const RAD = Math.PI / 180, clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * The weapon on the work bench, and the one on the counter of the stores. It lies there until somebody comes to it;
 * then it is lifted into the light, can be turned with inertia and looked at from close by, slot by slot. Put
 * together by the same rules and from the same parts as the one in the player's hands.
 */
export class Bench {
  /** Turns about the middle of the weapon. */
  private readonly root: TransformNode;
  private readonly gun: TransformNode;
  private readonly shade: Shade;
  private readonly mats = new Map<string, Material>();
  private readonly pane: PBRMaterial;
  meshes: Mesh[] = [];
  private a: Assembly | null = null;
  private id = '';
  private look = '';
  /** Half its size and its middle, in its own frame. */
  private mid = new Vector3();
  private half = new Vector3(0.05, 0.1, 0.4);
  /** 0 it lies there, 1 it is held up. */
  private up = 0;
  private yaw = 0;
  private tilt = 0;
  private yawV = 0;
  private tiltV = 0;
  private held = false;
  private near = 1;
  private nearTo = 1;
  private at: AttachmentSlot | null = null;
  private aim = new Vector3();
  private aimed = 0;
  private t = 0;
  /** It is lifted when somebody comes; otherwise it stays where it lies. */
  offered = true;
  /** Its parts have changed: the list of what is drawn is out of date. */
  changed: () => void = () => {};

  constructor(private readonly stage: Stage, private readonly env: CubeTexture, private readonly site: Site) {
    const s = stage.scene;
    this.root = new TransformNode(site.name, s);
    this.root.rotationQuaternion = Quaternion.Identity();
    this.gun = new TransformNode(`${site.name}_gun`, s);
    this.gun.parent = this.root;
    this.shade = new Shade(s, `${site.name}Shade`);
    const p = (this.pane = new PBRMaterial(`${site.name}_pane`, s));
    p.albedoColor = new Color3(0.01, 0.018, 0.022);
    p.metallic = 0;
    p.roughness = 0.03;
    p.alpha = 0.42;
    p.reflectionTexture = env;
    limitLights(p, 2);
  }

  get drawn(): AbstractMesh[] {
    return [...this.meshes, this.shade.mesh];
  }
  /** It is held up, not lying there or on its way. */
  get raised(): boolean {
    return this.up > 0.92;
  }
  /** How far up it is, 0 to 1. */
  get height(): number {
    return this.up;
  }

  /** `camo`: which pattern it wears. */
  set(id: string, loadout: Loadout | undefined, camo: string | null | undefined): void {
    const def = WEAPONS[id], look = JSON.stringify([id, loadout ?? {}, camo ?? '']);
    if (!def) return;
    this.stage.fine.want(id);
    if (look === this.look) return;
    this.look = look;
    if (id !== this.id) {
      // the next one is taken up from the bench
      this.id = id;
      this.yaw = this.tilt = this.yawV = this.tiltV = 0;
      this.up = Math.min(this.up, 0.45);
      this.at = null;
      this.nearTo = 1;
    }
    const vm = this.stage.viewmodel, a = (this.a = assemble(this.stage.tpl, id, loadout, def)), old = this.meshes;
    const lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9);
    this.meshes = [...a.parts, ...(a.lens ? [{ part: a.lens.part, on: a.lens.on, at: a.lens.at }] : [])].map(({ part, at }) => {
      const src = vm.pristineOf(part), m = src.clone(`${part.mesh.name}_${this.site.name}`, this.gun, true, false) as Mesh, p = at ?? Vector3.Zero(), b = m.getBoundingInfo().boundingBox;
      m.position.copyFrom(p);
      m.material = part.mat === 'lens' ? this.pane : this.matFor(part.mesh.material);
      m.renderingGroupId = 0;
      m.isPickable = false;
      // the only light with a reach of its own is the lamp above
      m.receiveShadows = true;
      m.setEnabled(true);
      lo.minimizeInPlace(b.minimum.add(p));
      hi.maximizeInPlace(b.maximum.add(p));
      return m;
    });
    for (const m of old) m.dispose();
    lo.addToRef(hi, this.mid).scaleInPlace(0.5);
    hi.subtractToRef(lo, this.half).scaleInPlace(0.5);
    this.gun.position.copyFrom(this.mid).scaleInPlace(-1);
    const paint = this.stage.camo(camo), put = (): void => {
      for (const m of this.mats.values()) paintWith(m, paint);
    };
    // until the picture is there it keeps what it wears
    if (!paint || paint.picture.isReady()) put();
    else void paint.arrived.then(() => this.look === look && put());
    this.changed();
  }

  private matFor(src: Material | null): Material | null {
    if (!src) return null;
    let m = this.mats.get(src.name);
    if (!m) {
      this.mats.set(src.name, (m = copyMaterial(src, `${src.name}_${this.site.name}`)));
      if (m instanceof PBRMaterial) {
        limitLights(m, 2);
        m.usePhysicalLightFalloff = false;
        m.reflectionTexture = this.env;
        // dark metal lives from what is seen in it
        m.environmentIntensity = 1.6;
      }
    }
    return m;
  }

  /** The hand is on it. */
  hold(on: boolean): void {
    this.held = on;
  }
  /** Turned by a drag, in parts of the picture. */
  drag(dx: number, dy: number, dt: number): void {
    const k = 1 / Math.max(0.004, dt);
    this.yawV = this.yawV * 0.4 + -dx * 3.6 * k * 0.6;
    this.tiltV = this.tiltV * 0.4 + -dy * 2.4 * k * 0.6;
    this.yaw -= dx * 3.6;
    this.tilt = clamp(this.tilt - dy * 2.4, -1.2, 1.2);
  }
  /** Turned by a stick, -1 to 1. */
  push(x: number, y: number, dt: number): void {
    this.yawV += (-x * 3 - this.yawV) * Math.min(1, dt * 9);
    this.tiltV += (y * 1.8 - this.tiltV) * Math.min(1, dt * 9);
  }
  zoom(k: number): void {
    this.nearTo = clamp(this.nearTo * k, 0.7, 3.2);
  }
  /** Brings one of its places close, or the whole weapon back. */
  focus(slot: AttachmentSlot | null): void {
    if (slot === this.at) return;
    this.at = slot;
    this.nearTo = slot ? 1.75 : 1;
    if (!slot) return;
    const p = this.place(slot);
    if (p) this.aim.copyFrom(p);
  }
  home(): void {
    this.focus(null);
    this.nearTo = 1;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.yawV = -this.yaw * 3;
    this.tiltV = -this.tilt * 3;
  }

  /** Where a slot is, in the weapon's own frame. */
  private place(slot: AttachmentSlot): Vector3 | null {
    const a = this.a, p = a?.t.points;
    if (!a || !p) return null;
    const z = (k: string, up = 0): Vector3 | null => (p[k] ? p[k]!.add(new Vector3(0, up, 0)) : null);
    switch (slot) {
      case 'optic': return z('optic_mount', 0.02) ?? a.sight;
      case 'muzzle': return a.muzzle.add(new Vector3(0, 0, -0.03));
      case 'barrel': return new Vector3(0, a.muzzle.y, ((p.barrel_a ?? a.gripL).z + a.muzzle.z) / 2);
      case 'underbarrel': return z('under_mount', -0.02);
      case 'laser': return z('laser_mount');
      case 'magazine': {
        const parts = a.parts.filter((m) => m.on === 'mag');
        if (!parts.length) return z('mag_end');
        const b = parts[0]!.part.mesh.getBoundingInfo().boundingBox;
        return b.center.add(new Vector3(0, -(b.maximum.y - b.minimum.y) * 0.22, 0));
      }
      default: return null;
    }
  }

  /** Where a slot is in the world, for the lines that point at it. */
  point(slot: AttachmentSlot, out: Vector3): boolean {
    const p = this.place(slot);
    if (!p) return false;
    this.gun.computeWorldMatrix(true);
    Vector3.TransformCoordinatesToRef(p, this.gun.getWorldMatrix(), out);
    return true;
  }
  /** What a slot can hold at all on this weapon. */
  static fits(id: string, slot: AttachmentSlot): boolean {
    return !!WEAPONS[id]?.slots.includes(slot) && Object.values(ATTACHMENTS).some((x) => x.slot === slot && x.classes.includes(WEAPONS[id]!.class));
  }

  /** `there`: 0..1, how close the camera is to the place; `free`: the part of the picture nothing covers. */
  update(dt: number, there: number, cam: FreeCamera, free: Free, calm: boolean): void {
    if (!this.a) return;
    this.t += dt;
    const follow = (k: number) => 1 - Math.exp(-dt * k);
    this.up += clamp((there > 0.55 && this.offered ? 1 : 0) - this.up, -dt / 0.7, dt / 0.75);
    if (!this.held) {
      this.yaw += this.yawV * dt;
      this.tilt = clamp(this.tilt + this.tiltV * dt, -1.2, 1.2);
    }
    this.yawV *= 1 - follow(3.2);
    this.tiltV *= 1 - follow(5);
    this.near += (this.nearTo - this.near) * follow(7);
    this.aimed += ((this.at ? 1 : 0) - this.aimed) * follow(7);

    // ---- where it waits
    const { top, lies, forks } = this.site, w = forks && WAITS[this.id], q0 = Quaternion.Identity(), p0 = new Vector3();
    if (w) {
      const [ahead, front, rear] = w, p = Math.atan2(front - rear, forks.rear - forks.front), s = Math.sin(p), c = Math.cos(p);
      Quaternion.RotationYawPitchRollToRef(Math.PI, p, 0, q0);
      p0.set(forks.x, forks.y - front * c + ahead * s, forks.front + ahead * c).addInPlace(this.mid.rotateByQuaternionToRef(q0, new Vector3()));
    } else {
      // on its side, the ejection port up
      Quaternion.RotationYawPitchRollToRef(lies.yaw, 0, Math.PI / 2, q0);
      p0.set(lies.x, top + this.half.x + 0.001, lies.z);
    }

    // ---- where it is held up: in the middle of what is free of the picture, as large as fits there
    const wide = Math.tan(cam.fov / 2), aspect = free.aspect, len = this.half.z * 2, fill = 0.93 * Math.min(1, Math.pow(len / 0.85, 0.3)), f = 2 * AWAY * wide;
    const scale = Math.min((f * free.w * fill) / len, (f / aspect) * free.h * 0.8 / (this.half.y * 2)) * this.near;
    const idle = calm ? 0 : 1 - this.aimed * 0.7, turnY = Math.PI + this.yaw + (Math.sin(this.t * 0.42) * 5 + 4) * RAD * idle, turnX = this.tilt + Math.sin(this.t * 0.31 + 1) * 1.6 * RAD * idle;
    const right = cam.getDirection(Vector3.Right()), ahead = cam.getDirection(Vector3.Forward()), high = cam.getDirection(Vector3.Up());
    const q1 = Quaternion.RotationAxis(right, turnX).multiply(Quaternion.RotationYawPitchRoll(turnY + cam.rotation.y - Math.PI / 2, 0, 0));
    const p1 = cam.position.add(ahead.scale(AWAY)).addInPlace(right.scale((free.x - 0.5 - free.shiftX) * f)).addInPlace(high.scale((0.5 - free.y + free.shiftY) * (f / aspect)));
    if (this.aimed > 0.002) p1.subtractInPlace(this.aim.subtract(this.mid).scaleInPlace(scale * this.aimed).applyRotationQuaternionInPlace(q1));
    if (!calm) p1.y += Math.sin(this.t * 0.9) * 0.0035;

    const k = this.up * this.up * (3 - 2 * this.up), r = this.root;
    Vector3.LerpToRef(p0, p1, k, r.position);
    r.position.y += Math.sin(k * Math.PI) * 0.07;
    Quaternion.SlerpToRef(q0, q1, k, r.rotationQuaternion!);
    r.scaling.setAll(1 + (scale - 1) * k);
    const drop = r.position.y - top, L = len * (1 + drop * 0.5);
    this.shade.put(w ? forks.x - 0.03 : lies.x, top + 0.002, r.position.z, 0.2 + drop * 0.7, L * (w ? 0.95 : 0.8), 0.72 / (1 + drop * 3), w ? 0 : lies.yaw);
  }

  dispose(): void {
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    for (const m of this.mats.values()) m.dispose(false, false);
    this.mats.clear();
    this.pane.dispose(false, false);
    this.shade.dispose();
    this.gun.dispose();
    this.root.dispose();
  }
}
