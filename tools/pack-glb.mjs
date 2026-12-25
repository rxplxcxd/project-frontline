#!/usr/bin/env node
/**
 * Makes our own models smaller to download: welds, quantises and packs them with meshopt (the
 * library's models go through tools/asset-manager/optimize.mjs instead). Packing twice is harmless.
 *
 *   node tools/pack-glb.mjs                      props, gear
 *   node tools/pack-glb.mjs <file.glb> …
 *   node tools/pack-glb.mjs --textures <file.glb> …             also for models with baked pictures (blender/lib/smart.py): WebP, dirt in corners as occlusion
 *   node tools/pack-glb.mjs --weapon <file.glb> …               the same for what is held in hands: the model keeps pictures of 512, those of 1024 and 2048 go beside it into fine/ (engine/finePictures.ts)
 *   node tools/pack-glb.mjs --unpack <file.glb> <plain.glb>     for Blender, which cannot read packed models
 */
import { mkdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, dequantize, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { splitRounds } from './lib/rounds.mjs';

/**
 * White paper, cloth and plastic held under one's nose come out brighter than the sky behind them and lose what is drawn on them: what is lighter than
 * `FROM` is brought closer together, up to `TO`. Metal and paint are darker than that anyway.
 */
const FROM = 165, TO = 206;
async function calm(doc) {
  const sharp = (await import('sharp')).default, done = new Set();
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getBaseColorTexture();
    if (!t || done.has(t)) continue;
    done.add(t);
    const { data, info } = await sharp(t.getImage()).raw().toBuffer({ resolveWithObject: true });
    let n = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      if (l <= FROM) continue;
      const k = (FROM + ((l - FROM) * (TO - FROM)) / (255 - FROM)) / l;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * k);
      n++;
    }
    if (!n) continue;
    t.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType('image/png');
    console.log(`  whites calmed on ${((n * info.channels * 100) / data.length).toFixed(1)} % of ${t.getName() || m.getName()}`);
  }
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT = ['props', 'props_ext'].map((n) => join(ROOT, `apps/game-client/public/assets/props/${n}.glb`));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
if (process.argv[2] === '--unpack') {
  const doc = await io.read(process.argv[3]);
  await doc.transform(dequantize());
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/.test(e.extensionName)) e.dispose();
  await io.write(process.argv[4], doc);
  process.exit();
}
const weapon = process.argv[2] === '--weapon', textures = weapon || process.argv[2] === '--textures', files = process.argv.slice(textures ? 3 : 2);
/** Side of the pictures everybody gets with a weapon, and of those one of them gets when it is taken up. */
const SIDE = 512, FINER = [1024, 2048];
/** Writes the finer pictures of a model, each under the name of what it is for. */
async function fine(doc, file) {
  const sharp = (await import('sharp')).default, id = basename(file, '.glb').replace(/^[wa]_/, ''), done = new Set();
  for (const m of doc.getRoot().listMaterials())
    for (const [role, t, quality] of [['colour', m.getBaseColorTexture(), 86], ['normal', m.getNormalTexture(), 88], ['orm', m.getMetallicRoughnessTexture(), 80]]) {
      if (!t || done.has(role)) continue;
      done.add(role);
      for (const side of FINER) {
        if (Math.max(...t.getSize()) < side) continue;
        const dir = join(dirname(file), 'fine', String(side)), out = join(dir, `${id}_${role}.webp`);
        mkdirSync(dir, { recursive: true });
        await sharp(t.getImage()).removeAlpha().resize(side, side, { kernel: 'lanczos3' }).webp({ quality, effort: 6 }).toFile(out);
        console.log(`  ${out}: ${(statSync(out).size / 1024) | 0} KB`);
      }
    }
}
/**
 * What turns about a place of its own (blender/lib/thing.py names it `<thing>__<part>`) keeps that place: packing moves the origin of
 * whatever node a mesh hangs on, so it gets one below.
 */
function pivots(doc) {
  for (const n of doc.getRoot().listNodes()) {
    const mesh = n.getMesh();
    if (mesh && n.getName().includes('__')) n.setMesh(null).addChild(doc.createNode(`${n.getName()}_mesh`).setMesh(mesh));
  }
}
/** Baked pictures: the red of the metal/roughness picture is how open a place is. Blender does not say so in the file. */
async function pictures(doc) {
  const sharp = (await import('sharp')).default;
  for (const m of doc.getRoot().listMaterials()) if (m.getMetallicRoughnessTexture()) m.setOcclusionTexture(m.getMetallicRoughnessTexture());
  const resize = weapon ? { resize: [SIDE, SIDE] } : {};
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^normalTexture$/, quality: 90, effort: 6, ...resize }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!normalTexture).*$/, quality: 84, effort: 6, ...resize }),
  );
}
for (const file of files.length ? files : DEFAULT) {
  const doc = await io.read(file), before = statSync(file).size;
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    console.log(`${file}: already packed (${(before / 1024) | 0} KB)`);
    continue;
  }
  if (weapon) console.log(`${file}: ${splitRounds(doc) || 'nothing taken out'}`);
  if (weapon) pivots(doc);
  if (weapon) await calm(doc);
  if (weapon) await fine(doc, file);
  if (textures) await pictures(doc);
  // two materials with the same pictures may still mean different things: what is painted and what is not
  await doc.transform(dedup({ keepUniqueNames: true }), weld(), prune({ keepAttributes: false, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  await io.write(file, doc);
  console.log(`${file}: ${(before / 1024) | 0} -> ${(statSync(file).size / 1024) | 0} KB`);
}
