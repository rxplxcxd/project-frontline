import { Quaternion, Vector3 } from './babylon';
import { HandPose } from './hands/bones';
import type { Grips } from './hands/wear';
import { Track } from './paths';

/** Where a weapon goes that is put away, and where one comes from: shift x, y, z (m), pitch, yaw, roll (rad). */
type Six = readonly [number, number, number, number, number, number];
/** On its sling before the left hip, muzzle down; in the holster at the right one; over the right shoulder. */
const SLING: Six = [-0.09, -0.27, -0.05, 0.56, -0.5, -0.46], HOLSTER: Six = [0.08, -0.24, -0.15, 0.85, 0.1, 0.12], SHOULDER: Six = [0.13, -0.36, -0.12, -0.62, 0.3, 0.38];
/** It is up again so long before the rules let it fire (s): a picture shows what was up to three steps ago. */
const LEAD = 0.052;
/** What hangs is out of a picture that is no higher than this at its place (m); and how far off the eye that is, for higher ones. */
const ROOM = 0.36, TALL = 0.75;

const part = (s: Six, k: number, more: Partial<Record<number, number>> = {}): number[] => s.map((v, i) => v * k + (more[i] ?? 0));
/** Out of the way: it dips first, then goes. And up: fast, a little past the end, and settled. 1 where it goes to, 0 at the hip. */
const AWAY = new Track([[0, 0], [0.4, 0.14], [1, 1]]);
const raise = (from: Six): Track => new Track([[0, ...from], [0.52, ...part(from, 0.16)], [0.8, ...part(from, -0.018, { 1: 0.002 })], [1, 0, 0, 0, 0, 0, 0]]);
const RAISE = { sling: raise(SLING), holster: raise(HOLSTER), shoulder: raise(SHOULDER) };
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

type Side = 'R' | 'L';
/** Hands that have nothing to hold hang here, below the picture: x and z before the eyes (m). */
const BELT: Record<Side, readonly [number, number]> = { R: [0.2, 0.17], L: [0.19, 0.24] };

/**
 * One weapon away, another one up. A long one goes on its sling, led by the left hand, while the right one is already on its way to the holster;
 * back again the pistol is stowed by the right hand while the left one fetches the rifle. The old one is still seen while the rules have the new
 * one in hand already: `begin` gets told what to do when they change.
 */
export class SwapView {
  /** What the weapon's place is changed by: x, y, z, pitch, yaw, roll. */
  readonly gun: number[] = [0, 0, 0, 0, 0, 0];
  /** 0..1: how far it is off the eye. */
  off = 0;
  /** What puts the new one into the hands; null once that is done. */
  private change: (() => void) | null = null;
  private u = 1;
  private from: readonly number[] = [0, 0, 0, 0, 0, 0];
  private to: Six = SLING;
  private up: keyof typeof RAISE = 'shoulder';
  /** It comes back up from where it was: nothing is changed after all. */
  private back = false;
  private secs = 0.4;
  /** From here on the new one comes up. */
  private first = 0.4;
  private readonly on: Record<Side, number> = { R: 1, L: 1 };
  private readonly was: Record<Side, number> = { R: 1, L: 1 };
  private below = 0.5;
  private readonly idle = new HandPose();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  /** Put away for free hands: on its way, and out of sight. */
  private leaving = false;
  gone = false;
  onCue: (key: string, vol: number, rate: number) => void = () => {};

  /** The old one is still there. */
  get waiting(): boolean {
    return !!this.change;
  }
  get busy(): boolean {
    return this.u < 1 || this.gone;
  }

  /** How far a hand is off the weapon (0..1). */
  free(side: Side): number {
    return this.busy ? 1 - this.on[side] : 0;
  }

  /** From one to the other (is it a pistol?); `from` null: there was none. `secs` in all, `down` of them until the old one is out of sight. `same`: the one that is on its way down is wanted again. */
  begin(from: boolean | null, to: boolean, secs: number, down: number, change: () => void, same = false): void {
    // (one that is still on its way down comes up again, one that is gone is fetched)
    if (this.gone) from = null;
    else if (this.leaving && this.u < 1) same = true;
    this.leaving = this.gone = false;
    this.from = this.gun.slice();
    this.was.R = this.on.R;
    this.was.L = this.on.L;
    this.u = 0;
    this.back = same;
    this.secs = Math.max(0.1, secs);
    this.first = same || from === null ? 0 : down / Math.max(0.1, secs - LEAD);
    this.to = from ? HOLSTER : SLING;
    this.up = to ? 'holster' : from ? 'sling' : 'shoulder';
    this.change = null;
    if (same) return;
    this.change = change;
    if (from === null) this.done();
    else this.onCue(from ? 'cloth' : 'pat', from ? 0.4 : 0.35, from ? 1.15 : 0.85);
  }

  /** Away with it, and nothing in its place. */
  away(pistol: boolean, secs: number): void {
    if (this.leaving) return;
    this.change = null;
    this.from = this.gun.slice();
    this.was.R = this.on.R;
    this.was.L = this.on.L;
    this.u = 0;
    this.back = false;
    this.leaving = true;
    this.secs = Math.max(0.1, secs);
    this.first = 1;
    this.to = pistol ? HOLSTER : SLING;
    this.onCue(pistol ? 'cloth' : 'pat', pistol ? 0.4 : 0.35, pistol ? 1.15 : 0.85);
  }

  private done(): void {
    const c = this.change;
    this.change = null;
    c?.();
  }

  /** At once, and nothing on its way: somebody has just come back to life. */
  clear(): void {
    this.leaving = this.gone = false;
    this.change = null;
    this.u = 1;
    this.off = 0;
    this.on.R = this.on.L = 1;
    this.gun.fill(0);
  }

  /** `left`: how long until it may be fired (s). `below`: tangent of half the picture's height. */
  step(left: number, below: number, dt = 0): void {
    this.below = below;
    if (this.u >= 1) return;
    const was = this.u, g = this.gun;
    this.u = this.leaving ? Math.min(1, this.u + dt / this.secs) : Math.max(this.u, Math.min(1, 1 - (left - LEAD) / (this.secs - LEAD)));
    if (this.change && this.u >= this.first) this.done();
    const { first } = this, v = this.leaving ? this.u : this.u < first ? this.u / first : (this.u - first) / (1 - first), drop = Math.min(0, ROOM - below * TALL);
    if (this.back) {
      const k = 1 - smooth(0, 0.75, v);
      for (let i = 0; i < 6; i++) g[i] = this.from[i]! * k;
      for (const s of ['R', 'L'] as const) this.on[s] = this.was[s] + (1 - this.was[s]) * smooth(0, 0.6, v);
    } else if (this.u < first || this.leaving) {
      const k = AWAY.at(v), stay = 1 - k;
      for (let i = 0; i < 6; i++) g[i] = this.from[i]! * stay + (this.to[i]! + (i === 1 ? drop : 0)) * k;
      const pistol = this.to === HOLSTER;
      this.on.R = pistol ? this.was.R : this.was.R * (1 - smooth(0, 0.5, v));
      this.on.L = pistol ? this.was.L * (1 - smooth(0, 0.45, v)) : this.was.L;
    } else {
      const t = RAISE[this.up], hang = this.up === 'sling' ? t.at(v, 2) / SLING[1] : this.up === 'holster' ? t.at(v, 2) / HOLSTER[1] : t.at(v, 2) / SHOULDER[1];
      for (let i = 0; i < 6; i++) g[i] = t.at(v, i + 1);
      g[1]! += drop * Math.max(0, hang);
      // who brings it up has it in hand all along, the other one comes to meet it
      const late = smooth(0.3, 0.72, v);
      this.on.R = this.up === 'sling' ? late : 1;
      this.on.L = this.up === 'sling' ? 1 : late;
    }
    const at = first + (1 - first) * 0.7;
    if (was < at && this.u >= at && !this.back && !this.leaving) this.onCue('pat', this.up === 'holster' ? 0.3 : 0.5, this.up === 'holster' ? 1.2 : 0.95);
    this.off = Math.min(1, Math.hypot(g[0]!, g[1]!, g[2]!) * 9);
    if (this.u >= 1 && this.leaving) (this.gone = true), (this.on.R = this.on.L = 0);
    else if (this.u >= 1) this.clear();
  }

  /** Moves a hand (the left one as a right one in a mirror) off the weapon as far as it is not on it. */
  apply(side: Side, hand: HandPose, grips: Grips): void {
    const k = 1 - this.on[side], easy = grips.free?.easy;
    if (k <= 0 || !easy) return;
    const [x, z] = BELT[side];
    this.p.set(x, Math.min(-0.3, -this.below * (z + 0.08) - 0.13), z);
    Quaternion.RotationYawPitchRollToRef(-0.2, 0.35, -0.5, this.q);
    this.idle.within(easy, this.p, this.q);
    // (with its elbow low, or a sleeve would sweep past the eyes)
    this.idle.f.set(-0.12, 0.42, 0.9);
    hand.mix(hand, this.idle, k).open(Math.sin(k * Math.PI) * 0.6);
  }
}
