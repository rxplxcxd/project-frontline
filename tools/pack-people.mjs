#!/usr/bin/env node
/**
 * Makes the people of blender/people ready for the game: one model per look with pictures of 512 pixels inside, a second
 * version of the body with few triangles over the same corners for whoever stands far away, and the pictures of 1,024 and
 * 2,048 beside it in fine/ (engine/people.ts).
 *
 *   node tools/pack-people.mjs <folder with what build.py made> [look …]        e.g. pmpd_0
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder as Encoder, MeshoptSimplifier as Simplifier } from 'meshoptimizer';
import sharp from 'sharp';

const OUT = fileURLToPath(new URL('../apps/game-client/public/assets/people/', import.meta.url));
const NOTICE = 'Figure from the Microsoft-Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence (LICENSE.txt beside this file); clothing colours, badges, head gear and skeleton changed for PROJECT: FRONTLINE';
/** Triangles of a body that is no taller than a thumb on the screen: this share of all it has, but not fewer than that. */
const FAR = 0.3, LEAST = 2600;
const SIDE = 512, FINER = [1024, 2048];
const QUALITY = { colour: 84, normal: 88, orm: 80 };

await Promise.all([Encoder.ready, Simplifier.ready]);
const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error('which folder?');
const looks = only.length ? only : readdirSync(folder).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).sort();

/** The plain files of blender/people/build.py. */
function read(path) {
  const b = readFileSync(path), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const KIND = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const array = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = KIND[a.componentType], len = a.count * SIZE[a.type];
    const at = bin.byteOffset + (v.byteOffset ?? 0);
    return new T(bin.buffer.slice(at, at + len * T.BYTES_PER_ELEMENT));
  };
  return { json, array };
}

/** Triangles in an order the graphics card likes; `remap`: where each corner has gone (the list ends with the last corner in use). */
function ordered(index) {
  const [remap, unique] = Encoder.reorderMesh(index, true, false), moved = [];
  remap.forEach((to, i) => to !== 0xffffffff && moved.push([i, to]));
  return { index, moved, unique };
}

async function picture(file, role, side) {
  const im = sharp(file), { channels, width, height } = await im.metadata(), quality = QUALITY[role];
  const small = (i) => i.resize(side, side, { kernel: 'lanczos3' });
  if (channels < 4) return small(im).webp({ quality, effort: 6 }).toBuffer();
  // hair and glass: what is see-through keeps its colour, or its edges would turn dark at a distance. Two steps: in one, sharp takes
  // the see-through away only after making the picture smaller, and has multiplied the colour with it by then
  const whole = await sharp(file).removeAlpha().raw().toBuffer();
  const rgb = await small(sharp(whole, { raw: { width, height, channels: 3 } })).raw().toBuffer(), a = await small(sharp(file).extractChannel(3)).raw().toBuffer();
  return sharp(rgb, { raw: { width: side, height: side, channels: 3 } }).joinChannel(a, { raw: { width: side, height: side, channels: 1 } }).webp({ quality, alphaQuality: 90, exact: true, effort: 6 }).toBuffer();
}

async function pack(id) {
  const { json, array } = read(join(folder, `${id}.glb`)), prims = json.meshes.map((m) => ({ name: m.name, ...m.primitives[0] })), at = prims[0].attributes;
  const pos = array(at.POSITION), nor = array(at.NORMAL), uv = array(at.TEXCOORD_0), joints = array(at.JOINTS_0), weights = array(at.WEIGHTS_0), n = pos.length / 3;
  const lists = prims.map((p) => ({ name: p.name, index: Uint32Array.from(array(p.indices)) }));

  // the far one: corners of the near one, fewer triangles; at that size nobody sees where a picture is cut
  const body = lists.find((l) => l.name === 'body').index, look = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) look.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
  const [far, error] = Simplifier.simplifyWithAttributes(body, pos, 3, look, 5, [0.35, 0.35, 0.35, 1.2, 1.2], null, Math.floor(Math.max(LEAST, (body.length / 3) * FAR)) * 3, 0.05, ['Prune', 'Permissive']);

  // one after the other: corners in the order the near lists use them
  const to = new Uint32Array(n).fill(0xffffffff);
  let count = 0;
  for (const l of lists) {
    const o = ordered(Uint32Array.from(l.index));
    for (const [i, k] of o.moved) to[i] = count + k;
    l.index = o.index.map((v) => v + count);
    count += o.unique;
  }
  const f = ordered(Uint32Array.from(far)), back = new Uint32Array(f.unique);
  for (const [i, k] of f.moved) back[k] = i;
  lists.push({ name: 'far', index: f.index.map((v) => to[back[v]]) });

  const P = new Float32Array(count * 3), N = new Float32Array(count * 4), U = new Uint16Array(count * 2), J = new Uint8Array(count * 4), W = new Uint8Array(count * 4), min = [9, 9, 9], max = [-9, -9, -9];
  for (let i = 0; i < n; i++) {
    const k = to[i];
    if (k === 0xffffffff) continue;
    for (let c = 0; c < 3; c++) {
      P[k * 3 + c] = pos[i * 3 + c];
      N[k * 4 + c] = nor[i * 3 + c];
    }
    for (let c = 0; c < 2; c++) U[k * 2 + c] = Math.round(Math.min(1, Math.max(0, uv[i * 2 + c])) * 65535);
    // weights that add up to exactly one
    const w = [0, 1, 2, 3].map((c) => Math.round(weights[i * 4 + c] * 255));
    w[0] += 255 - w.reduce((a, b) => a + b, 0);
    for (let c = 0; c < 4; c++) {
      W[k * 4 + c] = w[c];
      J[k * 4 + c] = w[c] ? joints[i * 4 + c] : 0;
    }
  }
  for (let i = 0; i < count * 3; i++) (min[i % 3] = Math.min(min[i % 3], P[i])), (max[i % 3] = Math.max(max[i % 3], P[i]));

  const main = [], views = [], accessors = [];
  let length = 0, plain = 0;
  const put = (b) => {
    while (length % 4) main.push(Buffer.alloc(1)), length++;
    main.push(Buffer.from(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength));
    length += b.byteLength;
    return length - b.byteLength;
  };
  /** A list packed with meshopt; the second buffer is only a promise of what it unpacks to. */
  const packed = (bytes, stride, mode, filter, target) => {
    const c = bytes.byteLength / stride, e = Encoder.encodeGltfBuffer(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), c, stride, mode, 0), o = put(e);
    plain = (plain + 3) & ~3;
    views.push({ buffer: 1, byteOffset: plain, byteLength: bytes.byteLength, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o, byteLength: e.byteLength, byteStride: stride, count: c, mode, ...(filter ? { filter } : {}) } } });
    plain += bytes.byteLength;
    return views.length - 1;
  };
  const access = (o) => accessors.push(o) - 1;
  const attributes = {
    POSITION: access({ bufferView: packed(Encoder.encodeFilterExp(P, count, 12, 15, 'SharedComponent'), 12, 'ATTRIBUTES', 'EXPONENTIAL', 34962), componentType: 5126, count, type: 'VEC3', min, max }),
    NORMAL: access({ bufferView: packed(Encoder.encodeFilterOct(N, count, 8, 10), 8, 'ATTRIBUTES', 'OCTAHEDRAL', 34962), componentType: 5122, normalized: true, count, type: 'VEC3' }),
    TEXCOORD_0: access({ bufferView: packed(U, 4, 'ATTRIBUTES', null, 34962), componentType: 5123, normalized: true, count, type: 'VEC2' }),
    JOINTS_0: access({ bufferView: packed(J, 4, 'ATTRIBUTES', null, 34962), componentType: 5121, count, type: 'VEC4' }),
    WEIGHTS_0: access({ bufferView: packed(W, 4, 'ATTRIBUTES', null, 34962), componentType: 5121, normalized: true, count, type: 'VEC4' }),
  };
  const ibm = array(json.skins[0].inverseBindMatrices);
  views.push({ buffer: 0, byteOffset: put(ibm), byteLength: ibm.byteLength });
  const inverseBindMatrices = access({ bufferView: views.length - 1, componentType: 5126, count: ibm.length / 16, type: 'MAT4' });

  mkdirSync(OUT, { recursive: true });
  const images = [], sizes = {};
  for (const role of Object.keys(QUALITY)) {
    const from = join(folder, `${id}_${role}.png`), b = await picture(from, role, SIDE);
    views.push({ buffer: 0, byteOffset: put(b), byteLength: b.byteLength });
    images.push({ name: role, mimeType: 'image/webp', bufferView: views.length - 1 });
    sizes[SIDE] = (sizes[SIDE] ?? 0) + b.byteLength;
    for (const side of FINER) {
      mkdirSync(join(OUT, 'fine', String(side)), { recursive: true });
      const x = await picture(from, role, side);
      writeFileSync(join(OUT, 'fine', String(side), `${id}_${role}.webp`), x);
      sizes[side] = (sizes[side] ?? 0) + x.byteLength;
    }
  }
  const material = (name, more) => ({ name, normalTexture: { index: 1 }, occlusionTexture: { index: 2 }, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 } }, ...more });
  const materials = [material('mat_body', {})];
  if (lists.some((l) => l.name === 'hair')) materials.push(material('mat_hair', { alphaMode: 'MASK', alphaCutoff: 0.42, doubleSided: true }));
  if (lists.some((l) => l.name === 'glass')) materials.push(material('mat_glass', { alphaMode: 'BLEND', doubleSided: true }));
  const skeleton = json.nodes.filter((x) => x.mesh === undefined), bones = skeleton.length, meshes = [], nodes = [...skeleton], tops = json.scenes[0].nodes.filter((i) => i < bones);
  for (const l of lists) {
    const index = Uint16Array.from(l.index);
    if (index.length !== l.index.length || count > 65535) throw new Error('too many corners');
    const indices = access({ bufferView: packed(index, 2, 'TRIANGLES', null, 34963), componentType: 5123, count: index.length, type: 'SCALAR' });
    meshes.push({ name: l.name, primitives: [{ attributes, indices, material: Math.max(0, materials.findIndex((m) => m.name === `mat_${l.name}`)) }] });
    tops.push(nodes.push({ name: l.name, mesh: meshes.length - 1, skin: 0 }) - 1);
  }
  const skin = json.skins[0], used = ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'];
  const doc = {
    asset: { version: '2.0', generator: 'project-frontline blender/people + tools/pack-people.mjs', copyright: NOTICE },
    extensionsUsed: used, extensionsRequired: used, scene: 0, scenes: [{ nodes: tops }], nodes, meshes, materials,
    textures: images.map((_, i) => ({ extensions: { EXT_texture_webp: { source: i } } })), images,
    skins: [{ joints: skin.joints, skeleton: skin.skeleton, inverseBindMatrices }], accessors, bufferViews: views,
    buffers: [{ byteLength: 0 }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  while (length % 4) main.push(Buffer.alloc(1)), length++;
  doc.buffers[0].byteLength = length;
  let text = JSON.stringify(doc);
  while (Buffer.byteLength(text) % 4) text += ' ';
  const js = Buffer.from(text), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + js.length + length, 8);
  head.writeUInt32LE(js.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(length, 0);
  mid.writeUInt32LE(0x004e4942, 4);
  const file = join(OUT, `${id}.glb`);
  writeFileSync(file, Buffer.concat([head, js, mid, ...main]));
  const kb = (b) => `${Math.round(b / 1024)} KB`;
  console.log(`${id}: ${lists.map((l) => `${l.name} ${l.index.length / 3}`).join(', ')} triangles (far off by ${(error * 100).toFixed(1)} %), ${count} corners; ${kb(statSync(file).size)} with pictures of ${kb(sizes[SIDE])}, ${FINER.map((s) => `${s}: ${kb(sizes[s])}`).join(', ')}`);
}
for (const id of looks) await pack(id);
