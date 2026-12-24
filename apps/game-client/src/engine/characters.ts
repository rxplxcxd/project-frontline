import {
  BallAndSocketConstraint,
  BoundingInfo,
  Camera,
  Color3,
  Color4,
  Constants,
  Matrix,
  Mesh,
  PBRMaterial,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShapeBox,
  PhysicsShapeSphere,
  Quaternion,
  RawTexture,
  Texture,
  TransformNode,
  Vector3,
  VertexData,
  type AbstractMesh,
  type Bone,
  type InstancedMesh,
  type Material,
  type Scene,
  type Skeleton,
} from './babylon';
import { carryLight, worldLight, worldPlugin } from './world/worldLight';
import { FACTIONS, hashString, PRONE_BOXES, rng, WEAPONS, type FactionDef } from '@frontline/game-core';
import { tintCopies, type Templates, type WeaponTemplate } from './assets';
import { copyMaterial } from './copyMaterial';
import { isPaintable, paintWith, type Paint } from './paint';
import { GEAR_MODEL } from './gearFx';
import { limitLights } from './lightLimit';
import { unseen } from './unseen';
import type { HoldState } from './viewmodel';
import { accumulateClip, type SkinClip, type SkinnedSource } from './skinning';

/**
 * Third-person characters: the skinned Quaternius body with Universal Animation Library clips
 * (see skinning.ts), dressed per faction look with project gear.
 *
 * Per character there are two draw calls: the skin (head, neck, forearms; textured) and one
 * merged "kit" mesh holding the clothing and every gear piece of the look. The kit uses a 16x1
 * palette texture per look (slot colour looked up through UV2) and a procedural fabric detail
 * map on UV1, so faction colours need neither extra materials nor vertex colours.
 *
 * Pose per frame: blended locomotion clips -> legs turned toward the movement direction (the
 * clips only run forwards; backpedalling plays them in reverse) -> aim pitch/yaw spread through
 * the spine -> weapon placed in world space -> both arms solved onto its grips (two-bone IK) ->
 * fingers in a grip pose. Deaths play the Death01 clip, or a Havok ragdoll on profiles that
 * allow it.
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

const LOOKS_PER_FACTION = 3;
const HAIR = ['#2a1d14', '#4a3222', '#141210', '#7a5a3a', '#3b2a20'];

/** Must match PAL_SLOTS in blender/importers/operator_ubc.py. */
const PAL_W = 16;
const PAL_SLOTS = ['skin', 'cloth', 'pants', 'vest', 'helmet', 'glove', 'boot', 'accent', 'reflect', 'visor', 'hair', 'detail', 'eye', 'pouch', 'sclera'] as const;

/** Average colour of the base character's light skin texture (sRGB); tones are relative to it. */
const SKIN_REF = Color3.FromHexString('#b4876a').toLinearSpace();

function lookVariants(f: FactionDef, look: number): Set<string> {
  const r = rng(look * 7919 + hashString(f.id));
  const s = new Set<string>();
  const helmet = f.gear.helmet[look % f.gear.helmet.length]!;
  s.add('helmet_' + helmet);
  s.add('vest_' + f.gear.vest);
  if (f.gear.mask && r() < 0.75) s.add('mask');
  if (f.gear.reflective) s.add('reflective');
  if (r() < 0.3 && helmet !== 'maritime') s.add('glasses');
  if (r() < 0.45 && helmet !== 'hood' && helmet !== 'beanie') s.add('headset');
  if (r() < 0.35) s.add('backpack');
  const top = f.gear.top;
  if (top === 'uniform' || top === 'polo' || top === 'coverall') s.add('collar');
  if (top === 'hoodie' && helmet !== 'hood') s.add('hood_down');
  // polo shirts end at the elbow and show forearm skin; everything else has long sleeves
  s.add(top === 'polo' ? 'forearms_skin' : 'sleeve_long');
  if (r() < 0.6) s.add('kneepad');
  if (r() < 0.35) s.add('elbowpad');
  if (f.kind === 'police' || f.kind === 'federal' || f.kind === 'private') s.add('holster');
  return s;
}

/** Cloth and helmets on duty are not as white as the colour on paper: nothing is brighter than used paint. */
function worn(hex: string): Color3 {
  const c = Color3.FromHexString(hex).toLinearSpace(), top = Math.max(c.r, c.g, c.b);
  if (top > 0.4) c.scaleInPlace((0.4 + (top - 0.4) * 0.4) / top);
  return c.toGammaSpace();
}

function slotColors(f: FactionDef, look: number): Record<string, string> {
  const r = rng(look * 131 + hashString(f.id) * 3);
  const skin = f.colors.skinTones[Math.floor(r() * f.colors.skinTones.length)]!;
  return {
    skin,
    cloth: f.colors.cloth,
    pants: f.colors.pants,
    vest: f.colors.vest,
    helmet: f.colors.helmet,
    glove: '#1c1c1c',
    boot: '#1b1a18',
    accent: f.colors.accent,
    reflect: '#d8dfe0',
    visor: '#10171c',
    hair: HAIR[Math.floor(r() * HAIR.length)]!,
    detail: '#151618',
    eye: '#3a2618',
    pouch: Color3.FromHexString(f.colors.vest).scale(0.85).toHexString(),
    sclera: '#d6cfc4',
  };
}

/** Tileable woven-fabric detail map (Babylon layout: R albedo, G normal y, B roughness, A normal x). */
function fabricDetail(scene: Scene): RawTexture {
  const N = 64;
  const T = 8; // threads per tile
  const data = new Uint8Array(N * N * 4);
  const h = (x: number, y: number) => {
    const u = (x / N) * T, v = (y / N) * T;
    const over = (Math.floor(u) + Math.floor(v)) % 2 === 0;
    const a = Math.sin((u % 1) * Math.PI), b = Math.sin((v % 1) * Math.PI);
    return over ? a * 0.9 + b * 0.1 : b * 0.9 + a * 0.1;
  };
  const r = rng(77);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = h(x, y);
      const dx = h((x + 1) % N, y) - h((x + N - 1) % N, y);
      const dy = h(x, (y + 1) % N) - h(x, (y + N - 1) % N);
      const o = (y * N + x) * 4;
      data[o] = Math.round(255 * (0.5 + (c - 0.5) * 0.16 + (r() - 0.5) * 0.06));
      data[o + 1] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - dy * 0.9)));
      data[o + 2] = Math.round(255 * (0.5 + (0.5 - c) * 0.2));
      data[o + 3] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - dx * 0.9)));
    }
  const t = new RawTexture(data, N, N, Constants.TEXTUREFORMAT_RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.gammaSpace = false;
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  // UV1 carries roughly one tile per 7 cm of surface; threads end up ~2 mm wide
  t.uScale = 4;
  t.vScale = 4;
  return t;
}

export interface LookTemplate {
  key: string;
  /** merged clothing + gear of this look (disabled template; rigs clone it, sharing geometry) */
  kit: Mesh;
  palette: RawTexture;
  skinTint: Color3;
}

// ------------------------------------------------------------------ quaternion helpers

const TMPV = [Vector3.Zero(), Vector3.Zero(), Vector3.Zero(), Vector3.Zero()];
const TMPQ = [Quaternion.Identity(), Quaternion.Identity(), Quaternion.Identity()];
const IDQ = Quaternion.Identity();

function fromTo(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
  const f = TMPV[0]!.copyFrom(from).normalize();
  const t = TMPV[1]!.copyFrom(to).normalize();
  const d = Vector3.Dot(f, t);
  if (d < -0.99999) {
    const axis = Math.abs(f.x) < 0.9 ? Vector3.Cross(f, Vector3.Right()) : Vector3.Cross(f, Vector3.Up());
    return Quaternion.RotationAxisToRef(axis.normalize(), Math.PI, out);
  }
  const c = Vector3.Cross(f, t);
  out.set(c.x, c.y, c.z, 1 + d);
  return out.normalize();
}

/** Rotation taking +Z to `fwd` and +Y as close as possible to `up`. */
function frame(fwd: Vector3, up: Vector3, out: Quaternion): Quaternion {
  const q1 = fromTo(Vector3.Forward(), fwd, TMPQ[0]!);
  const u1 = Vector3.Up().rotateByQuaternionToRef(q1, TMPV[2]!).clone();
  const f = fwd.normalizeToNew();
  const up2 = up.subtract(f.scale(Vector3.Dot(up, f)));
  if (up2.lengthSquared() < 1e-8) return out.copyFrom(q1);
  const q2 = fromTo(u1, up2, TMPQ[1]!);
  return q2.multiplyToRef(q1, out);
}

const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ------------------------------------------------------------------ factory

/** Locomotion clips and their natural ground speed (m/s) for playback-rate matching. */
const LOCO = { idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', cidle: 'Crouch_Idle_Loop', cwalk: 'Crouch_Fwd_Loop', air: 'Jump_Loop' } as const;
type LocoKey = keyof typeof LOCO;
const LOCO_KEYS = Object.keys(LOCO) as LocoKey[];
const NATURAL: Record<LocoKey, number> = { idle: 0, walk: 1.7, jog: 4.4, sprint: 7.0, cidle: 0, cwalk: 1.7, air: 0 };

export class CharacterFactory {
  private cache = new Map<string, LookTemplate>();
  readonly src: SkinnedSource;
  readonly detail: RawTexture;
  /** meshes of every live rig (the menu's studio lights target only these) */
  readonly live = new Set<Mesh>();
  readonly bone: Record<string, number> = {};
  /** bones some clip translates (their position is written every frame) */
  readonly posBones: number[] = [];
  /** grip pose: local rotations of the finger bones (both hands) from the pistol idle clip */
  readonly fingers: [number, Quaternion][] = [];
  /** hand orientation relative to the weapon frame (armature space) */
  readonly handCal: { R: Quaternion; L: Quaternion };
  /** inverse of the left hand's (knuckle direction, palm normal) frame in hand-bone space */
  readonly supportFrame: Quaternion;
  /** the middle of what the closed hand holds, from the wrist, in hand-bone space */
  readonly grasp: { R: Vector3; L: Vector3 };
  readonly armLen: { a: number; b: number };
  readonly clips: Record<LocoKey, SkinClip | null>;
  /** debug: barrel direction measured in the calibration pose */
  readonly calBarrel: Vector3;

  /** The weapons others carry: meshes only their copies are seen of. Asked for only after the first-person view has made its own of them. */
  get sources(): Mesh[] {
    return [...[...this.tpl.weapons.values()].flatMap((t) => [...carried(t), ...t.mag, ...t.far].map((p) => p.mesh)), ...this.painted.values()].map(tintCopies);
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

  constructor(private scene: Scene, private tpl: Templates) {
    const src = tpl.skinned;
    this.src = src;
    this.detail = fabricDetail(scene);
    src.names.forEach((n, i) => (this.bone[n] = i));
    this.clips = {} as Record<LocoKey, SkinClip | null>;
    for (const k of LOCO_KEYS) this.clips[k] = src.clips.get(LOCO[k]) ?? null;
    for (let i = 0; i < src.names.length; i++) if ([...src.clips.values()].some((c) => c.pos[i])) this.posBones.push(i);
    if (!this.posBones.includes(this.bone.pelvis!)) this.posBones.push(this.bone.pelvis!);
    // calibration from the pistol idle pose: finger curl and hand-to-weapon frames
    const n = src.names.length;
    const L = src.restRot.map((q) => q.clone());
    const P = src.restPos.map((p) => p.clone());
    const pistol = src.clips.get('Pistol_Idle_Loop');
    if (pistol) {
      const acc = new Float32Array(n * 4), pa = new Float32Array(n * 3), pw = new Float32Array(n);
      accumulateClip(src, pistol, 0, true, 1, acc, pa, pw);
      for (let i = 0; i < n; i++) L[i]!.set(acc[i * 4]!, acc[i * 4 + 1]!, acc[i * 4 + 2]!, acc[i * 4 + 3]!).normalize();
    }
    const { W, WP } = fkStatic(src, L, P);
    // right hand: the pistol grip of the idle clip (index finger straight along the frame)
    for (let i = 0; i < n; i++) if (/^(index|middle|ring|pinky|thumb)_\d+_r$/.test(src.names[i]!)) this.fingers.push([i, L[i]!.clone()]);
    // left hand: fingers curled around a handguard, built from the rest pose
    for (const [i, q] of supportGrip(src, this.bone)) this.fingers.push([i, q]);
    const b = this.bone;
    // barrel direction: along the right index finger, which lies straight beside the trigger guard
    const i1 = b.index_01_r, i3 = b.index_03_r ?? b.index_02_r;
    this.calBarrel = i1 !== undefined && i3 !== undefined ? WP[i3]!.subtract(WP[i1]!).normalize() : new Vector3(0, 0, 1);
    const cal = (side: 'l' | 'r'): Quaternion => {
      const fwd = side === 'r' ? this.calBarrel : new Vector3(0, 0, 1);
      const wf = frame(fwd, new Vector3(0, 1, 0), new Quaternion());
      return Quaternion.Inverse(wf).multiply(W[b[`hand_${side}`]!]!);
    };
    this.handCal = { R: cal('r'), L: cal('l') };
    // the joints of the curled fingers lie in a ring around whatever is in the hand
    const held = (side: 'l' | 'r', at: { W: Quaternion[]; WP: Vector3[] }): Vector3 => {
      const js = ['middle', 'ring'].flatMap((g) => [1, 2, 3].map((k) => b[`${g}_0${k}_${side}`])).filter((i): i is number => i !== undefined), c = Vector3.Zero();
      for (const i of js) c.addInPlace(at.WP[i]!);
      const h = b[`hand_${side}`]!;
      return js.length ? c.scaleInPlace(1 / js.length).subtract(at.WP[h]!).applyRotationQuaternion(Quaternion.Inverse(at.W[h]!)) : c;
    };
    const closed = src.restRot.map((q) => q.clone());
    for (const [i, q] of this.fingers) if (/_l$/.test(src.names[i]!)) closed[i] = q;
    this.grasp = { R: held('r', { W, WP }), L: held('l', fkStatic(src, closed, src.restPos)) };
    const rest = fkStatic(src, src.restRot, src.restPos);
    const restW = rest.WP;
    {
      const h = b.hand_l!;
      const along = restW[b.middle_01_l!]!.subtract(restW[h]!);
      const across = restW[b.index_01_l!]!.subtract(restW[b.pinky_01_l!]!);
      let palm = Vector3.Cross(along, across).normalize();
      if (palm.y > 0) palm = palm.scale(-1);
      const inv = Quaternion.Inverse(rest.W[h]!);
      this.supportFrame = Quaternion.Inverse(frame(along.applyRotationQuaternion(inv), palm.applyRotationQuaternion(inv), new Quaternion()));
    }
    this.armLen = {
      a: Vector3.Distance(restW[b.upperarm_r!]!, restW[b.lowerarm_r!]!),
      b: Vector3.Distance(restW[b.lowerarm_r!]!, restW[b.hand_r!]!),
    };
  }

  sourceMeshes(): Mesh[] {
    return [...this.live];
  }

  get(factionId: string, lookRaw: number): LookTemplate {
    const look = ((lookRaw % LOOKS_PER_FACTION) + LOOKS_PER_FACTION) % LOOKS_PER_FACTION;
    const key = `${factionId}:${look}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const f = FACTIONS[factionId] ?? FACTIONS.pmpd!;
    const variants = lookVariants(f, look);
    const colors = slotColors(f, look);
    const data = new Uint8Array(PAL_W * 4);
    PAL_SLOTS.forEach((slot, i) => {
      const c = worn(colors[slot] ?? '#808080');
      data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
    });
    const palette = new RawTexture(data, PAL_W, 1, Constants.TEXTUREFORMAT_RGBA, this.scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    palette.coordinatesIndex = 1;
    palette.gammaSpace = true; // faction colours are sRGB hex values
    palette.wrapU = Texture.CLAMP_ADDRESSMODE;
    palette.wrapV = Texture.CLAMP_ADDRESSMODE;
    const names = ['kit_base', ...[...this.src.meshes.keys()].filter((n) => n.startsWith('v_') && variants.has(n.slice(2).replace(/_[LR]$/, '')))];
    const parts = names.map((n) => this.src.meshes.get(n)).filter((m): m is Mesh => !!m);
    const vds = parts.map((m) => VertexData.ExtractFromMesh(m, true, true));
    const vd = vds[0]!;
    if (vds.length > 1) vd.merge(vds.slice(1), true);
    const kit = new Mesh(`kit_${key}`, this.scene);
    vd.applyToMesh(kit, false);
    kit.setEnabled(false);
    kit.isPickable = false;
    // skin tone: mostly a brightness change of the (already warm) texture, plus a little of the hue
    const tone = Color3.FromHexString(colors.skin!).toLinearSpace();
    const lum = (c: Color3) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const kl = lum(tone) / lum(SKIN_REF);
    const k = (a: number, ref: number) => Math.min(1.35, Math.max(0.12, kl * Math.pow(a / ref / kl, 0.35)));
    const lt: LookTemplate = { key, kit, palette, skinTint: new Color3(k(tone.r, SKIN_REF.r), k(tone.g, SKIN_REF.g), k(tone.b, SKIN_REF.b)) };
    this.cache.set(key, lt);
    return lt;
  }
}

/** Left-hand finger curl (local rotations) for a support grip, from the rest pose. */
function supportGrip(src: SkinnedSource, bone: Record<string, number>): [number, Quaternion][] {
  const L = src.restRot.map((q) => q.clone());
  const P = src.restPos;
  let { W, WP } = fkStatic(src, L, P);
  const hand = bone.hand_l!;
  // palm normal: the hand's "down" side in the rest pose (fingers -> palm across the knuckles)
  const across = WP[bone.index_01_l!]!.subtract(WP[bone.pinky_01_l!]!);
  const along = WP[bone.middle_01_l!]!.subtract(WP[hand]!);
  let palm = Vector3.Cross(along, across).normalize();
  if (palm.y > 0) palm = palm.scale(-1); // rest pose is a T-pose with the palms facing down
  const out: [number, Quaternion][] = [];
  const curl: Record<string, number[]> = { index: [0.75, 1.1, 0.7], middle: [0.85, 1.15, 0.7], ring: [0.9, 1.15, 0.7], pinky: [0.95, 1.1, 0.7], thumb: [0.35, 0.45, 0.4] };
  for (const [finger, angles] of Object.entries(curl)) {
    for (let k = 0; k < 3; k++) {
      const i = bone[`${finger}_0${k + 1}_l`];
      if (i === undefined) continue;
      const child = bone[`${finger}_0${k + 2}_l`];
      const dir = child !== undefined ? WP[child]!.subtract(WP[i]!) : WP[i]!.subtract(WP[src.parent[i]!]!);
      // thumbs curl across the palm, the other fingers into it
      const towards = finger === 'thumb' ? palm.add(along.normalizeToNew().scale(0.6)) : palm;
      const axis = Vector3.Cross(dir, towards).normalize();
      const d = Quaternion.RotationAxis(axis, angles[k]!);
      const p = src.parent[i]!;
      L[i] = Quaternion.Inverse(W[p]!).multiply(d.multiply(W[i]!));
      ({ W, WP } = fkStatic(src, L, P));
      out.push([i, L[i]!.clone()]);
    }
  }
  return out;
}

function fkStatic(src: SkinnedSource, L: Quaternion[], P: Vector3[]): { W: Quaternion[]; WP: Vector3[] } {
  const W: Quaternion[] = [], WP: Vector3[] = [];
  for (let i = 0; i < L.length; i++) {
    const p = src.parent[i]!;
    if (p < 0) {
      W.push(L[i]!.clone());
      WP.push(P[i]!.clone());
    } else {
      W.push(W[p]!.multiply(L[i]!));
      WP.push(WP[p]!.add(P[i]!.applyRotationQuaternion(W[p]!)));
    }
  }
  return { W, WP };
}

// ---------------------------------------------------------------- rig

/** What of a weapon is fixed to it, as others see it. The magazine moves by itself. */
const carried = (t: WeaponTemplate) => [...t.body, ...t.barrel, ...t.bolt, ...t.trigger, ...t.charge, ...t.tip, ...t.irons];

export interface RigState {
  pos: Vector3;
  yaw: number;
  pitch: number;
  vel: Vector3;
  onGround: boolean;
  stance: number; // 0 stand 1 crouch 2 slide 3 prone
  sprinting: boolean;
  ads: number;
  reloading: boolean;
  reloadT: number; // 0..1
  alive: boolean;
  mantle: boolean;
  fireKick: number;
  swapT: number;
  /** Grenade or item in the hand (see viewmodel.ts HoldState). */
  hold?: HoldState | null;
  /** 0..1: nothing to shoot at; the weapon is carried low across the body, muzzle to the ground. */
  carry?: number;
  /** Which way the body faces, where somebody else turns the figure (it does not step round by itself then). */
  body?: number;
}

interface RagdollPart {
  bone: number;
  node: TransformNode;
  body: PhysicsBody;
  /** proxy world rotation and bone armature-space rotation when the ragdoll started */
  q0: Quaternion;
  w0: Quaternion;
}

const SPINE = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'];
const SPINE_YAW = [0.22, 0.24, 0.3, 0.1, 0.14];
const SPINE_PITCH = [0.12, 0.18, 0.3, 0.16, 0.24];

export class CharacterRig {
  private holdK = 0;
  private lastHold: HoldState | null = null;
  private heldNode: TransformNode;
  private held: Mesh[] = [];
  private heldItem = '';
  readonly root: TransformNode;
  /** glTF root (handedness flip) and armature node; meshes hang from the last one */
  private chain: TransformNode[] = [];
  private arm: TransformNode;
  private skeleton: Skeleton;
  private bones: Bone[];
  private body: Mesh;
  private kit: Mesh | null = null;
  private skinMat: PBRMaterial;
  private kitMat: PBRMaterial;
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
  private lastTpl: LookTemplate | null = null;
  private skinTint = new Color3(1, 1, 1);

  // pose, armature space
  private n: number;
  private L: Quaternion[];
  private P: Vector3[];
  private W: Quaternion[];
  private WP: Vector3[];
  private acc: Float32Array;
  private accP: Float32Array;
  private accW: Float32Array;
  private armWorld = new Matrix();
  private armInv = new Matrix();

  // locomotion
  private w: Record<LocoKey, number> = { idle: 1, walk: 0, jog: 0, sprint: 0, cidle: 0, cwalk: 0, air: 0 };
  private phase = 0;
  private dir = 1;
  private bodyYaw = 0;
  private yawInit = false;
  private landKick = 0;
  /** 0 upright .. 1 lying flat (prone), eased */
  private proneW = 0;
  /** last frame's head position relative to the root, in the body frame (x right, z forward) */
  private headOff = new Vector3();
  private crawlPhase = 0;
  /** melee strike (remote players), counts down from 1 */
  private strikeT = 0;
  private deathT = 0;
  private deathW = 0;
  private ragdoll: RagdollPart[] | null = null;
  private ragdollConstraints: BallAndSocketConstraint[] = [];

  constructor(private scene: Scene, private factory: CharacterFactory, private tpl: Templates, readonly id: string) {
    const src = factory.src;
    this.root = new TransformNode('rig_' + id, scene);
    this.heldNode = new TransformNode(`${id}_held`, scene);
    let parent: TransformNode = this.root;
    for (const t of src.chain) {
      const nd = new TransformNode(`${id}_gl${this.chain.length}`, scene);
      nd.position.copyFrom(t.pos);
      nd.rotationQuaternion = t.rot.clone();
      nd.scaling.copyFrom(t.scale);
      nd.parent = parent;
      this.chain.push(nd);
      parent = nd;
    }
    this.arm = parent;
    this.skeleton = src.skeleton.clone(`sk_${id}`, `sk_${id}`);
    this.bones = this.skeleton.bones;
    for (const b of this.bones) b.linkTransformNode(null);
    this.n = src.names.length;
    this.L = src.restRot.map((q) => q.clone());
    this.P = src.restPos.map((p) => p.clone());
    this.W = this.L.map((q) => q.clone());
    this.WP = this.P.map((p) => p.clone());
    this.acc = new Float32Array(this.n * 4);
    this.accP = new Float32Array(this.n * 3);
    this.accW = new Float32Array(this.n);
    this.bones.forEach((b, i) => {
      b.position = this.P[i]!;
      b.rotationQuaternion = this.L[i]!;
    });
    this.fk();

    [this.skinMat, this.kitMat] = unseen(scene, () => {
      const skin = (src.skinMat && copyMaterial(src.skinMat, `skin_${id}`)) ?? new PBRMaterial(`skin_${id}`, scene), kit = new PBRMaterial(`kit_${id}`, scene);
      skin.metallic = kit.metallic = 0;
      skin.roughness = 0.6;
      kit.roughness = 0.82;
      kit.detailMap.texture = factory.detail;
      kit.detailMap.isEnabled = true;
      kit.detailMap.diffuseBlendLevel = 0.35;
      kit.detailMap.bumpLevel = 0.45;
      kit.detailMap.roughnessBlendLevel = 0.3;
      for (const m of [skin, kit]) {
        m.usePhysicalLightFalloff = false;
        limitLights(m, 4);
        // an opponent in the darkest corner is still a shape one can see
        const w = worldPlugin(m);
        if (w) w.lift = 1.9;
      }
      return [skin, kit];
    });

    this.body = this.attach(src.meshes.get('body')!, `${id}_body`, this.skinMat);
    this.weaponRoot = new TransformNode(`${id}_weapon`, scene);
    this.weaponRoot.rotationQuaternion = Quaternion.Identity();
  }

  private attach(tplMesh: Mesh, name: string, mat: PBRMaterial): Mesh {
    const m = tplMesh.clone(name, this.arm, true);
    m.setEnabled(true);
    m.skeleton = this.skeleton;
    m.material = mat;
    // same winding convention as the glTF loader gives the body (the merged kit is built in code)
    m.sideOrientation = this.factory.src.meshes.get('body')!.sideOrientation;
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

  setLook(factionId: string, look: number): void {
    const lt = this.factory.get(factionId, look);
    if (lt === this.lastTpl) return;
    this.lastTpl = lt;
    if (this.kit) {
      this.factory.live.delete(this.kit);
      this.kit.dispose();
    }
    this.kitMat.albedoTexture = lt.palette;
    this.skinTint.copyFrom(lt.skinTint);
    this.kit = this.attach(lt.kit, `${this.id}_kit`, this.kitMat);
    this.kit.setEnabled(this.visible);
  }

  /** What it carries, and in which camo. */
  setWeapon(id: string, paint: Paint | null = null): void {
    if (this.weapon?.id === id && this.paint === paint) return;
    this.paint = paint;
    for (const p of this.weaponParts) p.dispose();
    this.magNode?.dispose();
    this.weaponNear = [];
    this.weaponFar = [];
    const t = this.tpl.weapons.get(id);
    this.weapon = t ?? null;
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
    this.showWeapon();
  }

  private get weaponParts(): InstancedMesh[] {
    return [...this.weaponNear, ...this.weaponFar];
  }

  private showWeapon(): void {
    const on = this.weaponShown(), far = this.afar && this.weaponFar.length > 0;
    for (const p of this.weaponNear) p.setEnabled(on && !far);
    for (const p of this.weaponFar) p.setEnabled(on && far);
  }

  /** Where the weapon is no longer than a finger on the picture, few triangles do. What a scope brings near counts as near. */
  private judgeDistance(): void {
    const cam = this.scene.activeCamera, e = this.scene.getEngine();
    if (!cam) return;
    const high = Math.tan(cam.fov / 2) * (cam.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? e.getRenderHeight() / Math.max(1, e.getRenderWidth()) : 1);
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
    return this.visible && !this.ragdoll && this.deathW < 0.3;
  }

  setVisible(v: boolean): void {
    if (v === this.visible) return;
    this.visible = v;
    if (!v) this.heldNode.setEnabled(false);
    this.body.setEnabled(v);
    this.kit?.setEnabled(v);
    this.showWeapon();
  }

  /** Light probe tint (from map lights) plus hit flash. */
  setTint(probe: Color3): void {
    const f = this.hitFlash;
    const k = (v: number) => Math.min(1.45, 0.5 + 0.55 * v);
    this.color.r = k(probe.r) + f * 1.6;
    this.color.g = k(probe.g) + f * 0.4;
    this.color.b = k(probe.b) + f * 0.3;
    this.kitMat.albedoColor.set(k(probe.r), k(probe.g), k(probe.b));
    this.skinMat.albedoColor.set(k(probe.r) * this.skinTint.r, k(probe.g) * this.skinTint.g, k(probe.b) * this.skinTint.b);
    this.kitMat.emissiveColor.set(f * 0.55, f * 0.08, f * 0.05);
    this.skinMat.emissiveColor.copyFrom(this.kitMat.emissiveColor);
    this.lightGun();
  }

  /** Everything that is drawn of this figure. */
  get parts(): AbstractMesh[] {
    return [this.body, ...(this.kit ? [this.kit] : []), ...this.weaponParts, ...this.held];
  }
  /** What it wears and its skin, for a place with a light of its own. */
  get materials(): PBRMaterial[] {
    return [this.skinMat, this.kitMat];
  }

  get headPos(): Vector3 {
    return this.boneWorld('Head');
  }

  /** World position of a bone's head (after the last update). */
  boneWorld(name: string): Vector3 {
    const i = this.factory.bone[name] ?? 0;
    return Vector3.TransformCoordinates(this.WP[i]!, this.armWorld);
  }

  // ------------------------------------------------------------ pose helpers

  private fk(from = 0): void {
    const par = this.factory.src.parent;
    const L = this.L, P = this.P, W = this.W, WP = this.WP;
    const t = TMPV[3]!;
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
    const p = this.factory.src.parent[i]!;
    Quaternion.InverseToRef(p < 0 ? IDQ : this.W[p]!, TMPQ[2]!);
    TMPQ[2]!.multiplyToRef(target, this.L[i]!);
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
    for (const i of this.factory.posBones) this.bones[i]!.position = this.P[i]!;
  }

  private sampleBase(dt: number, speed: number): void {
    const f = this.factory;
    const n = this.n;
    this.acc.fill(0);
    this.accP.fill(0);
    this.accW.fill(0);
    // a faint rest pose seeds the hemisphere reference for blending
    const rest = f.src.restRot;
    for (let i = 0; i < n; i++) {
      const q = rest[i]!;
      const o = i * 4;
      this.acc[o] = q.x * 1e-4;
      this.acc[o + 1] = q.y * 1e-4;
      this.acc[o + 2] = q.z * 1e-4;
      this.acc[o + 3] = q.w * 1e-4;
    }
    // loops share one normalised phase, advanced at a rate matched to the ground speed
    let durW = 0, natW = 0, movW = 0;
    for (const k of ['walk', 'jog', 'sprint', 'cwalk'] as const) {
      const c = f.clips[k];
      if (!c) continue;
      durW += this.w[k] * c.dur;
      natW += this.w[k] * NATURAL[k];
      movW += this.w[k];
    }
    if (movW > 0.01) {
      const rate = Math.min(1.8, Math.max(0.55, speed / Math.max(0.5, natW / movW)));
      this.phase += (this.dir * dt * rate) / Math.max(0.2, durW / movW);
    } else this.phase += dt / 2.0;
    this.phase -= Math.floor(this.phase);
    for (const k of LOCO_KEYS) {
      const wk = this.w[k] * (1 - this.deathW);
      const c = f.clips[k];
      if (wk < 0.005 || !c) continue;
      accumulateClip(f.src, c, this.phase * c.dur, true, wk, this.acc, this.accP, this.accW);
    }
    const death = f.src.clips.get('Death01');
    if (this.deathW > 0.005 && death) accumulateClip(f.src, death, this.deathT, false, this.deathW, this.acc, this.accP, this.accW);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      this.L[i]!.set(this.acc[o]!, this.acc[o + 1]!, this.acc[o + 2]!, this.acc[o + 3]!).normalize();
      const pw = this.accW[i]!;
      if (pw > 0.001) this.P[i]!.set(this.accP[i * 3]! / pw, this.accP[i * 3 + 1]! / pw, this.accP[i * 3 + 2]! / pw);
      else this.P[i]!.copyFrom(f.src.restPos[i]!);
    }
  }

  /** Plays a melee strike (rifle-butt thrust) on this rig. */
  strike(): void {
    this.strikeT = 1;
  }

  update(s: RigState, dt: number): void {
    // the hit flash fades on corpses too (it used to stay lit once the ragdoll took over)
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    this.strikeT = Math.max(0, this.strikeT - dt / 0.45);
    if (s.hold) this.lastHold = s.hold;
    this.holdK = Math.max(0, Math.min(1, this.holdK + (s.hold ? dt / 0.18 : -dt / 0.22)));
    if (this.ragdoll) {
      this.deathT += dt;
      this.followRagdoll();
      return;
    }
    const B = this.factory.bone;
    const speed = Math.hypot(s.vel.x, s.vel.z);
    const prone = s.alive && s.stance === 3;
    this.proneW += ((prone ? 1 : 0) - this.proneW) * Math.min(1, dt * 7);
    if (this.proneW < 0.002) this.proneW = 0;
    const moving = s.alive && s.onGround && speed > 0.35 && s.stance !== 2 && !prone;
    if (!this.yawInit) {
      this.bodyYaw = s.yaw;
      this.yawInit = true;
    }

    // ---- legs face the movement direction (forward clips) or its opposite when backpedalling
    let legOffset = 0;
    if (moving) {
      const rel = wrapA(Math.atan2(s.vel.x, s.vel.z) - s.yaw);
      const back = Math.abs(rel) > ((this.dir < 0 ? 90 : 112) * Math.PI) / 180;
      this.dir = back ? -1 : 1;
      legOffset = Math.max(-1.25, Math.min(1.25, back ? wrapA(rel - Math.PI) : rel));
    } else if (s.alive) this.dir = 1;
    const dy = wrapA(s.yaw + legOffset - this.bodyYaw);
    // lying down the whole body turns with the aim (there are no legs to step around with)
    if (s.alive && (moving || prone || Math.abs(dy) > 0.75)) this.bodyYaw += dy * Math.min(1, dt * (moving ? 9 : prone ? 5 : 6));
    if (s.body !== undefined) this.bodyYaw = s.body;
    this.root.rotationQuaternion = null;
    // prone: the body pitches forward about its right axis to lie on its front; the root then slides
    // so the head stays where the prone hitbox has it (just ahead of the player position) and the
    // chest clears the ground
    const pw = this.proneW;
    this.root.rotation.set(pw * Math.PI * 0.5, this.bodyYaw, 0);
    this.root.position.copyFrom(s.pos);
    if (pw > 0) {
      const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw);
      const df = (PRONE_BOXES.head.z - this.headOff.z) * pw, dr = -this.headOff.x * pw;
      this.root.position.x += fx * df + fz * dr;
      this.root.position.z += fz * df - fx * dr;
      this.root.position.y += 0.13 * pw;
    }

    // ---- clip weights
    const tgt: Record<LocoKey, number> = { idle: 0, walk: 0, jog: 0, sprint: 0, cidle: 0, cwalk: 0, air: 0 };
    if (!s.onGround && !s.mantle && !prone) tgt.air = 1;
    else if (prone) tgt.idle = 1; // straight legs, the body tilt does the rest
    else if (s.stance === 1 || s.stance === 2) {
      const k = s.stance === 2 ? 0 : Math.min(1, speed / 1.2);
      tgt.cidle = 1 - k;
      tgt.cwalk = k;
    } else if (s.sprinting && speed > 3) tgt.sprint = 1;
    else if (speed < 0.35) tgt.idle = 1;
    else if (speed < 2.2) {
      tgt.walk = Math.min(1, ((speed - 0.35) / 1.85) * 2.5);
      tgt.idle = 1 - tgt.walk;
    } else {
      tgt.jog = Math.min(1, (speed - 2.2) / 2.2);
      tgt.walk = 1 - tgt.jog;
    }
    const rate = Math.min(1, dt * 10);
    let sum = 0;
    for (const k of LOCO_KEYS) {
      this.w[k] += (tgt[k] - this.w[k]) * rate;
      sum += this.w[k];
    }
    for (const k of LOCO_KEYS) this.w[k] /= Math.max(1e-4, sum);
    if (!s.alive) {
      this.deathT += dt;
      this.deathW = Math.min(1, this.deathW + dt * 8);
    } else {
      this.deathT = 0;
      this.deathW = 0;
    }
    this.sampleBase(dt, speed);

    // ---- slides sit lower, landings dip (pelvis translation is in the root bone's space)
    this.landKick = Math.max(0, this.landKick - dt * 4);
    const pel = B.pelvis!;
    const drop = (s.stance === 2 ? 0.22 : 0) + this.landKick * 0.09;
    this.fk();
    const pr = this.factory.src.parent[pel]!;
    if (drop > 0 && pr >= 0) {
      this.P[pel]!.addInPlace(new Vector3(0, -drop, 0).applyRotationQuaternion(Quaternion.Inverse(this.W[pr]!)));
      this.fk(pel);
    }
    this.updateArmMatrix();
    if (pw > 0.01 && s.alive) this.crawl(dt, speed);
    if (s.alive) this.aimAndArms(s);
    this.judgeDistance();
    this.showWeapon();
    this.writeBones();
    // where the head ended up, for next frame's prone placement
    const hd = this.boneWorld('Head').subtract(this.root.position);
    const fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw);
    this.headOff.set(hd.x * fz - hd.z * fx, hd.y, hd.x * fx + hd.z * fz);
  }

  /** Prone crawl: thighs and calves paddle in turn while the body moves. */
  private crawl(dt: number, speed: number): void {
    const B = this.factory.bone;
    if (speed > 0.15) this.crawlPhase += dt * (1.2 + speed * 1.6);
    const k = Math.min(1, speed / 0.6) * this.proneW;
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
    if (B.pelvis !== undefined) this.rotateWorld(B.pelvis, Quaternion.RotationAxis(this.toArmDir(new Vector3(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw))), 0.06 * sw * k));
  }

  private aimAndArms(s: RigState): void {
    const f = this.factory;
    const B = f.bone;
    // ---- aim: yaw (aim vs. body) and pitch, spread over the spine
    const aimW = new Vector3(Math.sin(s.yaw) * Math.cos(s.pitch), -Math.sin(s.pitch), Math.cos(s.yaw) * Math.cos(s.pitch));
    let aim = this.toArmDir(aimW);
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
      this.rotateWorld(i, Quaternion.Slerp(IDQ, pitchQ, SPINE_PITCH[k]!).multiply(Quaternion.Slerp(IDQ, yawQ, SPINE_YAW[k]!)));
    });
    if (pw > 0.01) {
      // head up to look ahead while lying on the front
      const lift = fromTo(body, new Vector3(0, 1, 0), new Quaternion());
      if (B.neck_01 !== undefined) this.rotateWorld(B.neck_01, Quaternion.Slerp(IDQ, lift, 0.32 * pw));
      if (B.Head !== undefined) this.rotateWorld(B.Head, Quaternion.Slerp(IDQ, lift, 0.22 * pw));
    }
    // hit reaction: a short jolt back through the chest
    if (this.hitFlash > 0.01 && B.spine_03 !== undefined) {
      const axis = Vector3.Cross(new Vector3(0, 1, 0), flat).normalize();
      this.rotateWorld(B.spine_03, Quaternion.RotationAxis(axis, -0.22 * this.hitFlash));
    }

    // ---- weapon placement (world space)
    const t = this.weapon;
    if (!t) return;
    let wPitch = s.pitch;
    let wYaw = s.yaw;
    let wRoll = 0;
    const fwd = aimW;
    const right = new Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    const up = Vector3.Cross(fwd, right); // Babylon is left-handed: forward x right = up
    const head = this.boneWorld('Head');
    const shR = this.boneWorld('upperarm_r');
    // hip fire: pistol grip a hand below and in front of the right shoulder, stock in the pocket
    const hip = shR.add(fwd.scale(0.24)).add(up.scale(-0.09)).add(right.scale(-0.1));
    // aiming: the sight sits on the line of sight, a little in front of the eye
    const eye = head.add(up.scale(0.09)).add(fwd.scale(0.09));
    const sightPt = t.points.sight ?? new Vector3(0, 0.06, 0.1);
    const gripPt = t.points.grip_R ?? Vector3.Zero();
    const sightToGrip = gripPt.subtract(sightPt);
    const adsRot = new Matrix();
    Quaternion.RotationYawPitchRoll(s.yaw, s.pitch, 0).toRotationMatrix(adsRot);
    const adsA = eye.add(fwd.scale(0.16)).add(Vector3.TransformNormal(sightToGrip, adsRot));
    const anchor = Vector3.Lerp(hip, adsA, s.ads);
    if (s.carry) {
      // in front of the vest: stock beside the shoulder, the barrel across the body and down; a pistol with both hands before the belt
      const k = s.carry, pistol = WEAPONS[t.id]?.class === 'PISTOL', ahead = new Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      const at = shR.add(ahead.scale(pistol ? 0.3 : 0.29)).addInPlaceFromFloats(0, pistol ? -0.4 : -0.29, 0).addInPlace(right.scale(pistol ? -0.17 : -0.09));
      Vector3.LerpToRef(anchor, at, k, anchor);
      wPitch += ((pistol ? 1.0 : 0.52) - wPitch) * k;
      wYaw -= (pistol ? 0.12 : 1.04) * k;
      wRoll += (pistol ? 0 : 0.22) * k;
    }
    if (s.sprinting) {
      wPitch += 0.65;
      wYaw -= 0.55;
      anchor.addInPlace(up.scale(-0.08));
    }
    if (s.reloading) {
      const k = Math.sin(Math.min(1, s.reloadT) * Math.PI);
      wRoll = 0.5 * k;
      wPitch -= 0.25 * k;
    }
    if (s.swapT > 0) {
      wPitch += s.swapT * 1.2;
      anchor.addInPlace(up.scale(-0.25 * s.swapT));
    }
    if (this.strikeT > 0) {
      // rifle-butt thrust: wind back, then drive the weapon forward and up
      const ph = 1 - this.strikeT;
      const k = ph < 0.25 ? -0.4 * Math.sin((ph / 0.25) * Math.PI * 0.5) : Math.sin(((ph - 0.25) / 0.75) * Math.PI);
      anchor.addInPlace(fwd.scale(0.3 * k)).addInPlace(up.scale(0.08 * Math.max(0, k)));
      wPitch -= 0.45 * Math.max(0, k);
      wRoll += 0.5 * Math.max(0, k);
      if (B.spine_03 !== undefined) this.rotateWorld(B.spine_03, Quaternion.RotationAxis(this.toArmDir(up), -0.3 * k));
    }
    // item in the right hand: the left keeps the weapon low across the body
    const hk = this.holdK * this.holdK * (3 - 2 * this.holdK);
    if (hk > 0) {
      wPitch += 0.75 * hk;
      wYaw -= 0.85 * hk;
      wRoll += 0.25 * hk;
      anchor.addInPlace(up.scale(-0.12 * hk)).addInPlace(right.scale(-0.06 * hk));
    }
    anchor.addInPlace(fwd.scale(-0.05 * s.fireKick));
    const wq = Quaternion.RotationYawPitchRoll(wYaw, wPitch - 0.08 * s.fireKick, wRoll);
    this.weaponRoot.rotationQuaternion = wq;
    const gR = t.points.grip_R ?? Vector3.Zero();
    const rot = new Matrix();
    wq.toRotationMatrix(rot);
    this.weaponRoot.position.copyFrom(anchor.subtract(Vector3.TransformCoordinates(gR, rot)));
    this.weaponRoot.computeWorldMatrix(true);
    if (this.magNode) {
      const k = s.reloading ? Math.sin(Math.min(1, s.reloadT * 1.4) * Math.PI) : 0;
      this.magNode.position.set(0, -0.25 * k, -0.05 * k);
    }
    const wm = this.weaponRoot.getWorldMatrix();
    const gripR = Vector3.TransformCoordinates(gR, wm);
    let gripL = Vector3.TransformCoordinates(t.points.grip_L ?? gR.add(new Vector3(0, 0, 0.25)), wm);
    if (s.reloading && t.points.mag) {
      const k = Math.sin(Math.min(1, s.reloadT * 1.4) * Math.PI);
      gripL = Vector3.Lerp(gripL, Vector3.TransformCoordinates(t.points.mag.add(new Vector3(0, -0.25 * k, 0)), wm), k);
    }
    // weapon frame in armature space, then both arms onto the grips
    const wFrame = frame(this.toArmDir(Vector3.TransformNormal(Vector3.Forward(), rot)), this.toArmDir(Vector3.TransformNormal(Vector3.Up(), rot)), new Quaternion());
    const upA = this.toArmDir(up);
    const rightA = this.toArmDir(right);
    if (hk > 0.02 && this.lastHold) {
      const at = this.holdHand(this.lastHold, shR, fwd, up, right, head);
      const hand = Vector3.Lerp(gripR, at.p, hk);
      const hf = frame(this.toArmDir(at.f), this.toArmDir(at.u), new Quaternion());
      const turn = Quaternion.Slerp(wFrame, hf, hk).multiply(f.handCal.R);
      this.solveArm('r', this.toArm(hand).subtractInPlace(f.grasp.R.applyRotationQuaternion(turn).scaleInPlace(1 - hk)), upA, rightA, turn);
      // the bone ends at the wrist; the palm is a hand's length further on
      const wrist = this.boneWorld('hand_r');
      const palm = wrist.add(wrist.subtract(this.boneWorld('lowerarm_r')).normalize().scaleInPlace(0.085));
      this.showHeld(this.lastHold, palm, at.f, at.u, hk);
    } else {
      this.showHeld(null);
      const turn = wFrame.multiply(f.handCal.R);
      this.solveArm('r', this.toArm(gripR).subtractInPlace(f.grasp.R.applyRotationQuaternion(turn)), upA, rightA, turn);
    }
    // support hand: handguard on the palm, knuckles forward and to the right, fingers wrapping over
    const wfA = this.toArmDir(Vector3.TransformNormal(Vector3.Forward(), rot));
    const wuA = this.toArmDir(Vector3.TransformNormal(Vector3.Up(), rot));
    const wrA = this.toArmDir(Vector3.TransformNormal(Vector3.Right(), rot));
    const knuckles = wfA.scale(0.72).add(wrA.scale(0.62)).add(wuA.scale(0.1));
    const palm = wuA.scale(0.9).add(wrA.scale(0.35));
    const turnL = frame(knuckles, palm, new Quaternion()).multiply(f.supportFrame);
    this.solveArm('l', this.toArm(gripL).subtractInPlace(f.grasp.L.applyRotationQuaternion(turnL)), upA, rightA, turnL);
    for (const [i, q] of f.fingers) this.L[i]!.copyFrom(q);
    this.fk(Math.min(B.hand_l ?? 0, B.hand_r ?? 0));
  }

  /** Where the right hand is with an item, and how the item points. */
  private holdHand(h: HoldState, sh: Vector3, fwd: Vector3, up: Vector3, right: Vector3, head: Vector3): { p: Vector3; f: Vector3; u: Vector3 } {
    const sm = (a: number, b: number, x: number) => {
      const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    const pt = (r: number, u: number, f: number) => sh.add(right.scale(r)).addInPlace(up.scale(u)).addInPlace(fwd.scale(f));
    if (h.phase === 'ready') {
      // pin at the chest, then the arm goes back over the shoulder
      const b = sm(0.14, 0.4, h.t);
      return { p: Vector3.Lerp(pt(-0.14, -0.14, 0.3), pt(0.2, 0.2, -0.2), b), f: Vector3.Lerp(fwd, up.add(fwd.scale(0.4)), b).normalize(), u: Vector3.Lerp(up, fwd.scale(-1), b * 0.8).normalize() };
    }
    if (h.phase === 'throw') {
      const k = sm(0, 0.45, h.t), d = sm(0.45, 1, h.t);
      const p = Vector3.Lerp(pt(0.2, 0.2, -0.2), pt(0.02, 0.26, 0.5), k);
      p.addInPlace(up.scale(Math.sin(k * Math.PI) * 0.12));
      return { p: Vector3.Lerp(p, pt(-0.14, -0.35, 0.3), d), f: Vector3.Lerp(up, fwd, k).normalize(), u: Vector3.Lerp(fwd.scale(-1), up, k).normalize() };
    }
    if (h.item === 'drink' || h.item === 'pills') {
      const k = sm(0.2, 0.42, h.t) * (1 - sm(0.86, 1, h.t));
      const mouth = head.add(fwd.scale(0.17)).addInPlace(up.scale(0.02)).addInPlace(right.scale(0.03));
      return { p: Vector3.Lerp(pt(-0.1, -0.24, 0.32), mouth, k), f: fwd, u: Vector3.Lerp(up, fwd.scale(-1), k * 0.6).normalize() };
    }
    const w = Math.sin(h.t * 40) * 0.03;
    return { p: pt(-0.16 + w, -0.26 + Math.cos(h.t * 40) * 0.02, 0.28), f: fwd, u: up };
  }

  private showHeld(h: HoldState | null, p?: Vector3, f?: Vector3, u?: Vector3, k = 1): void {
    const gone = !h || (h.phase === 'throw' && h.t > 0.3) || k < 0.35;
    if (gone || !h || !p || !f || !u) {
      if (this.held.length) this.heldNode.setEnabled(false);
      return;
    }
    if (this.heldItem !== h.item) {
      for (const m of this.held) m.dispose();
      this.heldItem = h.item;
      this.held = (this.tpl.props.get(GEAR_MODEL[h.item]) ?? []).map((b) => {
        const c = b.mesh.clone('held', this.heldNode, true) as Mesh;
        c.position.setAll(0);
        c.isPickable = false;
        c.doNotSyncBoundingInfo = false;
        return c;
      });
    }
    this.heldNode.setEnabled(true);
    for (const m of this.held) m.setEnabled(true);
    // the item stands up out of the fist; big items are carried by the handle, so they hang from it
    const big = h.item === 'medkit' || h.item === 'firstaid' || h.item === 'plate';
    this.heldNode.position.copyFrom(p.add(u.scale(big ? -0.12 : 0.01)).add(f.scale(0.02)));
    const x = Vector3.Cross(u, f).normalize();
    this.heldNode.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(x, Vector3.Cross(f, x).normalize(), f);
  }

  /** Two-bone IK (armature space): upper arm and forearm reach `target`, the hand takes `handRot`. */
  private solveArm(side: 'l' | 'r', target: Vector3, up: Vector3, right: Vector3, handRot: Quaternion): void {
    const B = this.factory.bone;
    const iu = B[`upperarm_${side}`]!, il = B[`lowerarm_${side}`]!, ih = B[`hand_${side}`]!;
    const { a, b } = this.factory.armLen;
    // shoulder reach: the clavicle swings toward targets beyond the arm's length
    const ic = this.factory.src.parent[iu]!;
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
    // elbows point down and out to their own side (`right` is the character's right)
    const pole = up.scale(-1).add(right.scale(side === 'r' ? 0.7 : -0.7));
    const perp = pole.subtract(dirT.scale(Vector3.Dot(pole, dirT))).normalize();
    const E = S.add(dirT.scale(a * cosA)).add(perp.scale(a * sinA));
    const T = S.add(dirT.scale(d));
    this.rotateWorld(iu, fromTo(this.WP[il]!.subtract(this.WP[iu]!), E.subtract(S), new Quaternion()));
    this.rotateWorld(il, fromTo(this.WP[ih]!.subtract(this.WP[il]!), T.subtract(this.WP[il]!), new Quaternion()));
    this.setWorldRot(ih, handRot);
  }

  // ------------------------------------------------------------ ragdoll

  /** Converts the character into a Havok ragdoll. impulse in world units. */
  startRagdoll(impulse: Vector3, hitJoint: JointName, vel: Vector3): void {
    if (this.ragdoll || !this.scene.getPhysicsEngine()) return;
    this.heldNode.setEnabled(false);
    this.holdK = 0;
    const B = this.factory.bone;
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
    const pel = this.factory.bone.pelvis!;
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
        const pr = this.factory.src.parent[pel]!;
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
    const src = this.factory.src;
    for (let i = 0; i < this.n; i++) {
      this.L[i]!.copyFrom(src.restRot[i]!);
      this.P[i]!.copyFrom(src.restPos[i]!);
    }
    this.fk();
    this.deathT = 0;
    this.deathW = 0;
    this.landKick = 0;
    this.yawInit = false;
    this.showWeapon();
  }

  land(speed: number): void {
    this.landKick = Math.min(1, speed / 12);
  }

  /** The studio lights of the menu pass it by. */
  unlit(): this {
    for (const m of [this.body, this.kit]) if (m) this.factory.live.delete(m);
    return this;
  }

  dispose(): void {
    this.reset();
    for (const m of [this.body, this.kit]) {
      if (!m) continue;
      this.factory.live.delete(m);
      m.dispose();
    }
    for (const p of this.weaponParts) p.dispose();
    for (const m of this.held) m.dispose();
    this.heldNode.dispose();
    this.magNode?.dispose();
    this.weaponRoot.dispose();
    this.skinMat.dispose();
    this.kitMat.dispose();
    this.skeleton.dispose();
    this.root.dispose();
  }
}
