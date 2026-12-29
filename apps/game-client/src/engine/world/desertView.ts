/**
 * What one sees of Paper Wings' two machines besides the sand that lies about (drawn like every moving part): the front of dust, from
 * the wall on the horizon until nobody sees farther than a room, and the engine: its fan, its flame, the lamps before it runs, the sand
 * it tears along and the clear lane it cuts (documentation/maps/PAPER_WINGS.md section 3).
 */
import { Color3, Matrix, MeshBuilder, StandardMaterial, type Mesh, type Scene, type TransformNode } from '../babylon';
import { dustSight, zoneAt, type FrontDef, type JetDef, type Machines, type MapDef, type Vec3 } from '@frontline/game-core';
import type { Atmosphere } from '../atmosphere';
import { CELL, type PuffSystem } from '../puffs';
import { worldLight } from './worldLight';

const OFF = new Color3(0.05, 0.03, 0.01), AMBER = new Color3(1, 0.52, 0.05);
/** Of what stands at the end of one's sight a thirtieth is left (worldLight.ts takes the way to the power of 1.35). */
const REACH = 3.4 ** (1 / 1.35);
/** The wall is so high (m), and comes so fast (m/s) from so close (m) as it breaks over the field. */
const WALL = 430, SPEED = 105, CLOSE = 45;
/** How fast an eye gets used to the dust of a room, and to the one outside (1/s). */
const STEP = 3.2;
const SAND = [0.79, 0.6, 0.39] as const;

export class DesertView {
  private readonly front: FrontDef;
  private readonly jet: JetDef;
  private readonly lamps: Mesh;
  private readonly lampMat: StandardMaterial;
  private readonly fan: TransformNode | null;
  private turn = 0;
  private roof = 0;
  private due = 0;

  constructor(scene: Scene, private readonly map: MapDef, place: (p: { type: string; pos: Vec3; rotY: number }) => { node: TransformNode } | null, root: TransformNode) {
    this.front = map.machines!.find((d): d is FrontDef => d.kind === 'front')!;
    this.jet = map.machines!.find((d): d is JetDef => d.kind === 'jet')!;
    const { lane } = this.jet, stand = map.props.find((p) => p.type === 'jet_stand')!.pos;
    // (its fan sits a hand's breadth inside the cowling, 2.55 m up: blender/generators/wings.py)
    this.fan = place({ type: 'jet_fan', pos: { x: stand.x, y: stand.y + 2.55, z: stand.z + 1.62 }, rotY: 0 })?.node ?? null;
    const mat = (this.lampMat = new StandardMaterial('jet_lamp', scene));
    mat.disableLighting = true;
    mat.emissiveColor = OFF.clone();
    this.lamps = MeshBuilder.CreateCylinder('jet_lamps', { height: 0.21, diameterTop: 0.135, diameterBottom: 0.18, tessellation: 12 }, scene);
    this.lamps.material = mat;
    const posts = map.props.filter((p) => p.type === 'jet_beacon'), at = new Float32Array(posts.length * 32);
    posts.flatMap((p) => [-0.16, 0.16].map((x) => Matrix.Translation(p.pos.x + x, p.pos.y + 2.155, p.pos.z))).forEach((q, i) => q.copyToArray(at, i * 16));
    this.lamps.thinInstanceSetBuffer('matrix', at, 16, true);
    this.lamps.parent = root;
    this.lamps.isPickable = false;
    worldLight.fogRoom = { min: [lane.min.x, lane.min.y - 2, lane.min.z], max: [lane.max.x, lane.max.y, lane.max.z], k: 0, col: [0, 0, 0] };
  }

  update(dt: number, m: Machines | null, eye: Vec3, air: Atmosphere, puffs: PuffSystem): void {
    const f = m?.front(), e = m?.engine();
    if (!f || !e) return;
    // ---- dust: under a roof one sees farther, and one's eye takes a moment to get used to it
    const inside = zoneAt(this.map, eye)?.indoor ? 1 : 0;
    this.roof += (inside - this.roof) * Math.min(1, dt * STEP);
    const { k } = f, out = 1 / dustSight(this.front, k, false), within = 1 / dustSight(this.front, k, true), clear = (1 - k) / 90;
    const s = this.front.secs, left = f.phase === 'seen' ? f.left + s.rise : f.phase === 'rise' ? f.left : 0;
    air.dust(k, k > 0 ? REACH * Math.max(0, out + (within - out) * this.roof - clear) : 0, left > 0 ? Math.min(1, (s.seen + s.rise - left) / 4) : k, WALL / (CLOSE + SPEED * left));
    // ---- the engine
    this.turn = (this.turn + dt * e.run * 26) % (Math.PI * 2);
    if (this.fan) this.fan.rotation.z = this.turn;
    const warns = e.phase !== 'off';
    this.lampMat.emissiveColor.copyFrom(warns && Math.sin(m!.clock * 13) > -0.2 ? AMBER : OFF);
    worldLight.fogRoom!.k = -Math.min(1, e.k * 1.4);
    if (e.k > 0.02 && dt > 0) this.blow(dt, e.k, e.phase === 'light', k, puffs);
  }

  /** Flame at the nozzle and sand along the lane: thicker at its edges, where the storm stands beside it. */
  private blow(dt: number, k: number, lights: boolean, dust: number, puffs: PuffSystem): void {
    const r = Math.random, { lane } = this.jet, top = lane.max.z, light = worldLight.sky;
    this.due += dt * (14 + 52 * k + 46 * dust * k);
    for (; this.due > 1; this.due--) {
      const v = 9 + 15 * k, side = r() < 0.5 ? -1 : 1, edge = r() < 0.35 + 0.4 * dust, z = top - 1 - r() ** 1.4 * (top - lane.min.z - 4);
      puffs.add({
        x: edge ? side * (lane.max.x + (r() - 0.35) * 0.9) : (r() - 0.5) * 2 * lane.max.x, y: 0.15 + (edge ? r() * 2.6 * (0.4 + 0.6 * dust) : r() * 0.5), z,
        vx: edge ? side * r() * 1.6 : 0, vy: 0.3 + r() * 1.1, vz: -v * (0.6 + 0.5 * r()), drag: 0.7, rise: 0.25,
        life: 0.7 + r() * 0.8, s0: 0.4 + r() * 0.4, s1: 1.7 + r() * 1.7, cell: r() < 0.5 ? CELL.wisp : r() < 0.5 ? CELL.dirt : CELL.billow,
        r: SAND[0], g: SAND[1], b: SAND[2], a: (edge ? 0.3 : 0.16) * (0.4 + 0.6 * k), sun: 1, soft: 0.4, ground: 0,
      });
      if (r() < 0.75) {
        const hot = lights ? 1.6 : 1.1;
        puffs.add({
          x: (r() - 0.5) * 0.4, y: 2.55 + (r() - 0.5) * 0.4, z: top + 0.3, vx: (r() - 0.5) * 1.2, vy: (r() - 0.5) * 1.2, vz: -(16 + 16 * k), drag: 1.2, rise: 0,
          life: (0.09 + 0.1 * r()) * (lights ? 1.7 : 1), s0: 0.75, s1: lights ? 1.5 : 0.45, cell: r() < 0.5 ? CELL.flame : CELL.fire, r: 1, g: 0.62, b: 0.34, a: 0.42 * (light > 0.3 ? 0.75 : 0.5), heat: hot, cool: 5, add: 1, lit: 0, soft: 0.2,
        });
      }
    }
  }

  dispose(): void {
    this.lamps.dispose();
    this.lampMat.dispose();
    worldLight.fogRoom = null;
  }
}
