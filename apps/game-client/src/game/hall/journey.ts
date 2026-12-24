import type { StationId, View } from '../../engine/hall/hall';

/**
 * The menu camera's ways through the hall. Between two places it flies along one curve that bends round
 * a point in the middle aisle at either end. The same rules as in blender/hall/journeys.py, which makes
 * sure that no way comes too close to anything.
 */
export type V3 = [number, number, number];
/** Where the camera is and where it looks: metres and degrees, `fov` across the picture. */
export interface Pose {
  at: V3;
  yaw: number;
  pitch: number;
  fov: number;
}
export interface Place extends View {
  /** The point a journey bends round on its way to or from here, and another one for some other ends. */
  way: V3;
  bend?: Partial<Record<StationId, V3>>;
  /** For upright pictures. */
  tall: View;
}
export type Places = Record<StationId, Place>;

export const STATIONS: readonly StationId[] = ['home', 'play', 'operators', 'weapons', 'shop', 'profile', 'settings'];

/** From `a` to `b`, starting and ending at rest and without a jolt. t 0..1. */
export const glide = (t: number, a: number, b: number): number => a + (b - a) * t * t * t * (10 - t * (15 - 6 * t));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** The shorter way round, in degrees. */
export const turn = (a: number, b: number): number => ((((b - a + 180) % 360) + 360) % 360) - 180;

export const poseOf = (p: Place, tall: boolean): Pose => {
  const v = tall ? p.tall : p;
  return { at: [...v.at], yaw: v.yaw, pitch: v.pitch, fov: v.fov };
};

const far = (a: V3, b: V3): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
/** Long ways take longer, but nobody has to wait for them. */
const seconds = (way: number): number => Math.min(3, Math.max(1.2, 1 + way * 0.036));

/** Seconds in which a journey dies away when the camera is called to another place. */
const VEER = 0.9;
/** How much of its own time it still gets on then, `x` 0..1 of VEER: it slows down gently to a stop. */
const fading = (x: number): number => VEER * (x - x * x * x * (1 - x / 2));

export class Flight {
  private constructor(
    private readonly p: readonly [V3, V3, V3, V3],
    private readonly a: Pose,
    readonly to: Pose,
    readonly seconds: number,
    /** The place it comes from (or is close to), and the one it goes to. */
    private readonly from: StationId | null,
    readonly dest: StationId,
    /** The flight it broke off, and how much of that one's time was over then. */
    private before: { f: Flight; t: number } | null = null,
    /** On the way back over the same curve: how far along it was when it turned. */
    private readonly back = 0,
  ) {}

  /** From one place to another. */
  static between(P: Places, a: StationId, b: StationId, tall = false): Flight {
    const from = poseOf(P[a], tall), to = poseOf(P[b], tall);
    let d = turn(from.yaw, to.yaw);
    // right about: over the side the aisle is on
    if (Math.abs(d) > 175) d = to.at[0] > from.at[0] ? 180 : -180;
    to.yaw = from.yaw + d;
    return new Flight([from.at, P[a].bend?.[b] ?? P[a].way, P[b].bend?.[a] ?? P[b].way, to.at], from, to, seconds(far(from.at, to.at)), a, b);
  }

  /**
   * From wherever this flight is after `t` of its time to another place, without a stop or a jolt: this one
   * slows down on its own curve, the new one starts from where it would come to rest, and the two add up.
   */
  divert(P: Places, t: number, b: StationId, tall = false): Flight {
    const rest = Math.min(1, t + fading(1) / this.seconds), from = this.at(rest), to = poseOf(P[b], tall), u = this.along(rest), T = seconds(far(from.at, to.at)) + 0.4, old = { f: this, t };
    to.yaw = from.yaw + turn(from.yaw, to.yaw);
    if (t * this.seconds >= VEER) this.before = null;
    // back to where it came from: over the same curve
    if (b === this.from && !this.before && !this.back) return new Flight(this.p, from, to, T, null, b, old, u);
    // whoever has only just left a place, or nearly reached one, has to get out of there first
    const next = this.back ? (u < 0.5 ? this.dest : null) : u < 0.5 ? this.from : this.dest, near = next ? P[next].bend?.[b] ?? P[next].way : this.p[u < 0.5 ? 1 : 2], k = Math.abs(2 * u - 1);
    const out: V3 = [mix(from.at[0], near[0], k), mix(from.at[1], near[1], k), mix(from.at[2], near[2], k)];
    return new Flight([from.at, out, (next && P[b].bend?.[next]) || P[b].way, to.at], from, to, T, next, b, old);
  }

  /** How far along its curve it is. */
  private along(t: number): number {
    return this.back ? glide(t, this.back, 0) : glide(t, 0, 1);
  }

  /** The camera after `t` (0..1) of the time. */
  at(t: number): Pose {
    // what is left of the journey it was on, measured from where that one comes to rest
    const old = this.before, x = (t * this.seconds) / VEER, then = old && x < 1 ? Math.min(1, old.t + fading(x) / old.f.seconds) : -1;
    let u = this.along(t);
    if (then >= 0 && this.back) u += old!.f.along(then) - this.back;
    const s = 1 - u, k0 = s * s * s, k1 = 3 * s * s * u, k2 = 3 * s * u * u, k3 = u * u * u, [a, b, c, d] = this.p, at: V3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) at[i] = k0 * a[i]! + k1 * b[i]! + k2 * c[i]! + k3 * d[i]!;
    const now: Pose = { at, yaw: glide(t, this.a.yaw, this.to.yaw), pitch: glide(t, this.a.pitch, this.to.pitch), fov: glide(t, this.a.fov, this.to.fov) };
    if (then < 0) return now;
    const was = old!.f.at(then), a0 = this.a;
    if (!this.back) for (let i = 0; i < 3; i++) at[i]! += was.at[i]! - a0.at[i]!;
    return { at, yaw: now.yaw + was.yaw - a0.yaw, pitch: now.pitch + was.pitch - a0.pitch, fov: now.fov + was.fov - a0.fov };
  }
}

/**
 * The angle across for a picture of this shape: what a place was arranged for has to fit into very wide
 * windows too, which would otherwise cut off its top and bottom.
 */
export function across(fov: number, aspect: number, tall: boolean): number {
  if (tall || aspect <= 2.05) return fov;
  const rad = Math.PI / 180;
  return (2 * Math.atan((Math.tan((fov * rad) / 2) / 2.05) * aspect)) / rad;
}
