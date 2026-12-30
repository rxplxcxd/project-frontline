import { Quaternion, Vector3 } from './babylon';
import { HandPose } from './hands/bones';
import { strokeAt, type Stroke } from './blow';
import type { Grips } from './hands/wear';

type Side = 'R' | 'L';
/** One's own hands with nothing in them, as a right one from the eye (m; pitch, yaw, roll in rad): standing, walking, on the run. */
const STAND = [0.2, -0.18, 0.37, 0.02, -0.26, -1.2], RUN = [0.165, -0.205, 0.335, -0.42, -0.34, -1.2];
/** How far they swing, walking and on the run: up, ahead (m), and how far they turn with it (rad). */
const WALKS = [0.014, 0.05, 0.12], RUNS = [0.075, 0.105, 0.42];
/** They come up into the picture in this time (s). */
const COME = 0.28;
/** Up before the chest, ready to strike, and for how long after the last blow (s). */
const GUARD = [0.15, -0.19, 0.33, -0.75, -0.3, -0.75], WARY = 2.2;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k, smooth = (k: number): number => k * k * (3 - 2 * k);

/** Free hands: they hang at the lower edge of the picture, go with the steps, and swing against each other on the run. */
export class FreeHands {
  /** 0 out of the picture, 1 there. */
  readonly on: Record<Side, number> = { R: 0, L: 0 };
  private hit: { s: Stroke; t: number } | null = null;
  private wary = 0;
  private guard = 0;
  private run = 0;
  private walk = 0;
  private phase = 0;
  private t = 0;
  private readonly sway = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0 };
  private readonly pose = new HandPose();
  private readonly up = new HandPose();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();

  /** `phase`: 0..1, once in two steps; `want`: which of them are free; `hit`: a blow with them, and how far on it is (0..1); `m`: what walking, landing and turning do to whatever is held. */
  step(want: Record<Side, boolean>, hit: { s: Stroke; t: number } | null, dt: number, run: number, speed: number, phase: number, m: { x: number; y: number; z: number; pitch: number; yaw: number }): void {
    for (const s of ['R', 'L'] as const) this.on[s] = Math.max(0, Math.min(1, this.on[s] + (want[s] ? dt : -dt) / COME));
    this.hit = hit;
    this.wary = hit ? WARY : Math.max(0, this.wary - dt);
    this.guard += ((this.wary > 0 ? 1 - run : 0) - this.guard) * (1 - Math.exp(-dt * (hit ? 22 : 7)));
    this.run = run;
    this.walk += (Math.min(1, speed / 4) - this.walk) * (1 - Math.exp(-dt * 9));
    this.phase = phase;
    this.t += dt;
    Object.assign(this.sway, { x: m.x, y: m.y, z: m.z, pitch: m.pitch, yaw: m.yaw });
  }

  apply(side: Side, hand: HandPose, grips: Grips): void {
    const easy = grips.free?.easy;
    if (this.on[side] <= 0 || !easy) return;
    const { run, walk, sway: m } = this, s = side === 'L' ? -1 : 1, a = this.phase * Math.PI * 2 + (side === 'R' ? Math.PI : 0), k = smooth(this.on[side]), swing = Math.sin(a);
    const up = mix(WALKS[0]! * walk, RUNS[0]!, run), ahead = mix(WALKS[1]! * walk, RUNS[1]!, run), turn = mix(WALKS[2]! * walk, RUNS[2]!, run), breath = Math.sin(this.t * 1.7 + (side === 'L' ? 0.5 : 0)) * 0.003 * (1 - run);
    const v = STAND.map((x, i) => mix(x, RUN[i]!, run));
    this.p.set(v[0]! - run * 0.045 * Math.max(0, swing) + s * m.x, v[1]! + up * swing + breath + m.y - (1 - k) * 0.3, v[2]! + ahead * swing + m.z);
    Quaternion.RotationYawPitchRollToRef(v[4]! + s * m.yaw, v[3]! - turn * swing + m.pitch, v[5]!, this.q);
    this.pose.within(easy, this.p, this.q);
    // (the elbow behind and below)
    this.pose.f.set(-0.16, 0.3, 0.94);
    this.pose.curl(mix(0.3, 0.85, run));
    if (this.guard > 0.01) {
      const g = GUARD, b = this.hit && (this.hit.s.n % 2 ? 'L' : 'R') === side ? strokeAt(this.hit.s, this.hit.t) : null, w = b?.k ?? 0, c = (i: number): number => mix(g[i]!, i < 3 ? (b?.hand[i] ?? 0) : (b?.turn[i - 3] ?? 0), w);
      // (the left one is a little ahead, the other way round than the feet of most)
      this.p.set(c(0) + s * m.x, c(1) + m.y + breath, c(2) + (side === 'L' ? 0.05 * (1 - w) : 0) + m.z);
      Quaternion.RotationYawPitchRollToRef(c(4) + s * m.yaw, c(3) + m.pitch, c(5), this.q);
      this.up.a.set(this.pose.a);
      this.up.p.copyFrom(this.p);
      this.up.q.copyFrom(this.q);
      this.up.f.set(-0.2, 0.35 - 0.2 * w, 0.9);
      this.pose.mix(this.pose, this.up.fist(1), this.guard);
    }
    hand.mix(hand, this.pose, k);
  }

  clear(): void {
    this.on.R = this.on.L = this.wary = this.guard = 0;
    this.hit = null;
  }
}
