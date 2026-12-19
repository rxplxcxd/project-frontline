import { describe, expect, it } from 'vitest';
import { TRACER_CAP, TRACER_MAX_LIFE, TRACER_STYLES, tracerLifetime, tracerSegment, type TracerClass } from '../../apps/game-client/src/engine/tracerLife';

const DT = 1 / 60;

/** Runs a burst of streaks through the lifecycle exactly like Effects.update does. */
function simulate(shots: { total: number; cls: TracerClass; at: number }[], seconds: number) {
  const live: { t: number; total: number; cls: TracerClass }[] = [];
  let peak = 0;
  let next = 0;
  for (let time = 0; time < seconds; time += DT) {
    while (next < shots.length && shots[next]!.at <= time) {
      if (live.length >= TRACER_CAP) live.shift();
      live.push({ t: 0, total: shots[next]!.total, cls: shots[next]!.cls });
      next++;
    }
    for (let i = live.length - 1; i >= 0; i--) {
      const tr = live[i]!;
      tr.t += DT;
      if (tracerSegment(tr.t, tr.total, TRACER_STYLES[tr.cls]).done) live.splice(i, 1);
    }
    peak = Math.max(peak, live.length);
  }
  return { live: live.length, peak };
}

describe('bullet tracer lifecycle', () => {
  it('a streak reaches its end and is over (the old code stopped 5 m short, forever)', () => {
    for (const cls of Object.keys(TRACER_STYLES) as TracerClass[]) {
      const s = TRACER_STYLES[cls];
      for (const total of [2.5, 10.2, 17.6, 60, 400]) {
        const life = tracerLifetime(total, s);
        expect(life).toBeLessThanOrEqual(TRACER_MAX_LIFE);
        const mid = tracerSegment(life * 0.5, total, s);
        expect(mid.done).toBe(false);
        expect(mid.head).toBeGreaterThanOrEqual(mid.tail);
        expect(mid.head).toBeLessThanOrEqual(total);
        expect(mid.head - mid.tail).toBeLessThanOrEqual(s.len + 1e-9);
        expect(tracerSegment(life + DT, total, s).done).toBe(true);
      }
    }
  });

  it('fades out before it ends', () => {
    const s = TRACER_STYLES.AR;
    const life = tracerLifetime(30, s);
    expect(tracerSegment(life * 0.1, 30, s).fade).toBe(1);
    expect(tracerSegment(life * 0.9, 30, s).fade).toBeLessThan(0.3);
  });

  it('many consecutive shots: the live count returns to zero after the lifetimes', () => {
    const shots: { total: number; cls: TracerClass; at: number }[] = [];
    const classes = Object.keys(TRACER_STYLES) as TracerClass[];
    // 10 s of 8 players firing ~12 rounds/s at 5..150 m
    for (let i = 0; i < 960; i++) shots.push({ total: 5 + ((i * 37) % 145), cls: classes[i % classes.length]!, at: i / 96 });
    const r = simulate(shots, 10 + TRACER_MAX_LIFE + 0.1);
    expect(r.peak).toBeGreaterThan(0);
    expect(r.peak).toBeLessThanOrEqual(TRACER_CAP);
    expect(r.live).toBe(0);
  });
});
