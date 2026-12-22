// Merges the opaque textured (and plain-colour) materials of one mesh into a single material with
// one atlas: 18 materials on a rifle sight become one draw call and three textures. Primitives
// whose UVs tile (outside one unit square) and transparent ones keep their own material.
import sharp from 'sharp';

const lin2srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

function uvRange(p) {
  const uv = p.getAttribute('TEXCOORD_0');
  if (!uv) return null;
  const lo = uv.getMin([0, 0]), hi = uv.getMax([0, 0]);
  const off = [Math.floor(lo[0] + 0.01), Math.floor(lo[1] + 0.01)];
  return hi[0] - off[0] <= 1.02 && hi[1] - off[1] <= 1.02 ? off : null;
}

/** One channel image of a material, sized to the cell with factors applied. */
async function cell(tex, size, factor, fallback) {
  const px = size * size;
  let raw;
  if (tex) {
    raw = await sharp(tex.getImage()).resize(size, size, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
    if (factor && factor.some((f) => Math.abs(f - 1) > 0.01)) for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) raw[i * 3 + c] = Math.min(255, raw[i * 3 + c] * factor[c]);
  } else {
    raw = Buffer.alloc(px * 3);
    for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) raw[i * 3 + c] = fallback[c];
  }
  return raw;
}

export async function atlasMaterials(doc, mesh, size) {
  const prims = mesh.listPrimitives().filter((p) => {
    const m = p.getMaterial();
    return m && m.getAlphaMode() === 'OPAQUE' && !m.getEmissiveTexture() && Math.max(...m.getEmissiveFactor()) < 0.01 && (!m.getBaseColorTexture() || uvRange(p));
  });
  const mats = [...new Set(prims.map((p) => p.getMaterial()))];
  if (mats.length < 3) return 0;
  const g = Math.ceil(Math.sqrt(mats.length)), cs = Math.floor(size / g), pad = Math.max(2, Math.round(cs * 0.02)), inner = cs - pad * 2;
  const layers = { base: [], normal: [], orm: [] };
  let anyNormal = false;
  for (const [i, m] of mats.entries()) {
    const left = (i % g) * cs, top = Math.floor(i / g) * cs;
    const bf = m.getBaseColorFactor(), r = m.getRoughnessFactor(), me = m.getMetallicFactor();
    const base = await cell(m.getBaseColorTexture(), inner, bf.slice(0, 3).map((v) => (v >= 0.999 ? 1 : lin2srgb(v) / 255)), bf.slice(0, 3).map(lin2srgb));
    const orm = await cell(m.getMetallicRoughnessTexture(), inner, [1, r, me], [255, Math.round(r * 255), Math.round(me * 255)]);
    // occlusion only counts when the source shares it with the ORM image or has its own
    const occ = m.getOcclusionTexture();
    if (occ !== m.getMetallicRoughnessTexture()) {
      const o = occ ? await cell(occ, inner, null, [255, 255, 255]) : null;
      for (let k = 0; k < inner * inner; k++) orm[k * 3] = o ? o[k * 3] : 255;
    }
    const normal = await cell(m.getNormalTexture(), inner, null, [128, 128, 255]);
    anyNormal ||= !!m.getNormalTexture();
    for (const [k, raw] of [['base', base], ['normal', normal], ['orm', orm]]) {
      const input = await sharp(raw, { raw: { width: inner, height: inner, channels: 3 } }).extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' }).png().toBuffer();
      layers[k].push({ input, left, top });
    }
  }
  const make = async (k, bg) => doc.createTexture(`atlas_${k}`).setMimeType('image/png').setImage(await sharp({ create: { width: g * cs, height: g * cs, channels: 3, background: bg } }).composite(layers[k]).png().toBuffer());
  const mat = doc.createMaterial(mats[0].getName()).setRoughnessFactor(1).setMetallicFactor(1).setDoubleSided(mats.some((m) => m.getDoubleSided()));
  mat.setBaseColorTexture(await make('base', { r: 90, g: 90, b: 90 }));
  const orm = await make('orm', { r: 255, g: 160, b: 0 });
  mat.setMetallicRoughnessTexture(orm).setOcclusionTexture(orm);
  if (anyNormal) mat.setNormalTexture(await make('normal', { r: 128, g: 128, b: 255 }));
  for (const p of prims) {
    const i = mats.indexOf(p.getMaterial());
    const ox = ((i % g) * cs + pad) / (g * cs), oy = (Math.floor(i / g) * cs + pad) / (g * cs), sc = inner / (g * cs);
    const n = p.getAttribute('POSITION').getCount();
    const src = p.getAttribute('TEXCOORD_0'), off = src ? uvRange(p) ?? [0, 0] : [0, 0];
    const out = new Float32Array(n * 2), e = [0, 0];
    for (let k = 0; k < n; k++) {
      if (src && p.getMaterial().getBaseColorTexture()) src.getElement(k, e);
      else e[0] = e[1] = 0.5;
      const cl = (v) => Math.min(1, Math.max(0, v));
      out[k * 2] = ox + cl(e[0] - (src ? off[0] : 0)) * sc;
      out[k * 2 + 1] = oy + cl(e[1] - (src ? off[1] : 0)) * sc;
    }
    p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(out).setBuffer(doc.getRoot().listBuffers()[0]));
    p.setMaterial(mat);
  }
  for (const m of mats) if (!m.listParents().some((x) => x.propertyType === 'Primitive')) m.dispose();
  return mats.length;
}
