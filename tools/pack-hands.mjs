#!/usr/bin/env node
/**
 * Makes the hands, gloves and sleeves of blender/hands ready for the game (engine/hands): every piece a model of its own with the
 * pictures of its relief, the colours of every person beside them, and the grips.
 *
 *   node tools/pack-hands.mjs <folder with what out.py and look.py made> [piece … | tones | grips]
 *
 * <folder>/<shape>.glb                       plain model with the meshes hand and arm, or sleeve
 * <folder>/<shape>_<mesh>_{normal,orm}.png   what is the same for everybody who wears it
 * <folder>/tone/<person>_{hand,arm}.png      colours
 * <folder>/grips.json                        blender/hands/grip.py
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ordered, Packed, read } from './lib/skinned.mjs';

const OUT = process.env.OUT ?? fileURLToPath(new URL('../apps/game-client/public/assets/hands/', import.meta.url));
const NOTICE = 'Made from scans by Just8, Diana Liu, Eve Bat Studios, csheffield and Metazeon (CC BY 4.0, see SOURCE.md beside this file), changed for PROJECT: FRONTLINE';
const SIDE = 1024, QUALITY = { colour: 84, normal: 86, orm: 78 };

const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error('which folder?');
const wanted = (n) => !only.length || only.includes(n);
const kb = (b) => `${Math.round(b / 1024)} KB`;
const picture = (file, role) => sharp(file).removeAlpha().resize(SIDE, SIDE, { kernel: 'lanczos3' }).webp({ quality: QUALITY[role], effort: 6 }).toBuffer();

/** The scans end in the middle of the upper arm; so far on it goes towards the shoulder, behind the eye (m). */
const ON = 0.16;

/** Draws the open end of an arm or a sleeve out towards the shoulder: in an upright picture one looks down on it. */
function lengthen(json, array, m) {
  const names = json.skins[0].joints.map((i) => json.nodes[i].name), ibm = array(json.skins[0].inverseBindMatrices);
  // where a joint is: its inverse has no scale
  const at = (name) => {
    const o = names.indexOf(name) * 16, t = [ibm[o + 12], ibm[o + 13], ibm[o + 14]];
    return [0, 1, 2].map((c) => -(ibm[o + c * 4] * t[0] + ibm[o + c * 4 + 1] * t[1] + ibm[o + c * 4 + 2] * t[2]));
  };
  const elbow = at('lowerarm'), shoulder = at('upperarm'), way = shoulder.map((v, c) => v - elbow[c]), long = Math.hypot(...way), d = way.map((v) => v / long);
  const place = (i) => [0, 1, 2].map((c) => Math.round(m.pos[i * 3 + c] * 1e5)).join(), edges = new Map();
  for (let t = 0; t < m.index.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = m.index[t + k], b = m.index[t + ((k + 1) % 3)], A = place(a), B = place(b);
    if (edges.has(`${B} ${A}`)) edges.delete(`${B} ${A}`);
    else edges.set(`${A} ${B}`, [a, b]);
  }
  const far = (i) => d.reduce((x, v, c) => x + v * (m.pos[i * 3 + c] - elbow[c]), 0), open = [...edges.values()].filter(([a, b]) => far(a) > 0.05 && far(b) > 0.05);
  const pos = [...m.pos], nor = [...m.nor], uv = [...m.uv], joints = [...m.joints], weights = [...m.weights], index = [...m.index], made = new Map();
  const outer = (i) => {
    if (made.has(i)) return made.get(i);
    const n = pos.length / 3;
    for (let c = 0; c < 3; c++) pos.push(m.pos[i * 3 + c] + d[c] * ON), nor.push(m.nor[i * 3 + c]);
    for (let c = 0; c < 2; c++) uv.push(m.uv[i * 2 + c]);
    for (let c = 0; c < 4; c++) joints.push(m.joints[i * 4 + c]), weights.push(m.weights[i * 4 + c]);
    made.set(i, n);
    return n;
  };
  for (const [a, b] of open) index.push(b, a, outer(a), b, outer(a), outer(b));
  if (!open.length) throw new Error('no open end');
  return { pos, nor, uv, joints, weights, index };
}

/** One mesh of a plain model with its joints and the pictures of its relief. */
async function piece(shape, mesh) {
  const { json, array } = read(join(folder, `${shape}.glb`)), p = json.meshes.find((m) => m.name === mesh).primitives[0], at = p.attributes;
  let m = { pos: array(at.POSITION), nor: array(at.NORMAL), uv: array(at.TEXCOORD_0), joints: array(at.JOINTS_0), weights: array(at.WEIGHTS_0), index: array(p.indices) };
  if (mesh !== 'hand') m = lengthen(json, array, m);
  const o = ordered(Uint32Array.from(m.index)), to = new Uint32Array(m.pos.length / 3).fill(0xffffffff);
  for (const [i, k] of o.moved) to[i] = k;
  const file = new Packed(), attributes = file.corners(m, to, o.unique);
  const indices = file.triangles(o.index), inverseBindMatrices = file.binds(array(json.skins[0].inverseBindMatrices)), images = [];
  for (const role of ['normal', 'orm']) images.push(file.image(role, await picture(join(folder, `${shape}_${mesh}_${role}.png`), role)));
  const joints = json.skins[0].joints, nodes = json.nodes.filter((n) => n.mesh === undefined), top = nodes.length;
  nodes.push({ name: mesh, mesh: 0, skin: 0 });
  const name = mesh === 'sleeve' ? shape : `${shape}_${mesh}`, size = file.write(join(OUT, `${name}.glb`), {
    generator: 'project-frontline blender/hands + tools/pack-hands.mjs', copyright: NOTICE, scenes: [{ nodes: [top - 1, top] }], nodes,
    meshes: [{ name: mesh, primitives: [{ attributes, indices, material: 0 }] }],
    materials: [{ name: `mat_${mesh}`, normalTexture: { index: 0 }, occlusionTexture: { index: 1 }, pbrMetallicRoughness: { metallicRoughnessTexture: { index: 1 } } }],
    images, skins: [{ joints, inverseBindMatrices }],
  });
  console.log(`${name}: ${o.index.length / 3} triangles, ${o.unique} corners, ${kb(size)}`);
}

mkdirSync(join(OUT, 'tone'), { recursive: true });
for (const f of readdirSync(folder).filter((f) => f.endsWith('.glb')).sort()) {
  const shape = f.slice(0, -4);
  for (const mesh of ['hand', 'arm', 'sleeve']) if (wanted(shape) && existsSync(join(folder, `${shape}_${mesh}_normal.png`))) await piece(shape, mesh);
}
if (wanted('tones')) {
  let all = 0;
  const files = readdirSync(join(folder, 'tone')).filter((f) => f.endsWith('.png'));
  for (const f of files) {
    const b = await picture(join(folder, 'tone', f), 'colour');
    writeFileSync(join(OUT, 'tone', f.replace('.png', '.webp')), b);
    all += b.byteLength;
  }
  console.log(`${files.length} colours, ${kb(all)}`);
}
if (wanted('grips')) {
  const b = Buffer.from(JSON.stringify(JSON.parse(readFileSync(join(folder, 'grips.json')))));
  writeFileSync(join(OUT, 'grips.json'), b);
  console.log(`grips: ${kb(b.byteLength)}`);
}
