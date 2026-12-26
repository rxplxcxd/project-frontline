/**
 * How sharp the picture may be. Frame times in, a new number of pixels per CSS pixel out, between what the profile wants
 * (`target`) and what it must not fall below (`floor`). Every change costs new picture buffers, so it changes seldom: down at
 * once when it is too slow, up only after it was fast for a while, and after an attempt that failed it waits twice as long.
 */
export interface Room {
  current: number;
  target: number;
  floor: number;
}

const WINDOW = 90, SLOW = 28, FAST = 15, STEADY = 18.5;
/** Seconds of calm before the first attempt to get sharper, and the longest wait after failed ones. */
const PATIENCE = 4, LONGEST = 128;

export class Governor {
  private times: number[] = [];
  private calm = 0;
  private patience = PATIENCE;
  /** Seconds since it last got sharper. */
  private sinceUp = Infinity;
  private atFloor = 0;
  /** Seconds in which nothing is judged: a new profile has to settle first. */
  private rest = 0;
  /** 90 % of the pictures of the last window were faster than this. */
  p90 = 0;

  /** One picture took `ms`. A number: the new sharpness. 'less': sharpness alone does not help any more. */
  frame(ms: number, r: Room): number | 'less' | null {
    // back from the background, or a map was put up in between: says nothing about the picture
    if (!(ms > 0) || ms > 400) return null;
    this.times.push(ms);
    if (this.times.length < WINDOW) return null;
    const t = this.times.sort((a, b) => a - b), secs = t.reduce((n, x) => n + x, 0) / 1000;
    this.p90 = t[Math.floor(WINDOW * 0.9)]!;
    this.times = [];
    this.sinceUp += secs;
    if ((this.rest -= secs) > 0) return null;
    const span = r.target - r.floor;
    if (this.p90 > SLOW) {
      this.calm = 0;
      if (r.current <= r.floor + 1e-3) return ++this.atFloor >= 3 ? ((this.atFloor = 0), 'less') : null;
      this.atFloor = 0;
      // what was tried a moment ago was too much
      if (this.sinceUp < 20) this.patience = Math.min(LONGEST, this.patience * 2);
      return Math.max(r.floor, r.current - Math.max(0.08, span * 0.25));
    }
    this.atFloor = 0;
    if (this.p90 > STEADY || r.current >= r.target - 1e-3) {
      this.calm = 0;
      return null;
    }
    // a screen of 60 pictures a second never shows how much there is to spare: there it takes longer
    this.calm += this.p90 < FAST ? secs : secs / 3;
    if (this.calm < this.patience) return null;
    this.calm = this.sinceUp = 0;
    return Math.min(r.target, r.current + Math.max(0.1, span * 0.25));
  }

  /** Another profile, another map. */
  settle(secs = 4): void {
    this.times = [];
    this.calm = this.atFloor = 0;
    this.rest = secs;
  }
}
