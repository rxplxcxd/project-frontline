#!/usr/bin/env node
/**
 * Optimisation stage of the asset library: .asset-cache/stage/<id>.glb (written by
 * blender/importers/lib_process.py) -> apps/game-client/public/assets/lib/<id>.glb
 *
 *   node tools/asset-manager/optimize.mjs [--shard 0/3] [--only id,id] [--force]
 *
 * Triangle and texture budgets follow the object's real size, because that decides how large it
 * can get on screen. Every model above 700 triangles also gets a second, much lighter mesh
 * (<id>_lod1) in the same file. Textures become WebP; geometry is quantised and packed with
 * meshopt. A report line per asset goes to .asset-cache/stage/<id>.opt.json.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, getSceneVertexCount, joinPrimitives, meshopt, prune, simplifyPrimitive, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { atlasMaterials } from './lib/atlas.mjs';
import { CACHE, ROOT } from './lib/store.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] ?? true : d);
const [k, n] = String(opt('shard', '0/1')).split('/').map(Number);
const only = opt('only') ? new Set(String(opt('only')).split(',')) : null;
const force = args.includes('--force');
const STAGE = join(CACHE, 'stage');
const OUT = join(ROOT, 'apps/game-client/public/assets/lib');
mkdirSync(OUT, { recursive: true });
sharp.concurrency(1);
sharp.cache(false);

const plan = JSON.parse(readFileSync(join(ROOT, 'content/assets/plan.json'), 'utf8')).assets;
const ovp = join(ROOT, 'content/assets/overrides.json');
const overrides = existsSync(ovp) ? JSON.parse(readFileSync(ovp, 'utf8')) : {};

/** Triangle and texture budget from the longest side in metres. */
function budget(a, dim) {
  const plant = /^Nature\/(Plants|Trees|Ground)/.test(a.group);
  const weapon = /^(weapon|weapons|optic|muzzle)$/.test(a.group);
  let tris = dim < 0.35 ? 1100 : dim < 1 ? 2000 : dim < 2.5 ? 3200 : dim < 7 ? 7000 : 12000;
  let tex = dim < 0.35 ? 256 : dim < 2.5 ? 512 : dim < 7 ? 512 : 1024;
  if (weapon) [tris, tex] = dim < 0.35 ? [1800, 256] : [4500, 512];
  if (plant) tris = Math.max(tris, 6500);
  return { tris, tex };
}
const triCount = (prims) => prims.reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

function simplifyTo(doc, prims, target, error) {
  const now = triCount(prims);
  if (now <= target * 1.05) return now;
  for (const p of prims) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: target / now, error, lockBorder: false });
  return triCount(prims);
}

let done = 0, bad = 0, bytes = 0;
const t0 = Date.now();
for (const [i, a] of plan.entries()) {
  if (i % n !== k || (only && !only.has(a.id))) continue;
  const src = join(STAGE, `${a.id}.glb`), jp = join(STAGE, `${a.id}.json`), op = join(STAGE, `${a.id}.opt.json`), dst = join(OUT, `${a.id}.glb`);
  if (!existsSync(src) || !existsSync(jp) || overrides[a.id]?.reject) continue;
  if (!force && existsSync(op) && existsSync(dst) && statSync(op).mtimeMs > statSync(src).mtimeMs) continue;
  const rep = JSON.parse(readFileSync(jp, 'utf8'));
  if (rep.error) continue;
  try {
    const doc = await io.read(src);
    doc.setLogger(new Logger(Logger.Verbosity.ERROR));
    const root = doc.getRoot();
    const dim = Math.max(...rep.dims);
    const B = { ...budget(a, dim), ...(overrides[a.id]?.budget ?? {}) };
    await doc.transform(dedup());
    const mesh = root.listMeshes()[0];
    const texBefore = root.listTextures().map((t) => t.getSize());
    const merged = rep.flat ? 0 : await atlasMaterials(doc, mesh, dim < 0.35 ? 512 : 1024);
    if (merged) B.tex = Math.max(B.tex, dim < 0.35 ? 512 : 1024);
    await doc.transform(weld());
    // one primitive per material
    const byMat = new Map();
    for (const p of mesh.listPrimitives()) (byMat.get(p.getMaterial()) ?? byMat.set(p.getMaterial(), []).get(p.getMaterial())).push(p);
    for (const list of byMat.values()) {
      if (list.length < 2) continue;
      try {
        const j = joinPrimitives(list);
        for (const p of list) (mesh.removePrimitive(p), p.dispose());
        mesh.addPrimitive(j);
      } catch { /* different attributes: stays separate */ }
    }
    for (const m of root.listMaterials()) {
      // cut-out leaves instead of sorted transparency; glass keeps blending
      if (m.getAlphaMode() === 'BLEND' && m.getBaseColorTexture() && /^Nature|^Food|fabric|leaf|leaves|hair|grass/i.test(a.group + m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.4);
      m.setEmissiveFactor(m.getEmissiveFactor().map((v) => Math.min(1, v)));
    }
    const prims = mesh.listPrimitives();
    const before = Math.round(triCount(prims));
    // flat models are precise boxes: keep the error small there; scans can lose more
    let lod0 = simplifyTo(doc, prims, B.tris, rep.flat ? 0.004 : 0.01);
    if (lod0 > B.tris * 1.6) lod0 = simplifyTo(doc, prims, B.tris * 1.3, 0.03);
    let lod1 = 0;
    if (lod0 > 700) {
      const node = root.listNodes().find((nd) => nd.getMesh() === mesh);
      const m2 = doc.createMesh(`${a.id}_lod1`);
      for (const p of prims) {
        const q = p.clone();
        for (const s of q.listSemantics()) q.setAttribute(s, q.getAttribute(s).clone());
        if (q.getIndices()) q.setIndices(q.getIndices().clone());
        m2.addPrimitive(q);
      }
      lod1 = simplifyTo(doc, m2.listPrimitives(), Math.max(160, lod0 * 0.22), 0.06);
      if (lod1 < lod0 * 0.7) root.listScenes()[0].addChild(doc.createNode(`${a.id}_lod1`).setMesh(m2).setTranslation(node?.getTranslation() ?? [0, 0, 0]));
      else { m2.dispose(); lod1 = 0; }
    }
    root.listNodes().find((nd) => nd.getMesh() === mesh)?.setName(a.id);
    mesh.setName(a.id);
    if (root.listTextures().length) {
      // several textured materials share the texel budget of one
      const sets = root.listMaterials().filter((m) => m.getBaseColorTexture()).length;
      if (sets > 2) B.tex = Math.max(128, 2 ** Math.round(Math.log2((B.tex * 1.3) / Math.sqrt(sets))));
      await doc.transform(
        textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [B.tex, B.tex], quality: 80, slots: /^(?!normal).*/, effort: 5 }),
        textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [B.tex, B.tex], quality: 86, slots: /^normal/, effort: 5 }),
      );
    }
    await doc.transform(prune({ keepAttributes: true, keepSolidTextures: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: dim > 12 ? 16 : 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }));
    root.getAsset().generator = 'Project Frontline asset library';
    const glb = await io.writeBinary(doc);
    writeFileSync(dst, glb);
    const o = { id: a.id, bytes: glb.length, trianglesStage: before, triangles: Math.round(lod0), trianglesLod1: Math.round(lod1), vertices: getSceneVertexCount(root.listScenes()[0], 'upload'), materials: root.listMaterials().map((m) => m.getName()), textures: root.listTextures().map((t) => t.getSize()), texturesBefore: texBefore, atlasOf: merged, primitives: prims.length };
    writeFileSync(op, JSON.stringify(o));
    bytes += glb.length;
    done++;
  } catch (e) {
    bad++;
    console.log(`FAIL ${a.id}: ${String(e.message ?? e).slice(0, 200)}`);
  }
}
console.log(`optimize ${k}/${n}: ${done} done, ${bad} failed, ${(bytes / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
