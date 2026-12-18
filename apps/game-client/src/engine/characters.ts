import {
  BallAndSocketConstraint,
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
  VertexBuffer,
  type InstancedMesh,
  type Scene,
} from '@babylonjs/core';
import { FACTIONS, hashString, rng, type FactionDef } from '@frontline/game-core';
import { HIDDEN_Y, type Templates, type WeaponTemplate } from './assets';

export const JOINTS = ['j_hips', 'j_spine', 'j_chest', 'j_neck', 'j_head', 'j_shoulder_L', 'j_elbow_L', 'j_hand_L', 'j_shoulder_R', 'j_elbow_R', 'j_hand_R', 'j_thigh_L', 'j_knee_L', 'j_foot_L', 'j_thigh_R', 'j_knee_R', 'j_foot_R'] as const;
export type JointName = (typeof JOINTS)[number];

const LOOKS_PER_FACTION = 3;
const HAIR = ['#2a1d14', '#4a3222', '#141210', '#7a5a3a', '#3b2a20'];

export interface LookTemplate {
  key: string;
  meshes: Partial<Record<JointName, Mesh>>;
}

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
  if (top === 'polo') {
    s.add('sleeve_short');
    s.add('sleeve_short_cuff');
  } else s.add('sleeve_long');
  if (r() < 0.6) s.add('kneepad');
  if (r() < 0.35) s.add('elbowpad');
  if (f.kind === 'police' || f.kind === 'federal' || f.kind === 'private') s.add('holster');
  return s;
}

const PAL_W = 16;
const PAL_H = 64;
const PAL_SLOTS = ['skin', 'cloth', 'pants', 'vest', 'helmet', 'glove', 'boot', 'accent', 'reflect', 'visor', 'hair', 'detail', 'eye', 'pouch'] as const;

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
    eye: '#0b0b0b',
    pouch: shade(f.colors.vest, 0.85),
  };
}

function shade(hex: string, k: number): string {
  const c = Color3.FromHexString(hex).scale(k);
  return c.toHexString();
}

/** Builds (and caches) one merged, vertex-coloured mesh per joint for a faction look. */
export class CharacterFactory {
  private cache = new Map<string, LookTemplate>();
  readonly material: PBRMaterial;
  readonly jointParents: Record<string, string | null>;
  readonly restLocal: Record<string, Vector3> = {};
  /** Colour palette: one row per faction look, one column per material slot.
   *  (Vertex colours can't be used: the instanced 'color' buffer carries the light tint.) */
  private palette: RawTexture;
  private paletteData = new Uint8Array(PAL_W * PAL_H * 4);
  private rows = 0;

  constructor(private scene: Scene, private tpl: Templates) {
    const m = new PBRMaterial('charMat', scene);
    m.albedoColor = Color3.White();
    this.palette = new RawTexture(this.paletteData, PAL_W, PAL_H, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    this.palette.wrapU = Texture.CLAMP_ADDRESSMODE;
    this.palette.wrapV = Texture.CLAMP_ADDRESSMODE;
    m.albedoTexture = this.palette;
    m.metallic = 0;
    m.roughness = 0.78;
    m.usePhysicalLightFalloff = false;
    m.maxSimultaneousLights = 4;
    m.environmentIntensity = 0.6;
    this.material = m;
    const op = tpl.operator;
    this.jointParents = op.parents;
    for (const j of Object.keys(op.rest)) {
      const p = op.parents[j];
      this.restLocal[j] = p ? op.rest[j]!.subtract(op.rest[p]!) : op.rest[j]!.clone();
    }
  }

  /** All merged source meshes created so far (for lights that should only touch characters). */
  sourceMeshes(): Mesh[] {
    const out: Mesh[] = [];
    for (const lt of this.cache.values()) for (const m of Object.values(lt.meshes)) if (m) out.push(m);
    return out;
  }

  get(factionId: string, lookRaw: number): LookTemplate {
    const look = ((lookRaw % LOOKS_PER_FACTION) + LOOKS_PER_FACTION) % LOOKS_PER_FACTION;
    const key = `${factionId}:${look}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const f = FACTIONS[factionId] ?? FACTIONS.pmpd!;
    const variants = lookVariants(f, look);
    const colors = slotColors(f, look);
    const row = this.rows++ % PAL_H;
    PAL_SLOTS.forEach((slot, i) => {
      const c = Color3.FromHexString(colors[slot] ?? '#808080');
      const o = (row * PAL_W + i) * 4;
      this.paletteData[o] = Math.round(c.r * 255);
      this.paletteData[o + 1] = Math.round(c.g * 255);
      this.paletteData[o + 2] = Math.round(c.b * 255);
      this.paletteData[o + 3] = 255;
    });
    this.palette.update(this.paletteData);
    const op = this.tpl.operator;
    const lt: LookTemplate = { key, meshes: {} };
    for (const j of JOINTS) {
      const parts = op.parts[j] ?? [];
      const sel: Mesh[] = [];
      for (const p of parts) {
        if (p.variant) {
          const base = p.variant.replace(/_[LR]$/, '');
          if (!variants.has(base)) continue;
        }
        const c = p.mesh.clone(`${key}_${j}_part`, null, true, false) as Mesh;
        c.makeGeometryUnique();
        c.position.set(0, 0, 0);
        c.bakeTransformIntoVertices(Matrix.Translation(-op.rest[j]!.x, -op.rest[j]!.y, -op.rest[j]!.z));
        const slot = Math.max(0, PAL_SLOTS.indexOf(p.mat as (typeof PAL_SLOTS)[number]));
        const n = c.getTotalVertices();
        const uv = new Float32Array(n * 2);
        const u = (slot + 0.5) / PAL_W, v = (row + 0.5) / PAL_H;
        for (let k = 0; k < n; k++) {
          uv[k * 2] = u;
          uv[k * 2 + 1] = v;
        }
        c.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
        if (c.isVerticesDataPresent(VertexBuffer.ColorKind)) c.removeVerticesData(VertexBuffer.ColorKind);
        sel.push(c);
      }
      if (!sel.length) continue;
      const merged = sel.length === 1 ? sel[0]! : Mesh.MergeMeshes(sel, true, true, undefined, false, false)!;
      merged.name = `${key}_${j}`;
      merged.material = this.material;
      merged.position.set(0, HIDDEN_Y, 0);
      merged.isPickable = false;
      merged.registerInstancedBuffer('color', 4);
      merged.instancedBuffers.color = new Color4(1, 1, 1, 1);
      merged.receiveShadows = true;
      lt.meshes[j] = merged;
    }
    this.cache.set(key, lt);
    return lt;
  }
}

// ---------------------------------------------------------------- rig

export interface RigState {
  pos: Vector3;
  yaw: number;
  pitch: number;
  vel: Vector3;
  onGround: boolean;
  stance: number; // 0 stand 1 crouch 2 slide
  sprinting: boolean;
  ads: number;
  reloading: boolean;
  reloadT: number; // 0..1
  alive: boolean;
  mantle: boolean;
  fireKick: number;
  swapT: number;
}

const tmpQ = new Quaternion();
const DOWN = new Vector3(0, -1, 0);

function quatFromTo(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
  const d = Vector3.Dot(from, to);
  if (d < -0.9999) {
    const axis = Math.abs(from.x) < 0.9 ? Vector3.Cross(from, Vector3.Right()) : Vector3.Cross(from, Vector3.Up());
    return Quaternion.RotationAxisToRef(axis.normalize(), Math.PI, out);
  }
  const c = Vector3.Cross(from, to);
  out.set(c.x, c.y, c.z, 1 + d);
  return out.normalize();
}

interface RagdollPart {
  joint: JointName;
  body: PhysicsBody;
}

export class CharacterRig {
  readonly root: TransformNode;
  readonly joints = {} as Record<JointName, TransformNode>;
  private instances: InstancedMesh[] = [];
  private weaponRoot: TransformNode;
  private weaponParts: InstancedMesh[] = [];
  private magNode: TransformNode | null = null;
  weapon: WeaponTemplate | null = null;
  private phase = 0;
  private landKick = 0;
  private bodyYaw = 0;
  private ragdoll: RagdollPart[] | null = null;
  private ragdollConstraints: BallAndSocketConstraint[] = [];
  private deathT = 0;
  readonly color = new Color4(1, 1, 1, 1);
  hitFlash = 0;
  visible = true;
  private lastTpl: LookTemplate | null = null;

  constructor(private scene: Scene, private factory: CharacterFactory, private tpl: Templates, readonly id: string) {
    this.root = new TransformNode('rig_' + id, scene);
    for (const j of JOINTS) {
      const n = new TransformNode(`${id}_${j}`, scene);
      n.rotationQuaternion = Quaternion.Identity();
      this.joints[j] = n;
    }
    for (const j of JOINTS) {
      const p = factory.jointParents[j];
      this.joints[j].parent = p ? this.joints[p as JointName] : this.root;
      this.joints[j].position.copyFrom(factory.restLocal[j] ?? Vector3.Zero());
    }
    this.weaponRoot = new TransformNode(`${id}_weapon`, scene);
    this.weaponRoot.rotationQuaternion = Quaternion.Identity();
  }

  setLook(factionId: string, look: number): void {
    const lt = this.factory.get(factionId, look);
    if (lt === this.lastTpl) return;
    this.lastTpl = lt;
    for (const i of this.instances) i.dispose();
    this.instances = [];
    for (const j of JOINTS) {
      const src = lt.meshes[j];
      if (!src) continue;
      const inst = src.createInstance(`${this.id}_${j}_i`);
      inst.parent = this.joints[j];
      inst.position.setAll(0);
      inst.instancedBuffers.color = this.color;
      inst.isPickable = false;
      this.instances.push(inst);
    }
  }

  setWeapon(id: string): void {
    if (this.weapon?.id === id) return;
    for (const p of this.weaponParts) p.dispose();
    this.magNode?.dispose();
    this.weaponParts = [];
    const t = this.tpl.weapons.get(id);
    this.weapon = t ?? null;
    if (!t) return;
    this.magNode = new TransformNode(`${this.id}_mag`, this.scene);
    this.magNode.parent = this.weaponRoot;
    for (const part of t.body) {
      if (!part.mesh.instancedBuffers?.color) {
        part.mesh.registerInstancedBuffer('color', 4);
        part.mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
      }
      const inst = part.mesh.createInstance(`${this.id}_w_${part.mat}`);
      inst.parent = this.weaponRoot;
      inst.position.setAll(0);
      inst.instancedBuffers.color = this.color;
      this.weaponParts.push(inst);
    }
    for (const part of [...t.mag, ...t.bolt]) {
      if (!part.mesh.instancedBuffers?.color) {
        part.mesh.registerInstancedBuffer('color', 4);
        part.mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
      }
      const inst = part.mesh.createInstance(`${this.id}_wm_${part.mat}`);
      inst.parent = t.mag.includes(part) ? this.magNode : this.weaponRoot;
      inst.position.setAll(0);
      inst.instancedBuffers.color = this.color;
      this.weaponParts.push(inst);
    }
  }

  setVisible(v: boolean): void {
    if (v === this.visible) return;
    this.visible = v;
    for (const i of this.instances) i.setEnabled(v);
    for (const i of this.weaponParts) i.setEnabled(v);
  }

  /** Light probe tint (from map lights) plus hit flash. */
  setTint(probe: Color3): void {
    const f = this.hitFlash;
    const k = (v: number) => Math.min(1.45, 0.5 + 0.55 * v);
    this.color.r = k(probe.r) + f * 1.6;
    this.color.g = k(probe.g) + f * 0.4;
    this.color.b = k(probe.b) + f * 0.3;
  }

  get headPos(): Vector3 {
    this.joints.j_head.computeWorldMatrix(true);
    return this.joints.j_head.getAbsolutePosition();
  }

  update(s: RigState, dt: number): void {
    if (this.ragdoll) {
      this.deathT += dt;
      return;
    }
    if (!s.alive) {
      this.deathT += dt;
      this.fallPose(dt);
      return;
    }
    this.deathT = 0;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    const J = this.joints;
    this.root.position.copyFrom(s.pos);
    // body yaw lags behind aim a little; upper body twists to compensate
    let dy = s.yaw - this.bodyYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const speed = Math.hypot(s.vel.x, s.vel.z);
    if (Math.abs(dy) > 0.6 || speed > 0.5) this.bodyYaw += dy * Math.min(1, dt * 10);
    this.root.rotation.y = this.bodyYaw;
    let twist = s.yaw - this.bodyYaw;
    while (twist > Math.PI) twist -= Math.PI * 2;
    while (twist < -Math.PI) twist += Math.PI * 2;

    // locomotion
    const fwdSpeed = s.vel.x * Math.sin(this.bodyYaw) + s.vel.z * Math.cos(this.bodyYaw);
    const sideSpeed = s.vel.x * Math.cos(this.bodyYaw) - s.vel.z * Math.sin(this.bodyYaw);
    const moving = s.onGround && speed > 0.4 && s.stance !== 2;
    const stride = s.sprinting ? 1.55 : 1.15;
    if (moving) this.phase += (speed / stride) * Math.PI * dt;
    const amp = moving ? Math.min(1, speed / 5) * (s.sprinting ? 0.85 : 0.55) : 0;
    const dir = fwdSpeed >= -0.3 ? 1 : -1;
    const sideLean = moving ? Math.max(-1, Math.min(1, sideSpeed / 5)) : 0;
    const sp = Math.sin(this.phase);
    const cp = Math.cos(this.phase);
    const crouch = s.stance === 1 ? 1 : 0;
    const slide = s.stance === 2 ? 1 : 0;
    const air = s.onGround ? 0 : 1;
    if (air === 0 && this.landKick > 0) this.landKick = Math.max(0, this.landKick - dt * 4);

    const hipsY = 0.98 - crouch * 0.36 - slide * 0.55 + (moving ? Math.abs(cp) * 0.035 * amp : 0) - this.landKick * 0.1;
    J.j_hips.position.y = hipsY;
    J.j_hips.position.x = 0;
    J.j_hips.position.z = slide ? -0.1 : 0;
    const hipLean = (s.sprinting ? 0.22 : 0.06 * amp) + crouch * 0.25 - slide * 0.5;
    J.j_hips.rotationQuaternion = Quaternion.RotationYawPitchRoll(twist * 0.15, hipLean, -sideLean * 0.08);
    // legs
    const legSwing = (a: number) => (moving ? a * amp * dir : 0);
    const setLeg = (side: 'L' | 'R', ph: number) => {
      const sw = Math.sin(ph);
      let thigh = -legSwing(sw) * 0.9 - crouch * 1.25 - slide * 1.35 - air * 0.5 - hipLean;
      let knee = (moving ? Math.max(0, -Math.cos(ph)) * 1.1 * amp + 0.1 * amp : 0) + crouch * 2.1 + slide * 0.35 + air * 0.9;
      if (slide && side === 'L') {
        thigh = -1.6;
        knee = 1.9;
      }
      const splay = side === 'L' ? -0.05 : 0.05;
      J[`j_thigh_${side}`].rotationQuaternion = Quaternion.RotationYawPitchRoll(0, thigh, splay + (side === 'L' ? 1 : -1) * crouch * 0.12);
      J[`j_knee_${side}`].rotationQuaternion = Quaternion.RotationYawPitchRoll(0, knee, 0);
      J[`j_foot_${side}`].rotationQuaternion = Quaternion.RotationYawPitchRoll(0, -(thigh + knee) * 0.6 - hipLean * 0.4, 0);
    };
    setLeg('L', this.phase);
    setLeg('R', this.phase + Math.PI);
    // spine / aim
    const pitch = s.pitch;
    const counter = -hipLean;
    J.j_spine.rotationQuaternion = Quaternion.RotationYawPitchRoll(twist * 0.3, counter * 0.5 + pitch * 0.25, sideLean * 0.05);
    J.j_chest.rotationQuaternion = Quaternion.RotationYawPitchRoll(twist * 0.35, counter * 0.5 + pitch * 0.35 + (s.sprinting ? 0.1 : 0) + (moving ? sp * 0.02 : 0), 0);
    J.j_neck.rotationQuaternion = Quaternion.RotationYawPitchRoll(twist * 0.15, pitch * 0.15, 0);
    J.j_head.rotationQuaternion = Quaternion.RotationYawPitchRoll(twist * 0.2, pitch * 0.25, 0);

    // weapon placement in world, then arm IK to the grips
    this.root.computeWorldMatrix(true);
    for (const j of ['j_hips', 'j_spine', 'j_chest', 'j_neck', 'j_head', 'j_shoulder_L', 'j_shoulder_R'] as const) J[j].computeWorldMatrix(true);
    const t = this.weapon;
    if (!t) return;
    const aimYaw = s.yaw;
    let wPitch = pitch;
    let wYaw = aimYaw;
    let wRoll = 0;
    const fwd = new Vector3(Math.sin(aimYaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(aimYaw) * Math.cos(pitch));
    const right = new Vector3(Math.cos(aimYaw), 0, -Math.sin(aimYaw));
    const up = Vector3.Cross(fwd, right).scale(-1);
    const head = J.j_head.getAbsolutePosition();
    const shR = J.j_shoulder_R.getAbsolutePosition();
    // anchor for grip_R: blend hip-fire / ADS (sight at the eye) / sprint (low ready)
    const hip = shR.add(fwd.scale(0.2)).add(up.scale(-0.1)).add(right.scale(-0.05));
    const adsA = head.add(fwd.scale(0.25)).add(up.scale(-0.13)).add(right.scale(0.0));
    const anchor = Vector3.Lerp(hip, adsA, s.ads);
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
    anchor.addInPlace(fwd.scale(-0.05 * s.fireKick));
    const wq = Quaternion.RotationYawPitchRoll(wYaw, wPitch - 0.08 * s.fireKick, wRoll);
    this.weaponRoot.rotationQuaternion = wq;
    const gR = t.points.grip_R ?? Vector3.Zero();
    const rot = new Matrix();
    wq.toRotationMatrix(rot);
    const gRw = Vector3.TransformCoordinates(gR, rot);
    this.weaponRoot.position.copyFrom(anchor.subtract(gRw));
    this.weaponRoot.computeWorldMatrix(true);
    // magazine out during reload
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
    this.solveArm('R', gripR, right, up, wq);
    this.solveArm('L', gripL, right, up, wq);
  }

  private solveArm(side: 'L' | 'R', target: Vector3, right: Vector3, up: Vector3, handRot: Quaternion): void {
    const J = this.joints;
    const sh = J[`j_shoulder_${side}`];
    const el = J[`j_elbow_${side}`];
    const hand = J[`j_hand_${side}`];
    const S = sh.getAbsolutePosition();
    const a = 0.28, b = 0.3;
    const toT = target.subtract(S);
    let d = toT.length();
    d = Math.min(Math.max(d, 0.05), (a + b) * 0.995);
    const dirT = toT.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const sideSign = side === 'R' ? 1 : -1;
    const poleDir = up.scale(-1).add(right.scale(0.6 * sideSign));
    const perp = poleDir.subtract(dirT.scale(Vector3.Dot(poleDir, dirT))).normalize();
    const E = S.add(dirT.scale(a * cosA)).add(perp.scale(a * sinA));
    // upper arm world rotation: local -Y -> (E - S)
    const parentQ = Quaternion.FromRotationMatrix((sh.parent as TransformNode).getWorldMatrix().getRotationMatrix());
    const upperW = quatFromTo(DOWN, E.subtract(S).normalize(), new Quaternion());
    sh.rotationQuaternion = Quaternion.Inverse(parentQ).multiply(upperW);
    sh.computeWorldMatrix(true);
    const foreW = quatFromTo(DOWN, target.subtract(E).normalize(), new Quaternion());
    el.rotationQuaternion = Quaternion.Inverse(upperW).multiply(foreW);
    el.computeWorldMatrix(true);
    // hand follows the weapon orientation (palm toward grip)
    hand.rotationQuaternion = Quaternion.Inverse(foreW).multiply(handRot).multiply(Quaternion.RotationYawPitchRoll(0, -Math.PI / 2, sideSign * 0.4));
    tmpQ.copyFrom(hand.rotationQuaternion);
  }

  /** Simple procedural fall when ragdolls are off. */
  private fallPose(dt: number): void {
    const k = Math.min(1, this.deathT / 0.55);
    const e = 1 - Math.pow(1 - k, 3);
    this.joints.j_hips.position.y = 0.98 - e * 0.82;
    this.joints.j_hips.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, -e * 1.45, e * 0.2);
    this.joints.j_knee_L.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, e * 0.6, 0);
    this.joints.j_knee_R.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, e * 0.9, 0);
    void dt;
  }

  /** Converts the rig into a Havok ragdoll. impulse in world units. */
  startRagdoll(impulse: Vector3, hitJoint: JointName, vel: Vector3): void {
    if (this.ragdoll || !this.scene.getPhysicsEngine()) return;
    const J = this.joints;
    this.root.computeWorldMatrix(true);
    for (const j of JOINTS) J[j].computeWorldMatrix(true);
    // segments with their shapes (local to joint)
    const segs: { j: JointName; shape: () => PhysicsShapeBox | PhysicsShapeSphere; mass: number; parent: JointName | null }[] = [
      { j: 'j_hips', shape: () => new PhysicsShapeBox(new Vector3(0, 0.05, 0), Quaternion.Identity(), new Vector3(0.32, 0.22, 0.22), this.scene), mass: 12, parent: null },
      { j: 'j_chest', shape: () => new PhysicsShapeBox(new Vector3(0, 0.08, 0), Quaternion.Identity(), new Vector3(0.38, 0.4, 0.26), this.scene), mass: 16, parent: 'j_hips' },
      { j: 'j_head', shape: () => new PhysicsShapeSphere(new Vector3(0, 0.1, 0), 0.12, this.scene), mass: 5, parent: 'j_chest' },
      { j: 'j_shoulder_L', shape: () => new PhysicsShapeBox(new Vector3(0, -0.14, 0), Quaternion.Identity(), new Vector3(0.1, 0.28, 0.1), this.scene), mass: 2.5, parent: 'j_chest' },
      { j: 'j_shoulder_R', shape: () => new PhysicsShapeBox(new Vector3(0, -0.14, 0), Quaternion.Identity(), new Vector3(0.1, 0.28, 0.1), this.scene), mass: 2.5, parent: 'j_chest' },
      { j: 'j_elbow_L', shape: () => new PhysicsShapeBox(new Vector3(0, -0.16, 0), Quaternion.Identity(), new Vector3(0.08, 0.32, 0.08), this.scene), mass: 1.8, parent: 'j_shoulder_L' },
      { j: 'j_elbow_R', shape: () => new PhysicsShapeBox(new Vector3(0, -0.16, 0), Quaternion.Identity(), new Vector3(0.08, 0.32, 0.08), this.scene), mass: 1.8, parent: 'j_shoulder_R' },
      { j: 'j_thigh_L', shape: () => new PhysicsShapeBox(new Vector3(0, -0.22, 0), Quaternion.Identity(), new Vector3(0.14, 0.44, 0.14), this.scene), mass: 7, parent: 'j_hips' },
      { j: 'j_thigh_R', shape: () => new PhysicsShapeBox(new Vector3(0, -0.22, 0), Quaternion.Identity(), new Vector3(0.14, 0.44, 0.14), this.scene), mass: 7, parent: 'j_hips' },
      { j: 'j_knee_L', shape: () => new PhysicsShapeBox(new Vector3(0, -0.24, 0.03), Quaternion.Identity(), new Vector3(0.11, 0.48, 0.14), this.scene), mass: 4, parent: 'j_thigh_L' },
      { j: 'j_knee_R', shape: () => new PhysicsShapeBox(new Vector3(0, -0.24, 0.03), Quaternion.Identity(), new Vector3(0.11, 0.48, 0.14), this.scene), mass: 4, parent: 'j_thigh_R' },
    ];
    // spine/neck become rigid parts of chest/hips: keep them parented; detach physics segments
    const world = new Map<JointName, { p: Vector3; q: Quaternion }>();
    for (const sgm of segs) {
      const n = J[sgm.j];
      const sc = new Vector3();
      const q = new Quaternion();
      const p = new Vector3();
      n.getWorldMatrix().decompose(sc, q, p);
      world.set(sgm.j, { p, q });
    }
    const parts: RagdollPart[] = [];
    const bodies = new Map<JointName, PhysicsBody>();
    for (const sgm of segs) {
      const n = J[sgm.j];
      const w = world.get(sgm.j)!;
      n.parent = null;
      n.position.copyFrom(w.p);
      n.rotationQuaternion = w.q.clone();
      n.computeWorldMatrix(true);
      const body = new PhysicsBody(n, PhysicsMotionType.DYNAMIC, false, this.scene);
      const shape = sgm.shape();
      shape.material = { friction: 0.8, restitution: 0.05 };
      body.shape = shape;
      body.setMassProperties({ mass: sgm.mass });
      body.setLinearDamping(0.1);
      body.setAngularDamping(0.6);
      body.setLinearVelocity(vel.clone());
      bodies.set(sgm.j, body);
      parts.push({ joint: sgm.j, body });
    }
    // dependent joints (spine, neck, hands, feet) stay attached to their segment
    J.j_spine.parent = J.j_hips;
    J.j_neck.parent = J.j_chest;
    for (const sgm of segs) {
      if (!sgm.parent) continue;
      const childW = world.get(sgm.j)!;
      const parentW = world.get(sgm.parent)!;
      const inv = Quaternion.Inverse(parentW.q);
      const pivotA = childW.p.subtract(parentW.p).applyRotationQuaternion(inv);
      const c = new BallAndSocketConstraint(pivotA, Vector3.Zero(), new Vector3(0, 1, 0), new Vector3(0, 1, 0), this.scene);
      bodies.get(sgm.parent)!.addConstraint(bodies.get(sgm.j)!, c);
      c.isCollisionsEnabled = false;
      this.ragdollConstraints.push(c);
    }
    const hb = bodies.get(hitJoint) ?? bodies.get('j_chest')!;
    hb.applyImpulse(impulse, hb.transformNode.getAbsolutePosition());
    this.ragdoll = parts;
    // weapon drops: just hide it (cosmetic)
    for (const p of this.weaponParts) p.setEnabled(false);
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

  /** Restore animated hierarchy (on respawn). */
  reset(): void {
    if (this.ragdoll) {
      for (const c of this.ragdollConstraints) c.dispose();
      this.ragdollConstraints = [];
      for (const p of this.ragdoll) {
        p.body.shape?.dispose();
        p.body.dispose();
      }
      this.ragdoll = null;
    }
    for (const j of JOINTS) {
      const p = this.factory.jointParents[j];
      const n = this.joints[j];
      n.parent = p ? this.joints[p as JointName] : this.root;
      n.position.copyFrom(this.factory.restLocal[j] ?? Vector3.Zero());
      n.rotationQuaternion = Quaternion.Identity();
    }
    for (const p of this.weaponParts) p.setEnabled(this.visible);
    this.deathT = 0;
    this.landKick = 0;
  }

  land(speed: number): void {
    this.landKick = Math.min(1, speed / 12);
  }

  dispose(): void {
    this.reset();
    for (const i of this.instances) i.dispose();
    for (const p of this.weaponParts) p.dispose();
    this.weaponRoot.dispose();
    for (const j of JOINTS) this.joints[j].dispose();
    this.root.dispose();
  }
}
