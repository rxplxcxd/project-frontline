import { Quaternion, Vector3, type TransformNode } from './babylon';
import { HandPose } from './hands/bones';
import type { Grips } from './hands/wear';

/** What the lamp has to know in every picture. */
export interface LampState {
  /** It is wanted in the hand: not at the belt, and the hand not at something else. */
  up: boolean;
  /** Both hands are before the eyes with a pistol: it lies under the hand that fires. */
  under: boolean;
  /** 0..1: carried on the run. */
  run: number;
  /** How fast one goes (m/s), and how fast the view turns (rad/s). */
  speed: number;
  turnYaw: number;
  turnPitch: number;
  dt: number;
}

/** From the belt into the hand (s). */
const DRAW = 0.32;
/** The spring of the wrist (Hz) and how it comes to rest; how much of a turn it is late by, and never more than this (rad). */
const HZ = 6, REST = 0.42, LATE = 0.055, MOST = 0.13;
/** Where it is held (m, from the eye): before one, under a pistol, on the run; and where it hangs. */
const HELD = new Vector3(-0.168, -0.142, 0.4), UNDER = new Vector3(-0.078, -0.158, 0.37), RUN = new Vector3(-0.185, -0.2, 0.36), LOW = new Vector3(-0.25, -0.5, 0.3), BELT = new Vector3(-0.2, -0.72, 0.06);
/** Beam and view meet so far ahead (m). */
const MEET = 11;
/** On the run the arm swings it this far (rad), once in so many metres. */
const SWING = 0.4, STRIDE = 2.7;
/** At the belt it shines at the floor a step ahead. */
const DOWN = 0.98;

const smooth = (k: number): number => k * k * (3 - 2 * k), clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v));

/**
 * The lamp in the left hand. It hangs on a wrist and not on the view: at a turn it comes after, goes past by a little and settles; on the run the
 * arm swings it. Its light always leaves the glass along the axis of the lamp itself. All sums are in view space (x right, y up, z ahead).
 */
export class HandLamp {
  /** 0 at the belt, 1 in the hand. */
  on = 0;
  /** Where it is, and how it is turned: its light goes along its own y. */
  readonly p = BELT.clone();
  readonly q = Quaternion.Identity();
  private readonly lag = { y: 0, vy: 0, p: 0, vp: 0 };
  /** Where in two steps one is (0..1). */
  stride = 0;
  private beside = 0;
  private yaw = 0;
  private pitch = 0;
  private readonly pose = new HandPose();
  private readonly v = new Vector3();
  private readonly mq = new Quaternion();

  /** Moves on by one picture. `m`: what walking, landing and blows do to whatever is held. */
  step(s: LampState, m: { x: number; y: number; z: number; pitch: number; yaw: number }): void {
    const { dt } = s, L = this.lag;
    this.on = Math.max(0, Math.min(1, this.on + (s.up ? dt : -dt) / DRAW));
    this.beside += ((s.under ? 1 : 0) - this.beside) * (1 - Math.exp(-dt * 14));
    // the wrist: in steps so short that it is the same at every frame rate
    const w = 2 * Math.PI * HZ, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, ty = clamp(-s.turnYaw * LATE, MOST), tp = clamp(-s.turnPitch * LATE, MOST);
    for (let i = 0; i < n; i++) {
      L.vy += ((ty - L.y) * w * w - 2 * REST * w * L.vy) * h;
      L.y += L.vy * h;
      L.vp += ((tp - L.p) * w * w - 2 * REST * w * L.vp) * h;
      L.p += L.vp * h;
    }
    this.stride = (this.stride + (s.speed * dt) / STRIDE) % 1;
    const a = this.stride * Math.PI * 2, run = s.run, still = 1 - 0.75 * this.beside, k = smooth(Math.max(0, this.on * 2 - 1)), v = this.v;
    // ---- where
    Vector3.LerpToRef(HELD, UNDER, this.beside, this.p);
    Vector3.LerpToRef(this.p, RUN, run, this.p);
    this.p.addInPlaceFromFloats(m.x * 1.1 * still, m.y * 1.2 * still + run * 0.03 * Math.cos(a * 2), m.z * still + run * 0.06 * Math.sin(a));
    // ---- and whither: to what one looks at, less what the wrist is late by
    v.set(0, 0, MEET).subtractInPlace(this.p);
    this.yaw = Math.atan2(v.x, v.z) + (L.y + m.yaw * 0.9) * still - run * 0.14 * Math.cos(a);
    this.pitch = Math.atan2(-v.y, Math.hypot(v.x, v.z)) + (L.p + m.pitch * 0.9) * still + run * (0.2 + SWING * Math.sin(a));
    if (k < 1) {
      Vector3.LerpToRef(LOW, this.p, k, this.p);
      this.pitch += (0.7 - this.pitch) * (1 - k);
    }
    Quaternion.RotationYawPitchRollToRef(this.yaw, this.pitch + Math.PI / 2, 0, this.q);
  }

  /** Puts the left hand on it, `hand` being where it would be otherwise (as a right one in a mirror). */
  hold(hand: HandPose, grips: Grips): void {
    const g = grips.torch?.left;
    if (this.on <= 0 || !g) return;
    this.v.set(-this.p.x, this.p.y, this.p.z);
    this.pose.within(g, this.v, this.mq.set(this.q.x, -this.q.y, -this.q.z, this.q.w));
    const k = smooth(Math.min(1, this.on * 2));
    hand.mix(hand, this.pose, k).open(Math.sin(k * Math.PI) * 0.5);
  }

  /** The model of it where it is; nothing while it hangs at the belt. */
  show(n: TransformNode, seen = true): void {
    const on = seen && this.on > 0.3;
    if (n.isEnabled(false) !== on) n.setEnabled(on);
    n.position.copyFrom(this.p);
    n.rotationQuaternion!.copyFrom(this.q);
  }

  /** Where its light begins and which way it goes, as seen: from the glass, or from the belt at the floor. `level`: how far down one looks (rad). */
  light(glass: number, level: number, at: Vector3, dir: Vector3): void {
    const k = smooth(this.on);
    dir.set(0, 1, 0).rotateByQuaternionToRef(this.q, dir);
    at.copyFrom(dir).scaleInPlace(glass).addInPlace(this.p);
    if (k >= 1) return;
    const down = DOWN - level + this.lag.p, away = this.lag.y * 1.5;
    this.v.set(Math.sin(away) * Math.cos(down), -Math.sin(down), Math.cos(away) * Math.cos(down));
    Vector3.LerpToRef(this.v, dir, k, dir);
    dir.normalize();
    Vector3.LerpToRef(BELT, at, k, at);
  }

  clear(): void {
    this.on = 0;
    Object.assign(this.lag, { y: 0, vy: 0, p: 0, vp: 0 });
  }
}
/** From the fist to the glass (m), as the model is built (blender/generators/lamp_found.py). */
export const GLASS = 0.09;
