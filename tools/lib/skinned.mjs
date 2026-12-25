/** Models with joints, on their way from the generators (blender/people, blender/hands) into the game: read plainly, written packed. */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as Encoder } from 'meshoptimizer';

await Encoder.ready;

/** A plain GLB: its text, and its lists by number. */
export function read(path) {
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
export function ordered(index) {
  const [remap, unique] = Encoder.reorderMesh(index, true, false), moved = [];
  remap.forEach((to, i) => to !== 0xffffffff && moved.push([i, to]));
  return { index, moved, unique };
}

/** A file in the making. Lists are packed with meshopt; a second buffer is only a promise of what they unpack to. */
export class Packed {
  main = [];
  views = [];
  accessors = [];
  length = 0;
  plain = 0;

  put(b) {
    while (this.length % 4) this.main.push(Buffer.alloc(1)), this.length++;
    this.main.push(Buffer.from(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength));
    this.length += b.byteLength;
    return this.length - b.byteLength;
  }

  access(o) {
    return this.accessors.push(o) - 1;
  }

  list(bytes, stride, mode, filter, target) {
    const count = bytes.byteLength / stride, e = Encoder.encodeGltfBuffer(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), count, stride, mode, 0), o = this.put(e);
    this.plain = (this.plain + 3) & ~3;
    this.views.push({ buffer: 1, byteOffset: this.plain, byteLength: bytes.byteLength, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o, byteLength: e.byteLength, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } });
    this.plain += bytes.byteLength;
    return this.views.length - 1;
  }

  /** The corners of a mesh, each at its new place `to[i]` (0xffffffff: not needed). */
  corners({ pos, nor, uv, joints, weights }, to, count) {
    const P = new Float32Array(count * 3), N = new Float32Array(count * 4), U = new Uint16Array(count * 2), J = new Uint8Array(count * 4), W = new Uint8Array(count * 4), min = [9, 9, 9], max = [-9, -9, -9];
    for (let i = 0; i < pos.length / 3; i++) {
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
    const list = (o) => this.access(o);
    return {
      POSITION: list({ bufferView: this.list(Encoder.encodeFilterExp(P, count, 12, 15, 'SharedComponent'), 12, 'ATTRIBUTES', 'EXPONENTIAL', 34962), componentType: 5126, count, type: 'VEC3', min, max }),
      NORMAL: list({ bufferView: this.list(Encoder.encodeFilterOct(N, count, 8, 10), 8, 'ATTRIBUTES', 'OCTAHEDRAL', 34962), componentType: 5122, normalized: true, count, type: 'VEC3' }),
      TEXCOORD_0: list({ bufferView: this.list(U, 4, 'ATTRIBUTES', null, 34962), componentType: 5123, normalized: true, count, type: 'VEC2' }),
      JOINTS_0: list({ bufferView: this.list(J, 4, 'ATTRIBUTES', null, 34962), componentType: 5121, count, type: 'VEC4' }),
      WEIGHTS_0: list({ bufferView: this.list(W, 4, 'ATTRIBUTES', null, 34962), componentType: 5121, normalized: true, count, type: 'VEC4' }),
    };
  }

  triangles(list) {
    const index = Uint16Array.from(list);
    if (list.some((v) => v > 65535)) throw new Error('too many corners');
    return this.access({ bufferView: this.list(index, 2, 'TRIANGLES', null, 34963), componentType: 5123, count: index.length, type: 'SCALAR' });
  }

  /** How the joints rest. */
  binds(ibm) {
    this.views.push({ buffer: 0, byteOffset: this.put(ibm), byteLength: ibm.byteLength });
    return this.access({ bufferView: this.views.length - 1, componentType: 5126, count: ibm.length / 16, type: 'MAT4' });
  }

  image(name, bytes) {
    this.views.push({ buffer: 0, byteOffset: this.put(bytes), byteLength: bytes.byteLength });
    return { name, mimeType: 'image/webp', bufferView: this.views.length - 1 };
  }

  /** Writes the file and says how large it is. */
  write(path, { generator, copyright, scenes, nodes, meshes, materials, images, skins }) {
    const used = ['EXT_meshopt_compression', ...(images?.length ? ['EXT_texture_webp'] : []), 'KHR_mesh_quantization'];
    while (this.length % 4) this.main.push(Buffer.alloc(1)), this.length++;
    const doc = {
      asset: { version: '2.0', generator, copyright },
      extensionsUsed: used, extensionsRequired: used, scene: 0, scenes, nodes, meshes, materials,
      ...(images?.length ? { textures: images.map((_, i) => ({ extensions: { EXT_texture_webp: { source: i } } })), images } : {}),
      skins, accessors: this.accessors, bufferViews: this.views,
      buffers: [{ byteLength: this.length }, { byteLength: this.plain, extensions: { EXT_meshopt_compression: { fallback: true } } }],
    };
    let text = JSON.stringify(doc);
    while (Buffer.byteLength(text) % 4) text += ' ';
    const js = Buffer.from(text), head = Buffer.alloc(20), mid = Buffer.alloc(8);
    head.writeUInt32LE(0x46546c67, 0);
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(28 + js.length + this.length, 8);
    head.writeUInt32LE(js.length, 12);
    head.writeUInt32LE(0x4e4f534a, 16);
    mid.writeUInt32LE(this.length, 0);
    mid.writeUInt32LE(0x004e4942, 4);
    writeFileSync(path, Buffer.concat([head, js, mid, ...this.main]));
    return statSync(path).size;
  }
}
