/**
 * Procedural, tileable PBR textures (albedo / normal / ORM) generated on the CPU at boot.
 * No downloaded texture files: everything here is original and licence-free by construction.
 */

export interface TexSet {
  size: number;
  albedo: Uint8Array; // RGBA (alpha used by grate/glass)
  normal: Uint8Array; // RGBA tangent space
  orm: Uint8Array; // R = ao, G = roughness, B = metallic
}

// ------------------------------------------------------------------ periodic value noise
function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Tileable value noise with period p (in lattice cells). */
export function vnoise(x: number, y: number, p: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (a: number) => ((a % p) + p) % p;
  const a = hash2(m(xi), m(yi), seed), b = hash2(m(xi + 1), m(yi), seed);
  const c = hash2(m(xi), m(yi + 1), seed), d = hash2(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, p: number, seed: number, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f, p * f, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / norm;
}

export function hexRgb(h: string): [number, number, number] {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0: number, e1: number, x: number) => {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export interface Sample {
  r: number;
  g: number;
  b: number;
  a: number;
  h: number; // height 0..1
  rough: number;
  metal: number;
  ao: number;
}

type Painter = (u: number, v: number, s: Sample) => void;

function build(size: number, painter: Painter, bump = 1): TexSet {
  const n = size * size;
  const albedo = new Uint8Array(n * 4);
  const normal = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  const height = new Float32Array(n);
  const s: Sample = { r: 0, g: 0, b: 0, a: 1, h: 0.5, rough: 0.6, metal: 0, ao: 1 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      s.r = s.g = s.b = 0.5;
      s.a = 1;
      s.h = 0.5;
      s.rough = 0.6;
      s.metal = 0;
      s.ao = 1;
      painter(x / size, y / size, s);
      const i = y * size + x;
      albedo[i * 4] = sat(s.r) * 255;
      albedo[i * 4 + 1] = sat(s.g) * 255;
      albedo[i * 4 + 2] = sat(s.b) * 255;
      albedo[i * 4 + 3] = sat(s.a) * 255;
      orm[i * 4] = sat(s.ao) * 255;
      orm[i * 4 + 1] = sat(s.rough) * 255;
      orm[i * 4 + 2] = sat(s.metal) * 255;
      orm[i * 4 + 3] = 255;
      height[i] = s.h;
    }
  }
  const k = bump * size / 256;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x - 1 + size) % size)]!;
      const r = height[y * size + ((x + 1) % size)]!;
      const u = height[((y - 1 + size) % size) * size + x]!;
      const d = height[((y + 1) % size) * size + x]!;
      let nx = (l - r) * k, ny = (u - d) * k;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      const i = (y * size + x) * 4;
      normal[i] = (nx * 0.5 + 0.5) * 255;
      normal[i + 1] = (ny * 0.5 + 0.5) * 255;
      normal[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      normal[i + 3] = 255;
    }
  }
  return { size, albedo, normal, orm };
}

// ------------------------------------------------------------------ material painters
function paint(s: Sample, c: [number, number, number], k = 1): void {
  s.r = c[0] * k;
  s.g = c[1] * k;
  s.b = c[2] * k;
}

/** Shared "worn painted steel" logic. */
function paintedSteel(u: number, v: number, s: Sample, base: string, opt: { seed: number; rust: number; grime: number; streaks: number; plate: number; rough: number; chips?: number; dark?: string }): void {
  const c = hexRgb(base);
  const n = fbm(u * 8, v * 8, 8, opt.seed);
  const fine = vnoise(u * 128, v * 128, 128, opt.seed + 3);
  let k = 0.9 + n * 0.18 + (fine - 0.5) * 0.05;
  // plate seams
  let h = 0.55 + (fine - 0.5) * 0.04;
  if (opt.plate > 0) {
    const pu = (u * opt.plate) % 1, pv = (v * opt.plate * 0.5) % 1;
    const seam = Math.min(pu, 1 - pu, pv, 1 - pv) * 64;
    if (seam < 1) {
      h -= (1 - seam) * 0.25;
      k *= 0.78 + seam * 0.22;
    }
    // weld bead along seams
    if (seam > 1 && seam < 2.2) h += 0.06;
  }
  paint(s, c, k);
  s.rough = opt.rough + n * 0.1;
  s.metal = 0.15;
  // vertical grime streaks
  if (opt.streaks > 0) {
    const st = fbm(u * 24, v * 1.5, 24, opt.seed + 9, 3);
    const streak = smooth(0.55, 0.85, st) * opt.streaks;
    s.r *= 1 - streak * 0.45;
    s.g *= 1 - streak * 0.5;
    s.b *= 1 - streak * 0.55;
    s.r += streak * 0.08;
  }
  // rust patches
  if (opt.rust > 0) {
    const rn = fbm(u * 6 + 3.1, v * 6 + 1.7, 6, opt.seed + 21, 5);
    const rust = smooth(1 - opt.rust * 0.36, 1 - opt.rust * 0.2, rn) * 0.85;
    if (rust > 0) {
      const rc: [number, number, number] = [0.42 + fine * 0.15, 0.2 + fine * 0.08, 0.09];
      s.r = mix(s.r, rc[0], rust);
      s.g = mix(s.g, rc[1], rust);
      s.b = mix(s.b, rc[2], rust);
      s.rough = mix(s.rough, 0.9, rust);
      s.h += rust * 0.08 * fine;
    }
  }
  // paint chips revealing dark steel
  if (opt.chips) {
    const ch = vnoise(u * 40, v * 40, 40, opt.seed + 33);
    const ck = opt.chips * 0.45;
    const chip = smooth(1 - ck, 1 - ck * 0.6, ch * (0.6 + n * 0.6)) * 0.8;
    if (chip > 0) {
      const d = hexRgb(opt.dark ?? '#2a2c2e');
      s.r = mix(s.r, d[0], chip);
      s.g = mix(s.g, d[1], chip);
      s.b = mix(s.b, d[2], chip);
      s.metal = mix(s.metal, 0.75, chip);
      s.rough = mix(s.rough, 0.4, chip);
      s.h -= chip * 0.05;
    }
  }
  // grime
  if (opt.grime > 0) {
    const g = fbm(u * 3 + 7, v * 3, 3, opt.seed + 41);
    const gm = smooth(0.45, 0.8, g) * opt.grime;
    s.r *= 1 - gm * 0.22;
    s.g *= 1 - gm * 0.21;
    s.b *= 1 - gm * 0.19;
    s.ao = 1 - gm * 0.3;
  }
  s.h = h + (s.h - 0.5);
}

export const PAINTERS: Record<string, { p: Painter; bump: number; alpha?: boolean }> = {
  deck: {
    bump: 3,
    p: (u, v, s) => {
      paintedSteel(u, v, s, '#56625d', { seed: 1, rust: 0.55, grime: 0.8, streaks: 0, plate: 2, rough: 0.55, chips: 0.25 });
      // painted walkway stripe area w/ anti-slip grit
      const grit = vnoise(u * 256, v * 256, 256, 7);
      s.h += (grit - 0.5) * 0.08;
      s.rough += (grit - 0.5) * 0.1;
    },
  },
  deck_wet: {
    bump: 3,
    p: (u, v, s) => {
      PAINTERS.deck!.p(u, v, s);
      const puddle = fbm(u * 4 + 11, v * 4 + 5, 4, 77);
      const wet = smooth(0.45, 0.6, puddle);
      s.r *= 0.78;
      s.g *= 0.8;
      s.b *= 0.82;
      s.rough = mix(s.rough * 0.6, 0.04, wet);
      s.h = mix(s.h, 0.5, wet * 0.8);
    },
  },
  hull: {
    bump: 2,
    p: (u, v, s) => paintedSteel(u, v, s, '#1e2a33', { seed: 2, rust: 0.7, grime: 0.5, streaks: 1, plate: 1, rough: 0.5, chips: 0.15 }),
  },
  hull_red: {
    bump: 2,
    p: (u, v, s) => paintedSteel(u, v, s, '#7a2a22', { seed: 3, rust: 0.4, grime: 0.7, streaks: 0.7, plate: 1, rough: 0.6 }),
  },
  superstructure: {
    bump: 2,
    p: (u, v, s) => paintedSteel(u, v, s, '#c8c9c2', { seed: 4, rust: 0.55, grime: 0.9, streaks: 1.1, plate: 1, rough: 0.5, chips: 0.12 }),
  },
  wall_inner: {
    bump: 1.5,
    p: (u, v, s) => {
      paintedSteel(u, v, s, '#a9b3a8', { seed: 5, rust: 0.15, grime: 0.6, streaks: 0.3, plate: 2, rough: 0.45 });
      // lower wainscot band darker
      const band = (v * 2) % 1;
      if (band > 0.72) {
        s.r *= 0.7;
        s.g *= 0.72;
        s.b *= 0.72;
      }
    },
  },
  floor_inner: {
    bump: 1.5,
    p: (u, v, s) => {
      const tu = (u * 8) % 1, tv = (v * 8) % 1;
      const ti = Math.floor(u * 8) + Math.floor(v * 8) * 8;
      const tone = hash2(ti, 1, 3) * 0.08;
      const c = hexRgb('#6b3e2e');
      const n = fbm(u * 16, v * 16, 16, 9);
      paint(s, c, 0.85 + tone + n * 0.15);
      const gap = Math.min(tu, 1 - tu, tv, 1 - tv) * 40;
      if (gap < 1) {
        s.r *= 0.6;
        s.g *= 0.6;
        s.b *= 0.6;
        s.h = 0.4;
      }
      s.rough = 0.35 + n * 0.2;
    },
  },
  steel_dark: {
    bump: 1.5,
    p: (u, v, s) => paintedSteel(u, v, s, '#3a3f44', { seed: 6, rust: 0.45, grime: 0.6, streaks: 0.4, plate: 1, rough: 0.45, chips: 0.2, dark: '#62676c' }),
  },
  steel_yellow: {
    bump: 2,
    p: (u, v, s) => paintedSteel(u, v, s, '#d19d1c', { seed: 7, rust: 0.5, grime: 0.8, streaks: 0.8, plate: 1, rough: 0.5, chips: 0.35 }),
  },
  rail: {
    bump: 1,
    p: (u, v, s) => paintedSteel(u, v, s, '#d6b23a', { seed: 8, rust: 0.6, grime: 0.6, streaks: 0, plate: 0, rough: 0.45, chips: 0.4 }),
  },
  pipe: {
    bump: 1,
    p: (u, v, s) => paintedSteel(u, v, s, '#5d6b63', { seed: 9, rust: 0.6, grime: 0.5, streaks: 0.2, plate: 0, rough: 0.5, chips: 0.2 }),
  },
  ceiling: {
    bump: 1,
    p: (u, v, s) => paintedSteel(u, v, s, '#8b928c', { seed: 10, rust: 0.2, grime: 1, streaks: 0, plate: 2, rough: 0.6 }),
  },
  hatch: {
    bump: 3,
    p: (u, v, s) => {
      paintedSteel(u, v, s, '#6a3b26', { seed: 11, rust: 0.5, grime: 0.7, streaks: 0, plate: 0, rough: 0.55, chips: 0.3 });
      const rib = (u * 6) % 1;
      if (rib < 0.12) {
        s.h += 0.3;
        s.r *= 1.1;
        s.g *= 1.08;
      }
    },
  },
  crate: {
    bump: 3,
    p: (u, v, s) => {
      const plank = Math.floor(v * 5);
      const pv = (v * 5) % 1;
      const grain = fbm(u * 2 + plank * 3.1, v * 40, 2, 12 + plank, 4);
      const c = hexRgb('#8f6b42');
      paint(s, c, 0.75 + grain * 0.4 + hash2(plank, 0, 4) * 0.12);
      s.rough = 0.8;
      s.h = 0.5 + grain * 0.15;
      if (pv < 0.04 || pv > 0.96) {
        s.r *= 0.45;
        s.g *= 0.45;
        s.b *= 0.45;
        s.h = 0.3;
      }
      // stencil band
      const st = Math.abs(u - 0.5) < 0.3 && Math.abs(v - 0.5) < 0.07 && vnoise(u * 90, v * 90, 90, 5) > 0.35;
      if (st) {
        s.r *= 0.35;
        s.g *= 0.35;
        s.b *= 0.35;
      }
    },
  },
  concrete: {
    bump: 2,
    p: (u, v, s) => {
      const n = fbm(u * 6, v * 6, 6, 13, 5);
      const f = vnoise(u * 200, v * 200, 200, 14);
      paint(s, hexRgb('#8a8a86'), 0.75 + n * 0.3 + (f - 0.5) * 0.08);
      s.rough = 0.85;
      s.h = n * 0.5 + f * 0.2;
    },
  },
  rubber: {
    bump: 2,
    p: (u, v, s) => {
      const d = (Math.sin(u * Math.PI * 64) * Math.sin(v * Math.PI * 64)) > 0.6 ? 1 : 0;
      paint(s, hexRgb('#1d1f20'), 0.9 + d * 0.15);
      s.h = 0.5 + d * 0.2;
      s.rough = 0.85;
    },
  },
  grate: {
    bump: 2,
    alpha: true,
    p: (u, v, s) => {
      const gu = (u * 16) % 1, gv = (v * 32) % 1;
      const bar = gu < 0.2 || gv < 0.25;
      paintedSteel(u, v, s, '#4b5152', { seed: 15, rust: 0.6, grime: 0.5, streaks: 0, plate: 0, rough: 0.5, chips: 0.2 });
      s.metal = 0.5;
      if (!bar) {
        s.a = 0;
        s.h = 0;
      } else s.h = gu < 0.2 ? 0.8 : 0.65;
    },
  },
  glass: {
    bump: 0.5,
    alpha: true,
    p: (u, v, s) => {
      const n = fbm(u * 5, v * 5, 5, 16);
      paint(s, hexRgb('#1d3140'), 0.9);
      s.a = 0.35 + n * 0.25;
      s.rough = 0.05 + smooth(0.6, 0.8, n) * 0.4;
      s.metal = 0.1;
    },
  },
  container_paint: {
    bump: 2,
    p: (u, v, s) => {
      // grey-scale so containers can be instance-tinted; slight grime + rust
      paintedSteel(u, v, s, '#d9d9d9', { seed: 18, rust: 0.6, grime: 0.9, streaks: 1, plate: 0, rough: 0.55, chips: 0.25, dark: '#4a4a4a' });
    },
  },
  water_normal: {
    bump: 6,
    p: (u, v, s) => {
      s.h = fbm(u * 8, v * 8, 8, 31, 5) * 0.7 + fbm(u * 24 + 3, v * 24, 24, 32, 3) * 0.3;
    },
  },
};

export function generate(name: string, size: number): TexSet {
  const def = PAINTERS[name] ?? PAINTERS.steel_dark!;
  return build(size, def.p, def.bump);
}

// ------------------------------------------------------------------ camos
export function camoTexture(params: Record<string, string | number>, size = 256): TexSet {
  const a = hexRgb(String(params.a ?? '#555555'));
  const b = hexRgb(String(params.b ?? '#888888'));
  const c = hexRgb(String(params.c ?? '#222222'));
  const pattern = String(params.pattern ?? 'blotch');
  return build(size, (u, v, s) => {
    let col = a;
    let rough = 0.55, metal = 0.1;
    if (pattern === 'blotch') {
      const n1 = fbm(u * 4, v * 4, 4, 51), n2 = fbm(u * 5 + 3, v * 5, 5, 52);
      col = n1 > 0.58 ? b : n2 > 0.6 ? c : a;
    } else if (pattern === 'digital') {
      const q = 32;
      const qu = Math.floor(u * q) / q, qv = Math.floor(v * q) / q;
      const n1 = fbm(qu * 4, qv * 4, 4, 53), n2 = fbm(qu * 4 + 9, qv * 4, 4, 54);
      col = n1 > 0.56 ? b : n2 > 0.6 ? c : a;
    } else if (pattern === 'stripe') {
      const w = Math.sin((u * 3 + fbm(u * 3, v * 3, 3, 55) * 1.4 + v * 0.6) * Math.PI * 4);
      col = w > 0.55 ? c : w > -0.1 ? b : a;
    } else if (pattern === 'metal') {
      const n = fbm(u * 2, v * 30, 2, 56, 3);
      col = [mix(a[0], b[0], n), mix(a[1], b[1], n), mix(a[2], b[2], n)];
      rough = 0.22;
      metal = 1;
    } else if (pattern === 'two') {
      col = v + fbm(u * 3, v * 3, 3, 57) * 0.3 > 0.62 ? c : a;
      if (Math.abs(((u + v) * 6) % 1 - 0.5) < 0.04) col = b;
    } else if (pattern === 'weave') {
      const wu = (u * 24) % 1, wv = (v * 24) % 1;
      const over = (Math.floor(u * 24) + Math.floor(v * 24)) % 2 === 0;
      const t = over ? Math.sin(wu * Math.PI) : Math.sin(wv * Math.PI);
      col = [mix(c[0], b[0], t), mix(c[1], b[1], t), mix(c[2], b[2], t)];
      s.h = t;
      rough = 0.35;
    } else if (pattern === 'wave') {
      const w = Math.sin((v * 5 + Math.sin(u * Math.PI * 4) * 0.25) * Math.PI * 2);
      col = w > 0.5 ? b : w > -0.3 ? a : c;
    } else if (pattern === 'marble') {
      const n = fbm(u * 3, v * 3, 3, 58, 5);
      const vein = Math.abs(Math.sin((u * 4 + n * 4) * Math.PI));
      col = vein < 0.06 ? c : vein < 0.2 ? b : a;
      rough = 0.3;
      metal = vein < 0.06 ? 1 : 0.1;
    }
    paint(s, col, 0.95 + vnoise(u * 64, v * 64, 64, 59) * 0.1);
    s.rough = rough;
    s.metal = metal;
  }, 1);
}
