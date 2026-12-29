/**
 * Somebody who only stands about, as plain meshes without a skeleton: the window cleaners outside Skyhook. Bends the joints of a model of
 * the game's people (their far mesh), takes the working arm off on its own, dyes the jacket so that nobody takes them for a player, and writes it
 * unpacked for blender/generators/skyhook.py.
 *
 *   node tools/people/pose.mjs apps/game-client/public/assets/people/mis_0.glb .asset-cache/cleaner/pose.glb
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const [from, to] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const root = (await io.read(from)).getRoot();
const skin = root.listSkins()[0], joints = skin.listJoints(), names = joints.map((j) => j.getName()), inv = skin.getInverseBindMatrices();
const prim = root.listMeshes().find((m) => m.getName() === 'far').listPrimitives()[0];

// ---- 4 x 4, column after column
const mul = (a, b) => { const r = new Array(16); for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3]; return r; };
const at = (m, p, w = 1) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i] * w);
const turn = ([x, y, z], a, p) => {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, r = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
  const q = at(r, p);
  for (let i = 0; i < 3; i++) r[12 + i] = p[i] - q[i];
  return r;
};
const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const under = (n) => { const out = new Set(), go = (j) => (out.add(j.getName()), j.listChildren().forEach(go)); go(joints[names.indexOf(n)]); return out; };

/** Every corner where it is once the joints are bent: [joint, axis of the world, degrees], one after the other. */
function posed(bends, lower = 0) {
  const world = Object.fromEntries(joints.map((j) => [j.getName(), j.getWorldMatrix()]));
  for (const [n, axis, deg] of bends) {
    const r = turn(AXIS[axis], (deg * Math.PI) / 180, world[n].slice(12, 15));
    for (const k of under(n)) if (world[k]) world[k] = mul(r, world[k]);
  }
  const m = joints.map((j, i) => mul(world[j.getName()], inv.getElement(i, [])));
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), pos = [], nor = [], main = [];
  for (let i = 0; i < P.getCount(); i++) {
    const p = P.getElement(i, []), n = N.getElement(i, []), js = J.getElement(i, []), ws = W.getElement(i, []), a = [0, 0, 0], b = [0, 0, 0];
    js.forEach((j, k) => { if (!ws[k]) return; const q = at(m[j], p), v = at(m[j], n, 0); for (let c = 0; c < 3; c++) (a[c] += q[c] * ws[k]), (b[c] += v[c] * ws[k]); });
    const l = Math.hypot(...b) || 1;
    pos.push(a[0], a[1] - lower, a[2]);
    nor.push(b[0] / l, b[1] / l, b[2] / l);
    main.push(names[js[ws.indexOf(Math.max(...ws))]]);
  }
  return { pos, nor, main, world };
}

const LEFT = [['upperarm_l', 'z', -74], ['lowerarm_l', 'x', -70], ['upperarm_l', 'x', -10], ['upperarm_l', 'y', -12]];
const stand = posed([['spine_01', 'x', 5], ['spine_02', 'x', 4], ...LEFT]);
const reach = posed([['spine_01', 'x', 5], ['spine_02', 'x', 4], ['upperarm_r', 'y', 78], ['lowerarm_r', 'x', -26], ['upperarm_r', 'x', -8]]);
const low = posed([['spine_01', 'x', 34], ['spine_02', 'x', 24], ['Head', 'x', 10], ['thigh_l', 'x', -112], ['thigh_r', 'x', -104], ['calf_l', 'x', 138], ['calf_r', 'x', 134], ['foot_l', 'x', -26], ['foot_r', 'x', -30],
  ['upperarm_l', 'y', -66], ['upperarm_r', 'y', 66], ['upperarm_l', 'x', -8], ['upperarm_r', 'x', -8], ['lowerarm_l', 'x', -122], ['lowerarm_r', 'x', -122], ['lowerarm_l', 'z', 52], ['lowerarm_r', 'z', -52]]);
const floor = Math.min(...low.pos.filter((_, i) => i % 3 === 1));
for (let i = 1; i < low.pos.length; i += 3) low.pos[i] -= floor;
const shoulder = stand.world.upperarm_r.slice(12, 15), hand = reach.world.hand_r.slice(12, 15);
console.log('shoulder', shoulder.map((v) => +v.toFixed(3)), 'hand', hand.map((v) => +v.toFixed(3)), 'low by', +floor.toFixed(3), 'head', stand.world.Head.slice(12, 15).map((v) => +v.toFixed(3)), low.world.Head.slice(12, 15).map((v) => +v.toFixed(3)));

const out = new Document(), buf = out.createBuffer(), scene = out.createScene(), src = prim.getMaterial();
mkdirSync(dirname(to), { recursive: true });
const mat = out.createMaterial('cleaner').setRoughnessFactor(0.85).setMetallicFactor(0);
{
  // what is orange becomes the yellow-green one can see from the street, what is blue goes grey
  const { data, info } = await sharp(Buffer.from(src.getBaseColorTexture().getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]], hi = Math.max(r, g, b), sat = hi ? (hi - Math.min(r, g, b)) / hi : 0;
    if (i % (info.width * 3) < info.width && i > info.width * info.height * 1.7 && r > g * 1.5 && r > b * 1.9 && sat > 0.6) (data[i] = Math.min(255, r * 0.98)), (data[i + 1] = Math.min(255, r * 1.12)), (data[i + 2] = b * 0.6);
    else if (b > r * 1.25 && sat > 0.25) { const v = 0.35 * r + 0.4 * g + 0.35 * b; (data[i] = v * 1.12), (data[i + 1] = v * 1.12), (data[i + 2] = v * 1.16); }
  }
  // and nothing is written on it: badges and names are those of one of the players' companies
  for (const [x0, y0, x1, y1, tone] of [[0.044, 0.54, 0.233, 0.594, 176], [0.092, 0.04, 0.143, 0.094, 64], [0.186, 0.724, 0.236, 0.782, 64], [0.812, 0.744, 0.862, 0.784, 64]])
    for (let y = Math.floor(y0 * info.height); y < y1 * info.height; y++) for (let x = Math.floor(x0 * info.width); x < x1 * info.width; x++) data.fill(tone, (y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
  const png = await sharp(data, { raw: info }).resize(256, 256).png().toBuffer();
  mat.setBaseColorTexture(out.createTexture('cleaner').setImage(png).setMimeType('image/png'));
}
const UV = prim.getAttribute('TEXCOORD_0'), index = [...prim.getIndices().getArray()], arm = under('upperarm_r');
function mesh(name, f, keep, o = [0, 0, 0]) {
  const idx = [], map = new Map(), pos = [], nor = [], uv = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = index.slice(i, i + 3);
    if (!keep(t.filter((v) => arm.has(f.main[v])).length)) continue;
    for (const v of t) {
      if (!map.has(v)) {
        map.set(v, map.size);
        for (let c = 0; c < 3; c++) pos.push(f.pos[v * 3 + c] - o[c]), nor.push(f.nor[v * 3 + c]);
        uv.push(...UV.getElement(v, []));
      }
      idx.push(map.get(v));
    }
  }
  const acc = (type, a) => out.createAccessor().setType(type).setArray(a).setBuffer(buf);
  const p = out.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint16Array(idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)));
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(p)));
}
mesh('body', stand, (n) => n < 3);
mesh('arm', reach, (n) => n > 0, shoulder);
mesh('duck', low, () => true);
await io.write(to, out);
