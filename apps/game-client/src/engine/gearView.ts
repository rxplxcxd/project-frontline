import type { HandThing } from '@frontline/game-core';
import type { BakedPart, ItemTemplate } from './assets';
import { Quaternion, TransformNode, Vector3, VertexBuffer, type Matrix, type Mesh, type Scene } from './babylon';
import type { Bands } from './band';
import type { Release } from './gearFx';
import { allMoves, gearMove, HANGS, LET_GO, type GearMove, type GearPhase, type GearStop, type ThingMove, type Three } from './gearMoves';
import { FORE, HAND, HandPose, type Grip, type Joints } from './hands/bones';
import type { Grips } from './hands/wear';
import type { Stop } from './paths';

/** What the hands have instead of the weapon. */
export interface HoldState {
  item: HandThing;
  /** ready = a grenade is held; throw = it has been let go; use = medicine or a plate, until the weapon is up again. */
  phase: GearPhase;
  /** Seconds since that began. */
  t: number;
  /** It is done to the light on the weapon, and not to the lamp in the hand. */
  gun?: boolean;
}

export type Side = 'R' | 'L';
/** What leaves the hands: its meshes, where it is, how fast it goes (m/s) and tumbles (rad/s) as seen, and what it is made of. */
export type Loss = (parts: readonly { part: BakedPart; at: Vector3 }[], at: Matrix, v: Three, w: Three, of: 'metal' | 'plastic') => void;

/** Given up in the middle, the hands are back on the weapon after so long (s): before the rules let it fire again, less what a picture may lag behind. */
const BACK = 0.128;
/** What is given up half way: the hand is still going, and comes to rest so fast (s). */
const SPENT = 0.035;
/** A thing that is let go of drops out of sight like this (m/s²), for so long (s). */
const DROP = 26, GONE = 0.3;
/** Joined in the middle, it comes in within this time. */
const JOIN = 0.12;
const NONE: Three = [0, 0, 0];
/** So far under the eye is what arms turn about (m). */
const CHEST = 0.2;
/** A weapon that hangs is out of a picture that is no higher than this at its place (m). */
const HANG = 0.34;
/** How much the elbow goes with the hand: at the weapon (as in viewmodel.ts), and with something else in it. */
const EASY = 0.7, FOLLOW = 0.35;
/** A mesh that can be bent, and what it is like flat. */
interface Soft {
  mesh: Mesh;
  pos: Float32Array;
  nor: Float32Array;
  now: Float32Array;
  nowN: Float32Array;
  half: number;
  bent: number;
  thin: number;
}
/** A full roll of bandage (m). */
export const ROLL = 0.0225;

interface Shown {
  node: TransformNode;
  parts: Map<string, TransformNode>;
  it: ItemTemplate;
  part?: string;
  soft: Soft[];
}

const smooth = (k: number): number => k * k * (3 - 2 * k);
const euler = (r: Three, q: Quaternion): Quaternion => Quaternion.RotationYawPitchRollToRef(r[1], r[0], r[2], q);
/** A turn as it looks in a mirror that swaps left and right. */
const mirrored = (q: Quaternion): Quaternion => q.set(q.x, -q.y, -q.z, q.w);

/** Gives a mesh corners of its own that can be moved. */
/** What a bandage is wound with, on one's own arm (band.ts) or on somebody else's (otherHands.ts). */
export type Winding = Pick<Bands, 'front' | 'lay' | 'topOf' | 'end'> & { follow(at: Vector3, by: Quaternion): void };

function softened(mesh: Mesh): Soft {
  const pos = Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind)!), nor = Float32Array.from(mesh.getVerticesData(VertexBuffer.NormalKind)!), now = pos.slice(), nowN = nor.slice();
  mesh.makeGeometryUnique();
  mesh.setVerticesData(VertexBuffer.PositionKind, now, true, 3);
  mesh.setVerticesData(VertexBuffer.NormalKind, nowN, true, 3);
  let half = 0;
  for (let i = 2; i < pos.length; i += 3) half = Math.max(half, pos[i]!);
  return { mesh, pos, nor, now, nowN, half, bent: 0, thin: 1 };
}

/** Presses it so thin, and lays it `k` of the way (0..1) from flat to how the arm is there: its far side (+z) on the skin, its top (+y) `along` from the wrist less what it is high. */
function press(s: Soft, bands: Bands, along: number, k: number, thin: number, at: HandPose): void {
  if (k <= 0 && !s.bent && s.thin === thin) return;
  s.bent = k;
  s.thin = thin;
  const { pos, nor, now, nowN } = s, half = s.half * thin, back = Q.set(-at.q.x, -at.q.y, -at.q.z, at.q.w);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]! * thin;
    P.set(x, y, z);
    N.set(nor[i]!, nor[i + 1]!, nor[i + 2]!);
    if (k > 0) {
      bands.press(along, x, y, half - z + 0.0015, LOOK.set(N.x, -N.z, N.y), P2, N2);
      P2.subtractInPlace(at.p).rotateByQuaternionToRef(back, P2);
      N2.rotateByQuaternionToRef(back, N2);
      Vector3.LerpToRef(P, P2, k, P);
      Vector3.LerpToRef(N, N2, k, N);
    }
    P.toArray(now, i);
    N.toArray(nowN, i);
  }
  s.mesh.updateVerticesData(VertexBuffer.PositionKind, now);
  s.mesh.updateVerticesData(VertexBuffer.NormalKind, nowN);
}
const P = new Vector3(), P2 = new Vector3(), N = new Vector3(), N2 = new Vector3(), LOOK = new Vector3(), Q = new Quaternion();

/**
 * Everything in the player's hands that is no weapon, as it is seen from their eyes. It knows from the rules only what is being done and for
 * how long; the ways of things and hands are in gearMoves.ts. All sums are in view space (x right, y up, z ahead).
 */
export class GearView {
  /** 0..1: how far it has taken the weapon off the eye. */
  off = 0;
  /** What the weapon's place is changed by: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  onCue: (key: string, vol: number, rate: number, jolt: Three | null, late: number) => void = () => {};
  onLoss: Loss = () => {};
  private move: GearMove | null = null;
  private key = '';
  private t = 0;
  private last = 0;
  private join = 1;
  /** 1 as something is given up, 0 once the hands are back. */
  private fade = 0;
  private offWas = 0;
  private readonly gunWas: number[] = [0, 0, 0, 0, 0, 0];
  private below = 0.5;
  private readonly things = new Map<string, Shown>();
  private readonly now = new Map<string, HandPose>();
  private readonly was = new Map<string, HandPose>();
  private readonly dropping: { s: Shown; y: number; t: number }[] = [];
  /** Things that were in the hands as one phase went over into the next, and parts that have left their things already. */
  private readonly kept = new Set<string>();
  private readonly gone = new Set<string>();
  private readonly going: Record<Side, { p: Vector3; v: Vector3 }> = { R: { p: new Vector3(), v: new Vector3() }, L: { p: new Vector3(), v: new Vector3() } };
  private dt = 1 / 60;
  /** Where each hand would be on the weapon. */
  private readonly base: Record<Side, HandPose> = { R: new HandPose(), L: new HandPose() };
  private readonly palms: Record<Side, HandPose> = { R: new HandPose(), L: new HandPose() };
  private readonly arm = new HandPose();
  private grips: Grips = {};
  private sway = new Vector3();
  private swing = Quaternion.Identity();
  private bands: Winding | null = null;
  private spun = 0;

  constructor(scene: Scene, parent: TransformNode, items: ReadonlyMap<string, ItemTemplate>, draw: (p: BakedPart, parent: TransformNode) => Mesh, bends = true) {
    for (const m of allMoves()) for (const [name, w] of Object.entries(m.things)) {
      const key = this.keyOf(name, w), it = items.get(w.of);
      if (this.things.has(key) || !it) continue;
      const node = new TransformNode(`vm_${key}`, scene), parts = new Map<string, TransformNode>(), soft: Soft[] = [];
      node.parent = parent;
      node.rotationQuaternion = Quaternion.Identity();
      for (const [part, meshes] of it.parts) {
        if (w.part && part !== w.part) continue;
        const n = new TransformNode(`vm_${key}.${part}`, scene);
        n.parent = node;
        n.rotationQuaternion = Quaternion.Identity();
        if (!w.part) n.position.copyFrom(it.points[part] ?? Vector3.ZeroReadOnly);
        // (a roll gets thinner: always the same shader)
        // (a figure has its vest on: the plate goes into that one)
        for (const p of !bends && w.of === 'vest' ? [] : meshes) {
          const mesh = draw(p, n);
          mesh.ignoreNonUniformScaling = true;
          if (w.bend && bends) soft.push(softened(mesh));
        }
        parts.set(part, n);
      }
      node.setEnabled(false);
      this.things.set(key, { node, parts, it, part: w.part, soft });
    }
  }

  private keyOf(name: string, w: ThingMove): string {
    return name === w.of ? name : `${w.of}.${w.part ?? name}`;
  }

  /** The bandages of whoever's arms these are. */
  wear(bands: Winding | null): void {
    this.bands = bands;
  }

  /** Something is in the hands, or they are still on their way back from it. */
  get busy(): boolean {
    return !!this.move || this.fade > 0;
  }
  /** What is in them. */
  get holding(): string {
    return this.key;
  }

  /** Where one of those things is now, if it is there. */
  shown(name: string): TransformNode | null {
    const w = this.move?.things[name], s = w && this.things.get(this.keyOf(name, w));
    return s && s.node.isEnabled(false) ? s.node : null;
  }

  /** Everything that can fall to the ground. */
  get loose(): BakedPart[] {
    const all = new Set<BakedPart>();
    for (const m of allMoves()) for (const f of m.falls) {
      const [name, part] = f.what.split('.') as [string, string?], w = m.things[name]!, it = this.things.get(this.keyOf(name, w))?.it;
      if (it) for (const [k, meshes] of it.parts) if (k === (part ?? w.part ?? k)) meshes.forEach((p) => all.add(p));
    }
    return [...all];
  }

  /** How a thrown thing leaves the hand: as long as that has it, and then from there. */
  get release(): Release {
    // (played alone, the word comes in the very picture in which the arm begins to throw; the hands know themselves when they let go)
    const has = (): boolean => this.key.endsWith(' ready') || (this.key.endsWith(' throw') && this.t < LET_GO);
    return { has, wait: has() ? LET_GO + 0.05 : 0, from: this.left };
  }
  private readonly left = new Vector3();

  /** Moves on by one picture. `below`: tangent of half the picture's height. */
  step(h: HoldState | null, dt: number, below: number): void {
    this.below = below;
    this.dt = dt;
    const key = h ? `${h.item} ${h.phase}` : '';
    if (key !== this.key || (h && h.t < this.t - 0.05)) this.change(h, key);
    this.fade = Math.max(0, this.fade - dt / BACK);
    this.join = Math.min(1, this.join + dt / JOIN);
    const m = this.move;
    if (m && h) {
      this.last = this.t;
      this.t = h.t;
      for (const c of m.cues) if (this.last < c.t && h.t >= c.t && h.t - c.t < 0.2) this.onCue(c.key, c.vol, c.rate ?? 1, c.jolt ?? null, h.t - c.t);
    }
    const f = smooth(this.fade), k = smooth(this.join);
    this.off = Math.max(m ? m.off.at(this.t) * k : 0, this.offWas * f);
    for (let i = 0; i < 6; i++) this.gun[i] = (m ? m.gun.at(this.t, i + 1) * k : 0) + this.gunWas[i]! * f;
    // (an upright picture shows more of what is below: the weapon has to hang lower)
    if (m) this.gun[1]! += Math.min(0, HANG - below * 0.62) * k * (m.gun.at(this.t, 2) / HANGS[1]);
    for (let i = this.dropping.length - 1; i >= 0; i--) {
      const d = this.dropping[i]!;
      d.t += dt;
      d.s.node.position.y = d.y - 0.6 * d.t - (DROP / 2) * d.t * d.t;
      if (d.t < GONE) continue;
      d.s.node.setEnabled(false);
      this.dropping.splice(i, 1);
    }
    if (m?.band && this.bands && this.t >= m.band.from) {
      const { which, on, over, torn } = m.band;
      this.bands.lay(which, on.at(this.t), over === undefined ? null : { along: over, round: this.bands.topOf(over, this.arm.p, this.arm.q).round }, 1 - smooth(Math.min(1, Math.max(0, (this.t - torn) / 0.14))));
    }
  }

  private change(h: HoldState | null, key: string): void {
    const [item, phase] = this.key.split(' ');
    const goesOn = !!h && phase === 'ready' && h.phase === 'throw' && h.item === item;
    this.kept.clear();
    if (!goesOn) this.gone.clear();
    else for (const [name, w] of Object.entries(this.move?.things ?? {})) if (this.things.get(this.keyOf(name, w))?.node.isEnabled(false)) this.kept.add(name);
    for (const [k, p] of this.now) {
      let w = this.was.get(k);
      if (!w) this.was.set(k, (w = new HandPose()));
      w.copyFrom(p);
    }
    if (this.key && !goesOn) this.leave();
    this.key = key;
    this.move = h ? gearMove(h.item, h.phase, h.gun) : null;
    if (!h || !this.move) return;
    this.t = this.last = h.t < 0.2 ? -1 : h.t;
    this.join = h.t < JOIN || goesOn ? 1 : 0;
    this.spun = 0;
    // whatever still falls of the last one is needed again
    for (const d of this.dropping.splice(0)) d.s.node.setEnabled(false);
  }

  /** It is over, or given up. */
  private leave(): void {
    const m = this.move;
    if (!m) return;
    const over = this.t > m.len - 0.06;
    this.offWas = over ? 0 : this.off;
    for (let i = 0; i < 6; i++) this.gunWas[i] = over ? 0 : this.gun[i]!;
    this.fade = over ? 0 : 1;
    for (const [name, w] of Object.entries(m.things)) {
      const s = this.things.get(this.keyOf(name, w));
      if (!s?.node.isEnabled(false)) continue;
      if (over) s.node.setEnabled(false);
      else this.dropping.push({ s, y: s.node.position.y, t: 0 });
    }
    if (m.band && this.bands) this.bands.end(m.band.which, this.t >= m.len - 0.25 - 0.02);
  }

  /** Nothing in the hands any more, at once: whoever had it is gone. */
  clear(): void {
    for (const s of this.things.values()) s.node.setEnabled(false);
    this.dropping.length = 0;
    this.move = null;
    this.key = '';
    this.fade = this.off = this.offWas = 0;
    this.gun.fill(0);
    this.gunWas.fill(0);
  }

  /**
   * Places everything. `hands`: where they would be on the weapon, the left one as a right one in a mirror; `put` moves an arm there: how
   * much of the way its elbow follows the hand and how much the arm may be bent (0..1 each).
   */
  place(hands: Record<Side, HandPose>, grips: Grips, sway: Vector3, swing: Quaternion, put: (side: Side, pose: HandPose, follow: number, bent: number) => Joints | null): void {
    const m = this.move, f = smooth(this.fade), t = this.t;
    this.grips = grips;
    this.sway = sway;
    this.swing = swing;
    for (const side of ['R', 'L'] as const) {
      const was = this.was.get(side);
      if (f > 0 && was) {
        const on = SPENT * (1 - Math.exp(((this.fade - 1) * BACK) / SPENT));
        this.base[side].mix(hands[side], was, f).open(Math.sin(f * Math.PI) * 0.5).p.addInPlace(this.v2.copyFrom(this.going[side].v).scaleInPlace(on * f));
      }
      else this.base[side].copyFrom(hands[side]);
    }
    if (!m) {
      for (const side of ['R', 'L'] as const) put(side, this.base[side], EASY - (EASY - FOLLOW) * this.off, 0);
      return;
    }
    for (const name of m.order) {
      if (name !== 'R' && name !== 'L') {
        this.thing(name, m.things[name]!, t);
        continue;
      }
      const out = this.pose(name), side = name;
      m[side].at(t, side === 'R' ? this.rightAt : this.leftAt, out);
      if (this.join < 1) out.mix(this.base[side], out, smooth(this.join));
      this.track(side, out.p);
      const joints = put(side, out, m.follow?.[side]?.at(t) ?? EASY - (EASY - FOLLOW) * this.off, m.bent?.[side]?.at(t) ?? 0);
      this.hollow(side, out);
      if (side === 'L' && joints) {
        this.forearm(joints);
        this.bands?.follow(this.arm.p, this.arm.q);
      }
    }
  }

  /** Notes where a hand is and how fast it goes. */
  private track(side: Side, at: Vector3): void {
    const { p, v } = this.going[side];
    at.subtractToRef(p, v).scaleInPlace(1 / Math.max(this.dt, 1 / 240));
    p.copyFrom(at);
    if (v.length() > 6) v.setAll(0);
  }

  private pose(name: string): HandPose {
    let p = this.now.get(name);
    if (!p) this.now.set(name, (p = new HandPose()));
    return p;
  }

  /** One thing with all its parts. */
  private thing(name: string, w: ThingMove, t: number): void {
    const s = this.things.get(this.keyOf(name, w));
    if (!s) return;
    const out = this.pose(name), there = w.path.stops[0]!.at !== 'here' || this.kept.has(name), seen = there && t >= w.from && t < w.to;
    this.who = name;
    w.path.at(t, this.thingAt, out);
    s.node.position.copyFrom(out.p);
    s.node.rotationQuaternion!.copyFrom(out.q);
    if (w.size) s.node.scaling.set(w.size.x?.at(t) ?? 1, w.size.y?.at(t) ?? 1, w.bend ? 1 : w.size.z?.at(t) ?? 1);
    if (s.node.isEnabled(false) !== seen) s.node.setEnabled(seen);
    if (seen && w.to === LET_GO) this.left.copyFrom(Vector3.TransformCoordinates(Vector3.ZeroReadOnly, s.node.computeWorldMatrix(true)));
    if (w.bend && seen && this.bands) {
      const along = -(w.path.stops.find((x) => x.at === 'skin')?.p?.[2] ?? 0);
      this.bands.topOf(along, this.arm.p, this.arm.q);
      for (const o of s.soft) press(o, this.bands as Bands, along, w.bend.at(t), w.size?.z?.at(t) ?? 1, out);
    }
    for (const [part, n] of s.parts) {
      const turn = w.turns?.[part], a = (turn?.on.at(t) ?? 0) / 2, on = !this.gone.has(`${name}.${part}`) && t < (w.without?.[part] ?? Infinity);
      if (turn) n.rotationQuaternion!.set(turn.about === 'x' ? Math.sin(a) : 0, turn.about === 'y' ? Math.sin(a) : 0, turn.about === 'z' ? Math.sin(a) : 0, Math.cos(a));
      if (n.isEnabled(false) !== on) n.setEnabled(on);
    }
    // a roll turns under the fingers that lead it
    if (w.spins && this.spun) s.node.rotationQuaternion!.multiplyInPlace(Quaternion.RotationAxisToRef(Vector3.UpReadOnly, this.spun, this.q1));
    for (const f of this.move!.falls) {
      const [what, part] = f.what.split('.') as [string, string?];
      if (what !== name || !there || !(this.last < f.t && t >= f.t) || t - f.t > 0.2 || (part && this.gone.has(f.what))) continue;
      const n = part ? s.parts.get(part) : s.node, all = part ?? s.part;
      if (!n) continue;
      s.node.computeWorldMatrix(true);
      n.computeWorldMatrix(true);
      this.onLoss([...s.it.parts].filter(([k]) => (all ? k === all : !this.gone.has(`${name}.${k}`))).flatMap(([k, ps]) => ps.map((p) => ({ part: p, at: all ? Vector3.Zero() : s.it.points[k]!.clone() }))), n.getWorldMatrix(), f.v, f.w, f.of);
    }
    for (const [part, when] of Object.entries(w.without ?? {})) if (t >= when) this.gone.add(`${name}.${part}`);
  }
  private who = '';

  private readonly thingAt = (s: Stop<string>, out: HandPose): void => {
    if (s.at === 'here') {
      const w = this.was.get(this.who);
      if (w) out.copyFrom(w);
      return;
    }
    this.frame(s, out.p, out.q);
  };
  private readonly rightAt = (s: Stop<string>, out: HandPose): void => this.handAt('R', s, out);
  private readonly leftAt = (s: Stop<string>, out: HandPose): void => this.handAt('L', s, out);

  private handAt(side: Side, s: GearStop, out: HandPose): void {
    if (s.at === 'gun') out.copyFrom(this.base[side]);
    else if (s.at === 'here') out.copyFrom(this.was.get(side) ?? this.base[side]);
    else {
      const p = this.p2, q = this.q2, grip = this.gripOf(s);
      this.frame(s, p, q);
      if (side === 'L') {
        p.x = -p.x;
        mirrored(q);
      }
      if (grip) out.within(grip, p, q);
      if (s.f) out.f.set(side === 'L' ? -s.f[0] : s.f[0], s.f[1], s.f[2]);
    }
    if (s.off) out.p.addInPlace(this.v2.set(0, s.off, 0).rotateByQuaternionToRef(out.q, this.v2));
    if (s.open) out.open(s.open);
  }

  /** How a stop wants the hand: as somebody holds that thing, or as one holds nothing. */
  private gripOf(s: GearStop): Grip | null {
    const free = this.grips.free ?? {}, own = this.grips[s.at.split('.')[0]!.replace(/^[gm]_/, '')];
    return (s.as && (own?.[s.as] ?? free[s.as])) || free.easy || null;
  }

  /** Where a stop is and how things stand there, as seen. */
  private frame(s: Stop<string>, p: Vector3, q: Quaternion): void {
    const [x, y, z] = s.p ?? NONE;
    euler(s.r ?? NONE, q);
    switch (s.at) {
      case 'view':
        // what one holds before one swings with the chest
        p.set(x, y + CHEST, z).rotateByQuaternionToRef(this.swing, p).addInPlaceFromFloats(this.sway.x, this.sway.y - CHEST, this.sway.z);
        this.swing.multiplyToRef(q, q);
        return;
      case 'belt':
        // an upright picture shows more of what is below
        p.set(x, Math.min(y, -this.below * (z + 0.08) - 0.13), z);
        return;
      case 'arm': this.on(this.arm.p, this.arm.q, x, y, z, p, q); return;
      case 'skin': this.onSkin(x, y, z, p, q); return;
      case 'R': case 'L': this.on(this.palms[s.at].p, this.palms[s.at].q, x, y, z, p, q); return;
      case 'wrap': this.wrapping(x, y, p, q); return;
      default: {
        const dot = s.at.indexOf('.'), name = dot < 0 ? s.at : s.at.slice(0, dot), at = this.now.get(name), w = this.move?.things[name];
        if (!at || !w) return void p.set(x, y, z);
        if (dot < 0) return this.on(at.p, at.q, x, y, z, p, q);
        // a place on it, or a part, which may have turned
        const part = s.at.slice(dot + 1), shown = this.things.get(this.keyOf(name, w)), to = shown?.it.points[part] ?? Vector3.ZeroReadOnly, turned = shown?.parts.get(part)?.rotationQuaternion;
        const c = this.v3.copyFrom(to).rotateByQuaternionToRef(at.q, this.v3).addInPlace(at.p), o = this.q3.copyFrom(at.q);
        if (turned) o.multiplyToRef(turned, o);
        this.on(c, o, x, y, z, p, q);
      }
    }
  }

  /** `q` and a shift, both on something at `at` that is turned by `by`. */
  private on(at: Vector3, by: Quaternion, x: number, y: number, z: number, p: Vector3, q: Quaternion): void {
    p.set(x, y, z).rotateByQuaternionToRef(by, p).addInPlace(at);
    by.multiplyToRef(q, q);
  }

  /** On the top of the forearm, square to it: an arm gets thicker towards the elbow. */
  private onSkin(x: number, y: number, z: number, p: Vector3, q: Quaternion): void {
    const high = (far: number): number => this.bands?.topOf(far, this.arm.p, this.arm.q).high ?? 0.045, near = high(-z - 0.03), far = high(-z + 0.03), lean = Math.atan2(far - near, 0.06);
    Quaternion.RotationAxisToRef(Vector3.RightReadOnly, lean, this.q1);
    this.q1.multiplyToRef(q, q);
    this.on(this.arm.p, this.arm.q, x, (near + far + high(-z)) / 3 + y * Math.cos(lean), z + y * Math.sin(lean), p, q);
  }

  /** The roll where the bandage comes off it: `off` the arm, and `along` it towards the hand. The hand goes round the arm but does not turn with it: the roll turns in its fingers. */
  private wrapping(off: number, along: number, p: Vector3, q: Quaternion): void {
    const b = this.bands?.front;
    if (!b) return void p.set(0, -0.1, 0.4);
    const r = ROLL * (this.move?.things[this.who]?.size?.x?.at(this.t) ?? 1);
    p.copyFrom(b.n).scaleInPlace(r + off).addInPlace(b.p).addInPlace(this.v2.copyFrom(b.a).scaleInPlace(along));
    // up and away, square to the arm
    const a = b.a, up = this.v3.set(0, 1, 0), far = this.v4;
    up.subtractInPlace(this.v2.copyFrom(a).scaleInPlace(Vector3.Dot(up, a))).normalize();
    Vector3.CrossToRef(a, up, far);
    if (far.z < 0) far.scaleInPlace(-1);
    const lean = (this.move?.band?.lean.at(this.t) ?? 75) * (Math.PI / 180), back = this.v2.copyFrom(up).scaleInPlace(Math.cos(lean)).addInPlace(far.scaleInPlace(Math.sin(lean))), side = Vector3.CrossToRef(a, back, this.v5);
    Quaternion.RotationQuaternionFromAxisToRef(side, a, back, q);
    this.spun = b.way / ROLL;
  }

  /** The forearm as something to put things on: from the wrist, z to the hand, y up. */
  private forearm(j: Joints): void {
    const { p, q } = this.arm, z = this.v2.set(0, 0, 1).rotateByQuaternionToRef(j.Q[FORE]!, this.v2), up = this.v3.set(0, 0.94, -0.34);
    z.x = -z.x;
    p.copyFrom(j.P[HAND]!);
    p.x = -p.x;
    up.subtractInPlace(this.v4.copyFrom(z).scaleInPlace(Vector3.Dot(up, z))).normalize();
    Quaternion.RotationQuaternionFromAxisToRef(Vector3.CrossToRef(up, z, this.v4), up, z, q);
  }

  /** The hollow of a hand: its middle at 0, fingers ahead, back up, as nobody's grips are made. */
  private hollow(side: Side, hand: HandPose): void {
    const g = this.grips.free?.cup, to = this.palms[side];
    if (!g) return;
    g.q.conjugateToRef(this.q3);
    hand.q.multiplyToRef(this.q3, to.q);
    to.p.copyFrom(hand.p).subtractInPlace(this.v2.copyFrom(g.p).rotateByQuaternionToRef(to.q, this.v2));
    if (side === 'R') return;
    to.p.x = -to.p.x;
    mirrored(to.q);
  }

  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();
  private readonly v4 = new Vector3();
  private readonly v5 = new Vector3();
  private readonly p2 = new Vector3();
  private readonly q1 = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly q3 = new Quaternion();
}
