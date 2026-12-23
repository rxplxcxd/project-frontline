/**
 * Corners of many meshes in a few large graphics buffers.
 *
 * The engine gives every mesh buffers of its own: one for positions, one for normals, one for each
 * other value. Meridian Island came to 26,000 of them that way, most smaller than a kilobyte, and a
 * phone keeps books on every single one. Here the values of a corner stand side by side, the corners
 * of a few hundred meshes share one buffer, and a mesh is a stretch of it.
 *
 * Every value starts at a multiple of four bytes. Phones would otherwise turn the data into another
 * form before drawing, and keep both.
 */
import { BoundingInfo, Buffer, Geometry, SubMesh, Vector3, VertexBuffer, type AbstractEngine, type DataBuffer, type Mesh, type Scene } from '../babylon';
import { mapMesh } from '../mapMesh';

type Form = 'f32' | 'byte' | 'ubyte' | 'short' | 'ushort' | 'int16';
/** Type, bytes of one number, scaled to 0..1 or -1..1. */
const FORMS: Record<Form, [type: number, bytes: number, scaled: boolean]> = {
  f32: [5126, 4, false],
  byte: [5120, 1, true],
  ubyte: [5121, 1, true],
  short: [5122, 2, true],
  ushort: [5123, 2, true],
  int16: [5122, 2, false],
};

export interface Value {
  kind: string;
  at: number;
  size: number;
  type: number;
  scaled: boolean;
}

/** Which values a corner (or a copy) has and where they stand in it. */
export class Layout {
  readonly values: Value[] = [];
  readonly stride: number;
  constructor(...list: [kind: string, form: Form, size: number][]) {
    let at = 0;
    for (const [kind, form, size] of list) {
      const [type, bytes, scaled] = FORMS[form];
      this.values.push({ kind, at, size, type, scaled });
      at += Math.ceil((bytes * size) / 4) * 4;
    }
    this.stride = at;
  }
  /** The same corners with some of their values left unused. */
  without(...kinds: string[]): Layout {
    const l = Object.create(Layout.prototype) as { values: Value[]; stride: number };
    l.values = this.values.filter((v) => !kinds.includes(v.kind));
    l.stride = this.stride;
    return l as Layout;
  }
}

const ARRAYS: Record<number, [make: new (b: ArrayBuffer) => Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array, low: number, high: number]> = {
  5126: [Float32Array, 0, 1],
  5120: [Int8Array, -127, 127],
  5121: [Uint8Array, 0, 255],
  5122: [Int16Array, -32767, 32767],
  5123: [Uint16Array, 0, 65535],
};
/** Puts the values of `n` corners, given one kind after the other, side by side. Kinds may come with more numbers per corner than the layout has. */
export function weave(layout: Layout, n: number, data: Record<string, ArrayLike<number>>): Uint8Array {
  const out = new Uint8Array(n * layout.stride);
  for (const { kind, at, size, type, scaled } of layout.values) {
    const src = data[kind]!, wide = src.length / n, [make, low, high] = ARRAYS[type]!, to = new make(out.buffer), one = to.BYTES_PER_ELEMENT, step = layout.stride / one;
    for (let i = 0, o = at / one, s = 0; i < n; i++, o += step, s += wide)
      for (let k = 0; k < size; k++) {
        const x = src[s + k]!;
        to[o + k] = scaled ? Math.max(low, Math.min(high, Math.round(x * high))) : type === 5126 ? x : Math.max(low, Math.min(high, Math.round(x)));
      }
  }
  return out;
}
/** Smallest and largest coordinate of `n` corners. */
export function boundsOf(pos: ArrayLike<number>, n: number): [min: Vector3, max: Vector3] {
  const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i += 3)
    for (let k = 0; k < 3; k++) {
      const x = pos[i + k]!;
      if (x < a[k]!) a[k] = x;
      if (x > b[k]!) b[k] = x;
    }
  return [new Vector3(a[0], a[1], a[2]), new Vector3(b[0], b[1], b[2])];
}

/** Corners a page holds: what 16-bit indices reach. The highest one, 65535, means "start over". */
const FULL = 65532;
const inner = (g: Geometry) => g as unknown as { _boundingInfo: BoundingInfo | null };
const bufferOf = (b: Buffer): DataBuffer => b.getBuffer()!;

/** 0 1 2, 0 2 3 for every four corners: one list for all meshes made of rectangles. */
const quadLists = new WeakMap<AbstractEngine, DataBuffer>();
function quadList(e: AbstractEngine): DataBuffer {
  let b = quadLists.get(e);
  if (!b) {
    const n = FULL / 4, idx = new Uint16Array(n * 6);
    for (let q = 0, i = 0, c = 0; q < n; q++, c += 4) (idx[i++] = c), (idx[i++] = c + 1), (idx[i++] = c + 2), (idx[i++] = c), (idx[i++] = c + 2), (idx[i++] = c + 3);
    quadLists.set(e, (b = e.createIndexBuffer(idx)));
  }
  return b;
}

/** Sends corners to the graphics memory; no second copy stays behind. */
export function send(e: AbstractEngine, data: ArrayBufferView): Buffer {
  const b = new Buffer(e, data as Float32Array, false, 0, false, false, true);
  b._data = null;
  return b;
}

/** A geometry whose corners lie in `b`. The engine is told the bounds instead of working them out. */
export function geometryOn(scene: Scene, b: Buffer, layout: Layout, corners: number, min: Vector3, max: Vector3, own = false): Geometry {
  const e = scene.getEngine(), g = new Geometry(Geometry.RandomId(), scene);
  g.useBoundingInfoFromGeometry = true;
  inner(g)._boundingInfo = new BoundingInfo(min, max);
  // `own`: the buffer goes with the geometry
  layout.values.forEach((v, i) => g.setVerticesBuffer(new VertexBuffer(e, b, v.kind, { offset: v.at, stride: layout.stride, size: v.size, type: v.type, normalized: v.scaled, useBytes: true, takeBufferOwnership: own && i === 0 }), corners));
  return g;
}

/** Where a mesh's corners are, for changing them later. */
export interface Place {
  page: number;
  first: number;
}
interface Page {
  buffer: Buffer | null;
  geometry: Geometry | null;
  /** Meshes to be told once the page is full. */
  wait: { mesh: Mesh; first: number; n: number; i0: number; ni: number; min: Vector3; max: Vector3 }[];
}

export class Pages {
  private readonly pages: Page[] = [];
  private open: Page | null = null;
  private n = 0;
  private ni = 0;
  private bytes: Uint8Array;
  private idx: Uint16Array | null;

  /** `quads`: only rectangles, each four corners in the order 0 1 2, 0 2 3; no lists of corners needed. */
  constructor(private readonly scene: Scene, readonly layout: Layout, private readonly quads: boolean, private readonly most = FULL) {
    this.bytes = new Uint8Array(most * layout.stride);
    this.idx = quads ? null : new Uint16Array(most * 6);
  }

  /** Adds the corners of a mesh. It can be drawn after the next flush(). */
  put(mesh: Mesh, data: Uint8Array, n: number, min: Vector3, max: Vector3, idx?: ArrayLike<number>): Place {
    const ni = this.quads ? (n / 4) * 6 : idx!.length;
    if (n > this.most || (this.idx && ni > this.idx.length)) throw new Error(`${mesh.name}: too large for a page (${n} corners)`);
    if (this.n + n > this.most || (this.idx && this.ni + ni > this.idx.length)) this.flush();
    if (!this.open) this.pages.push((this.open = { buffer: null, geometry: null, wait: [] }));
    const first = this.n;
    this.bytes.set(data.subarray(0, n * this.layout.stride), first * this.layout.stride);
    let i0 = (first / 4) * 6;
    if (this.idx) {
      i0 = this.ni;
      for (let i = 0; i < ni; i++) this.idx[i0 + i] = idx![i]! + first;
      // the next stretch starts at a multiple of four bytes, too
      this.ni = i0 + ni + ((i0 + ni) & 1);
    }
    this.open.wait.push({ mesh, first, n, i0, ni, min: min.clone(), max: max.clone() });
    this.n += n;
    return { page: this.pages.length - 1, first };
  }

  /** Everything gathered so far goes to the graphics memory. */
  flush(): void {
    const p = this.open;
    this.open = null;
    if (!p?.wait.length) return;
    const e = this.scene.getEngine(), n = this.n, min = p.wait[0]!.min.clone(), max = p.wait[0]!.max.clone();
    for (const w of p.wait) min.minimizeInPlace(w.min), max.maximizeInPlace(w.max);
    p.buffer = send(e, this.bytes.subarray(0, n * this.layout.stride));
    const g = (p.geometry = geometryOn(this.scene, p.buffer, this.layout, n, min, max));
    const list = this.idx ? e.createIndexBuffer(this.idx.subarray(0, this.ni)) : quadList(e);
    // the shared list outlives every page
    if (!this.idx) list.references++;
    g.setIndexBuffer(list, n, this.idx ? this.ni : (n / 4) * 6, false);
    for (const w of p.wait) lie(w.mesh, g, w.first, w.n, w.i0, w.ni, w.min, w.max);
    p.wait.length = 0;
    this.n = this.ni = 0;
  }

  /** Writes over the corners of a page from the given one on. */
  write(page: number, first: number, data: ArrayBufferView): void {
    const b = this.pages[page]?.buffer;
    if (b) this.scene.getEngine().updateDynamicVertexBuffer(bufferOf(b), data as Uint8Array, first * this.layout.stride);
  }

  /** Nothing more is coming: sends the last corners off and lets go of the working memory. */
  close(): void {
    this.flush();
    this.bytes = new Uint8Array(0);
    if (this.idx) this.idx = new Uint16Array(0);
  }

  /** Bytes in graphics memory. */
  get size(): number {
    return this.pages.reduce((n, p) => n + (p.buffer ? bufferOf(p.buffer).capacity : 0), 0);
  }

  dispose(): void {
    for (const p of this.pages) {
      if (p.geometry && !p.geometry.isDisposed()) p.geometry.dispose();
      p.buffer?.dispose();
    }
    this.pages.length = 0;
    this.open = null;
  }
}

/** Gives a mesh a geometry. What it had before goes, unless others use it. */
function change(mesh: Mesh, g: Geometry): void {
  const old = mesh.geometry;
  g.applyToMesh(mesh);
  if (old && old !== g && !old.meshes.length) old.dispose();
}

/** Makes a mesh a stretch of a geometry. */
function lie(mesh: Mesh, g: Geometry, first: number, n: number, i0: number, ni: number, min: Vector3, max: Vector3): void {
  change(mesh, g);
  mesh.releaseSubMeshes();
  const s = new SubMesh(0, first, n, i0, ni, mesh, undefined, false);
  mesh.buildBoundingInfo(min, max, mesh.worldMatrixFromCache);
  s.setBoundingInfo(mesh.getBoundingInfo());
}

/** A mesh with one buffer of its own, for things that come and go while playing. */
export function dress(mesh: Mesh, layout: Layout, data: Uint8Array, n: number, min: Vector3, max: Vector3, idx?: ArrayLike<number> | null): void {
  const scene = mesh.getScene(), e = scene.getEngine(), g = geometryOn(scene, send(e, data.subarray(0, n * layout.stride)), layout, n, min, max, true);
  const wide = n > FULL, list = idx ? e.createIndexBuffer(wide ? new Uint32Array(idx) : new Uint16Array(idx)) : quadList(e);
  if (!idx && wide) throw new Error(`${mesh.name}: too many rectangles (${n / 4})`);
  if (!idx) list.references++;
  g.setIndexBuffer(list, n, idx ? idx.length : (n / 4) * 6, wide);
  change(mesh, g);
}

/** Data of many copies in a few buffers: where each stands, its colour, its light. */
export interface Slot {
  buffer: Buffer;
  at: number;
}
export class Pool {
  private readonly buffers: Buffer[] = [];
  private bytes: Uint8Array;
  private used = 0;
  constructor(private readonly scene: Scene, size = 1 << 19) {
    this.bytes = new Uint8Array(size);
    this.next();
  }
  private next(): void {
    this.buffers.push(new Buffer(this.scene.getEngine(), null as unknown as Float32Array, false, 0, true, true, true));
    this.used = 0;
  }
  /** Can be drawn after the next flush(). */
  add(data: ArrayBufferView): Slot {
    const n = data.byteLength;
    if (this.used + n > this.bytes.length) {
      this.flush();
      if (n > this.bytes.length) this.bytes = new Uint8Array(n);
    }
    const at = this.used, buffer = this.buffers[this.buffers.length - 1]!;
    this.bytes.set(new Uint8Array(data.buffer, data.byteOffset, n), at);
    this.used = Math.ceil((at + n) / 4) * 4;
    return { buffer, at };
  }
  flush(): void {
    if (!this.used) return;
    const b = this.buffers[this.buffers.length - 1]!;
    b.create(this.bytes.subarray(0, this.used) as unknown as Float32Array);
    b._data = null;
    this.next();
  }
  /** Nothing more is coming: sends the rest off and lets go of the working memory. */
  close(): void {
    this.flush();
    this.bytes = new Uint8Array(0);
  }
  /** Writes over data, `from` bytes behind the start of its slot. */
  write(s: Slot, from: number, data: ArrayBufferView): void {
    const b = s.buffer.getBuffer();
    if (b) this.scene.getEngine().updateDynamicVertexBuffer(b, data as Uint8Array, s.at + from);
  }
  dispose(): void {
    for (const b of this.buffers) b.dispose();
    this.buffers.length = 0;
  }
}

/** Takes corners of a mesh of its own out of the picture: they all fall on one point. */
export function blank(mesh: Mesh, first: number, n: number): void {
  const v = mesh.geometry?.getVertexBuffer('position'), b = v?.getBuffer();
  if (!v || !b) return;
  mesh.getScene().getEngine().updateDynamicVertexBuffer(b, zeros(n * v.byteStride), first * v.byteStride);
}
let nothing = new Uint8Array(1 << 14);
/** So many zeros. */
export function zeros(size: number): Uint8Array {
  if (nothing.length < size) nothing = new Uint8Array(size * 2);
  return nothing.subarray(0, size);
}

/** Gives the corners of a mesh more values, from a buffer of their own that goes with it. */
export function attach(mesh: Mesh, layout: Layout, data: Uint8Array): void {
  const e = mesh.getScene().getEngine(), b = send(e, data);
  layout.values.forEach((v, i) => mesh.setVerticesBuffer(new VertexBuffer(e, b, v.kind, { offset: v.at, stride: layout.stride, size: v.size, type: v.type, normalized: v.scaled, useBytes: true, takeBufferOwnership: i === 0 })));
}
/** What a corner or a copy knows about the light around it (maps with light probes). */
export const LIGHT = new Layout(['wlI0', 'ubyte', 4], ['wlI1', 'ubyte', 4]);

/** Four rows of a matrix per copy. */
export const PLACES = new Layout(['world0', 'f32', 4], ['world1', 'f32', 4], ['world2', 'f32', 4], ['world3', 'f32', 4]);

/** A geometry with the corners of a mesh, which has to outlive it, and room for values of its own. */
function sharing(pattern: Mesh, min: Vector3, max: Vector3): Geometry {
  const scene = pattern.getScene(), e = scene.getEngine(), g = new Geometry(Geometry.RandomId(), scene), from = pattern.geometry!, corners = from.getTotalVertices();
  g.useBoundingInfoFromGeometry = true;
  inner(g)._boundingInfo = new BoundingInfo(min, max);
  for (const kind of from.getVerticesDataKinds()) {
    const v = from.getVertexBuffer(kind)!;
    if (v.getIsInstanced()) continue;
    g.setVerticesBuffer(new VertexBuffer(e, v.getWrapperBuffer(), kind, { offset: v.byteOffset, stride: v.byteStride, size: v.getSize(), type: v.type, normalized: v.normalized, useBytes: true }), corners);
  }
  const list = from.getIndexBuffer()!;
  list.references++;
  g.setIndexBuffer(list, corners, from.getTotalIndices(), list.is32Bits);
  return g;
}

/** Another mesh with the corners of the pattern: for one that carries other light or another material. */
export function twin(name: string, pattern: Mesh): Mesh {
  const { minimum, maximum } = pattern.getBoundingInfo(), m = mapMesh(name, pattern.getScene());
  sharing(pattern, minimum, maximum).applyToMesh(m);
  m.sideOrientation = pattern.sideOrientation;
  return m;
}

/**
 * A mesh that shows a pattern at many places at once. It has no corners of its own: they are the
 * pattern's.
 */
export function crowd(name: string, pattern: Mesh, count: number, data: [Slot, Layout][], min: Vector3, max: Vector3): Mesh {
  const m = mapMesh(name, pattern.getScene()), g = sharing(pattern, min, max);
  g.applyToMesh(m);
  wear(m, data);
  (m as unknown as { _thinInstanceDataStorage: { instancesCount: number } })._thinInstanceDataStorage.instancesCount = count;
  m.sideOrientation = pattern.sideOrientation;
  m.buildBoundingInfo(min, max);
  m.doNotSyncBoundingInfo = true;
  m.isPickable = false;
  return m;
}

/** Gives the copies of a crowd (more) values. */
export function wear(crowd: Mesh, data: [Slot, Layout][]): void {
  const e = crowd.getScene().getEngine();
  for (const [s, l] of data) for (const v of l.values) crowd.geometry!.setVerticesBuffer(new VertexBuffer(e, s.buffer, v.kind, { offset: s.at + v.at, stride: l.stride, size: v.size, type: v.type, normalized: v.scaled, useBytes: true, instanced: true, divisor: 1 }));
}
