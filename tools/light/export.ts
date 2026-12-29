/**
 * Writes what the light bake needs to know about a map (tools/light/bake.py reads it):
 *
 *   npx tsx tools/light/export.ts <map> <out dir>
 *   npx tsx tools/light/export.ts <map> --faces    only the face table
 *
 *   scene.json   sizes, materials, lamps, sun and sky per weather, probe grid
 *   scene.bin    float32: quads of every visible surface (corners, light picture rectangle, material)
 *   mask.bin     one byte per texel of the light picture: 0 unused, 1 valid, 2 inside a solid
 *   probe.bin    one byte per light probe: 1 free, 0 inside a solid
 *   points.bin   float32 x, y, z of the free probes
 *   solids.bin   float32 triangles of everything that only blocks light (props, furniture)
 * and for terrain maps
 *   terrain.bin  float32 heights, then one byte per sample: ground material
 *   leaves.bin   float32 triangles of tree crowns (half open)
 *   .faces.gz    what every box face is (public/assets/light), which saves the game that work
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { NodeIO, type Node as GltfNode } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { CONTAINER_H, CONTAINER_W, ALARM, EMERGENCY, getMap } from '../../packages/game-core/src/index';
import '../world/given';
import { CONTAINER_WALL, LIGHT_MAPS, OPEN_VIS, SolidGrid, faceBits, facePoint, groundSize, layoutKey, lightLayout, probeGrid, roomGrids, type ContainerFace } from '../../apps/game-client/src/engine/world/layout';
import { roomLamps } from '../../apps/game-client/src/engine/world/lamps';
import { layoutStamp } from '../../apps/game-client/src/engine/world/layout';
import { SIDE_OF, SURFACES } from '../../apps/game-client/src/engine/world/materialTable';

const [mapId = 'blackwater', out = '.asset-cache/light/' + mapId] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const map = getMap(mapId);
const opt = LIGHT_MAPS[mapId];
if (!opt) throw new Error('no light map settings for ' + mapId);
mkdirSync(out, { recursive: true });

const grid = new SolidGrid(map.boxes, map.containers);
const bits = faceBits(map, grid);
const L = lightLayout(map, opt, bits);
const T = map.terrain;
/** Facts for the game: hidden faces and edges take seconds to work out on a phone. */
const saveFaces = () => writeFileSync(`apps/game-client/public/assets/light/${mapId}.faces.gz`, gzipSync(Buffer.concat([Buffer.from(new Uint32Array([layoutStamp(map)]).buffer), Buffer.from(bits)]), { level: 9 }));
if (process.argv.includes('--faces')) {
  if (T) saveFaces();
  console.log(`${mapId}: layout ${layoutKey(L)}, ${bits.length - map.boxes.length * 6} bytes for edges free in part`);
  process.exit(0);
}
const { width: W, height: H } = L;

// ---- surfaces
/** per quad: 12 corner floats (s0t0, s1t0, s1t1, s0t1), x, y, pw, ph, material, open, normal */
const quads: number[] = [];
const mats: string[] = [], tints: string[] = [];
const matIds = new Map<string, number>();
const matId = (vis: string, tint: string): number => {
  const k = vis + '|' + tint;
  let i = matIds.get(k);
  if (i === undefined) {
    matIds.set(k, (i = mats.length));
    mats.push(vis);
    tints.push(tint);
  }
  return i;
};
const normal = (a: number[], b: number[]): number[] => b.map((v, i) => Math.round(v - a[i]!));
const mask = new Uint8Array(W * H);
const stamp = (x: number, y: number, pw: number, ph: number, at: (s: number, t: number) => [number, number, number], except: number) => {
  for (let j = 0; j < ph; j++)
    for (let i = 0; i < pw; i++) {
      const p = at((i + 0.5) / pw, (j + 0.5) / ph);
      mask[(y + j) * W + x + i] = grid.at(...p, except) ? 2 : 1;
    }
};
map.boxes.forEach((b, i) => {
  const mine = L.faces.get(i);
  if (!mine) return;
  for (const [f, s] of mine) {
    let vis = b.faces?.[f] ?? b.vis;
    if (f !== '+y' && f !== '-y') vis = (SIDE_OF[vis] as typeof vis) ?? vis;
    quads.push(...facePoint(b, f, 0, 0, 0), ...facePoint(b, f, s.w, 0, 0), ...facePoint(b, f, s.w, s.h, 0), ...facePoint(b, f, 0, s.h, 0), s.x, s.y, s.pw, s.ph, matId(vis, b.tint ?? ''), OPEN_VIS.has(b.vis) ? 1 : 0, ...normal(facePoint(b, f, 0, 0, 0), facePoint(b, f, 0, 0, 1)));
    stamp(s.x, s.y, s.pw, s.ph, (u, v) => facePoint(b, f, u * s.w, v * s.h, 0.015), i);
  }
});
/** Corner points of a container panel in its own space: x along, y up, z across. */
function panelAt(kind: string, key: ContainerFace, u: number, v: number, off = 0): [number, number, number] {
  const l = (kind.startsWith('c40') ? 12.19 : 6.06) / 2, w = CONTAINER_W / 2, h = CONTAINER_H, inner = key[0] === 'i';
  const t = inner ? CONTAINER_WALL + off : -off;
  const s = key[1] === '+' ? 1 : -1;
  switch (key[2]) {
    case 'x': return [s * (l - t), v * h, (u * 2 - 1) * w];
    case 'y': return [(u * 2 - 1) * l, s > 0 ? h - t : t, (v * 2 - 1) * w];
    default: return [(u * 2 - 1) * l, v * h, s * (w - t)];
  }
}
L.containers.forEach((at, i) => {
  const c = map.containers[i]!, blk = L.blocks.get(at.kind)!, turn = c.flip ? -1 : 1;
  const place = (p: [number, number, number]): [number, number, number] => [c.x + p[0] * turn, c.y + p[1], c.z + p[2] * turn];
  for (const p of blk.panels.values()) {
    // tunnels have no end walls: nothing to light there
    const gone = (at.kind.includes('_open') && p.key[2] === 'x') || (at.kind.includes('_room') && p.key[2] === 'x' && p.key[1] === '+');
    const q = (u: number, v: number, o = 0) => place(panelAt(at.kind, p.key, u, v, o));
    const mat = matId(p.key[0] === 'i' && p.key === 'i-y' ? 'crate' : 'container', c.color);
    if (!gone) quads.push(...q(0, 0), ...q(1, 0), ...q(1, 1), ...q(0, 1), at.x + p.x, at.y + p.y, p.pw, p.ph, mat, 0, ...normal(q(0.5, 0.5), q(0.5, 0.5, 1)));
    stamp(at.x + p.x, at.y + p.y, p.pw, p.ph, (u, v) => (gone ? [0, -999, 0] : q(u, v, 0.03)), map.boxes.length + i);
  }
});

// ---- things that only block light
const tris: number[] = [];
async function props(): Promise<void> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const shapes = new Map<string, number[]>();
  for (const f of ['props', 'props_ext', 'crane', ...({ sunfall: ['lagoon'], cold_storage: ['polar'], last_train: ['metro'], final_cut: ['studio'], paper_wings: ['wings', 'studio'], skyhook: ['skyhook'] }[map.id] ?? [])]) {
    const doc = await io.read(`apps/game-client/public/assets/props/${f}.glb`);
    for (const n of doc.getRoot().listNodes()) {
      if (!n.getName().startsWith('p_')) continue;
      const list: number[] = [];
      n.traverse((c: GltfNode) => {
        const m = c.getMesh();
        if (!m) return;
        const w = c.getWorldMatrix();
        for (const p of m.listPrimitives()) {
          const pos = p.getAttribute('POSITION')!, idx = p.getIndices();
          const v = [0, 0, 0];
          for (let i = 0; i < (idx ? idx.getCount() : pos.getCount()); i++) {
            pos.getElement(idx ? idx.getScalar(i) : i, v);
            const x = w[0]! * v[0]! + w[4]! * v[1]! + w[8]! * v[2]! + w[12]!, y = w[1]! * v[0]! + w[5]! * v[1]! + w[9]! * v[2]! + w[13]!, z = w[2]! * v[0]! + w[6]! * v[1]! + w[10]! * v[2]! + w[14]!;
            // Babylon mirrors glTF along x on loading
            list.push(-x, y, z);
          }
        }
      });
      shapes.set(n.getName().slice(2), list);
    }
  }
  for (const p of map.props) {
    const s = shapes.get(p.type);
    if (!s || p.dynamic || p.type === 'lagoon_rock') continue; // (the rock's own boxes are there)
    const c = Math.cos(p.rotY), n = Math.sin(p.rotY), k = p.scale ?? 1;
    for (let i = 0; i < s.length; i += 3) {
      const x = s[i]! * k, y = s[i + 1]! * k, z = s[i + 2]! * k;
      tris.push(p.pos.x + x * c + z * n, p.pos.y + y, p.pos.z - x * n + z * c);
    }
  }
}

// ---- light probes: a regular grid over an arena, a small one in every room of a terrain map
const G = T ? null : probeGrid(map);
const spots: [number, number, number][] = [];
if (G) for (let z = 0; z < G.nz; z++) for (let y = 0; y < G.ny; y++) for (let x = 0; x < G.nx; x++) spots.push([G.x + x * G.cell, G.y + y * G.cellY, G.z + z * G.cell]);
else for (const r of roomGrids(map).grids) for (let k = 0; k < 2; k++) for (let z = 0; z < r.nz; z++) for (let x = 0; x < r.nx; x++) spots.push([r.x + x * r.dx, r.y + k * r.dy, r.z + z * r.dz]);
const probes = Uint8Array.from(spots, (p) => (grid.at(...p) ? 0 : 1));

// ---- terrain: furniture and trees as shades, crowns apart because light comes through them
const leaves: number[] = [];
function fan(to: number[], x: number, z: number, rings: [number, number][], n = 8): void {
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const p = (k: number, q: number) => { const a = (k / n) * Math.PI * 2; return [x + Math.cos(a) * rings[q]![1], rings[q]![0], z + Math.sin(a) * rings[q]![1]]; };
      to.push(...p(i, r), ...p(i + 1, r), ...p(i + 1, r + 1), ...p(i, r), ...p(i + 1, r + 1), ...p(i, r + 1));
    }
}
// furniture of the model library blocks light with its collision boxes
for (const b of map.boxes) {
  if (b.role !== 'deco' || b.vis !== 'invisible') continue;
  const { min: a, max: c } = b, v = (i: number) => [i & 1 ? c.x : a.x, i & 2 ? c.y : a.y, i & 4 ? c.z : a.z];
  for (const [p, q, r, s] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const) tris.push(...v(p), ...v(q), ...v(r), ...v(p), ...v(r), ...v(s));
}
if (T) {
  for (const p of map.props) {
    const k = p.scale ?? 1, { x, y, z } = p.pos;
    if (p.type === 'tree_pine') fan(leaves, x, z, [[y + 1.8 * k, 0.2], [y + 2 * k, 2 * k], [y + 5 * k, 1.35 * k], [y + 9.5 * k, 0.05]]);
    else if (p.type === 'tree_broad') fan(leaves, x, z, [[y + 2 * k, 0.3], [y + 3.2 * k, 2.4 * k], [y + 5 * k, 2.7 * k], [y + 6.8 * k, 1.7 * k], [y + 7.6 * k, 0.05]]);
  }
  saveFaces();
  writeFileSync(join(out, 'terrain.bin'), Buffer.concat([Buffer.from(new Float32Array(T.h).buffer), Buffer.from(Uint8Array.from(T.m))]));
}
// an arena with a ground of its own (beach, lagoon): it stands in the light's way and throws it back; the light on it is the probes'
const S = map.ground;
if (S) writeFileSync(join(out, 'shore.bin'), Buffer.concat([Buffer.from(new Float32Array(S.h).buffer), Buffer.from(Uint8Array.from(S.m))]));
const lamps = T ? roomLamps(map).filter((l) => l.on).map((l) => ({ ...l, fixture: l.style === 'pendant' && map.rooms![l.room]!.h < 4.5 ? 'bulb' : l.fixture })) : [];

void props().then(() => {
  const skies = JSON.parse(readFileSync('apps/game-client/src/content/skies.json', 'utf8')) as Record<string, { map: string }>;
  const f32 = (a: number[], n: string) => writeFileSync(join(out, n), Buffer.from(new Float32Array(a).buffer));
  f32(quads, 'scene.bin');
  f32(tris, 'solids.bin');
  writeFileSync(join(out, 'mask.bin'), mask);
  writeFileSync(join(out, 'probe.bin'), probes);
  f32(spots.filter((_, i) => probes[i]).flat(), 'points.bin');
  f32(leaves, 'leaves.bin');
  writeFileSync(
    join(out, 'scene.json'),
    JSON.stringify({
      map: mapId, width: W, height: H, key: layoutKey(L), quads: quads.length / 21, mats, tints, surfaces: SURFACES, grid: G, lamps: [...map.lights, ...lamps], emergency: EMERGENCY, ...(map.machines?.some((d) => d.kind === 'house') ? { alarm: ALARM } : {}), probes: spots.length,
      terrain: T ? { x0: T.x0, z0: T.z0, cell: T.cell, nx: T.nx, nz: T.nz, sea: T.seaY, size: groundSize(T) } : null,
      shore: S ? { x0: S.x0, z0: S.z0, cell: S.cell, nx: S.nx, nz: S.nz } : null,
      skies: Object.fromEntries(Object.entries(skies).filter(([, s]) => s.map === mapId)),
    }),
  );
  const bad = mask.reduce((n, v) => n + (v === 2 ? 1 : 0), 0), ok = mask.reduce((n, v) => n + (v ? 1 : 0), 0);
  console.log(`${mapId}: ${W}x${H}, ${quads.length / 21} quads, ${mats.length} materials, ${tris.length / 9} blocking triangles, ${lamps.length + map.lights.length} lamps, ${spots.length} probes (${probes.reduce((a, b) => a + b, 0)} free), ${((bad / ok) * 100).toFixed(1)}% texels buried`);
});
