#!/usr/bin/env node
/**
 * Makes our own models smaller to download: welds, quantises and packs them with meshopt (the
 * library's models go through tools/asset-manager/optimize.mjs instead). Packing twice is harmless.
 *
 *   node tools/pack-glb.mjs                      props, gear
 *   node tools/pack-glb.mjs <file.glb> …
 *   node tools/pack-glb.mjs --textures <file.glb> …             also for models with baked pictures (blender/lib/smart.py): WebP, dirt in corners as occlusion
 *   node tools/pack-glb.mjs --unpack <file.glb> <plain.glb>     for Blender, which cannot read packed models
 */
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, dequantize, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT = ['props', 'props_ext', 'gear'].map((n) => join(ROOT, `apps/game-client/public/assets/props/${n}.glb`));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
if (process.argv[2] === '--unpack') {
  const doc = await io.read(process.argv[3]);
  await doc.transform(dequantize());
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/.test(e.extensionName)) e.dispose();
  await io.write(process.argv[4], doc);
  process.exit();
}
const textures = process.argv[2] === '--textures', files = process.argv.slice(textures ? 3 : 2);
/** Baked pictures: the red of the metal/roughness picture is how open a place is. Blender does not say so in the file. */
async function pictures(doc) {
  const sharp = (await import('sharp')).default;
  for (const m of doc.getRoot().listMaterials()) if (m.getMetallicRoughnessTexture()) m.setOcclusionTexture(m.getMetallicRoughnessTexture());
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^normalTexture$/, quality: 90, effort: 6 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!normalTexture).*$/, quality: 84, effort: 6 }),
  );
}
for (const file of files.length ? files : DEFAULT) {
  const doc = await io.read(file), before = statSync(file).size;
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    console.log(`${file}: already packed (${(before / 1024) | 0} KB)`);
    continue;
  }
  if (textures) await pictures(doc);
  await doc.transform(dedup(), weld(), prune({ keepAttributes: false, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  await io.write(file, doc);
  console.log(`${file}: ${(before / 1024) | 0} -> ${(statSync(file).size / 1024) | 0} KB`);
}
