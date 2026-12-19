import { afterEach, describe, expect, it } from 'vitest';
import * as S from '../../apps/game-client/src/audio/synth';

/** Energy of a signal between two times (seconds). */
function energy(a: Float32Array, rate: number, t0: number, t1: number): number {
  let e = 0;
  for (let i = Math.floor(t0 * rate); i < Math.min(a.length, Math.floor(t1 * rate)); i++) e += a[i]! * a[i]!;
  return e / rate;
}

describe('sounds follow the AudioContext sample rate', () => {
  afterEach(() => S.setSampleRate(44100));

  for (const rate of [44100, 48000]) {
    it(`reverb impulse responses are generated at ${rate} Hz with the same length in seconds`, () => {
      S.setSampleRate(rate);
      expect(S.SR).toBe(rate);
      for (const [kind, seconds] of [['room', 0.6], ['corridor', 1.1], ['outdoor', 1.8], ['hall', 2.6]] as const) {
        const [l, r] = S.impulse(kind, 77);
        expect(l.length).toBe(Math.floor(seconds * rate));
        expect(r.length).toBe(l.length);
        // decays: far less energy in the last tenth than in the first
        expect(energy(l, rate, seconds * 0.9, seconds)).toBeLessThan(energy(l, rate, 0, seconds * 0.1) * 0.2);
      }
    });
  }

  it('the decay is the same in seconds at both rates (no pitch or length change)', () => {
    const ratio = (rate: number) => {
      S.setSampleRate(rate);
      const [l] = S.impulse('hall', 77);
      return energy(l, rate, 0.5, 1.0) / energy(l, rate, 0, 0.5);
    };
    expect(ratio(48000)).toBeCloseTo(ratio(44100), 1);
  });
});
