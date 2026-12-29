import { describe, expect, it } from 'vitest';
import {
  BoxFlag, buildCollision, COLLISION_PROFILES, COLLISION_PROFILE_IDS, createMoveState, emptyInput, getMap, MAP_LIST, MapBuilder, Match, MoveEvent, NavGrid, stepMovement,
  traceShot, validateMap, type MapDef, type MoveInput,
} from '../../packages/game-core/src/index';
import { swellTop } from '../../apps/game-client/src/engine/world/sea';

const STEP = 1 / 60;
const playable = MAP_LIST.filter((m) => m.available);

function run(map: MapDef, start: { x: number; y: number; z: number }, frames: number, input: (f: number) => Partial<MoveInput>) {
  const w = buildCollision(map);
  const s = createMoveState(start);
  let events = 0;
  let maxY = start.y;
  for (let f = 0; f < frames; f++) {
    events |= stepMovement(s, { ...emptyInput(), ...input(f) }, STEP, w);
    maxY = Math.max(maxY, s.pos.y);
  }
  return { s, events, maxY };
}

describe('collision profiles', () => {
  it('defines all ten profiles from the directive', () => {
    expect(COLLISION_PROFILE_IDS.sort()).toEqual(['character', 'climbable', 'destructible', 'ladder', 'movable_prop', 'static', 'trigger', 'vehicle', 'walkable', 'zipline']);
    for (const id of COLLISION_PROFILE_IDS) expect(COLLISION_PROFILES[id].id).toBe(id);
    // non-solid profiles never block movement
    for (const id of ['trigger', 'ladder', 'zipline'] as const) expect(COLLISION_PROFILES[id].blocksMovement).toBe(false);
  });
});

describe('map geometry validation', () => {
  for (const info of playable) {
    it(`${info.id}: no errors, z-fighting bounded`, () => {
      const r = validateMap(getMap(info.id));
      expect(r.errors.map((e) => e.msg)).toEqual([]);
      // the island has ~10x the boxes of an arena map
      expect(r.stats.zFightPairs).toBeLessThanOrEqual(info.large ? 100 : 40);
    });
  }

  for (const info of playable) {
    const map = getMap(info.id);
    if (map.env === 'land' || map.env === 'island') continue;
    it(`${info.id}: no wave reaches a floor people walk on`, () => {
      const nav = new NavGrid(buildCollision(map), map), waves = Math.max(...Object.values(map.variants).map((v) => v!.waves)), d = map.dry;
      let low = 0;
      const wet: string[] = [];
      for (let i = 0; i < nav.px.length; i++) {
        const x = nav.px[i]!, y = nav.py[i]!, z = nav.pz[i]!;
        if (y > map.waterY + swellTop(waves, x, z, !!map.legs)) continue;
        low++;
        if (!d || x < d.x0 + 0.5 || x > d.x1 - 0.5 || z < d.z0 + 0.5 || z > d.z1 - 0.5) wet.push([x, y, z].map((v) => v.toFixed(1)).join(' '));
      }
      expect(wet.slice(0, 5)).toEqual([]);
      if (d) expect(low).toBeGreaterThan(0); // the hold really lies that low
    });
  }

  it('catches planted defects', () => {
    const m = new MapBuilder();
    m.box(-20, -0.5, -20, 20, 0, 20, 'concrete', 'concrete');
    m.container(0, 0, 0, 6.06, 'red', 0);
    m.container(2, 0, 0.5, 6.06, 'blue', 0); // intersects the first
    m.container(10, 0, 8, 6.06, 'grey', 1.5); // floats 1.5 m
    m.box(5, 0, -5, 6, 2, -4, 'concrete', 'concrete');
    m.spawn(5.5, 0, -4.5, 0, 0); // inside that box
    m.destructible(-5, 0, -5, -4, 1, -4, 'crate', 'wood', 0); // no hit points
    m.ladder(-10, -10, 0, 4, '+x'); // no platform at the top
    const map = { id: 't', name: 't', subtitle: '', lore: '', boxes: m.boxes, containers: m.containers, props: m.props, lights: [], spawns: m.spawns, zones: [], volumes: m.volumes, capture: [], bounds: { min: { x: -20, y: -1, z: -20 }, max: { x: 20, y: 10, z: 20 } }, killY: -10, waterY: -100, variants: {}, hotspots: [] } as MapDef;
    const codes = new Set(validateMap(map).errors.map((e) => e.code));
    for (const c of ['container-overlap', 'container-floating', 'spawn-blocked', 'destructible-hp', 'ladder-no-top']) expect(codes.has(c), c).toBe(true);
  });
});

describe('container archetypes', () => {
  it('room containers have a floor, roof, two sides and one blind end on the right side', () => {
    for (const flip of [false, true]) {
      const m = new MapBuilder();
      const c = m.container(0, 0, 0, 12.19, 'teal', 0, { room: true, flip });
      expect(c.kind).toBe('room');
      expect(m.boxes.length).toBe(5);
      const end = m.boxes[4]!;
      // doors face -x, so the blind end is at +x; flipped 180° it sits at -x
      if (flip) expect(end.max.x).toBeLessThan(-5.9);
      else expect(end.min.x).toBeGreaterThan(5.9);
    }
    const t = new MapBuilder();
    expect(t.container(0, 0, 0, 6.06, 'red', 0, { open: true }).kind).toBe('tunnel');
    expect(t.boxes.length).toBe(4);
  });
});

describe('ladders, ziplines, destructibles (Dead Freight)', () => {
  const df = getMap('dead_freight');

  it('climbs the water tower ladder onto the tank top', () => {
    // west of the tank, facing +x (yaw = 90°)
    const { s } = run(df, { x: -43.6, y: 0, z: 18.6 }, 60 * 7, (f) => ({ fwd: f < 60 * 5.4 ? 1 : 0, yaw: Math.PI / 2 }));
    expect(s.pos.y).toBeGreaterThan(12.5);
    expect(s.pos.x).toBeGreaterThan(-42.7);
    expect(s.ladder).toBe(false);
  });

  it('letting go of a ladder (jump) drops the player', () => {
    const { s } = run(df, { x: -43.6, y: 0, z: 18.6 }, 60 * 4, (f) => ({ fwd: f < 60 ? 1 : 0, jump: f === 70, yaw: Math.PI / 2 }));
    expect(s.ladder).toBe(false);
    expect(s.pos.y).toBeLessThan(0.5);
  });

  it('rides the zipline from the water tower to the signal box roof', () => {
    const a = { x: -39.5, z: 17.1 }, b = { x: 1.5, z: -12.7 };
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const { s, events } = run(df, { x: -39.5, y: 12.6, z: 17.1 }, 60 * 7, (f) => ({ jump: f === 5, yaw }));
    expect(events & MoveEvent.ZipStart).toBeTruthy();
    expect(s.zip).toBeNull();
    expect(Math.hypot(s.pos.x - 1.5, s.pos.z + 12.7)).toBeLessThan(3);
    expect(s.pos.y).toBeGreaterThan(6.8); // on the roof
  });

  it('a crate shot to pieces lets bullets and people pass; the next match has it whole again', () => {
    const match = new Match(df, { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed: 1, scenario: { operation: { id: 'x' } as never, teamFactions: ['a', 'b'] } as never });
    const D = match.destruction, W = match.world;
    // a crate on the ground that one can stand in front of
    const aim = (c: (typeof df.boxes)[number]) => ({ o: { x: c.min.x - 2.5, y: c.min.y + 0.6, z: (c.min.z + c.max.z) / 2 }, d: { x: 1, y: 0, z: 0 } });
    const idx = df.boxes.findIndex((c, i) => {
      const t = D.plan.thing(i);
      return t?.kind === 'object' && t.mat === 'wood' && c.min.y < 0.3 && W.raycast(aim(c).o, aim(c).d, 4, 2)?.box === c && !W.overlaps(c.min.x - 2.9, c.min.y + 0.1, c.min.z, c.min.x - 0.1, c.max.y, c.max.z);
    });
    expect(idx).toBeGreaterThan(0);
    const crate = df.boxes[idx]!, { o, d } = aim(crate);
    let shots = 0;
    while (!D.isGone(idx) && shots < 200) {
      const tr = traceShot(W, o, d, 10, [], 'p', 0.55);
      expect(tr.struck.some((s) => s.box === crate)).toBe(true);
      D.begin();
      D.shot(o, d, tr.dist, tr.struck, tr.passed, 27, 0.55);
      D.end('shot', o, d, 'p');
      shots++;
    }
    // about a magazine: neither at the first hit nor never
    expect(shots).toBeGreaterThan(4);
    expect(shots).toBeLessThan(46);
    expect(match.drainEvents().some((e) => e.t === 'break' && e.i === idx)).toBe(true);
    expect(traceShot(W, o, d, 10, [], 'p', 0.55).struck.some((s) => s.box === crate)).toBe(false);
    expect(W.isDisabled(crate)).toBe(true);
    // the cached map definition is untouched: a new match sees the crate again
    expect(buildCollision(df).isDisabled(crate)).toBe(false);
  });
});

describe('ladder descent', () => {
  it('walking off the top onto the ladder climbs down to the floor', () => {
    const df = getMap('dead_freight');
    // on the tank top next to the ladder, facing away from the tank (-x), walking forward
    const { s, maxY } = run(df, { x: -42.4, y: 12.6, z: 15 }, 60 * 6, () => ({ fwd: 1, yaw: -Math.PI / 2 }));
    expect(maxY).toBeLessThan(12.8);
    expect(s.pos.y).toBeLessThan(0.2);
    expect(s.landSpeed).toBeLessThan(4); // climbed, not dropped 12 m
  });
});
