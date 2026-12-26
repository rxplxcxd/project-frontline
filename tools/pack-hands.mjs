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

/** The scans end in the middle of the upper arm. From so far above the elbow on it is used a second time for the rest of the way to the shoulder (m). */
const ELBOW = 0.03;
/** Share of the last row of its triangles by which the end keeps clear of the border of the pictures. */
const INWARD = 0.5;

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
  const along = (i) => d.reduce((x, v, c) => x + v * (m.pos[i * 3 + c] - elbow[c]), 0), open = [...edges.values()].filter(([a, b]) => along(a) > 0.05 && along(b) > 0.05);
  if (!open.length) throw new Error('no open end');
  // how far the cloth goes on every side of the arm: the end is not cut straight
  const u = Math.abs(d[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], x = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]], l = Math.hypot(...x), y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
  const rim = [...new Set(open.flat())], mid = [0, 1, 2].map((c) => rim.reduce((n, i) => n + m.pos[i * 3 + c], 0) / rim.length);
  const round = (i) => { const v = [0, 1, 2].map((c) => m.pos[i * 3 + c] - mid[c]); return Math.atan2(v.reduce((n, q, c) => n + q * y[c], 0), v.reduce((n, q, c) => n + q * x[c], 0)); };
  const ends = rim.map((i) => [round(i), along(i)]).sort((p, q) => p[0] - q[0]);
  const end = (i) => {
    const w = round(i), k = ends.findIndex((e) => e[0] >= w), p = ends[(k < 0 ? ends.length : k) - 1] ?? [ends.at(-1)[0] - 2 * Math.PI, ends.at(-1)[1]], q = ends[k < 0 ? 0 : k], to = k < 0 ? q[0] + 2 * Math.PI : q[0];
    return p[1] + (q[1] - p[1]) * (to > p[0] ? (w - p[0]) / (to - p[0]) : 0);
  };
  // the last bit of the pictures already has their dark border in it: the end keeps clear of it
  const near = new Map(rim.map((i) => [i, []])), tex = [...m.uv];
  for (let t = 0; t < m.index.length; t += 3) for (let k = 0; k < 3; k++) for (const n of [1, 2]) {
    const i = m.index[t + k], j = m.index[t + ((k + n) % 3)];
    if (near.has(i) && !near.has(j)) near.get(i).push(j);
  }
  for (const [i, all] of near) for (let c = 0; c < 2 && all.length; c++) tex[i * 2 + c] += (all.reduce((n, j) => n + m.uv[j * 2 + c], 0) / all.length - m.uv[i * 2 + c]) * INWARD;
  const pos = [...m.pos], nor = [...m.nor], uv = [...tex], joints = [...m.joints], weights = [...m.weights], index = [...m.index], made = new Map(), upper = names.indexOf('upperarm'), edge = new Set(rim.map(place));
  const whole = m.weights.reduce((n, w) => Math.max(n, w), 0);
  const add = (i, off, turned) => {
    const n = pos.length / 3, lean = turned ? 2 * d.reduce((q, v, c) => q + v * m.nor[i * 3 + c], 0) : 0;
    for (let c = 0; c < 3; c++) pos.push(m.pos[i * 3 + c] + d[c] * off), nor.push(m.nor[i * 3 + c] - lean * d[c]);
    for (let c = 0; c < 2; c++) uv.push(tex[i * 2 + c]);
    joints.push(upper, 0, 0, 0);
    weights.push(whole, 0, 0, 0);
    return n;
  };
  // what is above the elbow once more, in a mirror at the end: the cloth goes on with its folds and its pattern
  const mirrored = (i) => {
    if (!made.has(i)) made.set(i, edge.has(place(i)) ? add(i, 0, false) : add(i, 2 * (end(i) - along(i)), true));
    return made.get(i);
  };
  const last = new Map();
  for (let t = 0; t < m.index.length; t += 3) {
    const T = [m.index[t], m.index[t + 1], m.index[t + 2]];
    if (T.some((i) => along(i) < ELBOW)) continue;
    const [a, b, c] = T.map(mirrored);
    index.push(a, c, b);
    for (const [p, q] of [[T[0], T[1]], [T[1], T[2]], [T[2], T[0]]]) {
      const P = place(p), Q = place(q);
      if (last.has(`${Q} ${P}`)) last.delete(`${Q} ${P}`);
      else last.set(`${P} ${Q}`, [p, q]);
    }
  }
  // and from there it is drawn out behind the eye
  const out = new Map(), outer = (i) => {
    if (!out.has(i)) out.set(i, add(i, Math.max(2 * (end(i) - along(i)) + 0.01, long + 0.03 - along(i)), true));
    return out.get(i);
  };
  for (const [p, q] of last.values()) if (!edge.has(place(p)) || !edge.has(place(q))) index.push(mirrored(p), mirrored(q), outer(p), mirrored(q), outer(q), outer(p));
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
