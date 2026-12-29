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
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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

/** Road cars: a tyre with its tread has more triangles than the body, so a budget for the whole takes the wheels apart. Every part loses only what is smaller than `metres`. */
const ROAD_CAR = /^td_(?:\w+_(?:saloon|coupe|hatchback|crossover|mpv|suv|sports_car)|city_car|estate_car|hot_hatch)$/;
function simplifyFine(prims, metres) {
  for (const p of prims) {
    const pos = new Float32Array(p.getAttribute('POSITION').getArray()), nor = new Float32Array(p.getAttribute('NORMAL').getArray()), idx = new Uint32Array(p.getIndices().getArray());
    const [q] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.02, 0.02, 0.02], null, 0, metres, ['Permissive', 'Prune', 'ErrorAbsolute']);
    p.setIndices(p.getIndices().clone().setArray(q));
  }
  return triCount(prims);
}

/** One primitive per material. */
function joinByMaterial(mesh) {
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
}

/**
 * Opacity: joins separate alpha maps (Poly Haven) with the colour texture and gives every
 * see-through material the cheapest mode that looks right. Blending needs sorting and writes no
 * depth, so whole bodies that are only nominally transparent turn opaque or cut-out.
 */
async function opacity(doc, a, dir) {
  const root = doc.getRoot();
  const texDir = dir && join(dir, 'textures');
  const maps = texDir && existsSync(texDir) ? readdirSync(texDir).filter((f) => /_(alpha|opacity)_1k\.(png|jpg)$/i.test(f)) : [];
  const joined = new Map();
  for (const m of root.listMaterials()) {
    if (m.getName().startsWith('lib_')) continue;
    const clear = m.getExtension('KHR_materials_transmission')?.getTransmissionTexture();
    const t = m.getBaseColorTexture();
    if (!t) continue;
    const stem = (t.getName() || t.getURI()).split('/').pop().replace(/_diff.*$/i, '');
    const map = maps.find((f) => f.replace(/_(alpha|opacity)_1k\..*$/i, '') === stem);
    if (m.getAlphaMode() === 'OPAQUE' && !clear && !map) continue; // some sources call cut-out leaves opaque, so the map decides
    const img = Buffer.from(t.getImage());
    let alpha = null;
    if (map) {
      if (!joined.has(t)) {
        const { width, height } = await sharp(img).metadata();
        const grey = await sharp(join(texDir, map)).greyscale().extractChannel(0).resize(width, height, { fit: 'fill' }).raw({ depth: 'uchar' }).toBuffer(); // the maps are 16 bit
        // two steps: sharp would drop the joined channel if both ran in one pipeline
        const rgb = await sharp(img).removeAlpha().raw({ depth: 'uchar' }).toBuffer();
        const png = await sharp(rgb, { raw: { width, height, channels: 3 } }).joinChannel(grey, { raw: { width, height, channels: 1 } }).png({ compressionLevel: 3 }).toBuffer();
        joined.set(t, doc.createTexture(`${stem}_cut`).setImage(png).setMimeType('image/png'));
      }
      m.setBaseColorTexture(joined.get(t));
      alpha = await alphaUsed(root, m, joined.get(t));
    } else {
      const meta = await sharp(img).metadata();
      if (meta.hasAlpha) alpha = await alphaUsed(root, m, t);
    }
    const f = m.getBaseColorFactor()[3];
    const plant = /^Nature|^Food/i.test(a.group);
    if (!alpha) {
      if (f > 0.95) m.setAlphaMode('OPAQUE');
      continue;
    }
    if (clear) { if (alpha.mean < 0.97) m.setAlphaMode('BLEND'); continue; }
    const cut = alpha.low + alpha.high > 0.9; // almost only fully clear and fully solid texels
    if (alpha.high > 0.985 && alpha.low < 0.005) m.setAlphaMode('OPAQUE');
    else if (plant || (cut && f > 0.95)) m.setAlphaMode('MASK').setAlphaCutoff(0.4);
    else if (alpha.high > 0.75) m.setAlphaMode('MASK').setAlphaCutoff(0.5);
    else m.setAlphaMode('BLEND');
  }
}

/** Opacity of the texels a material really uses, weighted by surface area. */
async function alphaUsed(root, m, t) {
  const { data, info } = await sharp(Buffer.from(t.getImage())).ensureAlpha().extractChannel(3).raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  let sum = 0, low = 0, high = 0, w = 0;
  const [p0, p1, p2] = [[], [], []], [u0, u1, u2] = [[], [], []];
  for (const p of root.listMeshes().flatMap((x) => x.listPrimitives()).filter((p) => p.getMaterial() === m)) {
    const I = p.getIndices(), P = p.getAttribute('POSITION'), U = p.getAttribute(`TEXCOORD_${m.getBaseColorTextureInfo()?.getTexCoord() ?? 0}`);
    if (!U) continue;
    const n = (I?.getCount() ?? P.getCount()) / 3, step = Math.max(1, Math.floor(n / 4000));
    for (let i = 0; i < n; i += step) {
      const [a, b, c] = [0, 1, 2].map((j) => (I ? I.getScalar(i * 3 + j) : i * 3 + j));
      P.getElement(a, p0); P.getElement(b, p1); P.getElement(c, p2);
      U.getElement(a, u0); U.getElement(b, u1); U.getElement(c, u2);
      const e = [0, 1, 2].map((x) => p1[x] - p0[x]), g = [0, 1, 2].map((x) => p2[x] - p0[x]);
      const area = Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) / 7;
      for (const [r, s] of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.45, 0.45], [0.1, 0.45], [0.45, 0.1]]) {
        const u = u0[0] * (1 - r - s) + u1[0] * r + u2[0] * s, v = u0[1] * (1 - r - s) + u1[1] * r + u2[1] * s;
        const x = Math.min(info.width - 1, Math.floor((u - Math.floor(u)) * info.width)), y = Math.min(info.height - 1, Math.floor((v - Math.floor(v)) * info.height));
        const al = data[y * info.width + x] / 255;
        sum += al * area;
        w += area;
        if (al < 0.1) low += area;
        if (al > 0.9) high += area;
      }
    }
  }
  return w ? { mean: sum / w, low: low / w, high: high / w } : null;
}

/** Real refraction is too expensive for props: clear glass becomes a thin blended surface. */
function glassFromTransmission(root) {
  for (const m of root.listMaterials()) {
    const t = m.getExtension('KHR_materials_transmission');
    if (!t) continue;
    // a transmission texture means "partly glass": without a mask that part stays opaque
    if (t.getTransmissionFactor() > 0.3 && !t.getTransmissionTexture()) {
      const c = m.getBaseColorFactor();
      m.setAlphaMode('BLEND').setBaseColorFactor([c[0], c[1], c[2], Math.max(0.16, 1 - t.getTransmissionFactor() * 0.8)]).setRoughnessFactor(Math.min(0.15, m.getRoughnessFactor())).setMetallicFactor(0);
    }
    for (const e of ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior']) m.setExtension(e, null);
  }
}

/** Covers lettering of real forces: rectangles (as shares of the skin) in their own median colour. */
async function paintOver(root, list) {
  for (const [suffix, [u0, v0, u1, v1]] of list) {
    const t = root.listMaterials().find((m) => m.getName().endsWith(suffix))?.getBaseColorTexture();
    if (!t) throw new Error(`paint: no skin on ${suffix}`);
    const { data, info } = await sharp(t.getImage()).raw().toBuffer({ resolveWithObject: true });
    const { width: W, height: H, channels: C } = info;
    const x0 = Math.round(u0 * W), x1 = Math.round(u1 * W), y0 = Math.round(v0 * H), y1 = Math.round(v1 * H);
    const mid = Array.from({ length: C }, (_, c) => {
      const v = [];
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) v.push(data[(y * W + x) * C + c]);
      return v.sort((p, q) => p - q)[v.length >> 1];
    });
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < C; c++) data[(y * W + x) * C + c] = mid[c];
    t.setImage(await sharp(data, { raw: { width: W, height: H, channels: C } }).png().toBuffer()).setMimeType('image/png');
  }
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
    // names matter: lib_paint and lib_glass are equal in every other property
    await doc.transform(dedup({ keepUniqueNames: true }));
    await paintOver(root, overrides[a.id]?.paint ?? []);
    const meshes = root.listMeshes();
    const single = meshes.length === 1;
    const texBefore = root.listTextures().map((t) => t.getSize());
    // a source can mark a solid body as glass by mistake
    for (const m of root.listMaterials()) if (overrides[a.id]?.opaque?.some((x) => m.getName().endsWith(x))) m.setAlphaMode('OPAQUE').setExtension('KHR_materials_transmission', null);
    await opacity(doc, a, join(CACHE, 'lib', a.source, a.sourceId));
    glassFromTransmission(root);
    const merged = rep.flat || !single ? 0 : await atlasMaterials(doc, meshes[0], dim < 0.35 ? 512 : 1024);
    if (merged) B.tex = Math.max(B.tex, dim < 0.35 ? 512 : 1024);
    await doc.transform(weld());
    for (const m of root.listMaterials()) {
      m.setEmissiveFactor(m.getEmissiveFactor().map((v) => Math.min(1, v)));
    }
    let before = 0, lod0 = 0, lod1 = 0, primCount = 0;
    for (const mesh of meshes) {
      const v = rep.variants?.find((x) => x.name === mesh.getName());
      const name = v?.name ?? a.id;
      const limit = overrides[a.id]?.budget?.tris ?? (v ? budget(a, Math.max(...v.dims)).tris : B.tris);
      joinByMaterial(mesh);
      const prims = mesh.listPrimitives();
      primCount += prims.length;
      before += triCount(prims);
      // flat models are precise boxes: keep the error small there; scans can lose more
      const car = ROAD_CAR.test(a.id);
      let t0 = car ? simplifyFine(prims, 0.006) : simplifyTo(doc, prims, limit, rep.flat ? 0.004 : 0.01);
      if (!car && t0 > limit * 1.6) t0 = simplifyTo(doc, prims, limit * 1.3, 0.03);
      lod0 += t0;
      const node = root.listNodes().find((nd) => nd.getMesh() === mesh);
      if (t0 > 700) {
        const m2 = doc.createMesh(`${name}_lod1`);
        for (const p of prims) {
          const q = p.clone();
          for (const s of q.listSemantics()) q.setAttribute(s, q.getAttribute(s).clone());
          if (q.getIndices()) q.setIndices(q.getIndices().clone());
          m2.addPrimitive(q);
        }
        const t1 = car ? simplifyFine(m2.listPrimitives(), 0.016) : simplifyTo(doc, m2.listPrimitives(), Math.max(160, t0 * 0.22), 0.06);
        if (t1 < t0 * 0.7) {
          root.listScenes()[0].addChild(doc.createNode(`${name}_lod1`).setMesh(m2).setTranslation(node?.getTranslation() ?? [0, 0, 0]));
          lod1 += t1;
        } else m2.dispose();
      }
      node?.setName(name);
      mesh.setName(name);
    }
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
    const o = { id: a.id, bytes: glb.length, trianglesStage: Math.round(before), triangles: Math.round(lod0), trianglesLod1: Math.round(lod1), vertices: getSceneVertexCount(root.listScenes()[0], 'upload'), materials: root.listMaterials().map((m) => m.getName()), textures: root.listTextures().map((t) => t.getSize()), texturesBefore: texBefore, atlasOf: merged, variants: meshes.length, primitives: primCount };
    writeFileSync(op, JSON.stringify(o));
    bytes += glb.length;
    done++;
  } catch (e) {
    bad++;
    console.log(`FAIL ${a.id}: ${String(e.message ?? e).slice(0, 200)}`);
  }
}
console.log(`optimize ${k}/${n}: ${done} done, ${bad} failed, ${(bytes / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
