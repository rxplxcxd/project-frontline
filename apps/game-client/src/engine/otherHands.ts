import { isBlade, ARMS } from '@frontline/game-core';
import { tintCopies, type BakedPart, type ItemTemplate } from './assets';
import { Color4, Matrix, Quaternion, TransformNode, Vector3, type InstancedMesh, type Mesh, type Scene } from './babylon';
import type { Front } from './band';
import { frame } from './frames';
import { allMoves, type Wrap } from './gearMoves';
import { GearView, type HoldState, type Side, type Winding } from './gearView';
import { GLASS } from './handLamp';
import { FORE, HAND, HandPose, type Joints } from './hands/bones';
import type { Grips } from './hands/wear';
import { LimbView, SHOULDERS, type Grasp } from './limbs';
import type { Body } from './people';
import { SwapView } from './swap';

/**
 * The hands of others do what one sees one's own hands do: the same movements with the same things (gearMoves.ts), the same way from one weapon
 * to another (swap.ts), the same hold on edges and rungs (limbs.ts). All of that is told from the eyes of whoever does it, so a figure gets a
 * pair of eyes where its shoulders ask for them, and its arms go where the hands are.
 */

const SIDES = ['R', 'L'] as const;
/** As if it were seen in a picture this high (tangent of half its height): so far down hangs what is out of the way. */
const BELOW = 0.45;
/** Where the shoulders are, seen from the eyes. */
const MIDDLE = Vector3.Center(new Vector3(SHOULDERS.R.x, SHOULDERS.R.y, SHOULDERS.R.z), new Vector3(-SHOULDERS.L.x, SHOULDERS.L.y, SHOULDERS.L.z));
/** So many figures have something in their hands at once; whoever comes after them goes without being seen with it. */
const MOST = 8;
/** One holds one's own things up to the eyes, for the picture; a figure works before its chest and bows its head to it (rad), and gets there so fast (1/s). */
const DOWN = { use: 0.62, ready: 0.34, throw: 0 } as const, BOWS = 11;
/** The vest one sees in one's own picture hangs before one; a figure wears it, so far closer (m), and the plate goes behind its front from then on (s). */
const WORN = { near: 0.2, in: 0.42, from: 0.72, down: 0.42 };

// ---------------------------------------------------------------- the hand of a figure

/** How the hand of a figure is built, against one's own: what turns the one into the other. */
export interface HandBuild {
  hand: number;
  /** From the way fingers and back of the hand point to how the joint of the wrist is turned. */
  turn: Quaternion;
  /** The way they point as it is at rest: along the hand, and out of its back. */
  along: Vector3;
  back: Vector3;
  bends: { bone: number; of: number; axis: Vector3; rest: Quaternion }[];
  thumb: { bone: number; axis: Vector3; rest: Quaternion; of: number }[];
}

export function handBuild(b: Pick<Body, 'bone' | 'still' | 'restRot'>, side: Side): HandBuild {
  const k = side === 'R' ? 'r' : 'l', { bone, still, restRot } = b, hand = bone[`hand_${k}`]!, at = (n: string): Vector3 => still.WP[bone[`${n}_${k}`]!]!;
  const along = at('middle_01').subtract(still.WP[hand]!).normalize(), across = at('pinky_01').subtract(at('index_01')).scaleInPlace(side === 'R' ? 1 : -1);
  // (a model has its left where the world has its right, so that its cross products point the other way)
  const back = Vector3.Cross(across, along).normalize(), axis = Vector3.Cross(back, along).normalize(), turn = Quaternion.Inverse(frame(along, back, new Quaternion())).multiply(still.W[hand]!);
  const own = (i: number, a: Vector3): Vector3 => a.applyRotationQuaternion(Quaternion.Inverse(still.W[i]!));
  const bends: HandBuild['bends'] = [], thumb: HandBuild['thumb'] = [];
  (['index', 'middle', 'ring', 'pinky'] as const).forEach((f, n) => {
    for (let j = 1; j <= 3; j++) {
      const i = bone[`${f}_0${j}_${k}`];
      if (i !== undefined) bends.push({ bone: i, of: n * 4 + j, axis: own(i, axis), rest: restRot[i]! });
    }
  });
  // a thumb closes across the palm
  const to = at('index_01').subtract(at('thumb_01')).normalize();
  for (let j = 2; j <= 3; j++) {
    const i = bone[`thumb_0${j}_${k}`];
    if (i === undefined) continue;
    const way = still.WP[i]!.subtract(at('thumb_01')).normalize();
    thumb.push({ bone: i, axis: own(i, Vector3.Cross(way, to.subtract(back.scale(0.6))).normalize()), rest: restRot[i]!, of: 17 + j });
  }
  return { hand, turn, along, back, bends, thumb };
}

// ---------------------------------------------------------------- what is in them

/** A bandage round the sleeve of a figure: the roll it comes from, wider and without its end. */
class Cuff implements Winding {
  readonly front: Front = { p: new Vector3(0, -0.1, 0.4), n: new Vector3(0, 1, 0), a: new Vector3(0, 0, 1), way: 0, turns: 0 };
  /** 0..1: how much of it is on. */
  on = 0;
  private static readonly THICK = 0.05;
  static readonly FROM = 0.07;
  static readonly WIDE = 0.1;

  lay(_which: Wrap, u: number): void {
    this.on = u;
    this.front.way = u * 5 * 2 * Math.PI * Cuff.THICK;
  }
  topOf(): { high: number; round: number; way: number } {
    return { high: Cuff.THICK, round: 0.3, way: this.front.way };
  }
  end(_which: Wrap, done: boolean): void {
    if (!done) this.on = 0;
  }
  follow(at: Vector3, by: Quaternion): void {
    const { p, n, a } = this.front, w = this.on * 5 * 2 * Math.PI;
    a.set(0, 0, 1).rotateByQuaternionToRef(by, a);
    n.set(Math.sin(w), Math.cos(w), 0).rotateByQuaternionToRef(by, n);
    p.copyFrom(n).scaleInPlace(Cuff.THICK).addInPlace(at).subtractInPlace(a.scale(Cuff.FROM + Cuff.WIDE * (1 - this.on)));
  }
}

interface Kit {
  root: TransformNode;
  gear: GearView;
  parts: InstancedMesh[];
}

/** Everything figures take into their hands, lent to those who need it. */
export class HandPool {
  /** How hands hold things: there once the player's own hands are. */
  grips: Grips | null = null;
  private readonly free: Kit[] = [];
  private made = 0;

  constructor(private readonly scene: Scene, private readonly items: ReadonlyMap<string, ItemTemplate>) {}

  /** The meshes all copies are made of. */
  get sources(): Mesh[] {
    const all = new Set<Mesh>();
    for (const m of allMoves()) for (const w of Object.values(m.things)) if (w.of !== 'vest') for (const [part, meshes] of this.items.get(w.of)?.parts ?? []) if (!w.part || part === w.part) for (const p of meshes) all.add(p.mesh);
    return [...all].map(tintCopies);
  }

  take(): Kit | null {
    return this.free.pop() ?? (this.made < MOST ? this.make() : null);
  }
  give(k: Kit): void {
    k.gear.clear();
    k.root.setEnabled(false);
    this.free.push(k);
  }
  /** Before the match, and not in the middle of it. */
  ready(n: number): void {
    while (this.free.length < n && this.made < MOST) this.free.push(this.make());
  }

  private make(): Kit {
    const root = new TransformNode(`in_hand_${this.made++}`, this.scene), parts: InstancedMesh[] = [];
    root.rotationQuaternion = Quaternion.Identity();
    root.setEnabled(false);
    const gear = new GearView(this.scene, root, this.items, (p, parent) => {
      const i = this.copy(p, parent);
      parts.push(i);
      return i as unknown as Mesh;
    }, false);
    return { root, gear, parts };
  }

  copy(p: BakedPart, parent: TransformNode | null): InstancedMesh {
    const i = tintCopies(p.mesh).createInstance('in_hand');
    i.parent = parent;
    i.isPickable = false;
    i.position.setAll(0);
    return i;
  }

  /** A lamp for a left hand. */
  lamp(): { root: TransformNode; parts: InstancedMesh[] } {
    const root = new TransformNode('hand_lamp', this.scene), it = this.items.get('torch'), parts: InstancedMesh[] = [];
    root.rotationQuaternion = Quaternion.Identity();
    root.setEnabled(false);
    for (const [part, meshes] of it?.parts ?? []) for (const p of meshes) {
      const i = this.copy(p, root);
      i.position.copyFrom(it!.points[part] ?? Vector3.ZeroReadOnly);
      parts.push(i);
    }
    return { root, parts };
  }

  /** The cloth of a bandage that is on. */
  cloth(): InstancedMesh | null {
    const p = [...(this.items.get('bandage')?.parts.values() ?? [])][0]?.[0];
    return p ? this.copy(p, null) : null;
  }
}

/** What the hands of one figure do. */
export class OtherHands {
  readonly swap = new SwapView();
  readonly limbs = new LimbView();
  private kit: Kit | null = null;
  private readonly cuff = new Cuff();
  /** How far down it looks at what it does (rad). */
  private down = 0;
  private near = 0;
  private cloth: InstancedMesh | null = null;
  /** The eyes these hands are told from: where, how they are turned, and from the world to them. */
  readonly at = new Vector3();
  readonly turn = Quaternion.Identity();
  readonly view = new Matrix();
  private readonly world = new Matrix();
  /** What all of it changes about the place of the weapon: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  /** Where the hands are, first on the weapon and then where they go; the left one as a right one in a mirror. */
  readonly pose: Record<Side, HandPose> = { R: new HandPose(), L: new HandPose() };
  private readonly held: Record<Side, Vector3> = { R: new Vector3(), L: new Vector3() };
  /** 0..1: how far a hand has left the weapon. */
  readonly off: Record<Side, number> = { R: 0, L: 0 };
  private readonly joints = { P: Array.from({ length: HAND + 1 }, () => new Vector3()), Q: Array.from({ length: HAND + 1 }, () => Quaternion.Identity()), L: [], turn: 0, grown: 1 } as unknown as Joints;

  /** The lamp in the left hand, wanted and there (0..1). */
  private lamp: { root: TransformNode; parts: InstancedMesh[] } | null = null;
  private lampOn = 0;

  constructor(private readonly pool: HandPool) {}

  /** 0..1: how much of the figure's mind is on its hands. */
  get busy(): number {
    return Math.max(this.kit?.gear.off ?? 0, this.swap.off * 0.5);
  }
  /** How far a hand hangs free: the figure's own arms move then (0..1). */
  idle(side: Side): number {
    return (side === 'L' && this.single && !this.swap.waiting ? 1 : this.loose) * (this.kit ? 1 - this.kit.gear.off : 1) * (this.limbs.off > 0 || this.limbs.on('L') > 0 ? 0 : 1) * (side === 'L' ? 1 - this.lampOn : 1);
  }
  private loose = 0;
  /** What it has is held in the right hand alone. */
  single = false;
  get works(): boolean {
    return !!this.kit || (this.swap.busy && !this.swap.gone) || this.limbs.off > 0 || this.limbs.on('L') > 0 || this.lampOn > 0;
  }

  /** `left`: how long until the weapon may be fired (s). */
  step(hold: HoldState | null, grasp: Grasp | null, left: number, dt: number, tint: Color4, lamp = false): void {
    this.lampOn = Math.max(0, Math.min(1, this.lampOn + (lamp ? dt : -dt) / 0.3));
    if (this.lampOn > 0 && !this.lamp) this.lamp = this.pool.lamp();
    if (hold && !this.kit && this.pool.grips) {
      this.kit = this.pool.take();
      if (this.kit) {
        this.kit.root.setEnabled(true);
        this.kit.gear.wear(this.cuff);
        for (const p of this.kit.parts) p.instancedBuffers.color = tint;
      }
    }
    this.kit?.gear.step(hold, dt, BELOW);
    if (this.kit && !hold && !this.kit.gear.busy) this.drop();
    this.down += ((this.kit && hold ? (hold.item === 'plate' ? WORN.down : DOWN[hold.phase]) : 0) - this.down) * (1 - Math.exp(-BOWS * dt));
    this.near += ((this.kit && hold?.item === 'plate' ? (hold.t > WORN.from ? WORN.in : WORN.near) : 0) - this.near) * (1 - Math.exp(-BOWS * dt));
    this.limbs.step(grasp, BELOW);
    this.swap.step(left, BELOW, dt);
    this.loose = Math.max(0, Math.min(1, this.loose + (this.swap.gone ? dt : -dt) / 0.25));
    for (let i = 0; i < 6; i++) this.gun[i] = this.limbs.gun[i]! + this.swap.gun[i]! + (this.kit?.gear.gun[i] ?? 0);
  }

  private drop(): void {
    if (this.kit) this.pool.give(this.kit);
    this.kit = null;
  }

  /** The figure looks this way with its shoulders there (world). */
  see(shoulders: Vector3, yaw: number, pitch: number): void {
    Quaternion.RotationYawPitchRollToRef(yaw, pitch + this.down, 0, this.turn);
    MIDDLE.rotateByQuaternionToRef(this.turn, this.at);
    shoulders.subtractToRef(this.at, this.at);
    this.at.x -= Math.sin(yaw) * this.near;
    this.at.z -= Math.cos(yaw) * this.near;
    Matrix.ComposeToRef(Vector3.OneReadOnly, this.turn, this.at, this.world);
    this.world.invertToRef(this.view);
    if (this.kit) {
      this.kit.root.position.copyFrom(this.at);
      this.kit.root.rotationQuaternion!.copyFrom(this.turn);
      this.kit.root.computeWorldMatrix(true);
    }
  }

  /** From the eyes to the world. */
  out(x: number, y: number, z: number): Vector3 {
    return Vector3.TransformCoordinates(new Vector3(x, y, z), this.world);
  }

  /** Where a hand is on the weapon: the wrist, and which way fingers and back of the hand point (world). */
  hold(side: Side, weapon: string, wrist: Vector3, along: Vector3, back: Vector3): void {
    const h = this.pose[side], g = this.pool.grips?.[weapon]?.[side], z = Vector3.TransformNormal(along, this.view), y = Vector3.TransformNormal(back, this.view), m = side === 'L' ? -1 : 1;
    Vector3.TransformCoordinatesToRef(wrist, this.view, h.p);
    h.p.x *= m;
    z.x *= m;
    y.x *= m;
    h.q.copyFrom(frame(z, y, new Quaternion()));
    if (g) h.a.set(g.a);
    h.f.copyFrom(h.p).addInPlaceFromFloats(-SHOULDERS[side].x - 0.05, 0.24 - SHOULDERS[side].y, -SHOULDERS[side].z - 0.02).normalize();
    this.held[side].copyFrom(h.p);
    this.off[side] = 0;
  }

  /** Lets them go to whatever they do. `put` moves an arm there and says which way its forearm points then, as seen by these eyes. */
  place(put: (side: Side, pose: HandPose, follow: number) => Vector3): void {
    const grips = this.pool.grips, { pose } = this;
    if (grips) {
      this.carry(grips);
      if (this.swap.busy) for (const s of SIDES) this.swap.apply(s, pose[s], grips);
      if (this.limbs.off > 0 || this.limbs.on('L') > 0) for (const s of SIDES) this.limbs.apply(s, pose[s], grips, this.view, this.hanging);
      if (this.kit?.gear.busy) {
        this.kit.gear.place(pose, grips, NOTHING, NO_TURN, (side, p, follow) => {
          const { P, Q } = this.joints, f = put(side, this.gone(side, p), follow);
          P[HAND]!.copyFrom(p.p);
          Quaternion.FromLookDirectionLHToRef(side === 'L' ? new Vector3(-f.x, f.y, f.z) : f, Vector3.UpReadOnly, Q[FORE]!);
          return this.joints;
        });
        return;
      }
    }
    for (const s of SIDES) put(s, this.gone(s, pose[s]), 0.5);
  }

  /** The left hand with the lamp, before the shoulder. */
  private carry(grips: Grips): void {
    const n = this.lamp?.root, g = grips.torch?.left, k = this.lampOn * this.lampOn * (3 - 2 * this.lampOn), busy = !!this.kit?.gear.shown('torch');
    if (!n) return;
    n.setEnabled(this.lampOn > 0.4 && !busy);
    if (!g || k <= 0) return;
    LAMP.set(-0.2, -0.13 - 0.3 * (1 - k), 0.4);
    Quaternion.RotationYawPitchRollToRef(0.02, Math.PI / 2, 0, LAMP_Q);
    this.lampPose.within(g, new Vector3(-LAMP.x, LAMP.y, LAMP.z), new Quaternion(LAMP_Q.x, -LAMP_Q.y, -LAMP_Q.z, LAMP_Q.w));
    this.pose.L.mix(this.pose.L, this.lampPose, k);
    n.position.copyFrom(this.out(LAMP.x, LAMP.y, LAMP.z));
    this.turn.multiplyToRef(LAMP_Q, n.rotationQuaternion!);
  }
  private readonly lampPose = new HandPose();

  /** Where the light of it begins and goes (world); at the belt, towards the floor, while it hangs there. */
  torchLight(): { at: Vector3; dir: Vector3 } | null {
    const held = this.kit?.gear.shown('torch');
    if (held) {
      const m = held.computeWorldMatrix(true);
      return { at: Vector3.TransformCoordinates(new Vector3(0, GLASS, 0), m), dir: Vector3.TransformNormal(Vector3.UpReadOnly, m).normalize() };
    }
    const flat = Vector3.TransformNormal(Vector3.Forward(), this.world).normalize(), k = this.lampOn;
    if (k < 1) Vector3.LerpToRef(new Vector3(flat.x * 0.5, -0.85, flat.z * 0.5), flat, k, flat).normalize();
    return { at: k > 0.5 ? this.out(-0.2, -0.13, 0.4 + GLASS) : this.at.add(new Vector3(flat.x * 0.2, -0.65, flat.z * 0.2)), dir: flat };
  }

  /** Notes how far a hand is from where it holds the weapon. */
  private gone(side: Side, p: HandPose): HandPose {
    this.off[side] = Math.min(1, Vector3.Distance(p.p, this.held[side]) / 0.05);
    return p;
  }

  private readonly hanging = (side: Side, wrist: Vector3, out: Vector3): Vector3 => out.copyFrom(wrist).addInPlaceFromFloats(-SHOULDERS[side].x - 0.07, 0.2 - SHOULDERS[side].y, -SHOULDERS[side].z - 0.12).normalize();

  /** The bandage stays on the arm: from the wrist towards the elbow (world). */
  wrap(wrist: Vector3, elbow: Vector3, tint: Color4): void {
    if (this.cuff.on <= 0) return void this.cloth?.setEnabled(false);
    if (!this.cloth) this.cloth = this.pool.cloth();
    const c = this.cloth;
    if (!c) return;
    c.instancedBuffers.color = tint;
    c.setEnabled(true);
    const along = elbow.subtract(wrist).normalize(), long = Cuff.WIDE * this.cuff.on;
    c.position.copyFrom(wrist).addInPlace(along.scale(Cuff.FROM + Cuff.WIDE - long / 2));
    // (a roll stands on its end)
    c.rotationQuaternion = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, along, c.rotationQuaternion ?? new Quaternion());
    c.scaling.set(2.15, Math.max(0.05, long / 0.075), 2.15);
  }

  /** Nothing in them, and both on the weapon. */
  clear(): void {
    this.drop();
    this.swap.clear();
    this.limbs.step(null, BELOW);
    this.cuff.on = 0;
    this.down = this.near = 0;
    this.lampOn = 0;
    this.lamp?.root.setEnabled(false);
    this.cloth?.setEnabled(false);
    this.gun.fill(0);
  }
  hide(): void {
    this.kit?.root.setEnabled(false);
    this.lamp?.root.setEnabled(false);
    this.cloth?.setEnabled(false);
  }
  show(): void {
    this.kit?.root.setEnabled(true);
  }
  get parts(): InstancedMesh[] {
    return [...(this.kit?.parts ?? []), ...(this.lamp?.parts ?? []), ...(this.cloth ? [this.cloth] : [])];
  }
  dispose(): void {
    this.drop();
    this.cloth?.dispose();
    this.lamp?.root.dispose();
  }
}
const LAMP = new Vector3(), LAMP_Q = new Quaternion();
const NOTHING = Vector3.Zero(), NO_TURN = Quaternion.Identity();

/** Carried at the belt: a pistol, or a blade. */
export const isPistol = (id: string | undefined): boolean => ARMS[id ?? '']?.class === 'PISTOL' || isBlade(id);
