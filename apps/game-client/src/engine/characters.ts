import {
  BallAndSocketConstraint,
  BoundingInfo,
  Camera,
  Color3,
  Color4,
  Matrix,
  Mesh,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShapeBox,
  PhysicsShapeSphere,
  Quaternion,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type Bone,
  type InstancedMesh,
  type Material,
  type PBRMaterial,
  type Scene,
  type Skeleton,
} from './babylon';
import { CROUCH_HEIGHT, hashString, PRONE_BOXES, SLIDE_HEIGHT, STAND_HEIGHT, stowTime, isBlade, ARMS, type ReloadWay, type Vec3 } from '@frontline/game-core';
import { tintCopies, type Templates, type WeaponTemplate } from './assets';
import { BLOW_TIME, blowAt, strokeAt, type Blow, type Stroke } from './blow';
import { warm } from './bodyHeat';
import { copyMaterial } from './copyMaterial';
import { frame, fromTo, wrapA } from './frames';
import { closeOn, handguard, otherHand, pistolGrip, type Bar, type Held } from './grip';
import { HandPose } from './hands/bones';
import { limitLights } from './lightLimit';
import type { Grasp } from './limbs';
import { addMove, LOOPS, STILLS, type Loop, type Still } from './moves';
import { handBuild, HandPool, isPistol, OtherHands, type HandBuild } from './otherHands';
import { isPaintable, paintWith, type Paint } from './paint';
import type { Body, People } from './people';
import { movementOf, WORKS } from './reloads';
import { closer } from './scopeView';
import { unseen } from './unseen';
import type { HoldState } from './viewmodel';
import { carryLight, worldLight, worldPlugin } from './world/worldLight';

/**
 * People as others see them: a figure wears somebody's body (people.ts) and moves it.
 *
 * Pose per picture: movements blended by how fast somebody goes (moves.ts) -> legs turned towards the way walked (they only
 * run forwards; whoever backs away runs them in reverse) -> aiming spread over the back -> the weapon put into the world ->
 * both arms bent so that the hands reach its grips -> fingers closed round them. Whoever falls plays the fall that was
 * recorded, or becomes a ragdoll where the graphics chosen allow it.
 *
 * Close by a figure costs one draw call for the body and one each for hair and glasses; further away there is one body with a
 * third of the triangles. That one also throws the shadow, near or far, together with the weapon in one piece.
 */

/** Names the game uses for hit locations and ragdoll impulses (kept from the procedural rig). */
export const JOINTS = ['j_hips', 'j_spine', 'j_chest', 'j_neck', 'j_head', 'j_shoulder_L', 'j_elbow_L', 'j_hand_L', 'j_shoulder_R', 'j_elbow_R', 'j_hand_R', 'j_thigh_L', 'j_knee_L', 'j_foot_L', 'j_thigh_R', 'j_knee_R', 'j_foot_R'] as const;
export type JointName = (typeof JOINTS)[number];

const JOINT_BONE: Record<JointName, string> = {
  j_hips: 'pelvis',
  j_spine: 'spine_01',
  j_chest: 'spine_03',
  j_neck: 'neck_01',
  j_head: 'Head',
  j_shoulder_L: 'upperarm_l',
  j_elbow_L: 'lowerarm_l',
  j_hand_L: 'hand_l',
  j_shoulder_R: 'upperarm_r',
  j_elbow_R: 'lowerarm_r',
  j_hand_R: 'hand_r',
  j_thigh_L: 'thigh_l',
  j_knee_L: 'calf_l',
  j_foot_L: 'foot_l',
  j_thigh_R: 'thigh_r',
  j_knee_R: 'calf_r',
  j_foot_R: 'foot_r',
};

const V = Vector3.Zero(), Q = Quaternion.Identity(), IDQ = Quaternion.Identity();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ factory

export class CharacterFactory {
  /** Meshes of every figure there is; the lights on the results shine on these alone. */
  readonly live = new Set<Mesh>();

  /** The weapons others carry: meshes only their copies are seen of. Asked for only after the first-person view has made its own of them. */
  get sources(): Mesh[] {
    return [...[...this.tpl.weapons.values()].flatMap((t) => [...carried(t), ...t.mag, ...t.far].map((p) => p.mesh)), ...this.painted.values()].map(tintCopies).concat(this.hands.sources);
  }

  /** Weapons in somebody's camo: meshes of their own, because all copies of a mesh share its material. */
  private readonly painted = new Map<string, Mesh>();
  private readonly coats = new Map<string, Material>();
  /** The mesh that part of a weapon is copied from for whoever wears this camo on it. */
  partFrom(mesh: Mesh, paint: Paint | null): Mesh {
    const src = mesh.material;
    if (!paint || !src || !isPaintable(src)) return mesh;
    const key = `${mesh.name} ${paint.id}`, coat = `${src.name} ${paint.id}`;
    let c = this.painted.get(key);
    if (!c) {
      let m = this.coats.get(coat);
      if (!m) this.coats.set(coat, (m = copyMaterial(src, coat)));
      paintWith(m, paint);
      c = mesh.clone(key, null, true, false) as Mesh;
      // the buffers for copies belong to the mesh they were made for
      (c as { instancedBuffers?: unknown }).instancedBuffers = undefined;
      c.material = m;
      this.painted.set(key, c);
    }
    return c;
  }

  /** Whatever of everybody throws a shadow, and who hears of it when that changes (the sun's shadow map). */
  readonly casters = new Set<AbstractMesh>();
  onCasters: (add: AbstractMesh[], remove: AbstractMesh[]) => void = () => {};
  cast(add: AbstractMesh[], remove: AbstractMesh[]): void {
    for (const m of add) this.casters.add(m);
    for (const m of remove) this.casters.delete(m);
    if (add.length || remove.length) this.onCasters(add, remove);
  }

  /** What figures take into their hands. */
  readonly hands: HandPool;

  constructor(private readonly scene: Scene, private readonly tpl: Templates, readonly people: People) {
    this.hands = new HandPool(scene, tpl.items);
  }

  /** A figure of this person. While they are on their way somebody else stands in, of the same side if possible. */
  figure(id: string, person: string): CharacterRig {
    const b = this.people.get(person) ?? this.people.instead(person);
    if (!b) throw new Error('There is nobody who could stand here.');
    const rig = new CharacterRig(this.scene, this, this.tpl, id, b);
    this.dress(rig, person);
    return rig;
  }

  /** Makes a figure into this person, at once or as soon as they are there. */
  dress(rig: CharacterRig, person: string): void {
    if (rig.person === person) return;
    rig.person = person;
    const b = this.people.get(person);
    if (b) return rig.wear(b);
    void this.people.want(person).then((x) => rig.person === person && !rig.gone && rig.wear(x), () => {});
  }

  /** Lays everybody's hands on every weapon, before the match and not in the middle of it. */
  learn(): void {
    for (const b of this.people.all) for (const t of this.tpl.weapons.values()) if (ARMS[t.id]) holdOf(b, t);
    this.hands.ready(2);
  }

  sourceMeshes(): Mesh[] {
    return [...this.live];
  }
}

// ---------------------------------------------------------------- rig

/** What of a weapon is fixed to it, as others see it. The magazine moves by itself. */
const carried = (t: WeaponTemplate) => [...t.body, ...t.barrel, ...t.bolt, ...t.trigger, ...t.charge, ...t.tip, ...t.irons];

/** From the end of the stock to the grip (m), less what of it is in the shoulder. */
const stocks = new WeakMap<WeaponTemplate, number>();
function stockOf(t: WeaponTemplate): number {
  let d = stocks.get(t);
  if (d === undefined) {
    let end = 0;
    for (const { mesh } of t.far.length ? t.far : carried(t)) (mesh.getVerticesData('position') ?? []).forEach((v, i) => i % 3 === 2 && (end = Math.min(end, v)));
    stocks.set(t, (d = Math.max(0.24, Math.min(0.34, (t.points.grip_R?.z ?? 0) - end + 0.02))));
  }
  return d;
}

/** What the two hands find where a weapon is to be held. */
const bars = new WeakMap<WeaponTemplate, { l: Bar; r: Bar }>();
export function barsOf(t: WeaponTemplate): { l: Bar; r: Bar } {
  let b = bars.get(t);
  if (!b) {
    const { grip_L: L = Vector3.Zero(), grip_R: R = Vector3.Zero() } = t.points;
    // hands are measured on models as they were made: those have their left where the game has its right
    const shapes = (t.far.length ? t.far : carried(t)).map(({ mesh }) => ({ positions: Float32Array.from(mesh.getVerticesData('position') ?? [], (v, i) => (i % 3 ? v : -v)), indices: mesh.getIndices() ?? [] }));
    const r = pistolGrip(t.id, R, shapes);
    bars.set(t, (b = { l: isPistol(t.id) ? otherHand(r) : handguard(L.z, shapes, L.y), r }));
  }
  return b;
}

/** This body's hands on this weapon. */
export function holdOf(b: Body, t: WeaponTemplate): { l: Held; r: Held } {
  let h = b.holds.get(t.id);
  if (!h) {
    const joints = { bone: b.bone, parent: b.parent, ...b.still }, { l, r } = barsOf(t);
    b.holds.set(t.id, (h = { l: closeOn(joints, l), r: closeOn(joints, r) }));
  }
  return h;
}

export interface RigState {
  pos: Vector3;
  yaw: number;
  pitch: number;
  vel: Vector3;
  onGround: boolean;
  stance: number; // 0 stand 1 crouch 2 slide 3 prone
  sprinting: boolean;
  ads: number;
  /** Loading it: which way, how far (0..1). */
  load?: { way: ReloadWay; r: number } | null;
  /** It has no magazine in it while nobody works on it. */
  bare?: boolean;
  alive: boolean;
  mantle: boolean;
  fireKick: number;
  /** How high the eyes are above the feet, where that is known: on its way from one stance to another, over an edge. */
  eye?: number;
  /** What the hands hold on to in the world instead of the weapon, and how long until it may be fired again (s). */
  grasp?: Grasp | null;
  equip?: number;
  /** Getting over an edge: how far through it (0..1), how high that is, where it is and which way it goes on, and whether both hands are needed. */
  over?: { k: number; top: number; edge: Vec3 | null; to: Vec3; both: boolean; bend: number } | null;
  /** On a ladder: its lowest rung is that high, so far apart they are, and the middle of the plane they lie in, with the way out of it. */
  ladder?: { from: number; gap: number; at: Vec3; out: Vec3 } | null;
  /** On a rope, and which way that goes. */
  zip?: Vec3 | null;
  /** In the air after a jump: falling, flat (0) to head first (1), or hanging under a canopy; leaning to the side (-1..1); how long already (s). */
  air?: { canopy: boolean; dive: number; bank: number; t: number } | null;
  /** Grenade or item in the hand (see viewmodel.ts HoldState). */
  hold?: HoldState | null;
  /** The lamp is in the left hand. */
  torch?: boolean;
  /** 0..1: nothing to shoot at; the weapon is carried low across the body, muzzle to the ground. */
  carry?: number;
  /** Which way the body faces, where somebody else turns the figure (it does not step round by itself then). */
  body?: number;
  /** What the eyes rest on; without it they look where the head does. */
  look?: Vector3;
}

interface RagdollPart {
  bone: number;
  node: TransformNode;
  body: PhysicsBody;
  /** proxy world rotation and bone armature-space rotation when the ragdoll started */
  q0: Quaternion;
  w0: Quaternion;
}

/** Seconds a blink takes, how far a lid turns, and how far a head tilts to the stock. */
const BLINK = 0.17, LID = 0.5;
const SPINE = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'];
const SPINE_YAW = [0.22, 0.24, 0.3, 0.1, 0.14];
/** Who looks up or down does it mostly with the neck, the weapon follows; lying down it is the chest that arches. */
const SPINE_PITCH = [0.07, 0.1, 0.17, 0.3, 0.36], SPINE_ARCH = [0.12, 0.18, 0.3, 0.16, 0.24];
/**
 * How somebody stands behind a long weapon (radians): half turned away with the left shoulder in front, the back a little bent;
 * aiming, the head comes forward and over to the stock until the eye is behind the sight.
 */
const BLADE = 0.42, BLADE_PISTOL = 0.2, BEND = [0.08, 0.07, 0.05], CHEEK = { neck: 0.2, head: 0.07, ahead: 0.46, back: -0.36, shoulder: 0.24 };

/** Heights of the eyes in the stances (m), where nobody says how high they are. */
const EYES = [1.62, 1.1, 0.82, 0.42] as const;
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** From a sole to the joint of its foot (m). */
const ANKLE = 0.1;
/** How much of looking up or down the shoulders go along with. */
const SHARE = 0.45;

/** Where the other fist waits (from the eyes, m), and how fingers lie in one. */
const GUARDED = [0.12, -0.17, 0.27] as const, FIST = new HandPose().fist(1);

export class CharacterRig {
  /** Who this is to be (people.ts); until they are there somebody else stands in. */
  person = '';
  gone = false;
  private readonly hands: OtherHands;
  private readonly builds = new WeakMap<Body, Record<'R' | 'L', HandBuild>>();
  /** Where the feet are to be, where they do not just go along with the movement: world, and how much of it. */
  private readonly steps = [{ to: Vector3.Zero(), k: 0 }, { to: Vector3.Zero(), k: 0 }];
  private overK = 0;
  private hangK = 0;
  readonly root: TransformNode;
  /** Whose body it wears, and what that brings along: nodes that turn the model into the engine's hand, joints, meshes and materials. */
  private b!: Body;
  private chain: TransformNode[] = [];
  private arm!: TransformNode;
  private skeleton!: Skeleton;
  private bones!: Bone[];
  private near: { mesh: Mesh; part: Body['near'][number]['part'] }[] = [];
  private far!: Mesh;
  private mats: PBRMaterial[] = [];
  /** Called whenever it has put on another body. */
  onWear: () => void = () => {};
  private weaponRoot: TransformNode;
  /** The weapon in all its parts, and the same in one piece with few triangles. */
  private weaponNear: InstancedMesh[] = [];
  private weaponFar: InstancedMesh[] = [];
  private afar = false;
  private magNode: TransformNode | null = null;
  weapon: WeaponTemplate | null = null;
  private paint: Paint | null = null;
  readonly color = new Color4(1, 1, 1, 1);
  hitFlash = 0;
  visible = true;
  /** It throws a shadow, also while nobody sees the figure itself (one's own body). */
  shade = true;

  // pose, in the frame of the model
  private n = 0;
  private L: Quaternion[] = [];
  private P: Vector3[] = [];
  private W: Quaternion[] = [];
  private WP: Vector3[] = [];
  private acc = new Float32Array(0);
  private accP = new Float32Array(3);
  private armWorld = new Matrix();
  private armInv = new Matrix();

  // locomotion
  private w: Record<Loop | Still, number> = { idle: 1, ready: 0, cidle: 0, slide: 0, prone: 0, air: 0, walk: 0, jog: 0, run: 0, cwalk: 0 };
  /** How far through the two steps of the gait (0..1), and the seconds of everybody's own breathing. */
  private phase = 0;
  private clock: number;
  private sprintW = 0;
  /** How far the figure has gone into the stance behind a weapon, and whether the feet are on their way round. */
  private bladeW = 0;
  private stepping = true;
  /** How far the feet walk beside the way the hips face (rad): nobody turns the hips all the way round to go sideways. */
  private aside = 0;
  /** Seconds until the next blink; below zero the lids are on their way. */
  private blink = 2;
  private dir = 1;
  private bodyYaw = 0;
  private yawInit = false;
  private landKick = 0;
  /** 0 upright .. 1 lying flat (prone), eased */
  private proneW = 0;
  /** On the front, or on the way down or up. */
  private lying = false;
  /** last frame's head position relative to the root, in the body frame (x right, z forward) */
  private headOff = new Vector3();
  /** how far the hips are shifted (right, up, ahead of the aim) to keep the head in its place */
  private readonly lean = new Vector3();
  private crawlPhase = 0;
  /** So many feet (lying down: elbows) have come down in this picture, and which one bears the body. */
  landed = 0;
  private foot = 0;
  /** -1..1: on which elbow it draws itself along just now. */
  private pull = 0;
  /** melee strike (remote players), counts down from 1 */
  private strikeT = 0;
  private deathT = 0;
  private deathW = 0;
  private ragdoll: RagdollPart[] | null = null;
  private ragdollConstraints: BallAndSocketConstraint[] = [];
  /** the body that arrived in the middle of a fall */
  private later: Body | null = null;

  constructor(private scene: Scene, private factory: CharacterFactory, private tpl: Templates, readonly id: string, body: Body) {
    this.root = new TransformNode('rig_' + id, scene);
    this.hands = new OtherHands(factory.hands);
    this.weaponRoot = new TransformNode(`${id}_weapon`, scene);
    this.weaponRoot.rotationQuaternion = Quaternion.Identity();
    this.clock = (hashString(id) % 997) / 40;
    this.blink = 1 + (hashString(id) % 31) / 10;
    this.person = body.key;
    this.wear(body);
  }

  /** Puts on somebody's body. Whoever is falling stays who they are until they are up again. */
  wear(b: Body): void {
    this.later = this.ragdoll ? b : null;
    if (b === this.b || this.ragdoll) return;
    const { scene, id } = this, old = this.b ? { mats: this.mats, meshes: this.meshes, far: this.far, skeleton: this.skeleton, chain: this.chain, body: this.b } : null;
    this.b = b;
    this.factory.people.shown(b, 1);
    let parent: TransformNode = this.root;
    this.chain = b.chain.map((t, i) => {
      const nd = new TransformNode(`${id}_gl${i}`, scene);
      nd.position.copyFrom(t.pos);
      nd.rotationQuaternion = t.rot.clone();
      nd.scaling.copyFrom(t.scale);
      nd.parent = parent;
      return (parent = nd);
    });
    this.arm = parent;
    this.skeleton = b.skeleton.clone(`sk_${id}`, `sk_${id}`);
    this.bones = this.skeleton.bones;
    for (const x of this.bones) x.linkTransformNode(null);
    this.n = b.names.length;
    this.L = b.restRot.map((q) => q.clone());
    this.P = b.restPos.map((p) => p.clone());
    this.W = this.L.map((q) => q.clone());
    this.WP = this.P.map((p) => p.clone());
    this.acc = new Float32Array(this.n * 4);
    this.bones.forEach((x, i) => {
      x.position = this.P[i]!;
      x.rotationQuaternion = this.L[i]!;
    });
    this.fk();
    this.mats = unseen(scene, () => b.materials.map((src) => {
      const m = copyMaterial(src, `${src.name}_${id}`);
      m.usePhysicalLightFalloff = false;
      limitLights(m, 4);
      warm(m);
      // an opponent in the darkest corner is still a shape one can see
      const w = worldPlugin(m);
      if (w) w.lift = 1.9;
      return m;
    }));
    const mat = (m: Mesh) => this.mats[b.materials.indexOf(m.material as PBRMaterial)]!;
    this.near = b.near.map(({ mesh, part }) => ({ mesh: this.attach(mesh, `${id}_${part}`, mat(mesh)), part }));
    this.far = this.attach(b.far, `${id}_far`, mat(b.far));
    // only now: what both have in common stays on the graphics card
    if (old) {
      this.factory.cast([this.far], [old.far]);
      for (const m of old.meshes) this.factory.live.delete(m), m.dispose();
      for (const m of old.mats) m.dispose(false, false);
      old.skeleton.dispose();
      old.chain[0]?.dispose();
      this.factory.people.shown(old.body, -1);
    } else this.factory.cast([this.far], []);
    this.show();
    this.onWear();
  }

  private get meshes(): Mesh[] {
    return [...this.near.map((x) => x.mesh), this.far];
  }

  private attach(from: Mesh, name: string, mat: PBRMaterial): Mesh {
    const m = from.clone(name, this.arm, true);
    m.skeleton = this.skeleton;
    m.material = mat;
    m.isPickable = false;
    m.receiveShadows = true;
    m.position.setAll(0);
    m.rotationQuaternion = null;
    m.rotation.setAll(0);
    m.scaling.setAll(1);
    // fixed, generous local bounds (glTF space): crouch, death poses and arms at any aim stay inside.
    // (skinned bounds are never recomputed from the pose; the world box still follows the world matrix,
    // so do NOT set doNotSyncBoundingInfo — that freezes the world box where the rig spawned)
    m.setBoundingInfo(new BoundingInfo(new Vector3(-1.3, -0.4, -1.3), new Vector3(1.3, 2.3, 1.3)));
    this.factory.live.add(m);
    return m;
  }

  /** The weapon it is to have now, by the rules; `left`: how long until that may be fired (s). The old one is put away first. */
  carry(id: string, paint: Paint | null, left: number, empty = false): void {
    const { swap } = this.hands, old = this.weapon?.id ?? '', was = this.wanted;
    this.wanted = id;
    if (empty) {
      if (!swap.waiting) this.setWeapon(id, paint);
      if (!this.stowed) swap.away(isPistol(this.weapon?.id ?? id), stowTime(ARMS[this.weapon?.id ?? id]!));
      this.stowed = true;
      return;
    }
    if (this.stowed) {
      this.stowed = false;
      return swap.begin(null, isPistol(id), Math.max(0.1, left), 0, () => this.setWeapon(id, paint));
    }
    if (was !== id && old && left > 0.06 && this.visible && ARMS[old] && ARMS[id]) {
      swap.begin(isPistol(old), isPistol(id), left, stowTime(ARMS[old]), () => this.setWeapon(id, paint), swap.waiting && old === id);
    } else if (!swap.waiting) this.setWeapon(id, paint);
  }
  private wanted = '';
  /** It is put away for free hands. */
  private stowed = false;

  /** What it carries, and in which camo. */
  setWeapon(id: string, paint: Paint | null = null): void {
    if (this.weapon?.id === id && this.paint === paint) return;
    this.paint = paint;
    this.factory.cast([], this.weaponFar);
    for (const p of this.weaponParts) p.dispose();
    this.magNode?.dispose();
    this.weaponNear = [];
    this.weaponFar = [];
    const t = this.tpl.weapons.get(id);
    this.weapon = t ?? null;
    this.hands.single = isBlade(t?.id);
    if (!t) return;
    this.magNode = new TransformNode(`${this.id}_mag`, this.scene);
    this.magNode.parent = this.weaponRoot;
    const add = (part: { mesh: Mesh; mat: string }, parent: TransformNode, to = this.weaponNear) => {
      const inst = tintCopies(this.factory.partFrom(part.mesh, paint)).createInstance(`${this.id}_w_${part.mat}`);
      inst.parent = parent;
      inst.position.setAll(0);
      inst.instancedBuffers.color = this.color;
      to.push(inst);
    };
    for (const part of carried(t)) add(part, this.weaponRoot);
    for (const part of t.mag) add(part, this.magNode);
    for (const part of t.far) add(part, this.weaponRoot, this.weaponFar);
    this.factory.cast(this.weaponFar, []);
    this.show();
  }

  /** The magazine is in the weapon or in the hand, or it is on its way. */
  private armed(on: boolean): void {
    if (this.magNode && this.magNode.isEnabled(false) !== on) this.magNode.setEnabled(on);
  }
  private readonly reach = new HandPose();

  /** Where its magazine is, and where a case leaves it and to which side (world). */
  get magWorld(): Matrix | null {
    return this.magNode?.computeWorldMatrix(true) ?? null;
  }
  ejects(): { at: Vector3; out: Vector3; along: Vector3 } | null {
    const p = this.weapon?.points.eject;
    if (!p) return null;
    const m = this.weaponRoot.computeWorldMatrix(true);
    return { at: Vector3.TransformCoordinates(p, m), out: Vector3.TransformNormal(Vector3.RightReadOnly, m).normalize(), along: Vector3.TransformNormal(Vector3.LeftHandedForwardReadOnly, m).normalize() };
  }

  private get weaponParts(): InstancedMesh[] {
    return [...this.weaponNear, ...this.weaponFar];
  }

  /**
   * What is drawn: near or far, and the weapon only in living hands. What throws the shadow is always there; while it is not to
   * be seen itself no camera draws it (a shadow map draws its own list and does not ask).
   */
  private show(): void {
    const v = this.visible, far = this.afar, armed = this.weaponShown(), farGun = far && this.weaponFar.length > 0;
    for (const { mesh, part } of this.near) mesh.setEnabled(v && (!far || part !== 'body'));
    const thrown = (m: AbstractMesh, there: boolean, seen: boolean) => {
      m.setEnabled(there && (seen || this.shade));
      m.layerMask = seen ? 0x0fffffff : 0;
    };
    thrown(this.far, v || this.shade, v && far);
    for (const p of this.weaponNear) p.setEnabled(v && armed && !farGun);
    for (const p of this.weaponFar) thrown(p, armed, v && farGun);
  }

  /** Where a figure is no taller than a hand on the picture, few triangles do. What a scope brings near counts as near. */
  private judgeDistance(): void {
    const cam = this.scene.activeCamera, e = this.scene.getEngine();
    if (!cam) return;
    const high = (Math.tan(cam.fov / 2) / closer.by) * (cam.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? e.getRenderHeight() / Math.max(1, e.getRenderWidth()) : 1);
    this.afar = Vector3.Distance(cam.globalPosition, this.root.position) * high * 2 > (this.afar ? 8 : 9);
  }

  /** The gun takes the light of the place its owner is at (terrain maps). */
  private lightGun(): void {
    if (!worldLight.place || !this.weapon) return;
    const p = this.root.getAbsolutePosition();
    worldLight.place.at(p.x, p.y + 1.1, p.z, this.gunLight);
    for (const i of this.weaponParts) carryLight(i, 0, 0, 0, this.gunLight);
  }
  private gunLight = new Float32Array(8);

  private weaponShown(): boolean {
    return (this.visible || this.shade) && !this.ragdoll && this.deathW < 0.3 && !this.airborne;
  }

  /** Whether it can be seen, and whether it throws a shadow (where there is a sun's shadow map). */
  /** Its turn among many (see Game.updateRigs). */
  turn = 0;
  setVisible(v: boolean, shade = v): void {
    if (v === this.visible && shade === this.shade) return;
    this.visible = v;
    this.shade = shade;
    if (v) this.hands.show();
    else this.hands.hide();
    this.show();
  }

  /** Light probe tint (from map lights) plus hit flash. */
  setTint(probe: Color3): void {
    const f = this.hitFlash;
    const k = (v: number) => Math.min(1.45, 0.5 + 0.55 * v);
    this.color.r = k(probe.r) + f * 1.6;
    this.color.g = k(probe.g) + f * 0.4;
    this.color.b = k(probe.b) + f * 0.3;
    for (const m of this.mats) {
      m.albedoColor.set(k(probe.r), k(probe.g), k(probe.b));
      m.emissiveColor.set(f * 0.55, f * 0.08, f * 0.05);
    }
    this.lightGun();
  }

  /** Everything that is drawn of this figure. */
  get parts(): AbstractMesh[] {
    return [...this.meshes, ...this.weaponParts, ...this.hands.parts];
  }
  /** The body that throws the shadow. */
  get caster(): Mesh {
    return this.far;
  }
  /** Skin, clothes, hair and glasses, for a place with a light of its own. */
  get materials(): PBRMaterial[] {
    return this.mats;
  }

  get headPos(): Vector3 {
    return this.boneWorld('Head');
  }

  /** World position of a bone's head (after the last update). */
  boneWorld(name: string): Vector3 {
    const i = this.b.bone[name] ?? 0;
    return Vector3.TransformCoordinates(this.WP[i]!, this.armWorld);
  }

  // ------------------------------------------------------------ pose helpers

  private fk(from = 0): void {
    const par = this.b.parent;
    const L = this.L, P = this.P, W = this.W, WP = this.WP;
    const t = V;
    for (let i = from; i < this.n; i++) {
      const p = par[i]!;
      if (p < 0) {
        W[i]!.copyFrom(L[i]!);
        WP[i]!.copyFrom(P[i]!);
      } else {
        W[p]!.multiplyToRef(L[i]!, W[i]!);
        P[i]!.rotateByQuaternionToRef(W[p]!, t);
        WP[p]!.addToRef(t, WP[i]!);
      }
    }
  }

  /** Pre-rotates bone i by `d` (armature space); its children follow. */
  private rotateWorld(i: number, d: Quaternion): void {
    this.setWorldRot(i, d.multiply(this.W[i]!));
  }

  private setWorldRot(i: number, target: Quaternion): void {
    const p = this.b.parent[i]!;
    Quaternion.InverseToRef(p < 0 ? IDQ : this.W[p]!, Q);
    Q.multiplyToRef(target, this.L[i]!);
    this.L[i]!.normalize();
    this.fk(i);
  }

  private toArm(p: Vector3): Vector3 {
    return Vector3.TransformCoordinates(p, this.armInv);
  }

  private toArmDir(v: Vector3): Vector3 {
    return Vector3.TransformNormal(v, this.armInv).normalize();
  }

  private updateArmMatrix(): void {
    this.root.computeWorldMatrix(true);
    for (const c of this.chain) c.computeWorldMatrix(true);
    this.armWorld.copyFrom(this.arm.getWorldMatrix());
    this.armWorld.invertToRef(this.armInv);
  }

  private writeBones(): void {
    for (let i = 0; i < this.n; i++) this.bones[i]!.rotationQuaternion = this.L[i]!;
    const p = this.b.bone.pelvis!;
    this.bones[p]!.position = this.P[p]!;
  }

  /** The pose of the movements somebody makes at the moment, each as much as it counts. */
  private blend(dt: number, speed: number): void {
    const { rest, bone, build: { moves } } = this.b, { acc, accP, w } = this;
    // a trace of the resting pose decides which of its two signs a turn is counted with
    for (let i = 0; i < acc.length; i++) acc[i] = rest[i]! * 1e-4;
    accP.fill(0);
    // the loops of the gait share one clock, which runs as fast as the ground under the feet asks for
    let dur = 0, natural = 0, going = 0, all = 0;
    for (const k of LOOPS) {
      dur += w[k] * moves[k].dur;
      natural += w[k] * moves[k].speed;
      going += w[k];
    }
    if (going > 0.01) {
      this.phase += (this.dir * dt * clamp((speed * going) / Math.max(0.3, natural), 0.45, 1.75) * going) / Math.max(0.1, dur);
      this.phase -= Math.floor(this.phase);
    }
    this.clock += dt;
    const add = (k: keyof typeof moves, at: number, loop: boolean, x: number) => {
      if (x < 0.005) return;
      addMove(moves[k], at, loop, x, rest, acc, accP);
      all += x;
    };
    for (const k of LOOPS) add(k, this.phase, true, w[k] * (1 - this.deathW));
    for (const k of STILLS) add(k, this.clock / moves[k].dur, true, w[k] * (1 - this.deathW));
    add('death', this.deathT / moves.death.dur, false, this.deathW);
    for (let i = 0, o = 0; i < this.n; i++, o += 4) this.L[i]!.set(acc[o]!, acc[o + 1]!, acc[o + 2]!, acc[o + 3]!).normalize();
    this.P[bone.pelvis!]!.set(accP[0]! / all, accP[1]! / all, accP[2]! / all);
  }

  /** How far hips and feet are turned away from what is aimed at. */
  private get bladed(): number {
    return this.weapon && isPistol(this.weapon.id) ? BLADE_PISTOL : BLADE;
  }

  /** Plays a melee strike (rifle-butt thrust) on this rig. */
  strike(stroke: Stroke | null = null, secs = BLOW_TIME): void {
    this.strikeT = 1;
    this.stroke = stroke;
    this.strikeSecs = secs;
  }
  private stroke: Stroke | null = null;
  private strikeSecs = BLOW_TIME;
  private blow(pistol: boolean): Blow | null {
    return this.strikeT <= 0 ? null : this.stroke ? strokeAt(this.stroke, 1 - this.strikeT) : blowAt(1 - this.strikeT, pistol);
  }

  update(s: RigState, dt: number): void {
    // the hit flash fades on corpses too (it used to stay lit once the ragdoll took over)
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    this.strikeT = Math.max(0, this.strikeT - dt / this.strikeSecs);
    if (this.ragdoll) {
      this.deathT += dt;
      this.followRagdoll();
      return;
    }
    // whoever hangs on something goes by their hands
    const air = s.alive ? (s.air ?? null) : null;
    this.airborne = !!air;
    const held = s.alive ? (s.over?.to ?? s.zip ?? (s.ladder ? { x: -s.ladder.out.x, y: 0, z: -s.ladder.out.z } : null)) : null;
    const speed = held ? 0 : Math.hypot(s.vel.x, s.vel.z), eye = s.eye ?? EYES[s.stance] ?? 1.62;
    const prone = s.alive && s.stance === 3;
    if (prone) this.lying = true;
    else if (s.eye === undefined || eye > 1.06 || held || s.stance === 2) this.lying = false;
    // down on the knees first and then on the front, as high as the eyes are; up again the same way
    const lie = s.eye === undefined ? (prone ? 1 : 0) : this.lying ? 1 - smooth(0.46, 1.08, eye) : 0;
    this.proneW += clamp(lie - this.proneW, -dt * 5.5, dt * 5.5);
    if (s.eye === undefined) this.proneW += (lie - this.proneW) * Math.min(1, dt * 7);
    if (this.proneW < 0.002) this.proneW = 0;
    this.gait.copyFrom(s.vel);
    this.hands.step(s.alive ? (s.hold ?? null) : null, s.alive ? (s.grasp ?? null) : null, s.equip ?? 0, dt, this.color, s.alive && !!s.torch);
    this.hangK = this.hands.limbs.off > 0 ? Math.max(0, Math.min(1, s.grasp?.hang ?? 0)) : 0;
    this.overK += clamp((s.over ? 1 : 0) - this.overK, -dt * 6, dt * 12);
    this.bladeW += ((s.alive && !prone && s.stance !== 2 && !s.sprinting && !held && this.weapon ? 1 - (s.carry ?? 0) : 0) - this.bladeW) * Math.min(1, dt * 7);
    const sliding = s.stance === 2 && speed > 1, moving = s.alive && s.onGround && speed > 0.35 && !this.lying && (s.stance !== 2 || sliding);
    if (!this.yawInit) {
      this.bodyYaw = s.yaw;
      this.yawInit = true;
    }

    // ---- legs face the movement direction (forward clips) or its opposite when backpedalling
    let legOffset = 0;
    if (moving) {
      const rel = wrapA(Math.atan2(s.vel.x, s.vel.z) - s.yaw);
      const back = !sliding && Math.abs(rel) > ((this.dir < 0 ? 90 : 112) * Math.PI) / 180;
      this.dir = back ? -1 : 1;
      legOffset = Math.max(-1.25, Math.min(1.25, back ? wrapA(rel - Math.PI) : rel));
    } else if (s.alive) {
      this.dir = 1;
      // behind a weapon the left foot is in front
      if (!prone) legOffset = this.bladeW * this.bladed;
    }
    const dy = wrapA((held ? Math.atan2(held.x, held.z) : s.yaw + legOffset) - this.bodyYaw);
    // lying down the whole body turns with the aim (there are no legs to step around with)
    if (held || (s.alive && (moving || this.lying))) this.bodyYaw += dy * Math.min(1, dt * (held ? 12 : moving ? 9 : 5));
    // somebody who stands turns the back first; from a certain angle on, and after every stop, the feet follow in small steps
    if (moving) this.stepping = true;
    else if (!s.alive || held || this.lying || !s.onGround || s.stance || s.body !== undefined || Math.abs(dy) < 0.03) this.stepping = false;
    else if (Math.abs(dy) > 0.6) this.stepping = true;
    if (s.alive && !held && !moving && !this.lying && (this.stepping || s.stance)) this.bodyYaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * (1 + 5 * Math.abs(dy)));
    if (s.body !== undefined) this.bodyYaw = s.body + this.bladeW * this.bladed;
    if (air) (this.bodyYaw += wrapA(s.yaw - this.bodyYaw) * Math.min(1, dt * 5)), (this.stepping = false);
    const past = moving && !sliding ? clamp(wrapA(Math.atan2(s.vel.x, s.vel.z) + (this.dir < 0 ? Math.PI : 0) - this.bodyYaw), -0.7, 0.7) : 0;
    this.aside += (past - this.aside) * Math.min(1, dt * 14);
    this.root.rotationQuaternion = null;
    // prone: the body pitches forward about its right axis to lie on its front; the root then slides
    // so the head stays where the prone hitbox has it (just ahead of the player position) and the
    // chest clears the ground
    const pw = this.proneW;
    // (over something low the body leans on the hand that bears it)
    this.root.rotation.set(pw * Math.PI * 0.5, this.bodyYaw, s.over && !s.over.both ? 0.3 * Math.sin(Math.min(1, s.over.k) * Math.PI) : 0);
    this.root.position.copyFrom(s.pos);
    if (pw > 0) {
      const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw);
      const df = (PRONE_BOXES.head.z - this.headOff.z) * pw, dr = -this.headOff.x * pw;
      this.root.position.x += fx * df + fz * dr;
      this.root.position.z += fz * df - fx * dr;
      this.root.position.y += 0.13 * pw;
    }

    if (air) this.aloft(air, s.pos, dt);
    else this.fallK = 0;

    // ---- how much of each movement
    const m = this.b.build.moves, tgt: Record<Loop | Still, number> = { idle: 0, ready: 0, cidle: 0, slide: 0, prone: 0, air: 0, walk: 0, jog: 0, run: 0, cwalk: 0 };
    const lean = this.proneW, low = s.eye === undefined ? (s.stance === 1 ? 1 : 0) : clamp((EYES[0] - eye) / (EYES[0] - EYES[1]), 0, 1);
    if (!s.onGround && !s.mantle && !s.ladder && lean < 0.5) tgt.air = 1;
    else if (s.stance === 2) tgt.slide = 1;
    else {
      const up = (1 - low) * (1 - lean), bent = low * (1 - lean), go = clamp((speed - 0.2) / 1, 0, 1);
      tgt.prone = lean;
      tgt.cwalk = bent * go;
      tgt.cidle = bent - tgt.cwalk;
      // from one gait to the next faster one
      const steps = [['idle', 0.3], ['walk', 1.2], ['walk', m.walk.speed], ['jog', m.jog.speed], ['run', m.run.speed]] as const;
      const i = steps.findIndex(([, v]) => speed < v);
      if (i < 0) tgt.run = up;
      else if (i === 0) tgt.idle = up;
      else {
        const [a, va] = steps[i - 1]!, [b, vb] = steps[i]!, k = (speed - va) / (vb - va);
        tgt[a] += (1 - k) * up;
        tgt[b] += k * up;
      }
    }
    if (this.stepping && tgt.idle > 0.9) (tgt.walk = 0.45), (tgt.idle = 0.55);
    // whoever holds a weapon ready does not stand about
    tgt.ready = tgt.idle * this.bladeW;
    tgt.idle -= tgt.ready;
    // (what follows the eyes needs no time of its own)
    const rate = Math.min(1, dt * (s.eye !== undefined && (this.lying || low > 0) ? 22 : 10));
    let sum = 0;
    for (const k of [...LOOPS, ...STILLS]) sum += this.w[k] += (tgt[k] - this.w[k]) * rate;
    for (const k of [...LOOPS, ...STILLS]) this.w[k] /= Math.max(1e-4, sum);
    this.sprintW += ((s.alive && s.sprinting && speed > 3 ? 1 : 0) - this.sprintW) * Math.min(1, dt * 6);
    if (!s.alive) {
      this.deathT += dt;
      this.deathW = Math.min(1, this.deathW + dt * 8);
    } else {
      this.deathT = 0;
      this.deathW = 0;
    }
    this.blend(dt, this.stepping && !moving ? 1.7 : speed);

    this.landKick = Math.max(0, this.landKick - dt * 4);
    this.fk();
    this.updateArmMatrix();
    this.landed = 0;
    if (pw > 0.01 && s.alive) this.crawl(dt, speed);
    if (pw < 0.5 && !air) this.tread(s, speed);
    if (air) this.spread(air);
    else if (s.alive) {
      this.placeFeet(s);
      this.turnSpine(s);
      this.balance(s, dt);
      this.holdWeapon(s);
    }
    this.judgeDistance();
    this.show();
    if (this.visible && !this.afar) this.face(s, dt);
    this.writeBones();
    // where the head ended up, for next frame's prone placement
    const hd = this.boneWorld('Head').subtract(this.root.position);
    const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw);
    this.headOff.set(hd.x * fz - hd.z * fx, hd.y, hd.x * fx + hd.z * fz);
  }

  private airborne = false;
  /** How far a body that falls lies in the wind, and how it leans, as it is seen. */
  private fallK = 0;
  private dived = 0;
  private leant = 0;
  private wind = 0;

  /** Falling, the body lies on the wind and turns about its middle; under a canopy it hangs from the shoulders and swings. */
  private aloft(a: NonNullable<RigState['air']>, pos: Vector3, dt: number): void {
    const ease = (k: number): number => 1 - Math.exp(-dt * k);
    this.wind += dt;
    this.fallK += ((a.canopy ? 0 : 1) - this.fallK) * ease(a.canopy ? 4.2 : 3);
    this.dived += (a.dive - this.dived) * ease(6);
    this.leant += (a.bank - this.leant) * ease(5);
    const f = this.fallK, w = this.wind, swing = a.canopy ? 0.34 * Math.exp(-a.t * 1.1) * Math.sin(a.t * 3.1) : 0;
    // flat the face looks at the ground, head first it leads
    const pitch = f * (1.28 + 0.95 * this.dived + 0.03 * Math.sin(w * 2.3)) + (1 - f) * (this.dived * 0.18 - swing);
    const roll = -this.leant * (0.5 * f + 0.32 * (1 - f)) + 0.03 * f * Math.sin(w * 1.7);
    this.root.rotation.set(pitch, this.bodyYaw, roll);
    // about the hips, or about the shoulders where the risers are
    const high = f * 1.0 + (1 - f) * 1.42, c = new Vector3(0, high, 0);
    Vector3.TransformNormalToRef(c, Matrix.RotationYawPitchRoll(this.bodyYaw, pitch, roll), this.airOff);
    this.root.position.set(pos.x - this.airOff.x, pos.y + high - this.airOff.y, pos.z - this.airOff.z);
  }
  private readonly airOff = new Vector3();

  /** Arms and legs in the air. */
  private spread(a: NonNullable<RigState['air']>): void {
    const { bone: B } = this.b, f = this.fallK, d = this.dived, w = this.wind, M = this.root.computeWorldMatrix(true);
    const way = (x: number, y: number, z: number): Vector3 => this.toArmDir(Vector3.TransformNormal(new Vector3(x, y, z), M)), X = way(1, 0, 0), Z = way(0, 0, 1);
    for (const [s, k] of [['l', -1], ['r', 1]] as const) {
      const flut = 0.05 * Math.sin(w * 9.1 + k) + 0.03 * Math.sin(w * 13.7 + 2 * k);
      // legs: apart and bent at the knee, together and straight when diving; loose under a canopy
      const thigh = f * (0.22 * (1 - d) - 0.05 * d + flut) + (1 - f) * (-0.24 - 0.12 * k + 0.03 * Math.sin(w * 1.1 + k)), apart = k * (f * (0.3 * (1 - d) + 0.05) + (1 - f) * 0.07);
      this.rotateWorld(B[`thigh_${s}`]!, Quaternion.RotationAxis(Z, apart).multiply(Quaternion.RotationAxis(X, thigh)));
      this.rotateWorld(B[`calf_${s}`]!, Quaternion.RotationAxis(X, f * (0.95 * (1 - d) + 0.12 * d + flut) + (1 - f) * (0.42 + 0.1 * k)));
      // arms: out and up before the head, back along the body when diving; up at the toggles under a canopy
      const sh = this.WP[B[`upperarm_${s}`]!]!, at = (x: number, y: number, z: number): Vector3 => sh.add(way(k, 0, 0).scale(x)).addInPlace(way(0, 1, 0).scale(y)).addInPlace(way(0, 0, 1).scale(z));
      const flat = at(0.34 + flut * 0.4, 0.3, 0.06), dive = at(0.13, -0.5, -0.12), pull = Math.max(0, a.bank * k) * 0.28 + Math.max(0, -a.dive) * 0.26, grip = at(0.1, 0.44 - pull, 0.12);
      const fall = Vector3.Lerp(flat, dive, d);
      this.point(s, Vector3.Lerp(grip, fall, f), Vector3.Lerp(way(k * 0.9, -0.5, 0.1), way(k * 0.4, -0.7, -0.6), f));
      this.setWorldRot(B[`hand_${s}`]!, this.W[B[`lowerarm_${s}`]!]!.multiply(this.b.restRot[B[`hand_${s}`]!]!));
    }
    // the head up: one looks where one is going
    const up = -f * (0.75 + 0.25 * d) / 2;
    for (const n of ['neck_01', 'Head']) this.rotateWorld(B[n]!, Quaternion.RotationAxis(X, up));
  }

  /** Upper arm and forearm so that the hand is at `target`, the elbow towards `pole`; the hand is left as it is. */
  private point(side: 'l' | 'r', target: Vector3, pole: Vector3): void {
    const B = this.b.bone, iu = B[`upperarm_${side}`]!, il = B[`lowerarm_${side}`]!, ih = B[`hand_${side}`]!, { a, b } = this.b.hands.arm;
    const S = this.WP[iu]!.clone(), toT = target.subtract(S), d = clamp(toT.length(), 0.12, (a + b) * 0.985), dirT = toT.normalize(), cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const perp = pole.subtract(dirT.scale(Vector3.Dot(pole, dirT))).normalize(), E = S.add(dirT.scale(a * cosA)).add(perp.scale(a * sinA)), T = S.add(dirT.scale(d));
    this.rotateWorld(iu, fromTo(this.WP[il]!.subtract(this.WP[iu]!), E.subtract(S), new Quaternion()));
    this.rotateWorld(il, fromTo(this.WP[ih]!.subtract(this.WP[il]!), T.subtract(this.WP[il]!), new Quaternion()));
  }

  /** Eyes that rest on something, and lids that close now and then. */
  private face(s: RigState, dt: number): void {
    const { bone: B, still } = this.b, head = B.Head!;
    if (s.look && s.alive) {
      // the way the head faces, and what is to be looked at, both seen by the model; eyes do not turn further than half a right angle
      const turn = this.W[head]!.multiply(Quaternion.Inverse(still.W[head]!)), ahead = new Vector3(0, 0, 1).applyRotationQuaternion(turn), at = this.toArm(s.look);
      for (const n of ['eye_l', 'eye_r']) {
        const i = B[n]!, q = fromTo(ahead, at.subtract(this.WP[i]!), new Quaternion()), a = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
        this.rotateWorld(i, Quaternion.Slerp(IDQ, q, Math.min(1, 0.6 / Math.max(1e-4, a))));
      }
    }
    this.blink -= dt;
    if (this.blink < -BLINK) this.blink = 1.6 + Math.random() * 4.4;
    const shut = s.alive ? (this.blink < 0 ? Math.sin((-this.blink / BLINK) * Math.PI) : 0) : 0.75;
    if (shut > 0) {
      const side = this.W[head]!.multiply(Quaternion.Inverse(still.W[head]!));
      for (const n of ['lid_l', 'lid_r']) this.rotateWorld(B[n]!, Quaternion.RotationAxis(new Vector3(1, 0, 0).applyRotationQuaternion(side), LID * shut));
    }
  }

  /**
   * Where the feet stand that do not walk: on the rungs of a ladder, one after the other as the body gets higher; against the wall somebody
   * climbs, and then on top of it; beside the hand that bears the body over something low.
   */
  private placeFeet(s: RigState): void {
    const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw), put = (i: 0 | 1, k: number, from: Vec3, right: number, y: number, ahead: number): void => {
      const t = this.steps[i]!;
      t.k = k;
      t.to.set(from.x + fz * right + fx * ahead, y, from.z - fx * right + fz * ahead);
    };
    this.steps[0]!.k = this.steps[1]!.k = 0;
    if (s.ladder) {
      const { from, gap, at, out } = s.ladder, on = { x: at.x + out.x * 0.15, y: 0, z: at.z + out.z * 0.15 };
      for (const i of [0, 1] as const) {
        // each foot has every other rung, and comes along while the other one stands
        const u = (s.pos.y - from + 0.1) / (2 * gap) - i / 2, n = Math.floor(u), f = smooth(0.52, 1, u - n);
        put(i, 1, on, i ? 0.1 : -0.1, Math.max(s.pos.y - 0.04, from + (2 * (n + f) + i) * gap) + ANKLE, -Math.sin(f * Math.PI) * 0.07);
      }
    } else if (s.over) {
      const { k, top, edge, both } = s.over, rest = top - s.pos.y, off = 1 - smooth(0.82, 1, k);
      if (both) for (const i of [0, 1] as const) {
        const up = smooth(0.42 + i * 0.16, 0.66 + i * 0.16, k), x = i ? 0.11 : -0.11, e = edge ?? { x: s.pos.x + fx * 0.4, y: top, z: s.pos.z + fz * 0.4 };
        // the one foot high against the wall, the other one stretched, and then the other way round
        const wall = s.pos.y + 0.14 + (i ? 0.26 * smooth(0.2, 0.5, k) : 0.34 * smooth(0, 0.25, k)), wide = Math.max(0, (e.x - s.pos.x) * fx + (e.z - s.pos.z) * fz);
        const side = (e.x - s.pos.x) * fz - (e.z - s.pos.z) * fx;
        put(i, off, s.pos, x + side * 0 , wall + (Math.max(top, s.pos.y) + ANKLE - wall) * up + Math.sin(up * Math.PI) * 0.12, Math.min(0.12, wide - 0.2) * (1 - up) + Math.max(0.1, Math.min(wide + 0.16, 0.5)) * up);
      } else for (const i of [0, 1] as const) {
        const a = smooth(0.08 + i * 0.06, 0.34 + i * 0.06, k) * (1 - smooth(0.66 + i * 0.08, 0.96, k));
        put(i, a, s.pos, 0.3 + i * 0.14, s.pos.y + Math.max(0, rest) * 0.5 + 0.34 + i * 0.05, 0.1 - i * 0.08);
      }
    }
  }

  /** Which feet the movement puts down, over even ground: one that is lower than the other and hardly above the ground bears the body now. */
  private tread(s: RigState, speed: number): void {
    const { bone: B } = this.b;
    const [l, r] = (['ball_l', 'ball_r'] as const).map((nm) => Vector3.TransformCoordinates(this.WP[B[nm]!]!, this.armWorld).y - this.root.position.y) as [number, number];
    // (one that only brushes the ground on its way ahead stays above the other all the time)
    const foot = Math.min(l, r) > 0.045 || Math.abs(l - r) < 0.004 ? this.foot : l < r ? 0 : 1;
    if (foot === this.foot) return;
    this.foot = foot;
    if (s.alive && s.onGround && s.stance < 2 && !s.mantle && !s.ladder && speed > 0.5) this.landed++;
  }

  /** Prone crawl: thighs and calves paddle in turn while the body moves. */
  private crawl(dt: number, speed: number): void {
    const B = this.b.bone;
    if (speed > 0.15) {
      const was = Math.floor(this.crawlPhase * 2);
      this.crawlPhase += dt * (1.2 + speed * 1.6);
      if (this.proneW > 0.8) this.landed += Math.floor(this.crawlPhase * 2) - was;
    }
    const k = Math.min(1, speed / 0.6) * this.proneW;
    this.pull = Math.sin(this.crawlPhase * Math.PI * 2) * k;
    if (k < 0.01) return;
    const rightA = this.toArmDir(new Vector3(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw)));
    const sw = Math.sin(this.crawlPhase * Math.PI * 2);
    // a crawl draws one knee out to the side and up, then the other
    const outA = this.toArmDir(new Vector3(0, 1, 0));
    for (const [nm, sg] of [['thigh_l', 1], ['thigh_r', -1]] as const) {
      const i = B[nm];
      if (i === undefined) continue;
      const lift = Math.max(0, sw * sg);
      this.rotateWorld(i, Quaternion.RotationAxis(outA, 0.55 * lift * k * sg).multiply(Quaternion.RotationAxis(rightA, -0.25 * lift * k)));
      const c = B[nm.replace('thigh', 'calf')];
      if (c !== undefined) this.rotateWorld(c, Quaternion.RotationAxis(rightA, 0.6 * lift * k));
    }
    if (B.pelvis !== undefined) this.rotateWorld(B.pelvis, Quaternion.RotationAxis(this.toArmDir(new Vector3(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw))), 0.09 * sw * k));
    // the shoulders roll the other way, over the elbow that bears them
    this.rotateWorld(B.spine_03!, Quaternion.RotationAxis(this.toArmDir(new Vector3(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw))), -0.14 * sw * k));
  }

  /**
   * The head stays where the game hits it: whoever leans over a weapon or looks down from a deck puts the hips back, as everybody
   * does who does not want to fall over. The feet stay where they are, the knees make up for it, also when landing.
   */
  private balance(s: RigState, dt: number): void {
    const { bone: B, still, legs } = this.b, up = 1 - this.proneW, w = this.w, W = this.W, WP = this.WP;
    // the middle of the head lies a hand's breadth behind the eyes
    const ahead = new Vector3(0, 0, 0.08).applyRotationQuaternion(W[B.Head!]!.multiply(Quaternion.Inverse(still.W[B.Head!]!)));
    const mid = Vector3.TransformCoordinates(Vector3.Center(WP[B.eye_l!]!, WP[B.eye_r!]!).subtract(ahead), this.armWorld);
    const low = w.cidle + w.cwalk, tall = s.eye !== undefined && w.slide < 0.5 && this.proneW === 0 ? s.eye + STAND_HEIGHT - EYES[0] : low * CROUCH_HEIGHT + w.slide * SLIDE_HEIGHT + (1 - low - w.slide) * STAND_HEIGHT;
    const off = s.pos.add(new Vector3(0, tall - 0.17, 0)).subtract(mid), sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    // small differences are life, not leaning
    const x = off.x * cos - off.z * sin, z = off.x * sin + off.z * cos, far = Math.hypot(x, z), k = far > 0.02 ? Math.min(far - 0.02, 0.26) / far : 0;
    const feet = legs.map((l) => ({ ...l, at: WP[l.foot]!.clone(), turn: W[l.foot]!.clone(), knee: WP[l.calf]!.subtract(WP[l.thigh]!) }));
    let y = Math.sign(off.y) * Math.max(0, Math.abs(off.y) - 0.05);
    const aside = Math.abs(this.aside) > 0.01 && this.proneW < 0.5;
    if (aside) {
      // (seen by a model that is the mirror of the world)
      const q = Quaternion.RotationAxis(this.toArmDir(Vector3.Up()), -this.aside), c = WP[B.pelvis!]!;
      for (const l of feet) l.at.subtractInPlace(c).applyRotationQuaternionInPlace(q).addInPlace(c);
    }
    const stands = this.steps.map((t) => (t.k > 0 ? t : null));
    feet.forEach((l, i) => {
      const t = stands[i];
      if (t) Vector3.LerpToRef(l.at, this.toArm(t.to), t.k, l.at);
    });
    const over = Vector3.TransformNormal(new Vector3(off.x * k, 0, off.z * k), this.armInv);
    for (const l of feet) {
      const d = WP[l.thigh]!.subtract(l.at), flat = Math.hypot(over.x + d.x, over.z + d.z);
      y = Math.min(y, Math.sqrt(Math.max(0, ((l.a + l.b) * 0.995) ** 2 - Math.min(flat, l.a + l.b) ** 2)) - d.y);
    }
    Vector3.LerpToRef(this.lean, new Vector3(x * k, Math.max(s.over ? -0.4 : -0.12, y), z * k).scaleInPlace(up), Math.min(1, dt * (s.over || s.ladder ? 14 : 5)), this.lean);
    const { x: r, y: h, z: f } = this.lean, dip = 0.11 * this.landKick * up;
    if (Math.abs(r) + Math.abs(h) + Math.abs(f) + dip < 1e-4 && !stands[0] && !stands[1] && !aside) return;
    const shift = Vector3.TransformNormal(new Vector3(r * cos + f * sin, h - dip, f * cos - r * sin), this.armInv), pel = B.pelvis!;
    this.P[pel]!.addInPlace(shift.applyRotationQuaternion(Quaternion.Inverse(W[this.b.parent[pel]!]!)));
    this.fk(pel);
    const front = this.toArmDir(this.root.getDirection(Vector3.Forward()));
    for (const [i, l] of feet.entries()) {
      // in the air the legs come along, unless they have found a hold
      const H = WP[l.thigh]!.clone(), to = l.at.add(shift.scale(w.air * (1 - (stands[i]?.k ?? 0)))).subtractInPlace(H), d = clamp(to.length(), 0.2, (l.a + l.b) * 0.998), dir = to.normalize();
      const cosA = (l.a * l.a + d * d - l.b * l.b) / (2 * l.a * d), out = l.knee.add(front.scale(0.02));
      const bend = out.subtractInPlace(dir.scale(Vector3.Dot(out, dir))).normalize();
      const K = dir.scale(l.a * cosA).addInPlace(bend.scaleInPlace(l.a * Math.sqrt(Math.max(0, 1 - cosA * cosA))));
      this.rotateWorld(l.thigh, fromTo(WP[l.calf]!.subtract(H), K, new Quaternion()));
      this.rotateWorld(l.calf, fromTo(WP[l.foot]!.subtract(WP[l.calf]!), H.addInPlace(dir.scale(d)).subtractInPlace(WP[l.calf]!), new Quaternion()));
      this.setWorldRot(l.foot, l.turn);
    }
  }

  /** Back, neck and head turn to what is aimed at. */
  private turnSpine(s: RigState): void {
    const { bone: B } = this.b;
    // (no further round than a back can turn while the hands hold the body)
    const most = 3.2 - 2.1 * this.hangK, yaw = this.bodyYaw + clamp(wrapA(s.yaw - this.bodyYaw), -most, most);
    let aim = this.toArmDir(new Vector3(Math.sin(yaw) * Math.cos(s.pitch), -Math.sin(s.pitch), Math.cos(yaw) * Math.cos(s.pitch)));
    // the body's front, also when the root lies tilted forward (prone)
    const body = this.toArmDir(this.root.getDirection(Vector3.Forward()));
    const pw = this.proneW;
    if (pw > 0.01) {
      // lying down, a level aim runs along the spine: turning the spine all the way would fold the
      // body upright. The chest arches only `arch` (resting on the elbows); neck and head finish it.
      const arch = 0.75;
      const ang = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(aim, body))));
      if (ang > arch) {
        const q = Quaternion.Slerp(IDQ, fromTo(aim, body, new Quaternion()), ((ang - arch) / ang) * pw);
        aim = aim.applyRotationQuaternion(q).normalize();
      }
    }
    const flat = new Vector3(aim.x, 0, aim.z).normalize();
    const yawQ = fromTo(body, flat, new Quaternion());
    const pitchQ = fromTo(flat, aim, new Quaternion());
    SPINE.forEach((nm, k) => {
      const i = B[nm];
      if (i === undefined) return;
      this.rotateWorld(i, Quaternion.Slerp(IDQ, pitchQ, SPINE_PITCH[k]! + (SPINE_ARCH[k]! - SPINE_PITCH[k]!) * pw).multiply(Quaternion.Slerp(IDQ, yawQ, SPINE_YAW[k]!)));
    });
    const t = this.weapon, long = !!t && !isPistol(t.id);
    // who looks down anyway need not bend forward as well
    const bow = clamp(1 - 0.9 * Math.max(0, s.pitch), 0, 1), bend = this.bladeW * (0.6 + 0.4 * s.ads) * bow;
    // no further than a back can turn against hips that go the other way
    const low = Vector3.Cross(new Vector3(0, 1, 0), flat).normalize(), blade = long ? this.bladeW * BLADE * clamp(1 + wrapA(this.bodyYaw - s.yaw) / 1.4, 0.2, 1) : 0;
    if (blade > 0.01) {
      const away = fromTo(flat, this.toArmDir(new Vector3(Math.sin(s.yaw + blade), 0, Math.cos(s.yaw + blade))), new Quaternion()), home = Quaternion.Inverse(away);
      ['spine_01', 'spine_02', 'spine_03'].forEach((nm, k) => this.rotateWorld(B[nm]!, Quaternion.RotationAxis(low, BEND[k]! * bend).multiply(Quaternion.Slerp(IDQ, away, 1 / 3))));
      this.rotateWorld(B.neck_01!, Quaternion.Slerp(IDQ, home, 0.4));
      this.rotateWorld(B.Head!, Quaternion.RotationAxis(low, -(BEND[0]! + BEND[1]! + BEND[2]!) * bend).multiply(Quaternion.Slerp(IDQ, home, 0.6)));
    }
    if (pw > 0.01) {
      // head up to look ahead while lying on the front
      const lift = fromTo(body, new Vector3(0, 1, 0), new Quaternion());
      if (B.neck_01 !== undefined) this.rotateWorld(B.neck_01, Quaternion.Slerp(IDQ, lift, 0.32 * pw));
      if (B.Head !== undefined) this.rotateWorld(B.Head, Quaternion.Slerp(IDQ, lift, 0.22 * pw));
    }
    // whoever runs for it leans into it, and still looks ahead
    if (this.sprintW > 0.01) {
      for (const [nm, k] of [['spine_01', 0.09], ['spine_02', 0.08], ['neck_01', -0.07], ['Head', -0.08]] as const) this.rotateWorld(B[nm]!, Quaternion.RotationAxis(low, k * this.sprintW));
    }
    // the head comes forward and the cheek down to the stock
    if (s.ads > 0 && long) {
      this.rotateWorld(B.neck_01!, Quaternion.RotationAxis(aim, CHEEK.neck * s.ads).multiply(Quaternion.RotationAxis(low, CHEEK.ahead * bow * s.ads * (1 - pw))));
      this.rotateWorld(B.Head!, Quaternion.RotationAxis(aim, CHEEK.head * s.ads).multiply(Quaternion.RotationAxis(low, CHEEK.back * bow * s.ads * (1 - pw))));
      this.rotateWorld(B.clavicle_r!, Quaternion.RotationAxis(flat, -CHEEK.shoulder * s.ads * (1 - pw)));
    }
    const turn = (n: string, axis: Vector3, a: number): void => this.rotateWorld(B[n]!, Quaternion.RotationAxis(axis, a));
    // whoever is busy with their hands looks at them
    const looks = this.hands.busy * bow;
    if (looks > 0.01) {
      turn('spine_03', low, 0.1 * looks);
      turn('neck_01', low, 0.2 * looks);
      turn('Head', low, 0.24 * looks);
    }
    // over an edge the body folds
    const fold = s.over?.bend ?? 0;
    if (fold > 0.01) {
      for (const n of ['spine_01', 'spine_02', 'spine_03']) turn(n, low, 0.2 * fold);
      turn('neck_01', low, -0.18 * fold);
      turn('Head', low, -0.2 * fold);
    }
    // a blow comes out of the whole back, only the eyes stay on whoever gets it
    const blow = this.blow(!long), fists = this.stroke?.by === 'fists';
    if (blow) {
      const up = this.toArmDir(Vector3.Up()), a = -0.3 * blow.way * blow.k * (this.stroke && this.stroke.n % 2 ? -1 : 1);
      for (const n of ['spine_01', 'spine_02', 'spine_03']) turn(n, up, a);
      turn('neck_01', up, -1.2 * a);
      turn('Head', up, -1.8 * a);
      turn('spine_02', low, 0.12 * Math.max(0, blow.way) * blow.k);
    }
    // hit reaction: a short jolt back through the chest
    if (this.hitFlash > 0.01 && B.spine_03 !== undefined) {
      this.rotateWorld(B.spine_03, Quaternion.RotationAxis(low, -0.22 * this.hitFlash));
    }

  }

  /** Puts the weapon where it belongs (world space), and both hands on it. */
  private holdWeapon(s: RigState): void {
    const { bone: B, hands: f } = this.b, t = this.weapon;
    if (!t) return;
    const long = !isPistol(t.id), blade = isBlade(t.id);
    // hanging on something, it is the body the weapon goes with, and not the eyes
    const H = this.hands, yaw = s.yaw + wrapA(this.bodyYaw - s.yaw) * this.hangK, pitch = s.pitch * (1 - this.hangK);
    let wPitch = pitch;
    let wYaw = yaw;
    let wRoll = 0;
    const fwd = new Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = Vector3.Cross(fwd, right); // Babylon is left-handed: forward x right = up
    const head = this.boneWorld('Head');
    const shR = this.boneWorld('upperarm_r');
    // hip fire: the stock in the shoulder, the grip a hand below it; a pistol in both hands before the breastbone
    const stock = stockOf(t), hip = shR.add(fwd.scale(long ? stock : 0.36)).add(up.scale(long ? -0.09 : -0.12)).add(right.scale(long ? -0.1 : -0.17));
    // whoever leans back (sliding) has the chest where the weapon would be: it stays in front of the vest
    const chest = B.spine_03!, front = Vector3.TransformNormal(new Vector3(0, 0, 1).applyRotationQuaternion(this.W[chest]!.multiply(Quaternion.Inverse(this.b.still.W[chest]!))), this.armWorld).normalize();
    hip.addInPlace(front.scale(Math.max(0, (long ? 0.26 : 0.34) - Vector3.Dot(hip.subtract(shR), front))));
    // aiming: the sight sits on the line of sight, a little in front of the eye
    const eye = Vector3.Lerp(this.boneWorld('eye_l'), this.boneWorld('eye_r'), long ? 1 : 0.5);
    const sightPt = t.points.sight ?? new Vector3(0, 0.06, 0.1);
    const gripPt = t.points.grip_R ?? Vector3.Zero();
    const sightToGrip = gripPt.subtract(sightPt);
    const adsRot = new Matrix();
    Quaternion.RotationYawPitchRoll(yaw, pitch, 0).toRotationMatrix(adsRot);
    const adsA = eye.add(fwd.scale(long ? 0.16 : 0.4)).add(Vector3.TransformNormal(sightToGrip, adsRot));
    if (long) adsA.addInPlace(fwd.scale(Math.max(0, stock - Vector3.Dot(adsA.subtract(shR), fwd))));
    // (a blade in one hand, before the shoulder it belongs to, its point up)
    if (blade) (wPitch -= 0.45), (wYaw -= 0.35), hip.addInPlace(up.scale(-0.12)).addInPlace(right.scale(0.15)).addInPlace(fwd.scale(-0.03));
    const anchor = Vector3.Lerp(hip, adsA, s.ads);
    if (s.carry) {
      // in front of the vest: stock beside the shoulder, the barrel across the body and down; a pistol with both hands before the belt
      const k = s.carry, pistol = !long, ahead = new Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      const at = shR.add(ahead.scale(pistol ? 0.3 : 0.29)).addInPlaceFromFloats(0, pistol ? -0.4 : -0.29, 0).addInPlace(right.scale(pistol ? -0.17 : -0.09));
      Vector3.LerpToRef(anchor, at, k, anchor);
      wPitch += ((pistol ? 1.0 : 0.52) - wPitch) * k;
      wYaw -= (pistol ? 0.12 : 1.04) * k;
      wRoll += (pistol ? 0 : 0.22) * k;
    }
    if (this.sprintW > 0.005) {
      // across the body, and it swings with the shoulders
      const k = this.sprintW, sw = Math.sin(this.phase * 2 * Math.PI) * k;
      wPitch += 0.65 * k;
      wYaw -= (0.55 + 0.07 * sw) * k;
      wRoll += 0.09 * sw;
      anchor.addInPlace(up.scale(-0.08 * k)).addInPlace(right.scale(0.022 * sw));
    }
    // loading: the weapon is canted to the left hand as its owner sees it (reloads.ts)
    const M = s.load ? movementOf(ARMS[t.id]!, s.load.way) : null, mt = M ? s.load!.r * M.len : 0;
    if (M) {
      const g = M.gun;
      wPitch += g.at(mt, 4) * 0.8;
      wYaw += g.at(mt, 5) * 0.6;
      wRoll += g.at(mt, 6) * 0.85;
      anchor.addInPlace(right.scale(g.at(mt, 1))).addInPlace(up.scale(g.at(mt, 2) * 0.6)).addInPlace(fwd.scale(g.at(mt, 3)));
    }
    // along the ground it goes with the elbows
    if (this.proneW > 0.01) anchor.addInPlace(right.scale(0.045 * this.pull)).addInPlace(fwd.scale(0.05 * Math.abs(this.pull)));
    // what the hands do besides: told from a pair of eyes that belongs to these shoulders
    H.see(Vector3.Center(this.boneWorld('upperarm_l'), shR), yaw, pitch * SHARE);
    const G = H.gun;
    anchor.addInPlace(new Vector3(G[0]!, G[1]!, G[2]!).applyRotationQuaternion(H.turn));
    wPitch += G[3]!;
    wYaw += G[4]!;
    wRoll += G[5]!;
    const blow = this.blow(!long), fists = this.stroke?.by === 'fists';
    if (blow && !fists) {
      const { k, hand, turn } = blow;
      Vector3.LerpToRef(anchor, H.out(hand[0], hand[1], hand[2]), k, anchor);
      wPitch += (pitch * SHARE + turn[0] - wPitch) * k;
      wYaw += (yaw + turn[1] - wYaw) * k;
      wRoll += (turn[2] - wRoll) * k;
    }
    anchor.addInPlace(fwd.scale(-0.05 * s.fireKick));
    const wq = Quaternion.RotationYawPitchRoll(wYaw, wPitch - 0.08 * s.fireKick, wRoll);
    this.weaponRoot.rotationQuaternion = wq;
    const gR = t.points.grip_R ?? Vector3.Zero();
    const rot = new Matrix();
    wq.toRotationMatrix(rot);
    this.weaponRoot.position.copyFrom(anchor.subtract(Vector3.TransformCoordinates(gR, rot)));
    this.weaponRoot.computeWorldMatrix(true);
    const wm = this.weaponRoot.getWorldMatrix(), fore = t.points.grip_L ?? gR.add(new Vector3(0, 0, 0.25));
    let gripL = Vector3.TransformCoordinates(fore, wm);
    if (this.magNode) this.magNode.position.setAll(0);
    if (M) {
      // its places in the weapon's own frame; the belt is where the figure has it
      const way = WORKS[t.id]?.way ?? [0, -1, 0], mag = t.points.mag ?? fore, belt = Vector3.TransformCoordinates(shR.add(right.scale(-0.32)).addInPlace(up.scale(-0.52)).addInPlace(fwd.scale(0.1)), Matrix.Invert(wm));
      M.left.at(mt, (st, o) => {
        const [x, y, z] = st.p ?? [0, 0, 0], d = st.down ?? 0;
        if (st.at === 'rest') o.p.copyFrom(fore);
        else if (st.at === 'pouch') o.p.copyFrom(belt);
        else if (st.at === 'mag') o.p.set(mag.x + x + way[0] * d, mag.y + y + way[1] * d, mag.z + z + way[2] * d);
        else if (st.at === 'shell') o.p.set(x, y, z);
        else o.p.copyFrom(t.points.charge ?? t.points.bolt ?? mag).addInPlaceFromFloats(x, y, z - (WORKS[t.id]?.pull ?? 0) * d);
      }, this.reach);
      gripL = Vector3.TransformCoordinates(this.reach.p, wm);
      const last = M.has.at(-1)!, held = M.has.some(([a, b]) => mt >= a && mt < b);
      if (this.magNode && M.thing === 'mag' && held) this.magNode.position.copyFrom(this.reach.p).subtractInPlace(mag);
      this.armed(M.thing !== 'mag' || held || mt < (M.falls || M.has[0]![0]) || mt >= last[0]);
    } else this.armed(!s.bare);
    // weapon frame in armature space, then both arms onto the grips
    const wFrame = frame(this.toArmDir(Vector3.TransformNormal(Vector3.Forward(), rot)), this.toArmDir(Vector3.TransformNormal(Vector3.Up(), rot)), new Quaternion());
    // elbows point down and out to their own side; whoever shoots down from somewhere lifts the right one, the wrist would not bend that far
    const upA = this.toArmDir(up), rightA = this.toArmDir(right), steep = clamp(Math.sin(s.pitch), 0, 1) * (1 - (s.carry ?? 0));
    const elbowR = upA.scale(-1 + 2.2 * steep * s.ads).addInPlace(rightA.scale(0.9)).addInPlace(this.toArmDir(fwd).scale(-1.5 * steep)), elbowL = upA.scale(-1).addInPlace(rightA.scale(-0.7));
    const held = holdOf(this.b, t), onR = this.toArm(this.weaponRoot.position).addInPlace(held.r.at.applyRotationQuaternion(wFrame)), turnR = wFrame.multiply(held.r.turn);
    // the other hand lies on the weapon the way it fits this very one (grip.ts); reloading it goes to the magazine and back
    const away = gripL.subtract(Vector3.TransformCoordinates(t.points.grip_L ?? gR.add(new Vector3(0, 0, 0.25)), wm));
    const onL = this.toArm(this.weaponRoot.position.add(away)).addInPlace(held.l.at.applyRotationQuaternion(wFrame));
    if (long) {
      // as far out on the handguard as the arm goes
      const barrel = this.toArmDir(Vector3.TransformNormal(Vector3.Forward(), rot)), off = onL.subtract(this.WP[B.upperarm_l!]!), arm = (this.b.hands.arm.a + this.b.hands.arm.b) * 0.97, along = Vector3.Dot(off, barrel);
      const most = Math.sqrt(Math.max(0, arm * arm - (off.lengthSquared() - along * along)));
      if (along > most) onL.addInPlace(barrel.scale(most - along));
    }
    const turnL = wFrame.multiply(held.l.turn);
    // arms that hold nothing go as the steps have them
    const own = ['R', 'L'].map((k) => H.idle(k as 'R' | 'L')), rest = own.some((k) => k > 0) ? this.L.map((q) => q.clone()) : null;
    for (const [i, q] of [...held.r.fingers, ...held.l.fingers]) this.L[i]!.copyFrom(q);
    if (!H.works) {
      this.solveArm('r', onR, elbowR, turnR);
      this.solveArm('l', onL, elbowL, turnL);
    } else {
      const own = this.handBuilds, of = (side: 'R' | 'L', at: Vector3, turn: Quaternion): void => {
        const b = own[side], f = turn.multiply(Quaternion.Inverse(b.turn)), to = (v: Vector3): Vector3 => Vector3.TransformNormal(v.applyRotationQuaternion(f), this.armWorld).normalize();
        H.hold(side, t.id, Vector3.TransformCoordinates(at, this.armWorld), to(Vector3.Forward()), to(Vector3.Up()));
      };
      of('R', onR, turnR);
      of('L', onL, turnL);
      H.place((side, pose, follow) => {
        const m = side === 'L' ? -1 : 1, k = side === 'L' ? 'l' : 'r', b = own[side], turned = (v: Vector3): Vector3 => ((v.x *= m), this.toArmDir(v.applyRotationQuaternion(H.turn)));
        const at = this.toArm(H.out(m * pose.p.x, pose.p.y, pose.p.z)), rot = frame(turned(Vector3.Forward().applyRotationQuaternion(pose.q)), turned(Vector3.Up().applyRotationQuaternion(pose.q)), new Quaternion()).multiply(b.turn);
        // the elbow: as with the weapon, and the more a hand does something else the more where that wants it
        const S = this.WP[B[`upperarm_${k}`]!]!, line = at.subtract(S).normalize(), square = (v: Vector3): Vector3 => v.subtractInPlace(line.scale(Vector3.Dot(v, line))).normalize();
        const wish = square(at.subtract(turned(pose.f.clone()).scale(this.b.hands.arm.b)).subtractInPlace(S)), pole = Vector3.Lerp(square((side === 'R' ? elbowR : elbowL).clone()), wish, follow * H.off[side]);
        this.solveArm(k, at, pole, rot);
        for (const { bone, of: n, axis, rest } of [...b.bends, ...b.thumb]) Quaternion.SlerpToRef(this.L[bone]!, rest.multiply(Quaternion.RotationAxis(axis, pose.a[n]!)), H.off[side], this.L[bone]!);
        const fore = Vector3.TransformNormal(this.WP[B[`hand_${k}`]!]!.subtract(this.WP[B[`lowerarm_${k}`]!]!), this.armWorld).normalize().applyRotationQuaternion(Quaternion.Inverse(H.turn));
        fore.x *= m;
        return fore;
      });
    }
    if (rest) {
      for (let i = 0; i < this.n; i++) {
        const side = this.b.armOf[i];
        if (side && own[side - 1]! > 0) Quaternion.SlerpToRef(this.L[i]!, rest[i]!, own[side - 1]!, this.L[i]!);
      }
      this.fk(Math.min(B.upperarm_l!, B.upperarm_r!));
      this.swingArms(own);
      if (blow && fists) this.punch(blow, this.stroke!.n % 2 ? 'L' : 'R');
    } else this.fk(Math.min(B.hand_l ?? 0, B.hand_r ?? 0));
    if (this.weaponRoot.isEnabled(false) === H.swap.gone) this.weaponRoot.setEnabled(!H.swap.gone);
    H.wrap(this.boneWorld('hand_l'), this.boneWorld('lowerarm_l'), this.color);
  }

  /**
   * Arms with nothing in the hands on the way: they swing against the legs, straight and low walking, bent and high on the run. (The recorded
   * movements were made for people with a weapon in both hands: standing still their arms hang as they should, in motion they do not.)
   */
  private swingArms(own: readonly number[]): void {
    const go = clamp((Math.hypot(this.gait.x, this.gait.z) - 0.3) / 1.2, 0, 1) * (1 - this.proneW), run = clamp((Math.hypot(this.gait.x, this.gait.z) - 3.6) / 3, 0, 1), B = this.b.bone;
    if (go <= 0) return;
    const yaw = this.bodyYaw, dir = (x: number, y: number, z: number): Vector3 => this.toArmDir(new Vector3(x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw))).normalize(), X = dir(1, 0, 0), Y = dir(0, 1, 0), Z = dir(0, 0, 1);
    const lie = (a: number, b: number): number => a + (b - a) * run, { a: up, b: fore } = this.b.hands.arm;
    for (const side of ['R', 'L'] as const) {
      const k = side === 'R' ? 'r' : 'l', w = own[side === 'R' ? 0 : 1]! * go, m = side === 'R' ? 1 : -1;
      if (w <= 0) continue;
      const sw = Math.sin(this.phase * 2 * Math.PI) * -m, ih = B[`hand_${k}`]!, S = this.WP[B[`upperarm_${k}`]!]!;
      // the upper arm swings about the shoulder, the elbow opens behind and closes before
      const lift = sw * lie(0.42, 0.72) - lie(0.02, 0.28), bend = lie(0.32, 1.5) + sw * lie(0.16, 0.3), out = lie(0.1, 0.16);
      const E = S.add(Y.scale(-up * Math.cos(lift))).addInPlace(Z.scale(up * Math.sin(lift))).addInPlace(X.scale(m * up * out));
      const f = Y.scale(-Math.cos(lift + bend)).addInPlace(Z.scale(Math.sin(lift + bend))).addInPlace(X.scale(-m * lie(0.03, 0.22))).normalize();
      const at = Vector3.Lerp(this.WP[ih]!, E.add(f.scale(fore)), w), turn = frame(f, X.scale(m).addInPlace(Y.scale(0.2)), new Quaternion()).multiply(this.handBuilds[side].turn);
      this.solveArm(k, at, E.subtract(Vector3.Center(S, at)), Quaternion.Slerp(this.W[ih]!, turn, w));
    }
    this.fk(Math.min(B.hand_l ?? 0, B.hand_r ?? 0));
  }
  private readonly gait = new Vector3();

  /** One fist goes out, the other one stays before the chin. */
  private punch(blow: Blow, by: 'R' | 'L'): void {
    const { hands: H } = this, B = this.b.bone, to = (x: number, y: number, z: number): Vector3 => this.toArmDir(new Vector3(x, y, z).applyRotationQuaternion(H.turn)).normalize();
    for (const side of ['R', 'L'] as const) {
      const k = side === 'R' ? 'r' : 'l', m = side === 'R' ? 1 : -1, [x, y, z] = side === by ? blow.hand : GUARDED, ih = B[`hand_${k}`]!, b = this.handBuilds[side], hit = side === by;
      const at = Vector3.Lerp(this.WP[ih]!, this.toArm(H.out(m * x!, y!, z!)), blow.k), turn = frame(hit ? to(0, 0, 1) : to(-m * 0.35, 0.8, 0.5), hit ? to(m * 0.2, 1, 0) : to(m * 0.6, -0.3, 0.7), new Quaternion()).multiply(b.turn);
      this.solveArm(k, at, to(m * 0.5, -1, -0.3), Quaternion.Slerp(this.W[ih]!, turn, blow.k));
      for (const { bone, of: n, axis, rest } of [...b.bends, ...b.thumb]) Quaternion.SlerpToRef(this.L[bone]!, rest.multiply(Quaternion.RotationAxis(axis, FIST.a[n]!)), blow.k, this.L[bone]!);
    }
    this.fk(Math.min(B.hand_l ?? 0, B.hand_r ?? 0));
  }

  private get handBuilds(): Record<'R' | 'L', HandBuild> {
    let b = this.builds.get(this.b);
    if (!b) this.builds.set(this.b, (b = { R: handBuild(this.b, 'R'), L: handBuild(this.b, 'L') }));
    return b;
  }

  /** Two-bone IK (armature space): upper arm and forearm reach `target`, the elbow goes towards `pole`, the hand takes `handRot`. */
  private solveArm(side: 'l' | 'r', target: Vector3, pole: Vector3, handRot: Quaternion): void {
    const B = this.b.bone;
    const iu = B[`upperarm_${side}`]!, il = B[`lowerarm_${side}`]!, ih = B[`hand_${side}`]!;
    const { a, b } = this.b.hands.arm;
    // shoulder reach: the clavicle swings toward targets beyond the arm's length
    const ic = this.b.parent[iu]!;
    const far = Vector3.Distance(this.WP[iu]!, target) - (a + b) * 0.92;
    if (far > 0 && ic >= 0) {
      const C = this.WP[ic]!;
      const k = Math.min(1, far / 0.12) * 0.55;
      this.rotateWorld(ic, Quaternion.Slerp(IDQ, fromTo(this.WP[iu]!.subtract(C), target.subtract(C), new Quaternion()), k));
    }
    const S = this.WP[iu]!.clone();
    const toT = target.subtract(S);
    const d = Math.min(Math.max(toT.length(), 0.05), (a + b) * 0.998);
    const dirT = toT.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const perp = pole.subtract(dirT.scale(Vector3.Dot(pole, dirT))).normalize();
    const E = S.add(dirT.scale(a * cosA)).add(perp.scale(a * sinA));
    const T = S.add(dirT.scale(d));
    this.rotateWorld(iu, fromTo(this.WP[il]!.subtract(this.WP[iu]!), E.subtract(S), new Quaternion()));
    this.rotateWorld(il, fromTo(this.WP[ih]!.subtract(this.WP[il]!), T.subtract(this.WP[il]!), new Quaternion()));
    // what the hand is turned about the length of the arm happens in the whole forearm, not in the wrist alone
    const len = this.WP[ih]!.subtract(this.WP[il]!).normalize(), q = handRot.multiply(Quaternion.Inverse(this.W[il]!.multiply(this.b.restRot[ih]!)));
    const turned = wrapA(2 * Math.atan2(q.x * len.x + q.y * len.y + q.z * len.z, q.w));
    this.rotateWorld(il, Quaternion.RotationAxis(len, turned * 0.5));
    this.setWorldRot(ih, handRot);
  }

  // ------------------------------------------------------------ ragdoll

  /** Converts the character into a Havok ragdoll. impulse in world units. */
  startRagdoll(impulse: Vector3, hitJoint: JointName, vel: Vector3): void {
    if (this.ragdoll || !this.scene.getPhysicsEngine()) return;
    this.hands.clear();
    const B = this.b.bone;
    this.updateArmMatrix();
    const segs: { bone: string; tip: string | null; w: number; d: number; mass: number; parent: string | null; sphere?: number }[] = [
      { bone: 'pelvis', tip: 'spine_02', w: 0.32, d: 0.22, mass: 12, parent: null },
      { bone: 'spine_03', tip: 'neck_01', w: 0.38, d: 0.26, mass: 16, parent: 'pelvis' },
      { bone: 'Head', tip: null, w: 0, d: 0, mass: 5, parent: 'spine_03', sphere: 0.12 },
      { bone: 'upperarm_l', tip: 'lowerarm_l', w: 0.1, d: 0.1, mass: 2.5, parent: 'spine_03' },
      { bone: 'upperarm_r', tip: 'lowerarm_r', w: 0.1, d: 0.1, mass: 2.5, parent: 'spine_03' },
      { bone: 'lowerarm_l', tip: 'hand_l', w: 0.08, d: 0.08, mass: 1.8, parent: 'upperarm_l' },
      { bone: 'lowerarm_r', tip: 'hand_r', w: 0.08, d: 0.08, mass: 1.8, parent: 'upperarm_r' },
      { bone: 'thigh_l', tip: 'calf_l', w: 0.14, d: 0.14, mass: 7, parent: 'pelvis' },
      { bone: 'thigh_r', tip: 'calf_r', w: 0.14, d: 0.14, mass: 7, parent: 'pelvis' },
      { bone: 'calf_l', tip: 'foot_l', w: 0.11, d: 0.13, mass: 4, parent: 'thigh_l' },
      { bone: 'calf_r', tip: 'foot_r', w: 0.11, d: 0.13, mass: 4, parent: 'thigh_r' },
    ];
    const fwdW = new Vector3(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw));
    const yToZ = Quaternion.RotationAxis(Vector3.Right(), Math.PI / 2);
    const parts: RagdollPart[] = [];
    const byBone = new Map<string, RagdollPart>();
    for (const sg of segs) {
      const bi = B[sg.bone];
      if (bi === undefined) continue;
      const head = this.boneWorld(sg.bone);
      const tip = sg.tip ? this.boneWorld(sg.tip) : head.add(head.subtract(this.boneWorld('neck_01')));
      const axis = tip.subtract(head);
      const len = Math.max(0.08, axis.length());
      axis.normalize();
      // proxy frame: local +Y along the segment, +Z toward the character's front
      const node = new TransformNode(`${this.id}_rd_${sg.bone}`, this.scene);
      node.position.copyFrom(head);
      const side = Vector3.Cross(axis, fwdW);
      const front = side.lengthSquared() > 1e-6 ? Vector3.Cross(side.normalize(), axis) : new Vector3(0, 1, 0);
      // frame() maps +Z to its first argument; turn so that +Y runs along the segment instead
      node.rotationQuaternion = frame(axis, front.scale(-1), new Quaternion()).multiply(yToZ);
      node.computeWorldMatrix(true);
      const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene);
      const shape = sg.sphere
        ? new PhysicsShapeSphere(new Vector3(0, 0.1, 0), sg.sphere, this.scene)
        : new PhysicsShapeBox(new Vector3(0, len / 2, 0), Quaternion.Identity(), new Vector3(sg.w, len, sg.d), this.scene);
      shape.material = { friction: 0.8, restitution: 0.05 };
      body.shape = shape;
      body.setMassProperties({ mass: sg.mass });
      body.setLinearDamping(0.25);
      body.setAngularDamping(0.6);
      // keep most of the run-up (a sprinting body tumbles on) but not all of it: full speed made
      // corpses slide 4-5 m on the flat yard ground
      body.setLinearVelocity(vel.scale(0.7));
      const part: RagdollPart = { bone: bi, node, body, q0: node.rotationQuaternion.clone(), w0: this.W[bi]!.clone() };
      parts.push(part);
      byBone.set(sg.bone, part);
    }
    for (const sg of segs) {
      if (!sg.parent) continue;
      const child = byBone.get(sg.bone), par = byBone.get(sg.parent);
      if (!child || !par) continue;
      const pivotA = child.node.position.subtract(par.node.position).applyRotationQuaternion(Quaternion.Inverse(par.node.rotationQuaternion!));
      const c = new BallAndSocketConstraint(pivotA, Vector3.Zero(), new Vector3(0, 1, 0), new Vector3(0, 1, 0), this.scene);
      par.body.addConstraint(child.body, c);
      c.isCollisionsEnabled = false;
      this.ragdollConstraints.push(c);
    }
    const hb = byBone.get(JOINT_BONE[hitJoint]) ?? byBone.get('spine_03') ?? parts[0];
    hb?.body.applyImpulse(impulse, hb.node.getAbsolutePosition());
    this.ragdoll = parts.sort((a, b) => a.bone - b.bone);
    for (const p of this.weaponParts) p.setEnabled(false);
  }

  /** Bones follow their physics proxies; bones without one keep their pose from the moment of death. */
  private followRagdoll(): void {
    // A proxy's world rotation delta D, brought into armature space. Row vectors: a direction goes
    // arm -> world as v * A, so the armature-space delta is A * D * A^-1 (A carries the yaw and the
    // glTF handedness flip; the conjugation turns it back into a proper rotation).
    const pel = this.b.bone.pelvis!;
    // the root (and with it the fixed culling box) travels with the pelvis proxy: a body that tumbles
    // a few metres must not leave its bounds and get culled
    const pp = this.ragdoll!.find((p) => p.bone === pel)?.node.position;
    if (pp) {
      this.root.position.x = pp.x;
      this.root.position.z = pp.z;
      this.updateArmMatrix();
    }
    const A = this.armWorld.clone();
    A.setTranslationFromFloats(0, 0, 0);
    const Ainv = this.armInv.clone();
    Ainv.setTranslationFromFloats(0, 0, 0);
    const dM = new Matrix(), tmpM = new Matrix(), outM = new Matrix();
    for (const p of this.ragdoll!) {
      const d = p.node.rotationQuaternion!.multiply(Quaternion.Inverse(p.q0));
      Matrix.FromQuaternionToRef(d, dM);
      A.multiplyToRef(dM, tmpM);
      tmpM.multiplyToRef(Ainv, outM);
      const dq = Quaternion.FromRotationMatrix(outM);
      if (p.bone === pel) {
        const pr = this.b.parent[pel]!;
        if (pr >= 0) this.P[pel]!.copyFrom(this.toArm(p.node.position).subtract(this.WP[pr]!).applyRotationQuaternion(Quaternion.Inverse(this.W[pr]!)));
        this.fk(pel);
      }
      this.setWorldRot(p.bone, dq.multiply(p.w0));
    }
    this.writeBones();
  }

  muzzleWorld(): Vector3 | null {
    const m = this.weapon?.points.muzzle;
    if (!m) return null;
    this.weaponRoot.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(m, this.weaponRoot.getWorldMatrix());
  }

  /** Where the light of the lamp in the hand begins and goes. */
  torchLight(): { at: Vector3; dir: Vector3 } | null {
    return this.ragdoll ? null : this.hands.torchLight();
  }

  get ragdolled(): boolean {
    return !!this.ragdoll;
  }

  /** Back to an animated character (on respawn). */
  reset(): void {
    if (this.ragdoll) {
      for (const c of this.ragdollConstraints) c.dispose();
      this.ragdollConstraints = [];
      for (const p of this.ragdoll) {
        p.body.shape?.dispose();
        p.body.dispose();
        p.node.dispose();
      }
      this.ragdoll = null;
    }
    if (this.later) this.wear(this.later);
    for (let i = 0; i < this.n; i++) {
      this.L[i]!.copyFrom(this.b.restRot[i]!);
      this.P[i]!.copyFrom(this.b.restPos[i]!);
    }
    this.fk();
    this.deathT = 0;
    this.deathW = 0;
    this.landKick = 0;
    this.lean.setAll(0);
    this.hands.clear();
    this.strikeT = this.overK = this.hangK = 0;
    this.yawInit = false;
    this.show();
  }

  land(speed: number): void {
    this.landKick = Math.min(1, speed / 12);
  }

  /** The studio lights of the menu pass it by. */
  unlit(): this {
    for (const m of this.meshes) this.factory.live.delete(m);
    return this;
  }

  dispose(): void {
    if (this.gone) return;
    this.later = null;
    this.reset();
    this.gone = true;
    this.factory.cast([], [this.far, ...this.weaponFar]);
    for (const m of this.meshes) {
      this.factory.live.delete(m);
      m.dispose();
    }
    for (const p of this.weaponParts) p.dispose();
    this.hands.dispose();
    this.magNode?.dispose();
    this.weaponRoot.dispose();
    for (const m of this.mats) m.dispose(false, false);
    this.skeleton.dispose();
    this.root.dispose();
    this.factory.people.shown(this.b, -1);
  }
}
