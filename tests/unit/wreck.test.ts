/** What broken things look like: the geometry behind engine/wreck, which needs no graphics card. */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { describe, expect, it } from 'vitest';
import { breakPlan, buildCollision, Destruction, getMap, MapBuilder, MATERIALS, type MapDef, type MaterialId, type Thing, type Vec3 } from '@frontline/game-core';
import { Matrix, Mesh, Scene, VertexBuffer, VertexData } from '../../apps/game-client/src/engine/babylon';
import type { PieceSurface } from '../../apps/game-client/src/engine/libraryRenderer';
import { bakeOwn, turned } from '../../apps/game-client/src/engine/winding';
import { faceBits, FACES } from '../../apps/game-client/src/engine/world/layout';
import { BREAK_MATS, SURFACES } from '../../apps/game-client/src/engine/world/materialTable';
import { RoofMap } from '../../apps/game-client/src/engine/world/roof';
import { brokenLook, SHATTER } from '../../apps/game-client/src/engine/wreck/looks';
import { breakPanel, rnd, type PanelIn, type PanelLook, type PanelStyle, type Soup } from '../../apps/game-client/src/engine/wreck/panel';
import { breakModel } from '../../apps/game-client/src/engine/wreck/parts';
import { Shape } from '../../apps/game-client/src/engine/wreck/shape';

const mapOf = (m: MapBuilder): MapDef =>
  ({ id: 'site', name: 'site', subtitle: '', lore: '', boxes: m.boxes, containers: [], props: m.props, lights: [], spawns: m.spawns, zones: [], volumes: m.volumes, capture: [], bounds: { min: { x: -20, y: -1, z: -20 }, max: { x: 20, y: 30, z: 20 } }, killY: -10, waterY: -100, variants: {}, hotspots: [] }) as unknown as MapDef;

// ------------------------------------------------------------------------------------ walls and panes
/** A panel 4 × 3 m with a hole of 3 × 3 cells in it. */
function panel(look: PanelLook, T: number, o: Partial<PanelIn> = {}): PanelIn {
  const nu = 16, nv = 12, mask = new Uint8Array(nu * nv);
  for (let v = 5; v < 8; v++) for (let u = 7; u < 10; u++) mask[v * nu + u] = 1;
  return { U: 4, V: 3, T, nu, nv, mask, u0: 3.2, v0: 0, scale: 0.4, seed: 7, look, push: null, soot: [0, 0], coarse: 1, ...o };
}

/** Is there a face over this place, looking straight through the panel? */
function covered(s: Soup, u: number, v: number): boolean {
  for (let t = 0; t < s.idx.length; t += 3) {
    const [a, b, c] = [s.idx[t]! * 3, s.idx[t + 1]! * 3, s.idx[t + 2]! * 3], P = s.pos;
    const side = (i: number, j: number) => (P[j]! - P[i]!) * (v - P[i + 1]!) - (P[j + 1]! - P[i + 1]!) * (u - P[i]!);
    const p = side(a, b), q = side(b, c), r = side(c, a);
    if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0)) return true;
  }
  return false;
}

const THING = (mat: MaterialId, over: Partial<Thing> = {}): Thing => ({ id: 0, kind: 'wall', mat, thin: 2, ...over }) as Thing;
const LOOKS: [string, MaterialId, string, number][] = [
  ['concrete', 'concrete', 'concrete_wall', 0.3], ['brick', 'brick', 'brick', 0.3], ['planks', 'wood', 'crate', 0.1], ['drywall', 'plaster', 'plaster', 0.12],
  ['sheet metal', 'sheet', 'corrugated', 0.12], ['glass', 'glass', 'glass', 0.1], ['wire mesh', 'wire', 'chainlink', 0.04],
];

describe('broken walls', () => {
  for (const [name, mat, vis, T] of LOOKS)
    it(`${name}: open where the simulation says it is open, closed where it stands`, () => {
      const { look } = brokenLook(THING(mat), vis, T), p = panel(look, T), g = breakPanel(p);
      const all = [g.low, g.high, ...g.rim, ...g.core.values()];
      for (const s of all) {
        expect(s.idx.every((i) => i >= 0 && i < s.corners)).toBe(true);
        expect([s.pos, s.nrm, s.at, s.shade].every((l) => l.every(Number.isFinite))).toBe(true);
        expect([s.pos.length, s.nrm.length, s.at.length]).toEqual([s.corners * 3, s.corners * 3, s.corners * 2]);
        // splinters, bars and curled metal stand out a little, nothing flies about
        for (let i = 0; i < s.pos.length; i += 3) {
          expect(s.pos[i]!).toBeGreaterThan(-0.05);
          expect(s.pos[i]!).toBeLessThan(p.U + 0.05);
          expect(Math.abs(s.pos[i + 2]! - T / 2)).toBeLessThan(T / 2 + 0.6);
        }
      }
      const du = p.U / p.nu, dv = p.V / p.nv;
      // the middle of the hole: nothing in the way (a bar may cross concrete, so three places count)
      const hole = [[8.5, 6.5], [8.2, 6.8], [8.8, 6.2]].filter(([u, v]) => all.every((s) => !covered(s, u! * du, v! * dv)));
      expect(hole.length, 'free places in the hole').toBeGreaterThan(0);
      // two cells away from it the faces are whole (wire mesh is drawn with a picture, too)
      for (const [u, v] of [[2.5, 2.5], [13.5, 9.5], [8.5, 1.5], [4.4, 6.5], [12.6, 6.5]]) expect(covered(g.low, u! * du, v! * dv) || covered(g.high, u! * du, v! * dv), `${u}, ${v}`).toBe(true);
    });

  it('the same hole always looks the same: everybody in a match sees one wall', () => {
    for (const [, mat, vis, T] of LOOKS) {
      const p = panel(brokenLook(THING(mat), vis, T).look, T), a = breakPanel(p), b = breakPanel({ ...p, mask: p.mask.slice() });
      expect(b.low.pos).toEqual(a.low.pos);
      expect([...b.core.values()].map((s) => s.pos)).toEqual([...a.core.values()].map((s) => s.pos));
    }
  });

  it('keeps to its budget: a wall shot to a sieve costs no more than a few thousand triangles', () => {
    for (const [name, mat, vis, T] of LOOKS) {
      const p = panel(brokenLook(THING(mat), vis, T).look, T);
      for (let i = 0; i < p.mask.length; i++) p.mask[i] = rnd(i, 3, 5) < 0.4 ? 1 : 0;
      const n = (q: PanelIn) => { const g = breakPanel(q); return [g.low, g.high, ...g.rim, ...g.core.values()].reduce((k, s) => k + s.idx.length / 3, 0); };
      const fine = n(p), coarse = n({ ...p, coarse: 2 });
      expect(fine, name).toBeLessThan(26000);
      expect(coarse, `${name} on phones`).toBeLessThanOrEqual(fine);
    }
  });

  it('knows how every material breaks, and has a surface for each broken face', () => {
    const styles = new Set<PanelStyle>();
    for (const mat of Object.keys(MATERIALS) as MaterialId[]) {
      const b = brokenLook(THING(mat), 'concrete', 0.2);
      styles.add(b.look.style);
      expect(SHATTER[mat], mat).toBeTruthy();
      expect(SHATTER[mat].bits.length, mat).toBeGreaterThan(0);
      if (b.look.core !== 'core_glass' && b.look.core !== 'concrete') expect(SURFACES[b.look.core], `${mat}: ${b.look.core}`).toBeTruthy();
      if (/^core_/.test(b.look.core)) expect(BREAK_MATS).toContain(b.look.core);
    }
    expect([...styles].sort()).toEqual(['courses', 'mesh', 'pane', 'planks', 'skins', 'solid']);
  });
});

// ------------------------------------------------------------------------------------ furniture
/** A cupboard: a box with a smaller one (a door) before it. */
function cupboard(): PieceSurface[] {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
      const b = pos.length / 3, u = (a + 1) % 3, v = (a + 2) % 3, lo = [x0, y0, z0], hi = [x1, y1, z1];
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[a] = s ? hi[a]! : lo[a]!;
        p[u] = i ? hi[u]! : lo[u]!;
        p[v] = j ? hi[v]! : lo[v]!;
        n[a] = s ? 1 : -1;
        pos.push(...p);
        nrm.push(...n);
      }
      idx.push(...(s ? [b, b + 2, b + 1, b, b + 3, b + 2] : [b, b + 1, b + 2, b, b + 2, b + 3]));
    }
  };
  box(-0.5, 0, -0.25, 0.5, 1.8, 0.25);
  box(-0.45, 0.1, 0.25, 0.45, 1.7, 0.29);
  return [{ material: {} as never, geo: { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: null, col: null, idx } }];
}

describe('broken furniture', () => {
  it('comes apart into pieces that together are still the whole thing', () => {
    const list = cupboard(), b = breakModel(list, 9, 5, 900), twin = breakModel(list, 9, 5, 900);
    expect(b.parts.length).toBeGreaterThan(4);
    expect(b.parts.length).toBeLessThanOrEqual(12);
    expect(b.corners / 3).toBeLessThan(2400);
    // same size as before, standing on the same floor
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const s of b.skins)
      b.parts.forEach((p, k) => {
        for (let i = s.first[k]!; i < s.first[k + 1]!; i++) [p.c.x, p.c.y, p.c.z].forEach((c, j) => { const v = c + s.rel[i * 3 + j]!; expect(Number.isFinite(v)).toBe(true); lo[j] = Math.min(lo[j]!, v); hi[j] = Math.max(hi[j]!, v); });
      });
    [[-0.5, 0.5], [0, 1.8], [-0.25, 0.29]].forEach(([a, z], j) => {
      expect(Math.abs(lo[j]! - a!), `axis ${j}`).toBeLessThan(0.06);
      expect(Math.abs(hi[j]! - z!), `axis ${j}`).toBeLessThan(0.06);
    });
    expect(twin.parts.map((p) => p.c.asArray())).toEqual(b.parts.map((p) => p.c.asArray()));
  });

  it('a ray meets the model where its surface is, not where its box is', () => {
    const list = cupboard(), shape = new Shape(list);
    const front = shape.ray({ x: 0, y: 1, z: 3 }, { x: 0, y: 0, z: -1 }, 9)!;
    expect(front.t).toBeCloseTo(3 - 0.29, 4);
    expect(front.n.z).toBeCloseTo(1, 4);
    expect(shape.ray({ x: 0.48, y: 1, z: 3 }, { x: 0, y: 0, z: -1 }, 9)!.t).toBeCloseTo(2.75, 4);
    expect(shape.ray({ x: 0, y: 1.9, z: 3 }, { x: 0, y: 0, z: -1 }, 9)).toBeNull();
    // against every triangle one by one, from all sides
    const T = list[0]!.geo;
    const slow = (o: Vec3, d: Vec3): number => {
      let best = 20;
      for (let t = 0; t < T.idx.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => T.pos[T.idx[t + k]! * 3 + j]!)), u = b!.map((v, j) => v - a![j]!), v = c!.map((w, j) => w - a![j]!), D = [d.x, d.y, d.z], O = [o.x, o.y, o.z].map((w, j) => w - a![j]!);
        const x = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!], dot = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
        const P = x(D, v), det = dot(u, P);
        if (Math.abs(det) < 1e-9) continue;
        const Q = x(O, u), s = dot(O, P) / det, r = dot(D, Q) / det, w = dot(v, Q) / det;
        if (s >= 0 && r >= 0 && s + r <= 1 && w > 1e-5 && w < best) best = w;
      }
      return best;
    };
    let hits = 0;
    for (let k = 0; k < 400; k++) {
      const a = rnd(k, 1, 3) * 6.28, h = rnd(k, 2, 3) * 3 - 0.5, o = { x: Math.sin(a) * 4, y: h, z: Math.cos(a) * 4 }, to = { x: rnd(k, 3, 3) - 0.5, y: rnd(k, 4, 3) * 1.8, z: rnd(k, 5, 3) * 0.5 - 0.25 };
      const l = Math.hypot(to.x - o.x, to.y - o.y, to.z - o.z), d = { x: (to.x - o.x) / l, y: (to.y - o.y) / l, z: (to.z - o.z) / l };
      const t = shape.ray(o, d, 20)?.t ?? 20;
      expect(t).toBeCloseTo(slow(o, d), 3);
      if (t < 20) hits++;
    }
    expect(hits).toBeGreaterThan(300);
  });
});

describe('corner order of loaded models', () => {
  it('parts that share one list of corners all end the right way round, mirrored or not', () => {
    const scene = new Scene(new NullEngine()), shared = [0, 1, 2, 0, 2, 3];
    const make = (name: string) => {
      const m = new Mesh(name, scene), d = new VertexData();
      d.positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
      d.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
      d.indices = shared;
      d.applyToMesh(m);
      m.sideOrientation = 0; // the note the glTF loader makes
      return m;
    };
    const a = make('a'), b = make('b'), c = make('c');
    bakeOwn(a, Matrix.Scaling(-1, 1, 1));
    bakeOwn(b, Matrix.Scaling(1, 1, -1));
    bakeOwn(c, Matrix.Translation(0, 2, 0));
    expect(shared, 'the shared list itself is left alone').toEqual([0, 1, 2, 0, 2, 3]);
    for (const m of [a, b, c]) {
      const P = m.getVerticesData(VertexBuffer.PositionKind)!, N = m.getVerticesData(VertexBuffer.NormalKind)!, I = m.getIndices()!;
      for (let t = 0; t < I.length; t += 3) {
        const [i, j, k] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3], u = [0, 1, 2].map((q) => P[j + q]! - P[i + q]!), v = [0, 1, 2].map((q) => P[k + q]! - P[i + q]!);
        const z = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        expect(z[0]! * N[i]! + z[1]! * N[i + 1]! + z[2]! * N[i + 2]!, m.name).toBeLessThan(0);
      }
    }
    expect([...turned([1, 2, 3, 4, 5, 6])]).toEqual([1, 3, 2, 4, 6, 5]);
    scene.getEngine().dispose();
  });
});

// ------------------------------------------------------------------------------------ rain and edges
describe('surroundings of a hole', () => {
  const hut = () => {
    const m = new MapBuilder();
    m.box(-20, -0.5, -20, 20, 0, 20, 'asphalt', 'asphalt');
    m.box(-3, 0, -3, 3, 3, -2.8, 'corrugated', 'metal');
    m.box(-3, 0, 2.8, 3, 3, 3, 'corrugated', 'metal');
    m.box(-3, 3, -3, 3, 3.1, 3, 'corrugated', 'metal');
    return mapOf(m);
  };

  it('rain comes in through a hole in the roof, and stays out again in the next match', () => {
    const map = hut(), world = buildCollision(map), roof = new RoofMap(map), was = roof.top.slice(), pic = roof.data.slice();
    const at = (x: number, z: number) => roof.top[Math.floor((z + 20) / 0.25) * roof.width + Math.floor((x + 20) / 0.25)]!;
    expect(at(0.1, 0.1)).toBeCloseTo(3.1, 5);
    expect(at(6, 6)).toBeCloseTo(0, 5);
    expect(roof.restore(), 'nothing to put right yet').toBe(false);
    const d = new Destruction(map, world);
    for (let i = 0; i < 4; i++) d.burst('rocket', { x: 0.1, y: 3.4, z: 0.1 }, '');
    for (let i = 0; i < 240; i++) d.tick(1 / 60);
    roof.refit(world, { min: { x: -4, y: 0, z: -4 }, max: { x: 4, y: 4, z: 4 } });
    expect(at(0.1, 0.1), 'the hole').toBeLessThan(1.5);
    expect(at(6, 6), 'away from it').toBeCloseTo(0, 5);
    expect(roof.restore()).toBe(true);
    expect(roof.top).toEqual(was);
    expect(roof.data).toEqual(pic);
  });

  it('a wall edge is worn only where it is free: beside a door, not above it', () => {
    const m = new MapBuilder();
    m.box(-20, -0.5, -20, 20, 0, 20, 'asphalt', 'asphalt');
    m.box(-3, 0, 0, 0, 3, 0.3, 'concrete', 'concrete'); // a wall, a door 1 m wide and 2 m high, the lintel over it
    m.box(0, 2, 0, 1, 3, 0.3, 'concrete', 'concrete');
    m.box(1, 0, 0, 4, 3, 0.3, 'concrete', 'concrete');
    const map = mapOf(m), bits = faceBits(map), n = map.boxes.length * 6, front = FACES.indexOf('-z');
    const part = [...bits.subarray(0, n)].filter((b) => b & 64).length;
    expect(bits.length, 'four more bytes for every face with a part').toBe(n + part * 4);
    let k = n;
    const runs = new Map<number, number[]>();
    for (let i = 0; i < n; i++) if (bits[i]! & 64) (runs.set(i, [...bits.subarray(k, k + 4)]), (k += 4));
    const left = runs.get(6 + front)!, right = runs.get(18 + front)!;
    expect(left, 'the wall left of the door').toBeTruthy();
    expect(right, 'the wall right of it').toBeTruthy();
    // free from the floor to two thirds of the height, on the side of the door only
    for (const r of [left, right]) {
      const free = [[r[0]!, r[1]!], [r[2]!, r[3]!]].filter(([a, b]) => b! > a!);
      expect(free.some(([a, b]) => a! < 8 && Math.abs(b! / 255 - 2 / 3) < 0.05), String(r)).toBe(true);
    }
  });

  it('every breakable thing of every map has a look', () => {
    for (const id of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook', 'meridian_island']) {
      const map = getMap(id), plan = breakPlan(map), seen = new Set<string>();
      for (let i = 0; i < map.boxes.length; i += id === 'meridian_island' ? 7 : 1) {
        const n = plan.idOf(map.boxes[i]!), t = n >= 0 ? plan.thing(n) : undefined;
        if (!t || t.kind === 'object' || seen.has(`${t.mat} ${map.boxes[i]!.vis}`)) continue;
        seen.add(`${t.mat} ${map.boxes[i]!.vis}`);
        const b = brokenLook(t, map.boxes[i]!.vis, 0.2);
        expect(b.look.core === 'core_glass' || SURFACES[b.look.core] || ['chainlink', 'grate', 'invisible'].includes(b.look.core), `${id}: ${t.mat} ${b.look.core}`).toBeTruthy();
      }
      expect(seen.size, id).toBeGreaterThan(id === 'last_train' ? 2 : 4);
    }
  });
});
