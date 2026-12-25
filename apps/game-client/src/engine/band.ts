import { Color3, Mesh, PBRMaterial, Quaternion, Vector3, VertexBuffer, VertexData, type Scene, type Skeleton, type Texture } from './babylon';
import { copyMaterial } from './copyMaterial';
import type { Wrap } from './gearMoves';
import type { Arm } from './hands/arm';
import { limitLights } from './lightLimit';
import { unseen } from './unseen';

/**
 * Bandages round the left forearm. They are cut to the arm of whoever wears it, over the sleeve if there is one: the outside of the arm is
 * felt out once, in the pose the model was made in, and a strip is laid round it that moves with the arm's own joints. While it is wound,
 * only so much of it is drawn as lies there already.
 */

/** Rows for each turn, and points across the strip: down at an edge, four on top, down at the other. */
const ROUND = 26, ACROSS = [0, 0, 0.34, 0.66, 1, 1] as const, N = ACROSS.length;
/** What a bandage is like: turns, width (m), how much further up each goes (m), where the first one lies (m from the wrist), thickness (m). */
const KINDS: Record<Wrap, { turns: number; wide: number; step: number; from: number; thick: number; colour: Color3 }> = {
  gauze: { turns: 1.08, wide: 0.058, step: 0.016, from: 0.056, thick: 0.0011, colour: new Color3(0.8, 0.77, 0.67) },
  elastic: { turns: 2.08, wide: 0.07, step: 0.026, from: 0.056, thick: 0.0014, colour: new Color3(0.8, 0.745, 0.62) },
};
/** Between the arm and the roll the cloth is stretched, so that there is room for the fingers under the arm: over so much (m), and more round a thick sleeve (times the radius); and the most rows that takes. */
const REACH = 0.052, MORE = 0.7, FREE = 9;
/** Where round the arm it begins (rad from the back of the elbow). */
const BEGIN = 1.65;
/** The arm is felt out in cells: rows of half a centimetre from the wrist to the elbow, and so many round it. */
const CELL = 0.005, FIRST = -0.02, ROWS = 48, COLS = 48;
/** A compress under a bandage: half of it along and half of it round the arm (m), and how much it still stands out when it is pressed on (m). */
const PAD = { along: 0.052, round: 0.054, high: 0.0076 };
/** What an old bandage adds where a new one or a hand comes (m). */
const OLD = 0.003;
/** Joints that carry skin there. */
const JOINTS = ['lowerarm', 'twist', 'hand', 'upperarm'] as const;

/** Where the bandage comes off the roll: a point on it, which way is off the arm, which way to the hand, and how much lies already (m; and as turns round the arm). */
export interface Front {
  p: Vector3;
  n: Vector3;
  a: Vector3;
  way: number;
  turns: number;
}

interface Cut {
  rows: number;
  length: number;
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  ids: Float32Array;
  weights: Float32Array;
  /** Where every corner lies: from the wrist up (m), and round the arm (rad). */
  up: Float32Array;
  round: Float32Array;
}
/** One bandage there is or was. */
interface Strip {
  mesh: Mesh;
  which: Wrap | null;
  pos: Float32Array;
  nor: Float32Array;
  /** 0..1 of it lie on the arm. */
  u: number;
  /** How far each corner is off the arm because of what lies under it (m). */
  lift: Float32Array;
}

const MOST = Math.ceil(Math.max(...Object.values(KINDS).map((k) => k.turns)) * ROUND) + 1 + FREE;
/** An angle between −π and π. */
const turned = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const ease = (k: number): number => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};

export class Bands {
  readonly front: Front = { p: new Vector3(0, -0.1, 0.4), n: new Vector3(0, 1, 0), a: new Vector3(1, 0, 0), way: 0, turns: 0 };
  private readonly strips: [Strip, Strip];
  private readonly cuts: Record<Wrap, Cut>;
  private readonly skeleton: Skeleton;
  private readonly felt: Felt;
  private readonly ids: number[];
  /** The one that is being put on, and what is under it. */
  private top: Strip | null = null;

  constructor(scene: Scene, private readonly arm: Arm, private readonly cloth: Record<Wrap, PBRMaterial>, each: (m: Mesh) => void) {
    const skin = arm.outside, felt = (this.felt = feel(arm));
    this.skeleton = skin.skeleton;
    const ring = Math.round((KINDS.gauze.from - FIRST) / CELL) * COLS;
    this.reach = REACH + (MORE * felt.out.slice(ring, ring + COLS).reduce((a, b) => a + b)) / COLS;
    const ids = this.ids = JOINTS.map((n) => skin.skeleton.bones.findIndex((b) => b.name === n));
    this.cuts = { gauze: cut(felt, 'gauze', ids), elastic: cut(felt, 'elastic', ids) };
    this.strips = [0, 1].map((i): Strip => {
      const mesh = new Mesh(`band_${i}`, scene), v = new VertexData(), n = MOST * N, index: number[] = [];
      for (let r = 0; r < MOST - 1; r++) for (let c = 0; c < N - 1; c++) {
        const a = r * N + c, b = a + N;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
      v.positions = new Float32Array(n * 3);
      v.normals = new Float32Array(n * 3);
      v.uvs = new Float32Array(n * 2);
      v.indices = index;
      v.matricesIndices = new Float32Array(n * 4);
      v.matricesWeights = new Float32Array(n * 4);
      v.applyToMesh(mesh, true);
      mesh.parent = arm.root;
      mesh.skeleton = skin.skeleton;
      // one of each from the start: so both have their shaders before anybody is hurt
      mesh.material = i ? cloth.elastic : cloth.gauze;
      mesh.setBoundingInfo(skin.mesh.getBoundingInfo());
      mesh.doNotSyncBoundingInfo = true;
      each(mesh);
      mesh.setEnabled(false);
      return { mesh, which: null, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), u: 0, lift: new Float32Array(n) };
    }) as [Strip, Strip];
  }

  /** Lets so much of a bandage lie on the arm (0..1); the first time it is taken up anew, over whatever is there: an old one, or a compress `over` which it goes. `held`: 1 = its end is still at the roll, 0 = that lies too. */
  lay(which: Wrap, u: number, over: { along: number; round: number } | null = null, held = 1): void {
    const c = this.cuts[which];
    if (!this.top) {
      const s = this.strips.find((x) => !x.which) ?? this.strips[0], under = this.strips.find((x) => x !== s && x.which);
      this.top = s;
      s.which = which;
      for (let i = 0; i < c.up.length; i++) {
        const far = over ? Math.abs(turned(c.round[i]! - over.round)) * this.felt.out[clamp(Math.round((over.along - FIRST) / CELL), 0, ROWS - 1) * COLS]! : 1;
        s.lift[i] = (under ? OLD : 0) + (over ? PAD.high * ease((PAD.along + 0.006 - Math.abs(c.up[i]! - over.along)) / 0.012) * ease((PAD.round + 0.006 - far) / 0.012) : 0);
      }
      s.u = -1;
      s.mesh.material = this.cloth[which];
      const { mesh } = s, n = MOST * N, full = (a: Float32Array, k: number): Float32Array => {
        const o = new Float32Array(n * k);
        o.set(a);
        return o;
      };
      mesh.updateVerticesData(VertexBuffer.UVKind, full(c.uv, 2));
      mesh.updateVerticesData(VertexBuffer.MatricesIndicesKind, full(c.ids, 4));
      mesh.updateVerticesData(VertexBuffer.MatricesWeightsKind, full(c.weights, 4));
    }
    const s = this.top;
    if (s.u === u && this.held === held) return;
    s.u = u;
    this.held = held;
    const turns = u * KINDS[which].turns, free = this.reach * ease(turns / 0.16);
    this.short = free * (1 - held);
    this.shape(s, c, u, free * held);
    this.front.way = u * c.length + free;
    this.front.turns = turns;
  }

  /** The strip up to where it lies, and from there `free` straight on to the roll (m). */
  private shape(s: Strip, c: Cut, u: number, free: number): void {
    const at = clamp(u, 0, 1) * (c.rows - 1), n = Math.min(c.rows - 1, Math.floor(at) + 1), k = at - (n - 1), { pos } = c, { nor, pos: out } = s;
    nor.set(c.nor);
    for (let i = 0; i < n * N * 3; i++) out[i] = pos[i]! + nor[i]! * s.lift[(i / 3) | 0]!;
    // the way it goes on where it leaves the arm: turning evenly, not from row to row
    const a = (n - 1) * N, b = n * N, on = this.v1.set(0, 0, 0), step = c.length / (c.rows - 1), rows = free > 0.0005 ? FREE : 1;
    for (const [r, share] of [[n - 1, 1 - k], [n, k]] as const) {
      const from = Math.max(0, r - 2) * N + 2, to = (r + 2) * N + 2, l = Math.hypot(pos[to * 3]! - pos[from * 3]!, pos[to * 3 + 1]! - pos[from * 3 + 1]!, pos[to * 3 + 2]! - pos[from * 3 + 2]!) / share || 1;
      on.addInPlaceFromFloats((pos[to * 3]! - pos[from * 3]!) / l, (pos[to * 3 + 1]! - pos[from * 3 + 1]!) / l, (pos[to * 3 + 2]! - pos[from * 3 + 2]!) / l);
    }
    on.normalize();
    for (let i = 0; i < N; i++) {
      const lift = s.lift[a + i]! + (s.lift[b + i]! - s.lift[a + i]!) * k, f = this.v2.fromArray(c.nor, (a + i) * 3).scaleInPlace(1 - k).addInPlace(this.v3.fromArray(c.nor, (b + i) * 3).scaleInPlace(k)).normalize();
      for (let r = 0; r < rows; r++) {
        const o = (b + r * N + i) * 3, far = r === rows - 1 ? free : Math.min(free, (n + r - at) * step);
        for (let x = 0; x < 3; x++) {
          const v = x === 0 ? 'x' : x === 1 ? 'y' : 'z';
          nor[o + x] = f[v];
          out[o + x] = pos[(a + i) * 3 + x]! + (pos[(b + i) * 3 + x]! - pos[(a + i) * 3 + x]!) * k + f[v] * lift + on[v] * far;
        }
      }
    }
    s.mesh.updateVerticesData(VertexBuffer.PositionKind, out);
    s.mesh.updateVerticesData(VertexBuffer.NormalKind, nor);
    s.mesh.subMeshes[0]!.indexCount = (n + rows - 1) * (N - 1) * 6;
    s.mesh.setEnabled(at > 0.05);
    this.row = n + rows - 1;
  }
  private row = 1;
  private held = 1;
  private readonly reach: number;
  /** How far the roll is from where the end of the cloth is now, once it is torn off (m). */
  private short = 0;

  /** The arm has moved: where the roll is now. */
  follow(): void {
    const s = this.top;
    if (!s?.which) return;
    const c = this.cuts[s.which], { front: f, row } = this;
    this.skeleton.prepare(true);
    const m = this.skeleton.getTransformMatrices(s.mesh), at = (col: number, v: Vector3, turn = false): Vector3 => {
      // as the graphics card does it
      const i = (row * N + col) * 3, w = (row * N + col) * 4, from = turn ? s.nor : s.pos, [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
      v.setAll(0);
      for (let j = 0; j < 4; j++) {
        const g = c.weights[w + j]!, o = c.ids[w + j]! * 16, t = turn ? 0 : 1;
        if (g) v.addInPlaceFromFloats(g * (x * m[o]! + y * m[o + 4]! + z * m[o + 8]! + t * m[o + 12]!), g * (x * m[o + 1]! + y * m[o + 5]! + z * m[o + 9]! + t * m[o + 13]!), g * (x * m[o + 2]! + y * m[o + 6]! + z * m[o + 10]! + t * m[o + 14]!));
      }
      return v;
    };
    const near = at(1, this.v1), far = at(4, this.v2);
    f.p.copyFrom(near).addInPlace(far).scaleInPlace(0.5);
    at(2, f.a).addInPlace(at(3, this.v3)).scaleInPlace(0.5);
    f.p.copyFrom(f.a);
    f.a.copyFrom(near).subtractInPlace(far).normalize();
    at(2, f.n, true).addInPlace(at(3, this.v3, true));
    f.n.subtractInPlace(this.v3.copyFrom(f.a).scaleInPlace(Vector3.Dot(f.n, f.a))).normalize();
    f.p.addInPlace(Vector3.CrossToRef(f.a, f.n, this.v3).scaleInPlace(this.short));
  }
  private readonly v1 = new Vector3();
  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();

  /**
   * The top of the forearm as it is now, so far from the wrist: how high it is over the arm's middle, where round the arm that is, and whether that angle grows to the right (1) or to the left (-1).
   * `at`, `by`: a frame on the forearm as seen, z to the hand, y up.
   */
  topOf(along: number, at: Vector3, by: Quaternion): { high: number; round: number; way: number } {
    const { felt: f, v1, v2, v3 } = this, m = this.skeleton.getTransformMatrices(this.arm.outside.mesh), row = clamp(Math.round((along - FIRST) / CELL - 0.5), 0, ROWS - 1);
    this.skeleton.prepare(true);
    const up = v1.set(0, 1, 0).rotateByQuaternionToRef(by, v1), side = v2.set(1, 0, 0).rotateByQuaternionToRef(by, v2), top = this.top2;
    let hadX = 0, hadY = 0;
    for (let c = 0; c <= COLS; c++) {
      const cell = row * COLS + (c % COLS), round = ((c + 0.5) / COLS) * 2 * Math.PI, far = f.out[cell]!, cs = Math.cos(round) * far, sn = Math.sin(round) * far;
      const px = f.wrist.x - f.a.x * along + f.x.x * cs + f.y.x * sn, py = f.wrist.y - f.a.y * along + f.x.y * cs + f.y.y * sn, pz = f.wrist.z - f.a.z * along + f.x.z * cs + f.y.z * sn;
      v3.setAll(0);
      for (let j = 0; j < 4; j++) {
        const g = f.by[cell * 4 + j]!, o = this.ids[j]! * 16;
        if (g) v3.addInPlaceFromFloats(g * (px * m[o]! + py * m[o + 4]! + pz * m[o + 8]! + m[o + 12]!), g * (px * m[o + 1]! + py * m[o + 5]! + pz * m[o + 9]! + m[o + 13]!), g * (px * m[o + 2]! + py * m[o + 6]! + pz * m[o + 10]! + m[o + 14]!));
      }
      v3.subtractInPlace(at);
      const x = Vector3.Dot(v3, side), y = Vector3.Dot(v3, up);
      if (c && y > 0 && hadY > 0 && hadX * x <= 0) {
        const k = hadX / (hadX - x || 1);
        top.high = hadY + (y - hadY) * k + (this.worn ? OLD : 0);
        top.round = ((c - 0.5 + k) / COLS) * 2 * Math.PI;
        top.way = x > hadX ? 1 : -1;
        return top;
      }
      hadX = x;
      hadY = y;
    }
    return top;
  }
  private readonly top2 = { high: 0.045, round: 0, way: 1 };

  /**
   * Something soft that is pressed on the top of the arm: a point of it, so far to the right (measured over the arm), so far towards the hand and so
   * high over the skin, and which way it looks there (`look`: right, up, to the hand). The place on the arm is what `topOf` said last, `along` from the wrist.
   */
  press(along: number, x: number, z: number, high: number, look: Vector3, p: Vector3, n: Vector3): void {
    const { felt: f, top2: top, v1: rad, v2: tan } = this, m = this.skeleton.getTransformMatrices(this.arm.outside.mesh), far = along - z, round = top.round + (top.way * x) / Math.max(0.018, top.high);
    const out = read(f.out, 1, 0, far, round) + high + (this.worn ? OLD : 0), cs = Math.cos(round), sn = Math.sin(round);
    rad.copyFrom(f.x).scaleInPlace(cs).addInPlace(tan.copyFrom(f.y).scaleInPlace(sn));
    tan.copyFrom(f.y).scaleInPlace(cs).subtractInPlace(this.v3.copyFrom(f.x).scaleInPlace(sn)).scaleInPlace(top.way);
    const px = f.wrist.x - f.a.x * far + rad.x * out, py = f.wrist.y - f.a.y * far + rad.y * out, pz = f.wrist.z - f.a.z * far + rad.z * out;
    const nx = tan.x * look.x + rad.x * look.y + f.a.x * look.z, ny = tan.y * look.x + rad.y * look.y + f.a.y * look.z, nz = tan.z * look.x + rad.z * look.y + f.a.z * look.z;
    p.setAll(0);
    n.setAll(0);
    let all = 0;
    for (let j = 0; j < 4; j++) {
      const g = read(f.by, 4, j, far, round), o = this.ids[j]! * 16;
      if (!g) continue;
      all += g;
      p.addInPlaceFromFloats(g * (px * m[o]! + py * m[o + 4]! + pz * m[o + 8]! + m[o + 12]!), g * (px * m[o + 1]! + py * m[o + 5]! + pz * m[o + 9]! + m[o + 13]!), g * (px * m[o + 2]! + py * m[o + 6]! + pz * m[o + 10]! + m[o + 14]!));
      n.addInPlaceFromFloats(g * (nx * m[o]! + ny * m[o + 4]! + nz * m[o + 8]!), g * (nx * m[o + 1]! + ny * m[o + 5]! + nz * m[o + 9]!), g * (nx * m[o + 2]! + ny * m[o + 6]! + nz * m[o + 10]!));
    }
    p.scaleInPlace(1 / (all || 1));
    n.normalize();
  }

  /** Whoever wound it is through with it: `done`, or gave up and it comes off again. */
  end(_which: Wrap, done: boolean): void {
    const s = this.top;
    if (!s?.which) return;
    this.top = null;
    if (done) {
      for (const o of this.strips) if (o !== s) {
        if (o.which) for (let i = 0; i < s.lift.length; i++) s.lift[i] = Math.max(0, s.lift[i]! - OLD);
        this.off(o);
      }
      this.shape(s, this.cuts[s.which], 1, 0);
    } else this.off(s);
  }

  private off(s: Strip): void {
    s.which = null;
    s.mesh.setEnabled(false);
  }

  /** Where the outside of the arm is now, ring after ring from the wrist on, for tests. */
  surface(): { p: Float32Array; rows: number; cols: number } {
    const { felt: f } = this, p = new Float32Array(ROWS * COLS * 3), m = this.skeleton.getTransformMatrices(this.arm.outside.mesh);
    this.skeleton.prepare(true);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = r * COLS + c, along = FIRST + (r + 0.5) * CELL, round = ((c + 0.5) / COLS) * 2 * Math.PI, cs = Math.cos(round) * f.out[cell]!, sn = Math.sin(round) * f.out[cell]!;
      const q = f.wrist.subtract(f.a.scale(along)).addInPlace(f.x.scale(cs)).addInPlace(f.y.scale(sn));
      for (let j = 0; j < 4; j++) {
        const g = f.by[cell * 4 + j]!, o = this.ids[j]! * 16;
        for (let k = 0; k < 3; k++) p[cell * 3 + k]! += g * (q.x * m[o + k]! + q.y * m[o + 4 + k]! + q.z * m[o + 8 + k]! + m[o + 12 + k]!);
      }
    }
    return { p, rows: ROWS, cols: COLS };
  }

  /** Whether one is on, for tests. */
  get worn(): Wrap | null {
    return this.strips.find((s) => s.which && s !== this.top)?.which ?? null;
  }
  /** How much of the one in work lies on the arm. */
  get laid(): number {
    return this.top?.u ?? 0;
  }

  /** A new life: the arm is whole. */
  clear(): void {
    this.top = null;
    this.strips.forEach((s) => this.off(s));
  }

  dispose(): void {
    for (const s of this.strips) s.mesh.dispose(false, false);
  }
}

/** The outside of an arm in the pose of its model: how far out it is all round and all along, and which joints carry it there. */
interface Felt {
  wrist: Vector3;
  /** From elbow to wrist, to the back of the elbow, and square to both. */
  a: Vector3;
  x: Vector3;
  y: Vector3;
  out: Float32Array;
  by: Float32Array;
}

function feel(arm: Arm): Felt {
  const skin = arm.outside, where = (n: string) => skin.skeleton.bones.find((b) => b.name === n)!.getAbsoluteInverseBindMatrix().clone().invert();
  const elbow = where('lowerarm'), wrist = where('hand').getTranslation(), a = wrist.subtract(elbow.getTranslation()).normalize();
  const x = Vector3.TransformNormal(new Vector3(1, 0, 0), elbow);
  x.subtractInPlace(a.scale(Vector3.Dot(x, a))).normalize();
  const y = Vector3.Cross(a, x), out = new Float32Array(ROWS * COLS), by = new Float32Array(ROWS * COLS * 4);
  for (const { mesh, skeleton } of arm.skins) {
    const p = mesh.getVerticesData(VertexBuffer.PositionKind)!, ix = mesh.getIndices()!, ids = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!, ws = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
    const of = skeleton.bones.map((b) => Math.max(0, JOINTS.indexOf(b.name as (typeof JOINTS)[number])));
    // every corner as: along the arm, and sideways in two directions
    const n = p.length / 3, s = new Float32Array(n), u = new Float32Array(n), v = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const dx = p[i * 3]! - wrist.x, dy = p[i * 3 + 1]! - wrist.y, dz = p[i * 3 + 2]! - wrist.z;
      s[i] = -(dx * a.x + dy * a.y + dz * a.z);
      u[i] = dx * x.x + dy * x.y + dz * x.z;
      v[i] = dx * y.x + dy * y.y + dz * y.z;
    }
    const lo = FIRST, hi = FIRST + ROWS * CELL, w = [0, 0, 0, 0];
    for (let t = 0; t < ix.length; t += 3) {
      const [i, j, k] = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
      if (Math.max(s[i]!, s[j]!, s[k]!) < lo || Math.min(s[i]!, s[j]!, s[k]!) > hi) continue;
      const size = Math.max(Math.hypot(s[i]! - s[j]!, u[i]! - u[j]!, v[i]! - v[j]!), Math.hypot(s[k]! - s[j]!, u[k]! - u[j]!, v[k]! - v[j]!), Math.hypot(s[i]! - s[k]!, u[i]! - u[k]!, v[i]! - v[k]!)), m = clamp(Math.ceil(size / 0.003), 1, 24);
      for (let q = 0; q <= m; q++) for (let r = 0; r <= m - q; r++) {
        const b = q / m, c = r / m, d = 1 - b - c, along = s[i]! * d + s[j]! * b + s[k]! * c, g = u[i]! * d + u[j]! * b + u[k]! * c, h = v[i]! * d + v[j]! * b + v[k]! * c;
        const row = Math.floor((along - lo) / CELL), far = Math.hypot(g, h);
        if (row < 0 || row >= ROWS || far > 0.12) continue;
        const cell = row * COLS + (Math.floor(((Math.atan2(h, g) / (2 * Math.PI) + 1) % 1) * COLS) % COLS);
        if (far <= out[cell]!) continue;
        out[cell] = far;
        w.fill(0);
        for (const [e, share] of [[i, d], [j, b], [k, c]] as const) for (let z = 0; z < 4; z++) w[of[ids[e * 4 + z]!]!]! += ws[e * 4 + z]! * share;
        const all = w[0]! + w[1]! + w[2]! + w[3]! || 1;
        for (let z = 0; z < 4; z++) by[cell * 4 + z] = w[z]! / all;
      }
    }
  }
  // cells nobody has touched get what is round them
  const cell = (r: number, c: number): number => clamp(r, 0, ROWS - 1) * COLS + ((c + COLS) % COLS);
  for (let go = true, k = 0; go && k < 40; k++) {
    go = false;
    const had = out.slice();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (had[cell(r, c)]! > 0) continue;
      let n = 0;
      for (const o of [cell(r - 1, c), cell(r + 1, c), cell(r, c - 1), cell(r, c + 1)]) if (had[o]! > 0) {
        n++;
        out[cell(r, c)]! += had[o]!;
        for (let z = 0; z < 4; z++) by[cell(r, c) * 4 + z]! += by[o * 4 + z]!;
      }
      if (!n) go = true;
      else {
        out[cell(r, c)]! /= n;
        for (let z = 0; z < 4; z++) by[cell(r, c) * 4 + z]! /= n;
      }
    }
  }
  // cloth spans hollows and lies on what sticks out
  const top = out.slice();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) top[cell(r, c)] = Math.max(top[cell(r, c)]!, out[cell(r + i, c + j)]! - Math.abs(j) * 0.0004);
  const soft = (a: Float32Array, n: number): Float32Array => {
    const o = new Float32Array(a.length);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (let z = 0; z < n; z++) {
      let sum = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) sum += a[cell(r + i, c + j) * n + z]! * (i ? 1 : 2) * (j ? 1 : 2);
      o[cell(r, c) * n + z] = sum / 16;
    }
    return o;
  };
  return { wrist, a, x, y, out: soft(soft(top, 1), 1), by: soft(soft(soft(by, 4), 4), 4) };
}

/** The `z`-th of `k` numbers a cell has, between the cells. */
const read = (a: Float32Array, k: number, z: number, along: number, round: number): number => {
  const r = clamp((along - FIRST) / CELL - 0.5, 0, ROWS - 1.001), q = (((round / (2 * Math.PI)) % 1) + 1) % 1 * COLS - 0.5, r0 = Math.floor(r), q0 = Math.floor(q), i = r - r0, j = q - q0;
  const g = (row: number, col: number): number => a[(row * COLS + ((col + COLS) % COLS)) * k + z]!;
  return (g(r0, q0) * (1 - j) + g(r0, q0 + 1) * j) * (1 - i) + (g(r0 + 1, q0) * (1 - j) + g(r0 + 1, q0 + 1) * j) * i;
};

/** A strip of one kind, laid round that arm from the wrist upwards. */
function cut(f: Felt, which: Wrap, joints: readonly number[]): Cut {
  const { turns, wide, step, from, thick } = KINDS[which], rows = Math.ceil(turns * ROUND) + 1, all = rows + FREE, n = all * N;
  const c: Cut = { rows, length: 0, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), ids: new Float32Array(n * 4), weights: new Float32Array(n * 4), up: new Float32Array(n), round: new Float32Array(n) };
  const v = new Vector3(), last = new Vector3();
  let long = 0;
  for (let r = 0; r < all; r++) {
    // the first turn holds itself, the others climb; none lies quite like the one before
    const turn = r / ROUND, round = BEGIN + turn * 2 * Math.PI, up = from + step * Math.max(0, turn - 0.7) + 0.0016 * Math.sin(turn * 4.1 + 1), lean = 0.0022 * Math.sin(turn * 2.7);
    for (let i = 0; i < N; i++) {
      const u = ACROSS[i]!, low = i === 0 || i === N - 1, along = up + (u - 0.5) * wide + (u - 0.5) * 2 * lean;
      // what lies under it of the turns before
      let under = 0;
      for (let k = 1; k <= Math.floor(turn + 1e-6); k++) {
        const had = from + step * Math.max(0, turn - k - 0.7);
        under += ease((had + wide / 2 - along) / 0.006 + 0.5) * (along > had - wide / 2 - 0.004 ? 1 : 0);
      }
      const far = read(f.out, 1, 0, along, round) + thick * (0.9 + under) - (low ? thick * 1.3 : 0), cs = Math.cos(round), sn = Math.sin(round), at = (r * N + i) * 3;
      c.up[r * N + i] = along;
      c.round[r * N + i] = round;
      v.copyFrom(f.wrist).subtractInPlace(f.a.scale(along)).addInPlace(f.x.scale(cs * far)).addInPlace(f.y.scale(sn * far));
      v.toArray(c.pos, at);
      const side = low ? (u - 0.5) * -1.6 : 0;
      v.copyFrom(f.x).scaleInPlace(cs).addInPlace(f.y.scale(sn)).addInPlace(f.a.scale(side)).normalize();
      v.toArray(c.nor, at);
      let sum = 0;
      const w = JOINTS.map((_, z) => read(f.by, 4, z, along, round));
      for (const x of w) sum += x;
      for (let z = 0; z < 4; z++) {
        c.ids[(r * N + i) * 4 + z] = joints[z]!;
        c.weights[(r * N + i) * 4 + z] = w[z]! / sum;
      }
    }
    const mid = v.fromArray(c.pos, (r * N + 2) * 3);
    if (r) long += Vector3.Distance(mid, last);
    if (r === rows - 1) c.length = long;
    last.copyFrom(mid);
    for (let i = 0; i < N; i++) {
      c.uv[(r * N + i) * 2] = ACROSS[i]!;
      c.uv[(r * N + i) * 2 + 1] = long / wide;
    }
  }
  return c;
}

/** The cloth of both bandages: the same weave in two colours. */
export function clothOf(scene: Scene, weave: { colour: Texture | null; normal: Texture | null }): Record<Wrap, PBRMaterial> {
  return unseen(scene, () => {
    const m = new PBRMaterial('bandage_gauze', scene);
    m.albedoTexture = weave.colour;
    m.bumpTexture = weave.normal;
    m.metallic = 0;
    m.roughness = 0.94;
    m.albedoColor = KINDS.gauze.colour;
    m.usePhysicalLightFalloff = false;
    // seen from inside where it bridges a hollow
    m.backFaceCulling = false;
    limitLights(m, 4);
    const e = copyMaterial(m, 'bandage_elastic') as PBRMaterial;
    e.albedoColor = KINDS.elastic.colour;
    return { gauze: m, elastic: e };
  });
}
