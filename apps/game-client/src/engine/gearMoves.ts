import { MEDS, PLATE, THROW_RECOVER, TORCH, type GearId, type HandThing, type ThrowId } from '@frontline/game-core';
import { Path, Track, type Stop } from './paths';

/**
 * What the hands do with everything that is not a weapon: grenades, bandages, medicine, plates.
 *
 * Things lead, hands follow: every thing has a way of its own, and a hand is where its grip on the thing says (blender/hands/grip.py), so
 * nothing floats and nothing slips through fingers. Times are seconds from the moment the rules begin with it (`GearSystem`), and what
 * counts happens when they say so: a grenade can go from `THROW_WINDUP` on, healing is done when `MEDS[…].time` is over, and the weapon
 * is up again before it may be fired. gearView.ts moves all of it.
 */

export type Three = readonly [number, number, number];

/**
 * Where something is. `gun`: where the hand would be on the weapon. `view`: `p` before the eyes (x right, y up, z ahead; m). `belt`: the
 * same, but always below the picture. `here`: where it was as this began. `arm`: on the left forearm, z to the hand, y up; `skin`: the
 * same, but `y` is over the top of whatever sleeve or skin there is, and square to it. `wrap`: where the
 * bandage is being laid on (`p`: off the arm, towards the hand). `R`, `L`: in the hollow of that hand. Anything else is a thing, one of
 * its parts, or a place on it: `m_drink`, `m_drink.tab`.
 */
export interface GearStop extends Stop<string> {
  /** How the hand is held there: a grip on that thing, or one of nobody's: ring, pinch, flat, cup, easy, fist. */
  as?: string;
  /** Which way the forearm points, elbow to wrist, as seen; without: as its grip likes it. */
  f?: Three;
}

/** One thing on its way. */
export interface ThingMove {
  /** The model, and which part of it if that goes its own way. */
  of: string;
  part?: string;
  path: Path<string>;
  /** Seen from when to when (s). */
  from: number;
  to: number;
  /** Turns of its parts about one of their axes (rad over time), and parts that have left it, from when on. */
  turns?: Readonly<Record<string, { about: 'x' | 'y' | 'z'; on: Track }>>;
  without?: Readonly<Record<string, number>>;
  /** How big it still is in its own directions: a roll that is used up, a compress that is pressed flat. */
  size?: { x?: Track; y?: Track; z?: Track };
  /** It turns about y as the bandage comes off it. */
  spins?: boolean;
  /** 0..1: how far it has laid itself round the arm it is put on (`skin`), with its far side. */
  bend?: Track;
}

export interface GearMove {
  /** Until the weapon is up again; an endless one is held as long as one likes. */
  len: number;
  /** How the weapon hangs meanwhile, besides how it is carried: shift x, y, z (m), turn pitch, yaw, roll (rad). */
  gun: Track;
  /** 0..1: how far that takes it off the eye. */
  off: Track;
  things: Readonly<Record<string, ThingMove>>;
  R: Path<string>;
  L: Path<string>;
  /** Who is placed after whom: things, `R` and `L`. */
  order: readonly string[];
  /** 0..1 over time: how much an arm may be bent, for what is done close to the body, and how much its elbow follows the hand. */
  bent?: { R?: Track; L?: Track };
  follow?: { R?: Track; L?: Track };
  /** What is heard, and what goes through the hands with it (rad/s: yaw, pitch, roll). */
  cues: readonly { t: number; key: string; vol: number; rate?: number; jolt?: Three }[];
  /** What leaves the hands: a thing or a part of one, how fast (m/s) and how it tumbles (rad/s), as seen. */
  falls: readonly { t: number; what: string; v: Three; w: Three; of: 'metal' | 'plastic' }[];
  /** The bandage that is laid round the arm. */
  band?: {
    which: Wrap;
    /** The roll is on its way to the arm (s). */
    from: number;
    /** How much of it lies there (0..1). */
    on: Track;
    /**
     * How far the hand with the roll leans over to the arm's far side (degrees). It goes over the arm and under it with the fingers outside, and
     * there it has to turn back and take the roll anew, as no wrist goes round an arm.
     */
    lean: Track;
    /** It is torn off the roll, and its end is laid down (s). */
    torn: number;
    /** A compress lies under it, so far from the wrist (m). */
    over?: number;
  };
}

/** The two bandages: white gauze, or a stretching one over a compress. */
export type Wrap = 'gauze' | 'elastic';

const DEG = Math.PI / 180;
/** Pitch, yaw and roll in degrees. */
const deg = (p: number, y = 0, r = 0): Three => [p * DEG, y * DEG, r * DEG];
/** How a hand lies whose fingers point one way while its back looks another, as one sees them. */
function lying(fingers: Three, back: Three): Three {
  const n = Math.hypot(...fingers), [zx, zy, zz] = fingers.map((v) => v / n) as [number, number, number], d = back[0] * zx + back[1] * zy + back[2] * zz;
  const y = [back[0] - d * zx, back[1] - d * zy, back[2] - d * zz], m = Math.hypot(...y), [yx, yy, yz] = y.map((v) => v / m) as [number, number, number];
  return [-Math.asin(zy), Math.atan2(zx, zz), Math.atan2(yz * zx - yx * zz, yy)];
}

/** Turned by so much (degrees) about an axis one sees, from how it lay: as a wrist turns about its forearm. */
function about(axis: Three, by: number, [p, y, r]: Three): Three {
  type Q = [number, number, number, number];
  const mul = ([ax, ay, az, aw]: Q, [bx, by_, bz, bw]: Q): Q => [aw * bx + ax * bw + ay * bz - az * by_, aw * by_ - ax * bz + ay * bw + az * bx, aw * bz + ax * by_ - ay * bx + az * bw, aw * bw - ax * bx - ay * by_ - az * bz];
  const half = (a: number): [number, number] => [Math.sin(a / 2), Math.cos(a / 2)], [sp, cp] = half(p), [sy, cy] = half(y), [sr, cr] = half(r), [sa, ca] = half(by * DEG), n = Math.hypot(...axis);
  const [X, Y, Z, W] = mul([(axis[0] / n) * sa, (axis[1] / n) * sa, (axis[2] / n) * sa, ca], mul(mul([0, sy, 0, cy], [sp, 0, 0, cp]), [0, 0, sr, cr]));
  return [Math.asin(Math.max(-1, Math.min(1, 2 * (W * X - Y * Z)))), Math.atan2(2 * (X * Z + W * Y), 1 - 2 * (X * X + Y * Y)), Math.atan2(2 * (X * Y + W * Z), 1 - 2 * (X * X + Z * Z))];
}

type More = Omit<GearStop, 't' | 'at'>;
const s = (t: number, at: string, o: More = {}): GearStop => ({ t, at, ...o });
const way = (...stops: GearStop[]): Path<string> => new Path<string>(stops);
/** Rows of time and value. */
const on = (...rows: (readonly [number, number])[]): Track => new Track(rows);

/** So long before the rules let it fire the weapon is where it belongs: a picture shows what was up to three steps ago. */
const LEAD = 0.052;
/** Where a weapon hangs while the hands have something else: at one's side, its muzzle down. */
export const HANGS = [0.07, -0.36, -0.05, 0.62, -0.12, -0.38] as const;
/** So long before that it begins to come up (s). */
const UP = 0.36;
/** The weapon sinks at once and is up again by `end`. */
const hangs = (end: number, down = 0.23): Track => new Track([[0, 0, 0, 0, 0, 0, 0], [down, ...HANGS], [end - LEAD - UP, ...HANGS], [end - LEAD, 0, 0, 0, 0, 0, 0]]);
const away = (end: number): Track => on([0, 0], [0.09, 1], [end - LEAD - 0.12, 1], [end - LEAD, 0]);
/** Forearms as they come into the picture from below, elbow to wrist. */
const FROM_L: Three = [0.5, 0.4, 0.77], FROM_R: Three = [-0.5, 0.4, 0.77];
/** Both hands back on the weapon while it comes up: the firing one takes it along, the other one goes to meet it. */
const backR = (end: number): GearStop[] => [s(end - LEAD - UP + 0.02, 'gun', { open: 0.6, off: 0.02 }), s(end - LEAD - UP + 0.09, 'gun')];
const backL = (end: number): GearStop[] => [s(end - LEAD - 0.15, 'gun', { open: 0.6, off: 0.025 }), s(end - LEAD - 0.07, 'gun')];
/** A hand that has nothing to do. */
const idle = (t: number, x: number, y: number, z: number, more: More = {}): GearStop => s(t, 'view', { p: [x, y, z], r: lying([-0.18 * Math.sign(x || 1), 0.25, 0.95], [0.55 * Math.sign(x || 1), 0.8, -0.2]), as: 'easy', ...more });

// ------------------------------------------------------------------------------------------------ grenades
/** The middle of the ring, from the head of its pin. */
const RINGS: Record<ThrowId, Three> = { frag: [-0.0294, -0.0008, 0], smoke: [-0.0294, -0.0008, 0], flash: [-0.0294, -0.0008, 0] };
const NADE: Record<ThrowId, string> = { frag: 'g_frag', smoke: 'g_smoke', flash: 'g_flash' };

/** Out of the pouch, the pin drawn, and held back beside the head until it goes. */
function ready(k: ThrowId): GearMove {
  const g = NADE[k], ring = RINGS[k], loose = k === 'frag' ? 0.36 : 99;
  return {
    len: Infinity, gun: new Track([[0, 0, 0, 0, 0, 0, 0], [0.18, ...HANGS]]), off: on([0, 0], [0.09, 1]),
    things: {
      [g]: {
        of: g, from: 0.05, to: 99, without: { pin: 0, lever: loose },
        path: way(
          s(0.07, 'belt', { p: [0.17, -0.3, 0.27], r: deg(10, -30, 10) }),
          s(0.19, 'view', { p: [0.052, -0.088, 0.4], r: deg(-10, -36, 4) }),
          s(0.235, 'view', { p: [0.052, -0.084, 0.4], r: deg(-10, -36, 4) }),
          s(0.275, 'view', { p: [0.068, -0.082, 0.392], r: deg(-12, -30, -4) }),
          s(0.52, 'view', { p: [0.2, -0.035, 0.36], r: deg(-34, -14, -20) }),
        ),
      },
      pin: {
        of: g, part: 'pin', from: 0.05, to: 0.42,
        path: way(s(0.235, `${g}.pin`), s(0.28, `${g}.pin`, { p: [-0.05, 0.004, -0.004] }), s(0.42, 'view', { p: [-0.13, -0.1, 0.4], r: deg(-20, -60, 30) })),
      },
    },
    R: way(s(0, 'gun'), s(0.075, g, { as: 'right', open: 0.7, off: 0.02 }), s(0.11, g, { as: 'right' }), s(0.6, g, { as: 'right' })),
    L: way(
      s(0, 'gun'),
      s(0.15, 'pin', { p: [ring[0] - 0.035, ring[1] + 0.02, ring[2]], as: 'ring', open: 0.6 }),
      s(0.2, 'pin', { p: ring, as: 'ring' }),
      s(0.42, 'pin', { p: ring, as: 'ring' }),
      s(0.62, 'view', { p: [-0.13, -0.125, 0.47], r: lying([0.25, 0.42, 0.87], [-0.6, 0.72, -0.2]), as: 'easy' }),
    ),
    order: [g, 'pin', 'L', 'R'],
    bent: { R: on([0.2, 0], [0.45, 0.8]) },
    follow: { R: on([0, 0.4], [0.5, 0.25]) },
    cues: [{ t: 0.24, key: 'pin', vol: 0.55, jolt: [0.25, -0.1, 0.3] }],
    falls: [{ t: 0.42, what: 'pin', v: [-0.5, 0.2, 0.1], w: [9, 4, 12], of: 'metal' }, ...(k === 'frag' ? [{ t: loose, what: `${g}.lever`, v: [0.5, 1.3, -0.1] as Three, w: [14, 3, 9] as Three, of: 'metal' as const }] : [])],
  };
}

/** Let go so long after the button (s): from here on the grenade flies by itself (gearFx.ts). */
export const LET_GO = 0.09;

/** From wherever it was held: over the shoulder, and the hand goes on down across. */
function thrown(k: ThrowId): GearMove {
  const g = NADE[k], end = THROW_RECOVER;
  return {
    len: end, gun: new Track([[0, ...HANGS], [0.2, ...HANGS], [end - LEAD, 0, 0, 0, 0, 0, 0]]), off: on([0, 1], [end - LEAD - 0.1, 1], [end - LEAD, 0]),
    things: {
      [g]: {
        of: g, from: 0, to: LET_GO, without: { pin: 0, lever: LET_GO * 0.6 },
        path: way(s(0, 'here'), s(LET_GO, 'view', { p: [0.075, 0.035, 0.56], r: deg(28, -20, 6) }), s(0.16, 'view', { p: [0.02, -0.1, 0.6], r: deg(70, -30, 20) })),
      },
      // (thrown at once, the pin is still in the other hand)
      pin: { of: g, part: 'pin', from: 0, to: 0.03, path: way(s(0, 'here'), s(0.1, 'here')) },
    },
    R: way(
      s(0, g, { as: 'right' }), s(LET_GO * 0.8, g, { as: 'right' }),
      s(0.15, 'view', { p: [0.02, -0.06, 0.58], r: lying([-0.35, -0.35, 0.87], [0.1, 0.9, 0.4]), as: 'easy' }),
      s(0.25, 'view', { p: [-0.05, -0.26, 0.46], r: lying([-0.5, -0.6, 0.6], [0.2, 0.6, 0.75]), as: 'easy' }),
      s(0.36, 'gun', { open: 0.5 }), s(0.41, 'gun'),
    ),
    L: way(s(0, 'here'), s(0.14, 'view', { p: [-0.15, -0.2, 0.42], r: lying([0.3, 0.2, 0.93], [-0.5, 0.8, 0]), as: 'easy' }), s(0.31, 'gun', { open: 0.5 }), s(0.37, 'gun')),
    order: [g, 'pin', 'L', 'R'],
    bent: { R: on([0, 0.8], [0.12, 0]) },
    follow: { R: on([0, 0.25], [0.3, 0.5]) },
    cues: [{ t: 0.03, key: 'throw', vol: 0.6 }],
    falls: [{ t: 0.03, what: 'pin', v: [-0.5, 0.2, 0.1], w: [9, 4, 12], of: 'metal' }, { t: LET_GO * 0.6, what: `${g}.lever`, v: [0.3, 1.4, 1.2], w: [16, 2, 8], of: 'metal' }],
  };
}

// ------------------------------------------------------------------------------------------------ medicine
function drink(): GearMove {
  const D = MEDS.drink.time, end = D + 0.25, can = 'm_drink';
  // from the side and above on to the lid: the first finger goes under the far end of the tab
  const tab = { r: lying([0.66, -0.3, 0.69], [-0.02, 0.95, -0.1]), as: 'pinch', f: FROM_L };
  return {
    len: end, gun: hangs(end), off: away(end),
    things: {
      [can]: {
        of: can, from: 0.06, to: 1.26,
        turns: { tab: { about: 'x', on: on([0.38, 0], [0.44, -1], [0.52, -0.1]) }, seal: { about: 'x', on: on([0.4, 0], [0.45, 1.1]) } },
        path: way(
          s(0.12, 'belt', { p: [0.18, -0.3, 0.28], r: deg(10, 20, 0) }),
          s(0.29, 'view', { p: [0.045, -0.108, 0.4], r: deg(-12, -6, 3) }),
          s(0.48, 'view', { p: [0.045, -0.104, 0.395], r: deg(-14, -4, 2) }),
          s(0.7, 'view', { p: [0.004, -0.1, 0.17], r: deg(-68, 0, 0) }),
          s(0.92, 'view', { p: [0, -0.078, 0.165], r: deg(-96, 0, 0) }),
          s(1.0, 'view', { p: [0.004, -0.086, 0.175], r: deg(-86, 0, 0) }),
          s(1.17, 'view', { p: [0.13, -0.15, 0.37], r: deg(-26, 14, -26) }),
          s(1.28, 'view', { p: [0.27, -0.24, 0.42], r: deg(-10, 20, -50) }),
        ),
      },
    },
    R: way(
      s(0, 'gun'), s(0.05, 'gun', { open: 0.3 }), s(0.13, can, { as: 'right', open: 0.7, off: 0.02 }), s(0.17, can, { as: 'right' }), s(1.23, can, { as: 'right' }),
      s(1.31, 'view', { p: [0.22, -0.27, 0.42], r: lying([0.2, -0.2, 0.95], [0.5, 0.8, 0]), as: 'easy', f: FROM_R }), ...backR(end + 0.08),
    ),
    L: way(
      s(0, 'gun'), s(0.03, 'gun', { open: 0.4 }),
      s(0.18, 'view', { p: [-0.13, -0.04, 0.42], r: lying([0.6, -0.1, 0.8], [-0.2, 0.95, 0.1]), as: 'easy', f: FROM_L, go: 'flow' }),
      s(0.3, `${can}.tab`, { ...tab, p: [-0.03, 0.045, 0.004], open: 0.4 }),
      s(0.37, `${can}.tab`, { ...tab, p: [0.001, 0.006, 0.011] }),
      s(0.44, `${can}.tab`, { ...tab, p: [0.001, 0.007, 0.011] }),
      s(0.51, `${can}.tab`, { ...tab, p: [-0.045, 0.045, 0.002], open: 0.5 }),
      s(0.66, 'view', { p: [-0.17, -0.27, 0.42], r: lying([0.3, 0.2, 0.93], [-0.5, 0.8, 0]), as: 'easy', f: FROM_L }),
      s(1.25, 'view', { p: [-0.13, -0.33, 0.42], r: lying([0.3, 0.2, 0.93], [-0.5, 0.8, 0]), as: 'easy', f: FROM_L }), ...backL(end),
    ),
    order: [can, 'L', 'R'],
    bent: { R: on([0.42, 0], [0.64, 1], [1.02, 1], [1.2, 0]) },
    cues: [{ t: 0.4, key: 'can_open', vol: 0.6, jolt: [0.1, -0.12, 0.1] }, { t: 0.68, key: 'gulp', vol: 0.5 }, { t: 0.8, key: 'gulp', vol: 0.5, rate: 0.96 }, { t: 0.92, key: 'gulp', vol: 0.45, rate: 1.05 }],
    falls: [{ t: 1.26, what: can, v: [1.5, -0.2, 0.5], w: [4, 3, -11], of: 'metal' }],
  };
}

function pills(): GearMove {
  const D = MEDS.pills.time, end = D + 0.25, jar = 'm_pills';
  // the wrist turns about its own forearm until the jar looks down on the other palm
  const arm: Three = [0.45, 0.25, 0.86], up = deg(-10, 8, 4), over = (by: number): Three => about(arm, by, up), left = { as: 'left', f: arm }, flip = { as: 'flip', f: arm };
  const hollow = { p: [0.058, -0.138, 0.4] as Three, r: lying([-0.78, 0.12, 0.6], [-0.05, -1, 0.1]), as: 'cup', f: [-0.62, 0.3, 0.72] as Three };
  const tablet = (n: number, out: number, x: number, y: number): ThingMove => {
    const there = { p: [x, y, 0.008 * n] as Three, r: deg(20 * n, 40 * n, 10) };
    return { of: 'tablet', from: out, to: 1.2, path: way(s(out, `${jar}.top`, { p: [x, 0.002, 0] }), s(out + 0.075, 'R', { ...there, go: 'hit' }), s(1.4, 'R', there)) };
  };
  return {
    len: end, gun: hangs(end), off: away(end),
    things: {
      [jar]: {
        of: jar, from: 0.06, to: 1.42,
        turns: { lid: { about: 'x', on: on([0.41, 0], [0.48, 2.1], [0.98, 2.1], [1.06, 0]) } },
        path: way(
          s(0.18, 'belt', { p: [-0.17, -0.3, 0.28], r: deg(10, -20, 0) }),
          s(0.36, 'view', { p: [-0.05, -0.09, 0.4], r: up }),
          s(0.5, 'view', { p: [-0.042, -0.08, 0.4], r: over(-12) }),
          s(0.64, 'view', { p: [0.006, -0.062, 0.4], r: over(-122) }),
          s(0.69, 'view', { p: [0.01, -0.068, 0.4], r: over(-132) }),
          s(0.75, 'view', { p: [0.006, -0.061, 0.4], r: over(-124) }),
          s(0.81, 'view', { p: [0.01, -0.066, 0.4], r: over(-133) }),
          s(0.98, 'view', { p: [-0.07, -0.1, 0.4], r: over(-10) }),
          s(1.08, 'view', { p: [-0.09, -0.12, 0.4], r: up }),
          s(1.4, 'belt', { p: [-0.18, -0.3, 0.28], r: deg(10, -20, 0) }),
        ),
      },
      a: tablet(1, 0.68, 0.007, -0.0105), b: tablet(-1, 0.8, -0.006, -0.0075),
    },
    L: way(
      s(0, 'gun'), s(0.03, 'gun', { open: 0.4 }), s(0.17, jar, { ...left, open: 0.7, off: 0.02 }), s(0.2, jar, left), s(0.39, jar, left), s(0.48, jar, flip), s(0.97, jar, flip), s(1.07, jar, left), s(1.38, jar, left),
      s(1.48, 'belt', { p: [-0.12, -0.3, 0.32], as: 'easy', f: FROM_L }), ...backL(end),
    ),
    R: way(
      s(0, 'gun'), s(0.05, 'gun', { open: 0.3 }), s(0.32, 'view', { ...hollow, p: [0.115, -0.2, 0.4] }), s(0.52, 'view', hollow), s(0.88, 'view', hollow),
      s(1.06, 'view', { p: [0.02, -0.1, 0.13], r: lying([-0.75, 0.25, 0.02], [0.1, -0.35, 0.93]), as: 'cup', f: [-0.6, 0.72, -0.35] }),
      s(1.19, 'view', { p: [0.014, -0.088, 0.12], r: lying([-0.75, 0.3, 0.02], [0.1, -0.2, 0.97]), as: 'cup', f: [-0.6, 0.72, -0.35] }),
      s(1.4, 'view', { p: [0.14, -0.27, 0.38], r: lying([-0.3, 0.1, 0.9], [0.4, 0.85, 0]), as: 'easy', f: FROM_R }), ...backR(end),
    ),
    order: [jar, 'L', 'R', 'a', 'b'],
    bent: { R: on([0.86, 0], [1.04, 1], [1.2, 1], [1.4, 0]) },
    follow: { L: on([0, 0.7], [0.12, 0.6], [1.4, 0.6], [1.6, 0.5]) },
    cues: [{ t: 0.44, key: 'cap', vol: 0.5 }, { t: 0.66, key: 'rattle', vol: 0.5 }, { t: 0.77, key: 'rattle', vol: 0.5, rate: 1.06 }, { t: 1.05, key: 'cap', vol: 0.45, rate: 0.92 }, { t: 1.22, key: 'gulp', vol: 0.5 }],
    falls: [],
  };
}

/** The first-aid pouch: zip, injector, into the forearm. */
function firstaid(): GearMove {
  const D = MEDS.firstaid.time, end = D + 0.25, bag = 'm_firstaid', pen = 'injector';
  const held = { p: [-0.055, -0.112, 0.4] as Three, r: deg(-24, 8, 0) };
  // the arm is held across, so that one sees where the needle goes
  const across = { p: [0.075, -0.115, 0.44] as Three, r: deg(-20, 44, 4) }, left = { as: 'left', f: [0.86, 0.22, 0.46] as Three };
  const zip = { r: lying([-0.62, -0.22, 0.75], [-0.05, 0.93, 0.36]), as: 'pinch', f: FROM_R }, stab = (y: number, x = 0.004, tilt = -4): More => ({ p: [x, y, -0.073], r: deg(4, -104, tilt) });
  return {
    len: end, gun: hangs(end), off: away(end),
    things: {
      [bag]: {
        of: bag, from: 0.06, to: 2.6,
        turns: { front: { about: 'x', on: on([0.54, 0], [0.9, -1.36], [2.14, -1.36], [2.34, 0]) } },
        path: way(s(0.2, 'belt', { p: [-0.15, -0.32, 0.3], r: deg(-10, -10, 0) }), s(0.42, 'view', held), s(1.18, 'view', held), s(1.5, 'view', across), s(2.06, 'view', across), s(2.3, 'view', { p: [-0.05, -0.12, 0.41], r: deg(-24, 14, 2) }), s(2.58, 'belt', { p: [-0.16, -0.32, 0.3], r: deg(-10, -10, 0) })),
      },
      [pen]: {
        of: pen, from: 0.06, to: 2.2, without: { cap: 1.44 },
        path: way(
          s(1.02, `${bag}.pen`), s(1.12, `${bag}.pen`, { p: [0.0, 0.055, -0.012] }), s(1.32, 'view', { p: [0.09, -0.045, 0.37], r: deg(-6, -20, -14) }), s(1.46, 'view', { p: [0.085, -0.04, 0.37], r: deg(-4, -20, -10) }),
          s(1.66, 'skin', stab(0.112, 0.012, -10)), s(1.75, 'skin', { ...stab(0.063), go: 'hit' }), s(2.02, 'skin', stab(0.063)),
          s(2.1, 'skin', stab(0.106, 0.02, -14)), s(2.22, 'view', { p: [0.17, -0.1, 0.4], r: deg(0, 0, -50) }),
        ),
      },
    },
    L: way(s(0, 'gun'), s(0.03, 'gun', { open: 0.4 }), s(0.18, bag, { as: 'left', open: 0.6, off: 0.02 }), s(0.22, bag, { as: 'left' }), s(1.18, bag, { as: 'left' }), s(1.5, bag, left), s(2.06, bag, left), s(2.3, bag, { as: 'left' }), s(2.56, bag, { as: 'left' }), ...backL(end)),
    R: way(
      s(0, 'gun'), s(0.05, 'gun', { open: 0.3 }),
      s(0.42, `${bag}.zip`, { ...zip, p: [0.03, 0.02, -0.01], open: 0.4 }), s(0.5, `${bag}.zip`, { ...zip, p: [0.006, 0.006, -0.004] }),
      s(0.68, bag, { p: [0.068, -0.02, -0.006], r: lying([-0.7, -0.1, 0.7], [0.4, 0.8, 0.45]), as: 'pinch', f: FROM_R }),
      s(0.86, 'view', { p: [0.05, -0.15, 0.35], r: lying([-0.6, 0.1, 0.8], [0.3, 0.9, 0.1]), as: 'easy', f: FROM_R }),
      s(1.0, pen, { as: 'right', open: 0.55, off: 0.018 }), s(1.06, pen, { as: 'right' }), s(1.38, pen, { as: 'right' }), s(1.48, pen, { as: 'press' }), s(2.16, pen, { as: 'press' }),
      s(2.28, `${bag}.front`, { p: [0.05, 0.1, -0.03], r: lying([-0.5, 0.3, 0.8], [0.3, 0.2, -0.9]), as: 'easy', f: FROM_R }),
      s(2.42, 'view', { p: [0.16, -0.24, 0.4], r: lying([-0.2, 0.1, 0.95], [0.4, 0.85, 0]), as: 'easy', f: FROM_R }), ...backR(end),
    ),
    order: [bag, 'L', pen, 'R'],
    follow: { L: on([0, 0.7], [0.15, 0.5], [1.2, 0.5], [1.5, 0.9], [2.1, 0.9], [2.4, 0.5]) },
    cues: [
      { t: 0.24, key: 'cloth', vol: 0.35 }, { t: 0.54, key: 'zip', vol: 0.6 }, { t: 1.06, key: 'cloth', vol: 0.25 }, { t: 1.44, key: 'cap', vol: 0.5 }, { t: 1.75, key: 'inject', vol: 0.65, jolt: [-0.25, 0.55, 0.2] }, { t: 2.3, key: 'cloth', vol: 0.3 },
    ],
    falls: [{ t: 1.44, what: `${pen}.cap`, v: [0.3, 0.9, 0.2], w: [6, 3, 10], of: 'plastic' }, { t: 2.2, what: pen, v: [1.4, 0.5, 0.7], w: [5, 2, -12], of: 'plastic' }],
  };
}

// ------------------------------------------------------------------------------------------------ bandages
/** The left arm across before one, as one looks at a watch: a loose fist, its back up. `p`: the middle of the palm. */
const HELD = { p: [0.118, -0.112, 0.425] as Three, r: lying([0.95, 0.05, 0.3], [-0.05, 0.84, -0.54]), as: 'fist', f: [0.95, 0.03, 0.31] as Three };
/** The flat right hand across that arm, over its top and away from one. */
const palm = (z: number, up = 0, x = 0): More => ({ p: [x, up, z], r: lying([-0.88, -0.05, -0.45], [-0.1, 1, -0.1]), as: 'flat', f: [-0.62, 0.3, 0.72] });

/** A roll that gets thinner from one moment to another. */
const rolled = (a: number, b: number): ThingMove['size'] => {
  const k = on([a, 1], [b, 0.56]);
  return { x: k, z: k };
};

/** Under the arm the hand opens, turns and takes the roll anew. */
const anew = (roll: string, t: number, as = 'right'): GearStop[] => [s(t - 0.065, roll, { as }), s(t, roll, { as, open: 0.4, off: 0.002 }), s(t + 0.065, roll, { as })];

function bandage(): GearMove {
  const D = MEDS.bandage.time, end = D + 0.25, roll = 'm_bandage';
  return {
    len: end, gun: hangs(end, 0.2), off: away(end),
    things: {
      [roll]: {
        of: roll, from: 0.06, to: 1.38, spins: true, size: rolled(0.4, 1.26),
        path: way(s(0.11, 'belt', { p: [0.2, -0.3, 0.3], r: deg(0, 0, -80) }), s(0.29, 'wrap', { p: [0.05, 0.01, 0] }), s(0.39, 'wrap'), s(1.29, 'wrap'), s(1.37, 'wrap', { p: [0.07, 0.05, 0] }), s(1.44, 'view', { p: [0.24, -0.16, 0.42], r: deg(0, 0, -90) })),
      },
    },
    L: way(s(0, 'gun'), s(0.04, 'gun', { open: 0.4 }), s(0.27, 'view', HELD), s(1.47, 'view', HELD), ...backL(end)),
    R: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.3 }), s(0.12, roll, { as: 'right', open: 0.7, off: 0.02 }), s(0.17, roll, { as: 'right' }), s(0.4, roll, { as: 'right' }), ...anew(roll, 0.98), s(1.26, roll, { as: 'thin' }), s(1.35, roll, { as: 'thin' }),
      s(1.43, 'skin', palm(-0.09, 0.024)), s(1.48, 'skin', palm(-0.1, 0.011)), s(1.5, 'skin', palm(-0.1, 0.011)), s(1.55, 'skin', palm(-0.06, 0.05, 0.03)), ...backR(end + 0.16),
    ),
    order: ['L', roll, 'R'],
    bent: { L: on([0, 0], [0.24, 1], [1.46, 1], [1.62, 0]), R: on([0.2, 0], [0.34, 0.7], [1.4, 0.7], [1.6, 0]) },
    follow: { L: on([0, 0.7], [0.22, 1], [1.46, 1], [1.62, 0.5]), R: on([0, 0.7], [0.3, 0.8], [1.45, 0.8], [1.6, 0.5]) },
    cues: [{ t: 0.3, key: 'cloth', vol: 0.35 }, { t: 0.44, key: 'wrap', vol: 0.4 }, { t: 0.86, key: 'wrap', vol: 0.4, rate: 1.05 }, { t: 1.3, key: 'tear', vol: 0.5, jolt: [0.2, 0.1, 0.25] }, { t: 1.48, key: 'pat', vol: 0.4, jolt: [0, 0.35, 0] }],
    falls: [{ t: 1.38, what: roll, v: [0.9, 0.1, 0.2], w: [3, 8, 2], of: 'plastic' }],
    band: { which: 'gauze', from: 0.1, on: on([0.37, 0], [0.47, 0.07], [1.18, 0.92], [1.28, 1]), torn: 1.3, lean: on([0.36, 40], [0.4, 43], [0.48, 80], [0.56, 100], [0.7, 110], [0.8, 110], [0.92, 82], [1.04, 80], [1.12, 58], [1.24, 24], [1.4, 24]) },
  };
}

/** The box: a compress on the wound, and a stretching bandage over it. */
function medkit(): GearMove {
  const D = MEDS.medkit.time, end = D + 0.25, box = 'm_medkit', roll = 'm_bandage', pad = 'compress';
  const open = { p: [-0.03, -0.125, 0.44] as Three, r: deg(-26, 5, 0) }, down = { p: [-0.12, -0.42, 0.36] as Three, r: deg(-6, -10, 8) };
  const lip = { r: lying([-0.2, -0.1, 0.95], [0.1, 0.97, 0.1]), as: 'pinch', f: FROM_R };
  // the compress by its right edge, the thumb behind it: so the fingers are on top once it lies on the arm
  const edge = { p: [0.041, 0, 0] as Three, r: lying([-0.9, 0.12, 0.35], [0.35, 0.4, -0.85]), as: 'pinch', f: FROM_R }, laid = (up: number): More => ({ p: [0, up, -0.078], r: deg(90, 0, 0) });
  return {
    len: end, gun: hangs(end), off: away(end),
    things: {
      [box]: {
        of: box, from: 0.06, to: 1.6,
        turns: { latch: { about: 'x', on: on([0.52, 0], [0.59, 1.05]) }, lid: { about: 'x', on: on([0.59, 0], [0.68, 0.6], [0.83, 1.88], [1.2, 1.86], [1.42, 0.1]) } },
        path: way(s(0.18, 'belt', { p: [-0.05, -0.36, 0.38], r: deg(-6, 0, 0) }), s(0.44, 'view', open), s(1.08, 'view', open), s(1.5, 'belt', down), s(1.6, 'belt', down)),
      },
      [pad]: {
        of: pad, from: 0.06, to: 3.5, size: { z: on([1.76, 1], [1.88, 0.42], [2.5, 0.3]) }, bend: on([1.68, 0], [1.88, 1]),
        path: way(
          s(1.0, `${box}.pad`, { r: deg(90, 0, 0) }), s(1.08, `${box}.pad`, { p: [0, 0.04, 0.01], r: deg(76, 0, 0) }), s(1.3, 'view', { p: [0.06, -0.05, 0.4], r: deg(8, -14, 6) }), s(1.56, 'view', { p: [0.045, -0.045, 0.4], r: deg(18, -10, 4) }),
          s(1.72, 'skin', { ...laid(0.0055), go: 'hit' }), s(1.78, 'skin', laid(0.005)), s(1.88, 'skin', laid(0.003)), s(2.5, 'skin', laid(0.0022)),
        ),
      },
      [roll]: {
        of: roll, from: 0.06, to: 3.78, spins: true, size: rolled(2.38, 3.56),
        path: way(
          s(1.46, `${box}.roll`, { r: deg(90, 0, 0) }), s(1.9, 'belt', { p: [0.14, -0.34, 0.34], r: deg(0, 0, -80) }), s(2.09, 'belt', { p: [0.14, -0.34, 0.34], r: deg(0, 0, -80) }), s(2.26, 'wrap', { p: [0.05, 0.02, 0] }), s(2.36, 'wrap'), s(3.59, 'wrap'), s(3.67, 'wrap', { p: [0.07, 0.05, 0] }),
          s(3.8, 'view', { p: [0.24, -0.16, 0.42], r: deg(0, 0, -90) }),
        ),
      },
    },
    L: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.4 }), s(0.18, box, { as: 'left', open: 0.6, off: 0.02 }), s(0.23, box, { as: 'left' }), s(1.4, box, { as: 'left' }), s(1.6, 'view', HELD), s(3.9, 'view', HELD),
      s(4.02, 'view', { ...HELD, p: [0.112, -0.1, 0.42], r: lying([0.95, 0.12, 0.28], [-0.1, 0.45, -0.88]) }), s(4.15, 'view', { ...HELD, p: [0.112, -0.105, 0.42], r: lying([0.95, 0.05, 0.3], [-0.05, 0.95, -0.3]) }), ...backL(end),
    ),
    R: way(
      s(0, 'gun'), s(0.05, 'gun', { open: 0.3 }),
      s(0.46, `${box}.latch`, { p: [0.01, 0.0, -0.02], r: lying([-0.45, 0.1, 0.88], [0.2, 0.95, 0]), as: 'pinch', open: 0.4, f: FROM_R }), s(0.54, `${box}.latch`, { p: [0.004, 0, -0.004], r: lying([-0.45, 0.1, 0.88], [0.2, 0.95, 0]), as: 'pinch', f: FROM_R }),
      s(0.61, `${box}.lid`, { p: [0.03, 0.002, -0.171], ...lip }), s(0.675, `${box}.lid`, { p: [0.03, 0.002, -0.171], ...lip, r: lying([-0.35, 0.4, 0.85], [0.2, 0.9, -0.4]) }), s(0.77, 'view', { p: [0.12, -0.075, 0.38], r: lying([-0.6, -0.1, 0.8], [0.2, 0.95, 0.2]), as: 'pinch', open: 0.6, f: FROM_R }),
      s(0.86, `${box}.pad`, { p: [0.09, 0.07, -0.02], r: lying([-0.8, -0.3, 0.5], [0.1, 0.9, 0.4]), as: 'pinch', open: 0.4, f: FROM_R }),
      s(0.98, pad, edge), s(1.63, pad, edge), s(1.78, 'skin', palm(-0.078, 0.028)), s(1.86, 'skin', palm(-0.078, 0.013)), s(1.89, 'skin', palm(-0.078, 0.013)), s(1.955, 'skin', palm(-0.066, 0.034, 0.03)),
      s(2.07, roll, { as: 'right', open: 0.6, off: 0.02 }), s(2.12, roll, { as: 'right' }), s(2.38, roll, { as: 'right' }), ...anew(roll, 2.86), s(3.56, roll, { as: 'thin' }), s(3.68, roll, { as: 'thin' }),
      s(3.77, 'skin', palm(-0.08, 0.05)), s(3.86, 'skin', palm(-0.08, 0.014)), s(3.96, 'skin', palm(-0.11, 0.014)), s(4.04, 'skin', palm(-0.07, 0.055, 0.05)), s(4.12, 'view', { p: [0.2, -0.24, 0.42], r: lying([-0.3, 0.1, 0.9], [0.4, 0.85, 0]), as: 'easy', f: FROM_R }), ...backR(end + 0.02),
    ),
    order: [box, 'L', roll, pad, 'R'],
    bent: { L: on([1.4, 0], [1.6, 1], [4.15, 1], [4.35, 0]), R: on([1.5, 0], [1.7, 0.7], [3.95, 0.7], [4.15, 0]) },
    follow: { L: on([0, 0.7], [0.2, 0.4], [1.4, 0.4], [1.58, 1], [4.15, 1], [4.35, 0.5]), R: on([0, 0.7], [0.4, 0.6], [1.9, 0.6], [2.1, 0.8], [3.9, 0.8], [4.15, 0.5]) },
    cues: [
      { t: 0.52, key: 'latch', vol: 0.55, jolt: [0.1, 0.1, 0] }, { t: 0.62, key: 'tin', vol: 0.35 }, { t: 1.0, key: 'cloth', vol: 0.35 }, { t: 1.4, key: 'tin', vol: 0.4 }, { t: 1.72, key: 'pat', vol: 0.4, jolt: [0, 0.3, 0] },
      ...[2.42, 2.8, 3.18].map((t, i) => ({ t, key: 'wrap', vol: 0.4, rate: 0.95 + 0.05 * i })), { t: 3.6, key: 'tear', vol: 0.5, jolt: [0.2, 0.1, 0.25] as Three }, { t: 3.85, key: 'pat', vol: 0.4, jolt: [0, 0.35, 0] },
    ],
    falls: [{ t: 3.78, what: roll, v: [0.9, 0.1, 0.2], w: [3, 8, 2], of: 'plastic' }],
    band: { which: 'elastic', from: 2.0, on: on([2.34, 0], [2.46, 0.06], [3.46, 0.95], [3.58, 1]), torn: 3.6, lean: on([2.32, 42], [2.36, 44], [2.48, 95], [2.64, 105], [2.8, 91], [3, 100], [3.13, 88], [3.2, 70], [3.3, 35], [3.38, 18], [3.7, 26]), over: 0.078 },
  };
}

// ------------------------------------------------------------------------------------------------ armour
/** A plate into the pocket of the vest one wears: pulled up by its edge, so that one sees where it goes. */
function plate(): GearMove {
  const D = PLATE.time, end = D + 0.25, vest = 'vest', slab = 'plate';
  // one stands with the left shoulder ahead: one looks into the pocket from its corner
  const up = { p: [-0.025, -0.142, 0.4] as Three, r: deg(-26, 24, -3) }, low = { p: [-0.02, -0.45, 0.38] as Three, r: deg(-14, 10, 0) };
  const rim = { p: [-0.05, 0.334, -0.004] as Three, r: deg(0, -17, 0), as: 'left', f: [0.62, 0.42, 0.66] as Three }, flat = { r: lying([-0.45, 0.12, 0.88], [0.05, 0.98, -0.2]), as: 'flat', f: FROM_R };
  return {
    len: end, gun: hangs(end, 0.2), off: away(end),
    things: {
      [vest]: {
        of: vest, from: 0.03, to: 1.7,
        turns: { front: { about: 'x', on: on([0.22, 0], [0.4, 0.13], [1.0, 0.13], [1.16, 0.02]) }, flap: { about: 'x', on: on([0.1, -1.6], [1.12, -1.6], [1.3, 1.5]) } },
        path: way(s(0.06, 'belt', low), s(0.32, 'view', up), s(1.02, 'view', up), s(1.12, 'view', { ...up, p: [-0.025, -0.158, 0.396] }), s(1.24, 'view', up), s(1.42, 'view', up), s(1.68, 'belt', low)),
      },
      [slab]: {
        of: slab, from: 0.06, to: 1.7,
        path: way(
          s(0.12, 'belt', { p: [0.24, -0.45, 0.36], r: deg(0, -10, -20) }), s(0.4, 'view', { p: [0.15, -0.085, 0.49], r: deg(-14, 4, -20) }), s(0.6, vest, { p: [0.004, 0.176, 0], r: deg(3, 0, -5) }), s(0.67, vest, { p: [0, 0.14, 0], rail: true }),
          s(0.94, vest, { p: [0, -0.09, 0], go: 'still' }), s(1.04, vest, { p: [0, -0.1, 0] }), s(1.12, vest, { p: [0, -0.172, 0], go: 'hit' }), s(2, vest, { p: [0, -0.172, 0] }),
        ),
      },
    },
    L: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.4 }), s(0.24, `${vest}.front`, { ...rim, open: 0.5, off: 0.02 }), s(0.33, `${vest}.front`, rim), s(1.06, `${vest}.front`, rim),
      s(1.22, 'view', { p: [-0.15, -0.17, 0.4], r: lying([0.6, 0.2, 0.75], [-0.4, 0.85, 0]), as: 'easy', f: FROM_L }), s(1.42, 'view', { p: [-0.15, -0.26, 0.38], r: lying([0.5, 0.2, 0.8], [-0.4, 0.85, 0]), as: 'easy', f: FROM_L }), ...backL(end),
    ),
    R: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.3 }), s(0.14, slab, { as: 'right', open: 0.6, off: 0.02 }), s(0.2, slab, { as: 'right' }), s(0.88, slab, { as: 'right' }),
      s(1.02, `${slab}.top`, { ...flat, p: [0.012, 0.028, 0] }), s(1.12, `${slab}.top`, { ...flat, p: [0.012, 0.018, 0] }),
      s(1.2, vest, { ...flat, p: [0.02, 0.055, -0.03] }), s(1.31, vest, { p: [0.02, 0.012, 0.024], r: lying([-0.5, -0.25, 0.83], [0, 0.95, 0.3]), as: 'flat', f: FROM_R }), s(1.38, vest, { p: [0.02, 0.006, 0.026], r: lying([-0.5, -0.28, 0.82], [0, 0.94, 0.32]), as: 'flat', f: FROM_R }),
      s(1.5, 'view', { p: [0.17, -0.24, 0.4], r: lying([-0.2, 0.1, 0.95], [0.4, 0.85, 0]), as: 'easy', f: FROM_R }), ...backR(end + 0.05),
    ),
    order: [vest, slab, 'L', 'R'],
    bent: { L: on([0.1, 0], [0.3, 0.6], [1.4, 0.6], [1.6, 0]), R: on([0.9, 0], [1.05, 0.7], [1.38, 0.7], [1.55, 0]) },
    follow: { L: on([0, 0.7], [0.3, 0.6], [1.3, 0.6], [1.6, 0.4]), R: on([0, 0.7], [0.2, 0.4], [0.9, 0.4], [1.04, 0.8], [1.38, 0.8], [1.6, 0.4]) },
    cues: [{ t: 0.36, key: 'velcro', vol: 0.4 }, { t: 0.42, key: 'cloth', vol: 0.3 }, { t: 0.7, key: 'slide', vol: 0.5 }, { t: 1.12, key: 'plate_in', vol: 0.75, jolt: [0, 0.9, 0.1] }, { t: 1.34, key: 'pat', vol: 0.55, jolt: [0, 0.4, 0] }],
    falls: [],
  };
}

// ------------------------------------------------------------------------------------------------ the lamp
/** Where the lamp in the hand is while the other hand sees to it, and which way its light points (as one sees it). */
const LAMP_AT: Three = [-0.03, -0.1, 0.37], LAMP_WAY: Three = [-0.42, 0.34, 0.84];
/** The turn of a thing whose y points that way, its thumb side up. */
const upright = ([x, y, z]: Three): Three => [Math.atan2(-y, Math.hypot(x, z)) + Math.PI / 2, Math.atan2(x, z), 0];
/** So far along the lamp, and so far above it. */
const onLamp = (along: number, over: number): Three => {
  const n = Math.hypot(...LAMP_WAY), [x, y, z] = LAMP_WAY.map((v) => v / n) as [number, number, number], h = Math.hypot(x, z);
  // (square to it, up)
  return [LAMP_AT[0] + x * along - (x * y * over) / h, LAMP_AT[1] + y * along + h * over, LAMP_AT[2] + z * along - (z * y * over) / h];
};
const HELD_LAMP: Three = [-0.168, -0.142, 0.4];
const lampUp = (t: number): GearStop => s(t, 'view', { p: HELD_LAMP, r: upright([0.015, 0.012, 1]) });
/** The palm of an open hand on it, its fingers across. */
const slap = { r: lying([-0.72, 0.1, 0.55], [-0.12, 0.95, -0.28]), as: 'flat', f: [-0.6, 0.35, 0.6] as Three };
/** The lamp is this thick at its head, and the palm lies so far from what it is on (m). */
const HEAD_R = 0.0243, PALM = 0.018;

/** The lamp has gone out: a look at it, twice the flat of the hand on its head, and it shines again. */
function knock(): GearMove {
  const [a, b] = [0.28, TORCH.meets.hand], D = TORCH.knock.hand, end = D + 0.18, hit = onLamp(0.05, HEAD_R + PALM), high = onLamp(0.05, HEAD_R + PALM + 0.085), dip = (t: number, d: number): GearStop => s(t, 'view', { p: [LAMP_AT[0], LAMP_AT[1] - d, LAMP_AT[2]], r: upright([LAMP_WAY[0], LAMP_WAY[1] - d * 5, LAMP_WAY[2]]) });
  return {
    len: end, gun: hangs(end + 0.05, 0.16), off: away(end),
    things: {
      torch: { of: 'torch', from: 0, to: end, path: way(lampUp(0), dip(0.17, 0), dip(a, 0), dip(a + 0.05, 0.016), dip(0.42, 0), dip(b, 0), dip(b + 0.05, 0.02), dip(b + 0.17, 0), lampUp(end - 0.06), lampUp(end)) },
    },
    L: way(s(0, 'torch', { as: 'left' }), s(end, 'torch', { as: 'left' })),
    R: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.4 }), s(0.18, 'view', { ...slap, p: high }), s(a, 'view', { ...slap, p: hit, go: 'hit' }), s(0.4, 'view', { ...slap, p: high }),
      s(b, 'view', { ...slap, p: hit, go: 'hit' }), s(b + 0.09, 'view', { ...slap, p: onLamp(0.05, HEAD_R + PALM + 0.04) }), s(end - 0.13, 'gun', { open: 0.5 }), s(end - 0.05, 'gun'),
    ),
    order: ['torch', 'L', 'R'],
    bent: { R: on([0.05, 0], [0.2, 0.7], [b + 0.1, 0.7], [end - 0.1, 0]) },
    cues: [{ t: a, key: 'lamp_hit', vol: 0.75, jolt: [0.1, 0.35, 0.1] }, { t: b, key: 'lamp_hit', vol: 0.85, rate: 1.06, jolt: [0.12, 0.45, 0.12] }],
    falls: [],
  };
}

/** The same for the light on a weapon: the left hand strikes it from above, where it sits. */
function rap(): GearMove {
  const [a, b] = [0.19, TORCH.meets.gun], end = TORCH.knock.gun + 0.18, up = { off: 0.085, open: 0.7 };
  return {
    len: end, gun: new Track([[0, 0, 0, 0, 0, 0, 0], [0.12, -0.03, 0.012, -0.02, -0.12, -0.06, 0.2], [a, -0.03, 0.012, -0.02, -0.12, -0.06, 0.2], [a + 0.04, -0.03, 0.002, -0.02, -0.07, -0.06, 0.17], [b, -0.03, 0.012, -0.02, -0.12, -0.06, 0.2], [b + 0.04, -0.03, 0, -0.02, -0.06, -0.06, 0.16], [end - LEAD, 0, 0, 0, 0, 0, 0]]),
    off: away(end), things: {},
    L: way(s(0, 'gun'), s(0.11, 'gun', up), s(a, 'gun', { off: 0.012, open: 0.8, go: 'hit' }), s(0.27, 'gun', up), s(b, 'gun', { off: 0.012, open: 0.8, go: 'hit' }), s(b + 0.1, 'gun', { off: 0.03, open: 0.6 }), s(end - 0.08, 'gun')),
    R: way(s(0, 'gun'), s(end, 'gun')),
    order: ['L', 'R'],
    cues: [{ t: a, key: 'lamp_hit', vol: 0.65, rate: 1.12, jolt: [0.1, 0.3, 0.1] }, { t: b, key: 'lamp_hit', vol: 0.75, rate: 1.18, jolt: [0.1, 0.4, 0.1] }],
    falls: [],
  };
}

/** A battery between two fingers. */
const pinched = { p: [0, -0.012, 0.052] as Three, r: [0.2, 0, 1.4] as Three };

/** Cap off, the empty one slides out and falls, a fresh one goes in, cap on. */
function cell(): GearMove {
  const D = TORCH.cell.hand, sits = D * TORCH.sits, end = D + 0.18, t = 'torch', c = 'fresh', grab = { r: lying([-0.72, 0.2, 0.5], [0.45, 0.85, 0.1]), as: 'pinch', f: FROM_R };
  // its end to the right hand, and lower than its head
  const at: Three = [-0.05, -0.115, 0.38], lies = upright([-0.86, 0.3, 0.4]), tip = upright([-0.62, 0.72, 0.3]), end3 = (d: number): Three => [0, d, 0];
  return {
    len: end, gun: hangs(end + 0.05), off: away(end),
    things: {
      [t]: {
        of: t, from: 0, to: end, without: { cap: 0.5 },
        path: way(lampUp(0), s(0.24, 'view', { p: at, r: lies }), s(0.5, 'view', { p: at, r: lies }), s(0.68, 'view', { p: [at[0], at[1] + 0.012, at[2]], r: tip }), s(0.86, 'view', { p: [at[0], at[1] + 0.012, at[2]], r: tip }), s(1.1, 'view', { p: at, r: lies }), s(sits, 'view', { p: at, r: lies }), s(sits + 0.03, 'view', { p: [at[0] - 0.006, at[1] + 0.002, at[2]], r: lies }), s(end - 0.24, 'view', { p: at, r: lies }), lampUp(end - 0.05), lampUp(end)),
      },
      cap: {
        of: t, part: 'cap', from: 0.5, to: end - 0.02,
        path: way(s(0.5, t, { p: end3(-0.075) }), s(0.58, t, { p: end3(-0.1) }), s(0.72, 'R', { p: [0.01, -0.02, 0.035], r: [0, 0, 1.4] }), s(sits + 0.05, 'R', { p: [0.01, -0.02, 0.035], r: [0, 0, 1.4] }), s(sits + 0.17, t, { p: end3(-0.095) }), s(sits + 0.22, t, { p: end3(-0.075) }), s(end, t, { p: end3(-0.075) })),
        turns: { cap: { about: 'y', on: on([sits + 0.22, 0], [sits + 0.42, 5]) } },
      },
      old: { of: 'cell', from: 0.66, to: 0.86, path: way(s(0.66, t, { p: end3(-0.045) }), s(0.72, t, { p: end3(-0.05) }), s(0.85, t, { p: end3(-0.135) }), s(0.9, t, { p: end3(-0.15) })) },
      [c]: {
        of: 'cell', from: 0.98, to: sits + 0.1,
        path: way(s(0.98, 'R', pinched), s(1.34, 'R', pinched), s(1.42, t, { p: end3(-0.128) }), s(1.5, t, { p: end3(-0.1) }), s(sits, t, { p: end3(-0.045), go: 'hit' }), s(2, t, { p: end3(-0.045) })),
      },
    },
    L: way(s(0, t, { as: 'left' }), s(end, t, { as: 'left' })),
    R: way(
      s(0, 'gun'), s(0.04, 'gun', { open: 0.4 }), s(0.2, t, { ...backOf(0.03), open: 0.5 }), s(0.26, t, backOf(0)), s(0.5, t, backOf(0)), s(0.58, t, backOf(-0.028)),
      s(0.86, 'view', { p: [0.15, -0.3, 0.33], r: lying([-0.1, -0.5, 0.85], [0.4, 0.8, 0.3]), as: 'pinch', f: FROM_R }), s(0.98, 'view', { p: [0.17, -0.36, 0.32], r: lying([-0.1, -0.5, 0.85], [0.4, 0.8, 0.3]), as: 'pinch', f: FROM_R }),
      s(1.32, 'view', { ...grab, p: [0.11, -0.165, 0.375] }), s(1.42, t, backOf(-0.075)), s(1.5, t, backOf(-0.05)), s(sits, t, { ...backOf(-0.004), go: 'hit' }), s(sits + 0.08, t, backOf(-0.05)),
      s(sits + 0.17, t, backOf(-0.022)), s(sits + 0.22, t, backOf(0)), s(sits + 0.42, t, backOf(0)), s(end - 0.13, 'gun', { open: 0.5 }), s(end - 0.05, 'gun'),
    ),
    order: [t, 'L', 'R', 'cap', 'old', c],
    bent: { R: on([0.05, 0], [0.2, 0.6], [0.6, 0.6], [0.86, 0], [1.1, 0], [1.4, 0.6], [sits + 0.4, 0.6], [end - 0.1, 0]) },
    cues: [{ t: 0.28, key: 'cap', vol: 0.45, rate: 0.85 }, { t: 0.7, key: 'slide', vol: 0.35, rate: 1.3 }, { t: 1.05, key: 'cloth', vol: 0.3 }, { t: sits, key: 'lamp_cell', vol: 0.6, jolt: [0.05, 0.2, 0] }, { t: sits + 0.24, key: 'cap', vol: 0.5, rate: 0.95 }],
    falls: [{ t: 0.85, what: 'old', v: [0.35, -0.5, 0.05], w: [6, 3, 11], of: 'metal' }],
  };
}
/** Two fingers and the thumb round the end of the lamp, so far beyond its cap. */
function backOf(d: number): More {
  return { p: [0, -0.092 + d, 0], r: [-1.35, 0, 0.5], as: 'pinch', f: FROM_R };
}

/** The battery of the light on the weapon: it slides in from the side, under the fingers of the left hand. */
function cellGun(): GearMove {
  const D = TORCH.cell.gun, sits = D * TORCH.sits, end = D + 0.18, G = [-0.05, 0.02, -0.03, -0.1, -0.1, 0.42] as const, c = 'fresh';
  return {
    len: end, gun: new Track([[0, 0, 0, 0, 0, 0, 0], [0.2, ...G], [sits, ...G], [sits + 0.05, -0.05, 0.026, -0.03, -0.13, -0.1, 0.4], [sits + 0.14, ...G], [end - LEAD, 0, 0, 0, 0, 0, 0]]), off: away(end),
    things: {
      old: { of: 'cell', from: 0.24, to: 0.36, path: way(s(0.24, 'L', pinched), s(0.4, 'L', pinched)) },
      [c]: { of: 'cell', from: 0.58, to: sits, path: way(s(0.58, 'L', pinched), s(sits, 'L', pinched)) },
    },
    L: way(
      s(0, 'gun'), s(0.1, 'gun', { off: 0.03, open: 0.6 }), s(0.24, 'gun', { off: 0.012, open: 0.35 }), s(0.36, 'view', { p: [-0.12, -0.17, 0.42], r: lying([0.35, -0.2, 0.9], [-0.6, 0.75, 0.1]), as: 'pinch', f: FROM_L }),
      s(0.58, 'view', { p: [-0.16, -0.37, 0.32], r: lying([0.2, -0.5, 0.85], [-0.5, 0.75, 0.3]), as: 'pinch', f: FROM_L }), s(sits - 0.14, 'gun', { off: 0.06, open: 0.35 }), s(sits, 'gun', { off: 0.01, open: 0.3, go: 'hit' }), s(sits + 0.14, 'gun', { off: 0.03, open: 0.6 }), s(end - 0.08, 'gun'),
    ),
    R: way(s(0, 'gun'), s(end, 'gun')),
    order: ['L', 'R', 'old', c],
    cues: [{ t: 0.24, key: 'slide', vol: 0.35, rate: 1.3 }, { t: 0.62, key: 'cloth', vol: 0.3 }, { t: sits, key: 'lamp_cell', vol: 0.6, rate: 1.1, jolt: [0.05, 0.2, 0] }],
    falls: [{ t: 0.36, what: 'old', v: [-0.4, -0.3, 0.1], w: [6, 3, 11], of: 'metal' }],
  };
}

// ------------------------------------------------------------------------------------------------ all of them
export type GearPhase = 'ready' | 'throw' | 'use';
const made = new Map<string, GearMove>();
const USES: Partial<Record<HandThing, () => GearMove>> = { drink, pills, firstaid, medkit, bandage, plate, knock, cell };
/** What one does to the light on a weapon instead of the lamp in the hand. */
const ON_GUN: Partial<Record<HandThing, () => GearMove>> = { knock: rap, cell: cellGun };

/** What the hands do with this now. */
export function gearMove(item: HandThing, phase: GearPhase, gun = false): GearMove | null {
  const key = `${item} ${phase}${gun ? ' gun' : ''}`;
  let m = made.get(key);
  if (!m) {
    m = item === 'frag' || item === 'smoke' || item === 'flash' ? (phase === 'ready' ? ready(item) : phase === 'throw' ? thrown(item) : undefined) : phase === 'use' ? ((gun && ON_GUN[item]) || USES[item])?.() : undefined;
    if (!m) return null;
    made.set(key, m);
  }
  return m;
}

/** Every movement there is, for whoever has to have all its things at hand. */
export const allMoves = (): GearMove[] => [
  ...(['frag', 'smoke', 'flash'] as const).flatMap((k) => [gearMove(k, 'ready')!, gearMove(k, 'throw')!]), ...(['bandage', 'firstaid', 'medkit', 'drink', 'pills', 'plate', 'knock', 'cell'] as const).map((k) => gearMove(k, 'use')!), ...(['knock', 'cell'] as const).map((k) => gearMove(k, 'use', true)!),
];
