/** Where a hand is and how the weapon in it is turned: metres from the eye, and pitch, yaw, roll. */
export interface Carry {
  hand: readonly [number, number, number];
  turn: readonly [number, number, number];
}

/**
 * A blow with the weapon: drawn back, where it hits, and where it ends (as shares of the time: BEATS). A long one is swung round before the
 * chest so that its butt goes across from the right; a pistol comes down from above the shoulder. Told from the eyes of whoever strikes, and
 * the same for one's own hands and for those of others.
 */
const STRIKE: readonly [Carry, Carry, Carry] = [{ hand: [0.21, -0.15, 0.2], turn: [-0.35, -0.8, 0.12] }, { hand: [-0.03, -0.08, 0.43], turn: [-0.04, -1.92, -0.25] }, { hand: [-0.15, -0.095, 0.38], turn: [0.08, -2.25, -0.3] }];
const WHIP: readonly [Carry, Carry, Carry] = [{ hand: [0.17, -0.05, 0.27], turn: [-1.05, -0.2, 0.15] }, { hand: [-0.01, -0.08, 0.47], turn: [0.22, -0.7, -0.6] }, { hand: [-0.09, -0.15, 0.42], turn: [0.5, -0.95, -0.7] }];
const BEATS = [0.1, 0.26, 0.45] as const;
/** How long a blow takes, and when it lands (s). */
export const BLOW_TIME = 0.45, BLOW_LANDS = BEATS[1] * BLOW_TIME;

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export interface Blow extends Carry {
  /** 0..1: how much of it there is, against the way the weapon is held otherwise. */
  k: number;
  /** -1 drawn back, 1 all the way through: how far the body has turned with it. */
  way: number;
}

/** A blow after `t` (0..1) of its time; null: none. */
export function blowAt(t: number, pistol: boolean): Blow | null {
  if (t <= 0 || t >= 0.9) return null;
  return along(pistol ? WHIP : STRIKE, t);
}

type Way = readonly [Carry, Carry, Carry];
/** Across from the right with the edge ahead of it, and back again with the hand turned over; straight in; down from above. */
const SLASH: Way = [{ hand: [0.3, -0.12, 0.32], turn: [-0.7, 0.35, -0.7] }, { hand: [0.05, -0.15, 0.47], turn: [-0.5, -0.65, -1.15] }, { hand: [-0.11, -0.165, 0.43], turn: [-0.3, -1.2, -1.3] }];
const BACK: Way = [{ hand: [-0.05, -0.16, 0.38], turn: [-0.45, -1.35, 0.35] }, { hand: [0.11, -0.15, 0.47], turn: [-0.5, -0.75, 0.7] }, { hand: [0.21, -0.175, 0.41], turn: [-0.35, 0.15, 0.75] }];
const STAB: Way = [{ hand: [0.2, -0.2, 0.24], turn: [-0.3, -0.25, -0.2] }, { hand: [0.075, -0.15, 0.55], turn: [-0.24, -0.3, -0.35] }, { hand: [0.09, -0.16, 0.5], turn: [-0.26, -0.32, -0.3] }];
const CHOP: Way = [{ hand: [0.24, 0, 0.3], turn: [-1.3, 0.05, -0.2] }, { hand: [0.1, -0.13, 0.46], turn: [-0.45, -0.45, -0.45] }, { hand: [0, -0.19, 0.44], turn: [-0.12, -0.85, -0.6] }];
/** Each blade has two ways, one after the other. */
const EDGES: Record<string, readonly [Way, Way]> = { field: [SLASH, STAB], claw: [SLASH, BACK], cane: [CHOP, BACK] };
/** A fist, told for the right one (the left is it in a mirror): back beside the ribs, out, and a little on. */
const PUNCH: Way = [{ hand: [0.17, -0.21, 0.2], turn: [-0.3, -0.1, -0.7] }, { hand: [0.015, -0.085, 0.57], turn: [-0.06, -0.12, -0.1] }, { hand: [0.01, -0.09, 0.55], turn: [-0.04, -0.14, -0.08] }];

/** One stroke of a hand that holds no gun: with what (a blade, or fists), the how-manieth, when it lands (share of its time). */
export interface Stroke {
  by: string;
  n: number;
  lands: number;
}
/** A stroke after `t` (0..1) of its time. */
export function strokeAt(s: Stroke, t: number): Blow | null {
  if (t <= 0 || t >= 1) return null;
  const { lands } = s, beats = [lands * 0.45, lands, Math.min(0.75, lands + 0.18)] as const;
  return along(EDGES[s.by]?.[s.n % 2] ?? PUNCH, t, beats, [lands * 0.4, beats[2], 0.98]);
}

function along([w, hit, end]: Way, t: number, BLOW: readonly [number, number, number] = BEATS, [come, stay, gone]: readonly [number, number, number] = [0.12, 0.52, 0.9]): Blow {
  const on = t < BLOW[0] ? 0 : t < BLOW[1] ? ((t - BLOW[0]) / (BLOW[1] - BLOW[0])) ** 1.6 : 1, past = 1 - (1 - Math.max(0, Math.min(1, (t - BLOW[1]) / (BLOW[2] - BLOW[1])))) ** 2;
  const at = (i: 0 | 1 | 2, of: 'hand' | 'turn'): number => {
    const a = w[of][i] + (hit[of][i] - w[of][i]) * on;
    return a + (end[of][i] - a) * past;
  };
  return { k: smooth(0, come, t) * (1 - smooth(stay, gone, t)), way: -1 + 1.6 * on + 0.4 * past, hand: [at(0, 'hand'), at(1, 'hand'), at(2, 'hand')], turn: [at(0, 'turn'), at(1, 'turn'), at(2, 'turn')] };
}
