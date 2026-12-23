/**
 * Packs the hall's corners and triangles for the game: ordered for the graphics card, coarser triangles for
 * models that are far away, everything squeezed with meshopt and gzip.
 *
 *   node blender/hall/pack.mjs <work dir> <out dir>
 *
 * hall.bin (computers) and half/hall.bin (phones): "FLH2", length of the list, the list (JSON), then the squeezed
 * blocks it points to. A model's form is in there once; every copy adds where it stands and its light at the corners.
 * The building's light pictures become WebP files whose values are at most 2 of 255 off.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [work, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const J = JSON.parse(readFileSync(path.join(work, 'info.json'), 'utf8')), raw = readFileSync(path.join(work, 'shape.bin'));
const cut = ([at, n]) => raw.buffer.slice(raw.byteOffset + at, raw.byteOffset + at + n);
const part = (r) => new Uint8Array(cut(r));
/** Corners of the triangles, the other way round than Blender: the game looks at them in a mirrored world. */
const u32 = (r) => {
  const a = new Uint32Array(cut(r));
  for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
  return a;
};

/** Values of a corner side by side. */
function weave(n, list) {
  const stride = list.reduce((a, [, w]) => a + w, 0), o = new Uint8Array(n * stride);
  let x = 0;
  for (const [src, w] of list) {
    const b = new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    for (let i = 0; i < n; i++) o.set(b.subarray(i * w, (i + 1) * w), i * stride + x);
    x += w;
  }
  return { bytes: o, stride };
}
const picked = (bytes, stride, from) => {
  const v = new Uint8Array(from.length * stride);
  from.forEach((i, k) => v.set(bytes.subarray(i * stride, (i + 1) * stride), k * stride));
  return v;
};

/** Triangles in an order the graphics card likes. */
function sorted(l) {
  const c = l.slice();
  if (!c.length) return c;
  const [map] = MeshoptEncoder.reorderMesh(c, true, true), back = new Uint32Array(map.length);
  for (let i = 0; i < map.length; i++) if (map[i] !== 0xffffffff) back[map[i]] = i;
  return c.map((i) => back[i]);
}
/** Numbers the corners in the order they are first used, list after list. `from`: which old corner each new one is. `upTo`: how many the first k lists use. */
function numbered(n, lists) {
  const to = new Uint32Array(n).fill(0xffffffff), from = [], upTo = [];
  for (const l of lists) {
    for (const i of l) if (to[i] === 0xffffffff) (to[i] = from.length), from.push(i);
    upTo.push(from.length);
  }
  return { from, upTo, lists: lists.map((l) => l.map((i) => to[i])) };
}

class File {
  blocks = [];
  at = 0;
  keep(b) {
    const pad = (4 - (b.length % 4)) % 4, r = [this.at, b.length];
    this.blocks.push(b, new Uint8Array(pad));
    this.at += b.length + pad;
    return r;
  }
  corners = (b, n, stride) => this.keep(MeshoptEncoder.encodeGltfBuffer(b, n, stride, 'ATTRIBUTES'));
  triangles = (l) => this.keep(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(l.buffer, l.byteOffset, l.byteLength), l.length, 4, 'TRIANGLES'));
  write(file, list) {
    let head = Buffer.from(JSON.stringify(list, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(5) : v)));
    head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
    const top = Buffer.alloc(8);
    top.write('FLH2');
    top.writeUInt32LE(head.length, 4);
    const all = Buffer.concat([top, head, ...this.blocks.map((b) => Buffer.from(b.buffer, b.byteOffset, b.byteLength))]), z = gzipSync(all, { level: 9 });
    writeFileSync(file, z);
    return [all.length, z.length];
  }
}

const S = J.shape, A = J.air, built = { gain: J.gain, range: J.range, spots: J.spots, prints: J.prints, views: J.views, lamps: J.lamps, air: { x: A.x0, y: A.y0, z: A.z0, cell: A.cell, cellY: A.cellY, nx: A.nx, ny: A.ny, nz: A.nz } };
const structure = S.structure.map((s) => {
  const { bytes, stride } = weave(s.corners, [[part(s.p), 12], [part(s.n), 4], [part(s.b), 4], [part(s.uv), 8], [part(s.l), 4], [part(s.c), 4]]);
  const o = numbered(s.corners, [sorted(u32(s.i))]), v = picked(bytes, stride, o.from), p = new Int32Array(v.buffer), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < o.from.length; i++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[(i * stride) / 4 + k] / 4096)), (hi[k] = Math.max(hi[k], p[(i * stride) / 4 + k] / 4096));
  return { name: s.name, n: o.from.length, stride, lo, hi, v, i: o.lists[0] };
});

// ---- what each model looks like with fewer triangles: a little coarser with its picture untouched, and much coarser for far away
const forms = S.models.map((s) => {
  const pos = new Float32Array(cut(s.p)), n8 = new Int8Array(cut(s.n)), full = u32(s.i), nor = new Float32Array(s.corners * 3), uv = new Uint16Array(cut(s.uv));
  for (let i = 0; i < s.corners; i++) for (let k = 0; k < 3; k++) nor[i * 3 + k] = n8[i * 4 + k] / 127;
  const less = (from, share, error, weight, flags) => {
    const goal = Math.max(24, Math.floor((full.length / 3) * share)) * 3;
    return from.length > goal ? MeshoptSimplifier.simplifyWithAttributes(from, pos, 3, nor, 3, [weight, weight, weight], null, goal, error, flags)[0] : from;
  };
  const mid = less(full, 0.45, 0.02, 0.25, []), far = less(mid, 0.2, 0.06, 0.1, ['Permissive', 'Prune']);
  return { name: s.name, corners: s.corners, pos, nor: n8, uv, lists: [full, mid, far].map(sorted) };
});

/** Light of two layers: brightness as it is, its tint coarser. Cube roots, as in the light pictures. */
function light(six) {
  const n = six.length / 6, o = new Uint8Array(n * 8), tint = (v) => Math.round(v / 5) + 64;
  for (let i = 0; i < n; i++)
    for (let l = 0; l < 2; l++) {
      const [r, g, b] = six.subarray(i * 6 + l * 3, i * 6 + l * 3 + 3);
      o[i * 8 + l] = Math.round((r + 2 * g + b) / 4);
      o[i * 8 + 2 + l * 2] = tint(r - b);
      o[i * 8 + 3 + l * 2] = tint(g - (r + b) / 2);
    }
  return o;
}

for (const [name, near, far] of [['hall.bin', 0, 1], ['half/hall.bin', 1, 2]]) {
  const f = new File(), list = { ...built, structure: [], forms: [], copies: [], zones: [] };
  for (const s of structure) list.structure.push({ name: s.name, n: s.n, stride: s.stride, lo: s.lo, hi: s.hi, v: f.corners(s.v, s.n, s.stride), i: [f.triangles(s.i), s.i.length] });
  const zones = new Map(), lit = [];
  let corners = 0, tris = [0, 0];
  forms.forEach((m, k) => {
    const mine = S.copies.filter((c) => c.form === k), onlyFar = mine.every((c) => c.zone === 'far');
    // corners the coarse list uses come first, so that what is always far away can do without the others
    const o = numbered(m.corners, onlyFar ? [m.lists[far]] : [m.lists[far], m.lists[near]]), n = o.from.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const i of o.from) for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], m.pos[i * 3 + a])), (hi[a] = Math.max(hi[a], m.pos[i * 3 + a]));
    const span = Math.max(...hi.map((h, a) => h - lo[a])), p = new Uint16Array(n * 4);
    o.from.forEach((i, j) => { for (let a = 0; a < 3; a++) p[j * 4 + a] = Math.round(((m.pos[i * 3 + a] - lo[a]) / span) * 65535); });
    const v = weave(n, [[p, 8], [picked(new Uint8Array(m.nor.buffer), 4, o.from), 4], [picked(new Uint8Array(m.uv.buffer), 4, o.from), 4]]);
    list.forms.push({ name: m.name, n: [n, o.upTo[0]], lo, span, v: f.corners(v.bytes, n, v.stride), i: o.lists.map((l) => [f.triangles(l), l.length]) });
    for (const c of mine) {
      let z = zones.get(c.zone);
      if (!z) zones.set(c.zone, (z = list.zones.length)), list.zones.push({ name: c.zone, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
      const Z = list.zones[z], some = c.zone === 'far' ? o.upTo[0] : n, six = new Uint8Array(cut(c.l)), M = c.at;
      for (const i of o.from.slice(0, some)) {
        const [x, y, w] = m.pos.subarray(i * 3, i * 3 + 3);
        for (let a = 0; a < 3; a++) {
          const q = M[a * 4] * x + M[a * 4 + 1] * y + M[a * 4 + 2] * w + M[a * 4 + 3];
          Z.lo[a] = Math.min(Z.lo[a], q);
          Z.hi[a] = Math.max(Z.hi[a], q);
        }
      }
      lit.push(light(picked(six, 6, o.from.slice(0, some))));
      list.copies.push([k, z, ...M]);
      corners += some;
      tris[0] += (c.zone === 'far' ? o.lists[0] : o.lists[1]).length / 3;
      tris[1] += o.lists[0].length / 3;
    }
  });
  const L = Buffer.concat(lit);
  list.light = [f.corners(new Uint8Array(L), corners, 8), corners];
  const file = path.join(out, name);
  mkdirSync(path.dirname(file), { recursive: true });
  const [big, small] = f.write(file, list);
  console.log(`${name}: ${(small / 1e6).toFixed(2)} MB (${(big / 1e6).toFixed(2)} unpacked); building ${structure.reduce((a, s) => a + s.i.length / 3, 0)} triangles, ${S.copies.length} things of ${forms.length} kinds: ${corners} corners, ${tris[0]} triangles close, ${tris[1]} far`);
}
for (const k of [0, 1]) {
  const o = await sharp(path.join(work, `light${k}.png`)).webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(path.join(out, `light${k}.webp`));
  console.log(`light${k}.webp: ${o.width} x ${o.height}, ${Math.round(o.size / 1024)} KB`);
}
