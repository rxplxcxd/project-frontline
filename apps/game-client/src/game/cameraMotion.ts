/**
 * First-person camera dynamics: head bob synced to footsteps, landing compression scaled by the
 * impact speed, stair-step smoothing, a little follow-through on starts and stops, and a lean
 * while sliding or strafing.
 *
 * Pure maths with no engine types, so it can be unit-tested. It is presentation only: the
 * simulation never reads it.
 *
 * Horizon rule: the camera only rolls through deliberate, short-lived motion (footstep sway,
 * strafe lean, slide). Every roll source is driven back to zero by a spring, and the sum is
 * clamped to ROLL_LIMIT. Terrain slope, ledges, collisions and stairs never reach the camera's
 * orientation. Their only effect is a vertical offset, which also decays to zero.
 */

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
  /** Height of the feet (m), used to smooth stair steps. */
  footY: number;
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

/** Damped spring advanced in fixed sub-steps (explicit integration of a whole low-FPS frame is unstable). */
function spring(x: number, v: number, target: number, w: number, zeta: number, dt: number): [number, number] {
  const n = Math.min(24, Math.max(1, Math.ceil(dt * 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    v += (-(x - target) * w * w - 2 * zeta * w * v) * h;
    x += v * h;
  }
  return [x, v];
}

const clamp = (v: number, a: number) => (v > a ? a : v < -a ? -a : v);

export class CameraMotion {
  prefs: MotionPrefs;
  private s = 0; // footsteps travelled
  private amp = 0; // bob envelope 0..1
  private gait = 0; // 0 walk .. 1 sprint
  private landY = 0;
  private landV = 0;
  private nod = 0;
  private nodV = 0;
  private stepOff = 0;
  private lastFoot = NaN;
  private groundFrames = 0;
  private lean = 0;
  private leanV = 0;
  private lastFwd = 0;
  private lastRight = 0;
  private accP = 0;
  private accPV = 0;
  private accX = 0;
  private accXV = 0;
  readonly out: MotionOutput = { y: 0, x: 0, pitch: 0, yaw: 0, roll: 0, step: 0, stepped: false };

  constructor(prefs: MotionPrefs) {
    this.prefs = prefs;
  }

  /** Forget all motion, e.g. after a respawn or a teleport. */
  reset(): void {
    this.amp = this.gait = this.landY = this.landV = this.nod = this.nodV = this.stepOff = 0;
    this.lean = this.leanV = this.lastFwd = this.lastRight = this.accP = this.accPV = this.accX = this.accXV = 0;
    this.lastFoot = NaN;
    this.groundFrames = 0;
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
      this.s += (speed * dt) / strideFor(i.sprinting);
      if (Math.floor(this.s) !== before) o.stepped = true;
    }
    if (this.s > 1e6) this.s -= 1e6;
    const ampT = walking ? Math.min(1, speed / 5.5) : 0;
    this.amp += (ampT - this.amp) * Math.min(1, dt * 8);
    this.gait += ((i.sprinting ? 1 : 0) - this.gait) * Math.min(1, dt * 6);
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
      this.landV -= v;
      this.nodV += v * 0.25;
    }
    // soft enough that the dip still shows for a frame or two at very low frame rates
    [this.landY, this.landV] = spring(this.landY, this.landV, 0, 11, 0.7, dt);
    this.landY = Math.max(-0.25, Math.min(0.06, this.landY));
    [this.nod, this.nodV] = spring(this.nod, this.nodV, 0, 11, 0.7, dt);

    // --- stair steps: absorb jumps in foot height that a slope cannot explain, then ease them out
    this.stepOff *= Math.exp(-dt * 14);
    // (not in the first frames after landing: the interpolated render position is still settling)
    if (i.onGround && this.groundFrames >= 2 && Number.isFinite(this.lastFoot)) {
      const dy = i.footY - this.lastFoot;
      const slope = speed * dt + 0.01;
      if (Math.abs(dy) > slope && Math.abs(dy) < 0.7) this.stepOff -= dy - clamp(dy, slope);
    }
    this.stepOff = clamp(this.stepOff, 0.35);
    this.lastFoot = i.footY;
    this.groundFrames = i.onGround ? this.groundFrames + 1 : 0;

    // --- follow-through: the head lags behind changes of speed
    const aF = (i.fwd - this.lastFwd) / dt;
    const aR = (i.right - this.lastRight) / dt;
    this.lastFwd = i.fwd;
    this.lastRight = i.right;
    [this.accP, this.accPV] = spring(this.accP, this.accPV, clamp(aF * 0.0009, 0.014) * P.inertia * steady, 9, 0.9, dt);
    [this.accX, this.accXV] = spring(this.accX, this.accXV, clamp(-aR * 0.0016, 0.018) * P.inertia * steady, 9, 0.9, dt);

    // --- lean: sliding and strafing, always back to upright
    const leanT = (i.sliding ? -0.035 : 0) * P.moveSway + clamp(-i.right * 0.0014, 0.009) * P.moveSway * steady * (i.onGround ? 1 : 0);
    [this.lean, this.leanV] = spring(this.lean, this.leanV, leanT, 10, 1, dt);

    o.y = bobY + this.landY + this.stepOff;
    o.x = bobX + this.accX;
    o.pitch = clamp(bobPitch + this.nod + this.accP, PITCH_LIMIT);
    o.yaw = bobX * 0.04;
    o.roll = clamp(bobRoll + this.lean, ROLL_LIMIT);
    o.step = this.s;
    // never let a bad frame leave the camera tilted
    if (!Number.isFinite(o.roll) || !Number.isFinite(o.y) || !Number.isFinite(o.pitch)) this.reset();
    return o;
  }
}
