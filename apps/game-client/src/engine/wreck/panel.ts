/**
 * What is left of a broken wall, floor, pane or fence, as geometry: worked out from which cells are
 * gone, in the panel's own axes (u and v along it, w through it). Nothing in here knows Babylon.
 *
 *   solid    concrete, stone, carpet: a crater from both sides, the broken core, reinforcement bars
 *   courses  brickwork: whole bricks are missing, along the joints of the scan, in two layers
 *   planks   boards: each one breaks at another place and ends in splinters
 *   skins    sheet steel and plasterboard: two thin skins, hollow between them; metal curls up
 *   pane     glass: jagged edges, shards stay in the frame
 *   mesh     wire mesh: cut and curled
 *
 * The visible edge stays within some 15 cm of the cells the simulation took out, so what looks open
 * is open.
 */
export type PanelStyle = 'solid' | 'courses' | 'planks' | 'skins' | 'pane' | 'mesh';

export interface PanelLook {
  style: PanelStyle;
  /** Width of the pieces along the edge (m). */
  grain: number;
  /** What the broken faces are made of (a surface of world/materialTable.ts). */
  core: string;
  /** solid: how deep the craters go, share of the thickness. */
  crater?: [number, number];
  /** solid: steel bars in it, a grid this wide (m). */
  bars?: number;
  /** skins: thickness of one skin (m); metal: it bends; studs every so many metres. */
  skin?: number;
  metal?: boolean;
  studs?: number;
  /**
   * Joints in thousandths of one repeat of the texture. courses: from, to and the upright joints of
   * each; planks: where one board ends and the next begins. `upright`: rows run along v, not u.
   */
  courses?: readonly (readonly [number, number, readonly number[]])[];
  rows?: readonly number[];
  upright?: boolean;
}

export interface PanelIn {
  /** Size along the cells' axes and through (m), and the cells. */
  U: number;
  V: number;
  T: number;
  nu: number;
  nv: number;
  /** 1 = cell gone. */
  mask: Uint8Array;
  /** Where the low corner lies in the world, along u and v: patterns run on across neighbours. */
  u0: number;
  v0: number;
  /** Texture repeats per metre of the surface whose joints count. */
  scale: number;
  seed: number;
  look: PanelLook;
  /** Way the force went through each cell that broke: +1 towards high w, -1 towards low w. */
  push: Int8Array | null;
  /** Soot around the hole on the low and the high side, 0..1. */
  soot: [number, number];
  /** 1 = full detail; more on weak devices. */
  coarse: number;
}

/** Triangles with where on the surface each corner takes its picture from. */
export class Soup {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly at: number[] = [];
  readonly shade: number[] = [];
  readonly idx: number[] = [];

  get corners(): number {
    return this.shade.length;
  }

  vert(u: number, v: number, w: number, nu: number, nv: number, nw: number, shade: number, su = u, sv = v): number {
    this.pos.push(u, v, w);
    this.nrm.push(nu, nv, nw);
    this.at.push(su, sv);
    this.shade.push(shade);
    return this.shade.length - 1;
  }

  /** A flat polygon (corners in order round it) with one normal. */
  poly(p: readonly V3[], n: V3, shade: readonly number[] | number, at?: readonly [number, number][]): void {
    const b = this.corners;
    p.forEach((q, i) => this.vert(q[0], q[1], q[2], n[0], n[1], n[2], typeof shade === 'number' ? shade : shade[i]!, at?.[i]![0], at?.[i]![1]));
    for (let i = 2; i < p.length; i++) this.idx.push(b, b + i - 1, b + i);
  }
}

export interface PanelGeo {
  /** Outer faces at w = 0 and w = T, and what bent away from them. */
  low: Soup;
  high: Soup;
  /** Narrow sides: low u, high u, low v, high v. */
  rim: [Soup, Soup, Soup, Soup];
  /** Broken faces, by surface; `at` is in metres. */
  core: Map<string, Soup>;
}

type V3 = [number, number, number];

// ---------------------------------------------------------------------------------------- numbers
export function rnd(a: number, b: number, s: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 1911520717);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** Smooth noise, -1..1. */
export function noise(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b);
  return lerp(lerp(rnd(i, j, s), rnd(i + 1, j, s), f), lerp(rnd(i, j + 1, s), rnd(i + 1, j + 1, s), f), g) * 2 - 1;
}
const normal = (a: V3, b: V3, c: V3): V3 => {
  const x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const towards = (n: V3, d: V3): V3 => (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 ? [-n[0], -n[1], -n[2]] : n);

/** Two quads side by side overlap by this much, so no light shows between them. */
const LAP = 0.002;

// ------------------------------------------------------------------------------------- the outline
/** How whole the panel is around a point: 1 in intact cells, 0 in the middle of a broken one. */
export function wholeness(p: PanelIn): (u: number, v: number) => number {
  const { nu, nv, mask } = p, du = p.U / nu, dv = p.V / nv;
  const on = (i: number, j: number) => (mask[clamp(j, 0, nv - 1) * nu + clamp(i, 0, nu - 1)] ? 0 : 1);
  return (u, v) => {
    const x = u / du - 0.5, y = v / dv - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return lerp(lerp(on(i, j), on(i + 1, j), a), lerp(on(i, j + 1), on(i + 1, j + 1), a), b);
  };
}

interface CutLook {
  grain: number;
  /** Up to which wholeness there is a hole. */
  line: number;
  /** How far noise moves the edge (in wholeness), and how fine it is (waves per metre). */
  rough: number;
  fine: number;
  /** How far the corners of the pieces stray, share of their size. */
  stray: number;
  seed: number;
}

/** A place where the edge of the hole crosses the grid. */
interface Cross {
  u: number;
  v: number;
  id: number;
  /** Wholeness there. */
  b: number;
}

/** The edge of the holes in one surface, on a fine grid over the broken cells and their neighbours. */
class Cut {
  readonly nx: number;
  readonly ny: number;
  /** Corner of the grid and its spacing. */
  readonly x0: number;
  readonly y0: number;
  readonly dx: number;
  readonly dy: number;
  /** Nodes: place, wholeness, wholeness with noise, solid or not. */
  readonly pu: Float32Array;
  readonly pv: Float32Array;
  readonly b: Float32Array;
  readonly s: Float32Array;
  readonly on: Uint8Array;
  /** Untouched parts as rectangles [u0, v0, u1, v1]. */
  readonly rects: [number, number, number, number][] = [];
  /** Grid squares near a hole that are drawn one by one: 2 whole, 1 cut by the edge. */
  readonly near: Uint8Array;

  constructor(readonly p: PanelIn, readonly o: CutLook) {
    const { nu, nv, mask, U, V } = p, cu = U / nu, cv = V / nv;
    let a0 = nu, b0 = nv, a1 = -1, b1 = -1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++)
        if (mask[j * nu + i]) {
          a0 = Math.min(a0, i);
          a1 = Math.max(a1, i);
          b0 = Math.min(b0, j);
          b1 = Math.max(b1, j);
        }
    a0 = Math.max(0, a0 - 1);
    b0 = Math.max(0, b0 - 1);
    a1 = Math.min(nu - 1, a1 + 1);
    b1 = Math.min(nv - 1, b1 + 1);
    // a big wall shot up from end to end gets a wider grid
    const g = o.grain * Math.max(1, Math.sqrt(((a1 - a0 + 1) * cu * (b1 - b0 + 1) * cv) / (o.grain * o.grain * 9000)));
    const kx = Math.max(2, Math.round(cu / g)), ky = Math.max(2, Math.round(cv / g));
    const nx = (this.nx = (a1 - a0 + 1) * kx), ny = (this.ny = (b1 - b0 + 1) * ky), n = (nx + 1) * (ny + 1);
    this.x0 = a0 * cu;
    this.y0 = b0 * cv;
    this.dx = cu / kx;
    this.dy = cv / ky;
    const pu = (this.pu = new Float32Array(n)), pv = (this.pv = new Float32Array(n)), b = (this.b = new Float32Array(n)), s = (this.s = new Float32Array(n)), on = (this.on = new Uint8Array(n));
    const whole = wholeness(p);
    for (let j = 0, k = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++, k++) {
        let u = this.x0 + i * this.dx, v = this.y0 + j * this.dy;
        const w = (b[k] = whole(u, v));
        const wu = p.u0 + u, wv = p.v0 + v;
        s[k] = w > 0.999 || w < 0.001 ? w : w + o.rough * (0.7 * noise(wu * o.fine, wv * o.fine, o.seed) + 0.3 * noise(wu * o.fine * 2.7, wv * o.fine * 2.7, o.seed + 9));
        on[k] = s[k]! >= o.line ? 1 : 0;
        if (w > 0.001 && w < 0.999) {
          if (i > 0 && i < nx) u += (rnd(i, j, o.seed) - 0.5) * 2 * o.stray * this.dx;
          if (j > 0 && j < ny) v += (rnd(j, i, o.seed + 5) - 0.5) * 2 * o.stray * this.dy;
        }
        pu[k] = u;
        pv[k] = v;
      }
    this.tidy();
    // squares: far from any hole they are merged, near one drawn singly
    const near = (this.near = new Uint8Array(nx * ny)), plain = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i, c = on[k]! + on[k + 1]! + on[k + nx + 1]! + on[k + nx + 2]!;
        if (!c) continue;
        if (c === 4 && b[k]! > 0.999 && b[k + 1]! > 0.999 && b[k + nx + 1]! > 0.999 && b[k + nx + 2]! > 0.999) plain[j * nx + i] = 1;
        else near[j * nx + i] = c === 4 ? 2 : 1;
      }
    const xe = this.x0 + nx * this.dx, ye = this.y0 + ny * this.dy;
    const add = (u0: number, v0: number, u1: number, v1: number) => {
      if (u1 - u0 > 1e-4 && v1 - v0 > 1e-4) this.rects.push([Math.max(0, u0 - LAP), Math.max(0, v0 - LAP), Math.min(U, u1 + LAP), Math.min(V, v1 + LAP)]);
    };
    add(0, 0, this.x0, V);
    add(xe, 0, U, V);
    add(this.x0, 0, xe, this.y0);
    add(this.x0, ye, xe, V);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!plain[j * nx + i]) continue;
        let i1 = i, j1 = j;
        while (i1 + 1 < nx && plain[j * nx + i1 + 1]) i1++;
        grow: while (j1 + 1 < ny) {
          for (let q = i; q <= i1; q++) if (!plain[(j1 + 1) * nx + q]) break grow;
          j1++;
        }
        for (let y = j; y <= j1; y++) plain.fill(0, y * nx + i, y * nx + i1 + 1);
        add(this.x0 + i * this.dx, this.y0 + j * this.dy, this.x0 + (i1 + 1) * this.dx, this.y0 + (j1 + 1) * this.dy);
      }
  }

  /** No bits floating in a hole, no pinholes beside it. */
  private tidy(): void {
    const { on, b, nx, ny } = this, W = nx + 1, n = on.length, seen = new Uint8Array(n), stack: number[] = [];
    for (const what of [1, 0]) {
      seen.fill(0);
      for (let k = 0; k < n; k++) if (on[k] === what && (what ? b[k]! > 0.78 : b[k]! < 0.22)) (seen[k] = 1), stack.push(k);
      while (stack.length) {
        const k = stack.pop()!, i = k % W, j = Math.floor(k / W);
        for (const q of [i ? k - 1 : -1, i < nx ? k + 1 : -1, j ? k - W : -1, j < ny ? k + W : -1])
          if (q >= 0 && !seen[q] && on[q] === what) {
            seen[q] = 1;
            stack.push(q);
          }
      }
      for (let k = 0; k < n; k++) if (on[k] === what && !seen[k]) on[k] = 1 - what;
    }
  }

  /** Where the edge crosses the side `e` of a square (0 low v, 1 high u, 2 high v, 3 low u). */
  cross(i: number, j: number, e: number): Cross {
    const W = this.nx + 1, k = j * W + i;
    const [a, c, id] = e === 0 ? [k, k + 1, k * 2] : e === 1 ? [k + 1, k + 1 + W, (k + 1) * 2 + 1] : e === 2 ? [k + W, k + W + 1, (k + W) * 2] : [k, k + W, k * 2 + 1];
    const d = this.s[c]! - this.s[a]!, t = clamp(Math.abs(d) < 1e-5 ? 0.5 : (this.o.line - this.s[a]!) / d, 0.18, 0.82);
    return { u: lerp(this.pu[a]!, this.pu[c]!, t), v: lerp(this.pv[a]!, this.pv[c]!, t), id, b: lerp(this.b[a]!, this.b[c]!, t) };
  }

  node(i: number, j: number, q: number): number {
    return (j + (q > 1 ? 1 : 0)) * (this.nx + 1) + i + (q === 1 || q === 2 ? 1 : 0);
  }

  /** Outline of what is left of a square: nodes (k ≥ 0) and crossings, in order. */
  outline(i: number, j: number): { k: number; x: Cross | null }[] {
    const out: { k: number; x: Cross | null }[] = [];
    for (let q = 0; q < 4; q++) {
      const a = this.on[this.node(i, j, q)]!, c = this.on[this.node(i, j, (q + 1) % 4)]!;
      if (a) out.push({ k: this.node(i, j, q), x: null });
      if (a !== c) out.push({ k: -1, x: this.cross(i, j, q) });
    }
    return out;
  }

  /** Every piece of the edge, from a to b; (eu, ev) points into the hole. */
  edges(f: (a: Cross, b: Cross, eu: number, ev: number) => void): void {
    for (let j = 0; j < this.ny; j++)
      for (let i = 0; i < this.nx; i++) {
        if (this.near[j * this.nx + i] !== 1) continue;
        for (let q = 0; q < 4; q++) {
          if (!this.on[this.node(i, j, q)] || this.on[this.node(i, j, (q + 1) % 4)]) continue;
          let r = q + 1;
          while (!this.on[this.node(i, j, (r + 1) % 4)]) r++;
          const a = this.cross(i, j, q), c = this.cross(i, j, r % 4), du = c.u - a.u, dv = c.v - a.v, l = Math.hypot(du, dv);
          if (l > 1e-4) f(a, c, dv / l, -du / l);
        }
      }
  }

  /** Intact stretches along one side of the panel, with the crossing at each end that is broken. */
  border(side: 0 | 1 | 2 | 3): { a: number; b: number; xa: Cross | null; xb: Cross | null }[] {
    const { nx, ny, p } = this, along = side > 1, len = along ? p.U : p.V;
    const inside = side === 0 ? this.x0 < 1e-6 : side === 1 ? this.x0 + nx * this.dx > p.U - 1e-6 : side === 2 ? this.y0 < 1e-6 : this.y0 + ny * this.dy > p.V - 1e-6;
    if (!inside) return [{ a: 0, b: len, xa: null, xb: null }];
    const out: { a: number; b: number; xa: Cross | null; xb: Cross | null }[] = [];
    const n = along ? nx : ny, lo = along ? this.x0 : this.y0, hi = lo + n * (along ? this.dx : this.dy);
    const at = (i: number) => (along ? (side === 2 ? 0 : ny) * (nx + 1) + i : i * (nx + 1) + (side === 0 ? 0 : nx));
    let open: { a: number; xa: Cross | null } | null = this.on[at(0)] ? { a: 0, xa: null } : null;
    if (!open && lo > 1e-6) open = null;
    for (let i = 0; i < n; i++) {
      const s = this.on[at(i)]!, t = this.on[at(i + 1)]!;
      if (s === t) continue;
      const x = along ? this.cross(i, side === 2 ? 0 : ny - 1, side === 2 ? 0 : 2) : this.cross(side === 0 ? 0 : nx - 1, i, side === 0 ? 3 : 1);
      const v = along ? x.u : x.v;
      if (s) {
        out.push({ a: open!.a, b: v, xa: open!.xa, xb: x });
        open = null;
      } else open = { a: v, xa: x };
    }
    if (open) out.push({ a: open.a, b: hi > len - 1e-6 ? len : len, xa: open.xa, xb: null });
    return out;
  }
}

/** One surface with its holes, on the plane w. `dent` pushes it in near the edge. */
function surface(s: Soup, cut: Cut, w: number, sign: 1 | -1, soot: number, dent: number, partial: boolean, plain = true): void {
  if (plain) for (const [a, b, c, d] of cut.rects) s.poly([[a, b, w], [a, d, w], [c, d, w], [c, b, w]], [0, 0, sign], 1);
  const { nx, ny, near, b } = cut, W = nx + 1;
  const dip = (x: number) => dent * (1 - x) * (1 - x), dark = (x: number, r: number) => 1 - soot * clamp((1 - x) * 1.7, 0, 1) * (0.72 + 0.28 * r);
  // the slope of the dent at a node, from how the wholeness changes there
  const tilt = (k: number): V3 => {
    if (!dent) return [0, 0, sign];
    const i = k % W, j = Math.floor(k / W);
    const gu = (dip(b[i < nx ? k + 1 : k]!) - dip(b[i ? k - 1 : k]!)) / (2 * cut.dx), gv = (dip(b[j < ny ? k + W : k]!) - dip(b[j ? k - W : k]!)) / (2 * cut.dy), l = Math.hypot(gu, gv, 1);
    return [(-gu * sign) / l, (-gv * sign) / l, sign / l];
  };
  const ids = new Map<number, number>();
  const node = (k: number): number => {
    let v = ids.get(k);
    if (v === undefined) {
      const n = tilt(k);
      ids.set(k, (v = s.vert(cut.pu[k]!, cut.pv[k]!, w + dip(b[k]!), n[0], n[1], n[2], dark(b[k]!, rnd(k, 3, cut.o.seed)))));
    }
    return v;
  };
  const crossing = (x: Cross): number => {
    let v = ids.get(-1 - x.id);
    if (v === undefined) {
      const n = tilt(Math.floor(x.id / 2));
      ids.set(-1 - x.id, (v = s.vert(x.u, x.v, w + dip(x.b), n[0], n[1], n[2], dark(x.b, rnd(x.id, 4, cut.o.seed)))));
    }
    return v;
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const how = near[j * nx + i];
      if (how === 2) {
        const k = j * W + i, a = node(k), c = node(k + 1), d = node(k + W + 1), e = node(k + W);
        // the shorter diagonal, so that dents stay smooth
        s.idx.push(a, c, d, a, d, e);
      } else if (how === 1 && partial) {
        const o = cut.outline(i, j).map((q) => (q.x ? crossing(q.x) : node(q.k)));
        for (let q = 2; q < o.length; q++) s.idx.push(o[0]!, o[q - 1]!, o[q]!);
      }
    }
}

/** The panel's narrow sides where they still stand; `depth` as for the craters. */
function rims(out: PanelGeo, cut: Cut, depth: ((x: Cross, side: 0 | 1) => number) | null): void {
  const { U, V, T } = cut.p;
  for (const side of [0, 1, 2, 3] as const) {
    const s = out.rim[side], along = side > 1, at = side === 0 || side === 2 ? 0 : along ? V : U, n: V3 = along ? [0, side === 2 ? -1 : 1, 0] : [side === 0 ? -1 : 1, 0, 0];
    const pt = (a: number, w: number): V3 => (along ? [a, at, w] : [at, a, w]);
    for (const r of cut.border(side)) {
      const la = r.xa && depth ? depth(r.xa, 0) : 0, ha = r.xa && depth ? depth(r.xa, 1) : 0, lb = r.xb && depth ? depth(r.xb, 0) : 0, hb = r.xb && depth ? depth(r.xb, 1) : 0;
      if (r.b - r.a > 0.002) s.poly([pt(r.a, la), pt(r.b, lb), pt(r.b, T - hb), pt(r.a, T - ha)], n, 1);
    }
  }
}

const soupOf = (out: PanelGeo, vis: string): Soup => {
  let s = out.core.get(vis);
  if (!s) out.core.set(vis, (s = new Soup()));
  return s;
};

/** Texture place of a point on a broken face looking along n: the two axes it lies in. */
const flatAt = (q: V3, n: V3): [number, number] => {
  const a = Math.abs(n[0]), b = Math.abs(n[1]), c = Math.abs(n[2]);
  return c >= a && c >= b ? [q[0], q[1]] : a > b ? [q[2], q[1]] : [q[0], q[2]];
};

/** A flat broken face: its normal from its corners, turned to the side `d`. */
function facet(s: Soup, p: V3[], d: V3, shade: number): void {
  for (let i = 2; i < p.length; i++) {
    const t: V3[] = [p[0]!, p[i - 1]!, p[i]!], n = towards(normal(t[0]!, t[1]!, t[2]!), d);
    s.poly(t, n, shade, t.map((q) => flatAt(q, n)));
  }
}

// ------------------------------------------------------------------------------------ concrete & co
function solid(p: PanelIn, out: PanelGeo): void {
  const { T, look, seed } = p, core = soupOf(out, look.core);
  const cut = new Cut(p, { grain: look.grain * p.coarse, line: 0.56, rough: 0.22, fine: 3.1, stray: 0.3, seed });
  const [c0, c1] = look.crater ?? [0, 0], deep = c1 * T > 0.012;
  const depth = (x: Cross, side: 0 | 1): number => {
    if (!deep) return 0;
    // the side the force came out of breaks away deeper
    const r = rnd(x.id, side + 11, seed), more = pushAt(p, x.u, x.v) * (side ? 1 : -1) > 0 ? 1.25 : 0.8;
    return T * clamp((c0 + (c1 - c0) * r) * more, 0.04, 0.47);
  };
  surface(out.low, cut, 0, -1, p.soot[0], 0, !deep);
  surface(out.high, cut, T, 1, p.soot[1], 0, !deep);
  rims(out, cut, deep ? depth : null);
  if (deep)
    for (let j = 0; j < cut.ny; j++)
      for (let i = 0; i < cut.nx; i++) {
        if (cut.near[j * cut.nx + i] !== 1) continue;
        const o = cut.outline(i, j);
        for (const side of [0, 1] as const) {
          const w = side ? T : 0, sg = side ? 1 : -1, dark = 1 - 0.55 * p.soot[side];
          facet(core, o.map((q): V3 => (q.x ? [q.x.u, q.x.v, w - sg * depth(q.x, side)] : [cut.pu[q.k]!, cut.pv[q.k]!, w])), [0, 0, sg], dark * (0.8 + 0.2 * rnd(i, j, seed + side)));
        }
      }
  cut.edges((a, b, eu, ev) => {
    const la = depth(a, 0), lb = depth(b, 0), ha = T - depth(a, 1), hb = T - depth(b, 1);
    if (ha - la < 0.004 && hb - lb < 0.004) return;
    // a ridge in the middle keeps thick walls from looking sawn
    if (T > 0.16 && ha - la > 0.05 && hb - lb > 0.05) {
      const k = (x: Cross) => (rnd(x.id, 21, seed) - 0.35) * 0.05, m = (x: Cross, lo: number, hi: number): V3 => [x.u + eu * k(x), x.v + ev * k(x), lerp(lo, hi, 0.35 + 0.3 * rnd(x.id, 22, seed))];
      const ma = m(a, la, ha), mb = m(b, lb, hb);
      facet(core, [[a.u, a.v, la], [b.u, b.v, lb], mb, ma], [eu, ev, -0.2], 0.78);
      facet(core, [ma, mb, [b.u, b.v, hb], [a.u, a.v, ha]], [eu, ev, 0.2], 0.78);
    } else facet(core, [[a.u, a.v, la], [b.u, b.v, lb], [b.u, b.v, hb], [a.u, a.v, ha]], [eu, ev, 0], 0.8);
  });
  if (look.bars && T > 0.11) bars(p, soupOf(out, 'prop_rust'), look.bars, 0.007, T > 0.24 ? [0.3, 0.7] : [0.5], [0.06, 0.32]);
}

function pushAt(p: PanelIn, u: number, v: number): number {
  if (!p.push) return 0;
  const i = clamp(Math.floor((u / p.U) * p.nu), 0, p.nu - 1), j = clamp(Math.floor((v / p.V) * p.nv), 0, p.nv - 1);
  for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    const x = i + a, y = j + b;
    if (x >= 0 && x < p.nu && y >= 0 && y < p.nv && p.push[y * p.nu + x]) return p.push[y * p.nu + x]!;
  }
  return 0;
}

/** Steel in the wall: every bar that crosses a hole is torn and sticks out of both edges, bent. */
function bars(p: PanelIn, s: Soup, gap: number, r: number, layers: number[], len: [number, number]): void {
  const whole = wholeness(p), { U, V, T, seed } = p, STEP = 0.06, line = 0.5;
  layers.forEach((share, l) => {
    for (const up of [0, 1]) {
      const A = up ? U : V, B = up ? V : U, first = gap - (((up ? p.u0 : p.v0) % gap) + gap) % gap;
      for (let a = first, n = 0; a < A - 0.03; a += gap, n++) {
        if (a < 0.03) continue;
        let was = whole(up ? a : 0, up ? 0 : a) >= line;
        for (let b = STEP; b < B + STEP; b += STEP) {
          const c = Math.min(b, B), now = whole(up ? a : c, up ? c : a) >= line;
          if (now !== was) {
            const k = n * 97 + Math.round(b * 50) + up * 7 + l * 3, dir = was ? 1 : -1, at = c - STEP / 2;
            if (rnd(k, 1, seed) < 0.82) stub(s, up ? [a, at, T * share] : [at, a, T * share], up ? [0, dir, 0] : [dir, 0, 0], r, lerp(len[0], len[1], rnd(k, 2, seed) ** 1.5), pushAt(p, up ? a : c, up ? c : a), k + seed);
          }
          was = now;
        }
      }
    }
  });
}

/** A bent rod that comes out of the wall at `o` along `d`. */
function stub(s: Soup, o: V3, d: V3, r: number, len: number, push: number, k: number): void {
  const side: V3 = d[0] ? [0, rnd(k, 5, 1) - 0.62, 0] : [rnd(k, 5, 1) - 0.5, 0, 0], away = (push || (rnd(k, 6, 1) < 0.5 ? 1 : -1)) * (0.25 + 0.6 * rnd(k, 7, 1));
  const pts: V3[] = [], N = 3;
  for (let i = -1; i <= N; i++) {
    const t = i < 0 ? -0.6 : i / N, bend = i < 0 ? 0 : t * t * 0.85;
    pts.push([o[0] + d[0] * len * t + side[0] * len * bend, o[1] + d[1] * len * t + side[1] * len * bend, o[2] + away * len * bend]);
  }
  rod(s, pts, r, 5, 0.9);
}

/** Tube along points. */
export function rod(s: Soup, pts: readonly V3[], r: number, n: number, shade: number, taper = 1): void {
  let ax: V3 = [0, 0, 1];
  const rings: number[][] = [];
  pts.forEach((q, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, t: V3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
    if (Math.abs(t[0] * ax[0] + t[1] * ax[1] + t[2] * ax[2]) > 0.9) ax = Math.abs(t[0]) > 0.7 ? [0, 1, 0] : [1, 0, 0];
    const x = unit(crossOf(t, ax)), y = crossOf(t, x), ring: number[] = [], k = r * lerp(1, taper, i / (pts.length - 1));
    for (let j = 0; j < n; j++) {
      const c = Math.cos((j / n) * 6.2832), e = Math.sin((j / n) * 6.2832), m: V3 = [x[0] * c + y[0] * e, x[1] * c + y[1] * e, x[2] * c + y[2] * e];
      ring.push(s.vert(q[0] + m[0] * k, q[1] + m[1] * k, q[2] + m[2] * k, m[0], m[1], m[2], shade, (j / n) * r * 6, i * 0.1));
    }
    rings.push(ring);
  });
  for (let i = 1; i < rings.length; i++)
    for (let j = 0; j < n; j++) {
      const a = rings[i - 1]![j]!, b = rings[i - 1]![(j + 1) % n]!, c = rings[i]![(j + 1) % n]!, d = rings[i]![j]!;
      s.idx.push(a, b, c, a, c, d);
    }
  const end = rings[rings.length - 1]!;
  for (let j = 2; j < n; j++) s.idx.push(end[0]!, end[j - 1]!, end[j]!);
}
const crossOf = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ------------------------------------------------------------------------------ sheet and plasterboard
function skins(p: PanelIn, out: PanelGeo): void {
  const { T, look, seed } = p, thick = look.skin ?? 0.002, metal = !!look.metal, inner = soupOf(out, metal ? 'steel_dark' : 'core_plaster'), edge = soupOf(out, look.core);
  const both = T > 0.045;
  const sides = both ? ([0, 1] as const) : ([0] as const);
  for (const side of sides) {
    const s = side ? out.high : out.low, sg = side ? 1 : -1, w = side ? T : 0;
    // the skin the force came out of is torn further than the one it went in by
    const cut = new Cut(p, { grain: look.grain * p.coarse * (metal ? 1 : 1.1), line: metal ? 0.5 : 0.56, rough: metal ? 0.26 : 0.2, fine: metal ? 3.6 : 2.6, stray: metal ? 0.34 : 0.3, seed: seed + side * 31 });
    const way = p.push ? mainPush(p) : 0, dent = metal ? (way || (rnd(seed, 3, 1) < 0.5 ? 1 : -1)) * 0.05 : 0;
    surface(s, cut, w, sg as 1 | -1, p.soot[side], dent, true);
    surface(both ? inner : out.high, cut, both ? w - sg * thick : T, -sg as 1 | -1, both ? 0.35 : p.soot[1], dent, true, !both);
    if (!both) rims(out, cut, null);
    else if (!side) rims(out, cut, null);
    const dip = (b: number) => dent * (1 - b) * (1 - b);
    if (!metal)
      cut.edges((a, b, eu, ev) => {
        facet(edge, [[a.u, a.v, w], [b.u, b.v, w], [b.u, b.v, w - sg * thick], [a.u, a.v, w - sg * thick]], [eu, ev, 0], 0.95);
      });
    else {
      // strips of metal curl out of the edge the way the force went
      let n = 0;
      cut.edges((a, b, eu, ev) => {
        const k = a.id * 7 + n++, l = Math.hypot(b.u - a.u, b.v - a.v);
        if (l < 0.02 || rnd(k, 1, seed) > 0.68) return;
        petal(s, soupOf(out, look.core), a, b, eu, ev, w, sg as 1 | -1, dip, (pushAt(p, a.u, a.v) || way || (dent > 0 ? 1 : -1)) as 1 | -1, lerp(0.05, 0.2, rnd(k, 2, seed) ** 1.7), k + seed, p.soot[side]);
      });
    }
  }
  if (!both) return;
  // what one sees between the skins: insulation or the dark, a hand's breadth behind the edge
  const deep = new Cut(p, { grain: Math.max(0.12, look.grain * p.coarse * 1.4), line: 0.88, rough: 0, fine: 1, stray: 0.2, seed: seed + 77 });
  deep.edges((a, b, eu, ev) => facet(inner, [[a.u, a.v, thick], [b.u, b.v, thick], [b.u, b.v, T - thick], [a.u, a.v, T - thick]], [eu, ev, 0], metal ? 0.3 : 0.42));
  if (look.studs) studs(p, soupOf(out, look.metal ? 'steel_dark' : 'core_steel'), look.studs);
}

const mainPush = (p: PanelIn): number => {
  let n = 0;
  for (const v of p.push!) n += v;
  return Math.sign(n);
};

function petal(s: Soup, bare: Soup, a: Cross, b: Cross, eu: number, ev: number, w: number, sg: 1 | -1, dip: (b: number) => number, way: 1 | -1, len: number, k: number, soot: number): void {
  const N = 3, bend = lerp(0.6, 2.1, rnd(k, 3, 2)), twist = (rnd(k, 4, 2) - 0.5) * 0.5, tip = lerp(0.08, 0.55, rnd(k, 5, 2));
  const mu = (a.u + b.u) / 2, mv = (a.v + b.v) / 2, hu = (b.u - a.u) / 2, hv = (b.v - a.v) / 2, lean = (rnd(k, 6, 2) - 0.5) * 0.8;
  let x = 0, z = 0, ang = 0.15;
  const row: { l: V3; r: V3; n: V3; d: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, half = lerp(1, tip, t);
    const c = Math.cos(ang), e = Math.sin(ang), n: V3 = [eu * -e * way * sg, ev * -e * way * sg, c * sg];
    const at = (h: number, d: number): V3 => [mu + eu * x + hu * (h * half + lean * t), mv + ev * x + hv * (h * half + lean * t), w + dip(d) + way * z + h * twist * t * len * 0.5];
    row.push({ l: at(-1, a.b), r: at(1, b.b), n: unit(n), d: x });
    ang += bend / N;
    x += (len / N) * Math.cos(ang);
    z += (len / N) * Math.sin(ang);
  }
  for (const [soup, f] of [[s, 1], [bare, -1]] as const) {
    const id = row.map((q, i) => {
      const shade = f > 0 ? (1 - soot * 0.8) * (1 - (0.35 * i) / N) : 0.75;
      // the bent strip keeps the paint of the place it was torn from
      const su = mu + eu * q.d, sv = mv + ev * q.d;
      return [soup.vert(...q.l, q.n[0] * f, q.n[1] * f, q.n[2] * f, shade, su - hu, sv - hv), soup.vert(...q.r, q.n[0] * f, q.n[1] * f, q.n[2] * f, shade, su + hu, sv + hv)] as const;
    });
    for (let i = 1; i <= N; i++) {
      const [p, q] = id[i - 1]!, [r, t] = id[i]!;
      soup.idx.push(p, q, t, p, t, r);
    }
  }
}

/** Upright profiles inside a light wall, torn where the hole is. */
function studs(p: PanelIn, s: Soup, gap: number): void {
  if (Math.abs(p.V) < 0.8) return;
  const whole = wholeness(p), { U, V, T, seed } = p, first = gap - ((p.u0 % gap) + gap) % gap, STEP = 0.05;
  for (let u = first, n = 0; u < U - 0.06; u += gap, n++) {
    if (u < 0.06) continue;
    let was = whole(u, 0) >= 0.5;
    for (let v = STEP; v < V + STEP; v += STEP) {
      const y = Math.min(v, V), now = whole(u, y) >= 0.5;
      if (now !== was) {
        const k = n * 53 + Math.round(v * 40), dir = was ? 1 : -1, len = lerp(0.05, 0.26, rnd(k, 2, seed)), lean = (rnd(k, 3, seed) - 0.5) * 0.3, away = pushAt(p, u, y) * 0.35;
        const a: V3[] = [], w0 = 0.02, w1 = T - 0.02, hw = 0.025;
        for (const [t, x] of [[-0.12, 0], [len * 0.4, 0.3], [len, 1]] as const) a.push([u + lean * x * len, y - STEP / 2 + dir * t, away * x * len]);
        for (let i = 1; i < a.length; i++) {
          const q = a[i - 1]!, r = a[i]!;
          // a C-shaped profile: web and two flanges, seen from both sides
          for (const [du0, wa, du1, wb] of [[-hw, w0, hw, w0], [-hw, w1, hw, w1], [-hw, w0, -hw, w1]] as const) {
            const quad: V3[] = [[q[0] + du0, q[1], q[2] + wa], [q[0] + du1, q[1], q[2] + wb], [r[0] + du1, r[1], r[2] + wb], [r[0] + du0, r[1], r[2] + wa]];
            const d: V3 = du0 === du1 ? [1, 0, 0] : [0, 0, 1];
            facet(s, quad, d, 0.8);
            facet(s, quad, [-d[0], -d[1], -d[2]], 0.7);
          }
        }
      }
      was = now;
    }
  }
}

// ----------------------------------------------------------------------------------- glass and mesh
function pane(p: PanelIn, out: PanelGeo): void {
  const { U, V, T, seed, look } = p;
  const cut = new Cut(p, { grain: look.grain * p.coarse, line: 0.52, rough: 0.24, fine: 1.9, stray: 0.42, seed });
  surface(out.low, cut, 0, -1, 0, 0, true);
  surface(out.high, cut, T, 1, 0, 0, true);
  rims(out, cut, null);
  const edge = soupOf(out, look.core);
  cut.edges((a, b, eu, ev) => facet(edge, [[a.u, a.v, 0], [b.u, b.v, 0], [b.u, b.v, T], [a.u, a.v, T]], [eu, ev, 0], 1));
  // what the frame still holds
  const du = U / p.nu, dv = V / p.nv, whole = wholeness(p), w0 = T * 0.3, w1 = Math.min(T, w0 + 0.012);
  for (const side of [0, 1, 2, 3] as const) {
    const along = side > 1, L = along ? U : V, W = along ? V : U;
    for (let a = 0, n = 0; a < L - 0.03; n++) {
      const k = n * 11 + side * 1009, wide = lerp(0.05, 0.24, rnd(k, 1, seed)), b = Math.min(L, a + wide), m = (a + b) / 2;
      const inset = Math.min(0.5 * (along ? dv : du), 0.35);
      const open = whole(along ? m : side ? U - inset : inset, along ? (side === 3 ? V - inset : inset) : m) < 0.35;
      if (open && rnd(k, 2, seed) < 0.8) {
        const h = Math.min(W * 0.3, 0.025 + 0.36 * rnd(k, 3, seed) ** 2.6), tip = lerp(a - 0.03, b + 0.03, rnd(k, 4, seed)), t2 = rnd(k, 6, seed) < 0.4 ? h * lerp(0.2, 0.7, rnd(k, 7, seed)) : 0;
        const q = (x: number, y: number, w: number): V3 => (along ? [x, side === 3 ? V - y : y, w] : [side ? U - y : y, x, w]);
        const shape: [number, number][] = t2 ? [[a, 0], [b, 0], [lerp(b, tip, 0.4), t2], [tip, h]] : [[a, 0], [b, 0], [tip, h]];
        const front = shape.map(([x, y]) => q(x, y, w0)), back = shape.map(([x, y]) => q(x, y, w1));
        out.low.poly(front, [0, 0, -1], 1);
        out.high.poly(back, [0, 0, 1], 1);
        for (let i = 1; i < shape.length; i++) {
          const j = (i + 1) % shape.length, e: V3 = along ? [0, side === 3 ? -1 : 1, 0] : [side ? -1 : 1, 0, 0];
          facet(edge, [front[i]!, front[j]!, back[j]!, back[i]!], e, 1);
        }
      }
      a = b;
    }
  }
}

function mesh(p: PanelIn, out: PanelGeo): void {
  const { T, look, seed } = p, w = T / 2;
  const cut = new Cut(p, { grain: look.grain * p.coarse, line: 0.52, rough: 0.22, fine: 3, stray: 0.3, seed });
  const way = (p.push ? mainPush(p) : 0) || (rnd(seed, 1, 1) < 0.5 ? 1 : -1);
  surface(out.low, cut, w, -1, p.soot[0], way * 0.12, true);
  surface(out.high, cut, w, 1, p.soot[1], way * 0.12, true);
  const dip = (b: number) => way * 0.12 * (1 - b) * (1 - b);
  let n = 0;
  cut.edges((a, b, eu, ev) => {
    const k = a.id * 7 + n++;
    if (Math.hypot(b.u - a.u, b.v - a.v) < 0.03 || rnd(k, 1, seed) > 0.8) return;
    petal(out.low, out.high, a, b, eu, ev, w, -1, dip, (pushAt(p, a.u, a.v) || way) as 1 | -1, lerp(0.08, 0.34, rnd(k, 2, seed)), k + seed, p.soot[0]);
  });
}

// --------------------------------------------------------------------------------- bricks and boards
/** A stretch of a row that still stands: from a to b at the near (0) and the far (1) side of the layer. */
interface Run {
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  /** Broken there (else it goes on to the panel's side). */
  la: boolean;
  lb: boolean;
}
interface Row {
  lo: number;
  hi: number;
  id: number;
  /** Own pieces: from, to, and whether they are close to a hole. */
  bits: { a: number; b: number; near: boolean }[];
  runs: Run[];
}

function rows(p: PanelIn, out: PanelGeo): void {
  const { look, seed, U, V, T, scale } = p, brick = look.style === 'courses', flip = !!look.upright;
  // g runs along the rows, c across them
  const G = flip ? V : U, C = flip ? U : V, g0 = flip ? p.v0 : p.u0, c0 = flip ? p.u0 : p.v0;
  const raw = wholeness(p), whole = flip ? (g: number, c: number) => raw(c, g) : raw;
  const R = 1 / scale, layers = brick ? (T > 0.42 ? 3 : T > 0.17 ? 2 : 1) : 1;
  const uv = (g: number, c: number, w: number): V3 => (flip ? [c, g, w] : [g, c, w]);
  const table = brick ? (look.courses ?? []) : null, lines = look.rows ?? [0, 250, 500, 750];
  // only what lies near a hole is worked out brick by brick
  const nG = flip ? p.nv : p.nu, nC = flip ? p.nu : p.nv, cg = G / nG, cc = C / nC;
  let ga = Infinity, gb = -Infinity, ca = Infinity, cb = -Infinity;
  p.mask.forEach((m, i) => {
    if (!m) return;
    const u = i % p.nu, v = Math.floor(i / p.nu), g = flip ? v : u, c = flip ? u : v;
    ga = Math.min(ga, (g - 1) * cg);
    gb = Math.max(gb, (g + 2) * cg);
    ca = Math.min(ca, (c - 1) * cc);
    cb = Math.max(cb, (c + 2) * cc);
  });
  /** The rows of the pattern over the panel, with their upright joints. */
  const plan: { lo: number; hi: number; id: number; joints: number[] | null }[] = [];
  const course = (n: number, i: number, lo: number, hi: number, js: readonly number[] | null) => {
    const a = (n + lo / 1000) * R - c0, b = (n + hi / 1000) * R - c0;
    if (b < 0.004 || a > C - 0.004) return;
    let joints: number[] | null = null;
    if (js) {
      joints = [];
      for (let m = Math.floor(g0 / R) - 1; m <= Math.floor((g0 + G) / R) + 1; m++) for (const j of js) joints.push((m + j / 1000) * R - g0);
    }
    plan.push({ lo: Math.max(0, a), hi: Math.min(C, b), id: n * 64 + i, joints });
  };
  for (let n = Math.floor(c0 / R) - 1; n <= Math.floor((c0 + C) / R) + 1; n++)
    if (table) table.forEach(([lo, hi, js], i) => course(n, i, lo, hi, js));
    else lines.forEach((lo, i) => course(n, i, lo, i + 1 < lines.length ? lines[i + 1]! : lines[0]! + 1000, null));
  plan.sort((a, b) => a.lo - b.lo);
  if (plan.length) (plan[0]!.lo = 0), (plan[plan.length - 1]!.hi = C);
  const all: Row[][] = [];
  for (let l = 0; l < layers; l++) all.push(plan.map((r, i) => stand(r, plan[(i + l) % plan.length]!.joints ?? r.joints, l)));

  /** What still stands of one row in one layer. */
  function stand(r: (typeof plan)[number], joints: number[] | null, l: number): Row {
    const mid = (r.lo + r.hi) / 2, bits: Row['bits'] = [];
    if (r.lo > cb || r.hi < ca) return { lo: r.lo, hi: r.hi, id: r.id, bits: [{ a: 0, b: G, near: false }], runs: [] };
    let cuts: number[];
    if (joints) cuts = joints.filter((j) => j > 0.015 && j < G - 0.015);
    else {
      cuts = [];
      const n = Math.max(1, Math.ceil(G / 0.07));
      for (let i = 1; i < n; i++) cuts.push((G * i) / n);
    }
    cuts = [0, ...cuts.filter((j) => j > ga && j < gb), G];
    const shift = brick ? 0 : (rnd(r.id, l, seed) - 0.5) * 0.16;
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1]!, b = cuts[i]!, m = (a + b) / 2, w = whole(clamp(m + shift, 0, G), mid);
      const s = w > 0.999 || w < 0.001 ? w : w + (brick ? 0.24 * (rnd(r.id, i, seed + l * 7) - 0.5) * 2 + 0.1 * noise((g0 + m) * 3, (c0 + mid) * 3, seed + l) : 0.1 * noise((g0 + m) * 1.2, r.id * 5.3, seed));
      if (s < 0.55) continue;
      const near = w < 0.999 || whole(a, r.lo) < 0.999 || whole(b, r.lo) < 0.999 || whole(a, r.hi) < 0.999 || whole(b, r.hi) < 0.999;
      bits.push({ a, b, near });
    }
    return { lo: r.lo, hi: r.hi, id: r.id, bits, runs: [] };
  }

  for (const [l, list] of all.entries()) {
    // nothing hangs in the air: a brick needs one beside, above or below it
    for (let pass = 0; pass < 2; pass++)
      list.forEach((r, i) => {
        r.bits = r.bits.filter((q, j) => {
          if (!q.near) return true;
          const prev = r.bits[j - 1], next = r.bits[j + 1];
          if ((prev && q.a - prev.b < 0.001) || (next && next.a - q.b < 0.001)) return true;
          if (!brick) return q.a < 0.001 || q.b > G - 0.001;
          const over = (o?: Row) => !!o?.bits.some((x) => Math.min(x.b, q.b) - Math.max(x.a, q.a) > 0.03);
          return over(list[i - 1]) || over(list[i + 1]);
        });
      });
    for (const r of list) {
      for (const q of r.bits) {
        const last = r.runs[r.runs.length - 1];
        if (last && q.a - last.b0 < 0.001) last.b0 = last.b1 = q.b;
        else r.runs.push({ a0: q.a, a1: q.a, b0: q.b, b1: q.b, la: q.a > 0.001, lb: true });
      }
      r.runs.forEach((q, i) => {
        q.lb = q.b0 < G - 0.001;
        for (const e of [0, 1]) {
          if (!(e ? q.lb : q.la)) continue;
          const k = r.id * 31 + i * 7 + e + l * 101, room = e ? (r.runs[i + 1]?.a0 ?? G) - q.b0 : q.a0 - (r.runs[i - 1]?.b0 ?? 0), len = q.b0 - q.a0;
          let d = 0;
          // some bricks break in the middle; boards break anywhere
          if (brick) d = rnd(k, 1, seed) < 0.38 ? Math.min(room - 0.05, lerp(0.03, 0.13, rnd(k, 2, seed))) : 0;
          else d = clamp(lerp(-0.1, 0.12, rnd(k, 1, seed)), -len * 0.4, room * 0.4);
          const slant = brick && d ? (rnd(k, 3, seed) - 0.5) * 0.05 : 0;
          if (e) (q.b0 = clamp(q.b0 + d + slant, 0, G)), (q.b1 = clamp(q.b1 + d - slant, 0, G));
          else (q.a0 = clamp(q.a0 - d - slant, 0, G)), (q.a1 = clamp(q.a1 - d + slant, 0, G));
        }
      });
    }
  }

  const core = soupOf(out, look.core), bed = brick ? soupOf(out, 'core_concrete') : core;
  const dark = (g: number, c: number, side: number) => 1 - p.soot[side]! * clamp((1 - whole(g, c)) * 1.6, 0, 1);
  /** An outer face of one layer: rows without a hole run together. */
  const face = (list: Row[], far: 0 | 1, w: number, sg: 1 | -1, soup: Soup, side: number, only?: (r: number) => [number, number][]) => {
    let open = new Map<string, { a: number; b: number; lo: number; hi: number }>();
    const flush = (o: { a: number; b: number; lo: number; hi: number }) => {
      const a = Math.max(0, o.a - LAP), b = Math.min(G, o.b + LAP), lo = Math.max(0, o.lo - LAP), hi = Math.min(C, o.hi + LAP);
      soup.poly([uv(a, lo, w), uv(a, hi, w), uv(b, hi, w), uv(b, lo, w)], [0, 0, sg], 1);
    };
    list.forEach((r, i) => {
      const next: typeof open = new Map(), mine = only?.(i);
      const put = (a: number, b: number, near: boolean) => {
        if (b - a < 0.002) return;
        if (near) {
          const P = [[a, r.lo], [a, r.hi], [b, r.hi], [b, r.lo]] as const;
          soup.poly(P.map(([g, c]) => uv(g, c, w)), [0, 0, sg], P.map(([g, c]) => dark(g, c, side)));
          return;
        }
        const k = `${a.toFixed(3)}_${b.toFixed(3)}`, o = open.get(k);
        if (o) {
          o.hi = r.hi;
          open.delete(k);
          next.set(k, o);
        } else next.set(k, { a, b, lo: r.lo, hi: r.hi });
      };
      if (mine) for (const [a, b] of mine) put(a, b, true);
      else {
        let plain: [number, number] | null = null;
        for (const run of r.runs) {
          const a = far ? run.a1 : run.a0, b = far ? run.b1 : run.b0;
          let at = a;
          for (const q of r.bits) {
            if (q.b <= a + 0.001 || q.a >= b - 0.001) continue;
            const e = Math.min(b, q === r.bits[r.bits.length - 1] ? b : q.b);
            if (q.near) {
              if (plain) put(plain[0], plain[1], false);
              plain = null;
              put(at, e, true);
            } else if (plain) plain[1] = e;
            else plain = [at, e];
            at = e;
          }
          if (plain) put(plain[0], plain[1], false);
          plain = null;
          if (b - at > 0.002) put(at, b, true);
        }
      }
      for (const o of open.values()) flush(o);
      open = next;
    });
    for (const o of open.values()) flush(o);
  };
  /** Parts of A that B does not cover. */
  const minus = (A: Run[], B: Run[], fa: 0 | 1, fb: 0 | 1): [number, number][] => {
    const res: [number, number][] = [];
    for (const x of A) {
      let a = fa ? x.a1 : x.a0;
      const b = fa ? x.b1 : x.b0;
      for (const y of B) {
        const c = fb ? y.a1 : y.a0, d = fb ? y.b1 : y.b0;
        if (d <= a || c >= b) continue;
        if (c > a + 0.004) res.push([a, c]);
        a = Math.max(a, d);
      }
      if (b > a + 0.004) res.push([a, b]);
    }
    return res;
  };
  const D = T / layers;
  face(all[0]!, 0, 0, -1, out.low, 0);
  face(all[layers - 1]!, 1, T, 1, out.high, 1);
  for (let l = 1; l < layers; l++) {
    // between the layers: bricks of one show where the other is gone
    const A = all[l - 1]!, B = all[l]!;
    face(A, 1, D * l, 1, core, 1, (i) => minus(A[i]!.runs, B[i]!.runs, 1, 0));
    face(B, 0, D * l, -1, core, 0, (i) => minus(B[i]!.runs, A[i]!.runs, 0, 1));
  }
  const alongG = (s: number): V3 => (flip ? [0, s, 0] : [s, 0, 0]), alongC = (s: number): V3 => (flip ? [s, 0, 0] : [0, s, 0]);
  for (let l = 0; l < layers; l++) {
    const wa = D * l, wb = D * (l + 1), list = all[l]!;
    list.forEach((r, i) => {
      for (const q of r.runs)
        for (const e of [0, 1]) {
          const at0 = e ? q.b0 : q.a0, at1 = e ? q.b1 : q.a1, s = e ? 1 : -1;
          const P = [uv(at0, r.lo, wa), uv(at0, r.hi, wa), uv(at1, r.hi, wb), uv(at1, r.lo, wb)];
          if (!(e ? q.lb : q.la)) out.rim[(flip ? 2 : 0) + e]!.poly(P, alongG(s), 1);
          else if (brick) {
            const o = rnd(r.id, e + l * 2, seed + 3) * 3;
            core.poly(P, unitTo(P, alongG(s)), 0.82, [[o + wa, c0 + r.lo], [o + wa, c0 + r.hi], [o + wb, c0 + r.hi], [o + wb, c0 + r.lo]]);
          } else splinters(core, uv, at0, s, r.lo, r.hi, wa, wb, r.id * 13 + e + i, seed);
        }
      // above and below a gap the rows show their beds
      const up = list[i + 1];
      const bedAt = (a: number, b: number, c: number, s: number) => {
        const P = [uv(a, c, wa), uv(b, c, wa), uv(b, c, wb), uv(a, c, wb)];
        bed.poly(P, alongC(s), brick ? 0.72 : 0.7, [[g0 + a, wa], [g0 + b, wa], [g0 + b, wb], [g0 + a, wb]]);
      };
      if (up) {
        for (const [a, b] of minus(r.runs, up.runs, 0, 0)) bedAt(a, b, r.hi, 1);
        for (const [a, b] of minus(up.runs, r.runs, 0, 0)) bedAt(a, b, r.hi, -1);
      }
      for (const e of [0, 1]) {
        if (i !== (e ? list.length - 1 : 0)) continue;
        const c = e ? C : 0;
        for (const q of r.runs) out.rim[(flip ? 0 : 2) + e]!.poly([uv(q.a0, c, wa), uv(q.b0, c, wa), uv(q.b1, c, wb), uv(q.a1, c, wb)], alongC(e ? 1 : -1), 1);
      }
    });
  }
}
const unitTo = (P: V3[], d: V3): V3 => towards(normal(P[0]!, P[1]!, P[2]!), d);

/** The end of a broken board: a few long points. */
function splinters(s: Soup, uv: (g: number, c: number, w: number) => V3, g: number, dir: number, lo: number, hi: number, wa: number, wb: number, k: number, seed: number): void {
  const wide = hi - lo, n = Math.max(2, Math.min(5, Math.round(wide / 0.035)));
  let a = lo;
  for (let i = 0; i < n; i++) {
    const b = i === n - 1 ? hi : lo + (wide * (i + lerp(0.7, 1.3, rnd(k, i, seed)))) / n, len = lerp(0.015, 0.2, rnd(k, i + 20, seed) ** 2.2);
    const tip = uv(g + dir * len, lerp(a, b, rnd(k, i + 40, seed)), lerp(wa, wb, 0.2 + 0.6 * rnd(k, i + 60, seed)));
    const q = [uv(g, a, wa), uv(g, b, wa), uv(g, b, wb), uv(g, a, wb)], mid: V3 = [(q[0]![0] + q[2]![0]) / 2, (q[0]![1] + q[2]![1]) / 2, (wa + wb) / 2];
    for (let j = 0; j < 4; j++) {
      const c = q[j]!, d = q[(j + 1) % 4]!;
      facet(s, [c, d, tip], [(c[0] + d[0]) / 2 - mid[0], (c[1] + d[1]) / 2 - mid[1], (c[2] + d[2]) / 2 - mid[2]], 0.95);
    }
    a = b;
  }
}

// ----------------------------------------------------------------------------------------- the panel
export function breakPanel(p: PanelIn): PanelGeo {
  const out: PanelGeo = { low: new Soup(), high: new Soup(), rim: [new Soup(), new Soup(), new Soup(), new Soup()], core: new Map() };
  switch (p.look.style) {
    case 'solid':
      solid(p, out);
      break;
    case 'skins':
      skins(p, out);
      break;
    case 'pane':
      pane(p, out);
      break;
    case 'mesh':
      mesh(p, out);
      break;
    default:
      rows(p, out);
  }
  return out;
}
