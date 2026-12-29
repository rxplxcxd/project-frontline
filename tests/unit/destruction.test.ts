import { describe, expect, it } from 'vitest';
import {
  BLASTS, breakPlan, buildCollision, cellBox, createMoveState, Destruction, emptyInput, getMap, MAP_LIST, MapBuilder, Match, MATERIALS, packCells, selectScenario, stepMovement, traceShot, unpackCells,
  type Box, type BreakEvent, type CollisionWorld, type MapDef, type SurfaceMaterial, type Thing, type Vec3, type VisualMat,
} from '@frontline/game-core';

const DT = 1 / 60;

function mapOf(m: MapBuilder, id = 'site'): MapDef {
  return { id, name: id, subtitle: '', lore: '', boxes: m.boxes, containers: [], props: m.props, lights: [], spawns: m.spawns, zones: [], volumes: m.volumes, capture: [], bounds: { min: { x: -40, y: -1, z: -40 }, max: { x: 40, y: 30, z: 40 } }, killY: -10, waterY: -100, variants: {}, hotspots: [] } as unknown as MapDef;
}

/** A test ground: 60 × 60 m of tarmac and whatever `build` puts on it. */
function site(build: (m: MapBuilder) => void) {
  const m = new MapBuilder();
  m.box(-30, -0.5, -30, 30, 0, 30, 'asphalt', 'asphalt');
  build(m);
  const map = mapOf(m), world = buildCollision(map), d = new Destruction(map, world), ev: BreakEvent[] = [];
  d.emit = (e) => ev.push(e);
  const settle = (s = 4) => {
    for (let i = 0; i < s / DT; i++) d.tick(DT);
  };
  /** Fires `n` rounds the way a match does. */
  const shoot = (o: Vec3, to: Vec3, n: number, dmg = 27, pen = 0.55) => {
    const l = Math.hypot(to.x - o.x, to.y - o.y, to.z - o.z), dir = { x: (to.x - o.x) / l, y: (to.y - o.y) / l, z: (to.z - o.z) / l };
    for (let i = 0; i < n; i++) {
      const tr = traceShot(world, o, dir, 200, [], 'p', pen);
      d.begin();
      d.shot(o, dir, tr.dist, tr.struck, tr.passed, dmg, pen);
      d.end('shot', o, dir, 'p');
    }
  };
  return { map, world, d, ev, settle, shoot, thing: (i: number) => d.plan.thing(i)! };
}

const WALLS: [string, VisualMat, SurfaceMaterial, number][] = [
  ['glass', 'glass', 'glass', 0.1], ['plaster', 'plaster', 'concrete', 0.12], ['wood', 'crate', 'wood', 0.1], ['sheet', 'corrugated', 'metal', 0.12],
  ['brick', 'brick', 'concrete', 0.3], ['concrete', 'concrete', 'concrete', 0.3], ['steel', 'steel_dark', 'metal', 0.3],
];
const wall = (vis: VisualMat, mat: SurfaceMaterial, thick: number) => site((m) => void m.box(-4, 0, 5, 4, 3, 5 + thick, vis, mat, vis === 'glass' ? 1 : 0));
/** Square metres missing from a wall. */
const hole = (s: ReturnType<typeof site>, id: number) => {
  const st = s.d.states.get(id), t = s.thing(id);
  if (!st) return 0;
  const area = (t.max.x - t.min.x) * (t.max.y - t.min.y);
  return st.gone ? area : st.mask ? (st.mask.reduce((a, v) => a + v, 0) / (t.nu * t.nv)) * area : 0;
};

describe('materials', () => {
  it('sorts materials into light, medium and heavy as the design asks', () => {
    const tier = (t: string) => Object.values(MATERIALS).filter((m) => m.tier === t).map((m) => m.id);
    expect(tier('light')).toEqual(expect.arrayContaining(['glass', 'ceramic', 'wood', 'plaster', 'rope', 'wire', 'fabric', 'plastic', 'device', 'cardboard', 'plant']));
    expect(tier('medium')).toEqual(expect.arrayContaining(['sheet', 'timber', 'vehicle', 'railing']));
    expect(tier('heavy')).toEqual(expect.arrayContaining(['brick', 'concrete', 'stone', 'steel']));
  });

  it('one magazine saws through glass, drywall, planks and sheet metal, not through masonry or steel', () => {
    const holes = Object.fromEntries(WALLS.map(([id, vis, mat, th]) => {
      const s = wall(vis, mat, th);
      expect(s.thing(1).mat).toBe(id);
      s.shoot({ x: 0.2, y: 1.6, z: 0 }, { x: 0.2, y: 1.3, z: 5 }, 30);
      return [id, hole(s, 1)];
    }));
    for (const id of ['glass', 'plaster', 'wood', 'sheet']) expect(holes[id], id).toBeGreaterThan(0.1);
    for (const id of ['brick', 'concrete', 'steel']) expect(holes[id], id).toBe(0);
  });

  it('hits needed: a window goes at once, a plank takes several, a brick two magazines, concrete never with a rifle', () => {
    const needed = (vis: VisualMat, mat: SurfaceMaterial, th: number, max: number) => {
      const s = wall(vis, mat, th);
      for (let n = 1; n <= max; n++) {
        s.shoot({ x: 0.2, y: 1.6, z: 0 }, { x: 0.2, y: 1.3, z: 5 }, 1);
        if (hole(s, 1) > 0) return n;
      }
      return Infinity;
    };
    expect(needed('glass', 'glass', 0.1, 9)).toBeLessThanOrEqual(5);
    expect(needed('crate', 'wood', 0.1, 30)).toBeGreaterThanOrEqual(5);
    expect(needed('corrugated', 'metal', 0.12, 60)).toBeGreaterThan(needed('crate', 'wood', 0.1, 30));
    expect(needed('brick', 'concrete', 0.3, 120)).toBeGreaterThan(40);
    expect(needed('concrete', 'concrete', 0.3, 400)).toBe(Infinity);
  });

  it('a hand grenade opens light walls, a launcher grenade brick, rockets concrete, charges steel', () => {
    const table: Record<string, Record<string, number>> = {};
    for (const [id, vis, mat, th] of WALLS) {
      table[id] = {};
      for (const k of ['frag', 'grenade40', 'rocket', 'charge'] as const) {
        const s = wall(vis, mat, th);
        s.d.blast({ x: 0, y: 1.2, z: 4.6 }, BLASTS[k], 'p');
        table[id][k] = Math.round(hole(s, 1) * 10) / 10;
      }
    }
    for (const id of ['glass', 'plaster', 'wood', 'sheet']) expect(table[id]!.frag, `${id} ${JSON.stringify(table)}`).toBeGreaterThan(0.7);
    for (const id of ['brick', 'concrete', 'steel']) expect(table[id]!.frag, `${id} ${JSON.stringify(table)}`).toBe(0);
    expect(table.brick!.grenade40, JSON.stringify(table)).toBeGreaterThan(0.2);
    expect(table.brick!.rocket).toBeGreaterThan(2);
    expect(table.concrete!.grenade40).toBe(0);
    expect(table.concrete!.charge).toBeGreaterThan(0.7);
    expect(table.steel!.rocket).toBe(0);
    expect(table.steel!.charge).toBeGreaterThan(0.2);
    // stronger explosives never do less, and nothing blows a whole street open
    for (const id of Object.keys(table)) {
      const t = table[id]!;
      expect(t.rocket).toBeGreaterThanOrEqual(t.grenade40!);
      expect(t.grenade40).toBeGreaterThanOrEqual(t.frag!);
    }
    // two rockets breach concrete
    const c = wall('concrete', 'concrete', 0.3);
    for (let i = 0; i < 2; i++) c.d.blast({ x: 0, y: 1.2, z: 4.7 }, BLASTS.rocket, 'p');
    expect(hole(c, 1)).toBeGreaterThan(0.7);
  });

  it('a knife cuts wood and glass, not steel; a runner goes through a pane, not through planks', () => {
    for (const [id, vis, mat, th] of WALLS) {
      const s = wall(vis, mat, th), eye = { x: 0.2, y: 1.5, z: 3.6 };
      for (let i = 0; i < 4; i++) s.d.strike(eye, { x: 0, y: 0, z: 1 }, 2.1, 55, 'p');
      if (['glass', 'plaster', 'wood'].includes(id)) expect(hole(s, 1), id).toBeGreaterThan(0.1);
      else expect(hole(s, 1), id).toBe(0);
      const r = wall(vis, mat, th);
      expect(r.d.bump({ x: 0.2, y: 0, z: 4.6 }, 1.8, 0, 1, 7.7, 'p'), id).toBe(id === 'glass');
    }
  });
});

describe('breaking', () => {
  it('leaves a real opening: bullets and people pass, the rest of the wall still stands', () => {
    const s = wall('crate', 'wood', 0.1);
    s.d.blast({ x: 0, y: 0.8, z: 4.6 }, BLASTS.frag, 'p');
    s.settle();
    expect(traceShot(s.world, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 20, [], 'p', 0).struck).toHaveLength(0);
    expect(traceShot(s.world, { x: 3.7, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 20, [], 'p', 0).struck).toHaveLength(1);
    const p = createMoveState({ x: 0, y: 0, z: 2 });
    for (let i = 0; i < 90; i++) stepMovement(p, { ...emptyInput(), fwd: 1, yaw: 0 }, DT, s.world);
    expect(p.pos.z).toBeGreaterThan(6.5);
  });

  it('a pane shows cracks first and then falls, one sheet at a time', () => {
    const s = site((m) => void m.box(-4, 0.9, 5, 4, 2.3, 5.06, 'glass', 'glass', 1));
    s.shoot({ x: 0, y: 1.6, z: 0 }, { x: 0.5, y: 1.6, z: 5 }, 1);
    expect(s.ev.map((e) => e.t)).toEqual(['crack']);
    s.shoot({ x: 0, y: 1.6, z: 0 }, { x: 0.5, y: 1.6, z: 5 }, 3);
    const b = s.ev.filter((e) => e.t === 'break');
    expect(b).toHaveLength(1);
    expect(s.d.isGone(1)).toBe(false);
    expect(s.thing(1).kind).toBe('pane');
  });

  it('what loses its footing comes down, a small hole brings down nothing', () => {
    const s = wall('brick', 'concrete', 0.3), t = s.thing(1);
    // a breach in the middle
    s.d.blast({ x: 0, y: 1, z: 4.7 }, BLASTS.rocket, 'p');
    s.settle();
    const st = s.d.states.get(1)!;
    expect(st.gone).toBe(false);
    const missing = st.mask!.reduce((a, v) => a + v, 0);
    expect(missing).toBeGreaterThan(8);
    expect(missing).toBeLessThan(t.nu * t.nv * 0.6);
    // cut the foot along its whole length: everything above falls
    for (const x of [-3.5, -2, 2, 3.5]) s.d.blast({ x, y: 0.2, z: 4.75 }, BLASTS.rocket, 'p');
    s.settle();
    expect(st.gone).toBe(true);
    expect(s.d.rubble.size).toBeGreaterThan(0);
    for (const r of s.d.rubble.values()) expect(r.max.y - r.min.y).toBeLessThanOrEqual(1.06);
  });

  /** A hut: four walls 6 × 6 m, a floor slab as roof, optional storey on top. */
  const hut = (vis: VisualMat, mat: SurfaceMaterial, storeys = 1) => site((m) => {
    for (let k = 0; k < storeys; k++) {
      const y = k * 3.2;
      m.box(-3, y, -3, 3, y + 3, -2.7, vis, mat);
      m.box(-3, y, 2.7, 3, y + 3, 3, vis, mat);
      m.box(-3, y, -2.7, -2.7, y + 3, 2.7, vis, mat);
      m.box(2.7, y, -2.7, 3, y + 3, 2.7, vis, mat);
      m.box(-3, y + 3, -3, 3, y + 3.2, 3, 'concrete', 'concrete');
    }
  });

  it('a building stands as built, survives one lost wall and comes down when its walls are gone', () => {
    const s = hut('brick', 'concrete', 2);
    // nobody touches it: nothing moves, even when everything is looked at
    for (let i = 1; i <= 10; i++) (s.d as unknown as { due: Map<number, { at: number; by: string }> }).due.set(i, { at: 0, by: '' });
    s.settle();
    expect(s.ev).toEqual([]);
    const breach = (x: number, z: number) => {
      for (const o of [-2, 0, 2]) for (const y of [0.4, 1.6, 2.6]) s.d.blast({ x: x || o, y, z: z || o }, BLASTS.rocket, 'p');
      s.settle();
    };
    breach(0, -3.3);
    expect(s.d.isGone(1)).toBe(true);
    const roof = s.d.states.get(5);
    expect(roof?.gone ?? false).toBe(false);
    breach(0, 3.3);
    breach(-3.3, 0);
    breach(3.3, 0);
    s.settle(8);
    // ground floor walls gone: the ceiling and the storey above are down
    expect(s.d.isGone(5)).toBe(true);
    for (const i of [6, 7, 8, 9, 10]) expect(s.d.isGone(i), `part ${i}`).toBe(true);
    expect(s.d.calm).toBe(true);
    expect(s.d.rubble.size).toBeGreaterThan(1);
  });

  it('falling masonry hurts whoever stands under it, and is the doing of whoever took its support away', () => {
    const s = hut('brick', 'concrete');
    const hits: { id: string; dmg: number; by: string }[] = [];
    s.d.bodies = { each: (f) => f('v', { x: 0, y: 0, z: 0 }, 1.8), crush: (id, dmg, by) => void hits.push({ id, dmg, by }) };
    for (const [x, z] of [[-3.3, 0], [3.3, 0], [0, -3.3], [0, 3.3]] as const) for (const o of [-2, 0, 2]) for (const y of [0.4, 1.6, 2.6]) s.d.blast({ x: x || o, y, z: z || o }, BLASTS.rocket, 'p');
    s.settle(8);
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.max(...hits.map((h) => h.dmg))).toBeGreaterThan(30);
    expect([...new Set(hits.map((h) => h.by))]).toEqual(['p']);
  });
});

describe('pieces', () => {
  const crates = () => site((m) => {
    m.box(-0.6, 0, 4.4, 0.6, 1.2, 5.6, 'crate', 'wood');
    m.box(-0.6, 1.2, 4.4, 0.6, 2.4, 5.6, 'crate', 'wood');
  });
  it('a stack falls when its lower crate breaks', () => {
    const s = crates();
    s.shoot({ x: 0, y: 0.6, z: 0 }, { x: 0, y: 0.6, z: 5 }, 40);
    s.settle();
    expect(s.d.isGone(1)).toBe(true);
    const top = s.d.states.get(2);
    // broken by the fall, or lying on the ground
    expect(top && (top.gone || (top.pose && top.pose.y < 0.05))).toBeTruthy();
    if (!top!.gone) expect(s.world.groundHeight(0, 5, 3)).toBeLessThan(1.4);
  });

  it('a blast throws what it cannot break, away from itself and never through a wall', () => {
    const s = site((m) => {
      m.box(-0.5, 0, 4.5, 0.5, 0.9, 5.5, 'steel_dark', 'metal').breaks = 'sheet';
      m.box(-3, 0, 7, 3, 3, 7.3, 'concrete', 'concrete');
    });
    const t = s.thing(1);
    expect(t.kind).toBe('object');
    t.mass = 60;
    t.hp = 2000;
    s.d.blast({ x: 0, y: 0.2, z: 3.4 }, BLASTS.frag, 'p');
    const mv = s.ev.find((e) => e.t === 'moved');
    expect(mv?.t === 'moved' && mv.to.z).toBeGreaterThan(5.2);
    const b = s.d.boundsNow(t);
    expect(b.max.z).toBeLessThanOrEqual(7.01);
  });

  it('barrels set each other off, a moment apart', () => {
    const s = site((m) => {
      for (let i = 0; i < 4; i++) m.props.push({ type: 'barrel', pos: { x: i * 1.1, y: 0, z: 5 }, rotY: 0 } as never);
    });
    const people: string[] = [];
    s.d.onBurst = (k) => people.push(k);
    s.shoot({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0.5, z: 5 }, 8);
    s.settle(2);
    const bursts = s.ev.filter((e) => e.t === 'burst');
    expect(bursts).toHaveLength(4);
    expect(people).toEqual(['barrel', 'barrel', 'barrel', 'barrel']);
  });

  it('a cable shot through is gone for good', () => {
    const s = site((m) => void m.zipline({ x: -10, y: 6, z: 5 }, { x: 10, y: 3, z: 5 }));
    const v = s.world.volumes.length;
    expect(v).toBe(1);
    const line = s.d.plan.lines()[0]!;
    expect(line.mat).toBe('rope');
    s.shoot({ x: 0, y: 4.5 - 20.2 * 0.012, z: 0 }, { x: 0, y: 4.5 - 20.2 * 0.012, z: 5 }, 3);
    expect(s.d.isGone(line.id)).toBe(true);
    expect(s.world.volumes).toHaveLength(0);
  });
});

/** Everything solid, as sorted text: two worlds with the same text behave the same. */
const solid = (w: CollisionWorld): string => {
  const seen = new Set<Box>();
  return w.query(-3000, -100, -3000, 3000, 300, 3000, []).filter((b) => !seen.has(b) && seen.add(b)).map((b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => v.toFixed(3)).join(' ')).sort().join('\n');
};

describe('network', () => {
  it('cells travel as short runs', () => {
    expect(packCells([5, 3, 4, 9])).toEqual([3, 3, 9, 1]);
    expect(unpackCells([3, 3, 9, 1])).toEqual([3, 4, 5, 9]);
  });

  for (const id of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'] as const)
    it(`${id}: a player who only gets the events, and one who joins late, stand in the same world`, () => {
      const map = getMap(id), a = buildCollision(map), b = buildCollision(map), c = buildCollision(map);
      const srv = new Destruction(map, a), cli = new Destruction(map, b, false), late = new Destruction(map, c, false);
      const wire: string[] = [];
      srv.emit = (e) => wire.push(JSON.stringify(e));
      const rnd = random(7);
      for (let i = 0; i < 60; i++) {
        const t = pick(srv, rnd);
        srv.blast(near(t, rnd), BLASTS[(['frag', 'grenade40', 'rocket', 'charge'] as const)[i % 4]!], 'p');
        for (let k = 0; k < 90; k++) srv.tick(DT);
      }
      for (let k = 0; k < 600; k++) srv.tick(DT);
      expect(srv.calm).toBe(true);
      for (const w of wire) cli.apply(JSON.parse(w) as BreakEvent);
      late.load(JSON.parse(JSON.stringify(srv.snapshot())));
      expect(wire.length).toBeGreaterThan(60);
      expect(solid(b)).toBe(solid(a));
      expect(solid(c)).toBe(solid(a));
      // the map itself is shared by all matches and stays as it was
      expect(solid(buildCollision(map))).not.toBe(solid(a));
      expect(map.boxes.some((x) => x.flags & 64)).toBe(false);
    }, 60_000);
});

describe('island', () => {
  it('a town under fire: explosions stay within a frame, and who joins later finds the same ruins', () => {
    const map = getMap('meridian_island'), a = buildCollision(map), b = buildCollision(map), srv = new Destruction(map, a), late = new Destruction(map, b, false), rnd = random(11);
    // Riverdale and the woods around it
    const town: Thing[] = [];
    for (let i = 0; i < srv.plan.count; i++) {
      const t = srv.plan.thing(i);
      if (t && t.kind !== 'line' && Math.hypot((t.min.x + t.max.x) / 2 + 1310, (t.min.z + t.max.z) / 2 - 220) < 90) town.push(t);
    }
    expect(town.length).toBeGreaterThan(300);
    const time: number[] = [];
    for (let i = 0; i < 80; i++) {
      let t = town[Math.floor(rnd() * town.length)]!;
      while (srv.isGone(t.id)) t = town[Math.floor(rnd() * town.length)]!;
      const at = near(t, rnd);
      time.push(cost(() => srv.burst((['rocket', 'charge', 'grenade40', 'frag'] as const)[i % 4]!, at, 'p')));
      for (let k = 0; k < 30; k++) time.push(cost(() => srv.tick(DT)));
    }
    for (let k = 0; k < 900 && !srv.calm; k++) srv.tick(DT);
    expect(srv.calm).toBe(true);
    const news = JSON.stringify(srv.snapshot());
    late.load(JSON.parse(news));
    expect(solid(b)).toBe(solid(a));
    expect([...srv.states.values()].filter((s) => s.gone).length).toBeGreaterThan(40);
    expect(news.length, 'bytes for a late joiner').toBeLessThan(60_000);
    time.sort((x, y) => y - x);
    // the first few carry the compiler warming up
    expect(time[4]!, 'fifth most expensive step in ms').toBeLessThan(40);
  }, 60_000);
});

/** What the processor spends on it in ms, not how long it takes: other tests want the same processor. */
function cost(f: () => void): number {
  const a = process.cpuUsage();
  f();
  const b = process.cpuUsage(a);
  return (b.user + b.system) / 1000;
}

function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}
/** Any thing that can break, trees and cables left out. */
function pick(d: Destruction, rnd: () => number): Thing {
  for (;;) {
    const t = d.plan.thing(Math.floor(rnd() * d.plan.count));
    if (t && t.kind !== 'line' && t.kind !== 'cover' && !d.isGone(t.id)) return t;
  }
}
/** A spot right beside a thing. */
function near(t: Thing, rnd: () => number): Vec3 {
  const b = cellBox(t, Math.floor(rnd() * t.nu), Math.floor(rnd() * t.nv)), c = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
  const k = (['x', 'y', 'z'] as const)[t.thin];
  c[k] = rnd() < 0.5 ? b.min[k] - 0.25 : b.max[k] + 0.25;
  return c;
}

describe('match', () => {
  const arena = (id: 'blackwater' | 'dead_freight' | 'deepwater' | 'high_stakes' | 'sunfall', bots = 0) => {
    const m = new Match(getMap(id), { mapId: id, mode: 'tdm', botDifficulty: 'veteran', seed: 5, scenario: selectScenario(id, 'tdm', 5) });
    for (let i = 0; i < bots; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true, difficulty: 'veteran' });
    return m;
  };

  it('bots walk through a hole that was not there before, and round a wall that still is', () => {
    // two yards, parted by a long brick wall that can only be walked round at one end
    const b = new MapBuilder();
    b.box(-30, -0.5, -30, 30, 0, 30, 'asphalt', 'asphalt');
    b.box(-30, 0, -0.15, 24, 3, 0.15, 'brick', 'concrete');
    b.spawn(0, 0, -8, 0, 0);
    const map = mapOf(b, 'yards');
    map.bounds = { min: { x: -30, y: -1, z: -30 }, max: { x: 30, y: 10, z: 30 } };
    const m = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 1, scenario: selectScenario('blackwater', 'tdm', 1) });
    const len = () => {
      const p = m.nav.findPath(m.nav.nearest({ x: -10, y: 0, z: -5 }), m.nav.nearest({ x: -10, y: 0, z: 5 }));
      return p ? p.slice(1).reduce((a, n, i) => a + Math.hypot(m.nav.px[n]! - m.nav.px[p[i]!]!, m.nav.pz[n]! - m.nav.pz[p[i]!]!), 0) : Infinity;
    };
    expect(len()).toBeGreaterThan(60);
    m.explode('rocket', { x: -10, y: 1, z: -0.5 }, '');
    for (let i = 0; i < 180; i++) m.step(DT);
    expect(len()).toBeLessThan(14);
    // the next match on this map starts with the wall intact
    const n = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 1, scenario: selectScenario('blackwater', 'tdm', 1) });
    const p = n.nav.findPath(n.nav.nearest({ x: -10, y: 0, z: -5 }), n.nav.nearest({ x: -10, y: 0, z: 5 }))!;
    expect(p.length).toBeGreaterThan(40);
  });

  it('an explosion hurts people and walls, and its cause gets the credit', () => {
    const m = arena('dead_freight');
    const a = m.addPlayer({ id: 'a', name: 'A', team: 0 }), v = m.addPlayer({ id: 'v', name: 'V', team: 1 });
    for (let i = 0; i < 200; i++) m.step(DT);
    m.drainEvents();
    v.protectUntil = 0;
    const p = v.move.pos;
    m.explode('rocket', { x: p.x + 0.5, y: p.y + 0.3, z: p.z }, 'a');
    const ev = m.drainEvents();
    expect(v.alive).toBe(false);
    expect(ev.some((e) => e.t === 'kill' && e.k === 'a' && e.w === 'rocket')).toBe(true);
    expect(ev.some((e) => e.t === 'burst')).toBe(true);
    expect(a.stats.kills).toBe(1);
  });

  it('what blows up or comes down on a map has a name of its own, and a fall is nobody\'s kill', () => {
    const m = arena('dead_freight'), a = m.addPlayer({ id: 'a', name: 'A', team: 0 }), v = m.addPlayer({ id: 'v', name: 'V', team: 1 });
    const kill = () => m.drainEvents().find((e) => e.t === 'kill');
    const back = () => { for (let i = 0; i < 600 && !v.alive; i++) m.step(DT); m.drainEvents(); v.protectUntil = 0; };
    for (const [w, medal] of [['barrel', 'fire_hazard'], ['vehicle', 'fire_hazard']] as const) {
      back();
      m.explode(w, { x: v.move.pos.x + 0.6, y: v.move.pos.y + 0.4, z: v.move.pos.z }, 'a');
      expect(kill()).toMatchObject({ k: 'a', v: 'v', w, medals: expect.arrayContaining([medal]) });
    }
    back();
    m.destruction.bodies!.crush('v', 999, 'a', v.move.pos);
    expect(kill()).toMatchObject({ k: 'a', w: 'debris', medals: expect.arrayContaining(['house_down']) });
    // what a teammate brought down hurts nobody of the own side
    const f = m.addPlayer({ id: 'f', name: 'F', team: 0 });
    for (let i = 0; i < 600 && !f.alive; i++) m.step(DT);
    m.destruction.bodies!.crush('f', 999, 'a', f.move.pos);
    expect(f.alive).toBe(true);
    m.drainEvents();
    back();
    v.move.pos.y = m.map.killY - 1;
    m.step(DT);
    expect(kill()).toMatchObject({ k: '', w: 'fall', medals: [] });
    expect(a.stats.kills).toBe(3);
  });

  for (const id of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'] as const)
    it(`${id}: after heavy shelling every spawn still reaches every main place, and bots keep moving`, () => {
      const m = arena(id, 8), map = m.map, rnd = random(3);
      void m.nav;
      const time: number[] = [];
      for (let i = 0; i < 90; i++) {
        const at = near(pick(m.destruction, rnd), rnd);
        time.push(cost(() => m.explode((['rocket', 'charge', 'grenade40'] as const)[i % 3]!, at, '')));
        for (let k = 0; k < 24; k++) time.push(cost(() => m.step(DT)));
        m.drainEvents();
      }
      for (let k = 0; k < 600; k++) m.step(DT);
      expect(m.nav.refresh()).toBe(true);
      const broken = m.destruction.snapshot();
      expect(broken.b.length).toBeGreaterThan(60);
      const goals = map.hotspots.length ? map.hotspots : map.capture.map((c) => c.pos), nav = m.nav, lost: string[] = [];
      for (const s of map.spawns) {
        const a = nav.nearest(s.pos);
        for (const g of goals) if (!nav.findPath(a, nav.nearest(g, 4))) lost.push(`${JSON.stringify(s.pos)} → ${JSON.stringify(g)}`);
      }
      expect(lost).toEqual([]);
      // none of the bots got walled in: over half a minute each covers ground
      const from = new Map([...m.players.values()].map((p) => [p.id, { ...p.move.pos }])), gone = new Map<string, number>();
      for (let k = 0; k < 1800; k++) {
        m.step(DT);
        for (const p of m.players.values()) {
          const f = from.get(p.id)!;
          gone.set(p.id, Math.max(gone.get(p.id) ?? 0, Math.hypot(p.move.pos.x - f.x, p.move.pos.z - f.z)));
        }
      }
      for (const [b, d] of gone) expect(d, b).toBeGreaterThan(6);
      // the very longest are the first of their kind, before the code is compiled
      time.sort((x, y) => y - x);
      expect(time[4]!, 'fifth most expensive step in ms').toBeLessThan(80);
    }, 120_000);
});

describe('maps', () => {
  for (const info of MAP_LIST.filter((m) => m.available))
    it(`${info.id}: takes part without a line of its own, and nothing falls unless it is hit`, () => {
      const map = getMap(info.id), plan = breakPlan(map), d = new Destruction(map, buildCollision(map)), ev: BreakEvent[] = [];
      d.emit = (e) => ev.push(e);
      const kinds = new Map<string, number>();
      for (let i = 0; i < plan.count; i++) {
        const t = plan.thing(i);
        if (!t) continue;
        kinds.set(t.kind, (kinds.get(t.kind) ?? 0) + 1);
        expect(t.hp > 0 && t.nu > 0 && t.nv > 0 && Number.isFinite(t.mass)).toBe(true);
        (d as unknown as { settle(t: Thing): void }).settle(t);
      }
      // (a station in the rock: its floors, vaults and pillars carry a street, only what stands between its rooms breaks; in a tower the same goes for the storeys)
      for (const k of map.id === 'last_train' ? ['wall', 'object'] : map.id === 'skyhook' ? ['wall', 'object', 'post', 'pane'] : ['wall', 'slab', 'object', 'post']) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(2);
      expect(ev.map((e) => JSON.stringify(e)).slice(0, 5)).toEqual([]);
    }, 60_000);
});
