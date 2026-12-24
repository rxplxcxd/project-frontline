/**
 * First-person camera dynamics: head bob synced to footsteps, landing compression scaled by the
 * impact speed, a little follow-through on starts and stops, and a lean while sliding or strafing.
 * (Stairs and changes of stance belong to the simulation: the eyes shots start from glide there, see `MoveState.eye`.)
 *
 * Pure maths with no engine types, so it can be unit-tested. It is presentation only: the
 * simulation never reads it.
 *
 * Horizon rule: the camera only rolls through deliberate, short-lived motion (footstep sway,
 * strafe lean, slide). Every roll source is driven back to zero by a spring, and the sum is
 * clamped to ROLL_LIMIT. Terrain slope, ledges, collisions and stairs never reach the camera's
 * orientation. Their only effect is a vertical offset, which also decays to zero.
 */

import { Spring } from '../core/spring';

export type MotionPreset = 'realistic' | 'balanced' | 'reduced';

export interface MotionPrefs {
  /** Vertical head movement synced to footsteps (walk, run and sprint). */
  headBob: number;
  /** Side-to-side sway and the small lean while moving, strafing or sliding. */
  moveSway: number;
  /** Landing compression and nod. */
  landing: number;
  /** Follow-through when starting, stopping and changing direction. */
  inertia: number;
  /** First-person weapon sway, weight and bob. */
  weaponSway: number;
  /** Recoil camera kick and explosion shake. */
  shake: number;
}

export const MOTION_PRESETS: Record<MotionPreset, MotionPrefs> = {
  realistic: { headBob: 1, moveSway: 1, landing: 1, inertia: 1, weaponSway: 1, shake: 1 },
  balanced: { headBob: 0.6, moveSway: 0.5, landing: 0.7, inertia: 0.6, weaponSway: 0.8, shake: 0.75 },
  reduced: { headBob: 0, moveSway: 0, landing: 0.2, inertia: 0, weaponSway: 0.35, shake: 0.2 },
};

export const MOTION_KEYS: (keyof MotionPrefs)[] = ['headBob', 'moveSway', 'landing', 'inertia', 'weaponSway', 'shake'];

/** The preset the values match, or 'custom'. */
export function matchPreset(p: MotionPrefs): MotionPreset | 'custom' {
  for (const id of Object.keys(MOTION_PRESETS) as MotionPreset[]) {
    const q = MOTION_PRESETS[id];
    if (MOTION_KEYS.every((k) => Math.abs(q[k] - p[k]) < 1e-3)) return id;
  }
  return 'custom';
}

/** Hard limit for camera roll (≈ 2.6°). Sliding at full motion uses most of it, walking about a tenth. */
export const ROLL_LIMIT = 0.045;
/** Hard limit for pitch added by motion. */
export const PITCH_LIMIT = 0.06;

/** Distance between footsteps. The footstep sounds use the same strides, so the steps you see are the steps you hear. */
export function strideFor(sprinting: boolean): number {
  return sprinting ? 2.1 : 1.65;
}

export interface MotionInput {
  dt: number;
  /** Horizontal velocity relative to the view: forward and right (m/s). */
  fwd: number;
  right: number;
  onGround: boolean;
  sprinting: boolean;
  crouched: boolean;
  prone: boolean;
  sliding: boolean;
  swimming?: boolean;
  /** Aim-down-sights blend, 0..1. */
  ads: number;
  /** Impact speed of a landing this frame (m/s), otherwise 0. */
  land: number;
}

export interface MotionOutput {
  /** Offsets to add to the eye position: up and to the right of the view (m). */
  y: number;
  x: number;
  /** Rotation offsets (rad). Babylon's convention: +pitch looks down. */
  pitch: number;
  yaw: number;
  roll: number;
  /** Footsteps travelled (1 per footstep), for the weapon bob. */
  step: number;
  /** True on the frame a new footstep lands. */
  stepped: boolean;
}

const clamp = (v: number, a: number) => (v > a ? a : v < -a ? -a : v);

export class CameraMotion {
  prefs: MotionPrefs;
  private s = 0; // footsteps travelled
  private amp = 0; // bob envelope 0..1
  private gait = 0; // 0 walk .. 1 sprint
  private readonly drop = new Spring(1.75, 0.7);
  private readonly nod = new Spring(1.75, 0.7);
  private readonly lean = new Spring(1.6, 1);
  private readonly throwP = new Spring(1.43, 0.9);
  private readonly throwX = new Spring(1.43, 0.9);
  private lastFwd = 0;
  private lastRight = 0;
  readonly out: MotionOutput = { y: 0, x: 0, pitch: 0, yaw: 0, roll: 0, step: 0, stepped: false };

  constructor(prefs: MotionPrefs) {
    this.prefs = prefs;
  }

  /** Forget all motion, e.g. after a respawn or a teleport. */
  reset(): void {
    this.amp = this.gait = this.lastFwd = this.lastRight = 0;
    for (const s of [this.drop, this.nod, this.lean, this.throwP, this.throwX]) s.still();
    Object.assign(this.out, { y: 0, x: 0, pitch: 0, yaw: 0, roll: 0, stepped: false });
  }

  update(i: MotionInput): MotionOutput {
    const dt = Math.min(0.25, Math.max(0, i.dt));
    const P = this.prefs;
    const o = this.out;
    o.stepped = false;
    if (dt <= 0) return o;
    const speed = Math.hypot(i.fwd, i.right);
    const walking = i.onGround && !i.sliding && !i.swimming;

    // --- footsteps: the phase advances with distance, one unit per footstep
    if (walking && speed > 0.3) {
      const before = Math.floor(this.s);
      this.s += (((speed + Math.hypot(this.lastFwd, this.lastRight)) / 2) * dt) / strideFor(i.sprinting);
      if (Math.floor(this.s) !== before) o.stepped = true;
    }
    if (this.s > 1e6) this.s -= 1e6;
    const ampT = walking ? Math.min(1, speed / 5.5) : 0;
    this.amp += (ampT - this.amp) * (1 - Math.exp(-dt * 8));
    this.gait += ((i.sprinting ? 1 : 0) - this.gait) * (1 - Math.exp(-dt * 6));
    const stance = i.prone ? 0.35 : i.crouched ? 0.6 : 1;
    const steady = 1 - 0.85 * Math.max(0, Math.min(1, i.ads));
    const k = this.amp * stance * steady;
    const plant = (1 + Math.cos(2 * Math.PI * this.s)) / 2; // 1 when a foot lands
    const side = Math.cos(Math.PI * this.s); // +1 right foot, -1 left foot
    const bobY = -plant * (0.022 + 0.02 * this.gait) * k * P.headBob;
    const bobX = side * (0.012 + 0.01 * this.gait) * k * P.moveSway;
    const bobPitch = plant * (0.003 + 0.003 * this.gait) * k * P.headBob;
    const bobRoll = side * (0.0035 + 0.0025 * this.gait) * k * P.moveSway;

    // --- landing: compression and a nod, scaled by the impact speed
    // (a jump lands at about 7 m/s, a 5 m drop at about 14 m/s)
    if (i.land > 0) {
      const impact = Math.max(0, Math.min(1, (i.land - 4) / 14));
      const v = (0.4 + 4 * impact) * P.landing;
      this.drop.v -= v;
      this.nod.v += v * 0.25;
    }
    // soft enough that the dip still shows for a frame or two at very low frame rates
    const dip = Math.max(-0.25, Math.min(0.06, this.drop.step(dt)));
    this.nod.step(dt);

    // --- follow-through: the head lags behind changes of speed
    const aF = (i.fwd - this.lastFwd) / dt;
    const aR = (i.right - this.lastRight) / dt;
    this.lastFwd = i.fwd;
    this.lastRight = i.right;
    this.throwP.step(dt, clamp(aF * 0.0009, 0.014) * P.inertia * steady);
    this.throwX.step(dt, clamp(-aR * 0.0016, 0.018) * P.inertia * steady);

    // --- lean: sliding and strafing, always back to upright
    const leanT = (i.sliding ? -0.035 : 0) * P.moveSway + clamp(-i.right * 0.0014, 0.009) * P.moveSway * steady * (i.onGround ? 1 : 0);
    this.lean.step(dt, leanT);

    o.y = bobY + dip;
    o.x = bobX + this.throwX.x;
    o.pitch = clamp(bobPitch + this.nod.x + this.throwP.x, PITCH_LIMIT);
    o.yaw = bobX * 0.04;
    o.roll = clamp(bobRoll + this.lean.x, ROLL_LIMIT);
    o.step = this.s;
    // never let a bad frame leave the camera tilted
    if (!Number.isFinite(o.roll) || !Number.isFinite(o.y) || !Number.isFinite(o.pitch)) this.reset();
    return o;
  }
}
