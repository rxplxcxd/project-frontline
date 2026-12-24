#!/usr/bin/env node
/**
 * Scanned and generated CC0 models -> what the hall needs of them.
 *
 *   node blender/hall/slim.mjs [name ...]
 *
 * Reads blender/hall/models.json and festive.json. Every model is brought to its real size with its foot on the floor and
 * its middle on the origin, front towards +z, and gets the number of triangles its place needs (meshopt,
 * which keeps normals and picture coordinates where they were). Writes <cache>/hall/<name>.bin (x y z,
 * normal, u v; then the corners), <name>.json and the pictures it uses.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '../../.asset-cache');
const OUT = join(CACHE, 'hall');
mkdirSync(OUT, { recursive: true });
// the everyday hall and what a season adds; `own` ones are made by festive_own.py
const table = Object.fromEntries(['models.json', 'festive.json'].flatMap((f) => Object.entries(JSON.parse(readFileSync(join(HERE, f), 'utf8')))).filter(([, t]) => !t.own));
const only = process.argv.slice(2);
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).setLogger(new Logger(Logger.Verbosity.ERROR));

function source(src) {
  const [from, id] = src.split(':');
  if (from === 'own') return join(CACHE, 'own__hall', id + '.glb'); // blender/hall/own.py
  const dir = from === 'ph' ? join(CACHE, 'lib/polyhaven', id) : join(CACHE, 'mint__' + id);
  const f = readdirSync(dir).find((n) => /\.(gltf|glb)$/.test(n));
  return join(dir, f);
}

function point(m, x, y, z, w) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
}

for (const [name, t] of Object.entries(table)) {
  if (only.length ? !only.includes(name) : existsSync(join(OUT, name + '.json'))) continue;
  const doc = await io.read(source(t.src));
  const mats = [];
  const groups = new Map();
  let n0 = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || (t.parts && !t.parts.some((p) => node.getName().endsWith(p)))) continue;
    const m = node.getWorldMatrix();
    const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial();
      if (!mats.includes(mat)) mats.push(mat);
      const g = groups.get(mat) ?? groups.set(mat, { v: [], i: [] }).get(mat);
      const base = g.v.length / 8;
      const P = p.getAttribute('POSITION'); const N = p.getAttribute('NORMAL'); const U = p.getAttribute('TEXCOORD_0');
      const e = []; const q = []; const u = [];
      for (let k = 0; k < P.getCount(); k++) {
        P.getElement(k, e); N?.getElement(k, q); U?.getElement(k, u);
        const a = point(m, e[0], e[1], e[2], 1);
        const b = N ? point(m, q[0], q[1], q[2], 0) : [0, 1, 0];
        const l = Math.hypot(...b) || 1;
        g.v.push(...a, b[0] / l, b[1] / l, b[2] / l, u[0] ?? 0, u[1] ?? 0);
      }
      const I = p.getIndices();
      const c = I ? I.getCount() : P.getCount();
      n0 += c / 3;
      for (let k = 0; k < c; k += 3) {
        const f = [0, 1, 2].map((d) => base + (I ? I.getScalar(k + d) : k + d));
        g.i.push(f[0], flip ? f[2] : f[1], flip ? f[1] : f[2]);
      }
    }
  }
  if (!groups.size) throw new Error(`${name}: no part fits ${t.parts}`);
  // size and place
  const lo = [1e9, 1e9, 1e9]; const hi = [-1e9, -1e9, -1e9];
  for (const g of groups.values()) for (let k = 0; k < g.v.length; k += 8) for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], g.v[k + d]); hi[d] = Math.max(hi[d], g.v[k + d]); }
  const dim = hi.map((v, d) => v - lo[d]);
  const s = t.fit ? t.fit[1] / (t.fit[0] === 'h' ? dim[1] : t.fit[0] === 'w' ? dim[0] : t.fit[0] === 'd' ? dim[2] : Math.max(...dim)) : t.scale ?? 1;
  const off = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  const share = Math.min(1, t.tris / n0);
  const V = []; const I = []; const prims = []; let tris = 0; let worst = 0;
  for (const [mat, g] of groups) {
    const v = new Float32Array(g.v);
    for (let k = 0; k < v.length; k += 8) for (let d = 0; d < 3; d++) v[k + d] = (v[k + d] - off[d]) * s;
    // corners that are the same point become one
    const key = new Map(); const map = new Uint32Array(v.length / 8); const w = [];
    for (let k = 0; k < map.length; k++) {
      const id = Array.from(v.subarray(k * 8, k * 8 + 8), (x, d) => Math.round(x * (d < 3 ? 1e5 : d < 6 ? 200 : 1e4))).join();
      let q = key.get(id);
      if (q === undefined) { q = w.length / 8; key.set(id, q); for (let d = 0; d < 8; d++) w.push(v[k * 8 + d]); }
      map[k] = q;
    }
    const W = new Float32Array(w);
    let idx = Uint32Array.from(g.i, (k) => map[k]);
    idx = idx.filter((_, k) => { const a = k - (k % 3); return idx[a] !== idx[a + 1] && idx[a + 1] !== idx[a + 2] && idx[a] !== idx[a + 2]; });
    if (share < 1) {
      const pos = new Float32Array((W.length / 8) * 3); const att = new Float32Array((W.length / 8) * 5);
      for (let k = 0; k < W.length / 8; k++) { pos.set(W.subarray(k * 8, k * 8 + 3), k * 3); att.set(W.subarray(k * 8 + 3, k * 8 + 8), k * 5); }
      const goal = Math.min(idx.length, Math.max(12, Math.floor((g.i.length / 3) * share) * 3));
      let e;
      [idx, e] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, 5, [.35, .35, .35, .6, .6], null, goal, .08, ['Prune']);
      if (idx.length > goal * 1.25) { const r = MeshoptSimplifier.simplifySloppy ? MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, 5, [.12, .12, .12, .15, .15], null, goal, .2, ['Prune', 'Permissive']) : [idx, e]; [idx, e] = r; }
      worst = Math.max(worst, e);
    }
    // only the corners still in use
    const at = new Map(); const base = V.length / 8;
    for (const k of idx) { let q = at.get(k); if (q === undefined) { q = at.size; at.set(k, q); V.push(...W.subarray(k * 8, k * 8 + 8)); } I.push(base + q); }
    prims.push({ mat: mats.indexOf(mat), from: I.length - idx.length, count: idx.length });
    tris += idx.length / 3;
  }
  const pic = (tex, tag, k) => {
    if (!tex) return null;
    const f = `${name}_${k}_${tag}.${tex.getMimeType().split('/')[1].replace('jpeg', 'jpg')}`;
    writeFileSync(join(OUT, f), tex.getImage());
    return f;
  };
  const info = mats.map((m, k) => ({
    col: pic(m?.getBaseColorTexture(), 'col', k), nor: pic(m?.getNormalTexture(), 'nor', k), orm: pic(m?.getMetallicRoughnessTexture(), 'orm', k), glow: pic(m?.getEmissiveTexture(), 'glow', k),
    factor: m?.getBaseColorFactor() ?? [1, 1, 1, 1], rough: m?.getRoughnessFactor() ?? 1, metal: m?.getMetallicFactor() ?? 0, alpha: m?.getAlphaMode() ?? 'OPAQUE', emissive: m?.getEmissiveFactor() ?? [0, 0, 0],
  }));
  writeFileSync(join(OUT, name + '.bin'), Buffer.concat([Buffer.from(new Float32Array(V).buffer), Buffer.from(new Uint32Array(I).buffer)]));
  writeFileSync(join(OUT, name + '.json'), JSON.stringify({ size: dim.map((d) => +(d * s).toFixed(3)), corners: V.length / 8, tris, was: n0, error: +worst.toFixed(4), prims, mats: info }));
  console.log(name.padEnd(13), String(n0).padStart(7), '->', String(tris).padStart(6), 'tri', String(V.length / 8).padStart(6), 'corners  ', dim.map((d) => (d * s).toFixed(2)).join(' x '), ' mats', mats.length, ' error', worst.toFixed(3));
}
