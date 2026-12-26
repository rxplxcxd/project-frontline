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

/** So far the head is bent over an edge one gets over (rad). It is up again before one may fire. */
export const BEND = 0.25;

/** Distance between footsteps, or lying from one pull on the elbows to the next. The sounds use the same strides, so the steps you see are the steps you hear. */
export function strideFor(sprinting: boolean, prone = false): number {
  return prone ? 0.6 : sprinting ? 2.1 : 1.65;
}
/** So long after one lets oneself fall the body is on the ground (s). */
const DOWN = 0.28;
/** A runner leans into it: the head comes so far down (m), and looks down by so much (rad). */
const LEAN_DOWN = 0.035, LEAN_OVER = 0.009;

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
  /** 0..1: how far one is bent over an edge one gets over. */
  bend?: number;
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

/** Hardly noticed, but a head that goes up and down by the same measure every time is a machine's. */
const uneven = (n: number): number => {
  const s = Math.sin(n * 91.7 + 3.1) * 24634.6345;
  return 0.9 + 0.2 * (s - Math.floor(s));
};

const clamp = (v: number, a: number) => (v > a ? a : v < -a ? -a : v);

export class CameraMotion {
  prefs: MotionPrefs;
  private s = 0; // footsteps travelled
  private amp = 0; // bob envelope 0..1
  private gait = 0; // 0 walk .. 1 sprint
  private crawl = 0; // 0..1: drawing oneself along on the elbows
  private was = 0; // 1 lying, 2 sliding, else 0
  private since = 9; // seconds since that changed
  private fast = 0; // the speed one has just run with
  private far = 0; // metres slid
  private readonly drop = new Spring(1.75, 0.7);
  private readonly nod = new Spring(1.75, 0.7);
  private readonly lean = new Spring(1.6, 1);
  private readonly run = new Spring(1.5, 0.72);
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
    this.amp = this.gait = this.crawl = this.fast = this.was = this.lastFwd = this.lastRight = 0;
    this.since = 9;
    for (const s of [this.drop, this.nod, this.lean, this.run, this.throwP, this.throwX]) s.still();
    Object.assign(this.out, { y: 0, x: 0, pitch: 0, yaw: 0, roll: 0, stepped: false });
  }

  /** What `update` would come to, without going there: a shot has to know where the eyes are in the picture it is fired in. */
  peek(i: MotionInput): { x: number; y: number } {
    const was = { ...this }, out = { ...this.out }, springs = [this.drop, this.nod, this.lean, this.run, this.throwP, this.throwX], at = springs.map((s) => [s.x, s.v] as const);
    const { x, y } = this.update(i);
    Object.assign(this, was);
    Object.assign(this.out, out);
    springs.forEach((s, k) => ([s.x, s.v] = at[k]!));
    return { x, y };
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
      this.s += (((speed + Math.hypot(this.lastFwd, this.lastRight)) / 2) * dt) / strideFor(i.sprinting, i.prone);
      if (Math.floor(this.s) !== before) o.stepped = true;
    }
    if (this.s > 1e6) this.s -= 1e6;
    const ampT = walking ? Math.min(1, speed / 5.5) : 0;
    this.amp += (ampT - this.amp) * (1 - Math.exp(-dt * 8));
    this.gait += ((i.sprinting ? 1 : 0) - this.gait) * (1 - Math.exp(-dt * 6));
    const stance = i.prone ? 0 : i.crouched ? 0.6 : 1;
    const steady = 1 - 0.85 * Math.max(0, Math.min(1, i.ads));
    // no two steps are quite the same
    const n = Math.floor(this.s), u = this.s - n, even = uneven(n) + (uneven(n + 1) - uneven(n)) * u * u * (3 - 2 * u);
    const k = this.amp * stance * steady * even;
    this.crawl += ((i.prone && walking ? Math.min(1, speed) : 0) - this.crawl) * (1 - Math.exp(-dt * 6));
    const c = this.crawl * even * (1 - 0.6 * (1 - steady));
    const plant = (1 + Math.cos(2 * Math.PI * this.s)) / 2; // 1 when a foot lands
    const side = Math.cos(Math.PI * this.s); // +1 right foot, -1 left foot
    // running the foot comes down hard: the head goes down faster than it comes up again
    const hard = plant + 0.13 * this.gait * Math.sin(4 * Math.PI * this.s);
    const bobY = -hard * (0.022 + 0.024 * this.gait) * k * P.headBob - (1 - plant) * 0.014 * c * P.headBob;
    const bobX = side * ((0.012 + 0.012 * this.gait) * k + 0.02 * c) * P.moveSway;
    const bobPitch = (hard * (0.003 + 0.0035 * this.gait) * k + plant * 0.0045 * c) * P.headBob;
    const bobRoll = side * ((0.0035 + 0.0035 * this.gait) * k - 0.011 * c) * P.moveSway;

    // --- landing: compression and a nod, scaled by the impact speed
    // (a jump lands at about 7 m/s, a 5 m drop at about 14 m/s)
    if (i.land > 0) {
      const impact = Math.max(0, Math.min(1, (i.land - 4) / 14));
      const v = (0.4 + 4 * impact) * P.landing;
      this.drop.v -= v;
      this.nod.v += v * 0.25;
    }
    // --- down on the ground, on the hip, and the last step of a run: the body has weight
    const now = i.prone ? 1 : i.sliding ? 2 : 0, before = this.since;
    if (now !== this.was) {
      if (now === 2) this.drop.v -= 0.5 * P.landing;
      this.was = now;
      this.since = 0;
      this.far = 0;
    } else this.since += dt;
    if (now === 1 && before < DOWN && this.since >= DOWN) {
      const late = DOWN - before;
      this.drop.push(-0.42 * P.landing, late);
      this.nod.push(0.14 * P.landing, late);
    }
    if (i.sprinting) this.fast = speed;
    else if (this.fast > 5 && walking && speed < 3) {
      this.drop.v -= 0.3 * P.landing;
      this.nod.v += 0.05 * P.landing;
      this.fast = 0;
    } else if (!i.onGround || i.sliding || i.prone) this.fast = 0;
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

    // --- a runner leans into it, and straightens up again
    const lean = this.run.step(dt, i.sprinting && i.onGround ? 1 : 0) * P.inertia;

    // --- lean: sliding and strafing, always back to upright
    const leanT = (i.sliding ? -0.035 : 0) * P.moveSway + clamp(-i.right * 0.0014, 0.009) * P.moveSway * steady * (i.onGround ? 1 : 0);
    this.lean.step(dt, leanT);

    // the ground under a slide, the less the slower it gets
    let rough = 0;
    if (i.sliding && i.onGround) {
      this.far += speed * dt;
      rough = Math.min(1, speed / 9) * Math.min(1, this.since * 6);
    }
    const shake = (a: number): number => Math.sin(this.far * a) * rough;

    o.y = bobY + dip - LEAN_DOWN * lean + (shake(7.3) + 0.6 * shake(12.1)) * 0.0022 * P.headBob;
    o.x = bobX + this.throwX.x;
    o.pitch = clamp(bobPitch + this.nod.x + this.throwP.x + LEAN_OVER * lean, PITCH_LIMIT) + (i.bend ?? 0) * BEND * P.landing;
    o.yaw = bobX * 0.04;
    o.roll = clamp(bobRoll + this.lean.x + shake(9.7) * 0.0022 * P.moveSway, ROLL_LIMIT);
    o.step = this.s;
    // never let a bad frame leave the camera tilted
    if (!Number.isFinite(o.roll) || !Number.isFinite(o.y) || !Number.isFinite(o.pitch)) this.reset();
    return o;
  }
}
