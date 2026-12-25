/** Where a hand is and how the weapon in it is turned: metres from the eye, and pitch, yaw, roll. */
export interface Carry {
  hand: readonly [number, number, number];
  turn: readonly [number, number, number];
}

/**
 * A blow with the weapon: drawn back, where it hits, and where it ends (as shares of the time: BLOW). A long one is swung round before the
 * chest so that its butt goes across from the right; a pistol comes down from above the shoulder. Told from the eyes of whoever strikes, and
 * the same for one's own hands and for those of others.
 */
const STRIKE: readonly [Carry, Carry, Carry] = [{ hand: [0.21, -0.15, 0.2], turn: [-0.35, -0.8, 0.12] }, { hand: [-0.03, -0.08, 0.43], turn: [-0.04, -1.92, -0.25] }, { hand: [-0.15, -0.095, 0.38], turn: [0.08, -2.25, -0.3] }];
const WHIP: readonly [Carry, Carry, Carry] = [{ hand: [0.17, -0.05, 0.27], turn: [-1.05, -0.2, 0.15] }, { hand: [-0.01, -0.08, 0.47], turn: [0.22, -0.7, -0.6] }, { hand: [-0.09, -0.15, 0.42], turn: [0.5, -0.95, -0.7] }];
const BLOW = [0.1, 0.26, 0.45] as const;
/** How long a blow takes, and when it lands (s). */
export const BLOW_TIME = 0.45, BLOW_LANDS = BLOW[1] * BLOW_TIME;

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
  const [w, hit, end] = pistol ? WHIP : STRIKE;
  const on = t < BLOW[0] ? 0 : t < BLOW[1] ? ((t - BLOW[0]) / (BLOW[1] - BLOW[0])) ** 1.6 : 1, past = 1 - (1 - Math.max(0, Math.min(1, (t - BLOW[1]) / (BLOW[2] - BLOW[1])))) ** 2;
  const at = (i: 0 | 1 | 2, of: 'hand' | 'turn'): number => {
    const a = w[of][i] + (hit[of][i] - w[of][i]) * on;
    return a + (end[of][i] - a) * past;
  };
  return { k: smooth(0, 0.12, t) * (1 - smooth(0.52, 0.9, t)), way: -1 + 1.6 * on + 0.4 * past, hand: [at(0, 'hand'), at(1, 'hand'), at(2, 'hand')], turn: [at(0, 'turn'), at(1, 'turn'), at(2, 'turn')] };
}
