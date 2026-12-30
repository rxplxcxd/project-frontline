import { Quaternion, Vector3 } from '../babylon';

/**
 * The player's own arm as sums: where the joints of shoulder, elbow, wrist and fingers are, when the hand is to be at a place in a certain way.
 *
 * Everything is reckoned for a right arm. The left one is a right one in a mirror: its places and turns are given mirrored (x turned round)
 * and its model stands behind a mirror (arm.ts). Joints and angles are those of blender/hands: every joint has z along its bone, x the
 * axis it bends about, y out of the back of the hand.
 */

/** Angles of one hand in a row (rad): four for each finger (sideways, knuckle, middle, last joint), five for the thumb, one each for the two joints in the palm. */
export const ANGLES = 23;
const INDEX = 0, MIDDLE = 4, RING = 8, PINKY = 12, THUMB = 16, RING0 = 21, PINKY0 = 22;

/** Where a hand is and how it is held. */
export class HandPose {
  /** The wrist. */
  readonly p = new Vector3();
  readonly q = Quaternion.Identity();
  /** Which way the forearm would like to point, from the elbow to the wrist. */
  readonly f = new Vector3(-0.2, 0.5, 0.8).normalize();
  readonly a = new Float32Array(ANGLES);

  copyFrom(o: HandPose): this {
    this.p.copyFrom(o.p);
    this.q.copyFrom(o.q);
    this.f.copyFrom(o.f);
    this.a.set(o.a);
    return this;
  }

  /** Between two, from `a` (0) to `b` (1). */
  mix(a: HandPose, b: HandPose, k: number): this {
    Vector3.LerpToRef(a.p, b.p, k, this.p);
    Quaternion.SlerpToRef(a.q, b.q, k, this.q);
    Vector3.LerpToRef(a.f, b.f, k, this.f);
    for (let i = 0; i < ANGLES; i++) this.a[i] = a.a[i]! + (b.a[i]! - a.a[i]!) * k;
    return this;
  }

  /** Straightens the fingers by `k` 0..1, as on the way to something: the thumb goes out, the others half open. */
  /** Curls the fingers, halfway to a fist at 1. */
  curl(k: number): this {
    const to = (i: number, v: number): void => void (this.a[i] = this.a[i]! + (v - this.a[i]!) * k);
    for (const f of [INDEX, MIDDLE, RING, PINKY]) {
      to(f, 0);
      to(f + 1, 0.85 + 0.03 * (f / 4));
      to(f + 2, 1.15);
      to(f + 3, 0.6);
    }
    to(THUMB + 3, 0.5);
    to(THUMB + 4, 0.45);
    return this;
  }
  /** A fist: the fingers shut, the thumb across them. */
  fist(k: number): this {
    const to = (i: number, v: number): void => void (this.a[i] = this.a[i]! + (v - this.a[i]!) * k);
    for (const f of [INDEX, MIDDLE, RING, PINKY]) {
      to(f, 0);
      to(f + 1, 1.42);
      to(f + 2, 1.68);
      to(f + 3, 0.85);
    }
    [-0.62, 0.2, -0.3, 0.7, 0.75].forEach((v, i) => to(THUMB + i, v));
    return this;
  }
  open(k: number): this {
    if (k <= 0) return this;
    const to = (i: number, v: number): void => void (this.a[i] = this.a[i]! + (v - this.a[i]!) * k);
    for (const [f, spread] of [[INDEX, 0.05], [MIDDLE, 0], [RING, -0.03], [PINKY, -0.12]] as const) {
      to(f, spread);
      to(f + 1, 0.2 + (f === INDEX ? -0.05 : 0.03 * (f / 4)));
      to(f + 2, 0.34);
      to(f + 3, 0.18);
    }
    to(THUMB, 0.24);
    to(THUMB + 1, -0.05);
    to(THUMB + 3, 0.1);
    to(THUMB + 4, 0.14);
    return this;
  }

  /** The same pose carried along by something that is at `p`, turned by `q`. */
  within(o: HandPose, p: Vector3, q: Quaternion): this {
    o.p.rotateByQuaternionToRef(q, this.p).addInPlace(p);
    q.multiplyToRef(o.q, this.q);
    o.f.rotateByQuaternionToRef(q, this.f);
    this.a.set(o.a);
    return this;
  }
}

/** One finger of a pose, four angles. */
export type Finger = readonly [number, number, number, number];

export interface Grip extends HandPose {
  /** The first finger of the hand that fires: beside the trigger, on it, and with it pulled. */
  readonly rest: Finger | null;
  readonly ready: Finger | null;
  readonly fire: Finger | null;
}

interface RawGrip {
  p: number[];
  q: number[];
  /** Degrees. */
  a: number[];
  f: number[];
  rest?: number[];
  ready?: number[];
  fire?: number[];
}
/** What blender/hands/grips.py writes. */
export interface GripFile {
  joints: string[];
  up: number[];
  /** Where a joint sits on the one above, and how it stands to it at rest. */
  at: number[][];
  own: number[][];
  /** Upper arm and forearm (m). */
  arm: number[];
  hands: Record<string, { size: number; grips: Record<string, Record<string, RawGrip>> }>;
}

const RAD = Math.PI / 180;
const finger = (d?: number[]): Finger | null => (d ? [d[0]! * RAD, d[1]! * RAD, d[2]! * RAD, d[3]! * RAD] : null);

export function gripFrom(r: RawGrip): Grip {
  const g = new HandPose() as HandPose & { rest: Finger | null; ready: Finger | null; fire: Finger | null };
  g.p.fromArray(r.p);
  g.q.set(r.q[0]!, r.q[1]!, r.q[2]!, r.q[3]!).normalize();
  g.f.fromArray(r.f);
  r.a.forEach((v, i) => (g.a[i] = v * RAD));
  g.rest = finger(r.rest);
  g.ready = finger(r.ready);
  g.fire = finger(r.fire);
  return g;
}

/** Lets the first finger of a pose be somewhere between beside the trigger (0), on it (1) and at the end of its way (2). */
export function pointAt(p: HandPose, g: Grip, t: number): void {
  if (!g.rest || !g.ready || !g.fire) return;
  const [a, b] = t < 1 ? [g.rest, g.ready] : [g.ready, g.fire], k = t < 1 ? Math.max(0, t) : Math.min(1, t - 1);
  for (let i = 0; i < 4; i++) p.a[INDEX + i] = a[i]! + (b[i]! - a[i]!) * k;
}

/** Joints of an arm in the order of the models. */
export const UPPER = 0, FORE = 1, TWIST = 2, HAND = 3;

/** Upper arm of a grown man (m); the skin of the models only has the end of it. */
const HUMERUS = 0.292;
/** So far the elbow stretches, as a share of the arm's length. */
const STRETCH = 0.985;
/** And so long an arm is at least that holds something before the eyes. What it holds is nearer than that, so the shoulder, which nobody sees, goes back. */
export const LEAST = 0.88;
/** From so far off the way the hand would like its forearm (cosines of 38° and 72°), the elbow gives up hanging and goes where it wants it. */
const [EASY, HARD] = [0.788, 0.309];

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), U = new Vector3(), V = new Vector3(), C = new Vector3(), S = new Vector3(), E = new Vector3(), F = new Vector3(), G = new Vector3(), H = new Vector3();
const rel = new Quaternion(), roll = new Quaternion(), fold = new Quaternion(), inv = new Quaternion();

/** What an arm is made of: the same for all hands but for their size. */
export class Bones {
  readonly names: readonly string[];
  readonly up: readonly number[];
  private readonly at: Vector3[];
  private readonly own: Quaternion[];
  private readonly back: Quaternion[];
  private readonly id: Record<string, number>;
  /** Forearm, and as much of the upper arm as the skin was made with. */
  readonly fore: number;
  readonly stub: number;

  constructor(f: GripFile) {
    this.names = f.joints;
    this.up = f.up;
    this.at = f.at.map((v) => Vector3.FromArray(v));
    this.own = f.own.map((q) => new Quaternion(q[0], q[1], q[2], q[3]).normalize());
    this.back = this.own.map((q) => Quaternion.Inverse(q));
    this.id = Object.fromEntries(f.joints.map((j, i) => [j, i]));
    [this.stub, this.fore] = [f.arm[0]!, f.arm[1]!];
  }

  /**
   * Places all joints. `shoulder`: where the arm hangs; `hang`: which way the elbow falls when nothing asks for more; `follow` 0..1: how much
   * the elbow goes with what the hand would like (`pose.f`) instead; more where the wrist could not bend like that. A hand too far away
   * takes the elbow along, and the upper arm grows: its end is never seen. From one nearer than `least` (a share of the arm's length) the
   * shoulder goes back, or the wrist would have to bend as no wrist can.
   */
  solve(out: Joints, pose: HandPose, shoulder: Vector3, hang: Vector3, follow: number, size: number, least = LEAST): void {
    const { P, Q } = out, a = HUMERUS * size, b = this.fore * size, W = pose.p, h = this.round(W, shoulder, hang, size, least);
    F.copyFrom(pose.f).normalize();
    // how it would lie for the hand
    G.copyFrom(F).scaleInPlace(-b).addInPlace(W).subtractInPlace(C);
    G.subtractInPlace(Y.copyFrom(U).scaleInPlace(Vector3.Dot(G, U))).scaleInPlace(1 / b);
    for (let go = follow, i = 0; i < 2; i++) {
      V.copyFrom(G).scaleInPlace(go).addInPlace(Y.copyFrom(H).scaleInPlace(1 - 0.75 * go)).normalize();
      E.copyFrom(V).scaleInPlace(h).addInPlace(C);
      W.subtractToRef(E, Z).normalize();
      const k = Math.max(0, Math.min(1, (EASY - Vector3.Dot(Z, F)) / (EASY - HARD)));
      if (k === 0) break;
      go += (1 - go) * k * k * (3 - 2 * k);
    }
    // forearm: z to the wrist, x to the elbow's back, away from the inner side
    X.copyFrom(V).subtractInPlace(Y.copyFrom(Z).scaleInPlace(Vector3.Dot(V, Z))).normalize();
    Vector3.CrossToRef(Z, X, Y);
    Quaternion.RotationQuaternionFromAxisToRef(X, Y, Z, Q[FORE]!);
    P[FORE]!.copyFrom(E);
    // the hand turns, and the forearm turns with it from the elbow on
    P[HAND]!.copyFrom(W);
    Q[HAND]!.copyFrom(pose.q);
    Quaternion.InverseToRef(Q[FORE]!, inv);
    inv.multiplyToRef(pose.q, rel);
    let t = 2 * Math.atan2(rel.z, rel.w);
    // the long way round is no way for a forearm: near half a turn it stays on the side it was
    while (t - out.turn > Math.PI) t -= 2 * Math.PI;
    while (t - out.turn < -Math.PI) t += 2 * Math.PI;
    if (Math.abs(t) > 3.6) t -= Math.sign(t) * 2 * Math.PI;
    out.turn = t;
    this.forearm(out, 0.5, out.Q[TWIST]!);
    Vector3.LerpToRef(E, W, 0.5, P[TWIST]!);
    // upper arm: no turn of its own in the elbow
    E.subtractToRef(shoulder, V);
    out.grown = Math.max(1, V.length() / a);
    fromTo(Z, V.normalize(), fold);
    fold.multiplyToRef(Q[FORE]!, Q[UPPER]!);
    P[UPPER]!.copyFrom(E).subtractInPlace(V.scaleInPlace(this.stub * size * out.grown));
    this.fingers(out, pose.a, size);
  }

  /** Where the elbow can be: on a circle about the line from the shoulder to the wrist. Its radius; the middle is in C, the lowest place on it `H` from there. */
  private round(W: Vector3, shoulder: Vector3, hang: Vector3, size: number, least: number): number {
    const a = HUMERUS * size, b = this.fore * size;
    // the wrist, seen from the shoulder
    W.subtractToRef(shoulder, U);
    let d = U.length();
    U.scaleInPlace(1 / Math.max(1e-6, d));
    const far = (a + b) * STRETCH;
    S.copyFrom(shoulder);
    if (d > far) {
      S.addInPlace(V.copyFrom(U).scaleInPlace(d - far));
      d = far;
    }
    const near = (a + b) * least;
    if (d < near) {
      S.z = W.z - Math.sqrt(Math.max(1e-4, near * near - (W.x - S.x) ** 2 - (W.y - S.y) ** 2));
      W.subtractToRef(S, U);
      d = U.length();
      U.scaleInPlace(1 / d);
    }
    const x = (a * a - b * b + d * d) / (2 * d);
    C.copyFrom(U).scaleInPlace(x).addInPlace(S);
    H.copyFrom(hang).subtractInPlace(Z.copyFrom(U).scaleInPlace(Vector3.Dot(hang, U))).normalize();
    return Math.sqrt(Math.max(0, a * a - x * x));
  }

  /** Which way the forearm points, from the elbow to a wrist at `W`, if the elbow just hangs. */
  easy(W: Vector3, shoulder: Vector3, hang: Vector3, size: number, least: number, out: Vector3): Vector3 {
    const h = this.round(W, shoulder, hang, size, least);
    return W.subtractToRef(H.scaleInPlace(h).addInPlace(C), out).normalize();
  }

  /** The forearm's frame turned by a share of what the hand is turned against the elbow. */
  forearm(out: Joints, share: number, to: Quaternion): void {
    const t = (out.turn * share) / 2;
    roll.set(0, 0, Math.sin(t), Math.cos(t));
    out.Q[FORE]!.multiplyToRef(roll, to);
  }

  private fingers(out: Joints, a: Float32Array, size: number): void {
    const { own, back, id } = this, { P, Q, L } = out;
    const straight = (f: string, i: number, first: Quaternion): void => {
      const j = id[`${f}_01`]!;
      L[j]!.copyFrom(first);
      bend(L[j + 1]!, a[i + 2]!);
      bend(L[j + 2]!, a[i + 3]!);
    };
    straight('index', INDEX, knuckle(a[INDEX]!, a[INDEX + 1]!, rel));
    straight('middle', MIDDLE, knuckle(a[MIDDLE]!, a[MIDDLE + 1]!, rel));
    for (const [f, i, o] of [['ring', RING, RING0], ['pinky', PINKY, PINKY0]] as const) {
      const j = id[`${f}_00`]!;
      own[j]!.multiplyToRef(bend(roll, a[o]!), L[j]!);
      // the knuckle's zero is the hand's, not that of the bone in the palm
      straight(f, i, back[j]!.multiplyToRef(knuckle(a[i]!, a[i + 1]!, rel), inv));
    }
    const t = id.thumb_01!, tw = a[THUMB + 2]! / 2;
    own[t]!.multiplyToRef(knuckle(a[THUMB]!, a[THUMB + 1]!, rel), inv);
    inv.multiplyToRef(roll.set(0, 0, Math.sin(tw), Math.cos(tw)), L[t]!);
    own[t + 1]!.multiplyToRef(bend(roll, a[THUMB + 3]!), L[t + 1]!);
    own[t + 2]!.multiplyToRef(bend(roll, a[THUMB + 4]!), L[t + 2]!);
    for (let i = HAND + 1; i < this.names.length; i++) {
      const u = this.up[i]!;
      P[i]!.copyFrom(this.at[i]!).scaleInPlace(size).rotateByQuaternionToRef(Q[u]!, P[i]!).addInPlace(P[u]!);
      Q[u]!.multiplyToRef(L[i]!, Q[i]!);
    }
  }
}

/** Where all joints of an arm are. */
export class Joints {
  readonly P: Vector3[];
  readonly Q: Quaternion[];
  /** Turns of the fingers' joints against the ones above. */
  readonly L: Quaternion[];
  /** How far the hand is turned against the elbow (rad), 0 = the thumb on the elbow's inner side. */
  turn = 0;
  /** How much longer the upper arm is than it should be: 1 unless the hand is out of reach. */
  grown = 1;

  constructor(n: number) {
    this.P = Array.from({ length: n }, () => new Vector3());
    this.Q = Array.from({ length: n }, () => Quaternion.Identity());
    this.L = Array.from({ length: n }, () => Quaternion.Identity());
  }
}

/** Bent about x. */
function bend(q: Quaternion, a: number): Quaternion {
  return q.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2));
}

/** Sideways about y, then bent about x. */
function knuckle(side: number, a: number, q: Quaternion): Quaternion {
  const sy = Math.sin(side / 2), cy = Math.cos(side / 2), sx = Math.sin(a / 2), cx = Math.cos(a / 2);
  return q.set(cy * sx, sy * cx, -sy * sx, cy * cx);
}

/** The shortest turn from one direction to another. */
function fromTo(a: Vector3, b: Vector3, q: Quaternion): Quaternion {
  const w = 1 + Vector3.Dot(a, b);
  if (w < 1e-5) return q.set(1, 0, 0, 0);
  return q.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x, w).normalize();
}
