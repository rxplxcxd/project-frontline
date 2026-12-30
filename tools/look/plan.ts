/**
 * The drawn map of a large map, for the minimap and the map screen: what is where comes out of the map itself, plan.py paints the ground,
 * chart.py (Blender as a module) builds it up and takes its picture from the air.
 *   npx tsx tools/look/plan.ts [map]
 * Writes assets/maps/<id>.plan.webp (minimap) and <id>.chart.webp (seen aslant from the south, for the map screen: ui/hud/chart.ts knows how). Run again after a change to the map.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../world/given';
import { getMap, TMAT } from '../../packages/game-core/src/index';

const id = process.argv[2] ?? 'meridian_island', here = fileURLToPath(new URL('.', import.meta.url)), map = getMap(id), T = map.terrain!, dir = mkdtempSync(join(tmpdir(), 'plan-'));
const water = new Float32Array(T.nx * T.nz);
for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) water[j * T.nx + i] = T.waterAt(T.x0 + i * T.cell, T.z0 + j * T.cell);
writeFileSync(join(dir, 'h.f32'), Float32Array.from(T.h));
writeFileSync(join(dir, 'w.f32'), water);
writeFileSync(join(dir, 'm.u8'), Uint8Array.from(T.m));
const r = (v: number): number => Math.round(v * 100) / 100;
writeFileSync(join(dir, 'map.json'), JSON.stringify({
  nx: T.nx, nz: T.nz, cell: T.cell, x0: T.x0, z0: T.z0, sea: T.seaY, mats: TMAT, lines: map.lines, features: map.features,
  boxes: map.boxes.filter((b) => !['invisible', 'chainlink', 'rail'].includes(b.vis ?? '') && (b.max.x - b.min.x) * (b.max.z - b.min.z) > 0.6)
    .map((b) => [r(b.min.x), r(b.min.z), r(b.max.x), r(b.max.z), r(b.min.y), r(b.max.y), b.vis, r(T.heightAt((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2))]),
  props: map.props.map((p) => [p.type, r(p.pos.x), r(p.pos.z), r(p.pos.y), p.scale ?? 1]),
}));
const out = join(here, '../../apps/game-client/public/assets/maps');
let bad = 0;
for (const s of ['plan.py', 'chart.py']) bad ||= spawnSync(process.env.PYTHON ?? 'python3', [join(here, s), dir, join(out, id)], { stdio: 'inherit' }).status ?? 1;
if (process.env.KEEP) console.log(dir);
else rmSync(dir, { recursive: true });
process.exit(bad);
