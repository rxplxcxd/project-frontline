#!/usr/bin/env node
/**
 * Finds surfaces of library models that look the wrong way. The game draws one side of a surface
 * only (glass and leaves excepted), so a wall that is turned inside out is a hole there, while the
 * preview pictures show both sides and look fine.
 *
 * Every model is looked at from 14 sides; what counts is the share of its outline in which the
 * nearest surface shows its back.
 *
 *   node tools/asset-manager/faces.mjs [--shard 0/4] [--only id,id] [--over 0.02] [--json file]
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { ROOT } from './lib/store.mjs';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const [k, n] = opt('shard', '0/1').split('/').map(Number), only = opt('only')?.split(','), over = +opt('over', 0.02), N = 72;
const DIR = join(ROOT, 'apps/game-client/public/assets/lib');
/** Drawn from both sides by the game (LIB_LOOK in libAssets.ts). */
const BOTH = new Set(['foliage', 'glass']);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const DIRS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (Math.abs(x) + Math.abs(y) + Math.abs(z) === 1 || Math.abs(x) + Math.abs(y) + Math.abs(z) === 3) DIRS.push([x, y, z]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

function check(tris) {
  const P = tris.pos, count = P.length / 9;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < lo[c]) lo[c] = P[i]; if (P[i] > hi[c]) hi[c] = P[i]; }
  const mid = lo.map((v, i) => (v + hi[i]) / 2), R = Math.hypot(...hi.map((v, i) => v - lo[i])) / 2 || 1;
  let all = 0, bad = 0, worst = 0, side = null;
  const depth = new Float32Array(N * N), who = new Int8Array(N * N);
  for (const d0 of DIRS) {
    // d looks from the eye into the picture
    const d = unit(d0), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u);
    depth.fill(Infinity);
    who.fill(0);
    for (let t = 0; t < count; t++) {
      const q = [];
      for (let c = 0; c < 3; c++) {
        const x = P[t * 9 + c * 3] - mid[0], y = P[t * 9 + c * 3 + 1] - mid[1], z = P[t * 9 + c * 3 + 2] - mid[2];
        q.push(((x * u[0] + y * u[1] + z * u[2]) / R * 0.5 + 0.5) * N, ((x * v[0] + y * v[1] + z * v[2]) / R * 0.5 + 0.5) * N, x * d[0] + y * d[1] + z * d[2]);
      }
      const area = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(q[0], q[3], q[6]))), x1 = Math.min(N - 1, Math.ceil(Math.max(q[0], q[3], q[6]))), y0 = Math.max(0, Math.floor(Math.min(q[1], q[4], q[7]))), y1 = Math.min(N - 1, Math.ceil(Math.max(q[1], q[4], q[7])));
      // (u, v, d) is right-handed: anticlockwise in the picture's (u, v) means it looks along d, away from the eye
      const back = area > 0 && !tris.both[t] ? 2 : 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const a = ((q[3] - px) * (q[7] - py) - (q[6] - px) * (q[4] - py)) / area, b = ((q[6] - px) * (q[1] - py) - (q[0] - px) * (q[7] - py)) / area, c = 1 - a - b;
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
        const z = a * q[2] + b * q[5] + c * q[8], i = y * N + x;
        // two skins at the same place: the one that can be seen counts
        if (z < depth[i] - R * 0.004 || (z < depth[i] + R * 0.004 && back === 1 && who[i] === 2)) { depth[i] = Math.min(z, depth[i]); who[i] = back; }
      }
    }
    let a = 0, b = 0;
    for (const w of who) { if (w) a++; if (w === 2) b++; }
    all += a;
    bad += b;
    if (a && b / a > worst) { worst = b / a; side = d0; }
  }
  return { bad: all ? bad / all : 0, worst, side, tris: count };
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).filter((id, i) => (only ? only.includes(id) : i % n === k)), out = [];
for (const id of files) {
  const doc = await io.read(join(DIR, `${id}.glb`));
  const sets = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName() || mesh.getName(), m = node.getWorldMatrix(), det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    let s = sets.get(name);
    if (!s) sets.set(name, (s = { pos: [], both: [] }));
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial(), cls = mat?.getName().startsWith('lib_') ? mat.getName().slice(4).split('.')[0] : null, both = cls ? BOTH.has(cls) : !!mat?.getDoubleSided() || mat?.getAlphaMode() === 'BLEND';
      const a = p.getAttribute('POSITION'), idx = p.getIndices(), c = idx ? idx.getCount() : a.getCount(), e = [0, 0, 0];
      for (let i = 0; i < c; i += 3) {
        for (const j of det < 0 ? [0, 2, 1] : [0, 1, 2]) {
          a.getElement(idx ? idx.getScalar(i + j) : i + j, e);
          s.pos.push(m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12], m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13], m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14]);
        }
        s.both.push(both);
      }
    }
  }
  for (const [name, s] of sets) {
    if (!s.pos.length) continue;
    const r = check(s);
    if (r.bad > over || r.worst > 0.12 || only) out.push({ id, name, bad: +r.bad.toFixed(3), worst: +r.worst.toFixed(3), side: r.side, tris: r.tris });
  }
}
out.sort((a, b) => b.bad - a.bad);
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out));
else for (const o of out) console.log(o.bad, o.worst, JSON.stringify(o.side), o.name, o.tris);
console.log(`${files.length} models, ${new Set(out.map((o) => o.id)).size} with surfaces that look the wrong way`);
