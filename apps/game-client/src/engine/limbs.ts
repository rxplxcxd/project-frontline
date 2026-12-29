import type { Vec3 } from '@frontline/game-core';
import { Matrix, Quaternion, Vector3 } from './babylon';
import { HANGS } from './gearMoves';
import { HandPose } from './hands/bones';
import type { Grips } from './hands/wear';

/** Something in the world to hold on to: a point on it, which way is up, and which way it goes on (over an edge, through a ladder). */
export interface Place {
  p: Vec3;
  up: Vec3;
  to: Vec3;
  /** How: the palm on an edge, hung on it by the fingers, round a bar that runs across, or the tip of the first finger on it. */
  as: 'ledge' | 'hang' | 'rung' | 'press';
}

/** A hand on its way from one place to another. */
export interface HandOn {
  readonly at: Place | null;
  readonly from: Place | null;
  /** 0..1 of the way from the one to the other. */
  readonly k: number;
  /** 0 on the weapon, 1 at the place. */
  readonly on: number;
}

/** What the player's hands hold instead of the weapon, in the world (game/grasp.ts). */
export interface Grasp {
  R: HandOn;
  L: HandOn;
  /** 0..1: the weapon hangs, as both hands are needed; and it is held by one hand, before the body. */
  hang: number;
  lower: number;
}

const smooth = (k: number): number => k * k * (3 - 2 * k);
/** Held by one hand while the other one is on an edge: shift x, y, z (m), pitch, yaw, roll (rad). */
const ONE = [0.012, -0.075, -0.035, 0.3, -0.16, -0.34] as const;
/** What hangs is out of a picture that is no higher than this at its place (m). */
const ROOM = 0.34;
/** From a palm on something to the hand before it turns to it, its thumb up. */
const HALF = Quaternion.RotationAxis(new Vector3(0, 0, 1), -1.4);
/** On its way to the next place a hand comes off so far (m). */
const LIFT = 0.055;

/** Where the arms hang whose hands hold on to something: further back than with a weapon, or one would see where they end. A left one is seen in a mirror. */
export const SHOULDERS = { R: new Vector3(0.205, -0.255, -0.14), L: new Vector3(0.195, -0.245, -0.08) } as const;
/** How far a wrist gets from there (m). */
export const REACH = 0.7;

/** Which way a forearm points whose wrist is there, if its elbow just hangs. */
export type Hanging = (side: 'R' | 'L', wrist: Vector3, out: Vector3) => Vector3;

/** The hands on the world, as seen: turns places into poses before the eyes. All sums in view space, a left hand as a right one in a mirror. */
export class LimbView {
  /** What the weapon's place is changed by: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  /** 0..1: how far it is off the eye. */
  off = 0;
  private g: Grasp | null = null;
  private readonly a = new HandPose();
  private readonly b = new HandPose();
  private readonly c = new HandPose();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly r = new Quaternion();
  private readonly v = [new Vector3(), new Vector3(), new Vector3(), new Vector3()] as const;
  private readonly m = new Matrix();

  /** `below`: tangent of half the picture's height. */
  step(g: Grasp | null, below: number): void {
    this.g = g;
    const h = smooth(g?.hang ?? 0), l = smooth(g?.lower ?? 0) * (1 - h);
    for (let i = 0; i < 6; i++) this.gun[i] = HANGS[i]! * h + ONE[i]! * l;
    // (an upright picture shows more of what is below)
    this.gun[1]! += Math.min(0, ROOM - below * 0.62) * h;
    this.off = Math.min(1, Math.max(g?.hang ?? 0, g?.lower ?? 0) * 2.5);
  }

  /** How much of a hand is on the world. */
  on(side: 'R' | 'L'): number {
    return smooth(this.g?.[side].on ?? 0);
  }

  /** Moves a hand from where it would be on the weapon (`hand`) to what it holds. `view`: from the world to the eyes. */
  apply(side: 'R' | 'L', hand: HandPose, grips: Grips, view: Matrix, hanging: Hanging): void {
    const h = this.g?.[side], free = grips.free;
    if (!h?.at || h.on <= 0 || !free) return;
    const k = smooth(h.k), on = smooth(h.on);
    this.pose(side, h.at, free, view, hanging, this.b, h.from ? Math.sin(k * Math.PI) * LIFT : (1 - on) * LIFT * 1.4);
    if (h.from && k < 1) {
      this.pose(side, h.from, free, view, hanging, this.a, Math.sin(k * Math.PI) * LIFT);
      this.b.mix(this.a, this.b, k).open(Math.sin(k * Math.PI) * 0.8);
    }
    // (what is still out of reach one stretches out to)
    const s = SHOULDERS[side], far = Vector3.Distance(this.b.p, s);
    if (far > REACH) Vector3.LerpToRef(s, this.b.p, REACH / far, this.b.p);
    if (on >= 1) hand.copyFrom(this.b);
    else {
      // a palm that has been turned up turns down by way of the thumb, as a forearm does, and never the other way round
      this.c.copyFrom(this.b).q.multiplyInPlace(HALF);
      this.a.mix(hand, this.c, on);
      this.c.mix(this.c, this.b, on);
      hand.mix(hand, this.b, on);
      Quaternion.SlerpToRef(this.a.q, this.c.q, on, hand.q);
      hand.open(Math.sin(on * Math.PI) * 0.65);
    }
  }

  /** A hand at a place, `off` it. */
  private pose(side: 'R' | 'L', at: Place, free: Grips[string], view: Matrix, hanging: Hanging, out: HandPose, off: number): void {
    const [x, y, z, w] = this.v, { p, q } = this;
    y.set(at.up.x, at.up.y, at.up.z);
    z.set(at.to.x, at.to.y, at.to.z);
    Vector3.TransformCoordinatesFromFloatsToRef(at.p.x, at.p.y, at.p.z, view, p);
    Vector3.TransformNormalToRef(y, view, y);
    Vector3.TransformNormalToRef(z, view, z);
    Vector3.CrossToRef(y, z, x);
    p.addInPlace(w.copyFrom(y).scaleInPlace(at.as === 'rung' ? off * 0.4 : off)).addInPlace(w.copyFrom(z).scaleInPlace(at.as === 'ledge' ? -off * 0.3 : -off));
    Matrix.FromXYZAxesToRef(x, y, z, this.m);
    Quaternion.FromRotationMatrixToRef(this.m, q);
    if (side === 'L') {
      p.x = -p.x;
      q.set(q.x, -q.y, -q.z, q.w);
    }
    const grip = free[at.as] ?? free.flat;
    if (!grip) return;
    out.within(grip, p, q);
    // a fist goes round the bar with its forearm
    if (at.as !== 'rung') return;
    for (let i = 0; i < 2; i++) {
      hanging(side, out.p, z);
      x.set(1, 0, 0).rotateByQuaternionToRef(q, x);
      z.subtractInPlace(w.copyFrom(x).scaleInPlace(Vector3.Dot(x, z)));
      y.copyFrom(out.f).subtractInPlace(w.copyFrom(x).scaleInPlace(Vector3.Dot(x, out.f)));
      const turn = Math.atan2(Vector3.Dot(x, Vector3.CrossToRef(y, z, w)), Vector3.Dot(y, z));
      Quaternion.RotationAxisToRef(x, Math.max(-1.2, Math.min(1.2, turn)), this.r).multiplyToRef(q, q);
      out.within(grip, p, q);
    }
  }
}
