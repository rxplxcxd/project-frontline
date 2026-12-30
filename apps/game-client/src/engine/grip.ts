import { Quaternion, Vector3 } from './babylon';
import { frame, fromTo } from './frames';

/**
 * How a hand closes round what it holds: the hand is laid against the thing, then every finger bends, joint after joint from the
 * knuckle to the tip, until it touches. So the same hand lies round a slim handguard, a thick pump, a raked grip and the other
 * hand on a pistol, and no fingertip ends up inside.
 *
 * All of this is measured in the weapon's own frame as a model sees it: +z is where the barrel points, +y up and +x to the left
 * (models are mirrored against the world).
 */

/** A bar. The hand lies against it (`up` points from the palm into it), the knuckles sit a little before its edge towards `side`. */
export interface Bar {
  hand: 'l' | 'r';
  /** A point of its axis; the middle finger's knuckle comes here along the bar. */
  at: Vector3;
  axis: Vector3;
  side: Vector3;
  up: Vector3;
  /** Its cross-sections, each from this place of the axis on (m from `at`): how far it reaches along `side` and along `up` (m). */
  cuts: Cut[];
  /** Where the outstretched fingers would point, and the palm face, in (axis, side, up). */
  reach: [number, number, number];
  palm: [number, number, number];
  /** How far before the edge the knuckles sit (m). */
  before: number;
  /** Where the first finger points when it rests beside the trigger instead of closing. */
  first?: Vector3;
  /** The thumb goes round the back at this place of the axis; there the bar begins at `back` and ends at `far`. */
  round?: { a: number; back: number; far: number };
}

interface Cut {
  a: number;
  slices: Slice[];
}

/** A slice across `up`, from u0 to u1: the bar fills it from s0 to s1. */
export interface Slice {
  s0: number;
  s1: number;
  u0: number;
  u1: number;
}

/** Joints of a body at rest, in the frame of the whole figure. */
export interface HandJoints {
  bone: Record<string, number>;
  parent: ArrayLike<number>;
  W: readonly Quaternion[];
  WP: readonly Vector3[];
}

export interface Held {
  /** Turns of the finger joints against the ones above them. */
  fingers: [number, Quaternion][];
  /** The hand joint's turn and place in the weapon's frame. */
  turn: Quaternion;
  at: Vector3;
}

/** Half a finger, half a thumb, and from the row of knuckles to the skin of the palm (m). */
const FINGER = 0.0085, THUMB = 0.0105, SKIN = 0.018;
/** How far the joints bend: knuckle, middle, end. A hand comes open; a thumb stands off then. */
const OPEN = { finger: [0, 0.15, 0.1], thumb: [-0.8, -0.35, -0.1], first: [-0.15, 0.04, 0.04] } as const;
const MOST = { finger: [1.45, 1.6, 0.85], thumb: [0.6, 0.8, 0.8], first: [0.5, 0.3, 0.25] } as const;
/** Length of the last bone (m). */
const TIP = { index: 0.024, middle: 0.026, ring: 0.025, pinky: 0.021, thumb: 0.029 } as const;
const STEP = 0.02;

const inTerms = (b: Bar, a: number, s: number, u: number): Vector3 => b.axis.scale(a).addInPlace(b.side.scale(s)).addInPlace(b.up.scale(u));

const cutAt = (cuts: readonly Cut[], a: number): Slice[] => {
  let c = cuts[0]!;
  for (const x of cuts) if (a >= x.a) c = x;
  return c.slices;
};

/** From a point to the skin of the bar; below zero inside. */
export function clearOf(b: Bar, p: Vector3): number {
  const d = p.subtract(b.at), s = Vector3.Dot(d, b.side), u = Vector3.Dot(d, b.up);
  let near = Infinity;
  for (const { s0, s1, u0, u1 } of cutAt(b.cuts, Vector3.Dot(d, b.axis))) {
    const x = Math.max(s0 - s, s - s1), y = Math.max(u0 - u, u - u1);
    near = Math.min(near, Math.hypot(Math.max(0, x), Math.max(0, y)) + Math.min(0, Math.max(x, y)));
  }
  return near;
}

export function closeOn(j: HandJoints, b: Bar): Held {
  const { bone, parent, W, WP } = j, which = b.hand, hand = bone[`hand_${which}`]!, from = (i: number) => WP[i]!.subtract(WP[hand]!);
  const along = from(bone[`middle_01_${which}`]!), across = WP[bone[`index_01_${which}`]!]!.subtract(WP[bone[`pinky_01_${which}`]!]!);
  const palm = Vector3.Cross(along, across).normalize();
  if (palm.y > 0) palm.scaleInPlace(-1); // at rest the palms face down
  // the hand as a whole: from how it hangs at rest to how it lies here
  const lay = frame(inTerms(b, ...b.reach), inTerms(b, ...b.palm), new Quaternion()).multiply(Quaternion.Inverse(frame(along, palm, new Quaternion())));
  const here0 = cutAt(b.cuts, 0), wide = Math.max(...here0.map((x) => x.s1)), low = Math.min(...here0.map((x) => x.u0));
  const at = b.at.add(inTerms(b, 0, wide - b.before, low - SKIN)).subtractInPlace(along.applyRotationQuaternion(lay)), here = (p: Vector3) => p.applyRotationQuaternion(lay).addInPlace(at);
  // the palm comes to rest on it: nearer or further until the first place touches
  const facing = palm.applyRotationQuaternion(lay), flat = ['index', 'middle', 'ring', 'pinky'].flatMap((n) => [1, 0.75, 0.5].map((k) => from(bone[`${n}_01_${which}`]!).scaleInPlace(k)));
  for (let i = 0; i < 12; i++) at.addInPlace(facing.scale(Math.min(...flat.map((p) => clearOf(b, here(p)))) - SKIN));

  const back = Quaternion.Inverse(lay), fingers: [number, Quaternion][] = [];
  for (const [name, len] of Object.entries(TIP)) {
    const js = [1, 2, 3].map((k) => bone[`${name}_0${k}_${which}`]!), p1 = from(js[0]!), d = [from(js[1]!).subtract(p1), from(js[2]!).subtract(from(js[1]!))];
    d.push(d[1]!.normalizeToNew().scaleInPlace(len));
    let above = W[parent[js[0]!]!]!;
    /** Joint k takes this turn against how it is at rest. */
    const put = (k: number, turn: Quaternion) => {
      const w = turn.multiply(W[js[k]!]!);
      fingers.push([js[k]!, Quaternion.Inverse(above).multiply(w).normalize()]);
      above = w;
    };

    if (name === 'thumb' && b.round) {
      // round the back and along the far side: every bone is turned outwards until it just touches
      const { a, back: s0, far } = b.round, ways: ((i: number) => Vector3)[] = [
        (i) => inTerms(b, a, s0 - 0.002 * i, 0),
        (i) => inTerms(b, a + 0.003, s0 + 0.03 - 0.001 * i, far + 0.002 * i),
        (i) => inTerms(b, a + 0.008, s0 + 0.07, far - 0.01 + 0.003 * i),
      ];
      let p = here(p1);
      ways.forEach((to, k) => {
        const l = d[k]!.length();
        for (let i = 0; i < 24; i++) {
          const v = b.at.add(to(i)).subtractInPlace(p).normalize(), next = p.add(v.scale(l));
          if (i < 23 && [0.35, 0.65, 1].some((q) => clearOf(b, p.add(v.scale(l * q))) < THUMB)) continue;
          put(k, fromTo(d[k]!, v.applyRotationQuaternion(back), new Quaternion()));
          p = next;
          break;
        }
      });
      continue;
    }

    const thumb = name === 'thumb', first = name === 'index' ? b.first : undefined, kind = thumb ? 'thumb' : first ? 'first' : 'finger', r = thumb ? THUMB : FINGER, a: number[] = [...OPEN[kind]];
    // the finger beside the trigger is turned that way first
    const aim = first ? fromTo(d[0]!, first.applyRotationQuaternion(back), new Quaternion()) : Quaternion.Identity(), e = d.map((v) => v.applyRotationQuaternion(aim));
    // a hinge: thumbs bend across the palm, the other fingers into it
    const hinge = Vector3.Cross(e[0]!, thumb ? palm.add(along.normalizeToNew().scaleInPlace(0.6)) : palm).normalize();
    /** Nothing from joint k on is nearer to the bar than half a finger. */
    const free = (k: number): boolean => {
      let p = p1, turn = 0;
      for (let i = 0; i < 3; i++) {
        turn += a[i]!;
        const v = e[i]!.applyRotationQuaternion(Quaternion.RotationAxis(hinge, turn)), next = p.add(v);
        if (i >= k && (clearOf(b, here(p.add(v.scale(0.55)))) < r || clearOf(b, here(next)) < r)) return false;
        p = next;
      }
      return true;
    };
    for (let k = 0; k < 3; k++) while (a[k]! + STEP <= MOST[kind][k]!) {
      a[k]! += STEP;
      if (free(k)) continue;
      a[k]! -= STEP;
      break;
    }
    let turn = 0;
    for (let k = 0; k < 3; k++) put(k, Quaternion.RotationAxis(hinge, (turn += a[k]!)).multiply(aim));
  }
  return { fingers, turn: lay.multiply(W[hand]!), at };
}

const LEFT = new Vector3(1, 0, 0), RIGHT = new Vector3(-1, 0, 0), UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, 1);

/** The handguard over the left palm: from below, thumb on the left, the fingers round to its right side. */
export const handguard = (z: number, parts: readonly Shape[], y: number): Bar => {
  const f = { at: new Vector3(0, 0, z), axis: AHEAD, side: RIGHT, up: UP }, slices = crossSection(parts, f, -0.03, 0.03);
  return { hand: 'l', ...f, cuts: [{ a: -1, slices: slices.length ? slices : [{ s0: -0.02, s1: 0.02, u0: y - 0.02, u1: y + 0.02 }] }], reach: [0.72, 0.62, 0.1], palm: [0, 0.42, 0.9], before: 0.021 };
};

/** How far the grips lean back (degrees from upright). The shotgun has none: there the hand goes round the neck of the stock. */
const RAKE: Record<string, number> = { kv7: 21, vx9: 17, sr3: 19, lr50: 19, p9: 13, m12: 55, field: 90, claw: 90, cane: 90 };
/** How thick a cut is, and how round a fist is in front (m). */
const CUT = 0.004, ROUND = 0.022;

/**
 * The grip in the right hand: palm on its right, three fingers round the front and up against the trigger guard, the first one
 * straight beside the trigger, the thumb round the back, under what stands out there.
 */
export function pistolGrip(id: string, grip: Vector3, parts: readonly Shape[]): Bar {
  const rake = ((RAKE[id] ?? 18) * Math.PI) / 180, f = { axis: new Vector3(0, Math.cos(rake), Math.sin(rake)), side: new Vector3(0, -Math.sin(rake), Math.cos(rake)), up: LEFT };
  const seen: Cut[] = [];
  // of what is further away (the magazine, the end of the stock) the hand knows nothing
  for (let a = -0.08; a < 0.1; a += CUT) seen.push({ a, slices: crossSection(parts, { at: grip, ...f }, a, a + CUT, -0.075, a > 0.01 ? 0.1 : 0.05) });
  const most = (s: Slice[], of: (x: Slice) => number) => (s.length ? Math.max(...s.map(of)) : -Infinity), body = seen.filter((c) => c.slices.length && Math.abs(c.a) < 0.012);
  if (!body.length) seen.push({ a: 0, slices: [{ s0: -0.025, s1: 0.025, u0: -0.015, u1: 0.015 }] }), body.push(seen.at(-1)!);
  const front = Math.max(...body.map((c) => most(c.slices, (x) => x.s1))), back = -Math.max(...body.map((c) => most(c.slices, (x) => -x.s0)));
  const guard = seen.find((c) => c.a > 0 && most(c.slices, (x) => x.s1) > front + 0.014)?.a ?? 0.03, tang = seen.find((c) => c.a > 0 && -most(c.slices, (x) => -x.s0) < back - 0.008)?.a ?? 0.05;
  // as high as the guard over the middle finger and the thumb behind the grip allow
  const up = Math.max(-0.012, Math.min(guard - FINGER - 0.001, tang - THUMB - 0.016));
  const cuts = seen.filter((c) => c.slices.length).map((c, i) => ({ a: i ? c.a - up : -1, slices: c.slices }));
  const a = Math.min(0.02, tang - up - THUMB - 0.001);
  return {
    hand: 'r', at: grip.add(f.axis.scale(up)), ...f, cuts,
    // the hand comes level or a little from below, as the forearm does: not square to a grip that leans
    reach: [Math.min(1, Math.tan(rake + 0.09)), 1, -0.1], palm: [0, 0.1, 1], before: 0.012,
    first: new Vector3(0, Math.sin(0.24), Math.cos(0.24)), round: { a, back, far: most(cutAt(cuts, a), (x) => x.u1) },
  };
}

/** The left hand over the right one on a pistol: a finger lower, palm on the left, fingers over the ones that are there, the thumb along the frame. */
export function otherHand(r: Bar): Bar {
  const { a, far } = r.round!, down = 0.02, front = Math.max(...cutAt(r.cuts, 0).map((x) => x.s1)) + 2 * FINGER + 0.001, side = far + 2 * FINGER + 0.001;
  // what is there already is a fist below the frame, round in front as fists are, and a thumb on the left
  const fist = (left: number): Slice[] => Array.from({ length: Math.ceil((left + side) / CUT) }, (_, i) => {
    const u0 = i * CUT - left, u1 = Math.min(side, u0 + CUT), out = Math.max(0, (u0 < 0 ? -u0 : u1) - (side - ROUND));
    return { s0: -0.045, s1: front - ROUND + Math.sqrt(Math.max(0, ROUND * ROUND - out * out)), u0, u1 };
  });
  const cuts = r.cuts.map((c, i) => ({
    a: i ? c.a + down : -1,
    slices: c.a < a + THUMB ? fist(c.a > a - THUMB ? far + 2 * THUMB : side) : c.slices.map(({ s0, s1, u0, u1 }) => ({ s0, s1, u0: -u1, u1: -u0 })),
  }));
  return { hand: 'l', at: r.at.subtract(r.axis.scale(down)), axis: r.axis, side: r.side, up: RIGHT, cuts, reach: [-0.22, 0.92, 0.3], palm: [0, -0.3, 0.95], before: 0.018 };
}

export interface Shape {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}

/** How thick a slice of a cross-section is (m). */
const SLICE = 0.004;

/** How far a weapon reaches along `side`, slice by slice along `up`, between two places of the axis (m from `at`), as far as it lies between s0 and s1. */
export function crossSection(parts: readonly Shape[], f: Pick<Bar, 'at' | 'axis' | 'side' | 'up'>, a0: number, a1: number, s0 = -Infinity, s1 = Infinity): Slice[] {
  const rows = new Map<number, Slice>(), put = (s: number, u: number) => {
    if (s < s0 || s > s1) return;
    const k = Math.floor(u / SLICE), r = rows.get(k);
    if (r) (r.s0 = Math.min(r.s0, s)), (r.s1 = Math.max(r.s1, s));
    else rows.set(k, { s0: s, s1: s, u0: k * SLICE, u1: (k + 1) * SLICE });
  };
  const { at, axis, side, up } = f, of = (p: ArrayLike<number>, i: number, v: Vector3) => (p[i]! - at.x) * v.x + (p[i + 1]! - at.y) * v.y + (p[i + 2]! - at.z) * v.z;
  for (const { positions: p, indices: n } of parts)
    for (let t = 0; t < n.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const i = n[t + e]! * 3, j = n[t + ((e + 1) % 3)]! * 3, a = of(p, i, axis), da = of(p, j, axis) - a;
        // the piece of the edge between the two places
        let k0 = 0, k1 = 1;
        if (Math.abs(da) < 1e-6) {
          if (a < a0 || a > a1) continue;
        } else {
          const x = (a0 - a) / da, y = (a1 - a) / da;
          (k0 = Math.max(0, Math.min(x, y))), (k1 = Math.min(1, Math.max(x, y)));
          if (k0 > k1) continue;
        }
        const s = of(p, i, side), u = of(p, i, up), ds = of(p, j, side) - s, du = of(p, j, up) - u, steps = Math.max(1, Math.ceil((Math.hypot(du, s0 > -1 ? ds : 0) * (k1 - k0)) / (SLICE / 2)));
        for (let q = 0; q <= steps; q++) {
          const k = k0 + ((k1 - k0) * q) / steps;
          put(s + ds * k, u + du * k);
        }
      }
  return [...rows.values()].filter((r) => r.s1 - r.s0 > 0.002).sort((x, y) => x.u0 - y.u0);
}
