#!/usr/bin/env node
/**
 * Repairs library models whose surfaces look the wrong way (tools/asset-manager/faces.mjs finds
 * them). Works on the finished file, so nothing has to be processed again:
 *
 * - triangles that hang together in the same sense form a patch;
 * - the model is looked at from 26 sides: a patch of which one only ever sees the back is turned
 *   round, an open sheet that is seen from both sides (a bag, a wire mesh, a thin lid) gets its
 * - what is left are single triangles whose back shows through a gap: they get a second side too;
 * - normals follow their surface.
 * - normals follow their surface.
 *
 *   node tools/asset-manager/turn.mjs --only id,id [--dry]
 *
 * Afterwards: registry.mjs, tools/world/{dress,furnish}.ts, registry.mjs (new checksums).
 */
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ROOT } from './lib/store.mjs';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const only = opt('only', '').split(',').filter(Boolean), dry = args.includes('--dry'), N = 128;
const DIR = join(ROOT, 'apps/game-client/public/assets/lib');
/** Drawn from both sides by the game (LIB_LOOK in libAssets.ts). */
const BOTH = new Set(['foliage', 'glass']);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const DIRS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push([x, y, z]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** Patches of a primitive: triangles joined over edges that both run along in opposite senses. */
function patches(pos, idx) {
  const n = idx.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), at = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const key = new Map(), id = [];
  for (let v = 0; v < pos.length / 3; v++) {
    const k = `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`;
    if (!key.has(k)) key.set(k, key.size);
    id.push(key.get(k));
  }
  const edges = new Map();
  for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) {
    const a = id[idx[t * 3 + e]], b = id[idx[t * 3 + ((e + 1) % 3)]];
    if (a === b) continue;
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    (edges.get(k) ?? edges.set(k, []).get(k)).push([t, a < b]);
  }
  for (const l of edges.values()) if (l.length === 2 && l[0][1] !== l[1][1]) up[at(l[0][0])] = at(l[1][0]);
  return Int32Array.from({ length: n }, (_, i) => at(i));
}

/** How many picture points show the front and the back of every patch. */
function look(tris, single = false) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t.p) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); }
  const mid = lo.map((v, i) => (v + hi[i]) / 2), R = Math.hypot(...hi.map((v, i) => v - lo[i])) / 2 || 1, seen = new Map();
  const depth = new Float32Array(N * N), who = new Int32Array(N * N), back = new Uint8Array(N * N);
  for (const d0 of DIRS) {
    const d = unit(d0), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u);
    depth.fill(Infinity);
    who.fill(-1);
    tris.forEach((t, n) => {
      const q = t.p.map((p) => { const x = p[0] - mid[0], y = p[1] - mid[1], z = p[2] - mid[2]; return [((x * u[0] + y * u[1] + z * u[2]) / R * 0.5 + 0.5) * N, ((x * v[0] + y * v[1] + z * v[2]) / R * 0.5 + 0.5) * N, x * d[0] + y * d[1] + z * d[2]]; });
      const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(area) < 1e-9) return;
      const b = area > 0 && !t.both ? 1 : 0;
      const x0 = Math.max(0, Math.floor(Math.min(q[0][0], q[1][0], q[2][0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(q[0][0], q[1][0], q[2][0]))), y0 = Math.max(0, Math.floor(Math.min(q[0][1], q[1][1], q[2][1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const a0 = ((q[1][0] - px) * (q[2][1] - py) - (q[2][0] - px) * (q[1][1] - py)) / area, a1 = ((q[2][0] - px) * (q[0][1] - py) - (q[0][0] - px) * (q[2][1] - py)) / area, a2 = 1 - a0 - a1;
        if (a0 < -1e-4 || a1 < -1e-4 || a2 < -1e-4) continue;
        const z = a0 * q[0][2] + a1 * q[1][2] + a2 * q[2][2], i = y * N + x;
        // two skins at the same place: the one that can be seen counts
        if (z < depth[i] - R * 0.004 || (z < depth[i] + R * 0.004 && !b && back[i])) { depth[i] = Math.min(z, depth[i]); who[i] = n; back[i] = b; }
      }
    });
    for (let i = 0; i < who.length; i++) {
      if (who[i] < 0) continue;
      const k = single ? tris[who[i]].tri : tris[who[i]].patch, s = seen.get(k) ?? seen.set(k, [0, 0]).get(k);
      s[back[i]]++;
    }
  }
  return seen;
}

for (const id of only) {
  const file = join(DIR, `${id}.glb`), size0 = readFileSync(file).length, doc = await io.read(file);
  const sets = new Map();
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    const name = node.getName() || node.getMesh().getName();
    (sets.get(name) ?? sets.set(name, []).get(name)).push(node);
  }
  let turned = 0, doubled = 0;
  for (const nodes of sets.values()) {
    const prims = [];
    for (const node of nodes) {
      const m = node.getWorldMatrix(), det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
      for (const prim of node.getMesh().listPrimitives()) {
        const mat = prim.getMaterial(), cls = mat?.getName().startsWith('lib_') ? mat.getName().slice(4).split('.')[0] : null;
        const a = prim.getAttribute('POSITION'), pos = [], raw = a.getArray(), e = [0, 0, 0];
        for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); pos.push([m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12], m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13], m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14]]); }
        const idx = prim.getIndices() ? Array.from(prim.getIndices().getArray()) : pos.map((_, i) => i);
        // 0 as it is, 1 turned, 2 both sides
        prims.push({ prim, pos, idx, patch: patches(raw, idx), mode: new Map(), more: new Set(), flip: det < 0, both: cls ? BOTH.has(cls) : !!mat?.getDoubleSided() || mat?.getAlphaMode() === 'BLEND' });
      }
    }
    const list = () => {
      const tris = [];
      prims.forEach((q, n) => {
        for (let t = 0; t < q.patch.length; t++) {
          const mode = q.mode.get(q.patch[t]) ?? 0, k = [q.idx[t * 3], q.idx[t * 3 + 1], q.idx[t * 3 + 2]];
          if ((mode === 1) !== q.flip) k.reverse();
          tris.push({ p: k.map((i) => q.pos[i]), both: q.both || mode === 2, patch: `${n}:${q.patch[t]}`, tri: `${n}:${t}` });
        }
      });
      return tris;
    };
    // turning one patch can bring another into view: a few rounds
    for (let round = 0; round < 3; round++) {
      let more = 0;
      for (const [k, [front, back]] of look(list())) {
        const [n, p] = k.split(':').map(Number), q = prims[n], mode = q.mode.get(p) ?? 0;
        if (back < 40 || mode === 2) continue;
        if (back > front * 3 && mode === 0) q.mode.set(p, 1);
        else if (back > (front + back) * 0.1) q.mode.set(p, 2);
        else continue;
        more++;
      }
      if (!more) break;
    }
    for (const [k, [, back]] of look(list(), true)) {
      const [n, t] = k.split(':').map(Number);
      if (back > 2) prims[n].more.add(t);
    }
    for (const q of prims) {
      if (!q.mode.size && !q.more.size) continue;
      const attrs = q.prim.listSemantics().map((s) => ({ s, a: q.prim.getAttribute(s) })), nrm = q.prim.getAttribute('NORMAL'), out = [], made = new Map(), from = [];
      /** A vertex with its normal as it is, or turned round. */
      const vert = (v, neg) => { const k = v * 2 + (neg ? 1 : 0); if (!made.has(k)) { made.set(k, from.length); from.push([v, neg]); } return made.get(k); };
      const nor = [0, 0, 0], raw = q.prim.getAttribute('POSITION'), P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const add = (k) => {
        k.forEach((v, i) => raw.getElement(v, P[i]));
        const g = cross(P[1].map((v, i) => v - P[0][i]), P[2].map((v, i) => v - P[0][i]));
        for (const v of k) { nrm?.getElement(v, nor); out.push(vert(v, !!nrm && nor[0] * g[0] + nor[1] * g[1] + nor[2] * g[2] < 0)); }
      };
      for (let t = 0; t < q.patch.length; t++) {
        const mode = q.mode.get(q.patch[t]) ?? 0, k = [q.idx[t * 3], q.idx[t * 3 + 1], q.idx[t * 3 + 2]];
        if (mode === 1) { add([k[0], k[2], k[1]]); turned++; if (q.more.has(t)) { add(k); doubled++; } continue; }
        if (mode === 0) { for (const v of k) out.push(vert(v, false)); if (q.more.has(t)) { add([k[0], k[2], k[1]]); doubled++; } continue; }
        add(k);
        add([k[0], k[2], k[1]]);
        doubled++;
      }
      for (const { s, a } of attrs) {
        const src = a.getArray(), w = a.getElementSize(), dst = new src.constructor(from.length * w);
        from.forEach(([v, neg], i) => { for (let c = 0; c < w; c++) dst[i * w + c] = neg && s === 'NORMAL' && c < 3 ? Math.max(src.constructor.name.startsWith('Int8') ? -127 : src.constructor.name.startsWith('Int16') ? -32767 : -Infinity, -src[v * w + c]) : src[v * w + c]; });
        q.prim.setAttribute(s, a.clone().setArray(dst));
      }
      const ix = q.prim.getIndices() ?? doc.createAccessor().setType('SCALAR');
      q.prim.setIndices(ix.clone().setArray(from.length > 65535 ? Uint32Array.from(out) : Uint16Array.from(out)));
      for (const { a } of attrs) if (a.listParents().length <= 1) a.dispose();
      if (ix.listParents().length <= 1) ix.dispose();
    }
  }
  if (!dry && turned + doubled) writeFileSync(file, await io.writeBinary(doc));
  console.log(`${id}: ${turned} triangles turned, ${doubled} with a second side, ${(size0 / 1024).toFixed(0)} -> ${(readFileSync(file).length / 1024).toFixed(0)} KB`);
}
