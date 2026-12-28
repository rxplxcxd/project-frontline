/**
 * Procedural sound synthesis, generated at boot: weapons, steps, handling, ambience and music, and
 * stand-ins for the recorded sounds (interface: audio.ts loadSamples; world: worldSounds.ts) until
 * those are decoded.
 */
import type { WeaponSound } from '@frontline/game-core';

/**
 * Sample rate every sound is generated at. It follows the AudioContext (setSampleRate at
 * unlock): a ConvolverNode only takes an impulse response at the context's own rate, and
 * buffers at the device rate play without resampling.
 */
export let SR = 44100;

export function setSampleRate(rate: number): void {
  SR = Math.round(rate);
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One-pole/biquad-ish helpers operating on Float32Arrays. */
function lowpass(x: Float32Array, cutoff: number): Float32Array {
  const rc = 1 / (2 * Math.PI * cutoff);
  const a = 1 / SR / (rc + 1 / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i]! - y);
    x[i] = y;
  }
  return x;
}
function highpass(x: Float32Array, cutoff: number): Float32Array {
  const rc = 1 / (2 * Math.PI * cutoff);
  const a = rc / (rc + 1 / SR);
  let py = 0, px = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    py = a * (py + v - px);
    px = v;
    x[i] = py;
  }
  return x;
}
/** Resonant band-pass (state variable filter). */
function bandpass(x: Float32Array, f: number, q: number): Float32Array {
  const F = 2 * Math.sin((Math.PI * Math.min(f, SR / 6)) / SR);
  const Q = 1 / q;
  let low = 0, band = 0;
  for (let i = 0; i < x.length; i++) {
    const high = x[i]! - low - Q * band;
    band += F * high;
    low += F * band;
    x[i] = band;
  }
  return x;
}
function noise(n: number, r: () => number): Float32Array {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = r() * 2 - 1;
  return a;
}
function brown(n: number, r: () => number): Float32Array {
  const a = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    v = (v + (r() * 2 - 1) * 0.02) * 0.998;
    a[i] = v * 6;
  }
  return a;
}
function env(x: Float32Array, attack: number, decay: number, start = 0): Float32Array {
  const a = Math.max(1, Math.floor(attack * SR));
  const s = Math.floor(start * SR);
  for (let i = 0; i < x.length; i++) {
    const t = i - s;
    if (t < 0) {
      x[i] = 0;
      continue;
    }
    const e = t < a ? t / a : Math.exp(-(t - a) / (decay * SR));
    x[i]! *= e;
  }
  return x;
}
function mixInto(dst: Float32Array, src: Float32Array, gain = 1, offset = 0): void {
  const o = Math.floor(offset * SR);
  for (let i = 0; i < src.length && i + o < dst.length; i++) dst[i + o]! += src[i]! * gain;
}
function normalize(x: Float32Array, peak = 0.9): Float32Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]!));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i]! *= peak / m;
  return x;
}
/** Soft clip for punch. */
function saturate(x: Float32Array, drive: number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * drive);
  return x;
}
function sweep(n: number, f0: number, f1: number, decay: number, shape = 0): Float32Array {
  const a = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t / decay);
    ph += (2 * Math.PI * f) / SR;
    a[i] = shape ? Math.sign(Math.sin(ph)) * 0.6 + Math.sin(ph) * 0.4 : Math.sin(ph);
  }
  return a;
}
/** Modal metal ring: sum of decaying partials. */
function modes(n: number, freqs: number[], decays: number[], r: () => number): Float32Array {
  const a = new Float32Array(n);
  freqs.forEach((f, k) => {
    const ph0 = r() * Math.PI * 2;
    const d = decays[k] ?? decays[0]!;
    for (let i = 0; i < n; i++) a[i]! += (Math.sin(ph0 + (2 * Math.PI * f * i) / SR) * Math.exp(-i / (d * SR))) / freqs.length;
  });
  return a;
}

export type Mono = Float32Array;

// ------------------------------------------------------------------ weapons
export function gunshot(s: WeaponSound, seed: number, variant: 'close' | 'distant' | 'suppressed'): Mono {
  const r = rng(seed);
  const tail = variant === 'distant' ? s.tail * 1.4 : variant === 'suppressed' ? 0.25 : s.tail;
  const n = Math.floor((0.12 + tail * 1.2) * SR);
  const out = new Float32Array(n);
  const jitter = 0.94 + r() * 0.12;
  if (variant === 'suppressed') {
    mixInto(out, env(lowpass(noise(n, r), 1800 * jitter), 0.001, 0.035), 0.9);
    mixInto(out, env(sweep(n, s.body * 1.6, s.body * 0.8, 0.02), 0.001, 0.05), 0.7);
    mixInto(out, env(bandpass(noise(n, r), 3500, 3), 0.0005, 0.012), 0.25);
    if (s.mech > 0) mixInto(out, env(modes(Math.floor(0.08 * SR), [2200, 3400, 5100], [0.02, 0.015, 0.01], r), 0.0005, 0.03), s.mech * 0.5, 0.012);
    return normalize(out, 0.55);
  }
  if (variant === 'close') {
    // transient crack
    mixInto(out, env(highpass(noise(n, r), s.crack * 0.6 * jitter), 0.0003, 0.006), 1.2);
    mixInto(out, env(bandpass(noise(n, r), s.crack * jitter, 1.4), 0.0003, 0.02), 0.9);
    // body thump
    mixInto(out, env(sweep(n, s.body * 3, s.body * jitter, 0.012), 0.0005, 0.06 + s.power * 0.05), 1.3 * s.power + 0.4);
    // noisy blast
    mixInto(out, env(lowpass(noise(n, r), 2400 * jitter), 0.0005, 0.05 + s.power * 0.06), 1.0);
    // mechanics
    if (s.mech > 0) mixInto(out, env(modes(Math.floor(0.12 * SR), [1800 * jitter, 2900, 4400, 6200], [0.03, 0.02, 0.015, 0.01], r), 0.0005, 0.04), s.mech * 0.35, 0.018);
  } else {
    mixInto(out, env(lowpass(noise(n, r), 900), 0.002, 0.08), 1.0);
    mixInto(out, env(sweep(n, s.body * 1.5, s.body * 0.7, 0.03), 0.002, 0.12), 0.8 * s.power + 0.3);
  }
  // environmental tail (outdoor rumble / harbour echo)
  const tl = lowpass(lowpass(noise(n, r), variant === 'distant' ? 500 : 1100), variant === 'distant' ? 400 : 900);
  mixInto(out, env(tl, 0.01, tail * 0.45, 0.02), variant === 'distant' ? 1.8 : 0.9 + s.power * 0.6);
  // slapback echo off the superstructure
  if (variant === 'close') {
    const echo = env(lowpass(noise(n, r), 1500), 0.002, 0.06);
    mixInto(out, echo, 0.18, 0.11 + r() * 0.05);
  }
  saturate(out, variant === 'close' ? 1.6 : 1.1);
  return normalize(out, variant === 'distant' ? 0.6 : 0.95);
}

export function dryFire(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.08 * SR);
  const o = env(modes(n, [2400, 3800, 5200], [0.01, 0.008, 0.006], r), 0.0005, 0.02);
  return normalize(o, 0.5);
}

export function mechSound(kind: 'magout' | 'magin' | 'draw' | 'clack' | 'shell' | 'swap' | 'slip', seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.35 * SR);
  const out = new Float32Array(n);
  if (kind === 'magout') {
    mixInto(out, env(modes(n, [1300, 2100, 3300], [0.02, 0.015, 0.01], r), 0.0005, 0.03), 0.7);
    mixInto(out, env(bandpass(noise(n, r), 2500, 2), 0.01, 0.06, 0.03), 0.4);
  } else if (kind === 'magin') {
    mixInto(out, env(bandpass(noise(n, r), 1800, 2), 0.005, 0.04), 0.4);
    mixInto(out, env(modes(n, [900, 1700, 2600, 4100], [0.03, 0.02, 0.015, 0.01], r), 0.0005, 0.035, 0.06), 1.0);
  } else if (kind === 'slip') {
    // the lips of the magazine catch on the edge of the well, scrape along it and drop back
    mixInto(out, env(modes(n, [540, 1180, 1900, 2900], [0.022, 0.016, 0.011, 0.008], r), 0.0005, 0.028), 0.95);
    mixInto(out, env(bandpass(noise(n, r), 2600, 2.4), 0.03, 0.05, 0.05), 0.55);
    mixInto(out, env(modes(n, [760, 1620, 2700], [0.018, 0.012, 0.009], r), 0.0005, 0.02, 0.15), 0.55);
    mixInto(out, env(modes(n, [680, 1500, 2450], [0.014, 0.01, 0.008], r), 0.0005, 0.016, 0.21), 0.35);
  } else if (kind === 'draw') {
    // a bolt or a pump is drawn back: off its lock, along its way, against its end
    mixInto(out, env(modes(n, [820, 1650, 2700], [0.012, 0.009, 0.007], r), 0.0005, 0.014), 0.45);
    mixInto(out, env(bandpass(noise(n, r), 2100, 1.5), 0.03, 0.05, 0.012), 0.55);
    mixInto(out, env(modes(n, [640, 1380, 2350, 3500], [0.03, 0.021, 0.013, 0.009], r), 0.0005, 0.036, 0.085), 1.0);
  } else if (kind === 'clack') {
    // and runs home
    mixInto(out, env(bandpass(noise(n, r), 2500, 1.4), 0.012, 0.022), 0.4);
    mixInto(out, env(modes(n, [560, 1180, 2050, 3300, 4700], [0.036, 0.027, 0.018, 0.011, 0.007], r), 0.0004, 0.045, 0.022), 1.1);
    mixInto(out, env(modes(n, [980, 2380, 3850], [0.02, 0.013, 0.009], r), 0.0004, 0.02, 0.052), 0.35);
  } else if (kind === 'shell') {
    mixInto(out, env(bandpass(noise(n, r), 1600, 2), 0.004, 0.03), 0.5);
    mixInto(out, env(modes(n, [1100, 2300], [0.02, 0.012], r), 0.0005, 0.025, 0.04), 0.8);
  } else {
    mixInto(out, env(bandpass(noise(n, r), 900, 0.8), 0.04, 0.08), 0.5);
    mixInto(out, env(modes(n, [1600, 2700], [0.02, 0.012], r), 0.0005, 0.03, 0.12), 0.6);
  }
  return normalize(out, 0.55);
}

// ------------------------------------------------------------------ movement / world
export function footstep(mat: string, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.3 * SR);
  const out = new Float32Array(n);
  const j = 0.9 + r() * 0.2;
  switch (mat) {
    case 'metal':
      mixInto(out, env(lowpass(noise(n, r), 700 * j), 0.002, 0.03), 0.9);
      mixInto(out, env(modes(n, [180 * j, 420 * j, 760 * j, 1230 * j], [0.08, 0.05, 0.03, 0.02], r), 0.001, 0.06), 0.7);
      break;
    case 'grate':
      for (let k = 0; k < 4; k++) mixInto(out, env(modes(Math.floor(0.08 * SR), [900 * j + k * 130, 2100 * j, 3300], [0.015, 0.01, 0.008], r), 0.0005, 0.015), 0.5, k * 0.012 + r() * 0.01);
      mixInto(out, env(lowpass(noise(n, r), 600), 0.002, 0.03), 0.6);
      break;
    case 'wood':
      mixInto(out, env(lowpass(noise(n, r), 500 * j), 0.002, 0.04), 1.0);
      mixInto(out, env(modes(n, [140 * j, 310 * j], [0.05, 0.03], r), 0.002, 0.05), 0.6);
      break;
    case 'gravel':
      // a crunch: a burst of tiny stone clicks over a soft thud
      for (let k = 0; k < 14; k++) mixInto(out, env(bandpass(noise(Math.floor(0.012 * SR), r), 2200 + r() * 2600, 1.2), 0.0005, 0.004), 0.25 + r() * 0.35, Math.floor((0.004 + r() * 0.07) * SR));
      mixInto(out, env(lowpass(noise(n, r), 380 * j), 0.004, 0.05), 0.55);
      break;
    case 'water':
      mixInto(out, env(bandpass(noise(n, r), 1400 * j, 0.7), 0.01, 0.07), 1.0);
      mixInto(out, env(bandpass(noise(n, r), 3000, 1), 0.02, 0.05, 0.04), 0.4);
      break;
    default:
      mixInto(out, env(bandpass(noise(n, r), 900 * j, 0.6), 0.003, 0.035), 1.0);
      mixInto(out, env(lowpass(noise(n, r), 300), 0.002, 0.03), 0.5);
  }
  return normalize(out, 0.5);
}

export function landThud(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.4 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(lowpass(noise(n, r), 400), 0.002, 0.07), 1);
  mixInto(out, env(modes(n, [120, 260, 530], [0.1, 0.06, 0.04], r), 0.002, 0.1), 0.7);
  return normalize(out, 0.6);
}

export function slideSound(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.8 * SR);
  const o = bandpass(noise(n, r), 1200, 0.6);
  for (let i = 0; i < n; i++) o[i]! *= Math.min(1, i / (0.04 * SR)) * Math.exp(-i / (0.35 * SR)) * (0.8 + 0.2 * Math.sin(i / 400));
  return normalize(o, 0.4);
}

export function bulletImpact(kind: 'metal' | 'soft' | 'flesh' | 'water', seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.3 * SR);
  const out = new Float32Array(n);
  if (kind === 'metal') {
    mixInto(out, env(highpass(noise(n, r), 2000), 0.0003, 0.006), 0.8);
    mixInto(out, env(modes(n, [2100 + r() * 800, 3900 + r() * 900, 5600], [0.06, 0.04, 0.03], r), 0.0003, 0.07), 0.7);
  } else if (kind === 'flesh') {
    mixInto(out, env(lowpass(noise(n, r), 900), 0.001, 0.03), 1);
    mixInto(out, env(sweep(n, 260, 110, 0.02), 0.001, 0.04), 0.6);
  } else if (kind === 'water') {
    mixInto(out, env(bandpass(noise(n, r), 1800, 0.8), 0.002, 0.08), 1);
  } else {
    mixInto(out, env(bandpass(noise(n, r), 1300, 0.7), 0.0005, 0.03), 1);
  }
  return normalize(out, 0.5);
}

export function whizz(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.25 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(highpass(noise(n, r), 3000), 0.0002, 0.004), 1);
  const w = bandpass(noise(n, r), 4500, 3);
  for (let i = 0; i < n; i++) w[i]! *= Math.sin((Math.PI * i) / n) * 0.7;
  mixInto(out, w, 0.6, 0.01);
  return normalize(out, 0.5);
}

/** Melee swing: a short air whoosh rising then falling in pitch. */
export function meleeSwing(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.28 * SR);
  const out = new Float32Array(n);
  const src = noise(n, r);
  // band sweeps 600 -> 2200 -> 900 Hz with a swelling envelope
  const parts = 8;
  for (let k = 0; k < parts; k++) {
    const t = k / (parts - 1);
    const f = 600 + 1600 * Math.sin(t * Math.PI) + 300 * t;
    const seg = bandpass(src, f, 2.2);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const w = Math.max(0, 1 - Math.abs(u - t) * parts * 0.9);
      out[i]! += seg[i]! * w * Math.sin(Math.PI * u);
    }
  }
  return normalize(out, 0.5);
}
/** Melee impact: a dull body thump with a short gear rattle. */
export function meleeHit(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.3 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(sweep(n, 140, 60, 0.05), 0.001, 0.07), 1);
  mixInto(out, env(lowpass(noise(n, r), 900), 0.001, 0.05), 0.8);
  mixInto(out, env(bandpass(noise(n, r), 2600, 1.5), 0.0005, 0.02), 0.35, 0.008);
  return normalize(saturate(out, 1.4), 0.8);
}

// ------------------------------------------------------------------ feedback / UI
export function tone(freqs: number[], dur: number, opts: { attack?: number; decay?: number; wave?: 'sine' | 'tri' | 'square'; gap?: number; vol?: number } = {}): Mono {
  const n = Math.floor((dur + (opts.gap ?? 0) * freqs.length + 0.1) * SR);
  const out = new Float32Array(n);
  freqs.forEach((f, k) => {
    const start = Math.floor((opts.gap ?? 0) * k * SR);
    const len = Math.floor(dur * SR);
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / SR;
      const ph = 2 * Math.PI * f * t;
      let v = Math.sin(ph);
      if (opts.wave === 'tri') v = (2 / Math.PI) * Math.asin(Math.sin(ph));
      if (opts.wave === 'square') v = Math.sign(Math.sin(ph)) * 0.5;
      const a = Math.min(1, t / (opts.attack ?? 0.003));
      const e = Math.exp(-t / (opts.decay ?? dur / 3));
      out[start + i]! += v * a * e * (opts.vol ?? 1);
    }
  });
  return normalize(out, opts.vol ?? 0.6);
}

export function hitTick(head: boolean): Mono {
  return head ? tone([3100, 4650], 0.09, { decay: 0.03, gap: 0.0, vol: 0.55 }) : tone([2350], 0.05, { decay: 0.012, vol: 0.5 });
}
export function killDing(head: boolean): Mono {
  return head ? tone([1568, 2349, 3136], 0.32, { decay: 0.12, gap: 0.045, wave: 'tri', vol: 0.6 }) : tone([1175, 1760], 0.3, { decay: 0.11, gap: 0.05, wave: 'tri', vol: 0.55 });
}
export function levelUp(): Mono {
  return tone([523, 659, 784, 1047, 1319], 0.5, { decay: 0.25, gap: 0.08, wave: 'tri', vol: 0.6 });
}
export function medalSting(tier: number): Mono {
  const base = tier === 3 ? [659, 988, 1319, 1976] : tier === 2 ? [587, 880, 1175] : [784, 1175];
  return tone(base, 0.35, { decay: 0.14, gap: 0.05, wave: 'tri', vol: 0.5 });
}
/** Radio key-up: band-limited squelch burst plus a short two-tone roger beep. */
export function radioChirp(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.26 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(bandpass(noise(n, r), 1700, 1.1), 0.002, 0.035), 0.8);
  mixInto(out, tone(seed % 2 ? [1250, 950] : [950, 1250], 0.11, { decay: 0.03, gap: 0.045, wave: 'square', vol: 0.25 }), 0.45, 0.05);
  return normalize(out, 0.42);
}
export function uiClick(): Mono {
  return tone([1800], 0.03, { decay: 0.008, vol: 0.35 });
}
export function uiHover(): Mono {
  return tone([2600], 0.02, { decay: 0.005, vol: 0.18 });
}
export function uiConfirm(): Mono {
  return tone([880, 1320], 0.12, { decay: 0.05, gap: 0.04, wave: 'tri', vol: 0.4 });
}
/** The lamp of a charge: a small piezo, one plain tone with a hard edge. */
export function beep(f: number, len: number): Mono {
  return tone([f, f * 2.01], len + 0.02, { decay: len, gap: 0, attack: 0.001, wave: 'square', vol: 0.42 });
}
export function chargeSet(): Mono {
  return tone([1960, 1960, 2350], 0.14, { decay: 0.05, gap: 0.11, wave: 'square', vol: 0.34 });
}
export function roundGo(): Mono {
  return tone([392, 392, 587], 0.34, { decay: 0.13, gap: 0.09, wave: 'tri', vol: 0.5 });
}
export function denied(): Mono {
  return tone([220, 185], 0.12, { decay: 0.06, gap: 0.06, wave: 'square', vol: 0.3 });
}
export function heartbeat(): Mono {
  const n = Math.floor(0.9 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(sweep(n, 90, 45, 0.03), 0.004, 0.06), 1);
  mixInto(out, env(sweep(n, 80, 40, 0.03), 0.004, 0.06, 0.22), 0.7);
  return normalize(out, 0.6);
}
export function damageThump(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.25 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(lowpass(noise(n, r), 500), 0.001, 0.04), 1);
  mixInto(out, env(sweep(n, 140, 60, 0.03), 0.001, 0.06), 0.8);
  return normalize(out, 0.55);
}

// ------------------------------------------------------------------ ambience
export function rainLoop(seconds: number, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const base = lowpass(highpass(noise(n, r), 400), 6000);
  for (let i = 0; i < n; i++) base[i]! *= 0.35;
  // individual drops on metal
  for (let k = 0; k < seconds * 140; k++) {
    const at = r() * (seconds - 0.05);
    const d = env(modes(Math.floor(0.04 * SR), [2500 + r() * 3000, 5000 + r() * 2000], [0.006, 0.004], r), 0.0003, 0.006);
    mixInto(base, d, 0.15 + r() * 0.25, at);
  }
  return loopify(normalize(base, 0.5));
}
export function windLoop(seconds: number, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const b = bandpass(noise(n, r), 380, 0.5);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    b[i]! *= 0.6 + 0.4 * Math.sin(t * 0.7 + Math.sin(t * 0.23) * 2);
  }
  return loopify(normalize(b, 0.5));
}
export function seaLoop(seconds: number, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const b = lowpass(brown(n, r), 700);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    b[i]! *= 0.5 + 0.5 * Math.pow(Math.max(0, Math.sin(t * 0.9 + Math.sin(t * 0.31))), 2);
  }
  return loopify(normalize(b, 0.6));
}
export function humLoop(seconds: number, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    o[i] = Math.sin(2 * Math.PI * 50 * t) * 0.5 + Math.sin(2 * Math.PI * 100 * t) * 0.25 + Math.sin(2 * Math.PI * 150.5 * t) * 0.1;
  }
  mixInto(o, lowpass(noise(n, r), 200), 0.4);
  return loopify(normalize(o, 0.4));
}
export function thunder(seed: number, power: number): Mono {
  const r = rng(seed);
  const n = Math.floor(5 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(highpass(noise(n, r), 800), 0.002, 0.08), 0.5 * power);
  const rumble = lowpass(lowpass(brown(n, r), 180), 140);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    rumble[i]! *= Math.min(1, t / 0.15) * Math.exp(-t / 1.6) * (0.7 + 0.3 * Math.sin(t * 9 + Math.sin(t * 3) * 2));
  }
  mixInto(out, rumble, 1.6);
  return normalize(out, 0.9 * power);
}
export function creak(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(1.6 * SR);
  const o = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 140 + Math.sin(t * 3) * 40 + r() * 10;
    ph += (2 * Math.PI * f) / SR;
    const pulse = Math.pow(Math.max(0, Math.sin(ph)), 12);
    o[i] = pulse * Math.sin((Math.PI * i) / n);
  }
  return normalize(bandpass(o, 600, 1.2), 0.35);
}
/** Distant city / yard rumble: traffic bed with slow swells. */
export function yardLoop(seconds: number, seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const b = lowpass(brown(n, r), 260);
  mixInto(b, bandpass(noise(n, r), 900, 0.4), 0.05);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    b[i]! *= 0.7 + 0.3 * Math.sin(t * 0.21 + Math.sin(t * 0.07) * 3);
  }
  return loopify(normalize(b, 0.55));
}

/** Far-off two-tone diesel horn, smeared by distance. */
export function trainHorn(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(3.6 * SR);
  const o = new Float32Array(n);
  const f1 = 311 * (0.97 + r() * 0.06), f2 = f1 * 1.26;
  const len = 1.6 + r() * 1.2;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = Math.min(1, t / 0.12) * Math.max(0, Math.min(1, (len - t) / 0.25));
    const saw = (f: number) => ((t * f) % 1) * 2 - 1;
    o[i] = (saw(f1) + saw(f2) * 0.8 + saw(f1 * 1.5) * 0.3) * a;
  }
  // distance: lose the highs, add a slapback off the warehouses
  const far = lowpass(lowpass(o, 1200), 1500);
  const echo = new Float32Array(n);
  const d = Math.floor(0.38 * SR);
  for (let i = d; i < n; i++) echo[i] = far[i - d]! * 0.35;
  mixInto(far, echo, 1);
  return normalize(far, 0.5);
}

/** Couplers banging together somewhere down the yard. */
export function clank(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(1.6 * SR);
  const o = new Float32Array(n);
  const hits = 1 + Math.floor(r() * 3);
  for (let k = 0; k < hits; k++) {
    const off = k * (0.18 + r() * 0.25);
    mixInto(o, env(modes(Math.floor(0.9 * SR), [140 + r() * 40, 380 + r() * 90, 820 + r() * 200, 1650], [0.35, 0.22, 0.12, 0.06], r), 0.001, 0.4), 0.9 - k * 0.2, off);
    mixInto(o, env(lowpass(noise(Math.floor(0.2 * SR), r), 900), 0.001, 0.05), 0.6, off);
  }
  return normalize(lowpass(o, 2400), 0.55);
}

/** A few small birds waking up (pure sine chirps). */
export function birds(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(2.4 * SR);
  const o = new Float32Array(n);
  const calls = 2 + Math.floor(r() * 5);
  const base = 2600 + r() * 1800;
  for (let c = 0; c < calls; c++) {
    const start = Math.floor((c * 0.28 + r() * 0.12) * SR);
    const len = Math.floor((0.06 + r() * 0.09) * SR);
    const f0 = base * (0.9 + r() * 0.25), f1 = f0 * (r() > 0.5 ? 1.35 : 0.75);
    let ph = 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const k = i / len;
      ph += (2 * Math.PI * (f0 + (f1 - f0) * k)) / SR;
      o[start + i]! += Math.sin(ph) * Math.sin(Math.PI * k);
    }
  }
  return normalize(o, 0.3);
}

export function foghorn(): Mono {
  const n = Math.floor(3.2 * SR);
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = Math.min(1, t / 0.3) * Math.min(1, (3.0 - t) / 0.6);
    o[i] = (Math.sin(2 * Math.PI * 108 * t) + 0.6 * Math.sin(2 * Math.PI * 108.7 * t * 2) + 0.3 * Math.sin(2 * Math.PI * 216 * t * 1.5)) * Math.max(0, a);
  }
  return normalize(lowpass(o, 700), 0.6);
}

function loopify(x: Float32Array): Float32Array {
  const f = Math.floor(0.25 * SR);
  for (let i = 0; i < f; i++) {
    const k = i / f;
    x[i] = x[i]! * k + x[x.length - f + i]! * (1 - k);
  }
  return x.subarray(0, x.length - f);
}

// ------------------------------------------------------------------ reverb impulse responses
export function impulse(kind: 'outdoor' | 'room' | 'hall' | 'corridor', seed: number): [Float32Array, Float32Array] {
  const r = rng(seed);
  const len = kind === 'hall' ? 2.6 : kind === 'outdoor' ? 1.8 : kind === 'corridor' ? 1.1 : 0.6;
  const n = Math.floor(len * SR);
  const mk = () => {
    const a = noise(n, r);
    const decay = kind === 'hall' ? 0.7 : kind === 'outdoor' ? 0.35 : kind === 'corridor' ? 0.25 : 0.12;
    for (let i = 0; i < n; i++) a[i]! *= Math.exp(-i / (decay * SR));
    if (kind === 'outdoor') {
      // discrete echoes off containers/superstructure
      for (let k = 0; k < 6; k++) {
        const at = Math.floor((0.08 + r() * 0.7) * SR);
        for (let i = 0; i < 400 && at + i < n; i++) a[at + i]! += (r() * 2 - 1) * Math.exp(-i / 80) * 0.6;
      }
      lowpass(a, 2500);
    } else if (kind === 'corridor') lowpass(a, 4000);
    return a;
  };
  return [mk(), mk()];
}

// ------------------------------------------------------------------ gear
/** A fragmentation grenade: hard front, chest-deep body, debris falling afterwards. */
export function explosion(seed: number, variant: 'close' | 'distant'): Mono {
  const r = rng(seed);
  const n = Math.floor((variant === 'close' ? 2.4 : 2.9) * SR);
  const out = new Float32Array(n);
  if (variant === 'close') {
    mixInto(out, env(highpass(noise(n, r), 1800), 0.0002, 0.012), 1.1);
    mixInto(out, env(sweep(n, 150, 34, 0.05), 0.0008, 0.24), 2.0);
    mixInto(out, env(lowpass(noise(n, r), 1500), 0.001, 0.13), 1.6);
    mixInto(out, env(lowpass(lowpass(noise(n, r), 520), 420), 0.01, 0.62, 0.03), 2.2);
    // splinters and grit come down
    for (let i = 0; i < 26; i++) {
      const at = 0.18 + Math.pow(r(), 1.6) * 1.5;
      const m = Math.floor(0.05 * SR);
      mixInto(out, env(bandpass(noise(m, r), 1400 + r() * 4200, 5), 0.0005, 0.006 + r() * 0.012), 0.05 + r() * 0.12, at);
    }
    saturate(out, 2.2);
    return normalize(out, 0.98);
  }
  mixInto(out, env(sweep(n, 90, 30, 0.09), 0.004, 0.4), 1.4);
  mixInto(out, env(lowpass(lowpass(noise(n, r), 420), 340), 0.012, 0.85), 2.4);
  saturate(out, 1.2);
  return normalize(out, 0.75);
}

/** Flashbang: a dry, very short crack with little body. */
export function flashBang(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(1.1 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(highpass(noise(n, r), 900), 0.0002, 0.028), 1.6);
  mixInto(out, env(sweep(n, 260, 70, 0.02), 0.0006, 0.09), 1.3);
  mixInto(out, env(lowpass(noise(n, r), 1300), 0.004, 0.24, 0.02), 0.9);
  saturate(out, 2);
  return normalize(out, 0.95);
}

/** Ringing ears after a flash or a close blast. */
export function earRing(): Mono {
  const n = Math.floor(3.4 * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const e = Math.min(1, t * 14) * Math.pow(1 - t / 3.4, 1.7);
    out[i] = (Math.sin(2 * Math.PI * 4120 * t) * 0.6 + Math.sin(2 * Math.PI * 4163 * t) * 0.3 + Math.sin(2 * Math.PI * 6230 * t) * 0.12) * e;
  }
  return normalize(out, 0.3);
}

/** Smoke grenade: igniter pop, then a long hiss that dies down. */
export function smokeHiss(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(4.2 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(bandpass(noise(n, r), 1100, 1.2), 0.0005, 0.03), 0.9);
  const h = highpass(lowpass(noise(n, r), 5200), 1500);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i]! += h[i]! * 0.5 * Math.min(1, t * 6) * Math.pow(1 - t / 4.2, 1.3) * (0.85 + 0.15 * Math.sin(t * 31 + Math.sin(t * 7)));
  }
  return normalize(out, 0.6);
}

/** Pin drawn: a ring slides, the lever springs. */
export function pinPull(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.32 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(bandpass(noise(n, r), 4200, 3), 0.01, 0.03), 0.35);
  mixInto(out, env(modes(n, [3100, 4700, 6900], [0.05, 0.035, 0.02], r), 0.0005, 0.06, 0.05), 0.9);
  mixInto(out, env(modes(n, [1500, 2600], [0.02, 0.015], r), 0.0005, 0.02, 0.17), 0.5);
  return normalize(out, 0.5);
}

/** Grenade body bouncing off something hard. */
export function grenadeBounce(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.22 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(modes(n, [620 + r() * 120, 1480, 2350, 3700], [0.045, 0.03, 0.018, 0.01], r), 0.0004, 0.05), 1);
  mixInto(out, env(lowpass(noise(n, r), 700), 0.0008, 0.02), 0.7);
  return normalize(out, 0.6);
}

/** Medicine and plates; each is one gesture that ends when the item takes effect. */
export function useSound(kind: 'bandage' | 'kit' | 'drink' | 'pills' | 'plate', seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(1.5 * SR);
  const out = new Float32Array(n);
  const rip = (at: number, len: number, f: number, v: number) => mixInto(out, env(bandpass(noise(Math.floor(len * SR), r), f, 1.1), len * 0.3, len * 0.35), v, at);
  const click = (at: number, f: number[], v: number) => mixInto(out, env(modes(Math.floor(0.16 * SR), f, [0.025, 0.018, 0.012], r), 0.0005, 0.03), v, at);
  if (kind === 'bandage') {
    rip(0.02, 0.2, 2600, 0.8);
    for (let i = 0; i < 4; i++) rip(0.32 + i * 0.24, 0.2, 1100 + r() * 500, 0.4);
  } else if (kind === 'kit') {
    click(0.03, [1300, 2500, 3900], 0.8);
    click(0.13, [1500, 2800], 0.6);
    rip(0.26, 0.24, 1500, 0.5);
    rip(0.62, 0.26, 2300, 0.55);
    rip(1.0, 0.24, 1200, 0.4);
  } else if (kind === 'drink') {
    click(0.03, [2100, 3600, 5200], 0.7);
    mixInto(out, env(highpass(noise(Math.floor(0.5 * SR), r), 3400), 0.004, 0.14), 0.7, 0.06);
    for (let i = 0; i < 3; i++) mixInto(out, env(sweep(Math.floor(0.16 * SR), 210, 120, 0.05), 0.02, 0.05), 0.55, 0.55 + i * 0.27);
  } else if (kind === 'pills') {
    for (let i = 0; i < 11; i++) click(0.03 + r() * 0.5, [2700 + r() * 1500, 4600 + r() * 900], 0.22 + r() * 0.2);
    click(0.66, [1700, 3100], 0.5);
  } else {
    rip(0.02, 0.26, 900, 0.7);
    rip(0.4, 0.3, 700, 0.6);
    mixInto(out, env(modes(Math.floor(0.3 * SR), [310, 620, 1150], [0.05, 0.03, 0.02], r), 0.001, 0.06), 1.1, 0.86);
    rip(1.0, 0.2, 2400, 0.5);
  }
  return normalize(out, 0.55);
}

/** Medicine took effect: a breath out and a soft rising pair of notes. */
export function healDone(): Mono {
  const r = rng(57);
  const n = Math.floor(0.62 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(bandpass(noise(Math.floor(0.4 * SR), r), 900, 0.8), 0.12, 0.16), 0.5);
  mixInto(out, env(modes(Math.floor(0.4 * SR), [392, 784], [0.16, 0.08], r), 0.01, 0.14), 0.5, 0.1);
  mixInto(out, env(modes(Math.floor(0.4 * SR), [523.3, 1046.5], [0.2, 0.09], r), 0.01, 0.18), 0.55, 0.2);
  return normalize(out, 0.5);
}

/** Bullet on an armour plate, as the shooter hears it confirmed: duller than flesh, with a ring. */
export function armorTick(): Mono {
  const r = rng(41);
  const n = Math.floor(0.14 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(modes(n, [980, 1870, 3140], [0.035, 0.025, 0.012], r), 0.0004, 0.035), 1);
  mixInto(out, env(lowpass(noise(n, r), 1300), 0.0004, 0.012), 0.6);
  return normalize(out, 0.5);
}

/** The plate gives way. */
export function armorBreak(): Mono {
  const r = rng(43);
  const n = Math.floor(0.5 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(highpass(noise(n, r), 1600), 0.0004, 0.03), 0.8);
  for (let i = 0; i < 7; i++) mixInto(out, env(modes(Math.floor(0.12 * SR), [1500 + r() * 2600, 3200 + r() * 2400], [0.03, 0.02], r), 0.0004, 0.03), 0.5 - i * 0.05, i * 0.022 + r() * 0.02);
  return normalize(out, 0.55);
}

/** Pouch picked up: cloth and a buckle. */
export function pouch(seed: number): Mono {
  const r = rng(seed);
  const n = Math.floor(0.3 * SR);
  const out = new Float32Array(n);
  mixInto(out, env(bandpass(noise(n, r), 1300, 0.9), 0.03, 0.06), 0.7);
  mixInto(out, env(modes(n, [1900, 3300], [0.02, 0.012], r), 0.0005, 0.025, 0.12), 0.7);
  return normalize(out, 0.5);
}
