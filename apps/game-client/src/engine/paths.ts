import { Quaternion, Vector3 } from './babylon';
import { ANGLES, HandPose } from './hands/bones';

/**
 * How things and hands get from one place to the next: numbers over time (Track), and a hand from stop to stop (Path). Sums only; what the
 * movements are is written in reloads.ts.
 */

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Between two values with a speed at either end (each times the length of the way). */
const hermite = (u: number, a: number, ma: number, b: number, mb: number): number => {
  const v = 1 - u;
  return v * v * ((1 + 2 * u) * a + u * ma) + u * u * ((3 - 2 * u) * b - v * mb);
};
/** The speed at a point between two stretches: none where it turns round, so nothing ever goes past what is written. */
const calm = (d0: number, d1: number, h0: number, h1: number): number => (d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1));

/** Rows of numbers: the first is when (s), the others are what. At rest at both ends, without a corner between, never past a row. */
export class Track {
  private readonly speed: number[][];
  readonly end: number;

  constructor(private readonly rows: readonly (readonly number[])[]) {
    this.end = rows.at(-1)![0]!;
    this.speed = rows.map((r, i) => r.map((v, c) => {
      const a = rows[i - 1], b = rows[i + 1];
      return c && a && b ? calm((v - a[c]!) / (r[0]! - a[0]!), (b[c]! - v) / (b[0]! - r[0]!), r[0]! - a[0]!, b[0]! - r[0]!) : 0;
    }));
  }

  /** The `c`-th number at `t`. */
  at(t: number, c = 1): number {
    const { rows, speed } = this;
    if (t <= rows[0]![0]!) return rows[0]![c]!;
    let i = 1;
    while (i < rows.length && rows[i]![0]! <= t) i++;
    if (i === rows.length) return rows[i - 1]![c]!;
    const a = rows[i - 1]!, b = rows[i]!, h = b[0]! - a[0]!;
    return hermite((t - a[0]!) / h, a[c]!, speed[i - 1]![c]! * h, b[c]!, speed[i]![c]! * h);
  }
}

/** Where a hand is asked to be at a moment; what `at` means is up to whoever places it. */
export interface Stop<Place extends string = string> {
  t: number;
  at: Place;
  /** Drawn out of its well by so much (m). */
  down?: number;
  /** So far off the thing, to where the back of the hand looks (m), and how far the fingers are straightened, 0..1. */
  off?: number;
  open?: number;
  /** Shift and turn besides, as the place understands them (m, rad: pitch, yaw, roll). */
  p?: readonly [number, number, number];
  r?: readonly [number, number, number];
  /** How it passes: without stopping, coming to rest there, or driven home: it arrives fast and stops dead. */
  go?: 'flow' | 'still' | 'hit';
  /** The way from here to the next stop is a straight line. */
  rail?: boolean;
}

const D0 = new Vector3(), D1 = new Vector3(), W0 = new Vector3(), W1 = new Vector3(), VA = new Vector3(), VB = new Vector3(), WA = new Vector3(), WB = new Vector3(), T = new Vector3();
const q0 = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion();

/** The turn from `a` to `b` as an axis times its angle, in the frame of either. */
function between(a: Quaternion, b: Quaternion, out: Vector3): Vector3 {
  a.conjugateToRef(q0);
  q0.multiplyToRef(b, q0);
  const s = q0.w < 0 ? -1 : 1, n = Math.hypot(q0.x, q0.y, q0.z), k = n < 1e-7 ? 2 * s : (2 * s * Math.atan2(n, q0.w * s)) / n;
  return out.set(q0.x * k, q0.y * k, q0.z * k);
}
/** `q` turned on by an axis times its angle. */
function turnOn(q: Quaternion, w: Vector3, k: number): void {
  const x = w.x * k, y = w.y * k, z = w.z * k, a = Math.hypot(x, y, z), s = a < 1e-7 ? 0.5 : Math.sin(a / 2) / a;
  q1.set(x * s, y * s, z * s, Math.cos(a / 2));
  q.multiplyToRef(q1, q);
}

/**
 * A hand on its way through its stops. Every one of them is asked anew in every picture where it is by now, so a hand that goes to a weapon
 * that moves meanwhile gets there.
 */
export class Path<P extends string = string> {
  private readonly s: [HandPose, HandPose, HandPose, HandPose] = [new HandPose(), new HandPose(), new HandPose(), new HandPose()];

  constructor(readonly stops: readonly Stop<P>[]) {}

  /** Speed at the stop between two stretches (m/s and rad/s), as it is left (`out`) or reached. */
  private speed(i: number, a: HandPose | null, m: HandPose, b: HandPose | null, out: boolean, v: Vector3, w: Vector3): void {
    v.setAll(0);
    w.setAll(0);
    const { stops } = this, me = stops[i]!, before = stops[i - 1], next = stops[i + 1];
    if (!a || !b || !before || !next || me.go === 'still' || (me.go === 'hit' && out)) return;
    const h0 = me.t - before.t, h1 = next.t - me.t;
    m.p.subtractToRef(a.p, D0).scaleInPlace(1 / h0);
    b.p.subtractToRef(m.p, D1).scaleInPlace(1 / h1);
    if (me.go === 'hit') return void v.copyFrom(D0).scaleInPlace(1.7);
    // off a straight stretch it goes on straight, and turns only once it is clear
    if (before.rail) return void v.copyFrom(D0).scaleInPlace(1.15);
    if (me.rail) return void v.copyFrom(D1).scaleInPlace(0.8);
    v.copyFrom(D0).scaleInPlace(h1).addInPlace(T.copyFrom(D1).scaleInPlace(h0)).scaleInPlace(1 / (h0 + h1));
    const most = 2.4 * Math.min(D0.length(), D1.length()), is = v.length();
    if (is > most) v.scaleInPlace(most / is);
    between(a.q, m.q, W0).scaleInPlace(1 / h0);
    between(m.q, b.q, W1).scaleInPlace(1 / h1);
    w.copyFrom(W0).scaleInPlace(h1).addInPlace(T.copyFrom(W1).scaleInPlace(h0)).scaleInPlace(1 / (h0 + h1));
    const wild = 2.4 * Math.min(W0.length(), W1.length()), turn = w.length();
    if (turn > wild) w.scaleInPlace(wild / turn);
  }

  /** The hand at `t`. `place` says where a stop is now. */
  at(t: number, place: (s: Stop<P>, out: HandPose) => void, out: HandPose): HandPose {
    const { stops } = this, [a, m, n, b] = this.s;
    let i = 0;
    while (i < stops.length - 2 && stops[i + 1]!.t <= t) i++;
    const A = stops[i]!, B = stops[i + 1];
    if (!B || t <= A.t) {
      place(A, out);
      return out;
    }
    if (t >= B.t && i === stops.length - 2) {
      place(B, out);
      return out;
    }
    place(A, m);
    place(B, n);
    const first = i === 0 ? null : a, last = i + 2 >= stops.length ? null : b;
    if (first) place(stops[i - 1]!, first);
    if (last) place(stops[i + 2]!, last);
    const h = B.t - A.t, u = clamp((t - A.t) / h, 0, 1), v = 1 - u;
    this.speed(i, first, m, n, true, VA, WA);
    this.speed(i + 1, m, n, last, false, VB, WB);
    out.p.set(hermite(u, m.p.x, VA.x * h, n.p.x, VB.x * h), hermite(u, m.p.y, VA.y * h, n.p.y, VB.y * h), hermite(u, m.p.z, VA.z * h, n.p.z, VB.z * h));
    // the turn as the same curve on the ball of all turns (Kim, Kim and Shin 1995): from the first, by three shares of the way
    out.q.copyFrom(m.q);
    q2.copyFrom(m.q);
    turnOn(q2, WA, h / 3);
    const back = this.tail;
    back.copyFrom(n.q);
    turnOn(back, WB, -h / 3);
    between(q2, back, T);
    turnOn(out.q, WA, (h / 3) * (1 - v * v * v));
    turnOn(out.q, T, u * u * (3 - 2 * u));
    turnOn(out.q, WB, (h / 3) * u * u * u);
    out.q.normalize();
    // the fingers, and where the forearm would like to be
    const h0 = first ? A.t - stops[i - 1]!.t : 1, h1 = last ? stops[i + 2]!.t - B.t : 1;
    const one = (x: number | undefined, p: number, q: number, y: number | undefined): number =>
      hermite(u, p, x === undefined || A.go === 'still' ? 0 : calm((p - x) / h0, (q - p) / h, h0, h) * h, q, y === undefined || B.go === 'still' ? 0 : calm((q - p) / h, (y - q) / h1, h, h1) * h);
    for (let k = 0; k < ANGLES; k++) out.a[k] = one(first?.a[k], m.a[k]!, n.a[k]!, last?.a[k]);
    out.f.set(one(first?.f.x, m.f.x, n.f.x, last?.f.x), one(first?.f.y, m.f.y, n.f.y, last?.f.y), one(first?.f.z, m.f.z, n.f.z, last?.f.z));
    return out;
  }
  private readonly tail = new Quaternion();
}
