// Minimal glTF 2.0 / GLB inspector: counts, bounds, textures and sanity checks, without a 3D engine.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const COMP = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
/** Divisor of normalized integer accessors (KHR_mesh_quantization stores positions as int8/16). */
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** Parses a .glb or .gltf file into { json, bin(buffer index -> Buffer) }. */
export function readGltf(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) === 0x46546c67) {
    let off = 12, json = null, bin = null;
    while (off < buf.length) {
      const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
      const chunk = buf.subarray(off + 8, off + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
      else if (type === 0x004e4942) bin = chunk;
      off += 8 + len;
    }
    return { json, buffers: [bin], dir: dirname(path) };
  }
  const json = JSON.parse(buf.toString('utf8'));
  const buffers = (json.buffers ?? []).map((b) => (b.uri && !b.uri.startsWith('data:') ? safeRead(join(dirname(path), decodeURIComponent(b.uri))) : null));
  return { json, buffers, dir: dirname(path) };
}

function safeRead(p) {
  try {
    return readFileSync(p);
  } catch {
    return null;
  }
}

function imageSize(bytes) {
  if (!bytes || bytes.length < 24) return null;
  if (bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let o = 2;
    while (o < bytes.length - 9) {
      if (bytes[o] !== 0xff) return null;
      const m = bytes[o + 1], len = bytes.readUInt16BE(o + 2);
      if (m >= 0xc0 && m <= 0xc3) return [bytes.readUInt16BE(o + 7), bytes.readUInt16BE(o + 5)];
      o += 2 + len;
    }
  }
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'webp'];
  return null;
}

const mat4 = {
  identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  },
  trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
    const [x, y, z, w] = q;
    return [
      (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
      2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
      t[0], t[1], t[2], 1,
    ];
  },
  apply(m, p) {
    return [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  },
};

/** Statistics and warnings for one model file. */
export function analyzeGltf(path) {
  const { json, buffers } = readGltf(path);
  const acc = json.accessors ?? [];
  const warnings = [];
  let tris = 0, verts = 0, prims = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const meshUse = new Map();
  const visit = (ni, parent) => {
    const n = json.nodes[ni];
    const local = n.matrix ?? mat4.trs(n.translation, n.rotation, n.scale);
    const world = mat4.mul(parent, local);
    if (n.mesh !== undefined) meshUse.set(n.mesh, [...(meshUse.get(n.mesh) ?? []), world]);
    for (const c of n.children ?? []) visit(c, world);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  for (const r of scene?.nodes ?? []) visit(r, mat4.identity());
  for (const [mi, worlds] of meshUse) {
    for (const p of json.meshes[mi].primitives) {
      const pos = acc[p.attributes.POSITION];
      if (!pos) continue;
      const count = p.indices !== undefined ? acc[p.indices].count : pos.count;
      const mode = p.mode ?? 4;
      const t = mode === 4 ? count / 3 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0;
      tris += t * worlds.length;
      verts += pos.count * worlds.length;
      prims += worlds.length;
      if (!p.attributes.NORMAL) warnings.push(`mesh ${json.meshes[mi].name ?? mi}: no normals`);
      if (p.material === undefined) warnings.push(`mesh ${json.meshes[mi].name ?? mi}: no material`);
      if (pos.min && pos.max) {
        for (const w of worlds) {
          for (const corner of [0, 1, 2, 3, 4, 5, 6, 7]) {
            const d = pos.normalized ? NORM[pos.componentType] ?? 1 : 1;
            const c = [(corner & 1 ? pos.max[0] : pos.min[0]) / d, (corner & 2 ? pos.max[1] : pos.min[1]) / d, (corner & 4 ? pos.max[2] : pos.min[2]) / d];
            const q = mat4.apply(w, c);
            for (let k = 0; k < 3; k++) (min[k] = Math.min(min[k], q[k])), (max[k] = Math.max(max[k], q[k]));
          }
        }
      }
    }
  }
  const textures = (json.images ?? []).map((im, i) => {
    let bytes = null;
    if (im.bufferView !== undefined) {
      const bv = json.bufferViews[im.bufferView];
      bytes = buffers[bv.buffer]?.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength) ?? null;
    } else if (im.uri && !im.uri.startsWith('data:')) bytes = safeRead(join(dirname(path), decodeURIComponent(im.uri)));
    const size = imageSize(bytes);
    if (!bytes) warnings.push(`image ${im.name ?? i}: missing file ${im.uri ?? ''}`);
    return { name: im.name ?? im.uri ?? `image${i}`, mime: im.mimeType ?? null, bytes: bytes?.length ?? 0, size };
  });
  const dims = min[0] === Infinity ? null : max.map((v, k) => +(v - min[k]).toFixed(3));
  if (dims) {
    const big = Math.max(...dims);
    if (big > 500) warnings.push(`largest extent ${big} units: probably centimetres or wrong scale`);
    if (big < 0.01) warnings.push(`largest extent ${big} units: probably wrong scale`);
  }
  const extUsed = json.extensionsUsed ?? [];
  const extReq = json.extensionsRequired ?? [];
  for (const e of extReq) if (!['KHR_materials_emissive_strength', 'KHR_texture_transform', 'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu', 'EXT_texture_webp'].includes(e)) warnings.push(`requires extension ${e}`);
  const animations = (json.animations ?? []).map((a) => a.name ?? '');
  return {
    format: path.endsWith('.glb') ? 'glb' : 'gltf',
    generator: json.asset?.generator ?? null,
    triangles: Math.round(tris),
    vertices: verts,
    primitives: prims,
    meshes: json.meshes?.length ?? 0,
    nodes: json.nodes?.length ?? 0,
    materials: (json.materials ?? []).map((m) => m.name ?? ''),
    textures,
    textureBytes: textures.reduce((a, t) => a + t.bytes, 0),
    skins: json.skins?.length ?? 0,
    joints: Math.max(0, ...(json.skins ?? []).map((s) => s.joints.length)),
    animations,
    bounds: dims ? { min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)), size: dims } : null,
    extensions: extUsed,
    warnings: [...new Set(warnings)].slice(0, 20),
  };
}

export const _internal = { COMP, imageSize };
