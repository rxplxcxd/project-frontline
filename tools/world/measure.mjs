#!/usr/bin/env node
/**
 * Measures every library model for the furnisher (tools/world/furnish.ts):
 * size and collision boxes per variant (from the Blender stage), and support surfaces: flat,
 * level areas something can stand on (table tops, shelf boards) with the free height above them.
 *
 *   node tools/world/measure.mjs [--shard k/n]     writes content/assets/measure.json (or a part file)
 *   node tools/world/measure.mjs --merge n         joins the part files
 *   node tools/world/measure.mjs --only id,id      measures these alone and puts them among the others
 *
 * Coordinates are the game's: x is mirrored against the file, because Babylon's glTF loader turns
 * right-handed files into its left-handed space that way. Front is +z.
 *
 * Surfaces come from the shipped mesh: it is sampled into a voxel grid, a cell carries something
 * when an upward face lies in it and nothing above; equal heights are cut into rectangles.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { CACHE, ROOT } from '../asset-manager/lib/store.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const OUT = join(ROOT, 'content/assets/measure.json');
const part = (k) => join(CACHE, `measure.${k}.json`);
const line = (l) => `{\n${Object.entries(l).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`;
if (args.includes('--merge')) {
  const all = {};
  for (let k = 0; k < Number(opt('merge')); k++) (Object.assign(all, JSON.parse(readFileSync(part(k), 'utf8'))), rmSync(part(k)));
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(OUT, line(sorted));
  const v = Object.values(sorted).flat();
  console.log(`${Object.keys(sorted).length} models, ${v.length} variants, ${v.reduce((s, x) => s + (x.s?.length ?? 0), 0)} surfaces on ${v.filter((x) => x.s).length} variants`);
  process.exit(0);
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const r2 = (v) => Math.round(v * 100) / 100;

/** World-space triangles of a node (positions only). */
function triangles(node) {
  const mesh = node.getMesh(), M = node.getWorldMatrix(), out = [];
  const v = [0, 0, 0];
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'), ix = p.getIndices();
    const pts = new Float32Array(pos.getCount() * 3);
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      for (let a = 0; a < 3; a++) pts[i * 3 + a] = M[a] * v[0] + M[4 + a] * v[1] + M[8 + a] * v[2] + M[12 + a];
    }
    const n = ix ? ix.getCount() : pos.getCount();
    for (let i = 0; i < n; i += 3) for (let k = 0; k < 3; k++) { const j = (ix ? ix.getScalar(i + k) : i + k) * 3; out.push(pts[j], pts[j + 1], pts[j + 2]); }
  }
  return out;
}

function surfaces(t, dims) {
  if (Math.max(dims[0], dims[2]) < 0.35 || dims[1] < 0.25 || Math.max(...dims) > 8) return null;
  const cell = Math.min(0.06, Math.max(0.025, Math.max(dims[0], dims[2]) / 60)), ch = 0.03;
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = -1e9;
  for (let i = 0; i < t.length; i += 3) (x0 = Math.min(x0, t[i]), x1 = Math.max(x1, t[i]), z0 = Math.min(z0, t[i + 2]), z1 = Math.max(z1, t[i + 2]), y1 = Math.max(y1, t[i + 1]));
  const nx = Math.ceil((x1 - x0) / cell) || 1, nz = Math.ceil((z1 - z0) / cell) || 1, ny = Math.ceil(y1 / ch) + 2;
  const solid = new Uint8Array(nx * nz * ny), top = new Float32Array(nx * nz * ny).fill(-1);
  const step = cell * 0.5;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i], ay = t[i + 1], az = t[i + 2], ux = t[i + 3] - ax, uy = t[i + 4] - ay, uz = t[i + 5] - az, wx = t[i + 6] - ax, wy = t[i + 7] - ay, wz = t[i + 8] - az;
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx, cl = Math.hypot(cx, cy, cz);
    if (cl < 1e-9) continue;
    const up = Math.abs(cy / cl) > 0.97;
    const nu = Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / step)), nw = Math.max(1, Math.ceil(Math.hypot(wx, wy, wz) / step));
    for (let a = 0; a <= nu; a++)
      for (let b = 0; b <= nw; b++) {
        const p = a / nu, q = b / nw;
        if (p + q > 1.0001) continue;
        const x = ax + ux * p + wx * q, y = ay + uy * p + wy * q, z = az + uz * p + wz * q;
        const gx = Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / cell))), gz = Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / cell))), gy = Math.max(0, Math.floor(y / ch));
        const k = (gy * nz + gz) * nx + gx;
        solid[k] = 1;
        if (up) top[k] = Math.max(top[k], y);
      }
  }
  // cells that carry: an up face with at least 0.1 m free above it
  const need = Math.ceil(0.1 / ch), cap = Math.ceil(1.2 / ch), byLevel = new Map();
  for (let gz = 0; gz < nz; gz++)
    for (let gx = 0; gx < nx; gx++)
      for (let gy = Math.floor(0.2 / ch); gy < Math.min(ny, Math.ceil(1.95 / ch)); gy++) {
        const k = (gy * nz + gz) * nx + gx;
        if (top[k] < 0) continue;
        let c = 1;
        while (c < cap && gy + c < ny && !solid[((gy + c) * nz + gz) * nx + gx]) c++;
        if (gy + c >= ny) c = cap;
        if (c - 1 < need) continue;
        const h = top[k], key = Math.round(h / 0.02);
        const lv = byLevel.get(key) ?? byLevel.set(key, []).get(key);
        lv.push([gx, gz, h, (c - 1) * ch]);
      }
  // neighbouring height classes are one board
  const keys = [...byLevel.keys()].sort((a, b) => byLevel.get(b).length - byLevel.get(a).length), out = [];
  const done = new Set();
  for (const key of keys) {
    if (done.has(key)) continue;
    const cells = [key - 1, key, key + 1].filter((x) => !done.has(x) && byLevel.has(x)).flatMap((x) => (done.add(x), byLevel.get(x)));
    if (cells.length * cell * cell < 0.02) continue;
    const g = new Float32Array(nx * nz);
    let y = 0;
    for (const [gx, gz, h, c] of cells) ((g[gz * nx + gx] = c), (y = Math.max(y, h)));
    for (let n = 0; n < 4 && out.length < 14; n++) {
      // largest rectangle of carrying cells (histogram method)
      const hist = new Int32Array(nx);
      let best = null, ba = 0;
      for (let gz = 0; gz < nz; gz++) {
        const st = [];
        for (let gx = 0; gx <= nx; gx++) {
          const h = gx < nx ? (hist[gx] = g[gz * nx + gx] > 0 ? hist[gx] + 1 : 0) : 0;
          let s = gx;
          while (st.length && st[st.length - 1][1] >= h) {
            const [sx, sh] = st.pop();
            if (sh * (gx - sx) > ba && Math.min(sh, gx - sx) * cell >= 0.1) ((ba = sh * (gx - sx)), (best = [sx, gz - sh + 1, gx - 1, gz]));
            s = sx;
          }
          st.push([s, h]);
        }
      }
      if (!best || ba * cell * cell < 0.02) break;
      // a board behind doors carries nothing anyone can see: one side has to be open
      const gy0 = Math.min(ny - 1, Math.floor(y / ch) + 2);
      const open = (cellsOf, dx, dz) => {
        let free = 0, all = 0;
        for (const [sx, sz] of cellsOf)
          for (const dy of [0, 2, 4]) {
            if ((gy0 + dy) * ch > y + 0.1 + dy * ch && dy > 2) continue;
            all++;
            let gx = sx, gz = sz, hit = false;
            while (gx >= 0 && gz >= 0 && gx < nx && gz < nz && !hit) ((hit = !!solid[(Math.min(ny - 1, gy0 + dy) * nz + gz) * nx + gx]), (gx += dx), (gz += dz));
            if (!hit) free++;
          }
        return free / all;
      };
      const xs = Array.from({ length: best[2] - best[0] + 1 }, (_, i) => best[0] + i), zs = Array.from({ length: best[3] - best[1] + 1 }, (_, i) => best[1] + i);
      const mx = (best[0] + best[2]) >> 1, mz = (best[1] + best[3]) >> 1;
      const side = Math.max(open(xs.map((x) => [x, mz]), 0, 1), open(xs.map((x) => [x, mz]), 0, -1), open(zs.map((z) => [mx, z]), 1, 0), open(zs.map((z) => [mx, z]), -1, 0));
      let c = 9;
      for (let gz = best[1]; gz <= best[3]; gz++) for (let gx = best[0]; gx <= best[2]; gx++) ((c = Math.min(c, g[gz * nx + gx])), (g[gz * nx + gx] = 0));
      if (c < 1 && side < 0.6) continue;
      out.push([r2(x0 + best[0] * cell), r2(z0 + best[1] * cell), r2(x0 + (best[2] + 1) * cell), r2(z0 + (best[3] + 1) * cell), Math.round(y * 1000) / 1000, r2(c)]);
    }
  }
  return out.length ? out.sort((a, b) => a[4] - b[4]) : null;
}

const [k, n] = opt('shard', '0/1').split('/').map(Number);
const only = opt('only', null)?.split(',');
const ids = JSON.parse(readFileSync(join(ROOT, 'content/assets/plan.json'), 'utf8')).assets.map((a) => a.id).filter((id) => existsSync(join(ROOT, `apps/game-client/public/assets/lib/${id}.glb`))).filter((id) => !only || only.includes(id)).filter((_, i) => i % n === k);
const res = {};
for (const id of ids) {
  const st = JSON.parse(readFileSync(join(CACHE, 'stage', `${id}.json`), 'utf8'));
  const doc = await io.read(join(ROOT, `apps/game-client/public/assets/lib/${id}.glb`));
  const nodes = doc.getRoot().listNodes().filter((x) => x.getMesh() && !/_lod1$/.test(x.getName()));
  const vs = st.variants?.length ? st.variants : [{ name: id, dims: st.dims, colliders: st.colliders }];
  res[id] = vs.map((v, i) => {
    const mine = nodes.filter((x) => (st.variants?.length ? new RegExp(`_v${i}$`).test(x.getName()) : true));
    const s = mine.length ? surfaces(mine.flatMap(triangles), v.dims) : null;
    return { d: v.dims.map((x) => Math.round(x * 1000) / 1000), c: v.colliders.map(([ax, ay, az, bx, by, bz]) => [-bx, ay, az, -ax, by, bz].map((x) => r2(x) + 0)), ...(s ? { s: s.map(([ax, az, bx, bz, y, c]) => [r2(-bx) + 0, az, r2(-ax) + 0, bz, y, c]) } : {}) };
  });
}
const all = only ? Object.fromEntries(Object.entries({ ...JSON.parse(readFileSync(OUT, 'utf8')), ...res }).sort(([a], [b]) => (a < b ? -1 : 1))) : res;
writeFileSync(n > 1 ? part(k) : OUT, line(all));
console.log(`shard ${k}/${n}: ${ids.length} models`);
