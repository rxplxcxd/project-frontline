#!/usr/bin/env node
/**
 * Makes the people of blender/people ready for the game: one model per look with pictures of 512 pixels inside, a second
 * version of the body with few triangles over the same corners for whoever stands far away, and the pictures of 1,024 and
 * 2,048 beside it in fine/ (engine/people.ts).
 *
 *   node tools/pack-people.mjs <folder with what build.py made> [look …]        e.g. pmpd_0
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier as Simplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { ordered, Packed, read } from './lib/skinned.mjs';

const OUT = fileURLToPath(new URL('../apps/game-client/public/assets/people/', import.meta.url));
const NOTICE = 'Figure from the Microsoft-Rocketbox avatar library, Copyright (c) 2020 Microsoft, MIT licence (LICENSE.txt beside this file); clothing colours, badges, head gear and skeleton changed for PROJECT: FRONTLINE';
/** Triangles of a body that is no taller than a thumb on the screen: this share of all it has, but not fewer than that. */
const FAR = 0.3, LEAST = 2600;
const SIDE = 512, FINER = [1024, 2048];
const QUALITY = { colour: 84, normal: 88, orm: 80 };

await Simplifier.ready;
const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error('which folder?');
const looks = only.length ? only : readdirSync(folder).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).sort();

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

  const file = new Packed(), attributes = file.corners({ pos, nor, uv, joints, weights }, to, count);
  const inverseBindMatrices = file.binds(array(json.skins[0].inverseBindMatrices));

  mkdirSync(OUT, { recursive: true });
  const images = [], sizes = {};
  for (const role of Object.keys(QUALITY)) {
    const from = join(folder, `${id}_${role}.png`), b = await picture(from, role, SIDE);
    images.push(file.image(role, b));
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
    meshes.push({ name: l.name, primitives: [{ attributes, indices: file.triangles(l.index), material: Math.max(0, materials.findIndex((m) => m.name === `mat_${l.name}`)) }] });
    tops.push(nodes.push({ name: l.name, mesh: meshes.length - 1, skin: 0 }) - 1);
  }
  const skin = json.skins[0], size = file.write(join(OUT, `${id}.glb`), {
    generator: 'project-frontline blender/people + tools/pack-people.mjs', copyright: NOTICE, scenes: [{ nodes: tops }], nodes, meshes, materials, images,
    skins: [{ joints: skin.joints, skeleton: skin.skeleton, inverseBindMatrices }],
  });
  const kb = (b) => `${Math.round(b / 1024)} KB`;
  console.log(`${id}: ${lists.map((l) => `${l.name} ${l.index.length / 3}`).join(', ')} triangles (far off by ${(error * 100).toFixed(1)} %), ${count} corners; ${kb(size)} with pictures of ${kb(sizes[SIDE])}, ${FINER.map((s) => `${s}: ${kb(sizes[s])}`).join(', ')}`);
}
for (const id of looks) await pack(id);
