/**
 * How people move: turns of the joints over time, read from assets/people/moves.gz (written by blender/people/clips.py, which
 * tells where each comes from). There is one set for women and one for men, because their legs differ in length.
 *
 * The engine's own animations are not used for figures. Every one blends these samples itself, picture by picture: that costs a
 * few hundred small sums each, and leaves room for what a shooter needs on top (aiming through the back, legs that follow the
 * way walked, both hands on the weapon).
 */
export const LOOPS = ['walk', 'jog', 'run', 'cwalk'] as const;
export const STILLS = ['idle', 'ready', 'cidle', 'slide', 'prone', 'air'] as const;
export type Loop = (typeof LOOPS)[number];
export type Still = (typeof STILLS)[number];
export type MoveId = Loop | Still | 'death';

export interface Move {
  /** Seconds. */
  dur: number;
  /** Samples; in a loop the last is the first again. */
  n: number;
  /** Metres per second the ground runs under the feet. Loops of the gait hold one step of each foot and begin with the left one ahead. */
  speed: number;
  /** Per joint n (or one) times x, y, z, w, in the frame of the joint above; null: as at rest. */
  turns: (Float32Array | null)[];
  /** n times x, y, z of the pelvis, in the frame of the joint above. */
  pelvis: Float32Array;
}

/** What people of the same build have in common. */
export interface Build {
  /** Length of the thigh: tells whose movements somebody gets. */
  thigh: number;
  moves: Record<MoveId, Move>;
  /** The turns that put the right hand round the grip of a pistol held out ahead. */
  grip: Map<number, readonly [number, number, number, number]>;
}

export interface Moves {
  joints: string[];
  builds: Build[];
}

interface Head {
  joints: string[];
  kinds: Record<string, { thigh: number; grip: Record<string, [number, number, number, number]>; clips: Record<string, { seconds: number; n: number; speed: number; pelvis: number; tracks: Record<string, [number, number]> }> }>;
}

export function readMoves(raw: Uint8Array): Moves {
  const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + size))) as Head;
  // a copy, so that the numbers begin where numbers of two bytes may
  const data = new Int16Array(new Uint8Array(raw.subarray(4 + size)).buffer);
  /** Whole numbers, each as what it adds to the one before; one number after the other for all samples. */
  const track = (at: number, n: number, wide: number, unit: number): Float32Array => {
    const out = new Float32Array(n * wide);
    for (let c = 0; c < wide; c++)
      for (let i = 0, v = 0; i < n; i++) {
        v = ((v + data[at + c * n + i]!) << 16) >> 16;
        out[i * wide + c] = v * unit;
      }
    return out;
  };
  const place = new Map(head.joints.map((n, i) => [n, i]));
  const builds = Object.values(head.kinds).map((k): Build => ({
    thigh: k.thigh,
    grip: new Map(Object.entries(k.grip).map(([j, q]) => [place.get(j)!, q])),
    moves: Object.fromEntries(Object.entries(k.clips).map(([id, c]) => {
      const turns: Move['turns'] = head.joints.map(() => null);
      for (const [j, [at, n]] of Object.entries(c.tracks)) turns[place.get(j)!] = track(at, n, 4, 1 / 32767);
      return [id, { dur: c.seconds, n: c.n, speed: c.speed, turns, pelvis: track(c.pelvis, c.n, 3, 1e-4) } satisfies Move];
    })) as Record<MoveId, Move>,
  }));
  return { joints: head.joints, builds };
}

/** Whoever has thighs of this length moves like these. */
export const buildFor = (m: Moves, thigh: number): Build => m.builds.reduce((a, b) => (Math.abs(b.thigh - thigh) < Math.abs(a.thigh - thigh) ? b : a));

/**
 * Adds a sample of a move, `w` times: turns to `turns` (four per joint, `rest` where the move leaves a joint alone) and the
 * place of the pelvis to `pelvis`. `at`: 0 to 1, beyond that it starts again (`loop`) or stays at the end.
 */
export function addMove(m: Move, at: number, loop: boolean, w: number, rest: Float32Array, turns: Float32Array, pelvis: Float32Array): void {
  const u = loop ? at - Math.floor(at) : Math.min(1, Math.max(0, at)), f = u * (m.n - 1), i = Math.min(m.n - 2, Math.floor(f)), a = f - i;
  for (let b = 0; b < m.turns.length; b++) {
    const t = m.turns[b], o = b * 4, r = t ?? rest, moving = t !== null && t !== undefined && t.length > 4;
    const p = moving ? i * 4 : t ? 0 : o, q = moving ? p + 4 : p;
    const x = r[p]! + (r[q]! - r[p]!) * a, y = r[p + 1]! + (r[q + 1]! - r[p + 1]!) * a, z = r[p + 2]! + (r[q + 2]! - r[p + 2]!) * a, v = r[p + 3]! + (r[q + 3]! - r[p + 3]!) * a;
    // the same turn can be written with either sign: take the one that is nearer to what is there already
    const s = turns[o]! * x + turns[o + 1]! * y + turns[o + 2]! * z + turns[o + 3]! * v < 0 ? -w : w;
    turns[o] = turns[o]! + x * s;
    turns[o + 1] = turns[o + 1]! + y * s;
    turns[o + 2] = turns[o + 2]! + z * s;
    turns[o + 3] = turns[o + 3]! + v * s;
  }
  for (let c = 0; c < 3; c++) {
    const p = m.pelvis[i * 3 + c]!;
    pelvis[c] = pelvis[c]! + (p + (m.pelvis[i * 3 + 3 + c]! - p) * a) * w;
  }
}
