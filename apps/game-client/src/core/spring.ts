const TAU = Math.PI * 2;

/** A damped spring, solved exactly for each picture instead of step by step: no frame rate changes its path and none can blow it up. */
export class Spring {
  x = 0;
  v = 0;
  /** `hz`: how often a second it would swing; `damping`: 1 comes to rest without swinging past. */
  constructor(public hz: number, public damping: number) {}

  /** `push`: a force that lasts through this picture (units per s²). */
  step(dt: number, target = 0, push = 0): number {
    const w = TAU * this.hz, z = Math.min(0.995, this.damping), wd = w * Math.sqrt(1 - z * z), goal = target + push / (w * w);
    const e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), a = this.x - goal, b = (this.v + z * w * a) / wd;
    this.x = goal + e * (a * c + b * s);
    this.v = e * (this.v * c - (a * wd + z * w * b) * s);
    return this.x;
  }

  /** A push (units per s) that comes `late` seconds into the next step: what that step ends with is then just what it does by that time. */
  push(v: number, late = 0): void {
    if (late > 0) {
      // the spring's own way of swinging, told backwards from the push to where the step begins
      const w = TAU * this.hz, z = Math.min(0.995, this.damping), wd = w * Math.sqrt(1 - z * z), e = Math.exp(z * w * late), c = Math.cos(wd * late), s = Math.sin(wd * late);
      this.x -= ((v * e) / wd) * s;
      v *= e * (c + ((z * w) / wd) * s);
    }
    this.v += v;
  }

  still(): void {
    this.x = this.v = 0;
  }
}
