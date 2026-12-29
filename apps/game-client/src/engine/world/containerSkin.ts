import { VertexBuffer, type Mesh } from '../babylon';
import { CONTAINER_H, CONTAINER_W } from '@frontline/game-core';
import type { MaterialLibrary } from '../materials';
import { SURFACES } from './materialTable';
import type { ContainerBlock, ContainerFace, LightLayout } from './layout';

/**
 * Gives a container model texture coordinates in metres and its place in the light picture.
 * Every triangle belongs to one flat panel (outer or inner side of a wall), so the ribs of the
 * corrugated steel share the light of the wall they belong to.
 */
export function skinContainer(m: Mesh, kind: string, metres: number, layout: LightLayout | null): void {
  if (!m.metadata?.skinned) {
    m.convertToUnIndexedMesh();
    m.metadata = { ...(m.metadata as object | null), skinned: true };
  }
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!, nrm = m.getVerticesData(VertexBuffer.NormalKind)!;
  const n = pos.length / 3, l = (kind.startsWith('c40') ? 12.19 : 6.06) / 2, w = CONTAINER_W / 2, h = CONTAINER_H;
  const uv = new Float32Array(n * 2), lm = new Float32Array(n * 2), edge = new Int16Array(n * 4).fill(32000), face = new Int16Array(n * 2);
  const blk: ContainerBlock | undefined = layout?.blocks.get(kind);
  for (let i = 0; i < n; i += 3) {
    // the triangle's own direction and middle decide which panel it is on
    let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
    for (let k = i; k < i + 3; k++) {
      nx += nrm[k * 3]!;
      ny += nrm[k * 3 + 1]!;
      nz += nrm[k * 3 + 2]!;
      cx += pos[k * 3]! / 3;
      cy += pos[k * 3 + 1]! / 3;
      cz += pos[k * 3 + 2]! / 3;
    }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    // the flanks of the ribs on the long walls look along x but belong to the wall
    const nearSide = Math.abs(cz) > w - 0.12 && Math.abs(cx) < l - 0.25 && cy > 0.2 && cy < h - 0.15;
    const axis = ay > ax && ay > az ? 'y' : nearSide || az >= ax ? 'z' : 'x';
    let sign: '+' | '-', out: boolean;
    if (axis === 'y') (sign = cy > h / 2 ? '+' : '-'), (out = ny > 0 === cy > h / 2);
    else if (axis === 'z') (sign = cz > 0 ? '+' : '-'), (out = az < 0.05 ? Math.abs(cz) > w - 0.06 : nz > 0 === cz > 0);
    else (sign = cx > 0 ? '+' : '-'), (out = nx > 0 === cx > 0);
    const key = `${out ? 'o' : 'i'}${sign}${axis}` as ContainerFace;
    const p = blk?.panels.get(key) ?? blk?.panels.get(`o${sign}${axis}` as ContainerFace);
    for (let k = i; k < i + 3; k++) {
      const x = pos[k * 3]!, y = pos[k * 3 + 1]!, z = pos[k * 3 + 2]!;
      uv[k * 2] = (axis === 'x' ? z : x) / metres;
      uv[k * 2 + 1] = (axis === 'y' ? z : y) / metres;
      face[k * 2] = Math.round(Math.max(0, y) * 200);
      edge[k * 4 + 3] = Math.round(Math.max(0, h - y) * 200);
      if (p && layout) {
        const u = axis === 'x' ? (z / w + 1) / 2 : (x / l + 1) / 2, v = axis === 'y' ? (z / w + 1) / 2 : y / h;
        lm[k * 2] = (p.x + Math.min(1, Math.max(0, u)) * p.pw) / layout.width;
        lm[k * 2 + 1] = (p.y + Math.min(1, Math.max(0, v)) * p.ph) / layout.height;
      }
    }
  }
  const e = m.getEngine();
  m.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
  m.setVerticesBuffer(new VertexBuffer(e, lm, 'lmuv', { size: 2 }));
  m.setVerticesBuffer(new VertexBuffer(e, edge, 'edge', { size: 4, stride: 8, type: VertexBuffer.SHORT, normalized: false, useBytes: true }));
  m.setVerticesBuffer(new VertexBuffer(e, face, 'face', { size: 2, stride: 4, type: VertexBuffer.SHORT, normalized: false, useBytes: true }));
}

/** Models in the surfaces of the map they stand on, which has those anyway. */
const OF_THE_MAP = new Set(['plank', 'pile', 'bamboo', 'rock']);
const done = new WeakSet<Mesh>();
/** A prop in the map's own painted steel and wood instead of flat colours: each side is laid out in metres. */
export function skinProp(m: Mesh, part: string, mats: MaterialLibrary): void {
  const vis = OF_THE_MAP.has(part) ? part : `prop_${part}`;
  if (!SURFACES[vis]) return;
  m.material = mats.get(vis);
  if (done.has(m)) return;
  done.add(m);
  m.convertToUnIndexedMesh();
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!, metres = mats.metres(vis), n = pos.length / 3, uv = new Float32Array(n * 2);
  // every model starts somewhere else on the picture
  const o = m.name.length * 0.37 + part.length * 0.61;
  for (let i = 0; i < n; i += 3) {
    const p = (k: number, c: number) => pos[(i + k) * 3 + c]!;
    const ux = p(1, 0) - p(0, 0), uy = p(1, 1) - p(0, 1), uz = p(1, 2) - p(0, 2), vx = p(2, 0) - p(0, 0), vy = p(2, 1) - p(0, 1), vz = p(2, 2) - p(0, 2);
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    const up = ny > nx && ny > nz, side = !up && nx > nz;
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = o + (side ? p(k, 2) : p(k, 0)) / metres;
      uv[(i + k) * 2 + 1] = o + (up ? p(k, 2) : p(k, 1)) / metres;
    }
  }
  m.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
}
