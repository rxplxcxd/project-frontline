import type { Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Voice } from '../audio/worldSounds';

/** A loop at a place that moves, louder and softer. */
export class Drone {
  private v: Voice | null = null;
  private asked = 0;
  private rate = 1;
  constructor(private readonly key: string, private readonly ref: number) {}

  set(vol: number, at: Vec3 | null, dt: number, rate = 1): void {
    const ctx = audio.ctx;
    if (!ctx || !at || vol < 0.004) return this.stop(0.5);
    if (!this.v) {
      const b = audio.has(this.key) ? audio.loop(this.key) : null;
      if (!b) return;
      this.v = audio.emit(b, at, { loop: true, vol: 0, ref: this.ref, rate });
      this.rate = rate;
      if (!this.v) return;
    }
    this.v.move(at);
    if (rate !== this.rate) this.v.pace((this.rate = rate));
    this.v.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.12);
    if ((this.asked += dt) > 0.3) (this.asked = 0), this.v.again();
  }
  stop(fade = 0.3): void {
    this.v?.stop(fade);
    this.v = null;
  }
}
