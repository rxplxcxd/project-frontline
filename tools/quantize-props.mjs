/**
 * Packs normals and vertex colours of a generated GLB into bytes (positions stay as they are).
 *   node tools/quantize-props.mjs apps/game-client/public/assets/props/gear.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, weld } from '@gltf-transform/functions';
import { statSync } from 'node:fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const before = statSync(f).size;
  const doc = await io.read(f);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  await doc.transform(weld(), dedup());
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const n = p.getAttribute('NORMAL'), c = p.getAttribute('COLOR_0');
    if (n && n.getComponentSize() > 1) {
      const a = n.getArray(), out = new Int8Array(n.getCount() * 3);
      for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, a[i])) * 127);
      n.setArray(out).setNormalized(true);
    }
    if (c && c.getComponentSize() > 1) {
      const k = c.getElementSize(), e = [], out = new Uint8Array(c.getCount() * 4);
      for (let i = 0; i < c.getCount(); i++) {
        c.getElement(i, e);
        for (let j = 0; j < 4; j++) out[i * 4 + j] = j < k ? Math.round(e[j] * 255) : 255;
      }
      c.setType('VEC4').setArray(out).setNormalized(true);
    }
  }
  await io.write(f, doc);
  console.log(`${f}: ${Math.round(before / 1024)} -> ${Math.round(statSync(f).size / 1024)} KB`);
}
