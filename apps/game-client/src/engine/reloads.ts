import { reloadLength, WEAPONS, type ReloadWay, type WeaponDef } from '@frontline/game-core';
import { Path, Track, type Stop } from './paths';

/**
 * What the hands do to load each weapon, and to work a bolt or a pump after a shot.
 *
 * The rules say when the old magazine is out, when the hand has the next one, when that one sits and when the bolt goes home
 * (`WeaponDef.beats`). Everything here is written round these moments, so what one sees, what one hears and what counts cannot drift apart.
 * The hand leads: the magazine hangs on it for as long as it is held (engine/viewmodel.ts), nothing moves by itself but what falls.
 *
 * Times are seconds of the plain weapon; a fitted magazine stretches or shrinks a movement evenly.
 */

type Three = readonly [number, number, number];

/** Where a hand can be. Shifts and turns of `rest`, `mag`, `shell` and `bolt` are the weapon's own, those of `pouch` the viewer's (x right, y up, z ahead). */
export type Place =
  /** Where it holds the weapon when nothing is done with it. */
  | 'rest'
  /** On the magazine, wherever along its way (`down`). */
  | 'mag'
  /** At the belt, below every picture: `p` is where the magazine or shell is then. */
  | 'pouch'
  /** Holding a shell that lies at `p`. */
  | 'shell'
  /** On what lets the bolt go or moves it; `down` says how far it is pulled back (share of its way). */
  | 'bolt';

type S = Stop<Place>;

export interface Movement {
  len: number;
  /** When what is brought is home. */
  seat: number;
  /** How the weapon is held meanwhile, besides how it is carried: shift x, y, z (m), turn pitch, yaw, roll (rad). */
  gun: Track;
  /** 0..1: how far that takes it off the eye. */
  off: Track;
  left: Path<Place>;
  right: Path<Place> | null;
  /** Where the left elbow is kept while the hand is somewhere special, so that no arm lies before one's eyes: which way from the shoulder, and how much (0..1). */
  elbow: { to: Three; on: Track } | null;
  /** Bolt, slide or pump, 0 forward .. 1 back, its handle, 0 down .. 1 up, and the handle that is pulled, 0 .. 1. */
  bolt: Track | null;
  lift: Track | null;
  charge: Track | null;
  /** What the left hand works with, and from when to when it has it. */
  thing: 'mag' | 'shell' | 'port';
  has: readonly (readonly [number, number])[];
  /** When the old magazine falls out by itself. 0: it is taken out by hand. */
  falls: number;
  /** When something strikes the weapon, and what that does to it (rad/s: yaw, pitch, roll). */
  blows: readonly (readonly [t: number, yaw: number, pitch: number, roll: number])[];
}

/** What a weapon is made of, as far as hands are concerned. */
export interface Works {
  /** Bolt, slide or pump: its way (m), how far its handle turns up (rad). */
  travel: number;
  lift: number;
  /** The way of the handle that is pulled (m). */
  pull: number;
  /** The way a magazine leaves its well, and how much of it is inside (m). */
  way: Three;
  deep: number;
  /** What the hand at `bolt` moves along with. */
  rides: 'gun' | 'charge' | 'bolt';
  /** It stays open after the last round. */
  opens: boolean;
  /** Who works it after a shot. */
  cycle: 'self' | 'pump' | 'hand';
}
export const WORKS: Record<string, Works> = {
  kv7: { travel: 0.068, lift: 0, pull: 0, way: [0, -1, 0], deep: 0.056, rides: 'gun', opens: true, cycle: 'self' },
  vx9: { travel: 0.052, lift: 0, pull: 0.05, way: [0, -1, 0], deep: 0.052, rides: 'charge', opens: false, cycle: 'self' },
  sr3: { travel: 0.084, lift: 0, pull: 0.045, way: [0, -1, 0], deep: 0.056, rides: 'charge', opens: true, cycle: 'self' },
  p9: { travel: 0.036, lift: 0, pull: 0, way: [0, -0.9717, -0.2361], deep: 0.104, rides: 'bolt', opens: true, cycle: 'self' },
  lr50: { travel: 0.1, lift: 1.05, pull: 0, way: [0, -1, 0], deep: 0.049, rides: 'bolt', opens: true, cycle: 'hand' },
  m12: { travel: 0.072, lift: 0, pull: 0, way: [0, -1, 0], deep: 0, rides: 'bolt', opens: true, cycle: 'pump' },
};

/** The moments of the rules, in seconds. */
interface Beats {
  out: number;
  fetch: number;
  seat: number;
  bolt: number;
  end: number;
}

const at = (t: number, place: Place, more: Omit<S, 't' | 'at'> = {}): S => ({ t, at: place, ...more });
/** Fingers off the weapon. */
const leave = (t: number, off = 0.016): S[] => [at(0, 'rest'), at(t, 'rest', { open: 0.6, off })];
/** A magazine that sits is let go: the fingers open and clear it on the side the hand came from (`by`), then it goes away to the left. */
const release = (t: number, sec: number, by: Three = [-0.009, 0, -0.017]): S[] => [
  at(t, 'mag', { go: 'still' }), at(t + sec * 0.5, 'mag', { open: 0.6, off: 0.004, p: by }), at(t + sec, 'mag', { open: 0.6, off: 0.022, p: [by[0] - 0.04, by[1] * 2, by[2] * 2] }),
];
/** The way a hand that lies under a magazine comes off it. */
const UNDER: Three = [-0.008, -0.022, 0];
/** Back on it, and there to stay. */
const home = (t: number, end: number, off = 0.036): S[] => [at(t - 0.1, 'rest', { open: 0.7, off }), at(t, 'rest', { go: 'still' }), at(end, 'rest')];
/** Takes the old magazine and draws it down its well. */
const draw = (b: Beats, deep: number, sec: number): S[] => [
  at(b.out - 0.085, 'mag', { open: 0.85, off: 0.042 }), at(b.out - 0.028, 'mag', { go: 'still' }), at(b.out, 'mag', { go: 'still', rail: true }), at(b.out + sec, 'mag', { down: deep }),
];
/** From below to the mouth of the well, in, and home with a blow. */
const bring = (b: Beats, deep: number, sec: number, askew: Three = [0.1, 0, 0.08]): S[] => [
  at(b.seat - sec * 1.9, 'mag', { down: deep + 0.045, p: [0.012, -0.004, -0.012], r: askew }), at(b.seat - sec, 'mag', { down: deep, rail: true }), at(b.seat, 'mag', { go: 'hit' }),
];
/** How far off the eye: up quickly, back in time to aim again when it is done. A shot goes where the picture before it looked, and at thirty a second that one shows what was up to 50 ms ago. */
const away = (b: Beats, up = 0.17, back = 0.42): Track => new Track([[0, 0], [up, 1], [b.end - back, 1], [b.end - 0.052, 0], [b.end, 0]]);
/** At rest, through these, and at rest again. */
const held = (end: number, ...rows: number[][]): Track => new Track([[0, 0, 0, 0, 0, 0, 0], ...rows, [end, 0, 0, 0, 0, 0, 0]]);
/** Held open by what was shot last, and running home at `t` within a few hundredths of a second. */
const shut = (t: number, end: number, from = 1, sec = 0.042): Track => new Track([[0, from], [t, from], [t + sec, 0], [end, 0]]);

/** Where the belt is, as seen: below every picture, also one held upright. `turn`: how a thing lies there against how it will lie in the weapon. */
const BELT: Three = [-0.1, -0.5, 0.2], TIPPED: Three = [0.62, 0.1, 0.22];
/** Low and out before the chest, as far ahead as the hand: the forearm comes in from the lower corner of the picture. */
const LOW: Three = [0.68, -0.64, 0.36];

type Way = (b: Beats) => Omit<Movement, 'len' | 'seat'>;
const none = { right: null, elbow: null, bolt: null, lift: null, charge: null, falls: 0, thing: 'mag' as const };

const MOVES: Record<string, Partial<Record<ReloadWay, Way>>> = {
  kv7: {
    // canted before the chest, the well to the left hand
    half: (b) => ({
      ...none,
      gun: held(b.end - 0.06, [0.2, -0.045, 0.056, 0.036, -0.28, -0.14, -0.6], [b.out + 0.06, -0.046, 0.046, 0.038, -0.26, -0.15, -0.56], [b.fetch - 0.16, -0.05, 0.06, 0.042, -0.33, -0.17, -0.69],
        [b.seat - 0.07, -0.048, 0.057, 0.042, -0.33, -0.15, -0.66], [b.seat + 0.045, -0.046, 0.068, 0.04, -0.36, -0.14, -0.62], [b.seat + 0.2, -0.04, 0.054, 0.034, -0.28, -0.12, -0.52]),
      off: away(b),
      left: new Path([
        ...leave(0.05), ...draw(b, 0.085, 0.13), at(b.fetch - 0.11, 'pouch', { p: BELT, r: TIPPED }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.058, 0.085),
        ...release(b.seat + 0.05, 0.09), ...home(b.end - 0.16, b.end),
      ]),
      has: [[b.out - 0.028, b.fetch - 0.05], [b.fetch - 0.05, b.seat]],
      blows: [[b.out, 0.05, 0.12, 0.1], [b.seat, 0, -0.42, -0.2]],
    }),
    // it is flicked aside while the empty one falls, and the bolt goes home under the ball of the thumb
    empty: (b) => ({
      ...none,
      gun: held(b.end - 0.08, [0.14, -0.03, 0.044, 0.028, -0.2, -0.12, -0.5], [b.out + 0.02, -0.036, 0.06, 0.032, -0.3, -0.09, -0.26], [b.out + 0.2, -0.048, 0.06, 0.042, -0.32, -0.16, -0.68],
        [b.seat - 0.07, -0.048, 0.057, 0.042, -0.33, -0.15, -0.66], [b.seat + 0.045, -0.046, 0.068, 0.04, -0.36, -0.14, -0.6], [b.bolt - 0.09, -0.04, 0.062, 0.03, -0.28, -0.14, -0.5],
        [b.bolt + 0.05, -0.03, 0.058, 0.03, -0.25, -0.08, -0.4], [b.bolt + 0.2, -0.03, 0.044, 0.026, -0.2, -0.09, -0.36]),
      off: away(b, 0.15, 0.48),
      left: new Path([
        ...leave(0.05, 0.03), at(0.15, 'rest', { open: 0.6, off: 0.03, p: [-0.085, -0.05, -0.01] }), at(b.fetch - 0.09, 'pouch', { p: BELT, r: TIPPED, open: 0.5 }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.058, 0.08),
        ...release(b.seat + 0.045, 0.09), at(b.bolt - 0.12, 'bolt', { open: 0.35, off: 0.062 }), at(b.bolt, 'bolt', { go: 'hit' }),
        at(b.bolt + 0.045, 'bolt', { go: 'still' }), at(b.bolt + 0.13, 'bolt', { open: 0.4, off: 0.045 }), ...home(b.end - 0.18, b.end),
      ]),
      bolt: shut(b.bolt, b.end),
      falls: b.out,
      has: [[b.fetch - 0.03, b.seat]],
      blows: [[b.out, 0.25, -0.1, 0.45], [b.seat, 0, -0.45, -0.2], [b.bolt, 0.4, 0, 0.35]],
    }),
  },
  vx9: {
    // high and quick, the muzzle up, hardly turned
    half: (b) => ({
      ...none,
      gun: held(b.end - 0.05, [0.16, -0.032, 0.07, -0.014, -0.36, -0.07, -0.24], [b.out + 0.05, -0.032, 0.062, -0.014, -0.33, -0.07, -0.22], [b.fetch - 0.14, -0.036, 0.074, -0.016, -0.4, -0.09, -0.31],
        [b.seat - 0.06, -0.036, 0.072, -0.016, -0.4, -0.08, -0.3], [b.seat + 0.04, -0.034, 0.083, -0.016, -0.43, -0.08, -0.26], [b.seat + 0.15, -0.03, 0.066, -0.012, -0.33, -0.06, -0.22]),
      off: away(b, 0.15, 0.38),
      left: new Path([
        ...leave(0.04), ...draw(b, 0.08, 0.11), at(b.fetch - 0.1, 'pouch', { p: BELT, r: [0.78, 0, 0.2] }), at(b.fetch, 'pouch', { p: BELT, r: [0.78, 0, 0.2] }), ...bring(b, 0.054, 0.075),
        ...release(b.seat + 0.035, 0.08), ...home(b.end - 0.15, b.end),
      ]),
      has: [[b.out - 0.028, b.fetch - 0.05], [b.fetch - 0.05, b.seat]],
      blows: [[b.out, 0.05, 0.16, 0.06], [b.seat, 0, -0.55, -0.15]],
    }),
    // nothing holds its bolt open: at the end two fingers draw the handle back and let it go
    empty: (b) => ({
      ...none,
      gun: held(b.end - 0.06, [0.13, -0.03, 0.062, -0.01, -0.3, -0.08, -0.3], [b.out + 0.02, -0.032, 0.076, -0.014, -0.42, -0.05, -0.1], [b.out + 0.17, -0.036, 0.074, -0.016, -0.4, -0.09, -0.31],
        [b.seat - 0.06, -0.036, 0.072, -0.016, -0.4, -0.08, -0.3], [b.seat + 0.04, -0.034, 0.083, -0.016, -0.43, -0.08, -0.24], [b.bolt - 0.17, -0.03, 0.05, 0.008, -0.2, -0.1, -0.26],
        [b.bolt - 0.02, -0.03, 0.048, -0.012, -0.22, -0.12, -0.3], [b.bolt + 0.06, -0.026, 0.046, 0.004, -0.18, -0.08, -0.22]),
      off: away(b, 0.13, 0.44),
      left: new Path([
        ...leave(0.04, 0.03), at(0.12, 'rest', { open: 0.6, off: 0.03, p: [-0.085, -0.05, -0.01] }), at(b.fetch - 0.08, 'pouch', { p: BELT, r: [0.78, 0, 0.2], open: 0.5 }), at(b.fetch, 'pouch', { p: BELT, r: [0.78, 0, 0.2] }), ...bring(b, 0.054, 0.072),
        ...release(b.seat + 0.035, 0.08), at(b.bolt - 0.24, 'bolt', { open: 0.5, off: 0.034, p: [0, 0, 0.03] }),
        at(b.bolt - 0.165, 'bolt', { go: 'still', rail: true }), at(b.bolt - 0.025, 'bolt', { down: 1, go: 'still' }), at(b.bolt + 0.05, 'bolt', { down: 1.15, open: 0.45, off: 0.02 }), ...home(b.end - 0.16, b.end),
      ]),
      charge: new Track([[0, 0], [b.bolt - 0.165, 0], [b.bolt - 0.025, 1], [b.bolt, 1], [b.bolt + 0.035, 0], [b.end, 0]]),
      bolt: new Track([[0, 0], [b.bolt - 0.165, 0], [b.bolt - 0.025, 1], [b.bolt, 1], [b.bolt + 0.035, 0], [b.end, 0]]),
      falls: b.out,
      has: [[b.fetch - 0.03, b.seat]],
      blows: [[b.out, 0.15, -0.15, 0.3], [b.seat, 0, -0.55, -0.15], [b.bolt - 0.03, 0, 0.12, -0.1], [b.bolt + 0.03, -0.08, -0.25, 0.2]],
    }),
  },
  sr3: {
    // long and heavy: its butt stays where it is, the well only leans over; a slap from below makes sure
    half: (b) => ({
      ...none,
      gun: held(b.end - 0.06, [0.24, -0.034, 0.062, 0.03, -0.2, -0.13, -0.5], [b.out + 0.07, -0.034, 0.052, 0.03, -0.17, -0.14, -0.47], [b.fetch - 0.18, -0.04, 0.074, 0.034, -0.25, -0.16, -0.62],
        [b.seat - 0.09, -0.04, 0.07, 0.034, -0.24, -0.15, -0.59], [b.seat + 0.05, -0.038, 0.08, 0.034, -0.27, -0.14, -0.56], [b.seat + 0.13, -0.038, 0.072, 0.034, -0.24, -0.14, -0.56],
        [b.seat + 0.24, -0.036, 0.08, 0.03, -0.26, -0.13, -0.5], [b.seat + 0.36, -0.026, 0.048, 0.02, -0.17, -0.1, -0.36]),
      off: away(b, 0.2, 0.44),
      left: new Path([
        ...leave(0.07), ...draw(b, 0.085, 0.16), at(b.fetch - 0.13, 'pouch', { p: BELT, r: TIPPED }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.058, 0.1),
        at(b.seat + 0.04, 'mag', { go: 'still' }), at(b.seat + 0.12, 'mag', { open: 0.6, off: 0.012, down: 0.06 }), at(b.seat + 0.19, 'mag', { open: 0.4, down: 0.022, go: 'hit' }), at(b.seat + 0.23, 'mag', { open: 0.4, down: 0.024 }),
        ...home(b.end - 0.16, b.end),
      ]),
      has: [[b.out - 0.028, b.fetch - 0.06], [b.fetch - 0.06, b.seat]],
      blows: [[b.out, 0.04, 0.12, 0.08], [b.seat, 0, -0.3, -0.14], [b.seat + 0.19, 0, -0.26, -0.06]],
    }),
    // the bolt is let go with the handle over the butt
    empty: (b) => ({
      ...none,
      gun: held(b.end - 0.08, [0.2, -0.03, 0.056, 0.024, -0.19, -0.13, -0.5], [b.out + 0.04, -0.032, 0.068, 0.03, -0.27, -0.1, -0.3], [b.out + 0.26, -0.04, 0.074, 0.034, -0.25, -0.16, -0.62],
        [b.seat - 0.09, -0.04, 0.07, 0.034, -0.24, -0.15, -0.59], [b.seat + 0.05, -0.038, 0.082, 0.034, -0.28, -0.14, -0.54], [b.bolt - 0.27, -0.008, 0.002, 0.15, -0.13, -0.15, -0.34],
        [b.bolt - 0.03, -0.01, -0.002, 0.13, -0.17, -0.16, -0.38], [b.bolt + 0.06, -0.012, 0.004, 0.14, -0.12, -0.12, -0.3]),
      off: away(b, 0.18, 0.52),
      left: new Path([
        ...leave(0.06, 0.03), at(b.fetch - 0.1, 'pouch', { p: BELT, r: TIPPED, open: 0.5 }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.058, 0.095),
        ...release(b.seat + 0.05, 0.08, UNDER), at(b.seat + 0.19, 'mag', { open: 0.6, off: 0.036, p: [-0.09, 0.05, -0.03] }), at(b.bolt - 0.33, 'bolt', { open: 0.6, off: 0.03, p: [-0.045, 0.012, -0.01] }), at(b.bolt - 0.24, 'bolt', { open: 0.4, off: 0.01 }),
        at(b.bolt - 0.2, 'bolt', { go: 'still', rail: true }), at(b.bolt - 0.03, 'bolt', { down: 1, go: 'still' }), at(b.bolt + 0.05, 'bolt', { down: 1.05, open: 0.6, off: 0.02, p: [-0.03, 0.012, 0] }), at(b.bolt + 0.23, 'rest', { open: 0.6, off: 0.03, p: [-0.09, 0, -0.14] }), ...home(b.end - 0.18, b.end, 0.05),
      ]),
      elbow: { to: LOW, on: new Track([[0, 0], [b.seat + 0.12, 0], [b.bolt - 0.24, 1], [b.bolt + 0.06, 1], [b.end - 0.16, 0], [b.end, 0]]) },
      bolt: shut(b.bolt, b.end),
      charge: new Track([[0, 0], [b.bolt - 0.2, 0], [b.bolt - 0.03, 1], [b.bolt, 1], [b.bolt + 0.05, 0], [b.end, 0]]),
      falls: b.out,
      has: [[b.fetch - 0.04, b.seat]],
      blows: [[b.out, 0.1, -0.06, 0.2], [b.seat, 0, -0.3, -0.14], [b.bolt - 0.03, 0, 0.1, 0], [b.bolt + 0.04, 0, -0.24, 0.12]],
    }),
  },
  lr50: {
    // laid on its side before the chest; five long rounds are heavy
    half: (b) => ({
      ...none,
      gun: held(b.end - 0.08, [0.3, -0.05, 0.034, 0.036, -0.11, -0.2, -0.8], [b.out + 0.09, -0.05, 0.022, 0.036, -0.08, -0.21, -0.76], [b.fetch - 0.2, -0.055, 0.04, 0.042, -0.15, -0.23, -0.9],
        [b.seat - 0.1, -0.055, 0.036, 0.042, -0.14, -0.22, -0.87], [b.seat + 0.06, -0.052, 0.046, 0.042, -0.17, -0.21, -0.82], [b.seat + 0.28, -0.035, 0.024, 0.024, -0.08, -0.13, -0.46]),
      off: away(b, 0.24, 0.5),
      left: new Path([
        ...leave(0.08), ...draw(b, 0.075, 0.17), at(b.fetch - 0.15, 'pouch', { p: BELT, r: TIPPED }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.052, 0.11),
        ...release(b.seat + 0.07, 0.11, UNDER), ...home(b.end - 0.2, b.end),
      ]),
      has: [[b.out - 0.028, b.fetch - 0.07], [b.fetch - 0.07, b.seat]],
      blows: [[b.out, 0.03, 0.1, 0.06], [b.seat, 0, -0.26, -0.12]],
    }),
    // its bolt stands open behind the last shot: the right hand drives it home
    empty: (b) => ({
      ...none,
      gun: held(b.end - 0.1, [0.26, -0.045, 0.034, 0.034, -0.12, -0.18, -0.7], [b.out + 0.05, -0.048, 0.044, 0.036, -0.2, -0.16, -0.5], [b.out + 0.3, -0.055, 0.04, 0.042, -0.15, -0.23, -0.9],
        [b.seat - 0.1, -0.055, 0.036, 0.042, -0.14, -0.22, -0.87], [b.seat + 0.06, -0.052, 0.046, 0.042, -0.17, -0.21, -0.8], [b.bolt - 0.5, -0.024, 0.012, 0.0, -0.02, -0.05, -0.2],
        [b.bolt - 0.12, -0.02, 0.01, 0.014, 0.0, -0.04, -0.2], [b.bolt + 0.03, -0.018, 0.004, 0.008, 0.03, -0.03, -0.04], [b.bolt + 0.2, -0.012, 0.004, 0.004, 0.01, -0.02, -0.06]),
      off: away(b, 0.22, 0.42),
      left: new Path([
        ...leave(0.08, 0.03), at(b.fetch - 0.12, 'pouch', { p: BELT, r: TIPPED, open: 0.5 }), at(b.fetch, 'pouch', { p: BELT, r: TIPPED }), ...bring(b, 0.052, 0.1),
        ...release(b.seat + 0.06, 0.09, UNDER), ...home(b.bolt - 0.52, b.end),
      ]),
      right: new Path([
        at(0, 'rest'), at(b.bolt - 0.76, 'rest'), at(b.bolt - 0.69, 'rest', { open: 0.9, off: 0.008 }), at(b.bolt - 0.62, 'rest', { open: 0.85, off: 0.05, p: [0.02, 0.02, 0] }), at(b.bolt - 0.5, 'bolt', { down: 1, open: 0.5, off: 0.034 }), at(b.bolt - 0.42, 'bolt', { down: 1, go: 'still' }),
        at(b.bolt + 0.02, 'bolt', { go: 'still' }), at(b.bolt + 0.1, 'bolt', { open: 0.55, off: 0.03 }), at(b.bolt + 0.22, 'rest', { open: 0.85, off: 0.05, p: [0.02, 0.01, 0] }), at(b.bolt + 0.29, 'rest', { open: 0.9, off: 0.01 }), at(b.bolt + 0.36, 'rest', { go: 'still' }), at(b.end, 'rest'),
      ]),
      bolt: new Track([[0, 1], [b.bolt - 0.4, 1], [b.bolt - 0.13, 0], [b.end, 0]]),
      lift: new Track([[0, 1], [b.bolt - 0.13, 1], [b.bolt, 0], [b.end, 0]]),
      falls: b.out,
      has: [[b.fetch - 0.04, b.seat]],
      blows: [[b.out, 0.08, -0.05, 0.14], [b.seat, 0, -0.26, -0.12], [b.bolt - 0.14, 0, 0.14, 0], [b.bolt, 0, 0.1, 0.3]],
    }),
  },
  p9: {
    // up before the face, the foot of the grip to the other hand
    half: (b) => ({
      ...none,
      gun: held(b.end - 0.05, [0.14, -0.03, 0.09, -0.02, -0.34, -0.06, -0.5], [b.out + 0.05, -0.032, 0.082, -0.02, -0.32, -0.07, -0.5], [b.fetch - 0.1, -0.04, 0.1, -0.024, -0.4, -0.08, -0.64],
        [b.seat - 0.05, -0.04, 0.097, -0.024, -0.4, -0.07, -0.62], [b.seat + 0.035, -0.038, 0.112, -0.022, -0.44, -0.07, -0.56], [b.seat + 0.14, -0.026, 0.076, -0.018, -0.28, -0.04, -0.4]),
      off: away(b, 0.13, 0.34),
      left: new Path([
        ...leave(0.035, 0.022), at(b.out - 0.055, 'mag', { open: 0.7, off: 0.03 }), at(b.out - 0.02, 'mag', { go: 'still' }), at(b.out, 'mag', { go: 'still', rail: true }), at(b.out + 0.115, 'mag', { down: 0.112 }),
        at(b.fetch - 0.08, 'pouch', { p: BELT, r: [0.9, 0, 0.3] }), at(b.fetch, 'pouch', { p: BELT, r: [0.9, 0, 0.3] }), ...bring(b, 0.106, 0.08, [0.14, 0, 0.1]),
        ...release(b.seat + 0.03, 0.08, UNDER), ...home(b.end - 0.13, b.end, 0.03),
      ]),
      has: [[b.out - 0.02, b.fetch - 0.04], [b.fetch - 0.04, b.seat]],
      blows: [[b.out, 0, 0.25, 0.1], [b.seat, 0, -0.9, -0.2]],
    }),
    // the whole hand over the slide, back a little and let go
    empty: (b) => ({
      ...none,
      gun: held(b.end - 0.06, [0.11, -0.028, 0.08, -0.02, -0.32, -0.05, -0.4], [b.out + 0.02, -0.03, 0.094, -0.02, -0.42, 0, -0.14], [b.out + 0.14, -0.04, 0.1, -0.024, -0.4, -0.08, -0.64],
        [b.seat - 0.05, -0.04, 0.097, -0.024, -0.4, -0.07, -0.62], [b.seat + 0.035, -0.038, 0.11, -0.022, -0.44, -0.07, -0.54], [b.bolt - 0.08, -0.034, 0.02, 0.004, -0.1, -0.12, -0.34],
        [b.bolt - 0.01, -0.034, 0.018, -0.012, -0.08, -0.12, -0.34], [b.bolt + 0.05, -0.028, 0.02, 0.006, -0.12, -0.06, -0.24]),
      off: away(b, 0.11, 0.38),
      left: new Path([
        ...leave(0.03, 0.03), at(b.fetch - 0.07, 'pouch', { p: BELT, r: [0.9, 0, 0.3], open: 0.5 }), at(b.fetch, 'pouch', { p: BELT, r: [0.9, 0, 0.3] }), ...bring(b, 0.106, 0.078, [0.14, 0, 0.1]),
        ...release(b.seat + 0.025, 0.05, UNDER), at(b.seat + 0.11, 'mag', { open: 0.6, off: 0.036, p: [-0.09, 0.05, 0] }), at(b.bolt - 0.12, 'bolt', { down: 1, open: 0.5, off: 0.04 }), at(b.bolt - 0.065, 'bolt', { down: 1, go: 'still', rail: true }),
        at(b.bolt - 0.01, 'bolt', { down: 1.16, go: 'still' }), at(b.bolt + 0.05, 'bolt', { down: 1.7, open: 0.55, off: 0.02 }), at(b.bolt + 0.12, 'bolt', { down: 1.5, open: 0.6, off: 0.03, p: [-0.09, -0.03, 0] }), ...home(b.end - 0.13, b.end, 0.034),
      ]),
      elbow: { to: LOW, on: new Track([[0, 0], [b.seat + 0.075, 0], [b.bolt - 0.08, 1], [b.bolt + 0.04, 1], [b.end - 0.1, 0], [b.end, 0]]) },
      bolt: new Track([[0, 1], [b.bolt - 0.065, 1], [b.bolt - 0.01, 1.16], [b.bolt, 1.16], [b.bolt + 0.034, 0], [b.end, 0]]),
      falls: b.out,
      has: [[b.fetch - 0.03, b.seat]],
      blows: [[b.out, 0.1, -0.2, 0.4], [b.seat, 0, -0.9, -0.2], [b.bolt - 0.012, 0, 0.2, 0], [b.bolt + 0.03, 0, 0.55, 0.15]],
    }),
  },
};

/** The shotgun lies on its side with its belly to the hand for as long as shells go in: shift and turn. */
const BELLY = [-0.05, 0.056, 0.03, -0.2, -0.1, -1.4];
const lean = (t: number, y: number, pitch: number, roll: number): number[] => [t, BELLY[0]!, BELLY[1]! + y, BELLY[2]!, BELLY[3]! + pitch, BELLY[4]!, BELLY[5]! + roll];
/** Where a shell waits at the belt, and where the hand is between two of them. */
const SHELLS: Three = [-0.05, -0.44, 0.225], ON_ITS_WAY: Omit<S, 't' | 'at'> = { p: [-0.05, -0.12, -0.09], r: [-0.3, 0.1, 0], open: 0.4 };
/** Up behind the port, in, home, and down again. */
const push = (b: Beats): S[] => [
  at(b.seat - 0.105, 'shell', { p: [-0.006, -0.074, -0.078], r: [-0.42, 0, 0] }), at(b.seat - 0.05, 'shell', { p: [0, -0.047, -0.036], r: [-0.26, 0, 0] }), at(b.seat, 'shell', { p: [0, -0.026, 0.012], r: [-0.06, 0, 0], go: 'hit' }),
  at(b.end - 0.03, 'shell', { p: [-0.02, -0.078, -0.05], r: [-0.3, 0, 0], open: 0.4 }), at(b.end, 'shell', ON_ITS_WAY),
];
const blow = (b: Beats): Movement['blows'] => [[b.seat, 0.02, -0.24, -0.12]];
MOVES.m12 = {
  half: (b) => ({
    ...none,
    thing: 'shell',
    gun: new Track([[0, 0, 0, 0, 0, 0, 0], [0.2, ...BELLY], lean(b.seat - 0.05, -0.004, 0.02, 0.02), lean(b.seat + 0.05, 0.007, -0.025, 0.02), [b.end, ...BELLY]]),
    off: new Track([[0, 1], [b.end, 1]]),
    left: new Path([...leave(0.045), at(b.fetch, 'pouch', { p: SHELLS, r: [0.5, 0, 0], go: 'still' }), ...push(b)]),
    elbow: { to: LOW, on: new Track([[0, 0], [b.fetch, 1], [b.end, 1]]) },
    has: [[b.fetch - 0.012, b.seat + 0.012]],
    blows: blow(b),
  }),
  next: (b) => ({
    ...none,
    thing: 'shell',
    gun: new Track([[0, ...BELLY], lean(b.seat - 0.05, -0.004, 0.02, 0.02), lean(b.seat + 0.05, 0.007, -0.025, 0.02), [b.end, ...BELLY]]),
    off: new Track([[0, 1], [b.end, 1]]),
    left: new Path([at(0, 'shell', ON_ITS_WAY), at(b.fetch, 'pouch', { p: SHELLS, r: [0.5, 0, 0], go: 'still' }), ...push(b)]),
    elbow: { to: LOW, on: new Track([[0, 1], [b.end, 1]]) },
    has: [[b.fetch - 0.012, b.seat + 0.012]],
    blows: blow(b),
  }),
  // the first one of an empty weapon goes in through the port on its right, from below round to the other side, and the pump closes on it
  empty: (b) => ({
    ...none,
    thing: 'port',
    gun: held(b.end, [0.2, -0.07, 0.04, 0.05, -0.17, -0.04, 0.42], [b.seat - 0.05, -0.072, 0.036, 0.05, -0.15, -0.03, 0.46], [b.seat + 0.05, -0.07, 0.04, 0.05, -0.17, -0.04, 0.4], [b.bolt - 0.08, -0.03, 0.022, 0.02, -0.08, -0.02, 0.15], [b.bolt + 0.03, -0.016, 0.012, 0.024, 0, 0, 0.05]),
    off: new Track([[0, 1], [b.end, 1]]),
    left: new Path([
      ...leave(0.04, 0.03), at(b.fetch, 'pouch', { p: SHELLS, r: [0.3, 0, -0.4], go: 'still' }), at(b.seat - 0.12, 'shell', { p: [0.06, -0.03, -0.006], r: [0.05, 0, -0.35] }), at(b.seat, 'shell', { p: [0.026, 0.009, -0.008], go: 'hit' }),
      at(b.seat + 0.06, 'shell', { p: [0.045, -0.03, 0], open: 0.35 }), at(b.bolt - 0.14, 'rest', { open: 0.7, off: 0.034 }), at(b.bolt - 0.085, 'rest', { go: 'still' }), at(b.end, 'rest'),
    ]),
    bolt: new Track([[0, 1], [b.bolt - 0.08, 1], [b.bolt, 0], [b.end, 0]]),
    has: [[b.fetch - 0.012, b.seat + 0.02]],
    blows: [[b.seat, 0.12, -0.1, -0.15], [b.bolt, 0, 0.22, -0.1]],
  }),
};

const made = new Map<string, Movement>();
/** How a weapon is loaded that way. */
export function movementOf(def: WeaponDef, way: ReloadWay): Movement {
  const id = MOVES[def.id] ? def.id : def.perShellReload ? 'm12' : 'kv7', key = `${id} ${way}`, had = made.get(key);
  if (had) return had;
  const plain = WEAPONS[id]!, b = plain.beats[way] ?? plain.beats.half, len = reloadLength(plain, way);
  const m = { len, seat: b.seat * len, ...(MOVES[id]![way] ?? MOVES[id]!.half!)({ out: b.out * len, fetch: b.fetch * len, seat: b.seat * len, bolt: b.bolt * len, end: len }) };
  made.set(key, m);
  return m;
}

/** What the hands do after a shot, where no spring does it for them. */
export interface Cycle {
  len: number;
  gun: Track;
  right: Path<Place> | null;
  bolt: Track;
  lift: Track | null;
  /** When the empty case flies. */
  throws: number;
  blows: Movement['blows'];
  /** When it is heard: back, and home again. */
  back: number;
  home: number;
}
const PUMP: Cycle = {
  len: 0.6,
  gun: held(0.6, [0.13, 0, 0.003, 0, -0.01, 0.004, -0.02], [0.26, 0, -0.005, -0.016, -0.03, 0.014, -0.06], [0.42, 0, -0.002, 0.009, 0.012, 0, -0.015]),
  right: null,
  bolt: new Track([[0, 0], [0.12, 0], [0.26, 1], [0.31, 1], [0.45, 0], [0.6, 0]]),
  lift: null,
  throws: 0.235,
  blows: [[0.255, 0.04, 0.16, -0.1], [0.445, -0.02, -0.14, 0.08]],
  back: 0.25,
  home: 0.44,
};
/** After the last shell the pump stays back, the port open for the next. */
const PUMP_LAST: Cycle = { ...PUMP, len: 0.45, gun: held(0.45, [0.13, 0, 0.003, 0, -0.01, 0.004, -0.02], [0.26, 0, -0.005, -0.016, -0.03, 0.014, -0.06]), bolt: new Track([[0, 0], [0.12, 0], [0.26, 1], [0.45, 1]]), blows: [PUMP.blows[0]!], home: 9 };
/** From the trigger to the handle of the bolt: the fingers come off the grip before the hand leaves it, and it stays on its own side of the stock. */
const TO_THE_BOLT: readonly S[] = [at(0, 'rest'), at(0.08, 'rest'), at(0.14, 'rest', { open: 0.9, off: 0.008 }), at(0.2, 'rest', { open: 0.85, off: 0.045, p: [0.02, 0.01, 0] }), at(0.27, 'bolt', { open: 0.5, off: 0.03 }), at(0.32, 'bolt', { go: 'still' })];
const BY_HAND: Cycle = {
  len: 1.14,
  gun: held(1.14, [0.18, 0, 0.002, -0.002, -0.004, 0.004, -0.02], [0.43, 0, 0.006, -0.004, -0.012, 0.008, -0.13], [0.58, 0, 0.002, -0.016, -0.03, 0.01, -0.1], [0.76, 0, 0, 0.007, 0, 0.004, -0.08], [0.88, 0, -0.005, 0.002, 0.022, 0, 0.045]),
  right: new Path([
    ...TO_THE_BOLT, at(0.88, 'bolt', { go: 'still' }), at(0.935, 'bolt', { open: 0.55, off: 0.028 }), at(1.01, 'rest', { open: 0.85, off: 0.045, p: [0.02, 0.01, 0] }), at(1.065, 'rest', { open: 0.9, off: 0.01 }), at(1.12, 'rest', { go: 'still' }), at(1.14, 'rest'),
  ]),
  bolt: new Track([[0, 0], [0.43, 0], [0.57, 1], [0.61, 1], [0.76, 0], [1.14, 0]]),
  lift: new Track([[0, 0], [0.32, 0], [0.43, 1], [0.76, 1], [0.87, 0], [1.14, 0]]),
  throws: 0.55,
  blows: [[0.43, 0, 0, -0.18], [0.57, 0, 0.12, 0], [0.76, 0, -0.12, 0], [0.87, 0, 0.06, 0.22]],
  back: 0.42,
  home: 0.8,
};
const BY_HAND_LAST: Cycle = {
  ...BY_HAND,
  len: 0.95,
  gun: held(0.95, [0.18, 0, 0.002, -0.002, -0.004, 0.004, -0.02], [0.43, 0, 0.006, -0.004, -0.012, 0.008, -0.13], [0.58, 0, 0.002, -0.016, -0.03, 0.01, -0.1]),
  right: new Path([
    ...TO_THE_BOLT, at(0.62, 'bolt', { go: 'still' }), at(0.69, 'bolt', { open: 0.55, off: 0.028 }), at(0.8, 'rest', { open: 0.85, off: 0.045, p: [0.02, 0.01, 0] }), at(0.86, 'rest', { open: 0.9, off: 0.01 }), at(0.92, 'rest', { go: 'still' }), at(0.95, 'rest'),
  ]),
  bolt: new Track([[0, 0], [0.43, 0], [0.57, 1], [0.95, 1]]),
  lift: new Track([[0, 0], [0.32, 0], [0.43, 1], [0.95, 1]]),
  blows: BY_HAND.blows.slice(0, 2),
  home: 9,
};
/** What follows a shot by hand; nothing where the weapon does it itself. `last`: there was no round behind it. */
export function cycleOf(id: string, last: boolean): Cycle | null {
  const how = WORKS[id]?.cycle ?? 'self';
  return how === 'pump' ? (last ? PUMP_LAST : PUMP) : how === 'hand' ? (last ? BY_HAND_LAST : BY_HAND) : null;
}
/** A bolt that is thrown back by the shot and runs home by its spring: how far back it is `t` seconds after it, and how long that takes. */
export const RUNS = 0.078;
export const runs = (t: number): number => (t <= 0 || t >= RUNS ? 0 : t < 0.024 ? Math.sin((t / 0.024) * (Math.PI / 2)) : t < 0.032 ? 1 : 1 - ((t - 0.032) / (RUNS - 0.032)) ** 1.6);
